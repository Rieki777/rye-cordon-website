// The lessons stage: folds Rye's new reviews and taste notes into the
// lessons every agent run follows, by a few small operations with counters.
// It never rewrites the list: one rewrite can shrink a good list to almost
// nothing (ACE, arXiv 2510.04618). Rye's own rules are kept word for word.
// Each run belongs to one lane: it reads that lane's reviews, notes and
// lessons and writes lessons for that lane only. Every change it makes is
// logged in lesson_ops.
//
// Notes are the taste notes in feedback_events that came with no review
// (/feedback, later the review room and MCP). A note that came with a review
// (a Redo note, a Kill's why) arrives as that review, so nothing is read twice.
import { and, eq, inArray, isNull } from "drizzle-orm";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { describeStop, runAgent, stopped, type AgentRunner } from "../../shared/agent.ts";
import type { Config } from "../../shared/config.ts";
import { PLATFORM_NAMES, resolvePlatform } from "../../shared/platforms.ts";
import { plainJsonSchema } from "../../shared/contract.ts";
import type { Db } from "../../shared/db/client.ts";
import { LESSON_SCOPES, LESSON_SOURCES, LESSON_STAGES, feedback, feedbackEvents, lessons } from "../../shared/db/schema.ts";
import { fromMetrics, unfoldedTaste, type FeedbackEvent } from "../../shared/feedback-events.ts";
import { earlierFeedback, reviewLine, unfoldedFeedback, type FeedbackRow } from "../../shared/feedback.ts";
import { DATA_RULE, fence } from "../../shared/fence.ts";
import { paidCallKey } from "../../shared/jobs.ts";
import { noEmDash } from "../../shared/kayfabe.ts";
import { laneOf, type LaneId } from "../../shared/lanes.ts";
import { lanePrompt } from "../../shared/learning-docs.ts";
import { ALL_STAGES, STAGE_FOR_SCOPE, forgottenLessons, lessonsFor, logLessonOp, type Lesson, type LessonOpName } from "../../shared/lessons.ts";

/** Required on every run; never defaults (CLAUDE.md rule 5). */
export const LESSONS_CAPS = { maxTurns: 4, maxBudgetUsd: 0.5 } as const;
/** A run starts once this many reviews and notes are waiting, */
export const RUN_AFTER_REVIEWS = 5;
/** or once the oldest waiting one is this old. */
export const RUN_AFTER_MS = 24 * 60 * 60_000;
/** Earlier reviews a run sees, for context. */
const EARLIER_REVIEWS = 30;
/** Every live lesson the run may confirm, contradict, sharpen or retire. */
const LIVE_LESSONS = 200;
/**
 * A run reads at most this many reviews, and this many notes, oldest first.
 * A big backlog drains over several capped runs instead of one run that
 * can't fit its budget and so never finishes.
 */
export const LESSONS_BATCH = 40;

export type LessonsDeps = { db: Db; agent: AgentRunner; config: Config };

export class LessonsFailed extends Error {}

/** waiting is reviews and notes, in any order. A /lessons refresh (forced) runs on any. */
export function shouldRun(waiting: readonly { createdAt: Date }[], opts: { now?: Date; forced?: boolean } = {}): boolean {
  if (waiting.length === 0) return false;
  const oldest = Math.min(...waiting.map((w) => w.createdAt.getTime()));
  const age = (opts.now ?? new Date()).getTime() - oldest;
  return opts.forced === true || waiting.length >= RUN_AFTER_REVIEWS || age >= RUN_AFTER_MS;
}

