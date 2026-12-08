// WP L: SEEDS merged into Regen Civics (Rye, 2026-11-17). The name "seeds"
// still works everywhere it can come in (a hashtag, a command, DEFAULT_LANE,
// a stored brief, a job payload) and always means Regen Civics. The ReGen Ship
// and the priestess series are Regen Civics series.
import { afterEach, expect, test } from "vitest";
import { helpText } from "../../app/commands.ts";
import { DEFAULT_MONTHLY_BUDGETS, loadConfig } from "../../shared/config.ts";
import { Brief } from "../../shared/contract.ts";
import { lessons, uploads, webLogins } from "../../shared/db/schema.ts";
import { LANE_IDS, MERGED_LANES, laneFromText, laneLabel, laneOf, mergedNote, parseLaneArg, resolveLane } from "../../shared/lanes.ts";
import { budgetsNow, monthOf, reserve } from "../../shared/ledger.ts";
import { ALL_STAGES, lessonsFor } from "../../shared/lessons.ts";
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

test("SEEDS is no longer a lane: it is a merged name for Regen Civics", () => {
  expect(LANE_IDS).toEqual(["divine-union", "regen-civics"]);
  expect(MERGED_LANES.seeds).toEqual({ into: "regen-civics", name: "SEEDS", on: "2026-11-17" });
  expect(resolveLane("seeds")).toBe("regen-civics");
  expect(resolveLane("regen-civics")).toBe("regen-civics");
  expect(resolveLane("amora")).toBeNull();
  expect(resolveLane(null)).toBeNull();
  expect(laneOf("seeds").id).toBe("regen-civics");
  expect(laneOf("regen-civics").series).toEqual(["ReGen Ship", "Priestess", "Amora"]);
  expect(mergedNote("seeds")).toBe("SEEDS is part of Regen Civics now (since 2026-11-17).");
  expect(mergedNote("#SEEDS")).toBe("SEEDS is part of Regen Civics now (since 2026-11-17).");
  expect(mergedNote("civics")).toBeNull();
});

test("#seeds and #ship route to Regen Civics, and the ship keeps its series", () => {
  expect(laneFromText("forest garden walk #seeds")).toEqual({ lane: "regen-civics", series: null });
  expect(laneFromText("deck day #ship")).toEqual({ lane: "regen-civics", series: "ReGen Ship" });
  expect(laneFromText("#seeds the mast #ship")).toEqual({ lane: "regen-civics", series: "ReGen Ship" });
  expect(laneFromText("#civics the mast #ship")).toEqual({ lane: "regen-civics", series: "ReGen Ship" });
  expect(laneFromText("the grove keeper #priestess")).toEqual({ lane: "regen-civics", series: "Priestess" });
  expect(laneLabel({ lane: "regen-civics", series: "ReGen Ship" })).toBe("Regen Civics: ReGen Ship");
  for (const arg of ["seeds", "#seeds", "SEEDS", "ship", "priestess", "civics"]) expect(parseLaneArg(arg)).toBe("regen-civics");
});

test("a #seeds or #ship upload lands in Regen Civics", async () => {
  t = await makeTestApp();
  // Voice memos: a captioned video is an order now (G6, acceptance 38).
  await t.app.handle(video({ mime: "audio/mp4", fileName: "memo.m4a", caption: "forest walk #seeds" }));
  await t.app.handle(video({ mime: "audio/mp4", fileName: "memo2.m4a", caption: "#ship deck day", messageId: 11, fileId: "file-2", fileUniqueId: "uniq-2" }));
  expect((await t.db.select().from(uploads)).map((u) => [u.lane, u.series])).toEqual([
    ["regen-civics", null],
    ["regen-civics", "ReGen Ship"],
  ]);
  const acks = t.messenger.texts().map((m) => m.replace(/\([0-9A-Z]{26}\)/, "(id)"));
  expect(acks).toEqual(["Got it. #1 (id) for Regen Civics. Transcribing.", "Got it. #2 (id) for Regen Civics: ReGen Ship. Transcribing."]);
});

test("DEFAULT_LANE=seeds and a stored brief with lane seeds both mean Regen Civics", () => {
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
  expect(loadConfig({ ...env, DEFAULT_LANE: "seeds" }).defaultLane).toBe("regen-civics");
  const stored = { ...briefOf("01J8X00000000000000000SEED", { lane: "regen-civics", clips: [] }), lane: "seeds" };
  expect(Brief.parse(stored).lane).toBe("regen-civics");
});

