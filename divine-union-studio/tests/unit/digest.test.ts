// The monthly digest (pnpm evolve:digest): the month's feedback, lesson
// changes, stage metrics, ledger totals and backlog, as one JSON file the
// scheduled Evolve review reads. Read-only against the database.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, test } from "vitest";
import { REPO_DOCS_DIR } from "../../shared/config.ts";
import { fileBacklog } from "../../shared/backlog.ts";
import type { Db } from "../../shared/db/client.ts";
import { gates, lessons, spendLedger, uploads } from "../../shared/db/schema.ts";
import { Digest, TEXT_CHARS, buildDigest, digestPath, monthArg, readOnly, writeDigest } from "../../shared/digest.ts";
import { recordFeedback } from "../../shared/feedback-events.ts";
import { logLessonOp } from "../../shared/lessons.ts";
import { createTestDb } from "../helpers/db.ts";
import { seedFeedback } from "../helpers/seed.ts";

let db: Db;
let drop: () => Promise<void>;
let dir: string;
beforeAll(async () => {
  ({ db, drop } = await createTestDb());
  dir = await mkdtemp(path.join(tmpdir(), "digest-"));
});
afterAll(async () => {
  await drop();
  await rm(dir, { recursive: true, force: true });
});

const TZ = "America/Los_Angeles";
const NOV = new Date("2026-11-17T20:00:00.000Z");
const OCT = new Date("2026-10-20T20:00:00.000Z");

test("the month argument: YYYY-MM, or last month in the Studio's time zone", () => {
  expect(monthArg("2026-11", TZ, NOV).key).toBe("2026-11");
  // Dec 1 at 02:00 UTC is still November 30 in Los Angeles, so "last month" is October.
  expect(monthArg(undefined, TZ, new Date("2026-12-01T02:00:00.000Z")).key).toBe("2026-10");
  expect(monthArg(undefined, TZ, new Date("2026-12-02T12:00:00.000Z")).key).toBe("2026-11");
  expect(() => monthArg("Nov", TZ, NOV)).toThrow(/YYYY-MM/);
  expect(digestPath("/docs", "2026-11")).toBe(path.join("/docs", "evolve", "inputs", "2026-11.json"));
});