// One object type with optional fields, since the model's schema can't use
// oneOf. add needs text and scope (and may set a stage and a platform); edit
// an id and text; confirm, contradict and retire an id. review_ids and
// note_ids are the new reviews and notes behind the change.
const LessonOp = z.object({
  op: z.enum(["add", "edit", "confirm", "contradict", "retire"]),
  id: z.number().int().optional(),
  text: z.string().optional(),
  scope: z.enum(LESSON_SCOPES).optional(),
  stage: z.enum(LESSON_STAGES).optional(),
  // The profile ids, and the old names a model may still answer with; stored as the id (resolvePlatform).
  platform: z.enum(PLATFORM_NAMES).optional(),
  source: z.enum(LESSON_SOURCES).optional(),
  review_ids: z.array(z.number().int()).optional(),
  note_ids: z.array(z.number().int()).optional(),
});
export type LessonOp = z.infer<typeof LessonOp>;

export const LessonsOutput = z.object({ ops: z.array(LessonOp), summary: z.string() });

export const lessonsJsonSchema = (): Record<string, unknown> => plainJsonSchema(LessonsOutput);

/** A lesson's scope in the prompt: its stage, and its platform if it has one. */
const scopeOf = (l: Lesson): string => `${l.scope}, stage ${l.stage}${l.platform ? `, platform ${l.platform}` : ""}`;

/** One note in the prompt, with what is known about it. */
function noteLine(e: FeedbackEvent): string {
  const known = [e.stage ? `stage ${e.stage}` : null, e.platform ? `platform ${e.platform}` : null, e.target ? `about ${e.target}` : null]
    .filter(Boolean)
    .join(", ");
  // Upgrades v2 item 9: a note the weekly digest made from a post's numbers is evidence, not Rye's words.
  const said = fromMetrics(e) ? "the numbers, not Rye's words" : "Rye's words";
  return `- note ${e.id}${known ? ` (${known})` : ""}: ${said}: ${JSON.stringify(e.text)}`;
}

/** The run's input: the lessons as they stand, the new reviews and notes in full, and earlier reviews for context. */
export function buildLessonsPrompt(
  current: readonly Lesson[],
  fresh: readonly FeedbackRow[],
  earlier: readonly FeedbackRow[],
  notes: readonly FeedbackEvent[] = [],
  forgotten: readonly Lesson[] = [],
): string {
  // Red-team M13: Rye's words, the clips and the lessons made from them are fenced as data.
  const orNone = (name: string, lines: string[]) => (lines.length ? fence(name, lines.join("\n")) : "(none yet)");
  return [
    DATA_RULE,
    "# Current lessons",
    orNone("current lessons", current.map((l) => `- id ${l.id} (${l.source}, ${scopeOf(l)}, helpful ${l.helpful}, harmful ${l.harmful}): ${l.text}`)),
    ...(forgotten.length
      ? ["# Lessons Rye removed", "Rye removed these. Never add them again, in any wording.", fence("removed lessons", forgotten.map((l) => `- ${l.text}`).join("\n"))]
      : []),
    "# New reviews",
    "Oldest first. Cite these ids in review_ids.",
    orNone(
      "new reviews",
      fresh.map((r) => `- review ${r.id}: ${r.verdict}. Rye's words: ${r.text ? JSON.stringify(r.text) : "none"}\n  clip: ${JSON.stringify(r.clip)}`),
    ),
    "# New notes",
    "Rye's taste notes outside a review, oldest first. Cite these ids in note_ids.",
    orNone("new notes", notes.map(noteLine)),
    "# Earlier reviews",
    "For context only.",
    orNone("earlier reviews", earlier.map((r) => `- review ${r.id}: ${reviewLine(r)}`)),
  ].join("\n\n");
}

/** As stored: trimmed, and em-dashes become commas. */
const clean = (text: string | undefined): string => noEmDash(text ?? "").trim();

/** For the word-for-word check: case, punctuation and curly apostrophes don't count. */
const words = (text: string): string =>
  ` ${clean(text).replace(/[‘’]/g, "'").toLowerCase().replace(/[^\p{L}\p{N}']+/gu, " ").trim()} `;

/** Where a sentence or clause ends: . ! ? ; : , a dash, or a line break. */
const CLAUSE_END = /[.!?;:,\n]|\s[-–]\s/;

