import path from "node:path";
import { expect, test } from "vitest";
import { concurrencyOf, loadConfig, parseConcurrency, parsePlatforms, parseSenderIds } from "../../shared/config.ts";

const ENV = {
  DATABASE_URL: "mysql://root@localhost/du",
  R2_ACCOUNT_ID: "acct",
  R2_ACCESS_KEY_ID: "key",
  R2_SECRET_ACCESS_KEY: "secret",
  DU_TELEGRAM_BOT_TOKEN: "123:abc",
  DU_TELEGRAM_OWNER_CHAT_ID: "987654",
  GOOGLE_SERVICE_ACCOUNT_JSON: "e30=",
  DIVINE_UNION_DRIVE_FOLDER_ID: "folder",
  DEEPGRAM_API_KEY: "dg",
  ANTHROPIC_API_KEY: "sk",
  STORY_BRAIN_MODEL: "model-a",
  STORY_BRAIN_MODEL_LONG: "model-b",
};

test("loads a full env with defaults filled in", () => {
  const c = loadConfig(ENV);
  expect(c.telegram.ownerChatId).toBe(987654);
  expect(c.r2.bucket).toBe("divine-union");
  expect(c.dailyClaudeBudgetUsd).toBe(10);
  expect(c.enabledPlatforms).toEqual(["youtube_shorts", "tiktok", "instagram"]);
  expect(c.drive?.pollMinutes).toBe(5);
  expect(c.whisper).toBeNull();
  expect(c.docsDir.endsWith(`${path.sep}docs${path.sep}`)).toBe(true);
});

test("names every missing variable", () => {
  const { STORY_BRAIN_MODEL: _a, DEEPGRAM_API_KEY: _b, ...partial } = ENV;
  expect(() => loadConfig(partial)).toThrow(/DEEPGRAM_API_KEY, STORY_BRAIN_MODEL/);
});

test("rejects a platform the system does not know", () => {
  expect(() => parsePlatforms("tiktok,myspace")).toThrow(/myspace/);
});

test("the Drive door, big-file mode, and the partner list are all optional", () => {
  const { GOOGLE_SERVICE_ACCOUNT_JSON: _a, DIVINE_UNION_DRIVE_FOLDER_ID: _b, ...noDrive } = ENV;
  const c = loadConfig(noDrive);
  expect(c.drive).toBeNull();
  expect(c.telegram.localServer).toBeNull();
  expect(c.telegram.senderIds).toEqual([]);
});

test("a blank variable counts as unset, the way Railway's raw editor leaves NAME=", () => {
  const c = loadConfig({ ...ENV, GOOGLE_SERVICE_ACCOUNT_JSON: "", DIVINE_UNION_DRIVE_FOLDER_ID: "", DU_TELEGRAM_API_ID: "", DU_TELEGRAM_API_HASH: "" });
  expect(c.drive).toBeNull();
  expect(c.telegram.localServer).toBeNull();
});

test("big-file mode and the partner list load", () => {
  const c = loadConfig({ ...ENV, DU_TELEGRAM_API_ID: "123456", DU_TELEGRAM_API_HASH: "0123abcd", DU_TELEGRAM_SENDER_IDS: "111, 222" });
  expect(c.telegram.localServer).toEqual({ apiId: 123456, apiHash: "0123abcd", stateDir: null });
  expect(c.telegram.senderIds).toEqual([111, 222]);
});

test("with a Railway volume, Telegram's server keeps its state on it", () => {
  const c = loadConfig({ ...ENV, DU_TELEGRAM_API_ID: "123456", DU_TELEGRAM_API_HASH: "0123abcd", RAILWAY_VOLUME_MOUNT_PATH: "/data" });
  expect(c.telegram.localServer?.stateDir).toBe("/data/telegram-bot-api");
});

test("a blank owner chat ID is named as missing, not read as 0", () => {
  expect(() => loadConfig({ ...ENV, DU_TELEGRAM_OWNER_CHAT_ID: "" })).toThrow(/DU_TELEGRAM_OWNER_CHAT_ID/);
  expect(() => loadConfig({ ...ENV, DU_TELEGRAM_OWNER_CHAT_ID: " " })).toThrow(/DU_TELEGRAM_OWNER_CHAT_ID/);
});

test("a blank setting that has a default gets the default", () => {
  const c = loadConfig({ ...ENV, DAILY_CLAUDE_BUDGET_USD: "", ENABLED_PLATFORMS: " " });
  expect(c.dailyClaudeBudgetUsd).toBe(10);
  expect(c.enabledPlatforms).toEqual(["youtube_shorts", "tiktok", "instagram"]);
});

test("half of a pair is an error that names the other half", () => {
  expect(() => loadConfig({ ...ENV, DU_TELEGRAM_API_ID: "123456" })).toThrow(/DU_TELEGRAM_API_HASH/);
  const { DIVINE_UNION_DRIVE_FOLDER_ID: _b, ...halfDrive } = ENV;
  expect(() => loadConfig(halfDrive)).toThrow(/DIVINE_UNION_DRIVE_FOLDER_ID/);
});

test("a sender that isn't a numeric Telegram ID is an error", () => {
  expect(parseSenderIds("")).toEqual([]);
  expect(() => parseSenderIds("111,@jess")).toThrow(/@jess/);
});

test("JOB_CONCURRENCY sets how many of each job kind one process runs at once; every kind defaults to 1", () => {
  expect(loadConfig(ENV).jobConcurrency).toEqual({});
  const c = loadConfig({ ...ENV, JOB_CONCURRENCY: "cut=1, transcribe=3" });
  expect(c.jobConcurrency).toEqual({ cut: 1, transcribe: 3 });
  expect(concurrencyOf(c, "transcribe")).toBe(3);
  expect(concurrencyOf(c, "story_brain")).toBe(1);
});

