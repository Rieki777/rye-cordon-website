// The lessons stage: folds Rye's new reviews into the lessons the story
// brain follows, by a few small operations with counters. It never
// rewrites the list: one rewrite can shrink a good list to almost nothing
// (ACE, arXiv 2510.04618). Rye's own rules are kept word for word. Each run
// belongs to one lane: it reads that lane's reviews and lessons and writes
// lessons for that lane only.
import { and, eq, inArray, isNull } from "drizzle-orm";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { describeStop, runAgent, type AgentRunner } from "../../shared/agent.ts";
import type { Config } from "../../shared/config.ts";
import { plainJsonSchema } from "../../shared/contract.ts";
import type { Db } from "../../shared/db/client.ts";
import { LESSON_SCOPES, LESSON_SOURCES, LESSON_STAGES, feedback, lessons } from "../../shared/db/schema.ts";
import { earlierFeedback, reviewLine, unfoldedFeedback, type FeedbackRow } from "../../shared/feedback.ts";
import { paidCallKey } from "../../shared/jobs.ts";
import { noEmDash } from "../../shared/kayfabe.ts";
import { laneOf, type LaneId } from "../../shared/lanes.ts";
import { lanePrompt } from "../../shared/learning-docs.ts";
import { STAGE_FOR_SCOPE, liveLessons, type Lesson } from "../../shared/lessons.ts";

/** Required on every run; never defaults (CLAUDE.md rule 5). */
export const LESSONS_CAPS = { maxTurns: 4, maxBudgetUsd: 0.5 } as const;
/** A run starts once this many reviews are waiting, */
export const RUN_AFTER_REVIEWS = 5;
/** or once the oldest waiting review is this old. */
export const RUN_AFTER_MS = 24 * 60 * 60_000;
/** Earlier reviews a run sees, for context. */
const EARLIER_REVIEWS = 30;

export type LessonsDeps = { db: Db; agent: AgentRunner; config: Config };

export class LessonsFailed extends Error {}

/** waiting is oldest first. A /lessons refresh (forced) runs on any. */
export function shouldRun(waiting: readonly FeedbackRow[], opts: { now?: Date; forced?: boolean } = {}): boolean {
  const oldest = waiting[0];
  if (!oldest) return false;
  const age = (opts.now ?? new Date()).getTime() - oldest.createdAt.getTime();
  return opts.forced === true || waiting.length >= RUN_AFTER_REVIEWS || age >= RUN_AFTER_MS;
}

// One object type with optional fields, since the model's schema can't use
// oneOf. add needs text and scope (and may set a stage); edit an id and
// text; confirm, contradict and retire an id. review_ids are the new
// reviews behind the change.
const LessonOp = z.object({
  op: z.enum(["add", "edit", "confirm", "contradict", "retire"]),
  id: z.number().int().optional(),
  text: z.string().optional(),
  scope: z.enum(LESSON_SCOPES).optional(),
  stage: z.enum(LESSON_STAGES).optional(),
  source: z.enum(LESSON_SOURCES).optional(),
  review_ids: z.array(z.number().int()).optional(),
});
export type LessonOp = z.infer<typeof LessonOp>;

export const LessonsOutput = z.object({ ops: z.array(LessonOp), summary: z.string() });

export const lessonsJsonSchema = (): Record<string, unknown> => plainJsonSchema(LessonsOutput);

/** The run's input: the lessons as they stand, the new reviews in full, and earlier ones for context. */
export function buildLessonsPrompt(current: readonly Lesson[], fresh: readonly FeedbackRow[], earlier: readonly FeedbackRow[]): string {
  const orNone = (lines: string[]) => (lines.length ? lines.join("\n") : "(none yet)");
  return [
    "# Current lessons",
    orNone(current.map((l) => `- id ${l.id} (${l.source}, ${l.scope}, stage ${l.stage}, helpful ${l.helpful}, harmful ${l.harmful}): ${l.text}`)),
    "# New reviews",
    "Oldest first. Cite these ids in review_ids.",
    fresh
      .map((r) => `- review ${r.id}: ${r.verdict}. Rye's words: ${r.text ? JSON.stringify(r.text) : "none"}\n  clip: ${JSON.stringify(r.clip)}`)
      .join("\n"),
    "# Earlier reviews",
    "For context only.",
    orNone(earlier.map((r) => `- review ${r.id}: ${reviewLine(r)}`)),
  ].join("\n\n");
}