/**
 * Rye's own rule must be Rye's words: one clause or sentence he wrote on a
 * review or note it cites, or a run of them, whole. A piece of a clause
 * doesn't count, so "Keep it short" is not in "don't keep it short".
 */
export function quotesRye(text: string, said: readonly string[]): boolean {
  const rule = words(text).trim();
  if (rule === "") return false;
  return said.some((s) => {
    const clauses = clean(s)
      .split(CLAUSE_END)
      .map((c) => words(c).trim())
      .filter(Boolean);
    for (let i = 0; i < clauses.length; i++) {
      let run = "";
      for (let j = i; j < clauses.length; j++) {
        run = run ? `${run} ${clauses[j]}` : clauses[j]!;
        if (run === rule) return true;
        if (run.length >= rule.length) break;
      }
    }
    return false;
  });
}

/** For the forgotten check: the same words, whatever the case and punctuation. */
const sameWords = (a: string, b: string): boolean => words(a).trim() !== "" && words(a) === words(b);

type Step = { insert: typeof lessons.$inferInsert } | { update: Partial<Lesson> } | { ignore: string };

/** What an op cites from this run: its reviews and notes, and Rye's words on them. */
type Cited = { reviews: number[]; notes: number[]; said: string[] };
const count = (c: Cited): number => c.reviews.length + c.notes.length;

/**
 * What one operation does, decided before anything is written. Rye's own
 * rules are never edited or retired by a run; a run can only count reviews
 * and notes for or against them.
 */
function stepFor(op: LessonOp, lesson: Lesson | undefined, cited: Cited, lane: LaneId, forgotten: readonly Lesson[], planReviews: ReadonlySet<number> = new Set()): Step {
  const text = clean(op.text);
  switch (op.op) {
    case "add": {
      if (!text || !op.scope) return { ignore: "it needs text and a scope" };
      if (count(cited) === 0) return { ignore: "it cites none of this run's reviews or notes" };
      const removed = forgotten.find((f) => sameWords(f.text, text));
      if (removed) return { ignore: `Rye removed this lesson (${removed.id})` };
      // A rule in Rye's own words must be Rye's words; otherwise it is learned like any other.
      const rye = op.source === "rye" && quotesRye(text, cited.said);
      return {
        insert: {
          text,
          lane,
          scope: op.scope,
          // M1 1.2: a lesson drawn only from order-plan reviews is for the planner (stage order).
          stage: op.stage ?? (cited.reviews.length > 0 && cited.notes.length === 0 && cited.reviews.every((id) => planReviews.has(id)) ? "order" : STAGE_FOR_SCOPE[op.scope]),
          platform: resolvePlatform(op.platform),
          source: rye ? "rye" : "learned",
          helpful: count(cited),
          evidence: cited.reviews,
          evidenceEvents: cited.notes.length ? cited.notes : null,
        },
      };
    }
    case "edit":
    case "retire":
      if (!lesson) return { ignore: "no such lesson" };
      if (lesson.source === "rye") return { ignore: "Rye's own rules change only when Rye drops them" };
      if (op.op === "retire") return { update: { status: "retired" } };
      if (!text) return { ignore: "it needs text" };
      return {
        update: {
          text,
          helpful: lesson.helpful + count(cited),
          evidence: [...new Set([...lesson.evidence, ...cited.reviews])],
          ...(cited.notes.length ? { evidenceEvents: [...new Set([...(lesson.evidenceEvents ?? []), ...cited.notes])] } : {}),
        },
      };
    case "confirm":
    case "contradict": {
      if (!lesson) return { ignore: "no such lesson" };
      if (count(cited) === 0) return { ignore: "it cites none of this run's reviews or notes" };
      const notes = cited.notes.length ? { evidenceEvents: [...new Set([...(lesson.evidenceEvents ?? []), ...cited.notes])] } : {};
      return {
        update: op.op === "confirm" ? { helpful: lesson.helpful + count(cited), ...notes } : { harmful: lesson.harmful + count(cited), ...notes },
      };
    }
  }
}

