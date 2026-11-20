// The vision critic (WP 1.8, worker role): a fresh Claude run that looks at
// one master's phone-size contact sheet and hook sheet and scores it on the
// lane's rubric (docs/lanes/<lane>/critic.md). W1, folded with the M1 plan's
// scores: seven dimensions scored 0, 1 or 2, each 0 or 1 with a timestamp,
// the problem and one fix; the plan's 1 to 10 is derived from them (1, 5.5,
// 10 per dimension; 1 + 9 x total / 14 overall). Five pass or fail checks.
// It rejects by default: a failed check or a dimension at 0 fails the round.
// Its fix ops come only from the closed list in fixes.ts.
//
// Money: the critic purpose, CRITIC_MODEL, capped (maxTurns and
// maxBudgetUsd, both required), reserved in the ledger under the critic
// job's paid-call key with the order as its subject. Its parsed answer is
// checkpointed in R2 under that key, so a retry never pays twice.
//
// Lane walls: one lane's critic.md, brand kit and critic-stage lessons.
// Kayfabe: in a kayfabe lane nothing the critic writes that Rye sees names
// the genre (scrubTell).
import { and, desc, eq, like, or } from "drizzle-orm";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { EXPLICIT_TELL } from "../../shared/absurdity.ts";
import { describeStop, runAgent, type AgentImage, type AgentRunner } from "../../shared/agent.ts";
import type { BlobStore } from "../../shared/blob.ts";
import type { BrandKit } from "../../shared/brand.ts";
import { callKeyFile, readCheckpoint, writeCheckpoint } from "../../shared/checkpoint.ts";
import type { Config } from "../../shared/config.ts";
import { plainJsonSchema } from "../../shared/contract.ts";
import type { Db } from "../../shared/db/client.ts";
import { feedbackEvents, spendLedger } from "../../shared/db/schema.ts";
import { beatWindows, captionCues, timeline, type Edl, type VersionPick, type WordIndex } from "../../shared/edl.ts";
import { paidCallKey } from "../../shared/jobs.ts";
import { lanePrompt } from "../../shared/learning-docs.ts";
import { lessonText, lessonsFor } from "../../shared/lessons.ts";
import { laneDir, laneOf, type LaneId } from "../../shared/lanes.ts";
import { DATA_RULE, fence } from "../10-plan/route.ts";
import type { QcIssue } from "./detectors.ts";
import { CriticFix } from "./fixes.ts";

export const CRITIC_CAPS = { maxTurns: 3, maxBudgetUsd: 0.1 } as const;
export const CRITIC_PROMPT = "critic.md";

/** W1's seven dimensions: the plan's six scores plus output hygiene. */
export const CRITIC_DIMENSIONS = ["hook", "readability", "motion_restraint", "brand_fit", "framing", "text_placement", "hygiene"] as const;
export type CriticDimension = (typeof CRITIC_DIMENSIONS)[number];
/** The plan's pass or fail checks. */
export const CRITIC_CHECKS = ["text_over_mouth", "text_outside_safe", "illegible_text", "off_brand_color", "end_card_short"] as const;
export type CriticCheck = (typeof CRITIC_CHECKS)[number];

export class CriticFailed extends Error {}
/** The run was stopped (a deploy, a lost lease): no judgment at all. The job is handed back and runs again. */
export class CriticAborted extends Error {
  override name = "AbortError";
}

// ---- The lane's rubric ---------------------------------------------------------------

export type CriticRubric = { dimensions: Record<CriticDimension, string>; checks: Record<CriticCheck, string>; text: string };