test("a JOB_CONCURRENCY entry with an unknown kind or a bad count is an error", () => {
  expect(parseConcurrency("")).toEqual({});
  expect(() => parseConcurrency("render=2")).toThrow(/unknown job kind "render"/);
  expect(() => parseConcurrency("cut=0")).toThrow(/"cut=0"/);
  expect(() => parseConcurrency("cut")).toThrow(/"cut"/);
});

test("JOB_CONCURRENCY refuses more than one at a time for a kind that must run alone", () => {
  expect(parseConcurrency("lessons=1")).toEqual({ lessons: 1 });
  expect(() => parseConcurrency("lessons=2")).toThrow(/lessons runs one job at a time/);
});

// Rye, 2026-11-17: the absurdity is the tell.
test("the price floor and the bio tell default to Rye's line, and either can be changed", () => {
  expect(loadConfig(ENV).kayfabe).toEqual({ priceFloorUsd: 11111, bioTell: "11,111 lifetimes together. Field Adjacency from $111,111.", extraTells: ["funny", "skit", "sketch", "humor"] });
  const c = loadConfig({ ...ENV, DU_PRICE_FLOOR_USD: "22222", KAYFABE_BIO_TELL: "Union Adjacency from $222,222. Per aura." });
  expect(c.kayfabe).toEqual({ priceFloorUsd: 22222, bioTell: "Union Adjacency from $222,222. Per aura.", extraTells: ["funny", "skit", "sketch", "humor"] });
});

test("a bio tell that says comedy, or carries a plausible price, stops the boot", () => {
  expect(() => loadConfig({ ...ENV, KAYFABE_BIO_TELL: "A comedy ministry." })).toThrow(/KAYFABE_BIO_TELL must not say "comedy"/);
  expect(() => loadConfig({ ...ENV, KAYFABE_BIO_TELL: "Sessions from $40." })).toThrow(/KAYFABE_BIO_TELL: '\$40' is under the \$11,111 floor/);
  expect(() => loadConfig({ ...ENV, DU_PRICE_FLOOR_USD: "0" })).toThrow(/DU_PRICE_FLOOR_USD/);
});

test("M1 1.2: each order purpose has a model, STORY_BRAIN_MODEL unless set", () => {
  expect(loadConfig(ENV).models).toEqual({ planner: "model-a", miner: "model-a", director: "model-a", critic: "model-a", packager: "model-a" });
  expect(loadConfig({ ...ENV, PLANNER_MODEL: "planner-x", CRITIC_MODEL: "" }).models).toMatchObject({ planner: "planner-x", critic: "model-a" });
});

test("music beds: the Eleven Music fallback is off unless BEDS_ELEVEN_MUSIC turns it on (Suno is the source)", () => {
  expect(loadConfig(ENV).beds).toEqual({ elevenMusic: false });
  expect(loadConfig({ ...ENV, BEDS_ELEVEN_MUSIC: "1" }).beds).toEqual({ elevenMusic: true });
  expect(loadConfig({ ...ENV, BEDS_ELEVEN_MUSIC: "true" }).beds).toEqual({ elevenMusic: true });
  expect(loadConfig({ ...ENV, BEDS_ELEVEN_MUSIC: "0" }).beds).toEqual({ elevenMusic: false });
  expect(() => loadConfig({ ...ENV, BEDS_ELEVEN_MUSIC: "yes" })).toThrow(/BEDS_ELEVEN_MUSIC/);
});

test("the red-team's operations settings: defaults, and each one set", () => {
  expect(loadConfig(ENV).ops).toEqual({ mysqldumpBin: "mariadb-dump", dbPoolSize: 10, mediaSlots: null, x264Threads: null });
  expect(loadConfig({ ...ENV, MYSQLDUMP_BIN: "/usr/bin/mysqldump", DB_POOL_SIZE: "20", MEDIA_SLOTS: "3", X264_THREADS: "6" }).ops).toEqual({
    mysqldumpBin: "/usr/bin/mysqldump",
    dbPoolSize: 20,
    mediaSlots: 3,
    x264Threads: 6,
  });
  expect(() => loadConfig({ ...ENV, MEDIA_SLOTS: "0" })).toThrow(/MEDIA_SLOTS/);
});

// Item 5 (Ask and Learn batch C): plan cards read TZ, the posting list POST_TODAY_TZ, and Rye's
// laptop a third. Now every time he reads comes from one zone: STUDIO_TZ, else POST_TODAY_TZ.
test("one zone for everything Rye reads: STUDIO_TZ, else POST_TODAY_TZ, never TZ", () => {
  const plain = loadConfig({ ...ENV, TZ: "America/Los_Angeles" });
  expect([plain.timezone, plain.posting.timeZone]).toEqual(["Pacific/Honolulu", "Pacific/Honolulu"]);
  const post = loadConfig({ ...ENV, TZ: "America/Los_Angeles", POST_TODAY_TZ: "America/Denver" });
  expect([post.timezone, post.posting.timeZone]).toEqual(["America/Denver", "America/Denver"]);
  const studio = loadConfig({ ...ENV, TZ: "America/Los_Angeles", POST_TODAY_TZ: "America/Denver", STUDIO_TZ: "America/New_York" });
  expect([studio.timezone, studio.posting.timeZone]).toEqual(["America/New_York", "America/New_York"]);
  expect(loadConfig({ ...ENV, STUDIO_TZ: "" }).timezone).toBe("Pacific/Honolulu");
  expect(() => loadConfig({ ...ENV, STUDIO_TZ: "Mars/Olympus" })).toThrow(/STUDIO_TZ/);
});
