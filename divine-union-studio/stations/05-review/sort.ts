// The sorter: files Rye's unsorted notes as taste, process or bug (WP 0.7,
// docs/plans/wp-0.7-memory.md). One small capped run per lane, on that
// lane's notes only. Taste waits for the lessons stage; process and bug
// notes go on the backlog. A note the run leaves out is filed as taste, so
// a note is never sent to the model twice.
import { and, asc, eq } from "drizzle-orm";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { describeStop, runAgent, stopped, type AgentRunner } from "../../shared/agent.ts";
import { fileBacklog, type BacklogItem } from "../../shared/backlog.ts";
import type { Config } from "../../shared/config.ts";
import { PLATFORM_NAMES, resolvePlatform } from "../../shared/platforms.ts";
import { plainJsonSchema } from "../../shared/contract.ts";
import type { Db } from "../../shared/db/client.ts";
import { LESSON_STAGES, feedbackEvents } from "../../shared/db/schema.ts";
import { SUMMARY_CHARS, type FeedbackEvent } from "../../shared/feedback-events.ts";
import { paidCallKey } from "../../shared/jobs.ts";
import { noEmDash } from "../../shared/kayfabe.ts";
import { isLaneId, laneOf, type LaneId } from "../../shared/lanes.ts";
import { lanePrompt } from "../../shared/learning-docs.ts";

/** Required on every run; never defaults (CLAUDE.md rule 5). A Haiku-class run on 20 notes costs well under a cent. */
export const SORT_CAPS = { maxTurns: 3, maxBudgetUsd: 0.05 } as const;
/** Notes one run sorts. More wait for the next run. */
export const SORT_BATCH = 20;

export type SortDeps = { db: Db; agent: AgentRunner; config: Config };

export class SortFailed extends Error {}

const SortedNote = z.object({
  id: z.number().int(),
  kind: z.enum(["taste", "process", "bug"]),
  stage: z.enum(LESSON_STAGES).optional(),
  // The profile ids, and the old names a model may still answer with; stored as the id (resolvePlatform).
  platform: z.enum(PLATFORM_NAMES).optional(),
  summary: z.string(),
});
export const SortOutput = z.object({ notes: z.array(SortedNote) });
export type SortOutput = z.infer<typeof SortOutput>;

export const sortJsonSchema = (): Record<string, unknown> => plainJsonSchema(SortOutput);

/** The lanes with notes waiting for the sorter. */
export async function unsortedLanes(db: Db): Promise<LaneId[]> {
  const rows = await db.selectDistinct({ lane: feedbackEvents.lane }).from(feedbackEvents).where(eq(feedbackEvents.kind, "unsorted"));
  return rows.map((r) => r.lane).filter(isLaneId);
}

/** The lane's oldest unsorted notes, at most SORT_BATCH. */
export async function unsortedNotes(db: Db, lane: LaneId): Promise<FeedbackEvent[]> {
  return db
    .select()
    .from(feedbackEvents)
    .where(and(eq(feedbackEvents.kind, "unsorted"), eq(feedbackEvents.lane, lane)))
    .orderBy(asc(feedbackEvents.id))
    .limit(SORT_BATCH);
}

/** The run's input: one line per note, with what the surface already knew. */
export function buildSortPrompt(notes: readonly FeedbackEvent[]): string {
  const known = (e: FeedbackEvent) =>
    [e.stage ? `stage ${e.stage}` : null, e.platform ? `platform ${e.platform}` : null, e.target ? `about ${e.target}` : null]
      .filter(Boolean)
      .join(", ");
  return [
    "# Notes",
    "Oldest first. Return one object per note, with its id.",
    notes.map((e) => `- note ${e.id}${known(e) ? ` (${known(e)})` : ""}: ${JSON.stringify(e.text)}`).join("\n"),
  ].join("\n\n");
}