/** docs/lanes/<lane>/critic.md: "- name: what it means" under "## Rubric" (all seven) and "## Checks" (all five). */
export function parseCriticRubric(md: string): CriticRubric {
  const section = (title: string) => new RegExp(`^## ${title}\\s*$([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, "m").exec(md)?.[1] ?? "";
  const items = (body: string) => Object.fromEntries([...body.matchAll(/^- ([a-z_]+):\s*(.+)$/gm)].map((m) => [m[1]!, m[2]!.trim()]));
  const dims = items(section("Rubric"));
  const checks = items(section("Checks"));
  const missing = [...CRITIC_DIMENSIONS.filter((d) => !dims[d]), ...CRITIC_CHECKS.filter((c) => !checks[c])];
  const extra = [...Object.keys(dims).filter((d) => !(CRITIC_DIMENSIONS as readonly string[]).includes(d)), ...Object.keys(checks).filter((c) => !(CRITIC_CHECKS as readonly string[]).includes(c))];
  if (missing.length || extra.length) throw new CriticFailed(`critic.md: ${missing.length ? `missing ${missing.join(", ")}` : ""}${missing.length && extra.length ? "; " : ""}${extra.length ? `not in the rubric: ${extra.join(", ")}` : ""}`);
  return { dimensions: dims as Record<CriticDimension, string>, checks: checks as Record<CriticCheck, string>, text: md };
}

export async function readCriticRubric(docsDir: string, lane: LaneId): Promise<CriticRubric> {
  return parseCriticRubric(await readFile(path.join(laneDir(docsDir, laneOf(lane)), "critic.md"), "utf8"));
}

// ---- The answer -----------------------------------------------------------------------

const Dimension = z.object({
  name: z.enum(CRITIC_DIMENSIONS),
  score: z.number().int().min(0).max(2),
  at_sec: z.number().min(0).nullable(),
  problem: z.string(),
  fix: z.string(),
});
const Check = z.object({ name: z.enum(CRITIC_CHECKS), pass: z.boolean(), at_sec: z.number().min(0).nullable(), note: z.string() });
const worstOf = <F extends z.ZodType>(fix: F) => z.object({ at_sec: z.number().min(0), problem: z.string().min(1), fix });

/** What the model is asked for: fixes from the closed list. */
export const CriticOutput = z.object({ dimensions: z.array(Dimension), checks: z.array(Check), worst: z.array(worstOf(CriticFix)).max(3), note: z.string().min(1) });
/** What is read back: a fix off the list is rejected one by one by compileFixes, never the whole answer. */
const CriticRead = z.object({ dimensions: z.array(Dimension), checks: z.array(Check), worst: z.array(worstOf(z.unknown())), note: z.string().min(1) });
export type CriticAnswer = z.infer<typeof CriticRead>;

/** W1: every dimension and check once; every 0 or 1 and every failed check points at a time, names the problem and proposes a fix. */
export function criticErrors(a: CriticAnswer): string[] {
  const errors: string[] = [];
  for (const d of CRITIC_DIMENSIONS) {
    const n = a.dimensions.filter((x) => x.name === d).length;
    if (n !== 1) errors.push(`dimension ${d} scored ${n} times; score it once`);
  }
  for (const c of CRITIC_CHECKS) {
    const n = a.checks.filter((x) => x.name === c).length;
    if (n !== 1) errors.push(`check ${c} answered ${n} times; answer it once`);
  }
  for (const d of a.dimensions) {
    if (d.score === 2) continue;
    if (d.at_sec === null) errors.push(`${d.name} scored ${d.score} with no at_sec`);
    if (!d.problem.trim()) errors.push(`${d.name} scored ${d.score} with no problem named`);
    if (!d.fix.trim()) errors.push(`${d.name} scored ${d.score} with no fix proposed`);
  }
  for (const c of a.checks) if (!c.pass && (c.at_sec === null || !c.note.trim())) errors.push(`check ${c.name} failed with no at_sec or note`);
  if (a.worst.length > 3) errors.push(`${a.worst.length} worst problems; at most three`);
  return errors;
}

/** The plan's 1 to 10, derived: 1, 5.5 or 10 per dimension, and 1 + 9 x total / 14 overall. */
export function derivedScores(a: Pick<CriticAnswer, "dimensions">): { per: Record<string, { score: number; of10: number }>; total: number; overall: number } {
  const per: Record<string, { score: number; of10: number }> = {};
  let total = 0;
  for (const d of a.dimensions) {
    per[d.name] = { score: d.score, of10: 1 + 4.5 * d.score };
    total += d.score;
  }
  return { per, total, overall: Math.round((1 + (9 * total) / (2 * CRITIC_DIMENSIONS.length)) * 10) / 10 };
}

/** Reject by default: a failed check or a dimension at 0 fails the round. */
export const criticPasses = (a: Pick<CriticAnswer, "dimensions" | "checks">): boolean => !a.checks.some((c) => !c.pass) && !a.dimensions.some((d) => d.score === 0);

const TELL_ALL = new RegExp(EXPLICIT_TELL.source, `${EXPLICIT_TELL.flags}g`);

/** In a kayfabe lane, every word that names the genre comes out of what Rye reads. */
export function scrubTell(text: string, lane: LaneId): string {
  if (!laneOf(lane).kayfabe) return text;
  return text.replace(TELL_ALL, "piece").replace(/\s{2,}/g, " ").trim();
}

function scrubAnswer(a: CriticAnswer, lane: LaneId): CriticAnswer {
  const s = (t: string) => scrubTell(t, lane);
  return {
    dimensions: a.dimensions.map((d) => ({ ...d, problem: s(d.problem), fix: s(d.fix) })),
    checks: a.checks.map((c) => ({ ...c, note: s(c.note) })),
    worst: a.worst.map((w) => ({ ...w, problem: s(w.problem) })),
    note: s(a.note),
  };
}

// ---- The prompt -----------------------------------------------------------------------

/** What the critic is shown: one master of one piece. */
export type CriticScene = {
  lane: LaneId;
  orderId: string;
  pieceId: string;
  round: number;
  edl: Edl;
  words: WordIndex;
  kit: BrandKit;
  /** The master's version: its hook and length. */
  pick: VersionPick;
  platforms: readonly string[];
  durationSec: number;
  contact: { key: string; times: readonly number[] };
  hooks: { key: string; times: readonly number[] } | null;
  technical: readonly QcIssue[];
};

export type CriticDeps = { db: Db; blobs: BlobStore; agent: AgentRunner; config: Config };

const t2 = (x: number) => x.toFixed(2);

/** Every text on screen, as the edit has it, on the master's timeline. */
export function screenLines(edl: Edl, words: WordIndex, pick: VersionPick, platforms: readonly string[]): string {
  const lines: string[] = [];
  for (const b of beatWindows(edl, words, pick)) {
    lines.push(`- beat ${b.beat.id}, ${b.beat.kind}, ${t2(b.start)} to ${t2(b.end)} s, ${b.beat.motion}${b.beat.text ? `: "${b.beat.text}"` : ""}${b.beat.cta ? `, call to action "${b.beat.cta}"` : ""}`);
  }
  const cues = captionCues(edl, words, pick);
  lines.push(`- captions: ${edl.captions.mode}, band ${edl.captions.band ?? "kit"}, ${cues.length} cues${cues[0] ? `, the first at ${t2(cues[0].start)} s: "${cues[0].text}"` : ""}`);
  for (const h of edl.variants.hooks) if (h.hook_card) lines.push(`- hook ${h.id} card: "${h.hook_card}"`);
  for (const v of edl.versions) if (platforms.includes(v.platform) && v.onscreen_text) lines.push(`- ${v.platform} on-screen text: "${v.onscreen_text}"`);
  for (const t of timeline(edl, pick)) {
    const mode = edl.framing.segments[t.segment.id] ?? edl.framing.default;
    lines.push(`- segment ${t.segment.id}, ${t2(t.start)} to ${t2(t.end)} s, framing ${mode}`);
  }
  return lines.join("\n");
}

const kitLine = (kit: BrandKit): string =>
  [
    `colors ${Object.entries(kit.colors).map(([k, v]) => `${k} ${v}`).join(", ")}`,
    `fonts ${kit.fonts.map((f) => `${f.family} (${f.role})`).join(", ")}`,
    `motion ceiling ${kit.tone_ceiling}`,
  ].join("; ");

/** Rye's recent notes on critiques in this lane: what he said when he disagreed. */
export async function recentReasons(db: Db, lane: LaneId, limit = 6): Promise<string[]> {
  const rows = await db
    .select({ text: feedbackEvents.text })
    .from(feedbackEvents)
    .where(and(eq(feedbackEvents.lane, lane), eq(feedbackEvents.stage, "critic")))
    .orderBy(desc(feedbackEvents.createdAt), desc(feedbackEvents.id))
    .limit(limit);
  return rows.map((r) => r.text);
}

export async function buildCriticPrompt(deps: Pick<CriticDeps, "db" | "config">, s: CriticScene): Promise<{ systemPrompt: string; prompt: string; images: AgentImage[] }> {
  const rubric = await readCriticRubric(deps.config.docsDir, s.lane);
  const template = await readFile(path.join(deps.config.promptsDir, CRITIC_PROMPT), "utf8");
  const systemPrompt = lanePrompt(template, { lane: laneOf(s.lane), rules: rubric.text });
  const lessons = await lessonsFor(deps.db, { lane: s.lane, stage: "critic" });
  const reasons = await recentReasons(deps.db, s.lane);
  const sections = [
    DATA_RULE,
    `# The piece ${s.pieceId}`,
    `Round ${s.round}. ${s.platforms.join(", ")}; ${t2(s.durationSec)} s.`,
    "# The contact sheet",
    `The first image. Frames left to right, top to bottom, at ${s.contact.times.map(t2).join(", ")} s.`,
    "# The hook sheet",
    s.hooks ? `The second image. Six frames from the first 2 s, at ${s.hooks.times.map(t2).join(", ")} s.` : "(none)",
    "# What is on screen",
    fence("edit", screenLines(s.edl, s.words, s.pick, s.platforms)),
    "# The brand",
    kitLine(s.kit),
    "# What technical QC measured",
    s.technical.length ? s.technical.map((i) => `- ${i.fail ? "fail" : "flag"} ${i.code}${i.at !== null ? ` at ${t2(i.at)} s` : ""}: ${i.message}`).join("\n") : "(nothing found)",
    "# Lessons from Rye's calls on earlier critiques",
    lessons.length ? lessons.map((l) => `- ${lessonText(l, "Rye's own words")}`).join("\n") : "(no lessons yet)",
    "# Rye's recent reasons",
    reasons.length ? fence("reasons", reasons.map((r) => `- ${r}`).join("\n")) : "(none yet)",
  ];
  const images: AgentImage[] = [{ r2Key: s.contact.key, mediaType: "image/jpeg" }, ...(s.hooks ? [{ r2Key: s.hooks.key, mediaType: "image/jpeg" as const }] : [])];
  return { systemPrompt, prompt: sections.join("\n\n"), images };
}

