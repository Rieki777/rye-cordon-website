// WP L, the Rye fold: the Rye lane folded into Regen Civics (Rye, 2026-11-22:
// Regen Civics covers "all things regeneration including the regen ship, my
// site, and more"). The name "rye" still works everywhere a lane comes in (a
// hashtag, a command, DEFAULT_LANE, a stored brief, a job payload, a stored
// order or EDL) and always means Regen Civics. Two lanes are left.
import { afterEach, expect, test } from "vitest";
import { helpText, startText } from "../../app/commands.ts";
import { dropOrder } from "../../app/web/drop.ts";
import { DEFAULT_MONTHLY_BUDGETS, loadConfig } from "../../shared/config.ts";
import { Brief } from "../../shared/contract.ts";
import { lessons, uploads, webLogins } from "../../shared/db/schema.ts";
import { Edl } from "../../shared/edl.ts";
import { LANES, LANE_IDS, MERGED_LANES, laneFromText, laneOf, mergedNote, parseLaneArg, resolveLane } from "../../shared/lanes.ts";
import { budgetsNow, monthOf, reserve } from "../../shared/ledger.ts";
import { ALL_STAGES, lessonsFor } from "../../shared/lessons.ts";
import { OrderV1 } from "../../shared/order-contract.ts";
import { ackText } from "../../stations/01-capture/ingest.ts";
import { briefOf } from "../helpers/builders.ts";
import { testConfig } from "../helpers/config.ts";
import { command, video } from "../helpers/events.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { seedFeedback } from "../helpers/seed.ts";

let t: TestApp | undefined;
afterEach(async () => {
  await t?.cleanup();
  t = undefined;
});

test("Rye is no longer a lane: it is a merged name for Regen Civics, like SEEDS", () => {
  expect(LANE_IDS).toEqual(["divine-union", "regen-civics"]);
  expect(MERGED_LANES.rye).toEqual({ into: "regen-civics", name: "Rye", on: "2026-11-22" });
  expect(MERGED_LANES.seeds).toEqual({ into: "regen-civics", name: "SEEDS", on: "2026-11-17" });
  expect(resolveLane("rye")).toBe("regen-civics");
  expect(laneOf("rye").id).toBe("regen-civics");
  expect(mergedNote("rye")).toBe("Rye is part of Regen Civics now (since 2026-11-22).");
  expect(mergedNote("#RYE")).toBe("Rye is part of Regen Civics now (since 2026-11-22).");
});

test("#rye routes to Regen Civics, and keeps a series tag in the same caption", () => {
  expect(laneFromText("just me #rye")).toEqual({ lane: "regen-civics", series: null });
  expect(laneFromText("#rye deck day #ship")).toEqual({ lane: "regen-civics", series: "ReGen Ship" });
  expect(laneFromText("#rye then #du")).toEqual({ lane: "regen-civics", series: null });
  for (const arg of ["rye", "#rye", "RYE"]) expect(parseLaneArg(arg)).toBe("regen-civics");
});

test("a #rye upload lands in Regen Civics", async () => {
  t = await makeTestApp();
  // A voice memo: a captioned video is an order now (G6, acceptance 38).
  await t.app.handle(video({ mime: "audio/mp4", fileName: "memo.m4a", caption: "a note from me #rye" }));
  expect((await t.db.select().from(uploads)).map((u) => [u.lane, u.series])).toEqual([["regen-civics", null]]);
  expect(t.messenger.texts().map((m) => m.replace(/\([0-9A-Z]{26}\)/, "(id)"))).toEqual(["Got it. #1 (id) for Regen Civics. Transcribing."]);
});

test("DEFAULT_LANE=rye, a stored brief, order and EDL with lane rye all mean Regen Civics", () => {
  const env = {
    DATABASE_URL: "mysql://x",
    R2_ACCOUNT_ID: "a",
    R2_ACCESS_KEY_ID: "b",
    R2_SECRET_ACCESS_KEY: "c",
    DU_TELEGRAM_BOT_TOKEN: "t",
    DU_TELEGRAM_OWNER_CHAT_ID: "1",
    DEEPGRAM_API_KEY: "d",
    ANTHROPIC_API_KEY: "k",
    STORY_BRAIN_MODEL: "m",
    STORY_BRAIN_MODEL_LONG: "ml",
  };
  expect(loadConfig({ ...env, DEFAULT_LANE: "rye" }).defaultLane).toBe("regen-civics");
  const stored = { ...briefOf("01J8X000000000000000000RYE", { lane: "regen-civics", clips: [] }), lane: "rye" };
  expect(Brief.parse(stored).lane).toBe("regen-civics");
  // order.json and EDLs live in R2, which no migration reaches.
  expect(OrderV1.shape.lane.parse("rye")).toBe("regen-civics");
  expect(OrderV1.shape.plan.unwrap().shape.pieces.element.shape.lane.parse("rye")).toBe("regen-civics");
  expect(Edl.shape.lane.parse("rye")).toBe("regen-civics");
  expect(() => OrderV1.shape.lane.parse("amora")).toThrow();
});

