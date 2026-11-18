// The memory engine in Telegram (WP 0.7): /feedback, /backlog, /lesson,
// /forget, and the stage lines /stats adds. Nothing in the memory is hidden
// from Rye. See docs/plans/wp-0.7-memory.md.
import { fileBacklog, isBacklogStatus, openBacklog, setBacklogStatus } from "../shared/backlog.ts";
import { eventsById, heardLine, kindPrefix, PLATFORM_LABEL, recordFeedback, sentence } from "../shared/feedback-events.ts";
import { quoted, reviewLine, reviewsById } from "../shared/feedback.ts";
import type { Platform } from "../shared/config.ts";
import { laneFromText, laneOf, parseLaneArg, type LaneId } from "../shared/lanes.ts";
import { monthOf, monthSpend } from "../shared/ledger.ts";
import { ACTIVE_LESSONS, forgetLesson, getLesson, lessonHistory, loadedRank, type LessonOpName } from "../shared/lessons.ts";
import { costPerPiece, stageMetricsFor, type StageSummary } from "../shared/metrics.ts";
import type { Ctx } from "./context.ts";
import { requestSort } from "./worker.ts";

/** A lane outside the default lane is named; the default lane reads as it always has. */
const named = (ctx: Ctx, lane: LaneId): string | null => (lane === ctx.deps.config.defaultLane ? null : laneOf(lane).label);

/** "Nov 17", in the Studio's time zone. */
const day = (ctx: Ctx, at: Date): string =>
  new Intl.DateTimeFormat("en-US", { timeZone: ctx.deps.config.timezone, month: "short", day: "numeric" }).format(at);

/** "3", "#3" */
const idArg = (arg: string): number | null => {
  const m = /^#?(\d+)$/.exec(arg.trim());
  return m ? Number(m[1]) : null;
};

/**
 * /feedback <text>: a note on anything. A hashtag picks the lane. "bug:",
 * "process:" or "taste:" in front sorts it at once; otherwise the sorter
 * files it within seconds, and Rye hears back in one line from there.
 */