/** As stored: trimmed, and em-dashes become commas. */
const clean = (text: string | undefined): string => noEmDash(text ?? "").trim();

/** For the word-for-word check: case, punctuation and curly apostrophes don't count. */
const words = (text: string): string =>
  ` ${clean(text).replace(/[‘’]/g, "'").toLowerCase().replace(/[^\p{L}\p{N}']+/gu, " ").trim()} `;

/** Rye's own rule must be Rye's words: it appears in what Rye wrote on a review it cites. */
function quotesRye(text: string, cited: readonly FeedbackRow[]): boolean {
  const said = words(text);
  return said.trim() !== "" && cited.some((r) => r.text !== null && words(r.text).includes(said));
}

type Step = { insert: typeof lessons.$inferInsert } | { update: Partial<Lesson> } | { ignore: string };

/**
 * What one operation does, decided before anything is written. cited is the
 * op's review ids that belong to this run. Rye's own rules are never edited
 * or retired by a run; a run can only count reviews for or against them.
 */
function stepFor(op: LessonOp, lesson: Lesson | undefined, cited: number[], reviews: readonly FeedbackRow[], lane: LaneId): Step {
  const text = clean(op.text);
  switch (op.op) {
    case "add": {
      if (!text || !op.scope) return { ignore: "it needs text and a scope" };
      if (cited.length === 0) return { ignore: "it cites none of this run's reviews" };
      // A rule in Rye's own words must be Rye's words; otherwise it is learned like any other.
      const rye = op.source === "rye" && quotesRye(text, reviews.filter((r) => cited.includes(r.id)));
      return {
        insert: {
          text,
          lane,
          scope: op.scope,
          stage: op.stage ?? STAGE_FOR_SCOPE[op.scope],
          source: rye ? "rye" : "learned",
          helpful: cited.length,
          evidence: cited,
        },
      };
    }
    case "edit":
    case "retire":
      if (!lesson) return { ignore: "no such lesson" };
      if (lesson.source === "rye") return { ignore: "Rye's own rules change only when Rye drops them" };
      if (op.op === "retire") return { update: { status: "retired" } };
      if (!text) return { ignore: "it needs text" };
      return { update: { text, helpful: lesson.helpful + cited.length, evidence: [...new Set([...lesson.evidence, ...cited])] } };
    case "confirm":
    case "contradict":
      if (!lesson) return { ignore: "no such lesson" };
      if (cited.length === 0) return { ignore: "it cites none of this run's reviews" };
      return { update: op.op === "confirm" ? { helpful: lesson.helpful + cited.length } : { harmful: lesson.harmful + cited.length } };
  }
}

/** Another run folded these reviews first: two processes overlap during a deploy. */
class Raced extends Error {}

/** The one lane a run's reviews belong to. A run never mixes lanes. */
function laneOfReviews(reviews: readonly FeedbackRow[]): LaneId {
  const lanes = [...new Set(reviews.map((r) => r.lane))];
  if (lanes.length !== 1) throw new LessonsFailed(`a lessons run needs reviews from exactly one lane, not ${lanes.length}`);
  return laneOf(lanes[0] ?? "").id;
}

/**
 * Applies a run's operations and folds its reviews in, in one transaction.
 * Returns how many lessons changed. The reviews' lane is the run's lane: only
 * its lessons can change, and new lessons join it. Operations on unknown or
 * retired lessons, or another lane's, and any missing what they need, are
 * ignored with a log line. If another run already folded these reviews,
 * nothing changes.
 */
