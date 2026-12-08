import {
  bigint,
  boolean,
  char,
  datetime,
  decimal,
  double,
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  mysqlView,
  primaryKey,
  text,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";
import { sql } from "drizzle-orm";
import type { Snapshot } from "../feedback.ts";
import type { Recipe } from "../stations.ts";
import { DEFAULT_LANE_ID, FORMATS } from "../lanes.ts";
// M1 1.6b: package
import type { PackageFields } from "../packages.ts";
// Upgrades v2 item 9: the weekly numbers digest
import type { PostMetrics } from "../post-metrics.ts";

export const UPLOAD_STATUSES = ["receiving", "received", "transcribed", "briefed", "cut", "failed", "killed"] as const;
export const CLIP_STATES = ["drafted", "in_review", "redo", "approved", "killed"] as const;
export const CANON_TYPES = ["lore", "catchphrase", "bit", "character", "callback"] as const;
export const VERDICTS = ["approve", "redo", "kill", "note"] as const;
export const LESSON_SCOPES = ["clips", "edit", "captions", "longform", "general"] as const;
export const LESSON_SOURCES = ["learned", "rye"] as const;
/** Where in the making a lesson applies. The story brain reads story, edit and package. M1 adds order (G0), enhance and critic (0012). */
export const LESSON_STAGES = ["story", "bible", "board", "shot", "edit", "package", "order", "enhance", "critic"] as const;

// Every timestamp is set from JS (UTC), never by a MySQL default, so the
// server's time zone can never skew them.
const createdAt = () => datetime("created_at", { fsp: 3 }).notNull().$defaultFn(() => new Date());
const updatedAt = () =>
  datetime("updated_at", { fsp: 3 })
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date());

// Lanes (WP 0.1). Every row that feeds or comes from an agent run names its
// lane (shared/lanes.ts); rows from before lanes are Divine Union's.
const lane = () => varchar("lane", { length: 32 }).notNull().default(DEFAULT_LANE_ID);

