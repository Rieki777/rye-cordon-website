// Product decisions (upgrades v2 item 3): the questions Rye owes, answered on
// Telegram buttons in one sitting instead of in docs and chat.
//
// The source is docs/setup/decisions.json, which the coordinator (a Claude
// Code session) edits. At boot the api upserts it by key (syncDecisions):
//   - a new key becomes a decisions row with an open `decision` gate;
//   - an open one takes the file's new wording, options and kind;
//   - an answered or withdrawn one is never changed or reopened;
//   - "withdrawn": true on an open one closes it unanswered (its gate expires).
// Answers go through decideGate() (shared/decision-gate.ts). Nothing answers a
// decision by itself: there is no default and no timeout, whatever its kind.
// pnpm decisions prints the answered ones as JSON for the coordinator.
import { and, asc, count, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { Conn, Db } from "./db/client.ts";
import { DECISION_KINDS, decisions, gates } from "./db/schema.ts";
import { OTHER, decisionSubject } from "./decision-gate.ts";
import { openGate } from "./gates.ts";
import { laneOf, resolveLane, type LaneId } from "./lanes.ts";
import { transitionGate } from "./status.ts";

export type DecisionRow = typeof decisions.$inferSelect;
export type DecisionKind = (typeof DECISION_KINDS)[number];

/** The file, relative to the docs folder. */
export const DECISIONS_FILE = path.join("setup", "decisions.json");

/** A decision's key: it names the gate's subject (decision:<key>, 64 at most). */
const Key = z.string().regex(/^[a-z0-9][a-z0-9-]{0,47}$/, "a decision key is lowercase letters, digits and dashes, 48 at most");
/** An option's key rides in the button's data with the gate id, inside Telegram's 64 bytes. */
const OptionKey = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]{0,19}$/, "an option key is lowercase letters, digits and dashes, 20 at most")
  .refine((k) => k !== OTHER, `"${OTHER}" is kept for Something else`);

const Option = z
  .object({
    key: OptionKey,
    // The button. It fits a phone with " (recommended)" after it.
    label: z.string().trim().min(1).max(30),
    // Longer words, shown on the card above the buttons.
    detail: z.string().trim().min(1).max(300).optional(),
  })
  .strict();

export const DecisionEntry = z
  .object({
    key: Key,
    question: z.string().trim().min(1).max(400),
    options: z.array(Option).min(2).max(4),
    recommended: OptionKey.optional(),
    kind: z.enum(DECISION_KINDS),
    context: z.string().trim().min(1).max(400).optional(),
    lane: z
      .string()
      .refine((l) => resolveLane(l) !== null, "not a lane")
      .optional(),
    withdrawn: z.boolean().optional(),
  })
  .strict()
  .superRefine((d, ctx) => {
    const keys = d.options.map((o) => o.key);
    if (new Set(keys).size !== keys.length) ctx.addIssue({ code: "custom", message: `decision ${d.key} names an option twice` });
    if (d.recommended && !keys.includes(d.recommended)) ctx.addIssue({ code: "custom", message: `decision ${d.key} recommends ${d.recommended}, which isn't one of its options` });
  });
export type DecisionEntry = z.infer<typeof DecisionEntry>;

export const DecisionsFile = z
  .object({
    version: z.literal(1),
    // A line for whoever edits the file. Ignored.
    about: z.string().optional(),
    decisions: z.array(DecisionEntry),
  })
  .strict()
  .superRefine((f, ctx) => {
    const keys = f.decisions.map((d) => d.key);
    const twice = keys.filter((k, i) => keys.indexOf(k) !== i);
    if (twice.length) ctx.addIssue({ code: "custom", message: `the file names ${[...new Set(twice)].join(", ")} twice` });
  });
export type DecisionsFile = z.infer<typeof DecisionsFile>;