/** Another run folded these reviews or notes first: two processes overlap during a deploy. */
class Raced extends Error {}

/** The one lane a run's reviews and notes belong to. A run never mixes lanes. */
function laneOfRun(reviews: readonly FeedbackRow[], notes: readonly FeedbackEvent[]): LaneId {
  const lanes = [...new Set([...reviews.map((r) => r.lane), ...notes.map((n) => n.lane)])];
  if (lanes.length !== 1) throw new LessonsFailed(`a lessons run needs reviews and notes from exactly one lane, not ${lanes.length}`);
  return laneOf(lanes[0] ?? "").id;
}

/**
 * Applies a run's operations and folds its reviews and notes in, in one
 * transaction. Returns how many lessons changed. The run's lane is its
 * reviews' and notes' lane: only its lessons can change, and new lessons join
 * it. Operations on unknown or retired lessons, or another lane's, and any
 * missing what they need, are ignored with a log line. If another run already
 * folded these reviews or notes, nothing changes. Every change is logged.
 */
export async function applyLessonOps(
  db: Db,
  ops: readonly LessonOp[],
  reviews: readonly FeedbackRow[],
  now = new Date(),
  notes: readonly FeedbackEvent[] = [],
): Promise<number> {
  if (reviews.length === 0 && notes.length === 0) return 0;
  const lane = laneOfRun(reviews, notes);
  const reviewIds = reviews.map((r) => r.id);
  // M1 1.2: reviews of an order's plan, which teach the planner.
  const planReviews = new Set(reviews.filter((r) => "kind" in r.clip && r.clip.kind === "plan").map((r) => r.id));
  const noteIds = notes.map((n) => n.id);
  try {
    return await db.transaction(async (tx) => {
      if (reviewIds.length) {
        const [folded] = await tx
          .update(feedback)
          .set({ foldedAt: now })
          .where(and(inArray(feedback.id, reviewIds), isNull(feedback.foldedAt)));
        if (folded.affectedRows !== reviewIds.length) throw new Raced();
      }
      if (noteIds.length) {
        const [folded] = await tx
          .update(feedbackEvents)
          .set({ foldedAt: now })
          .where(and(inArray(feedbackEvents.id, noteIds), isNull(feedbackEvents.foldedAt)));
        if (folded.affectedRows !== noteIds.length) throw new Raced();
      }
      const live = new Map(
        (await tx.select().from(lessons).where(and(eq(lessons.status, "active"), eq(lessons.lane, lane)))).map((l) => [l.id, l]),
      );
      const forgotten = await forgottenLessons(tx, lane);
      let changed = 0;
      for (const op of ops) {
        const citedReviews = [...new Set(op.review_ids ?? [])].filter((id) => reviewIds.includes(id));
        const citedNotes = [...new Set(op.note_ids ?? [])].filter((id) => noteIds.includes(id));
        const said = [
          ...reviews.filter((r) => citedReviews.includes(r.id)).flatMap((r) => (r.text ? [r.text] : [])),
          // A note made from the numbers is never Rye's words, so it can't make one of his rules.
          ...notes.filter((n) => citedNotes.includes(n.id) && !fromMetrics(n)).map((n) => n.text),
        ];
        const lesson = op.id === undefined ? undefined : live.get(op.id);
        const step = stepFor(op, lesson, { reviews: citedReviews, notes: citedNotes, said }, lane, forgotten, planReviews);
        if ("ignore" in step) {
          console.warn(`Lessons: ignored ${op.op}${op.id === undefined ? "" : ` ${op.id}`}: ${step.ignore}`);
          continue;
        }
        let lessonId: number;
        let text: string | null = null;
        if ("insert" in step) {
          const [saved] = await tx.insert(lessons).values(step.insert).$returningId();
          lessonId = saved.id;
          text = step.insert.text;
        } else if (lesson) {
          await tx.update(lessons).set(step.update).where(eq(lessons.id, lesson.id));
          if (step.update.status === "retired") live.delete(lesson.id);
          else live.set(lesson.id, { ...lesson, ...step.update });
          lessonId = lesson.id;
          text = op.op === "edit" ? (step.update.text ?? null) : null;
        } else {
          continue;
        }
        await logLessonOp(
          tx,
          { lessonId, lane, op: op.op as LessonOpName, by: "lessons run", reviewIds: citedReviews, eventIds: citedNotes, text },
          now,
        );
        changed++;
      }
      return changed;
    });
  } catch (err) {
    if (!(err instanceof Raced)) throw err;
    console.warn("Lessons: another run already read these reviews or notes, so this run changed nothing.");
    return 0;
  }
}