export const uploads = mysqlTable(
  "uploads",
  {
    sourceId: varchar("source_id", { length: 26 }).primaryKey(),
    seq: int("seq").autoincrement().notNull().unique(),
    // web: the drop page (M1 1.1), straight to R2.
    origin: mysqlEnum("origin", ["telegram", "drive", "web"]).notNull(),
    originRef: varchar("origin_ref", { length: 255 }).notNull(),
    contentHash: varchar("content_hash", { length: 128 }),
    kind: mysqlEnum("kind", ["media", "idea"]).notNull(),
    r2Key: varchar("r2_key", { length: 512 }).notNull(),
    filename: varchar("filename", { length: 255 }),
    mime: varchar("mime", { length: 128 }).notNull(),
    bytes: bigint("bytes", { mode: "number" }).notNull().default(0),
    note: text("note"),
    lane: lane(),
    // A series inside the lane, such as "ReGen Ship" on Regen Civics.
    series: varchar("series", { length: 64 }),
    status: mysqlEnum("status", UPLOAD_STATUSES).notNull(),
    failedStage: varchar("failed_stage", { length: 32 }),
    lastError: text("last_error"),
    rush: boolean("rush").notNull().default(false),
    ackMessageId: int("ack_message_id"),
    leaseUntil: datetime("lease_until", { fsp: 3 }),
    leaseToken: varchar("lease_token", { length: 26 }),
    // M1 1.1: the order it came with (the drop page). The story brain and cut skip these; 1.2 takes them.
    orderId: varchar("order_id", { length: 26 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("uploads_origin_ref").on(t.origin, t.originRef),
    uniqueIndex("uploads_content_hash").on(t.contentHash),
    index("uploads_status").on(t.status),
    index("uploads_order").on(t.orderId),
  ],
);

export const transcripts = mysqlTable("transcripts", {
  sourceId: varchar("source_id", { length: 26 }).primaryKey(),
  r2Key: varchar("r2_key", { length: 512 }).notNull(),
  engine: mysqlEnum("engine", ["deepgram", "whisper", "synthetic"]).notNull(),
  durationSec: double("duration_sec").notNull(),
  wordCount: int("word_count").notNull(),
  speakers: int("speakers").notNull(),
  createdAt: createdAt(),
});

export const briefs = mysqlTable("briefs", {
  sourceId: varchar("source_id", { length: 26 }).primaryKey(),
  r2Key: varchar("r2_key", { length: 512 }).notNull(),
  // lane and series mirror the brief's. getBrief trusts these over the JSON,
  // so a brief rewritten by pre-lanes code keeps its lane.
  lane: lane(),
  series: varchar("series", { length: 64 }),
  brief: json("brief").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const clips = mysqlTable(
  "clips",
  {
    clipId: varchar("clip_id", { length: 40 }).primaryKey(),
    sourceId: varchar("source_id", { length: 26 }).notNull(),
    // 1-based clip number; 0 is the long-form.
    n: int("n").notNull(),
    state: mysqlEnum("state", CLIP_STATES).notNull(),
    cardMessageId: int("card_message_id"),
    redoCount: int("redo_count").notNull().default(0),
    redoPromptMessageId: int("redo_prompt_message_id"),
    redoNote: text("redo_note"),
    leaseUntil: datetime("lease_until", { fsp: 3 }),
    leaseToken: varchar("lease_token", { length: 26 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("clips_source").on(t.sourceId), index("clips_state").on(t.state)],
);

export const agentRuns = mysqlTable(
  "agent_runs",
  {
    id: int("id").autoincrement().primaryKey(),
    sourceId: varchar("source_id", { length: 26 }),
    // Null for a run that belongs to no lane, such as /check's.
    lane: varchar("lane", { length: 32 }).default(DEFAULT_LANE_ID),
    purpose: varchar("purpose", { length: 32 }).notNull(),
    model: varchar("model", { length: 64 }).notNull(),
    turns: int("turns").notNull(),
    costUsd: double("cost_usd").notNull(),
    outcome: varchar("outcome", { length: 48 }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("agent_runs_created").on(t.createdAt)],
);

export const canonInbox = mysqlTable("canon_inbox", {
  id: int("id").autoincrement().primaryKey(),
  sourceId: varchar("source_id", { length: 26 }),
  lane: lane(),
  type: mysqlEnum("type", CANON_TYPES).notNull(),
  text: text("text").notNull(),
  status: mysqlEnum("status", ["pending", "approved", "rejected", "merged"]).notNull().default("pending"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// Every Drive file id the poller has handled, including duplicates and
// skipped types, so a file is never announced twice.
export const driveSeen = mysqlTable("drive_seen", {
  fileId: varchar("file_id", { length: 128 }).primaryKey(),
  createdAt: createdAt(),
});

// Small facts the app keeps between runs, such as having moved the bot off
// Telegram's cloud server.
export const appState = mysqlTable("app_state", {
  key: varchar("key", { length: 64 }).primaryKey(),
  value: text("value").notNull(),
  updatedAt: updatedAt(),
});

// Rye's reviews: every Approve, Redo note, Kill and reply to a card, with
// the card as Rye saw it. The lessons stage reads the ones not yet folded in.
export const feedback = mysqlTable(
  "feedback",
  {
    id: int("id").autoincrement().primaryKey(),
    clipId: varchar("clip_id", { length: 40 }).notNull(),
    sourceId: varchar("source_id", { length: 26 }).notNull(),
    lane: lane(),
    verdict: mysqlEnum("verdict", VERDICTS).notNull(),
    // The Redo note, the Kill's reason, or the reply to the card.
    text: text("text"),
    // The "why?" asked after a Kill, so Rye's answer finds its row.
    promptMessageId: int("prompt_message_id"),
    clip: json("clip").$type<Snapshot>().notNull(),
    // The story brain's guess that Rye approves the clip as is, copied at review time.
    approveOdds: double("approve_odds"),
    // No Redo came before this verdict: Rye's first call on the clip.
    firstPass: boolean("first_pass").notNull(),
    // When a lessons run read it.
    foldedAt: datetime("folded_at", { fsp: 3 }),
    // The gate this verdict decided (WP 0.4). Null for reviews from before gates and for replies to a card.
    gateId: varchar("gate_id", { length: 26 }),
    createdAt: createdAt(),
  },
  (t) => [index("feedback_folded").on(t.foldedAt), index("feedback_created").on(t.createdAt), index("feedback_gate").on(t.gateId)],
);

// What the story brain has learned from the reviews, one rule per row. Runs
// change it by small operations; nothing is rewritten wholesale.
export const lessons = mysqlTable("lessons", {
  id: int("id").autoincrement().primaryKey(),
  text: text("text").notNull(),
  lane: lane(),
  scope: mysqlEnum("scope", LESSON_SCOPES).notNull(),
  stage: mysqlEnum("stage", LESSON_STAGES).notNull().default("story"),
  // rye: Rye's own words, kept word for word. learned: the lessons run's.
  source: mysqlEnum("source", LESSON_SOURCES).notNull(),
  // Reviews for and against it.
  helpful: int("helpful").notNull().default(0),
  harmful: int("harmful").notNull().default(0),
  // The platform it is for (a config PLATFORMS value). Null: every platform (WP 0.7).
  platform: varchar("platform", { length: 32 }),
  // The feedback ids behind it.
  evidence: json("evidence").$type<number[]>().notNull(),
  // The feedback_events ids behind it: Rye's notes that are not reviews (WP 0.7). Null: none.
  evidenceEvents: json("evidence_events").$type<number[]>(),
  status: mysqlEnum("status", ["active", "retired"]).notNull().default("active"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const JOB_STATUSES = ["queued", "running", "done", "failed", "dead"] as const;

// One unit of work for a worker: a stage on an upload, a Redo on a clip, a
// lessons run, and soon a render or a provider poll. uploads.status and
// clips.state stay the record of where work is; a job is how a worker gets
// to run the next step. shared/jobs.ts is the only writer.
// M10: Rye's messages that Telegram refused, sent again with backoff
// (shared/outbox.ts). A sent row is deleted.
export const outbox = mysqlTable(
  "outbox",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    text: text("text").notNull(),
    attempts: int("attempts").notNull().default(0),
    lastError: text("last_error"),
    nextAt: datetime("next_at", { fsp: 3 }).notNull(),
    createdAt: datetime("created_at", { fsp: 3 }).notNull(),
  },
  (t) => [index("outbox_next").on(t.nextAt)],
);

export const jobs = mysqlTable(
  "jobs",
  {
    id: varchar("id", { length: 26 }).primaryKey(),
    kind: varchar("kind", { length: 32 }).notNull(),
    // What the job works on: an upload's source_id, a clip id, "all".
    subject: varchar("subject", { length: 64 }).notNull(),
    // The lane of the upload or clip it works on (shared/lanes.ts). Null for
    // work outside one lane: the recurring lessons run, which visits each lane.
    laneId: varchar("lane_id", { length: 64 }),
    payload: json("payload").$type<Record<string, unknown>>().notNull(),
    status: mysqlEnum("status", JOB_STATUSES).notNull(),
    priority: int("priority").notNull().default(0),
    // Claims so far; a hand-back at shutdown or a budget wait doesn't count.
    attempts: int("attempts").notNull().default(0),
    maxAttempts: int("max_attempts").notNull(),
    runAfter: datetime("run_after", { fsp: 3 }).notNull(),
    leaseUntil: datetime("lease_until", { fsp: 3 }),
    leaseToken: varchar("lease_token", { length: 26 }),
    heartbeatAt: datetime("heartbeat_at", { fsp: 3 }),
    // A retry or a double tap finds the job already there, so nothing runs or pays twice.
    idempotencyKey: varchar("idempotency_key", { length: 191 }).notNull(),
    parentId: varchar("parent_id", { length: 26 }),
    // Children not yet done or dead. A parent is claimable only at 0.
    pendingChildren: int("pending_children").notNull().default(0),
    lastError: text("last_error"),
    // What a dead job's consequences add to its alert (" /retry 42"), saved
    // once they have run, so a resent alert says the same thing.
    deadNote: text("dead_note"),
    // The recipe the station ran with (shared/stations.ts, WP 0.8), so any output traces to it.
    recipe: json("recipe").$type<Recipe>(),
    // When Rye was told this job is dead, so he is told once.
    alertedAt: datetime("alerted_at", { fsp: 3 }),
    // H7: leases this job lost to a process that stopped (a crash, a restart,
    // an out-of-memory kill). The first FREE_RECLAIMS don't count as attempts.
    leaseLosses: int("lease_losses").notNull().default(0),
    // H7: set when a run was cut short by a restart (a lease reclaimed, or
    // handed back at shutdown); the next claim sees it and clears it.
    interruptedAt: datetime("interrupted_at", { fsp: 3 }),
    finishedAt: datetime("finished_at", { fsp: 3 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("jobs_idempotency_key").on(t.idempotencyKey),
    index("jobs_claim").on(t.status, t.kind, t.runAfter),
    index("jobs_subject").on(t.kind, t.subject),
    index("jobs_parent").on(t.parentId),
  ],
);

export const LEDGER_KINDS = ["estimate", "reserve", "actual", "release"] as const;

// Every paid call, Claude's and every provider's (WP 0.3). shared/ledger.ts
// is the only writer. A call is a reserve row, then an actual row (what it
// cost) or a release row (it never ran). An estimate row is a quote and
// never counts. The idempotency key ties a call's rows together; a key can
// carry more than one actual (two runs that shared it both count).
export const spendLedger = mysqlTable(
  "spend_ledger",
  {
    id: int("id").autoincrement().primaryKey(),
    // A lane (shared/lanes.ts), or "reserve" for spend outside every lane.
    laneId: varchar("lane_id", { length: 32 }).notNull(),
    // What the call was for: an upload's source_id, a clip id, an order.
    subject: varchar("subject", { length: 64 }),
    jobId: varchar("job_id", { length: 26 }),
    agentRunId: int("agent_run_id"),
    // "anthropic", "deepgram", and the providers package 0.6 adds.
    provider: varchar("provider", { length: 32 }).notNull(),
    kind: mysqlEnum("kind", LEDGER_KINDS).notNull(),
    // Exact to a millionth of a dollar, so a month of small calls adds up right.
    amountUsd: decimal("amount_usd", { precision: 12, scale: 6, mode: "number" }).notNull(),
    // An actual written at the reservation's estimate because the run that
    // held it was lost (a retry found it still open). A real actual for the
    // same key, if that run reports after all, replaces it.
    provisional: boolean("provisional").notNull().default(false),
    idempotencyKey: varchar("idempotency_key", { length: 255 }).notNull(),
    note: varchar("note", { length: 255 }),
    // A shadow trial's candidate call (WP 0.8): its trials.id, so the trial's own cap counts it.
    trialId: int("trial_id"),
    // The order the call worked for (red team H5): its spend counts toward the order's budget.
    orderId: varchar("order_id", { length: 26 }),
    createdAt: createdAt(),
  },
  (t) => [
    index("spend_ledger_trial").on(t.trialId),
    index("spend_ledger_key").on(t.idempotencyKey, t.kind),
    index("spend_ledger_kind_created").on(t.kind, t.createdAt),
    index("spend_ledger_order").on(t.orderId, t.kind),
  ],
);

/** Every decision Rye owes. Today: a clip's card and the long-form's. The rest come with orders and the film engine. */
export const GATE_KINDS = [
  "clip_review",
  "longform_review",
  "order_plan",
  "bible",
  "animatic",
  "budget",
  "shot_exceptions",
  "fine_cut",
  "publish",
  // A shadow trial's pair, judged blind (WP 0.8).
  "compare",
  // M1 1.2: G-final, a piece's review (1.7 gives it effects).
  "piece_review",
  // Red team H5: an order paused at its budget (Raise or Stop here; shared/order-budget.ts).
  "order_budget",
  // Upgrades v2 item 3: a product decision Rye answers on a button card (shared/decision-gate.ts).
  "decision",
] as const;
/** decided: where a compare gate ends, whatever the pick (the pick is on its trial sample). */
export const GATE_STATUSES = ["open", "approved", "redo", "killed", "expired", "decided"] as const;
/** Where a decision or a note came from. */
export const SURFACES = ["telegram", "web", "mcp"] as const;
/**
 * Where a feedback_events row came from: a surface Rye wrote on, or (upgrades
 * v2 item 9) metrics: a post's numbers set against its lane's median by the
 * weekly digest (stations/08-analytics/outliers.ts). Its by is "metrics" too.
 */
export const FEEDBACK_VIAS = [...SURFACES, "metrics"] as const;

// One decision Rye owes on one subject (WP 0.4). Every surface decides it
// through shared/gates.ts decideGate(); shared/status.ts is the only writer
// of status. version goes up on every change, so two surfaces can't both decide.
export const gates = mysqlTable(
  "gates",
  {
    id: varchar("id", { length: 26 }).primaryKey(),
    laneId: varchar("lane_id", { length: 32 }).notNull().default(DEFAULT_LANE_ID),
    kind: mysqlEnum("kind", GATE_KINDS).notNull(),
    // What is being decided: a clip id today, an order or a shot later.
    subjectRef: varchar("subject_ref", { length: 64 }).notNull(),
    status: mysqlEnum("status", GATE_STATUSES).notNull().default("open"),
    decisionNote: text("decision_note"),
    decidedBy: varchar("decided_by", { length: 64 }),
    decidedVia: mysqlEnum("decided_via", SURFACES),
    version: int("version").notNull().default(0),
    // The Telegram card that shows the gate. Display only: nothing is looked up by it.
    tgMessageId: int("tg_message_id"),
    // M1 1.2: what an Approve chose (a hook variant, the platforms kept). 1.7 fills it.
    choice: json("choice").$type<Record<string, unknown>>(),
    // M1 1.7: the subject's version the gate decides (a piece's EDL version). Null for unversioned subjects.
    subjectVersion: int("subject_version"),
    openedAt: datetime("opened_at", { fsp: 3 }).notNull().$defaultFn(() => new Date()),
    decidedAt: datetime("decided_at", { fsp: 3 }),
    // The subject while the gate is open, else null: its unique key allows one open gate per subject.
    openSubject: varchar("open_subject", { length: 64 }).generatedAlwaysAs(sql`(case when \`status\` = 'open' then \`subject_ref\` end)`, {
      mode: "stored",
    }),
  },
  (t) => [
    index("gates_subject").on(t.subjectRef, t.openedAt),
    index("gates_status").on(t.status, t.kind),
    uniqueIndex("gates_one_open").on(t.openSubject),
  ],
);

/** How a note is sorted. unsorted: waiting for the sorter (stations/05-review/sort.ts). */
export const FEEDBACK_KINDS = ["process", "taste", "bug", "unsorted"] as const;

// Every note Rye makes about the work (WP 0.4; the memory engine in WP 0.7):
// a gate decision's note, a reply to a card, /feedback, and later web and
// MCP notes. shared/feedback-events.ts recordFeedback() is the writer.
export const feedbackEvents = mysqlTable(
  "feedback_events",
  {
    id: int("id").autoincrement().primaryKey(),
    lane: lane(),
    // Where in the making it is about (a LESSON_STAGES value, or a later station's name). Null: the workflow itself.
    stage: varchar("stage", { length: 32 }),
    // The platform it is about (a config PLATFORMS value). Null: every platform, or none.
    platform: varchar("platform", { length: 32 }),
    // The exact thing it is about, as "<kind>:<id>" ("clip:01J...-c01", "gate:01J..."). Null: nothing in particular.
    target: varchar("target", { length: 128 }),
    kind: mysqlEnum("kind", FEEDBACK_KINDS).notNull().default("unsorted"),
    text: text("text").notNull(),
    // The sorter's one line: what the Studio heard. Null until sorted.
    summary: varchar("summary", { length: 255 }),
    // The review (feedback row) this note came with. The lessons stage reads that review, not this row.
    reviewId: int("review_id"),
    // Rye hears back in one line once it is sorted.
    confirmPending: boolean("confirm_pending").notNull().default(false),
    // When a lessons run read it.
    foldedAt: datetime("folded_at", { fsp: 3 }),
    by: varchar("by", { length: 64 }).notNull(),
    via: mysqlEnum("via", FEEDBACK_VIAS).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("feedback_events_lane").on(t.lane, t.createdAt), index("feedback_events_kind").on(t.kind, t.lane)],
);

export const LESSON_OPS = ["add", "edit", "confirm", "contradict", "retire", "forget"] as const;

// Every change to a lesson, by a lessons run or by Rye (/forget): the
// lesson's history for /lesson, and the month's lesson changes for the digest.
export const lessonOps = mysqlTable(
  "lesson_ops",
  {
    id: int("id").autoincrement().primaryKey(),
    lessonId: int("lesson_id").notNull(),
    lane: lane(),
    op: mysqlEnum("op", LESSON_OPS).notNull(),
    // "lessons run" or "rye".
    by: varchar("by", { length: 32 }).notNull(),
    reviewIds: json("review_ids").$type<number[]>().notNull(),
    eventIds: json("event_ids").$type<number[]>().notNull(),
    // The lesson's text after an add or an edit.
    text: text("text"),
    createdAt: createdAt(),
  },
  (t) => [index("lesson_ops_lesson").on(t.lessonId), index("lesson_ops_lane").on(t.lane, t.createdAt)],
);

export const BACKLOG_KINDS = ["process", "bug"] as const;
export const BACKLOG_STATUSES = ["open", "planned", "done", "wontfix"] as const;

// The build list: process and bug notes, one row per note (WP 0.7). /backlog shows it.
export const backlog = mysqlTable(
  "backlog",
  {
    id: int("id").autoincrement().primaryKey(),
    lane: lane(),
    kind: mysqlEnum("kind", BACKLOG_KINDS).notNull(),
    // The feedback_events row it came from: one backlog item per note.
    eventId: int("event_id").notNull().unique(),
    summary: varchar("summary", { length: 255 }).notNull(),
    status: mysqlEnum("status", BACKLOG_STATUSES).notNull().default("open"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("backlog_status").on(t.status, t.lane)],
);

// One row per decided gate. Migration 0008_memory creates it by hand; drizzle-kit
// leaves an existing view alone. shared/metrics.ts adds it up per lane and
// stage. first_pass is 1 on the subject's first decided gate.
export const stageMetrics = mysqlView("stage_metrics", {
  gateId: varchar("gate_id", { length: 26 }).notNull(),
  lane: varchar("lane", { length: 32 }).notNull(),
  stage: varchar("stage", { length: 32 }).notNull(),
  subject: varchar("subject", { length: 64 }).notNull(),
  status: varchar("status", { length: 16 }).notNull(),
  firstPass: int("first_pass").notNull(),
  openedAt: datetime("opened_at", { fsp: 3 }).notNull(),
  decidedAt: datetime("decided_at", { fsp: 3 }).notNull(),
  decisionSec: int("decision_sec").notNull(),
}).existing();

export const PROVIDER_CALL_STATUSES = [
  "submitting",
  "running",
  "succeeded",
  "failed",
  "refused",
  "rate_limited",
  "timed_out",
  "interrupted",
] as const;
export const PROVIDER_CALL_MODES = ["inline", "job"] as const;

// One paid generation or enhancement call (WP 0.6). shared/providers/calls.ts
// is the only writer. The idempotency key is the caller's paidCallKey, so a
// retry finds the provider's job id here and polls it instead of paying again.
// handle holds what a poll needs (fal's status and result URLs, say), never a key.
export const providerCalls = mysqlTable(
  "provider_calls",
  {
    id: varchar("id", { length: 26 }).primaryKey(),
    idempotencyKey: varchar("idempotency_key", { length: 191 }).notNull(),
    laneId: varchar("lane_id", { length: 32 }).notNull(),
    // What it was for, in a few words: "shot 3", "voiceover", "check".
    purpose: varchar("purpose", { length: 64 }).notNull(),
    route: varchar("route", { length: 32 }).notNull(),
    provider: varchar("provider", { length: 32 }).notNull(),
    model: varchar("model", { length: 128 }).notNull(),
    op: varchar("op", { length: 32 }).notNull(),
    // inline: the caller polls it. job: a provider_poll job does.
    mode: mysqlEnum("mode", PROVIDER_CALL_MODES).notNull(),
    status: mysqlEnum("status", PROVIDER_CALL_STATUSES).notNull(),
    providerJobId: varchar("provider_job_id", { length: 191 }),
    handle: json("handle").$type<Record<string, unknown>>(),
    // The ledger key the reservation went under (the key, or key#2 for a call made again).
    ledgerKey: varchar("ledger_key", { length: 255 }),
    estimateUsd: decimal("estimate_usd", { precision: 12, scale: 6, mode: "number" }).notNull(),
    // Set once the ledger is settled for this call, so it is settled once.
    costUsd: decimal("cost_usd", { precision: 12, scale: 6, mode: "number" }),
    assets: json("assets").$type<{ r2Key: string | null; url: string | null; contentType: string | null }[]>(),
    // Results that aren't media: embeddings, say.
    data: json("data").$type<unknown>(),
    error: text("error"),
    // refused | rate_limited | failed | timed_out, so a rethrow keeps its type.
    errorKind: varchar("error_kind", { length: 16 }),
    errorStatus: int("error_status"),
    subject: varchar("subject", { length: 64 }),
    jobId: varchar("job_id", { length: 26 }),
    attempts: int("attempts").notNull().default(0),
    submittedAt: datetime("submitted_at", { fsp: 3 }),
    deadlineAt: datetime("deadline_at", { fsp: 3 }),
    finishedAt: datetime("finished_at", { fsp: 3 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("provider_calls_key").on(t.idempotencyKey),
    index("provider_calls_status").on(t.status, t.provider),
    index("provider_calls_sweep").on(t.status, t.mode, t.updatedAt),
  ],
);

export const TRIAL_STATUSES = ["active", "stopped"] as const;
export const TRIAL_DECISIONS = ["adopted", "kept"] as const;
export const SAMPLE_STATUSES = ["passed", "queued", "shown", "decided", "skipped", "failed"] as const;
export const COMPARE_PICKS = ["a", "b", "same", "neither"] as const;
export const COMPARE_VERDICTS = ["current", "candidate", "same", "neither"] as const;

// A shadow trial (WP 0.8): a candidate recipe run beside a station's current
// one on a sample of real jobs. shared/trials.ts is the only writer.
export const trials = mysqlTable(
  "trials",
  {
    id: int("id").autoincrement().primaryKey(),
    station: varchar("station", { length: 32 }).notNull(),
    status: mysqlEnum("status", TRIAL_STATUSES).notNull().default("active"),
    // rye: /trial stop or /trial adopt. cap: the trial reached cap_usd.
    stopReason: varchar("stop_reason", { length: 16 }),
    // Rye's word: adopted switched the station; kept left it as it was. Null until he says.
    decision: mysqlEnum("decision", TRIAL_DECISIONS),
    decidedBy: varchar("decided_by", { length: 64 }),
    currentRecipe: json("current_recipe").$type<Recipe>().notNull(),
    candidateRecipe: json("candidate_recipe").$type<Recipe>().notNull(),
    // Only jobs in this lane are sampled. Null: every lane.
    lane: varchar("lane", { length: 32 }),
    // 1 in this many jobs: the 1st, then every Nth.
    sampleEvery: int("sample_every").notNull(),
    capUsd: decimal("cap_usd", { precision: 12, scale: 6, mode: "number" }).notNull(),
    startedAt: datetime("started_at", { fsp: 3 }).notNull(),
    stoppedAt: datetime("stopped_at", { fsp: 3 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("trials_station").on(t.station, t.status)],
);

// One job a trial saw (WP 0.8). Sampled ones carry both outputs, the compare
// gate and Rye's pick. A (trial, subject) pair is counted once.
export const trialSamples = mysqlTable(
  "trial_samples",
  {
    id: varchar("id", { length: 26 }).primaryKey(),
    trialId: int("trial_id").notNull(),
    // What the station worked on: an upload's source_id.
    subject: varchar("subject", { length: 64 }).notNull(),
    lane: varchar("lane", { length: 32 }).notNull(),
    seq: int("seq").notNull(),
    status: mysqlEnum("status", SAMPLE_STATUSES).notNull(),
    // R2 snapshots under trials/<trial>/<sample>/. Nothing downstream reads them.
    currentKey: varchar("current_key", { length: 255 }),
    candidateKey: varchar("candidate_key", { length: 255 }),
    currentRecipe: json("current_recipe").$type<Recipe>(),
    candidateRecipe: json("candidate_recipe").$type<Recipe>(),
    // Which side the card shows as A, chosen at random, so Rye judges blind.
    aIs: mysqlEnum("a_is", ["current", "candidate"]),
    gateId: varchar("gate_id", { length: 26 }),
    pick: mysqlEnum("pick", COMPARE_PICKS),
    verdict: mysqlEnum("verdict", COMPARE_VERDICTS),
    note: text("note"),
    // The force-reply sent after a pick: Rye's reply to it is the note.
    notePromptMessageId: int("note_prompt_message_id"),
    error: text("error"),
    decidedAt: datetime("decided_at", { fsp: 3 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("trial_samples_subject").on(t.trialId, t.subject),
    index("trial_samples_gate").on(t.gateId),
    index("trial_samples_prompt").on(t.notePromptMessageId),
  ],
);

// The recipe a station runs once Rye adopted one (WP 0.8, /trial adopt). No row: the station's default.
export const stationRecipes = mysqlTable("station_recipes", {
  station: varchar("station", { length: 32 }).primaryKey(),
  recipe: json("recipe").$type<Recipe>().notNull(),
  trialId: int("trial_id"),
  adoptedBy: varchar("adopted_by", { length: 64 }).notNull(),
  updatedAt: updatedAt(),
});

// M1 1.1: drop
/** Where an order stands: every value M1 needs, written once (shared/status.ts moves them). */
export const ORDER_STATUSES = [
  "draft",
  "submitted",
  "understanding",
  "planning",
  "plan_review",
  "producing",
  "in_review",
  "done",
  "killed",
  "failed",
] as const;
export const ORDER_BUDGET_HOLDS = ["held", "stopped"] as const;
export const ORDER_FILE_ROLES = ["source", "brief"] as const;
// M12: refused is a file whose upload finished but isn't readable video or
// audio; it is left out alone and the rest of the order goes on.
export const ORDER_FILE_STATUSES = ["uploading", "complete", "aborted", "reused", "refused"] as const;

/** The quick toggles on the drop page. */
export type OrderToggles = { shorts: boolean; longform: boolean; rush: boolean };

// One drop: the videos Rye sent together and his brief (M1 1.1). shared/orders.ts
// writes it; shared/status.ts is the only writer of status.
export const orders = mysqlTable(
  "orders",
  {
    id: varchar("id", { length: 26 }).primaryKey(),
    seq: int("seq").autoincrement().notNull().unique(),
    lane: lane(),
    status: mysqlEnum("status", ORDER_STATUSES).notNull(),
    briefText: text("brief_text"),
    // The voice brief's upload, once it is safe in R2.
    briefSourceId: varchar("brief_source_id", { length: 26 }),
    toggles: json("toggles").$type<OrderToggles>().notNull(),
    rush: boolean("rush").notNull().default(false),
    // Rye tapped Send. The order is submitted once every file is safe and a brief exists.
    sendRequestedAt: datetime("send_requested_at", { fsp: 3 }),
    submittedAt: datetime("submitted_at", { fsp: 3 }),
    planVersion: int("plan_version").notNull().default(0),
    failedStage: varchar("failed_stage", { length: 32 }),
    lastError: text("last_error"),
    // The Telegram message that said the order is in.
    tgAckMessageId: int("tg_ack_message_id"),
    // Red team H5: what the order may spend in all, set at G0's Approve (its estimate times
    // ORDER_BUDGET_MARGIN) and raised by Rye. Null: no budget yet (before G0, or an older order).
    budgetUsd: decimal("budget_usd", { precision: 12, scale: 6, mode: "number" }),
    // held: paused at its budget, waiting on Rye's Raise or Stop here. stopped: Stop here; it spends nothing more.
    budgetHold: mysqlEnum("budget_hold", ORDER_BUDGET_HOLDS),
    createdBy: varchar("created_by", { length: 64 }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("orders_status").on(t.status)],
);

// One file of an order: a source video or the voice brief. The browser PUTs
// its parts straight to R2; the server records the multipart here. A file
// already in the Studio (same fingerprint) is a reused row linked to its source.
export const orderFiles = mysqlTable(
  "order_files",
  {
    id: varchar("id", { length: 26 }).primaryKey(),
    orderId: varchar("order_id", { length: 26 }).notNull(),
    role: mysqlEnum("role", ORDER_FILE_ROLES).notNull(),
    // 1-based, in the order the files were picked.
    n: int("n").notNull(),
    // SHA-256 (hex) of the first and last MiB, the size and lastModified, from the browser.
    fingerprint: char("fingerprint", { length: 64 }).notNull(),
    filename: varchar("filename", { length: 255 }).notNull(),
    mime: varchar("mime", { length: 128 }).notNull(),
    bytes: bigint("bytes", { mode: "number" }).notNull(),
    lastModified: bigint("last_modified", { mode: "number" }).notNull(),
    r2Key: varchar("r2_key", { length: 512 }).notNull(),
    // The R2 multipart upload. Null for the brief's single PUT and for a reused file. R2's ids run past
    // 255 characters (a 218 MB drop failed on one), so 1024.
    uploadId: varchar("upload_id", { length: 1024 }),
    partSize: int("part_size").notNull(),
    status: mysqlEnum("status", ORDER_FILE_STATUSES).notNull(),
    // The upload it became (complete) or links to (reused).
    sourceId: varchar("source_id", { length: 26 }),
    // M12: why it was refused, in Rye's words (status refused).
    refusedReason: text("refused_reason"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("order_files_order_print").on(t.orderId, t.fingerprint),
    index("order_files_print").on(t.fingerprint),
    index("order_files_status").on(t.status, t.updatedAt),
  ],
);

// The one-time links the bot sends (/drop, /review): each works once, for 10 minutes.
export const webLogins = mysqlTable("web_logins", {
  jti: varchar("jti", { length: 26 }).primaryKey(),
  next: varchar("next", { length: 128 }).notNull(),
  expiresAt: datetime("expires_at", { fsp: 3 }).notNull(),
  usedAt: datetime("used_at", { fsp: 3 }),
  createdAt: createdAt(),
});

// M1 1.2: orders
/** Where a piece stands. planned and dropped live in the plan; a row starts queued at G0's Approve (shared/status.ts moves it). */
export const PIECE_STATUSES = ["planned", "dropped", "queued", "making", "in_review", "redo", "approved", "killed", "failed"] as const;
export const PLAN_MAKERS = ["planner", "rye"] as const;

/** One piece's spec as the approved plan gave it (shared/order-contract.ts PlanPiece). */
export type PieceSpec = Record<string, unknown>;

// One piece an order makes: a cut with its platforms (M1 1.2). Rows are made
// when G0 is approved, one per expanded piece (p02a, p02b). The flow driver
// (stations/10-plan/flow.ts) records the step it is on; shared/status.ts is
// the only writer of status.
export const pieces = mysqlTable(
  "pieces",
  {
    id: varchar("id", { length: 40 }).primaryKey(),
    orderId: varchar("order_id", { length: 26 }).notNull(),
    // The plan piece's number (p02a and p02b are both 2).
    n: int("n").notNull(),
    lane: lane(),
    series: varchar("series", { length: 64 }),
    format: mysqlEnum("format", FORMATS).notNull(),
    status: mysqlEnum("status", PIECE_STATUSES).notNull(),
    // The flow step it is on, or null before the first.
    step: varchar("step", { length: 32 }),
    spec: json("spec").$type<PieceSpec>().notNull(),
    planVersion: int("plan_version").notNull(),
    priority: int("priority").notNull().default(0),
    edlVersion: int("edl_version").notNull().default(0),
    redoCount: int("redo_count").notNull().default(0),
    redoNote: text("redo_note"),
    estUsd: decimal("est_usd", { precision: 10, scale: 4, mode: "number" }).notNull().default(0),
    failedStage: varchar("failed_stage", { length: 32 }),
    lastError: text("last_error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("pieces_order").on(t.orderId, t.n), index("pieces_status").on(t.status)],
);

// Every version of an order's plan. The plan itself is JSON in R2
// (orders/{orderId}/plans/v{n}.json); order.json carries the newest.
export const orderPlans = mysqlTable(
  "order_plans",
  {
    orderId: varchar("order_id", { length: 26 }).notNull(),
    version: int("version").notNull(),
    r2Key: varchar("r2_key", { length: 512 }).notNull(),
    madeBy: mysqlEnum("made_by", PLAN_MAKERS).notNull(),
    // Rye's Edit note that made this version, if any.
    note: text("note"),
    estUsd: decimal("est_usd", { precision: 10, scale: 4, mode: "number" }).notNull().default(0),
    agentRunId: int("agent_run_id"),
    // The force-reply "What should change?" sent for an Edit of this version, so the reply finds the order.
    editPromptMessageId: int("edit_prompt_message_id"),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.orderId, t.version] }), index("order_plans_edit_prompt").on(t.editPromptMessageId)],
);

// M1 1.3: normalize, sync and enhance (docs/plans/wp-1.3-enhance.md).
// order_id columns are plain (no foreign key), like every table here; the
// orders table is 1.1's.
export const VOICE_TIERS = ["A", "B", "C", "D"] as const;
export const ENHANCE_KINDS = ["voice", "picture"] as const;
export const ENHANCE_STATUSES = ["queued", "done", "failed", "skipped"] as const;
export const ENHANCE_CHOICES = ["enhanced", "original"] as const;

// One row per source: what normalize and analyze made of it. stations/09-normalize is the only writer.
export const sourceMedia = mysqlTable("source_media", {
  sourceId: varchar("source_id", { length: 26 }).primaryKey(),
  orderId: varchar("order_id", { length: 26 }),
  probe: json("probe").$type<Record<string, unknown>>().notNull(),
  camera: varchar("camera", { length: 64 }).notNull(),
  audioKey: varchar("audio_key", { length: 512 }),
  stillsKey: varchar("stills_key", { length: 512 }),
  proxyKey: varchar("proxy_key", { length: 512 }),
  mezzKey: varchar("mezz_key", { length: 512 }),
  signalsKey: varchar("signals_key", { length: 512 }),
  voiceScores: json("voice_scores").$type<Record<string, unknown>>(),
  voiceTier: mysqlEnum("voice_tier", VOICE_TIERS),
  recipe: varchar("recipe", { length: 96 }),
  normalizedAt: datetime("normalized_at", { fsp: 3 }),
  analyzedAt: datetime("analyzed_at", { fsp: 3 }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const syncGroups = mysqlTable(
  "sync_groups",
  {
    id: varchar("id", { length: 26 }).primaryKey(),
    orderId: varchar("order_id", { length: 26 }).notNull(),
    // g1, g2: the name order.json carries.
    name: varchar("name", { length: 16 }).notNull(),
    referenceSourceId: varchar("reference_source_id", { length: 26 }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("sync_groups_order").on(t.orderId)],
);

export const syncMembers = mysqlTable(
  "sync_members",
  {
    groupId: varchar("group_id", { length: 26 }).notNull(),
    sourceId: varchar("source_id", { length: 26 }).notNull(),
    // tSource = tReference + offset_sec.
    offsetSec: double("offset_sec").notNull(),
    driftPpm: double("drift_ppm").notNull().default(0),
    confidence: double("confidence").notNull(),
    flagged: boolean("flagged").notNull().default(false),
    method: varchar("method", { length: 16 }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.sourceId] })],
);

export const colorFits = mysqlTable(
  "color_fits",
  {
    id: varchar("id", { length: 26 }).primaryKey(),
    orderId: varchar("order_id", { length: 26 }).notNull(),
    sceneKey: varchar("scene_key", { length: 64 }).notNull(),
    camera: varchar("camera", { length: 64 }).notNull(),
    referenceCamera: varchar("reference_camera", { length: 64 }).notNull(),
    // 3 rows of 4: [r, g, b, offset] for each output channel.
    matrix: json("matrix").$type<number[][]>().notNull(),
    strength: double("strength").notNull(),
    delta: double("delta").notNull(),
    flagged: boolean("flagged").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("color_fits_scene").on(t.orderId, t.sceneKey, t.camera)],
);

// One row per kept window and kind (voice or picture). stations/13-enhance is the only writer;
// enhancedWindowFor() is the only way render finds one.
export const enhanceWindows = mysqlTable(
  "enhance_windows",
  {
    id: varchar("id", { length: 26 }).primaryKey(),
    orderId: varchar("order_id", { length: 26 }).notNull(),
    sourceId: varchar("source_id", { length: 26 }).notNull(),
    kind: mysqlEnum("kind", ENHANCE_KINDS).notNull(),
    inSec: double("in_sec").notNull(),
    outSec: double("out_sec").notNull(),
    recipeKey: varchar("recipe_key", { length: 96 }).notNull(),
    voiceTier: mysqlEnum("voice_tier", VOICE_TIERS),
    pictureKey: varchar("picture_key", { length: 512 }),
    voiceKey: varchar("voice_key", { length: 512 }),
    originalVoiceKey: varchar("original_voice_key", { length: 512 }),
    // A taste picture window's before: the same size, rate and encode as the after, uncorrected.
    originalPictureKey: varchar("original_picture_key", { length: 512 }),
    scoreBefore: json("score_before").$type<Record<string, unknown>>(),
    scoreAfter: json("score_after").$type<Record<string, unknown>>(),
    status: mysqlEnum("status", ENHANCE_STATUSES).notNull(),
    // Shown in the review room as a before and after toggle.
    taste: boolean("taste").notNull().default(false),
    choice: mysqlEnum("choice", ENHANCE_CHOICES),
    flags: json("flags").$type<string[]>(),
    detail: json("detail").$type<Record<string, unknown>>(),
    providerCallId: varchar("provider_call_id", { length: 26 }),
    lastError: text("last_error"),
    // H6: when its media was written. R2 deletes enhanced/ at 90 days, so a
    // window older than ENHANCED_STALE_DAYS (shared/storage-rules.ts) is made again.
    madeAt: datetime("made_at", { fsp: 3 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("enhance_windows_key").on(t.sourceId, t.kind, t.inSec, t.outSec, t.recipeKey),
    index("enhance_windows_order").on(t.orderId, t.status),
  ],
);

// M1 1.4: mining, the Director and Check
/** Who wrote an EDL version (shared/edl.ts EDL_MAKERS). */
export const EDL_MAKERS = ["director", "revise", "critic_fix", "fallback"] as const;

// Every candidate the miner kept for an order's lane (stations/11-mine/):
// the picked ones carry their piece and their place in its outline; the rest
// stay for "more like this". Times are the moment's source times with its end
// hold; word and line ids are the transcript's (shared/transcript-lines.ts).
export const moments = mysqlTable(
  "moments",
  {
    id: varchar("id", { length: 26 }).primaryKey(),
    orderId: varchar("order_id", { length: 26 }).notNull(),
    lane: lane(),
    sourceId: varchar("source_id", { length: 26 }).notNull(),
    lineFrom: varchar("line_from", { length: 16 }).notNull(),
    lineTo: varchar("line_to", { length: 16 }).notNull(),
    wordFrom: varchar("word_from", { length: 16 }).notNull(),
    wordTo: varchar("word_to", { length: 16 }).notNull(),
    startSec: double("start_sec").notNull(),
    endSec: double("end_sec").notNull(),
    // The silence kept after its last word: Divine Union's reaction hold, a protected pause.
    endHoldMs: int("end_hold_ms").notNull().default(0),
    premise: varchar("premise", { length: 64 }).notNull(),
    momentType: varchar("moment_type", { length: 32 }).notNull(),
    standsAlone: boolean("stands_alone").notNull(),
    // The piece ids a chunk run said it fits.
    fits: json("fits").$type<string[]>().notNull(),
    scores: json("scores").$type<Record<string, number>>().notNull(),
    judgeTotal: double("judge_total").notNull().default(0),
    pieceId: varchar("piece_id", { length: 40 }),
    // Its place in the piece's outline, from 1.
    ord: int("ord"),
    picked: boolean("picked").notNull().default(false),
    strangerOk: boolean("stranger_ok"),
    // The other synced angles' source ids, when select named any.
    angles: json("angles").$type<string[]>(),
    createdAt: createdAt(),
  },
  (t) => [index("moments_order_lane").on(t.orderId, t.lane), index("moments_piece").on(t.pieceId)],
);

// Every EDL version of a piece. The EDL itself is JSON in R2
// (orders/{orderId}/pieces/{pieceId}/edl-v{n}.json); pieces.edl_version is the newest.
export const edls = mysqlTable(
  "edls",
  {
    pieceId: varchar("piece_id", { length: 40 }).notNull(),
    version: int("version").notNull(),
    r2Key: varchar("r2_key", { length: 512 }).notNull(),
    madeBy: mysqlEnum("made_by", EDL_MAKERS).notNull(),
    checkOk: boolean("check_ok").notNull(),
    errors: json("errors").$type<string[]>().notNull(),
    warnings: json("warnings").$type<string[]>().notNull(),
    // The Director's guess that Rye approves the piece as is; 1.7 puts it on the piece's feedback row.
    approveOdds: double("approve_odds"),
    agentRunId: int("agent_run_id"),
    // Rye's Redo note, or the critic's, that made this version.
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.pieceId, t.version] })],
);

// M1 1.5: render (docs/plans/wp-1.5-render.md). One row per rendered variant
// of one EDL version of a piece: the master first, the rest after the critic.
// stations/14-render is the only writer. recipe_hash is the content address
// (the render recipe, the variant, the EDL version and every input), so the
// same inputs never render twice.
export const RENDER_ROLES = ["master", "variant"] as const;
export const RENDER_STATUSES = ["queued", "running", "done", "failed"] as const;
export const RENDER_GRAPHICS = ["hyperframes", "libass_fallback", "none"] as const;

export const renders = mysqlTable(
  "renders",
  {
    id: varchar("id", { length: 26 }).primaryKey(),
    pieceId: varchar("piece_id", { length: 40 }).notNull(),
    orderId: varchar("order_id", { length: 26 }).notNull(),
    edlVersion: int("edl_version").notNull(),
    variantKey: varchar("variant_key", { length: 64 }).notNull(),
    aspect: varchar("aspect", { length: 8 }).notNull(),
    lengthId: varchar("length_id", { length: 16 }).notNull(),
    hookId: varchar("hook_id", { length: 16 }).notNull(),
    role: mysqlEnum("role", RENDER_ROLES).notNull(),
    recipeHash: char("recipe_hash", { length: 64 }).notNull(),
    // The r{n} in the file name: 1 for the first render of this variant and EDL version.
    attempt: int("attempt").notNull().default(1),
    // How many times this row has been tried; a failure is final at three (stations/14-render MAX_RENDER_TRIES).
    tries: int("tries").notNull().default(1),
    status: mysqlEnum("status", RENDER_STATUSES).notNull(),
    // The platform versions this render serves, recaptions included.
    platforms: json("platforms").$type<string[]>().notNull(),
    finalKey: varchar("final_key", { length: 512 }),
    proxyKey: varchar("proxy_key", { length: 512 }),
    posterKey: varchar("poster_key", { length: 512 }),
    spriteKey: varchar("sprite_key", { length: 512 }),
    vttKey: varchar("vtt_key", { length: 512 }),
    contactKey: varchar("contact_key", { length: 512 }),
    hookSheetKey: varchar("hook_sheet_key", { length: 512 }),
    cuesKey: varchar("cues_key", { length: 512 }),
    timelineKey: varchar("timeline_key", { length: 512 }),
    layoutKey: varchar("layout_key", { length: 512 }),
    // The graphics job's manifest (its overlay windows), once it has rendered.
    graphicsKey: varchar("graphics_key", { length: 512 }),
    width: int("width").notNull(),
    height: int("height").notNull(),
    fps: double("fps").notNull(),
    durationSec: double("duration_sec").notNull(),
    frames: int("frames"),
    bytes: bigint("bytes", { mode: "number" }),
    graphics: mysqlEnum("graphics", RENDER_GRAPHICS).notNull().default("none"),
    enhanced: boolean("enhanced").notNull().default(false),
    // Measured on the finished file: integrated LUFS, true peak, range.
    loudness: json("loudness").$type<{ i: number; tp: number; lra: number }>(),
    flags: json("flags").$type<string[]>().notNull(),
    error: text("error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("renders_content").on(t.pieceId, t.variantKey, t.recipeHash),
    uniqueIndex("renders_attempt").on(t.pieceId, t.variantKey, t.edlVersion, t.attempt),
    index("renders_piece").on(t.pieceId, t.edlVersion),
  ],
);

// M1 1.7: review
/** What Rye does with a planned fill in the review room: keep it, drop it, or say something about it. */
export const FILL_ACTIONS = ["keep", "drop", "note"] as const;
/** A box or an arrow Rye drew on the frame, in 0..1 of the frame's width and height. */
export type NoteShape = { kind: "box" | "arrow"; x: number; y: number; w: number; h: number };

// Every note Rye makes in the review room (M1 1.7): pinned to a frame or a
// range of one render, a reply in a note's thread, or a spoken note on the
// whole piece. Its words are also a feedback_events row (feedback_event_id);
// a voice note gets its text once note_transcribe has run.
export const reviewNotes = mysqlTable(
  "review_notes",
  {
    id: int("id").autoincrement().primaryKey(),
    pieceId: varchar("piece_id", { length: 40 }).notNull(),
    // The render the frames are on (the master, a hook variant, a platform variant). Null: the whole piece.
    renderId: varchar("render_id", { length: 64 }),
    edlVersion: int("edl_version").notNull(),
    // Frames on that render, 0-based. Null for a note on the whole piece.
    frameIn: int("frame_in"),
    frameOut: int("frame_out"),
    fps: double("fps"),
    shape: json("shape").$type<NoteShape>(),
    // Rye's words. Null while a voice note waits for its transcript.
    text: text("text"),
    // The voice note in R2 (notes/), kept after it is transcribed.
    voiceKey: varchar("voice_key", { length: 512 }),
    // The note this one answers, in a thread.
    parentId: int("parent_id"),
    // A planned fill (plan 2b, "Live spine, AI fills") this note is about, and what Rye did with it.
    fillId: varchar("fill_id", { length: 32 }),
    fillAction: mysqlEnum("fill_action", FILL_ACTIONS),
    feedbackEventId: int("feedback_event_id"),
    by: varchar("by", { length: 64 }).notNull(),
    via: mysqlEnum("via", SURFACES).notNull(),
    createdAt: createdAt(),
  },
  // One row per voice note: a ticket can't be spent twice. Typed notes have no key, and nulls don't clash.
  (t) => [index("review_notes_piece").on(t.pieceId, t.createdAt), uniqueIndex("review_notes_voice").on(t.voiceKey)],
);

// M1 1.8: QC and the vision critic (docs/plans/wp-1.8-qc.md). One row per
// render and layer: technical QC on every rendered variant, the critic on
// each master. stations/15-qc is the only writer. render_id is 1.5's
// renders.id; piece_id, edl_version and role are here so the loop and
// qcClean() never join another station's table. round: the critic round the
// row belongs to (1 for a piece's first master, one more per fix).
export const QC_LAYERS = ["technical", "critic"] as const;
export const QC_ROLES = ["master", "variant"] as const;

export const qcResults = mysqlTable(
  "qc_results",
  {
    id: varchar("id", { length: 26 }).primaryKey(),
    renderId: varchar("render_id", { length: 26 }).notNull(),
    pieceId: varchar("piece_id", { length: 40 }).notNull(),
    edlVersion: int("edl_version").notNull(),
    role: mysqlEnum("role", QC_ROLES).notNull(),
    layer: mysqlEnum("layer", QC_LAYERS).notNull(),
    round: int("round").notNull(),
    pass: boolean("pass").notNull(),
    // What was measured: loudness, offsets, counts, the face model used.
    metrics: json("metrics").$type<Record<string, unknown>>().notNull(),
    // Each failure or flag: code, class (auto, director, rye), time, message.
    issues: json("issues").$type<Record<string, unknown>[]>().notNull(),
    // The critic's rubric: 0 to 2 per dimension, the derived 1 to 10, its checks.
    scores: json("scores").$type<Record<string, unknown>>(),
    // The fix ops proposed and what became of them (applied as a new EDL version, sent to revise, or handed to Rye).
    fixes: json("fixes").$type<Record<string, unknown>>(),
    agentRunId: int("agent_run_id"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("qc_results_one").on(t.renderId, t.layer), index("qc_results_render").on(t.renderId), index("qc_results_piece").on(t.pieceId, t.edlVersion)],
);

// M1 1.6b: package (docs/plans/wp-1.6b-package.md). One package per piece,
// platform and EDL version: what the platform posts (title, caption,
// hashtags, first comment, alt text, chapters), the truthful declarations
// (AI label, made for kids, paid placement), the cover and captions files,
// and a suggested posting time. stations/16-package is the only writer of
// fields; the review room writes edited (Rye's text on top of fields) and
// G-final's Approve the status (shared/packages.ts).
export const PACKAGE_STATUSES = ["draft", "ready", "approved", "excluded"] as const;

export const packages = mysqlTable(
  "packages",
  {
    id: varchar("id", { length: 26 }).primaryKey(),
    pieceId: varchar("piece_id", { length: 40 }).notNull(),
    orderId: varchar("order_id", { length: 26 }).notNull(),
    lane: lane(),
    platform: varchar("platform", { length: 32 }).notNull(),
    // The piece's EDL version this package is for.
    version: int("version").notNull(),
    // The render that serves this platform (1.5's renders.id), or null when none did.
    renderId: varchar("render_id", { length: 26 }),
    fields: json("fields").$type<PackageFields>().notNull(),
    // Flags and what the trim changed, one line each, as the card shows them. Empty is lint-clean.
    lint: json("lint").$type<string[]>().notNull(),
    status: mysqlEnum("status", PACKAGE_STATUSES).notNull(),
    // Rye's edits, field to text, on top of fields. Null until he edits.
    edited: json("edited").$type<Record<string, string>>(),
    recipe: varchar("recipe", { length: 64 }).notNull(),
    // The on-demand zip (packages/{orderId}/), once made.
    zipKey: varchar("zip_key", { length: 512 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("packages_piece_platform_version").on(t.pieceId, t.platform, t.version), index("packages_lane").on(t.lane, t.platform)],
);

/** How careful a decision card is. destructive and billing say so on the card. No kind ever answers itself. */
export const DECISION_KINDS = ["normal", "destructive", "billing"] as const;

/** One answer a decision offers: key rides in the button's data, label is the button. */
export type DecisionOption = { key: string; label: string; detail?: string };

// Upgrades v2 item 3: the open product decisions, from docs/setup/decisions.json
// (the coordinator edits it; shared/decisions.ts upserts it by key at boot).
// Each has a `decision` gate (subject decision:<key>) that Rye answers through
// decideGate(). An answered row is never changed by the file again.
export const decisions = mysqlTable(
  "decisions",
  {
    key: varchar("key", { length: 48 }).primaryKey(),
    lane: lane(),
    question: text("question").notNull(),
    context: text("context"),
    kind: mysqlEnum("kind", DECISION_KINDS).notNull().default("normal"),
    options: json("options").$type<DecisionOption[]>().notNull(),
    // An option's key, or null when nothing is recommended.
    recommended: varchar("recommended", { length: 20 }),
    // Its place in the file: cards and lists go in this order.
    position: int("position").notNull(),
    gateId: varchar("gate_id", { length: 26 }).notNull(),
    // The option Rye picked, or "other" for Something else (his words are in note).
    answer: varchar("answer", { length: 20 }),
    note: text("note"),
    answeredAt: datetime("answered_at", { fsp: 3 }),
    // The file marked it withdrawn while it was still open.
    withdrawnAt: datetime("withdrawn_at", { fsp: 3 }),
    // The newest card that shows it, and the Something else prompt waiting for his words. Display only.
    cardMessageId: int("card_message_id"),
    notePromptMessageId: int("note_prompt_message_id"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("decisions_gate").on(t.gateId), index("decisions_note_prompt").on(t.notePromptMessageId)],
);

// The hand-posting bridge (upgrades v2 item 5, stations/17-handpost/): one row
// per package Rye posted by hand, written when he answers Mark posted on the
// daily "post today" list (or sends /posted). The post history is the source
// of truth for spacing (stations/16-package/station.ts takenSlots), the
// 90-day distinctness check (Check C21's posted prints, stations/12-direct)
// and the weekly digest. Read and write it through shared/posts.ts.
//
//   piece_id, package_id, order_id  what was posted: the package (one platform
//                                   of one EDL version), its piece and order
//   lane, platform, account         where: the lane, the platform profile id
//                                   (shared/platforms.ts) and its account, which
//                                   two surfaces of one account share
//   url                             the live post, its host checked against the
//                                   platform; null until Rye gives it ("skip",
//                                   then /posted <piece> <url>)
//   posted_at                       when Rye said it went up (UTC)
//   marked_by, marked_via           who marked it ("rye") and from where
//
// A package is posted once (posts_package): a second Mark posted finds the row.
export const posts = mysqlTable(
  "posts",
  {
    id: int("id").autoincrement().primaryKey(),
    pieceId: varchar("piece_id", { length: 40 }).notNull(),
    packageId: varchar("package_id", { length: 26 }).notNull(),
    orderId: varchar("order_id", { length: 26 }).notNull(),
    lane: lane(),
    platform: varchar("platform", { length: 32 }).notNull(),
    account: varchar("account", { length: 32 }).notNull(),
    url: varchar("url", { length: 512 }),
    postedAt: datetime("posted_at", { fsp: 3 }).notNull(),
    markedBy: varchar("marked_by", { length: 64 }).notNull(),
    markedVia: mysqlEnum("marked_via", SURFACES).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("posts_package").on(t.packageId),
    index("posts_lane_account").on(t.lane, t.account, t.postedAt),
    index("posts_piece").on(t.pieceId),
    index("posts_posted").on(t.postedAt),
  ],
);

// Upgrades v2 item 6: music beds (docs/plans/2026-11-21-upgrades-v2.md). A
// lane's bed library: what the Director and the fallback pick a bed from
// (sound.bed is "bed-{id}"), and what the mix lays under the voice. Rye makes
// the beds in Suno from the lane's bed sheet (/beds sheet) and drops them with
// #bed; Eleven Music is a fallback behind BEDS_ELEVEN_MUSIC. Suno output is
// commercial only from a paid plan (Pro, Premier, Platinum): a bed whose tier
// is free or unknown still renders, and its packages carry bed_licence_unknown.
export const BED_SOURCES = ["suno", "eleven_music", "upload"] as const;
/** The plan a bed was made on. paid: a paid plan with commercial use (Eleven Music's). */
export const BED_TIERS = ["free", "pro", "premier", "platinum", "paid", "unknown"] as const;
/** receiving: the file is on its way to R2. received: in R2, not yet measured. ready: in the library. */
export const BED_STATUSES = ["receiving", "received", "ready", "failed"] as const;

export const beds = mysqlTable(
  "beds",
  {
    id: int("id").autoincrement().primaryKey(),
    lane: lane(),
    r2Key: varchar("r2_key", { length: 512 }).notNull(),
    title: varchar("title", { length: 120 }).notNull(),
    source: mysqlEnum("source", BED_SOURCES).notNull(),
    // Where the file comes from: a Telegram file id, or the provider call that made it.
    originRef: varchar("origin_ref", { length: 255 }),
    // "tg:<file_unique_id>": the same file sent twice is one bed.
    contentHash: varchar("content_hash", { length: 128 }),
    status: mysqlEnum("status", BED_STATUSES).notNull().default("receiving"),
    durationSec: double("duration_sec"),
    // Integrated loudness (LUFS), measured at intake; the mix sets the bed's level from it.
    loudnessLufs: double("loudness_lufs"),
    bpm: int("bpm"),
    moods: json("moods").$type<string[]>().notNull(),
    // The licence record: the plan tier it was made on, the date, and a note.
    licenceTier: mysqlEnum("licence_tier", BED_TIERS).notNull().default("unknown"),
    licenceDate: datetime("licence_date", { fsp: 3 }).notNull().$defaultFn(() => new Date()),
    licenceNote: varchar("licence_note", { length: 255 }),
    favorite: boolean("favorite").notNull().default(false),
    active: boolean("active").notNull().default(true),
    useCount: int("use_count").notNull().default(0),
    lastError: text("last_error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("beds_content_hash").on(t.contentHash), index("beds_lane").on(t.lane, t.status, t.active)],
);

// The weekly numbers digest (upgrades v2 item 9, stations/08-analytics/): one
// row per post and day its numbers were read, so trends are possible. Written
// and read only through shared/post-metrics.ts.
//
//   post_id         the post (posts.id)
//   lane, platform  copied from the post, for the lane's medians
//   as_of           the day the numbers were read, in Rye's day (POST_TODAY_TZ): "2026-11-22"
//   age_days        whole days from posted_at to the read
//   metrics         the numbers as JSON (PostMetrics). A missing key is
//                   unknown, never zero
//   source          where they came from: youtube_analytics, youtube_data
//
// A second read on the same day replaces that day's row (post_metrics_day).
export const postMetrics = mysqlTable(
  "post_metrics",
  {
    id: int("id").autoincrement().primaryKey(),
    postId: int("post_id").notNull(),
    lane: lane(),
    platform: varchar("platform", { length: 32 }).notNull(),
    asOf: varchar("as_of", { length: 10 }).notNull(),
    ageDays: int("age_days").notNull(),
    metrics: json("metrics").$type<PostMetrics>().notNull(),
    source: varchar("source", { length: 32 }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("post_metrics_day").on(t.postId, t.asOf), index("post_metrics_lane").on(t.lane, t.platform, t.asOf)],
);
