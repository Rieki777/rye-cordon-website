import { asc, sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { uploads } from "../../shared/db/schema.ts";
import { createTestDb } from "../helpers/db.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

const upload = (sourceId: string, originRef: string) => ({
  sourceId,
  origin: "telegram" as const,
  originRef,
  kind: "media" as const,
  r2Key: "k",
  mime: "video/mp4",
  status: "receiving" as const,
});

test("the migration creates every table", async () => {
  const [rows] = await db.execute(sql`SHOW TABLES`);
  const names = (rows as unknown as Record<string, string>[]).map((r) => Object.values(r)[0]).sort();
  expect(names).toEqual([
    "__drizzle_migrations",
    "agent_runs",
    "app_state",
    "backlog",
    // Upgrades v2 item 6 (0028_music_beds).
    "beds",
    "briefs",
    "canon_inbox",
    "clips",
    // WP 1.3 (0014_media).
    "color_fits",
    // Upgrades v2 item 3 (0025_decisions).
    "decisions",
    "drive_seen",
    // M1 1.4
    "edls",
    "enhance_windows",
    "feedback",
    "feedback_events",
    "gates",
    "jobs",
    "lesson_ops",
    "lessons",
    // M1 1.4
    "moments",
    "order_files",
    // M1 1.2
    "order_plans",
    "orders",
    // M10 (0022_outbox): Rye's messages Telegram refused, sent again.
    "outbox",
    // M1 1.6b (0019_packages).
    "packages",
    // M1 1.2
    "pieces",
    // Upgrades v2 item 9 (0029_post_metrics): each post's numbers by day.
    "post_metrics",
    "posts",
    "provider_calls",
    // M1 1.8
    "qc_results",
    // M1 1.5
    "renders",
    // M1 1.7 (0016_review).
    "review_notes",
    "source_media",
    "spend_ledger",
    // A view (WP 0.7): one row per decided gate.
    "stage_metrics",
    "station_recipes",
    "sync_groups",
    "sync_members",
    "transcripts",
    "trial_samples",
    "trials",
    "uploads",
    "web_logins",
  ]);
});

test("uploads get sequential numbers, and a repeated origin_ref is refused", async () => {
  await db.insert(uploads).values([upload("A".padEnd(26, "0"), "f1"), upload("B".padEnd(26, "0"), "f2")]);
  const rows = await db.select({ seq: uploads.seq }).from(uploads).orderBy(asc(uploads.seq));
  expect(rows.map((r) => r.seq)).toEqual([1, 2]);
  await expect(db.insert(uploads).values(upload("C".padEnd(26, "0"), "f1"))).rejects.toThrow();
});

test("timestamps are written from JS, in UTC", async () => {
  const [row] = await db.select({ createdAt: uploads.createdAt }).from(uploads).limit(1);
  expect(Math.abs(Date.now() - (row?.createdAt.getTime() ?? 0))).toBeLessThan(60_000);
});