const summaryOf = (text: string): string => noEmDash(text).trim().replace(/\s+/g, " ").slice(0, SUMMARY_CHARS);

export type SortResult = {
  lane: LaneId;
  /** Every note this run sorted, as saved. */
  sorted: FeedbackEvent[];
  /** The backlog items it filed. */
  filed: BacklogItem[];
  /** The sorted notes Rye asked to hear back about (heardLine). */
  confirm: FeedbackEvent[];
};

/**
 * Saves the run's answers, in one transaction. A note the run left out is
 * taste. A stage or platform the surface already knew stays. A note another
 * run sorted first is left alone. Process and bug notes go on the backlog.
 */
export async function applySort(db: Db, lane: LaneId, out: SortOutput, notes: readonly FeedbackEvent[]): Promise<SortResult> {
  const answers = new Map(out.notes.map((n) => [n.id, n]));
  return db.transaction(async (tx) => {
    const result: SortResult = { lane, sorted: [], filed: [], confirm: [] };
    for (const e of notes) {
      const a = answers.get(e.id);
      if (!a) console.warn(`Sorter: note ${e.id} came back without an answer; filed as taste.`);
      const sorted: FeedbackEvent = {
        ...e,
        kind: a?.kind ?? "taste",
        stage: e.stage ?? a?.stage ?? null,
        platform: e.platform ?? resolvePlatform(a?.platform),
        summary: summaryOf(a?.summary || e.text),
        confirmPending: false,
      };
      const [res] = await tx
        .update(feedbackEvents)
        .set({ kind: sorted.kind, stage: sorted.stage, platform: sorted.platform, summary: sorted.summary, confirmPending: false })
        .where(and(eq(feedbackEvents.id, e.id), eq(feedbackEvents.kind, "unsorted")));
      if (res.affectedRows !== 1) continue;
      result.sorted.push(sorted);
      if (e.confirmPending) result.confirm.push(sorted);
      const item = await fileBacklog(tx, sorted);
      if (item) result.filed.push(item);
    }
    return result;
  });
}

/**
 * One sorter run over one lane's unsorted notes. Null when none wait. Throws
 * SortFailed when the run stops early or returns something else; the notes
 * then stay unsorted for the next run.
 */
export async function sortFeedback(
  deps: SortDeps,
  opts: { lane: LaneId; signal?: AbortSignal; jobKey?: string },
): Promise<SortResult | null> {
  const lane = laneOf(opts.lane);
  const notes = await unsortedNotes(deps.db, lane.id);
  if (notes.length === 0) return null;
  const ids = notes.map((n) => n.id);
  const paidKey = opts.jobKey
    ? { idempotencyKey: paidCallKey(opts.jobKey, `claude-${lane.id}-${Math.min(...ids)}-${Math.max(...ids)}-${ids.length}`) }
    : {};
  const template = await readFile(path.join(deps.config.promptsDir, "sort.md"), "utf8");
  const res = await runAgent(
    {
      db: deps.db,
      agent: deps.agent,
      dailyBudgetUsd: deps.config.dailyClaudeBudgetUsd,
      timeZone: deps.config.timezone,
      budgets: deps.config.budgets,
    },
    {
      purpose: "sort",
      sourceId: null,
      lane: lane.id,
      model: deps.config.sorter.model,
      systemPrompt: lanePrompt(template, { lane, rules: "" }),
      prompt: buildSortPrompt(notes),
      jsonSchema: sortJsonSchema(),
      ...SORT_CAPS,
      signal: opts.signal,
      ...paidKey,
    },
  );
  if (res.outcome !== "success") throw stopped(new SortFailed(describeStop(res)), res);
  const out = SortOutput.safeParse(res.output);
  if (!out.success) {
    const issues = out.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
    throw new SortFailed(`the output didn't match the schema: ${issues.slice(0, 3).join("; ")}`);
  }
  return applySort(deps.db, lane.id, out.data, notes);
}