export type LearnResult = { lane: LaneId; reviews: number; notes: number; changed: number; summary: string };

/** The paid key's step: the reviews and notes this run folds in, so a retry over the same ones keeps it. */
function runStep(reviews: readonly { id: number }[], notes: readonly { id: number }[]): string {
  const span = (rows: readonly { id: number }[]) => {
    const ids = rows.map((r) => r.id);
    return `${Math.min(...ids)}-${Math.max(...ids)}-${ids.length}`;
  };
  const r = reviews.length ? span(reviews) : "";
  const n = notes.length ? `n${span(notes)}` : "";
  return `claude-${[r, n].filter(Boolean).join("-")}`;
}

/**
 * One lessons run over one lane's waiting reviews and taste notes, if a run
 * is due (or forced by /lessons refresh). Null when none was due. Throws
 * LessonsFailed when the run stops early or returns something else; its
 * reviews and notes then stay waiting.
 */
export async function learn(
  deps: LessonsDeps,
  opts: { lane: LaneId; forced?: boolean; signal?: AbortSignal; jobKey?: string },
): Promise<LearnResult | null> {
  const now = new Date();
  const lane = laneOf(opts.lane);
  const [fresh, notes] = await Promise.all([
    unfoldedFeedback(deps.db, { lane: lane.id, now, all: opts.forced, limit: LESSONS_BATCH }),
    unfoldedTaste(deps.db, lane.id, LESSONS_BATCH),
  ]);
  if (!shouldRun([...fresh, ...notes], { now, forced: opts.forced })) return null;
  // The lessons job recurs on one row, so the paid key names the reviews and
  // notes this run folds in: a retry over the same ones keeps it, new ones change it.
  const paidKey = opts.jobKey ? { idempotencyKey: paidCallKey(opts.jobKey, runStep(fresh, notes)) } : {};
  const [current, earlier, forgotten, template] = await Promise.all([
    lessonsFor(deps.db, { lane: lane.id, stage: ALL_STAGES, all: true, limit: LIVE_LESSONS }),
    earlierFeedback(deps.db, lane.id, EARLIER_REVIEWS),
    forgottenLessons(deps.db, lane.id),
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
      prompt: buildLessonsPrompt(current, fresh, earlier, notes, forgotten),
      jsonSchema: lessonsJsonSchema(),
      ...LESSONS_CAPS,
      signal: opts.signal,
      ...paidKey,
    },
  );
  if (res.outcome !== "success") throw stopped(new LessonsFailed(describeStop(res)), res);
  const out = LessonsOutput.safeParse(res.output);
  if (!out.success) {
    const issues = out.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
    throw new LessonsFailed(`the output didn't match the schema: ${issues.slice(0, 3).join("; ")}`);
  }
  const changed = await applyLessonOps(deps.db, out.data.ops, fresh, new Date(), notes);
  return { lane: lane.id, reviews: fresh.length, notes: notes.length, changed, summary: clean(out.data.summary) };
}