// ---- The run ---------------------------------------------------------------------------

/** Where a critic run's parsed answer is kept, by its paid-call key. */
export const criticCheckpointKey = (orderId: string, pieceId: string, callKey: string): string => `orders/${orderId}/qc/${pieceId}/calls/${callKeyFile(callKey)}`;

export type CriticVerdict = {
  pass: boolean;
  answer: CriticAnswer;
  scores: ReturnType<typeof derivedScores>;
  costUsd: number;
  agentRunId: number | null;
  /** True when this run's answer came back from R2 (a retry), paying nothing. */
  reused: boolean;
};

async function agentRunOf(db: Db, key: string): Promise<number | null> {
  // A retry after a crash reserves as key#2 (shared/agent.ts): the newest row of the key that names its run.
  const rows = await db
    .select({ id: spendLedger.agentRunId })
    .from(spendLedger)
    .where(or(eq(spendLedger.idempotencyKey, key), like(spendLedger.idempotencyKey, `${key}#%`)))
    .orderBy(desc(spendLedger.id));
  return rows.find((r) => r.id !== null)?.id ?? null;
}

/**
 * One critic round: the run (one retry when the answer breaks W1's rule),
 * scrubbed and scored. Throws CriticFailed when there is no usable answer;
 * the loop then hands the piece to Rye with what technical QC found.
 */
