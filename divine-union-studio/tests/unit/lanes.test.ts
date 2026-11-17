import { access } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "vitest";
import { REPO_DOCS_DIR, loadConfig } from "../../shared/config.ts";
import { DEFAULT_LANE_ID, LANES, LANE_IDS, laneDir, laneFromText, laneLabel, laneOf, parseLaneArg } from "../../shared/lanes.ts";

test("four lanes, and only Divine Union has kayfabe and satire on", () => {
  expect(LANE_IDS).toEqual(["divine-union", "seeds", "regen-civics", "rye"]);
  expect(LANES.filter((l) => l.kayfabe).map((l) => l.id)).toEqual(["divine-union"]);
  expect(LANES.filter((l) => l.satire).map((l) => l.id)).toEqual(["divine-union"]);
  expect(laneOf("divine-union")).toMatchObject({ name: "The Most Divine Union", tone: "deadpan satire", docsDir: "docs/lanes/divine-union" });
  expect(laneOf("seeds").series).toEqual(["ReGen Ship"]);
  expect(DEFAULT_LANE_ID).toBe("divine-union");
  expect(LANES.every((l) => l.defaultFormats.length > 0)).toBe(true);
  expect(() => laneOf("amora")).toThrow("Unknown lane amora");
});

test("every lane's docs folder exists", async () => {
  for (const lane of LANES) await expect(access(laneDir(REPO_DOCS_DIR, lane))).resolves.toBeUndefined();
  expect(laneDir(REPO_DOCS_DIR, laneOf("seeds"))).toBe(path.join(REPO_DOCS_DIR, "lanes", "seeds"));
});

test("a hashtag picks the lane, and #ship is the ReGen Ship series on SEEDS", () => {
  expect(laneFromText("#du the aura tax")).toEqual({ lane: "divine-union", series: null });
  expect(laneFromText("forest garden walk #seeds")).toEqual({ lane: "seeds", series: null });
  expect(laneFromText("deck day #SHIP")).toEqual({ lane: "seeds", series: "ReGen Ship" });
  expect(laneFromText("#civics town hall")).toEqual({ lane: "regen-civics", series: null });
  expect(laneFromText("just me #rye")).toEqual({ lane: "rye", series: null });
  expect(laneFromText("#seeds then #du")).toEqual({ lane: "seeds", series: null });
});

test("no tag, a longer tag or no text means no lane", () => {
  expect(laneFromText("the aura tax")).toBeNull();
  expect(laneFromText("#seedsofchange")).toBeNull();
  expect(laneFromText("email rye#seeds")).toBeNull();
  expect(laneFromText(null)).toBeNull();
});

test("a command's lane argument takes the id or the tag", () => {
  for (const arg of ["seeds", "#seeds", "SEEDS", "ship"]) expect(parseLaneArg(arg)).toBe("seeds");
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
  expect(laneLabel({ lane: "seeds", series: "ReGen Ship" })).toBe("SEEDS: ReGen Ship");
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
  expect(loadConfig({ ...env, DEFAULT_LANE: "seeds" }).defaultLane).toBe("seeds");
  expect(() => loadConfig({ ...env, DEFAULT_LANE: "amora" })).toThrow("DEFAULT_LANE");
});