export async function feedbackCommand(ctx: Ctx, args: string): Promise<void> {
  const { db, messenger, config } = ctx.deps;
  if (!args.trim()) return void (await messenger.send("Usage: /feedback <text>"));
  const lane = laneFromText(args)?.lane ?? config.defaultLane;
  // The kind may follow a lane tag: "#seeds bug: ...". Rye's words are saved whole.
  const tags = /^(\s*#[\w-]+\s+)*/.exec(args)?.[0] ?? "";
  const { kind, text: said } = kindPrefix(args.slice(tags.length));
  if (!said.trim()) return void (await messenger.send("Usage: /feedback <text>"));
  if (kind) {
    const e = await recordFeedback(db, { lane, text: args, kind, summary: said.trim(), via: "telegram" });
    await fileBacklog(db, e);
    await messenger.send(heardLine(e, config.defaultLane));
    return;
  }
  await recordFeedback(db, { lane, text: args, via: "telegram", confirm: true });
  // While the sorter waits out a failure, the note waits with it; Rye hears that now, and the line once it is sorted.
  if (!(await requestSort(db))) await messenger.send("Saved. Sorting is paused after a failure; this note gets sorted on the next try.");
}

const BACKLOG_FOOTER = "/backlog done 3 closes one. Also: planned, wontfix, open.";
const BACKLOG_USAGE = "Usage: /backlog, /backlog seeds, or /backlog done 3 (or planned, wontfix, open)";

/** /backlog [lane], /backlog done|planned|wontfix|open <id>. */
export async function backlogCommand(ctx: Ctx, args: string): Promise<void> {
  const { db, messenger } = ctx.deps;
  const [verb = "", rest = ""] = args.trim().split(/\s+(.*)/s);
  if (verb && isBacklogStatus(verb)) {
    const id = idArg(rest);
    if (id === null) return void (await messenger.send(`Which one? /backlog ${verb} 3`));
    const item = await setBacklogStatus(db, id, verb);
    await messenger.send(item ? `Backlog ${id} is ${verb}: ${sentence(item.summary)}` : `No backlog item ${id}.`);
    return;
  }
  const lane = verb ? parseLaneArg(verb) : null;
  if (verb && (!lane || rest.trim())) return void (await messenger.send(BACKLOG_USAGE));
  const items = await openBacklog(db, lane);
  if (items.length === 0) return void (await messenger.send(lane ? `The ${laneOf(lane).label} backlog is empty.` : "The backlog is empty."));
  const line = (b: (typeof items)[number]) => {
    const where = !lane && named(ctx, laneOf(b.lane).id) ? `(${laneOf(b.lane).label}) ` : "";
    return `${b.id}. [${b.kind}] ${where}${b.summary} (${b.status})`;
  };
  await messenger.send([`${lane ? `${laneOf(lane).label} backlog` : "Backlog"}, open and planned:`, ...items.map(line), BACKLOG_FOOTER].join("\n"));
}

const DID: Record<LessonOpName, string> = {
  add: "added by the lessons run",
  edit: "sharpened by the lessons run",
  confirm: "confirmed by the lessons run",
  contradict: "contradicted by the lessons run",
  retire: "retired by the lessons run",
  forget: "dropped by you",
};

/** 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st. */
const ordinal = (n: number): string => {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const end = teen ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n}${end}`;
};

/** /lesson <id>: the lesson, its counts and status, the reviews and notes behind it, and every change to it. Retired ones too. */
export async function lessonCommand(ctx: Ctx, args: string): Promise<void> {
  const { db, messenger } = ctx.deps;
  const id = idArg(args);
  if (id === null) return void (await messenger.send("Which one? /lesson 3"));
  const l = await getLesson(db, id);
  if (!l) return void (await messenger.send(`No lesson ${id}.`));
  const lane = laneOf(l.lane);
  const [reviews, notes, history, rank] = await Promise.all([
    reviewsById(db, l.evidence),
    eventsById(db, l.evidenceEvents ?? []),
    lessonHistory(db, l.id),
    loadedRank(db, l),
  ]);
  const scope = [lane.label, `stage ${l.stage}`, l.platform ? `${PLATFORM_LABEL[l.platform as Platform] ?? l.platform} only` : null].filter(Boolean);
  // "In use" means what runs actually load: the top ACTIVE_LESSONS for its stages.
  const status =
    l.status === "retired"
      ? "Retired."
      : rank === null
        ? "Not in use yet: more reviews against than for."
        : rank <= ACTIVE_LESSONS
          ? "In use."
          : `Not loaded now: runs read the top ${ACTIVE_LESSONS}, and this ranks ${ordinal(rank)}.`;
  const evidence = [
    ...reviews.map((r) => `- review ${r.id}: ${reviewLine(r)}`),
    ...notes.map((e) => `- note ${e.id}, ${day(ctx, e.createdAt)}: ${quoted(e.text)}`),
  ];
  await messenger.send(
    [
      `Lesson ${l.id} (${scope.join(", ")}): ${l.text}`,
      `${l.source === "rye" ? "Your own words" : "Learned"}, ${l.helpful} for, ${l.harmful} against. ${status}`,
      ...(evidence.length ? ["Evidence:", ...evidence] : ["No evidence recorded (a lesson from before the memory engine)."]),
      ...(history.length ? ["History:", ...history.map((h) => `- ${day(ctx, h.createdAt)}: ${DID[h.op]}`)] : []),
      ...(l.status === "active" ? [`/forget ${l.id} drops it.`] : []),
    ].join("\n"),
  );
}

/** /forget <id>: retires a lesson, Rye's own included, and logs it. */
export async function forgetCommand(ctx: Ctx, args: string): Promise<void> {
  const { db, messenger } = ctx.deps;
  const id = idArg(args);
  if (id === null) return void (await messenger.send("Which one? /forget 3"));
  const l = await forgetLesson(db, id);
  await messenger.send(l ? `Forgot lesson ${id}: ${l.text}` : `No active lesson ${id}.`);
}

/** How Rye reads a stage (a gate kind). */
const STAGE_NAME: Record<string, string> = { clip_review: "Clip cards", longform_review: "Long-form", order_plan: "Order sheets", fine_cut: "Fine cuts" };
const stageName = (stage: string): string => STAGE_NAME[stage] ?? stage.charAt(0).toUpperCase() + stage.slice(1).replace(/_/g, " ");

/** "45 s", "7.5 min", "2.0 h", "1.5 days" */
export function duration(sec: number): string {
  if (sec < 90) return `${Math.round(sec)} s`;
  if (sec < 90 * 60) return `${(sec / 60).toFixed(1)} min`;
  if (sec < 48 * 3600) return `${(sec / 3600).toFixed(1)} h`;
  return `${(sec / 86400).toFixed(1)} days`;
}

const pct = (r: number | null): string => (r === null ? "n/a" : `${Math.round(r * 100)}%`);

function stageLine(s: StageSummary): string {
  const time = s.medianDecisionSec === null ? "" : `, ${duration(s.medianDecisionSec)} to decide`;
  // A trial's blind pick (WP 0.8) has no Approve or Redo: just how many and how fast.
  if (s.stage === "compare") return `Blind comparisons: ${s.decisions} ${s.decisions === 1 ? "pick" : "picks"}${time}`;
  const pieces = `${s.pieces} ${s.pieces === 1 ? "piece" : "pieces"}`;
  return `${stageName(s.stage)}: ${pieces}, ${pct(s.firstPassApproveRate)} approved first time, ${pct(s.redoRate)} Redos${time}`;
}

/** The lines /stats adds: this month's gates per stage in the lane, and the spend per approved piece. Empty with no decisions this month. */
export async function stageStatLines(ctx: Ctx, lane: LaneId): Promise<string[]> {
  const { db, config } = ctx.deps;
  const now = new Date();
  const month = monthOf(now, config.timezone);
  const stages = await stageMetricsFor(db, { lane, from: month.start, to: month.end });
  if (stages.length === 0) return [];
  const spend = (await monthSpend({ db, timeZone: config.timezone }, now)).lanes[lane];
  const spent = (spend?.budgetedUsd ?? 0) + (spend?.runningUsd ?? 0);
  const perPiece = costPerPiece(spent, stages.reduce((n, s) => n + s.approved, 0));
  return [
    "This month at your gates:",
    ...stages.map(stageLine),
    `Spend this month: $${spent.toFixed(2)}${perPiece === null ? ", nothing approved yet" : `, $${perPiece.toFixed(2)} per approved piece`}`,
  ];
}