export async function runCritic(deps: CriticDeps, s: CriticScene, opts: { jobKey?: string; signal?: AbortSignal } = {}): Promise<CriticVerdict> {
  const { systemPrompt, prompt: first, images } = await buildCriticPrompt(deps, s);
  let prompt = first;
  let errors: string[] = [];
  let spent = 0;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const callKey = opts.jobKey ? paidCallKey(opts.jobKey, `critic-${attempt}`) : null;
    const ck = callKey ? criticCheckpointKey(s.orderId, s.pieceId, callKey) : null;
    const saved = ck ? await readCheckpoint(deps.blobs, ck) : null;
    let output: unknown;
    let reused = false;
    if (saved) {
      output = saved.output;
      spent += saved.costUsd;
      reused = true;
    } else {
      const res = await runAgent(
        { db: deps.db, agent: deps.agent, dailyBudgetUsd: deps.config.dailyClaudeBudgetUsd, timeZone: deps.config.timezone, budgets: deps.config.budgets, blobs: deps.blobs },
        {
          purpose: "critic",
          sourceId: s.orderId,
          lane: s.lane,
          model: deps.config.models.critic,
          systemPrompt,
          prompt,
          images,
          jsonSchema: plainJsonSchema(CriticOutput),
          ...CRITIC_CAPS,
          signal: opts.signal,
          ...(callKey ? { idempotencyKey: callKey } : {}),
        },
      );
      spent += res.outcome === "aborted" || res.outcome === "timed_out" ? CRITIC_CAPS.maxBudgetUsd : res.costUsd;
      if (opts.signal?.aborted || res.outcome === "aborted") throw new CriticAborted("the critic run was stopped before it answered");
      if (res.outcome !== "success") throw new CriticFailed(`the critic stopped: ${describeStop(res)}`);
      output = res.output;
      if (ck) await writeCheckpoint(deps.blobs, ck, { output, costUsd: res.costUsd });
    }
    const parsed = CriticRead.safeParse(output);
    errors = parsed.success ? criticErrors(parsed.data) : parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
    if (parsed.success && errors.length === 0) {
      const answer = scrubAnswer(parsed.data, s.lane);
      return { pass: criticPasses(answer), answer, scores: derivedScores(answer), costUsd: spent, agentRunId: callKey && !reused ? await agentRunOf(deps.db, callKey) : null, reused };
    }
    prompt = `${first}\n\n# Your previous answer broke the rules\n${errors.slice(0, 20).map((e) => `- ${e}`).join("\n")}\nReturn a corrected answer: every 0 or 1 with at_sec, the problem and one fix.`;
  }
  throw new CriticFailed(`the critic's answer was unusable twice: ${errors.slice(0, 3).join("; ")}`);
}
