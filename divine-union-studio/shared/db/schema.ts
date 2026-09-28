import {
  bigint,
  boolean,
  datetime,
  double,
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  text,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

export const UPLOAD_STATUSES = ["receiving", "received", "transcribed", "briefed", "cut", "failed", "killed"] as const;
export const CLIP_STATES = ["drafted", "in_review", "redo", "approved", "killed"] as const;
export const CANON_TYPES = ["lore", "catchphrase", "bit", "character", "callback"] as const;

// Every timestamp is set from JS (UTC), never by a MySQL default, so the
// server's time zone can never skew them.
const createdAt = () => datetime("created_at", { fsp: 3 }).notNull().$defaultFn(() => new Date());
const updatedAt = () =>
  datetime("updated_at", { fsp: 3 })
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date());

export const uploads = mysqlTable(
  "uploads",
  {
    sourceId: varchar("source_id", { length: 26 }).primaryKey(),
    seq: int("seq").autoincrement().notNull().unique(),
    origin: mysqlEnum("origin", ["telegram", "drive"]).notNull(),
    originRef: varchar("origin_ref", { length: 255 }).notNull(),
    contentHash: varchar("content_hash", { length: 128 }),
    kind: mysqlEnum("kind", ["media", "idea"]).notNull(),
    r2Key: varchar("r2_key", { length: 512 }).notNull(),
    filename: varchar("filename", { length: 255 }),
    mime: varchar("mime", { length: 128 }).notNull(),
    bytes: bigint("bytes", { mode: "number" }).notNull().default(0),
    note: text("note"),
    status: mysqlEnum("status", UPLOAD_STATUSES).notNull(),
    failedStage: varchar("failed_stage", { length: 32 }),
    lastError: text("last_error"),
    rush: boolean("rush").notNull().default(false),
    ackMessageId: int("ack_message_id"),
    leaseUntil: datetime("lease_until", { fsp: 3 }),
    leaseToken: varchar("lease_token", { length: 26 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("uploads_origin_ref").on(t.origin, t.originRef),
    uniqueIndex("uploads_content_hash").on(t.contentHash),
    index("uploads_status").on(t.status),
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
