// The memory, in Telegram (WP 0.7): /feedback with a kind, /backlog,
// /lesson, /forget, and the stage lines in /stats. Nothing in the memory is
// hidden from Rye.
import { asc, eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { helpText } from "../../app/commands.ts";
import { fileBacklog } from "../../shared/backlog.ts";
import { SORT_PAUSE_KEY } from "../../app/worker.ts";
import { getState, setState } from "../../shared/app-state.ts";
import { backlog, feedbackEvents, gates, jobs, lessonOps, lessons, spendLedger } from "../../shared/db/schema.ts";
import { recordFeedback } from "../../shared/feedback-events.ts";
import { logLessonOp } from "../../shared/lessons.ts";
import { command } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { seedFeedback } from "../helpers/seed.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

test("/feedback bug: and process: sort themselves at once and go on the backlog, with no model call", async () => {
  await t.app.handle(command("feedback", "bug: the card for #4 never came"));
  await t.app.handle(command("feedback", "#civics process: approve whole orders at once"));
  await t.app.handle(command("feedback", "taste: keep the stare"));
  await t.app.drain();
  expect(t.messenger.texts()).toEqual([
    "Noted as a bug to fix: the card for #4 never came.",
    "Noted for the Regen Civics build list: approve whole orders at once.",
    "Noted: keep the stare.",
  ]);
  expect(t.agent.requests).toEqual([]);
  const items = await t.db.select().from(backlog).orderBy(asc(backlog.id));
  expect(items.map((b) => [b.lane, b.kind, b.summary, b.status])).toEqual([
    ["divine-union", "bug", "the card for #4 never came", "open"],
    ["regen-civics", "process", "approve whole orders at once", "open"],
  ]);
});

async function item(lane: "divine-union" | "regen-civics", kind: "process" | "bug", summary: string): Promise<number> {
  const e = await recordFeedback(t.db, { lane, text: summary, via: "telegram", kind, summary });
  return (await fileBacklog(t.db, e))!.id;
}

test("/backlog lists what is open or planned, one lane or all; /backlog done 3 moves one", async () => {
  await t.app.handle(command("backlog"));
  const cards = await item("divine-union", "process", "too many cards");
  const lost = await item("regen-civics", "bug", "the card never came");
  await t.app.handle(command("backlog"));
  await t.app.handle(command("backlog", "regen-civics"));
  await t.app.handle(command("backlog", `planned ${lost}`));
  await t.app.handle(command("backlog", `done ${cards}`));
  await t.app.handle(command("backlog", "done 999"));
  await t.app.handle(command("backlog", "done"));
  await t.app.handle(command("backlog"));
  await t.app.handle(command("backlog", "atlantis"));

  expect(t.messenger.texts()).toEqual([
    "The backlog is empty.",
    [
      "Backlog, open and planned:",
      `${cards}. [process] too many cards (open)`,
      `${lost}. [bug] (Regen Civics) the card never came (open)`,
      "/backlog done 3 closes one. Also: planned, wontfix, open.",
    ].join("\n"),
    ["Regen Civics backlog, open and planned:", `${lost}. [bug] the card never came (open)`, "/backlog done 3 closes one. Also: planned, wontfix, open."].join(
      "\n",
    ),
    `Backlog ${lost} is planned: the card never came.`,
    `Backlog ${cards} is done: too many cards.`,
    "No backlog item 999.",
    "Which one? /backlog done 3",
    ["Backlog, open and planned:", `${lost}. [bug] (Regen Civics) the card never came (planned)`, "/backlog done 3 closes one. Also: planned, wontfix, open."].join(
      "\n",
    ),
    "Usage: /backlog, /backlog civics, or /backlog done 3 (or planned, wontfix, open)",
  ]);
});

test("/lesson shows a lesson, its evidence and its history; /forget retires it and that is logged too", async () => {
  const review = await seedFeedback(t.db, { lane: "regen-civics", verdict: "kill", text: "captions too big" });
  const note = await recordFeedback(t.db, { lane: "regen-civics", text: "captions feel too big on tiktok", via: "telegram", kind: "taste" }, new Date("2026-11-17T18:00:00Z"));
  const [{ id }] = await t.db
    .insert(lessons)
    .values({
      text: "Keep captions small on TikTok.",
      lane: "regen-civics",
      scope: "edit",
      stage: "edit",
      platform: "tiktok",
      source: "learned",
      helpful: 2,
      evidence: [review],
      evidenceEvents: [note.id],
    })
    .$returningId();
  await logLessonOp(t.db, { lessonId: id, lane: "regen-civics", op: "add", by: "lessons run", reviewIds: [review], eventIds: [note.id], text: "Keep captions small on TikTok." }, new Date("2026-11-17T19:00:00Z"));

  await t.app.handle(command("lesson", String(id)));
  await t.app.handle(command("forget", String(id)));
  await t.app.handle(command("forget", String(id)));
  await t.app.handle(command("lesson", `#${id}`));
  await t.app.handle(command("lesson", "999"));
  await t.app.handle(command("lesson"));
  await t.app.handle(command("forget"));

  const [shown, forgot, again, retired, unknown, which, whichForget] = t.messenger.texts();
  expect(shown).toBe(
    [
      `Lesson ${id} (Regen Civics, stage edit, TikTok only): Keep captions small on TikTok.`,
      "Learned, 2 for, 0 against. In use.",
      "Evidence:",
      `- review ${review}: #1-1 killed: "captions too big"`,
      `- note ${note.id}, Nov 17: "captions feel too big on tiktok"`,
      "History:",
      "- Nov 17: added by the lessons run",
      `/forget ${id} drops it.`,
    ].join("\n"),
  );
  expect(forgot).toBe(`Forgot lesson ${id}: Keep captions small on TikTok.`);
  expect(again).toBe(`No active lesson ${id}.`);
  expect(retired?.split("\n").slice(1, 2)).toEqual(["Learned, 2 for, 0 against. Retired."]);
  expect(retired).toContain("- Nov 17: added by the lessons run\n- ");
  expect(retired).toMatch(/: dropped by you$/);
  expect([unknown, which, whichForget]).toEqual(["No lesson 999.", "Which one? /lesson 3", "Which one? /forget 3"]);
  expect((await t.db.select().from(lessonOps).where(eq(lessonOps.lessonId, id))).map((o) => [o.op, o.by])).toEqual([
    ["add", "lessons run"],
    ["forget", "rye"],
  ]);
});

test("/stats adds this month's gates per stage, and what an approved piece cost", async () => {
  const now = new Date();
  const ago = (min: number) => new Date(now.getTime() - min * 60_000);
  let n = 0;
  const gate = (subject: string, status: "approved" | "redo" | "killed", openedMin: number, decidedMin: number, kind: "clip_review" | "longform_review" = "clip_review") =>
    t.db.insert(gates).values({
      id: `01J8X00000000000000000ST${String(++n).padStart(2, "0")}`,
      laneId: "divine-union",
      kind,
      subjectRef: subject,
      status,
      version: 1,
      openedAt: ago(openedMin),
      decidedAt: ago(decidedMin),
    });
  await gate("c1", "approved", 30, 20);
  await gate("c2", "redo", 30, 25);
  await gate("c2", "approved", 20, 15);
  await gate("c3", "killed", 30, 10);
  await gate("long", "approved", 120, 0, "longform_review");
  await t.db.insert(spendLedger).values([
    { laneId: "divine-union", provider: "anthropic", kind: "reserve", amountUsd: 1.5, idempotencyKey: "k1" },
    { laneId: "divine-union", provider: "anthropic", kind: "actual", amountUsd: 1.5, idempotencyKey: "k1" },
  ]);
  await seedFeedback(t.db, { verdict: "approve", approveOdds: 0.8 });

  await t.app.handle(command("stats"));

  expect(t.messenger.texts()[0]?.split("\n").slice(-4)).toEqual([
    "This month at your gates:",
    "Clip cards: 3 pieces, 33% approved first time, 25% Redos, 7.5 min to decide",
    "Long-form: 1 piece, 100% approved first time, 0% Redos, 2.0 h to decide",
    "Spend this month: $1.50, $0.50 per approved piece",
  ]);
});

test("/lesson says in use only when runs load it: a lesson past the top 12 says so; /lessons says when more exist than it shows", async () => {
  const add = async (text: string, helpful: number) =>
    (await t.db.insert(lessons).values({ text, lane: "divine-union", scope: "edit", stage: "edit", source: "learned", helpful, evidence: [] }).$returningId())[0]!.id;
  const top: number[] = [];
  for (let i = 0; i < 12; i++) top.push(await add(`Strong ${i}.`, 20 - i));
  const thirteenth = await add("Thirteenth.", 2);
  const fourteenth = await add("Fourteenth.", 2);

  await t.app.handle(command("lesson", String(top[0])));
  await t.app.handle(command("lesson", String(thirteenth)));
  await t.app.handle(command("lessons"));

  const [first, past, list] = t.messenger.texts();
  expect(first?.split("\n")[1]).toBe("Learned, 20 for, 0 against. In use.");
  expect(past?.split("\n")[1]).toMatch(/^Learned, 2 for, 0 against\. Not loaded now: runs read the top 12, and this ranks 1[34]th\.$/);
  const lines = list?.split("\n") ?? [];
  expect(lines.filter((l) => /^\d+\. \[edit\]/.test(l))).toHaveLength(12);
  expect(lines.at(-2)).toMatch(new RegExp(`^2 more not shown: (${thirteenth}, ${fourteenth}|${fourteenth}, ${thirteenth})\\.$`));
});

test("/stats still answers when the stage metrics can't load", async () => {
  await seedFeedback(t.db, { verdict: "approve", approveOdds: 0.8 });
  await t.db.execute(sql`DROP VIEW stage_metrics`);
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    await t.app.handle(command("stats"));
  } finally {
    errors.mockRestore();
  }
  const lines = t.messenger.texts()[0]?.split("\n") ?? [];
  expect(lines[0]).toBe("Your first call on the last clip:");
  expect(lines.at(-1)).toBe("Stage metrics couldn't load right now. The numbers above are from your reviews.");
});