test("the budgets fold: Regen Civics gets SEEDS' 150 plus its own 30", async () => {
  expect(DEFAULT_MONTHLY_BUDGETS.lanes).toEqual({ "divine-union": 20, "regen-civics": 180, reserve: 30 });
  t = await makeTestApp();
  expect((await budgetsNow({ db: t.db, budgets: DEFAULT_MONTHLY_BUDGETS })).lanes["regen-civics"]).toBe(180);
});

test("/budget seeds shows the Regen Civics line with a note, and /budget seeds 200 sets Regen Civics", async () => {
  t = await makeTestApp();
  const TZ = "America/Los_Angeles";
  await reserve({ db: t.db, timeZone: TZ, budgets: DEFAULT_MONTHLY_BUDGETS }, { lane: "regen-civics", provider: "fal", estimateUsd: 12, key: "a" });
  await t.app.handle(command("budget", "seeds"));
  await t.app.handle(command("budget", "seeds 200"));
  await t.app.handle(command("budget", "civics"));
  const month = monthOf(new Date(), TZ).label;
  expect(t.messenger.texts()).toEqual([
    `SEEDS is part of Regen Civics now (since 2026-11-17).\nRegen Civics in ${month}: $12.00 of $180.00`,
    `SEEDS is part of Regen Civics now (since 2026-11-17).\nRegen Civics budget is now $200.00 a month. $12.00 spent so far in ${month.split(" ")[0]}.`,
    `Regen Civics in ${month}: $12.00 of $200.00`,
  ]);
});

test("/lessons seeds still works and says it's Regen Civics now; seeds lessons are Regen Civics lessons", async () => {
  t = await makeTestApp();
  await t.db.insert(lessons).values({ text: "Open on the land itself.", lane: "regen-civics", scope: "clips", source: "rye", helpful: 1, evidence: [] });
  const [lesson] = await t.db.select().from(lessons);
  await seedFeedback(t.db, { lane: "regen-civics", verdict: "approve", approveOdds: 0.8 });
  await t.app.handle(command("lessons", "seeds"));
  await t.app.handle(command("stats", "seeds"));
  const [lessonsReply, statsReply] = t.messenger.texts();
  expect(lessonsReply).toBe(
    [
      "SEEDS is part of Regen Civics now (since 2026-11-17).",
      "Lessons from your Regen Civics reviews:",
      `${lesson?.id}. [clips] Open on the land itself. (yours, 1 for, 0 against)`,
      "/lesson <number> shows why. /forget <number> drops one.",
    ].join("\n"),
  );
  expect(statsReply?.split("\n").slice(0, 2)).toEqual(["SEEDS is part of Regen Civics now (since 2026-11-17).", "Your first call on the last Regen Civics clip:"]);
  // A story brain run asking for "seeds" (an old job payload) reads the same lessons.
  const ran = await lessonsFor(t.db, { lane: laneOf("seeds").id, stage: ALL_STAGES, limit: 10 });
  expect(ran.map((l) => l.text)).toEqual(["Open on the land itself."]);
});

test("/drop seeds preselects Regen Civics", async () => {
  t = await makeTestApp();
  await t.app.handle(command("drop", "seeds"));
  expect(t.messenger.texts()[0]).toMatch(/^Your drop link for Regen Civics, good once/);
  expect((await t.db.select().from(webLogins)).map((r) => r.next)).toEqual(["/drop?lane=regen-civics"]);
});

test("the help text names no SEEDS lane: Regen Civics carries the ship and the priestess", () => {
  const help = helpText(testConfig());
  expect(help).not.toMatch(/seeds/i);
  expect(help).toContain("Lanes: #du Divine Union, #civics Regen Civics; #ship ReGen Ship, #priestess Priestess and #amora Amora on Regen Civics.");
  expect(help).toContain("/lessons civics for one show");
  expect(help).toContain("/stats civics for one show");
  expect(help).toContain("/budget civics 200 sets a show's monthly budget");
});

test("Divine Union stays fully separate: no merged name or series reaches it", () => {
  const du = laneOf("divine-union");
  expect(du.series).toEqual([]);
  expect(du.kayfabe && du.satire).toBe(true);
  expect(laneOf("regen-civics")).toMatchObject({ kayfabe: false, satire: false });
  expect(Object.values(MERGED_LANES).map((m) => m.into)).not.toContain("divine-union");
  expect(laneFromText("#du the aura tax #ship")).toEqual({ lane: "divine-union", series: null });
});