/** Reads and checks the file. Null when there is no file; a file that doesn't parse throws, naming what's wrong. */
export async function loadDecisionsFile(file: string): Promise<DecisionsFile | null> {
  let raw: string;
  try {
    raw = await readFile(file, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
  const parsed = DecisionsFile.safeParse(JSON.parse(raw));
  if (!parsed.success) throw new Error(`${path.basename(file)} is invalid: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  return parsed.data;
}

export type SyncResult = { added: string[]; updated: string[]; kept: string[]; withdrawn: string[] };

/**
 * Upserts the file's decisions by key, in one transaction. Answered and
 * withdrawn rows are left exactly as they are. Runs on the api at boot.
 */
export async function syncDecisions(db: Db, file: DecisionsFile, opts: { defaultLane: LaneId; now?: Date }): Promise<SyncResult> {
  const now = opts.now ?? new Date();
  const out: SyncResult = { added: [], updated: [], kept: [], withdrawn: [] };
  await db.transaction(async (tx) => {
    for (const [position, e] of file.decisions.entries()) {
      const lane = e.lane ? laneOf(e.lane).id : opts.defaultLane;
      const fields = {
        lane,
        question: e.question,
        context: e.context ?? null,
        kind: e.kind,
        options: e.options,
        recommended: e.recommended ?? null,
        position,
      };
      const [have] = await tx.select().from(decisions).where(eq(decisions.key, e.key)).for("update");
      if (!have) {
        if (e.withdrawn) continue;
        const gate = await openGate(tx, { laneId: lane, kind: "decision", subjectRef: decisionSubject(e.key) }, now);
        await tx.insert(decisions).values({ key: e.key, ...fields, gateId: gate.id, createdAt: now, updatedAt: now });
        out.added.push(e.key);
        continue;
      }
      if (have.answeredAt || have.withdrawnAt) {
        out.kept.push(e.key);
        continue;
      }
      if (e.withdrawn) {
        const [gate] = await tx.select().from(gates).where(eq(gates.id, have.gateId)).for("update");
        if (gate?.status === "open") await transitionGate(tx, gate.id, "expired", gate.version);
        await tx.update(decisions).set({ withdrawnAt: now, updatedAt: now }).where(eq(decisions.key, e.key));
        out.withdrawn.push(e.key);
        continue;
      }
      const changed =
        have.lane !== fields.lane ||
        have.question !== fields.question ||
        have.context !== fields.context ||
        have.kind !== fields.kind ||
        have.recommended !== fields.recommended ||
        have.position !== fields.position ||
        JSON.stringify(have.options) !== JSON.stringify(fields.options);
      if (!changed) continue;
      await tx.update(decisions).set({ ...fields, updatedAt: now }).where(eq(decisions.key, e.key));
      out.updated.push(e.key);
    }
  });
  return out;
}

/** Boot: the file in docsDir, upserted. Null when there is no file. */
export async function syncDecisionsFile(db: Db, opts: { docsDir: string; defaultLane: LaneId; now?: Date }): Promise<SyncResult | null> {
  const file = await loadDecisionsFile(path.join(opts.docsDir, DECISIONS_FILE));
  return file ? syncDecisions(db, file, opts) : null;
}

const isOpen = and(isNull(decisions.answeredAt), isNull(decisions.withdrawnAt));

/** The open decisions, in the file's order. */
export async function openDecisions(conn: Conn, limit?: number): Promise<DecisionRow[]> {
  const q = conn.select().from(decisions).where(isOpen).orderBy(asc(decisions.position), asc(decisions.createdAt), asc(decisions.key));
  return limit === undefined ? q : q.limit(limit);
}

export async function countOpenDecisions(conn: Conn): Promise<number> {
  const [row] = await conn.select({ n: count() }).from(decisions).where(isOpen);
  return row?.n ?? 0;
}

/** The newest answers first. */
export async function recentlyAnswered(conn: Conn, limit = 10): Promise<DecisionRow[]> {
  return conn.select().from(decisions).where(isNotNull(decisions.answeredAt)).orderBy(desc(decisions.answeredAt)).limit(limit);
}

export async function decisionByGate(conn: Conn, gateId: string): Promise<DecisionRow | null> {
  const [row] = await conn.select().from(decisions).where(eq(decisions.gateId, gateId));
  return row ?? null;
}

export async function decisionByNotePrompt(conn: Conn, messageId: number): Promise<DecisionRow | null> {
  const [row] = await conn.select().from(decisions).where(eq(decisions.notePromptMessageId, messageId));
  return row ?? null;
}

/** Display only: the card that shows it, and the prompt waiting for Something else. */
export async function setDecisionMessages(conn: Conn, key: string, ids: { cardMessageId?: number; notePromptMessageId?: number | null }): Promise<void> {
  await conn.update(decisions).set(ids).where(eq(decisions.key, key));
}

/** The answer in words: the option's label, or "Something else". */
export function answerLabel(d: Pick<DecisionRow, "answer" | "options">): string | null {
  if (!d.answer) return null;
  if (d.answer === OTHER) return "Something else";
  return d.options.find((o) => o.key === d.answer)?.label ?? d.answer;
}

/** One answered decision, as pnpm decisions prints it. */
export type AnsweredDecision = {
  key: string;
  lane: string;
  kind: DecisionKind;
  question: string;
  answer: string;
  answerLabel: string;
  recommended: string | null;
  tookRecommended: boolean;
  note: string | null;
  answeredAt: string;
  answeredBy: string | null;
  answeredVia: string | null;
};

/** Every answered decision, oldest answer first, with who answered from where (the gate). */
export async function answeredDecisions(conn: Conn): Promise<AnsweredDecision[]> {
  const rows = await conn
    .select({ d: decisions, by: gates.decidedBy, via: gates.decidedVia })
    .from(decisions)
    .leftJoin(gates, eq(gates.id, decisions.gateId))
    .where(isNotNull(decisions.answeredAt))
    .orderBy(asc(decisions.answeredAt), asc(decisions.key));
  return rows.map(({ d, by, via }) => ({
    key: d.key,
    lane: d.lane,
    kind: d.kind,
    question: d.question,
    answer: d.answer!,
    answerLabel: answerLabel(d)!,
    recommended: d.recommended,
    tookRecommended: d.recommended !== null && d.answer === d.recommended,
    note: d.note,
    answeredAt: d.answeredAt!.toISOString(),
    answeredBy: by,
    answeredVia: via,
  }));
}

/** The one gentle line for the weekly reel, or null when nothing is open. */
export async function decisionsNudge(conn: Conn): Promise<string | null> {
  const n = await countOpenDecisions(conn);
  if (n === 0) return null;
  return n === 1 ? "1 decision is waiting on you: /decide" : `${n} decisions are waiting on you: /decide`;
}
