import { access } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "vitest";
import { REPO_DOCS_DIR, loadConfig } from "../../shared/config.ts";
import { DEFAULT_LANE_ID, LANES, LANE_IDS, laneDir, laneFromText, laneLabel, laneOf, laneTagsIn, mayRoute, parseLaneArg } from "../../shared/lanes.ts";

test("three lanes (SEEDS merged into Regen Civics), and only Divine Union has kayfabe and satire on", () => {
  expect(LANE_IDS).toEqual(["divine-union", "regen-civics", "rye"]);
  expect(LANES.filter((l) => l.kayfabe).map((l) => l.id)).toEqual(["divine-union"]);
  expect(LANES.filter((l) => l.satire).map((l) => l.id)).toEqual(["divine-union"]);
  expect(laneOf("divine-union")).toMatchObject({ name: "The Most Divine Union", tone: "deadpan and fully sincere in-world; the claims are absurd, the delivery never winks", docsDir: "docs/lanes/divine-union" });
  expect(laneOf("regen-civics").series).toEqual(["ReGen Ship", "Priestess", "Amora"]);
  expect(DEFAULT_LANE_ID).toBe("divine-union");
  expect(LANES.every((l) => l.defaultFormats.length > 0)).toBe(true);
  expect(() => laneOf("amora")).toThrow("Unknown lane amora");
});

test("every lane's docs folder exists", async () => {
  for (const lane of LANES) await expect(access(laneDir(REPO_DOCS_DIR, lane))).resolves.toBeUndefined();
  expect(laneDir(REPO_DOCS_DIR, laneOf("seeds"))).toBe(path.join(REPO_DOCS_DIR, "lanes", "regen-civics"));
});

test("a hashtag picks the lane, and #ship is the ReGen Ship series on Regen Civics", () => {
  expect(laneFromText("#du the aura tax")).toEqual({ lane: "divine-union", series: null });
  expect(laneFromText("forest garden walk #seeds")).toEqual({ lane: "regen-civics", series: null });
  expect(laneFromText("deck day #SHIP")).toEqual({ lane: "regen-civics", series: "ReGen Ship" });
  expect(laneFromText("#civics town hall")).toEqual({ lane: "regen-civics", series: null });
  expect(laneFromText("just me #rye")).toEqual({ lane: "rye", series: null });
  expect(laneFromText("#seeds then #du")).toEqual({ lane: "regen-civics", series: null });
});

test("no tag, a longer tag or no text means no lane", () => {
  expect(laneFromText("the aura tax")).toBeNull();
  expect(laneFromText("#seedsofchange")).toBeNull();
  expect(laneFromText("email rye#seeds")).toBeNull();
  expect(laneFromText(null)).toBeNull();
});

test("a command's lane argument takes the id or the tag", () => {
  for (const arg of ["seeds", "#seeds", "SEEDS", "ship"]) expect(parseLaneArg(arg)).toBe("regen-civics");
  expect(parseLaneArg("du")).toBe("divine-union");
  expect(parseLaneArg("divine-union")).toBe("divine-union");
  expect(parseLaneArg("civics")).toBe("regen-civics");
  expect(parseLaneArg("regen-civics")).toBe("regen-civics");
  expect(parseLaneArg("rye")).toBe("rye");
  expect(parseLaneArg("drop")).toBeNull();
  expect(parseLaneArg("")).toBeNull();
});

test("a lane's label, with its series", () => {
  expect(laneLabel({ lane: "divine-union", series: null })).toBe("Divine Union");
  expect(laneLabel({ lane: "regen-civics", series: "ReGen Ship" })).toBe("Regen Civics: ReGen Ship");
});

test("DEFAULT_LANE picks the lane for untagged uploads, and must be a lane", () => {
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
  expect(loadConfig(env).defaultLane).toBe("divine-union");
  expect(loadConfig({ ...env, DEFAULT_LANE: "seeds" }).defaultLane).toBe("regen-civics");
  expect(loadConfig({ ...env, DEFAULT_LANE: "rye" }).defaultLane).toBe("rye");
  expect(() => loadConfig({ ...env, DEFAULT_LANE: "amora" })).toThrow("DEFAULT_LANE");
});

test("the full lane ids and #regen work as tags too, in captions and commands alike", () => {
  expect(laneFromText("#divine-union the aura tax")).toEqual({ lane: "divine-union", series: null });
  expect(laneFromText("#regen-civics town hall")).toEqual({ lane: "regen-civics", series: null });
  expect(laneFromText("#regen town hall")).toEqual({ lane: "regen-civics", series: null });
  expect(laneFromText("#seeds")).toEqual({ lane: "regen-civics", series: null });
  expect(laneFromText("#rye")).toEqual({ lane: "rye", series: null });
  for (const arg of ["regen", "#regen", "regen-civics", "#regen-civics"]) expect(parseLaneArg(arg)).toBe("regen-civics");
  expect(parseLaneArg("#divine-union")).toBe("divine-union");
  expect(laneFromText("#regenship")).toBeNull();
});

test("a tag after a slash is part of a link, not a lane", () => {
  expect(laneFromText("see site.com/#seeds")).toBeNull();
  expect(laneFromText("site.com/#seeds and #civics")).toEqual({ lane: "regen-civics", series: null });
});

test("every tag in the text, in order: the first lane wins, and a series tag in that lane still counts", () => {
  expect(laneTagsIn("#seeds then #du")).toEqual([
    { tag: "#seeds", lane: "regen-civics", series: null },
    { tag: "#du", lane: "divine-union", series: null },
  ]);
  expect(laneFromText("#seeds the mast #ship")).toEqual({ lane: "regen-civics", series: "ReGen Ship" });
  expect(laneTagsIn("no tags")).toEqual([]);
});

test("the draft bibles keep a safety net: Regen Civics flags money and health", async () => {
  const { loadLearningDocs } = await import("../../shared/learning-docs.ts");
  const { createTestDb } = await import("../helpers/db.ts");
  const { db, drop } = await createTestDb();
  try {
    const triggers = async (lane: "regen-civics" | "rye") => (await loadLearningDocs(db, REPO_DOCS_DIR, lane)).flagTriggers;
    expect(await triggers("regen-civics")).toEqual(["financial_instruction", "health_claim"]);
    expect(await triggers("rye")).toEqual([]);
  } finally {
    await drop();
  }
});

test("M1 1.2: the kayfabe wall runs both ways; sincere lanes may share footage", () => {
  for (const to of ["regen-civics", "rye"] as const) expect(mayRoute("divine-union", to)).toBe(false);
  expect(mayRoute("divine-union", "divine-union")).toBe(true);
  expect(mayRoute("rye", "regen-civics")).toBe(true);
  // Red team 2026-11-19: a model must never move sincere footage into Divine Union. Rye starts a Divine Union order for that.
  for (const from of ["regen-civics", "rye"] as const) expect(mayRoute(from, "divine-union")).toBe(false);
});