test("a broken sorter pauses: later notes are saved, not sent, so it fails and alerts once, not once per note", async () => {
  await t.app.handle(command("feedback", "too many cards"));
  t.agent.enqueue({ outcome: "error_max_turns", output: null, costUsd: 0.05, turns: 3 });
  await t.app.drain();
  await t.app.handle(command("feedback", "captions feel too big"));
  await t.app.handle(command("feedback", "the hooks run long"));
  await t.app.drain();

  expect(t.agent.requests.map((r) => r.purpose)).toEqual(["sort"]);
  expect(t.messenger.texts()).toEqual([
    "Sorting your notes failed: error_max_turns after $0.05 and 3 turns. They are saved and get sorted on the next try, in 60 minutes.",
    "Saved. Sorting is paused after a failure; this note gets sorted on the next try.",
    "Saved. Sorting is paused after a failure; this note gets sorted on the next try.",
  ]);
  expect((await t.db.select().from(feedbackEvents)).map((e) => e.kind)).toEqual(["unsorted", "unsorted", "unsorted"]);
  expect((await t.db.select().from(jobs)).filter((j) => j.kind === "sort" && j.subject === "now" && j.status === "queued")).toEqual([]);

  // Once the wait is over, a new note asks for a run again; a run that works lifts the pause.
  await setState(t.db, SORT_PAUSE_KEY, new Date(Date.now() - 1000).toISOString());
  const ids = (await t.db.select().from(feedbackEvents).orderBy(asc(feedbackEvents.id))).map((e) => e.id);
  await t.app.handle(command("feedback", "one more"));
  const last = (await t.db.select().from(feedbackEvents).orderBy(asc(feedbackEvents.id))).at(-1)!.id;
  t.agent.enqueue(success({ notes: [...ids, last].map((id) => ({ id, kind: "taste", summary: `note ${id}` })) }, 0.01, 1));
  await t.app.drain();
  expect(t.agent.requests).toHaveLength(2);
  expect(await getState(t.db, SORT_PAUSE_KEY)).toBeNull();
});

test("the help text lists the memory commands", () => {
  const help = helpText(t.config).split("\n");
  expect(help).toContain("/lesson 3  why the story brain follows lesson 3: its reviews, notes and history");
  expect(help).toContain("/forget 3  drop lesson 3");
  expect(help).toContain("/backlog  your process and bug notes, open and planned. /backlog done 3");
});