test("the budgets: Rye's 0 folds into Regen Civics' 180", async () => {
  expect(DEFAULT_MONTHLY_BUDGETS.lanes).toEqual({ "divine-union": 20, "regen-civics": 180, reserve: 30 });
  t = await makeTestApp();
  expect((await budgetsNow({ db: t.db, budgets: DEFAULT_MONTHLY_BUDGETS })).lanes).toEqual({ "divine-union": 20, "regen-civics": 180, reserve: 30 });
});

test("/budget rye shows the Regen Civics line with a note, and /budget rye 200 sets Regen Civics", async () => {
  t = await makeTestApp();
  const TZ = "America/Los_Angeles";
  await reserve({ db: t.db, timeZone: TZ, budgets: DEFAULT_MONTHLY_BUDGETS }, { lane: "regen-civics", provider: "fal", estimateUsd: 12, key: "a" });
  await t.app.handle(command("budget", "rye"));
  await t.app.handle(command("budget", "rye 200"));
  const month = monthOf(new Date(), TZ).label;
  expect(t.messenger.texts()).toEqual([
    `Rye is part of Regen Civics now (since 2026-11-22).\nRegen Civics in ${month}: $12.00 of $180.00`,
    `Rye is part of Regen Civics now (since 2026-11-22).\nRegen Civics budget is now $200.00 a month. $12.00 spent so far in ${month.split(" ")[0]}.`,
  ]);
});

test("/lessons rye and /stats rye answer for Regen Civics with the note", async () => {
  t = await makeTestApp();
  await t.db.insert(lessons).values({ text: "Keep my own phrasing in the hook.", lane: "regen-civics", scope: "clips", source: "rye", helpful: 1, evidence: [] });
  const [lesson] = await t.db.select().from(lessons);
  await seedFeedback(t.db, { lane: "regen-civics", verdict: "approve", approveOdds: 0.8 });
  await t.app.handle(command("lessons", "rye"));
  await t.app.handle(command("stats", "rye"));
  const [lessonsReply, statsReply] = t.messenger.texts();
  expect(lessonsReply).toBe(
    [
      "Rye is part of Regen Civics now (since 2026-11-22).",
      "Lessons from your Regen Civics reviews:",
      `${lesson?.id}. [clips] Keep my own phrasing in the hook. (yours, 1 for, 0 against)`,
      "/lesson <number> shows why. /forget <number> drops one.",
    ].join("\n"),
  );
  expect(statsReply?.split("\n").slice(0, 2)).toEqual(["Rye is part of Regen Civics now (since 2026-11-22).", "Your first call on the last Regen Civics clip:"]);
  const ran = await lessonsFor(t.db, { lane: laneOf("rye").id, stage: ALL_STAGES, limit: 10 });
  expect(ran.map((l) => l.text)).toEqual(["Keep my own phrasing in the hook."]);
});

test("/drop rye preselects Regen Civics", async () => {
  t = await makeTestApp();
  await t.app.handle(command("drop", "rye"));
  expect(t.messenger.texts()[0]).toMatch(/^Your drop link for Regen Civics, good once/);
  expect((await t.db.select().from(webLogins)).map((r) => r.next)).toEqual(["/drop?lane=regen-civics"]);
});

test("the help text, the ack and the drop page name two lanes", () => {
  const help = helpText(testConfig());
  expect(help).not.toMatch(/#rye/);
  expect(help).toContain("Lanes: #du Divine Union, #civics Regen Civics; #ship ReGen Ship, #priestess Priestess and #amora Amora on Regen Civics.");
  expect(startText(testConfig())).toContain("put #du Divine Union, #civics Regen Civics in a caption or note");
  expect(ackText(3, "S", { origin: "telegram", kind: "media" }, { lane: "divine-union", series: null }, true)).toBe(
    "Got it. #3 (S) for Divine Union (no lane tag, so the default; tag #civics or #du to choose). Transcribing.",
  );
  expect(dropOrder(LANES).map((l) => l.id)).toEqual(["regen-civics", "divine-union"]);
});

test("Divine Union stays fully separate: no merged name reaches it", () => {
  expect(Object.values(MERGED_LANES).map((m) => m.into)).not.toContain("divine-union");
  expect(laneFromText("#du the aura tax #rye")).toEqual({ lane: "divine-union", series: null });
  expect(laneOf("regen-civics")).toMatchObject({ kayfabe: false, satire: false });
});