test("the digest holds the month's notes, reviews, lesson changes, stage metrics, spend and backlog, and nothing from other months", async () => {
  const long = "x".repeat(TEXT_CHARS + 50);
  const taste = await recordFeedback(db, { lane: "regen-civics", text: "captions feel too big", via: "telegram", kind: "taste", stage: "edit", platform: "tiktok" }, NOV);
  const bug = await recordFeedback(db, { lane: "divine-union", text: long, via: "telegram", kind: "bug", summary: "the card never came" }, NOV);
  await recordFeedback(db, { lane: "regen-civics", text: "OCTOBER-NOTE", via: "telegram", kind: "taste" }, OCT);
  const item = await fileBacklog(db, bug, NOV);
  await seedFeedback(db, { lane: "regen-civics", verdict: "approve", createdAt: NOV });
  await seedFeedback(db, { lane: "regen-civics", verdict: "kill", createdAt: NOV });
  await seedFeedback(db, { lane: "regen-civics", verdict: "kill", createdAt: OCT });
  const [{ id: lessonId }] = await db
    .insert(lessons)
    .values({ text: "Keep captions small on TikTok.", lane: "regen-civics", scope: "edit", stage: "edit", platform: "tiktok", source: "learned", helpful: 1, evidence: [] })
    .$returningId();
  await logLessonOp(db, { lessonId, lane: "regen-civics", op: "add", by: "lessons run", eventIds: [taste.id], text: "Keep captions small on TikTok." }, NOV);
  await logLessonOp(db, { lessonId, lane: "regen-civics", op: "confirm", by: "lessons run", reviewIds: [1] }, OCT);
  await db.insert(gates).values({
    id: "01J8X0000000000000000DIGE1",
    laneId: "regen-civics",
    kind: "clip_review",
    subjectRef: "seeds-c01",
    status: "approved",
    version: 1,
    openedAt: new Date(NOV.getTime() - 60_000),
    decidedAt: NOV,
  });
  await db.insert(spendLedger).values([
    { laneId: "regen-civics", provider: "anthropic", kind: "reserve", amountUsd: 0.5, idempotencyKey: "a", createdAt: NOV },
    { laneId: "regen-civics", provider: "anthropic", kind: "actual", amountUsd: 0.25, idempotencyKey: "a", createdAt: NOV },
    { laneId: "regen-civics", provider: "fal", kind: "reserve", amountUsd: 2, idempotencyKey: "b", createdAt: NOV },
    { laneId: "regen-civics", provider: "fal", kind: "actual", amountUsd: 2, idempotencyKey: "b", createdAt: NOV },
    { laneId: "divine-union", provider: "anthropic", kind: "reserve", amountUsd: 9, idempotencyKey: "c", createdAt: OCT },
    { laneId: "divine-union", provider: "anthropic", kind: "actual", amountUsd: 9, idempotencyKey: "c", createdAt: OCT },
  ]);

  const file = await writeDigest(db, { month: "2026-11", timeZone: TZ, docsDir: dir, now: NOV });

  expect(file).toBe(path.join(dir, "evolve", "inputs", "2026-11.json"));
  const json: unknown = JSON.parse(await readFile(file, "utf8"));
  const d = Digest.parse(json);
  expect(d).toMatchObject({ version: 1, month: "2026-11", timeZone: TZ });
  expect(d.feedbackEvents.map((e) => [e.id, e.lane, e.kind, e.stage, e.platform])).toEqual([
    [taste.id, "regen-civics", "taste", "edit", "tiktok"],
    [bug.id, "divine-union", "bug", null, null],
  ]);
  expect(d.feedbackEvents[1]?.text).toHaveLength(TEXT_CHARS + 1);
  expect(d.feedbackEvents[1]?.text.endsWith("…")).toBe(true);
  expect(JSON.stringify(d)).not.toContain("OCTOBER-NOTE");
  expect(d.reviews).toEqual([
    { lane: "regen-civics", verdict: "approve", count: 1 },
    { lane: "regen-civics", verdict: "kill", count: 1 },
  ]);
  expect(d.lessonChanges).toEqual([
    {
      lessonId,
      lane: "regen-civics",
      op: "add",
      by: "lessons run",
      text: "Keep captions small on TikTok.",
      lessonText: "Keep captions small on TikTok.",
      reviewIds: [],
      eventIds: [taste.id],
      at: NOV.toISOString(),
    },
  ]);
  expect(d.stageMetrics.map((s) => [s.lane, s.stage, s.pieces, s.firstPassApproveRate, s.medianDecisionSec])).toEqual([["regen-civics", "clip_review", 1, 1, 60]]);
  expect(d.ledger.totalUsd).toBe(2.25);
  expect(d.ledger.byProvider).toEqual({ anthropic: 0.25, fal: 2 });
  expect(d.ledger.byLane["regen-civics"]).toBe(2.25);
  expect(d.ledger.byLaneAndProvider).toEqual([
    { lane: "regen-civics", provider: "anthropic", usd: 0.25 },
    { lane: "regen-civics", provider: "fal", usd: 2 },
  ]);
  expect(d.backlog.map((b) => [b.id, b.kind, b.summary, b.status])).toEqual([[item?.id, "bug", "the card never came", "open"]]);

  // The same digest built straight from the database.
  const built = await buildDigest(db, { month: "2026-11", timeZone: TZ, now: NOV });
  expect(Digest.parse(JSON.parse(JSON.stringify(built)))).toEqual(d);
});

test("the digest folder is never committed: it holds Rye's own notes", async () => {
  const ignore = await readFile(fileURLToPath(new URL("../../.gitignore", import.meta.url)), "utf8");
  expect(ignore.split(/\r?\n/)).toContain("docs/evolve/inputs/");
  expect(path.relative(REPO_DOCS_DIR, digestPath(REPO_DOCS_DIR, "2026-11")).split(path.sep).slice(0, 2)).toEqual(["evolve", "inputs"]);
});

test("the digest reads inside a read-only transaction: a write there is refused", async () => {
  await expect(
    readOnly(db, (tx) =>
      tx.insert(uploads).values({ sourceId: "01J8X0000000000000000000RO", origin: "telegram", originRef: "ro", kind: "idea", r2Key: "k", mime: "text/plain", status: "received" }),
    ),
  ).rejects.toThrow();
  expect(await db.select().from(uploads)).toEqual([]);
});