export async function applyLessonOps(db: Db, ops: readonly LessonOp[], reviews: readonly FeedbackRow[], now = new Date()): Promise<number> {
  if (reviews.length === 0) return 0;
  const lane = laneOfReviews(reviews);
  const reviewIds = reviews.map((r) => r.id);
  try {
    return await db.transaction(async (tx) => {
      if (reviewIds.length) {
        const [folded] = await tx
          .update(feedback)
          .set({ foldedAt: now })
          .where(and(inArray(feedback.id, reviewIds), isNull(feedback.foldedAt)));
        if (folded.affectedRows !== reviewIds.length) throw new Raced();
      }
      const live = new Map(
        (await tx.select().from(lessons).where(and(eq(lessons.status, "active"), eq(lessons.lane, lane)))).map((l) => [l.id, l]),
      );
      let changed = 0;
      for (const op of ops) {
        const cited = [...new Set(op.review_ids ?? [])].filter((id) => reviewIds.includes(id));
        const lesson = op.id === undefined ? undefined : live.get(op.id);
        const step = stepFor(op, lesson, cited, reviews, lane);
        if ("ignore" in step) {
          console.warn(`Lessons: ignored ${op.op}${op.id === undefined ? "" : ` ${op.id}`}: ${step.ignore}`);
          continue;
        }
        if ("insert" in step) {
          await tx.insert(lessons).values(step.insert);
        } else if (lesson) {
          await tx.update(lessons).set(step.update).where(eq(lessons.id, lesson.id));
          if (step.update.status === "retired") live.delete(lesson.id);
          else live.set(lesson.id, { ...lesson, ...step.update });
        }
        changed++;
      }
      return changed;
    });
  } catch (err) {
    if (!(err instanceof Raced)) throw err;
    console.warn("Lessons: another run already read these reviews, so this run changed nothing.");
    return 0;
  }
}

export type LearnResult = { lane: LaneId; reviews: number; changed: number; summary: string };

/**
 * One lessons run over one lane's waiting reviews, if a run is due (or
 * forced by /lessons refresh). Null when none was due. Throws LessonsFailed
 * when the run stops early or returns something else; its reviews then stay waiting.
 */
export async function learn(
  deps: LessonsDeps,
  opts: { lane: LaneId; forced?: boolean; signal?: AbortSignal; jobKey?: string },
): Promise<LearnResult | null> {
  const now = new Date();
  const lane = laneOf(opts.lane);
  const fresh = await unfoldedFeedback(deps.db, { lane: lane.id, now, all: opts.forced });
  if (!shouldRun(fresh, { now, forced: opts.forced })) return null;
  // The lessons job recurs on one row, so the paid key names the reviews this
  // run folds in: a retry over the same reviews keeps it, new reviews change it.
  const ids = fresh.map((f) => f.id);
  const paidKey = opts.jobKey && ids.length
    ? { idempotencyKey: paidCallKey(opts.jobKey, `claude-${Math.min(...ids)}-${Math.max(...ids)}-${ids.length}`) }
    : {};
  const [current, earlier, template] = await Promise.all([
    liveLessons(deps.db, lane.id),
    earlierFeedback(deps.db, lane.id, EARLIER_REVIEWS),
    readFile(path.join(deps.config.promptsDir, "lessons.md"), "utf8"),
  ]);
  const systemPrompt = lanePrompt(template, { lane, rules: "" });
  const res = await runAgent(
    {
      db: deps.db,
      agent: deps.agent,
      dailyBudgetUsd: deps.config.dailyClaudeBudgetUsd,
      timeZone: deps.config.timezone,
      budgets: deps.config.budgets,
    },
    {
      purpose: "lessons",
      sourceId: null,
      lane: lane.id,
      model: deps.config.storyBrain.model,
      systemPrompt,
      prompt: buildLessonsPrompt(current, fresh, earlier),
      jsonSchema: lessonsJsonSchema(),
      ...LESSONS_CAPS,
      signal: opts.signal,
      ...paidKey,
    },
  );
  if (res.outcome !== "success") throw new LessonsFailed(describeStop(res));
  const out = LessonsOutput.safeParse(res.output);
  if (!out.success) {
    const issues = out.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
    throw new LessonsFailed(`the output didn't match the schema: ${issues.slice(0, 3).join("; ")}`);
  }
  const changed = await applyLessonOps(deps.db, out.data.ops, fresh);
  return { lane: lane.id, reviews: fresh.length, changed, summary: clean(out.data.summary) };
}
