# Telegram Inbox and Railway Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Rye and Rye's partner send videos of up to 2 GB straight to the Telegram bot from their phones. The app runs on Railway with every key set there, `/check` tests each outside service from Telegram, and the Google Drive folder becomes optional.

**Architecture:** In big-file mode the app starts Telegram's own Bot API server (the official `telegram-bot-api`, in `--local` mode) as a supervised child process on 127.0.0.1, points grammY at it, and reads each downloaded file straight off that server's disk before deleting it. The server keeps its login and message queue on a Railway volume, so deploys and restarts lose nothing; without a volume, the app hands the bot over at every shutdown instead. The bot leaves Telegram's cloud server once, after the local server has accepted it (recorded in a new `app_state` table). A second sender list lets Rye's partner send material; Rye keeps the acks, the cards, and the commands.

**Tech Stack:** Unchanged from the v1 plan (Node 22 running TypeScript directly, pnpm 10, MySQL 8 with drizzle-orm, grammY, vitest 5 with mysql-memory-server), plus `telegram-bot-api` (C++, Bot API 10.3), built from Telegram's source in the Dockerfile.

---

## Why this plan

The v1 plan made the Google Drive folder the only way to send a file over 20 MB, and Rye couldn't upload to it from a phone. Rye and Rye's partner both need to send material, both from phones. Telegram's cloud Bot API only lets a bot fetch 20 MB, but Telegram publishes its own Bot API server, and in `--local` mode that server fetches anything Telegram carries (2 GB a file). Running it next to the app turns the bot into the one door for everything.

Rye also chose Railway over a Claude cloud environment for the keys: they have to live in Railway anyway, and Railway's dashboard works from a phone. So the first live test is the real deploy, and `/check` replaces the laptop-only `pnpm smoke` step of the v1 first-deploy checklist.

## Decisions

| # | Decision | Why |
|---|---|---|
| D1 | Big-file mode: run Telegram's own Bot API server next to the app. It reverses PLAN.md's "Do not try to work around this; Drive is the big-file door." | Both partners can send full-quality video from the Telegram app, which keeps uploading in the background. No Google account, no browser upload. |
| D2 | Big-file mode is on when `DU_TELEGRAM_API_ID` and `DU_TELEGRAM_API_HASH` are set; without them the app keeps the 20 MB cloud behavior. | Local dev and tests need no C++ binary. |
| D3 | The Drive door stays, but only when both Drive variables are set. | It works and is tested; nobody has to set up Google Cloud to deploy. |
| D4 | `DU_TELEGRAM_SENDER_IDS` lists who else may send material. Their material gets a one-line receipt in their chat. Rye gets every ack and card, and only Rye runs commands. | One control surface. Only Rye approves, per the human gate. |
| D5 | A partner's plain text is always a standalone idea, never a note on the latest upload, and their ideas carry their chat id in `origin_ref`. Rye's own plain text can still land as a note on the partner's latest upload. | The latest upload may be Rye's. Telegram numbers messages per chat, so `msg:7` from two chats would collide. Rye is the editor, and the reply ("Added that note to #3") says where it went; `/idea` keeps a line standalone. |
| D6 | A private message from anyone else stores nothing and tells Rye their name and ID: once a day per person, at most five people a day, and never awaited. Groups are dropped unread. | That is how Rye learns the partner's ID without any tool. A bot's username can be found, so a burst of strangers must not flood the chat or stall real acks. |
| D7 | The bot leaves Telegram's cloud server only after the local server has accepted it (`getMe`), once per bot, recorded in `app_state`. Starting in cloud mode forgets the record. `pnpm smoke` skips its Telegram check in big-file mode. | Telegram only promises every update to one server. A wrong api_id must not strand the bot off both servers, and any later cloud call logs the bot back in there. |
| D8 | The server keeps its login and queue (`--dir`) on a Railway volume when one is attached, and its downloads (`--files-dir`) on the container's own disk. | With a volume Railway never runs two deployments at once, and the login survives deploys and crashes, so nothing is lost and the bot doesn't log in again each time. Downloads stay off the volume's 5 GB. |
| D9 | In big-file mode the app keeps taking messages while running work finishes, then stops polling and releases the server. Without a volume it logs the bot out of the local server first. | Each deployment runs its own server, so there is no cloud 409 to make way for; anything Telegram hands this server during the drain would otherwise be lost. |
| D10 | `/check` runs the same live checks as `pnpm smoke` from inside the app, in the background, each within 3 minutes. Its Claude calls go through `runAgent`, logged with purpose `check` and cut off after 2 minutes. | Rye works from a phone. The bot handles one update at a time, so a slow check must not hold up acks. |
| D11 | `getFile` in big-file mode asks again every 4 minutes until the file is there, for up to 25 minutes; the capture lease goes from 15 to 30 minutes. | The server answers only once the whole file is downloaded, Node's fetch gives up on a reply after 5 minutes, and the server drops an idle connection after 500 seconds. Each ask joins the same download. |

## Read this first

**Spec.** `PLAN.md` (updated by Task 10), `docs/contract.md`, `docs/kayfabe.md`, the v1 plan `docs/plans/2026-09-27-v1-pipeline.md`, and this plan. This plan starts where the v1 plan's Task 22 and the shutdown fix after it (`a105c66`) left off.

**What was verified.** Every code block in this plan ran as one project on 2026-09-28 (Node 22.22, pnpm 10.4, TypeScript 7.0, vitest 5.0, MySQL 8.0): 45 test files, 214 tests, all passing, with a clean typecheck. The tasks were then replayed in order: each task's tests failed before its implementation and passed after it. The counts and failures below come from that replay.

Telegram's Bot API server, at the commit the Dockerfile pins (`e3e9dd8e`, Bot API 10.3), was built from source with the Dockerfile's commands on Ubuntu 24.04. With 4 compile jobs it took 25.5 minutes. The largest file alone needed 2.6 GB of memory to compile, and the stripped binary is 34 MB. `BotApiServer` then drove the real binary: it answered in 67 ms and stopped in 8 ms on SIGTERM, and a missing binary failed the start at once.

The finished app was also booted in big-file mode against a stand-in server (a small script answering the Bot API calls grammY makes), with and without a volume. It started the server with only `PATH` and the two Telegram keys in its environment, called `getMe` on it before trying the cloud logout (which failed on the network here and so was left for the next start), and logged `listening as @DivineUnionBot (big-file mode)`. A `/check` sent through the stand-in got its "Checking..." reply at once, then one line per service while polling went on. On SIGTERM it kept polling until the work was done, then logged the bot out of the local server (without a volume only) and stopped it, and exited with code 0 within 2 seconds. Against a stand-in that crashes at once, it restarted it four times, then said the server keeps crashing and exited with code 1 after 9 seconds.

**What was not verified.** Live Telegram (the build session can't reach Telegram), the Docker image build itself (no Docker daemon; the server was compiled on Ubuntu 24.04 with GCC 13, while the Dockerfile uses Debian bookworm's GCC 12), Railway's build time limit for a 30-minute compile, and R2, Deepgram, and Claude with real keys. The first Railway build and `/check` on the deployed bot cover these.

**Rules (from CLAUDE.md).** The same as the v1 plan: TDD exactly as written, never mock `shared/contract.ts`, only `shared/status.ts` writes statuses, only `shared/agent.ts` imports the Agent SDK and every call carries `maxTurns` and `maxBudgetUsd`, fail loudly to Telegram, no em-dashes and American spelling in anything Rye reads, and model IDs only in env vars.

**Order.** Tasks 0 to 10, in order. Each task's full-suite count assumes every earlier task is done.

## Acceptance tests added

| # | PLAN.md section 6 | Test file | Task |
|---|---|---|---|
| 10 | Big-file mode: a 400 MB video sent as a file is acked in 5 s, briefed, and its local copy deleted | `tests/acceptance/10-telegram-big-file.test.ts` | 6 |
| 11 | The partner's video gets a receipt and a named ack; their text is an idea; they can't run commands; a stranger is reported once, and a burst of strangers is capped | `tests/acceptance/11-partner.test.ts` | 3 |

Tests 1 to 9 stay as they are. Tests 2 and 3 now cover the optional Drive door.

## Tasks

### Task 0: Prepare the workspace

**Goal:** A branch with the v1 pipeline and its shutdown fix, installed and green. Nothing is committed in this task.

**Step 1: Start from the v1 branch**

From the repo root, work on the branch that carries the v1 pipeline (`claude/divine-union-starter-kit-xc4lb4`, PR #2), or on `main` once PR #2 is merged. Its last commit is the shutdown fix, `a105c66` (`fix(app): shut down cleanly when Telegram is unreachable`).

```bash
git log --oneline -1
cd divine-union-studio
```

Every later command runs in `divine-union-studio/`.

**Step 2: Install and run the suite**

Run: `corepack enable && pnpm install --frozen-lockfile && pnpm test && pnpm typecheck`

Expected: `Test Files  37 passed (37)` and `Tests  161 passed (161)`, then no typecheck output.

### Task 1: Settings: the optional Drive door, the partner list, and big-file mode

**Goal:** The config loads without the Drive variables, reads the partner list and the big-file pair, and the app runs with the Drive door off.

**Notes:**

- Every blank variable (`NAME=`, which Railway's raw editor leaves for an empty value, or only spaces) counts as unset: a required one is named as missing, and an optional one falls back to its default.
- `DU_TELEGRAM_OWNER_CHAT_ID` must be positive: Rye's chat with the bot is a private chat, and its id is Rye's user ID.
- The Drive pair and the big-file pair are both-or-neither, and the error names both variables.
- When Railway has a volume attached it sets `RAILWAY_VOLUME_MOUNT_PATH`; big-file mode then keeps the server's state in `<mount>/telegram-bot-api` (D8), else `stateDir` is null.
- `Deps.drive` becomes `DriveClient | null`. With it off, the poll and the boot check do nothing, and a Drive upload left over from before fails loudly at the download.
- `tests/helpers/app.ts` keeps a `FakeDrive` for tests to fill, but hands the app `null` when the door is off.

**Files:**

- Modify: `app/build.ts`
- Modify: `app/context.ts`
- Modify: `app/main.ts`
- Modify: `shared/config.ts`
- Modify: `stations/01-capture/capture.ts`
- Test (modify): `tests/acceptance/02-drive-large-video.test.ts`
- Modify: `tests/helpers/app.ts`
- Modify: `tests/helpers/config.ts`
- Test (modify): `tests/unit/config.test.ts`
- Test: `tests/unit/drive-off.test.ts`

**Step 1: Write the failing tests**

Apply this diff to `tests/acceptance/02-drive-large-video.test.ts`:

```diff
@@ -26,7 +26,7 @@ afterEach(() => t.cleanup());
 
 test("a 400 MB Drive video streams to R2 and is briefed, acked as origin: drive", async () => {
   // A poll every 5 minutes leaves 15 of the 20 minutes for the pipeline.
-  expect(t.config.drive.pollMinutes).toBeLessThanOrEqual(5);
+  expect(t.config.drive?.pollMinutes).toBeLessThanOrEqual(5);
   t.blobs.keepStreams = false;
   t.drive.add({ id: "drive-big", name: "long-take.mov", mimeType: "video/quicktime", size: SIZE }, fourHundredMegabytes);
   t.agent.enqueue(success(modelOutput()));
```

Apply this diff to `tests/helpers/app.ts`:

```diff
@@ -20,7 +20,8 @@ export async function makeTestApp(opts: { transcript?: Transcript; config?: Part
   const transcriber = new FakeTranscriber(opts.transcript ?? AURA_TAX);
   const agent = new FakeAgent();
   const config = testConfig(opts.config);
-  const app = buildApp({ config, db, blobs, messenger, telegramFiles, drive, transcriber, agent });
+  // The fake Drive always exists so tests can fill it; the app only sees it when the door is on.
+  const app = buildApp({ config, db, blobs, messenger, telegramFiles, drive: config.drive ? drive : null, transcriber, agent });
   telegramFiles.files.set("file-1", Buffer.from("fake mp4 bytes"));
   return { app, db, messenger, blobs, telegramFiles, drive, transcriber, agent, config, cleanup: drop };
 }
```

Apply this diff to `tests/helpers/config.ts`:

```diff
@@ -4,7 +4,7 @@ export function testConfig(overrides: Partial<Config> = {}): Config {
   return {
     databaseUrl: "set-by-tests",
     r2: { accountId: "test", accessKeyId: "test", secretAccessKey: "test", bucket: "divine-union-test" },
-    telegram: { botToken: "test-token", ownerChatId: 4242 },
+    telegram: { botToken: "test-token", ownerChatId: 4242, senderIds: [], localServer: null },
     drive: { serviceAccountJson: "", folderId: "folder-1", pollMinutes: 5 },
     deepgram: { apiKey: "test", model: "nova-3" },
     storyBrain: { model: "test-model", modelLong: "test-model-long" },
@@ -17,3 +17,8 @@ export function testConfig(overrides: Partial<Config> = {}): Config {
     ...overrides,
   };
 }
+
+/** Changes part of the telegram block and keeps the rest of the test values. */
+export function telegramConfig(over: Partial<Config["telegram"]>): Pick<Config, "telegram"> {
+  return { telegram: { ...testConfig().telegram, ...over } };
+}
```

Replace `tests/unit/config.test.ts` with:

```ts
import { expect, test } from "vitest";
import { loadConfig, parsePlatforms, parseSenderIds } from "../../shared/config.ts";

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
  expect(c.docsDir.endsWith("/docs/")).toBe(true);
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
```

Create `tests/unit/drive-off.test.ts`:

```ts
import { afterEach, beforeEach, expect, test } from "vitest";
import { ingest } from "../../stations/01-capture/ingest.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp({ config: { drive: null } });
});
afterEach(() => t.cleanup());

test("with the Drive door off, the poll and the boot check do nothing", async () => {
  t.drive.add({ id: "vid-1" });
  expect(await t.app.pollDrive()).toBe(0);
  expect(await t.app.checkDrive()).toBe(true);
  expect(t.messenger.sent).toHaveLength(0);
});

test("a Drive upload left over from before the door was turned off fails loudly", async () => {
  await ingest(t.app.ctx.deps, {
    origin: "drive",
    originRef: "drive-1",
    contentHash: "md5:x",
    kind: "media",
    filename: "a.mov",
    mime: "video/quicktime",
    bytes: 1,
    note: null,
  });
  await t.app.drain();
  expect(t.messenger.find(/^Failed: #1 at download/)?.text).toContain("the Drive door is off");
});
```


**Step 2: Run them and watch them fail**

Run: `pnpm test tests/unit/config.test.ts tests/unit/drive-off.test.ts tests/acceptance/02-drive-large-video.test.ts`

Expected: `tests/unit/config.test.ts (11 tests | 8 failed)`, starting with `Bad or missing env vars: GOOGLE_SERVICE_ACCOUNT_JSON, DIVINE_UNION_DRIVE_FOLDER_ID`, and `tests/unit/drive-off.test.ts (2 tests | 2 failed)`: `Cannot read properties of null (reading 'folderId')`, then `expected 'Failed: #1 at download (...' to contain 'the Drive door is off'`.

**Step 3: Write the implementation**

Apply this diff to `app/build.ts`:

```diff
@@ -79,11 +79,17 @@ export function buildApp(deps: Deps): App {
       await within(settled, 10_000);
       await releaseClaims(ctx);
     },
-    pollDrive: () => pollDrive({ ...deps, alerter: ctx.alerter, folderId: deps.config.drive.folderId }),
+    pollDrive: async () => {
+      const { drive, config } = deps;
+      if (!drive || !config.drive) return 0;
+      return pollDrive({ ...deps, drive, alerter: ctx.alerter, folderId: config.drive.folderId });
+    },
     saturdayBatch: () => saturdayBatch(deps),
     checkDrive: async () => {
+      const { drive, config } = deps;
+      if (!drive || !config.drive) return true;
       try {
-        await deps.drive.checkFolder(deps.config.drive.folderId);
+        await drive.checkFolder(config.drive.folderId);
         return true;
       } catch (err) {
         await ctx.alerter.alert("drive-folder", `Can't read the Drive folder, so Drive uploads won't arrive: ${errorText(err)}`);
```

Apply this diff to `app/context.ts`:

```diff
@@ -14,7 +14,8 @@ export type Deps = {
   blobs: BlobStore;
   messenger: Messenger;
   telegramFiles: TelegramFiles;
-  drive: DriveClient;
+  /** Null when the Drive door is off (config.drive is null). */
+  drive: DriveClient | null;
   transcriber: Transcriber;
   agent: AgentRunner;
 };
```

Apply this diff to `app/main.ts`:

```diff
@@ -35,7 +35,7 @@ const app = buildApp({
   messenger,
   blobs: new R2BlobStore(config.r2),
   telegramFiles: new TelegramFileDownloader(bot.api, config.telegram.botToken),
-  drive: GoogleDriveClient.fromServiceAccount(config.drive.serviceAccountJson),
+  drive: config.drive ? GoogleDriveClient.fromServiceAccount(config.drive.serviceAccountJson) : null,
   transcriber: new FallbackTranscriber(new DeepgramTranscriber(config.deepgram.apiKey, config.deepgram.model), whisper),
   agent: new SdkAgentRunner(),
 });
@@ -58,9 +58,14 @@ app.checkDrive().catch(logAlertFailure);
 
 const onJobError = (err: unknown) => console.error("Scheduled job failed:", err);
 const jobs = [
-  new Cron(`*/${config.drive.pollMinutes} * * * *`, { protect: true, catch: onJobError }, async () => {
-    await app.pollDrive().catch((err) => app.ctx.alerter.alert("drive", `Drive poll failed: ${errorText(err)}`));
-  }),
+  // The Drive door is optional; with it off there is nothing to poll.
+  ...(config.drive
+    ? [
+        new Cron(`*/${config.drive.pollMinutes} * * * *`, { protect: true, catch: onJobError }, async () => {
+          await app.pollDrive().catch((err) => app.ctx.alerter.alert("drive", `Drive poll failed: ${errorText(err)}`));
+        }),
+      ]
+    : []),
   new Cron("0 9 * * 6", { timezone: config.timezone, protect: true, catch: onJobError }, async () => {
     await app
       .saturdayBatch()
```

Replace `shared/config.ts` with:

```ts
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

export const PLATFORMS = ["youtube_shorts", "tiktok", "instagram", "x", "threads"] as const;
export type Platform = (typeof PLATFORMS)[number];

const Env = z.object({
  DATABASE_URL: z.string().min(1),
  R2_ACCOUNT_ID: z.string().min(1),
  R2_ACCESS_KEY_ID: z.string().min(1),
  R2_SECRET_ACCESS_KEY: z.string().min(1),
  R2_BUCKET: z.string().min(1).default("divine-union"),
  DU_TELEGRAM_BOT_TOKEN: z.string().min(1),
  DU_TELEGRAM_OWNER_CHAT_ID: z.coerce.number().int().positive(),
  DU_TELEGRAM_SENDER_IDS: z.string().default(""),
  DU_TELEGRAM_API_ID: z.coerce.number().int().positive().optional(),
  DU_TELEGRAM_API_HASH: z.string().optional(),
  GOOGLE_SERVICE_ACCOUNT_JSON: z.string().optional(),
  DIVINE_UNION_DRIVE_FOLDER_ID: z.string().optional(),
  // Railway sets this when a volume is attached to the service.
  RAILWAY_VOLUME_MOUNT_PATH: z.string().optional(),
  DEEPGRAM_API_KEY: z.string().min(1),
  DEEPGRAM_MODEL: z.string().min(1).default("nova-3"),
  ANTHROPIC_API_KEY: z.string().min(1),
  STORY_BRAIN_MODEL: z.string().min(1),
  STORY_BRAIN_MODEL_LONG: z.string().min(1),
  DAILY_CLAUDE_BUDGET_USD: z.coerce.number().positive().default(10),
  ENABLED_PLATFORMS: z.string().default("youtube_shorts,tiktok,instagram"),
  DRIVE_POLL_MINUTES: z.coerce.number().int().min(1).max(59).default(5),
  TZ: z.string().default("America/Los_Angeles"),
  WHISPER_BIN: z.string().optional(),
  WHISPER_MODEL: z.string().optional(),
});

export type Config = {
  databaseUrl: string;
  r2: { accountId: string; accessKeyId: string; secretAccessKey: string; bucket: string };
  telegram: {
    botToken: string;
    ownerChatId: number;
    /** Others who may send material, such as Rye's partner. Only Rye runs commands and gets cards. */
    senderIds: number[];
    /**
     * Big-file mode: Telegram's own Bot API server runs next to the app, so
     * files up to 2 GB come through. stateDir is where it keeps its login and
     * message queue: a Railway volume if there is one, so both survive deploys.
     */
    localServer: { apiId: number; apiHash: string; stateDir: string | null } | null;
  };
  /** The optional second door. Null unless both Drive variables are set. */
  drive: { serviceAccountJson: string; folderId: string; pollMinutes: number } | null;
  deepgram: { apiKey: string; model: string };
  storyBrain: { model: string; modelLong: string };
  dailyClaudeBudgetUsd: number;
  enabledPlatforms: Platform[];
  timezone: string;
  whisper: { bin: string; model: string } | null;
  docsDir: string;
  promptsDir: string;
};

export const REPO_DOCS_DIR = fileURLToPath(new URL("../docs/", import.meta.url));
export const REPO_PROMPTS_DIR = fileURLToPath(new URL("../prompts/", import.meta.url));

export function parsePlatforms(list: string): Platform[] {
  const names = list.split(",").map((s) => s.trim()).filter(Boolean);
  for (const name of names) {
    if (!(PLATFORMS as readonly string[]).includes(name)) {
      throw new Error(`ENABLED_PLATFORMS: unknown platform "${name}"`);
    }
  }
  return names as Platform[];
}

/** "111, 222" to [111, 222]. A private chat's id is the person's Telegram user ID. */
export function parseSenderIds(list: string): number[] {
  const ids = list.split(",").map((s) => s.trim()).filter(Boolean);
  for (const id of ids) {
    if (!/^\d+$/.test(id)) throw new Error(`DU_TELEGRAM_SENDER_IDS: "${id}" is not a numeric Telegram user ID`);
  }
  return ids.map(Number);
}

/** Two variables that only work together: both set, or neither. */
function pair<T>(a: [string, T | undefined], b: [string, unknown]): T | undefined {
  if ((a[1] === undefined) !== (b[1] === undefined)) throw new Error(`Set both ${a[0]} and ${b[0]}, or neither.`);
  return a[1];
}

/**
 * Railway's raw editor leaves a variable with no value as NAME=. A blank or
 * all-space value counts as unset, for every variable: a required one is
 * named as missing, and an optional one falls back to its default.
 */
function withoutBlanks(env: NodeJS.ProcessEnv): Record<string, string> {
  return Object.fromEntries(Object.entries(env).filter((kv): kv is [string, string] => (kv[1] ?? "").trim() !== ""));
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = Env.safeParse(withoutBlanks(env));
  if (!parsed.success) {
    const missing = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Bad or missing env vars: ${missing}`);
  }
  const e = parsed.data;
  const apiId = pair(["DU_TELEGRAM_API_ID", e.DU_TELEGRAM_API_ID], ["DU_TELEGRAM_API_HASH", e.DU_TELEGRAM_API_HASH]);
  const serviceAccountJson = pair(
    ["GOOGLE_SERVICE_ACCOUNT_JSON", e.GOOGLE_SERVICE_ACCOUNT_JSON],
    ["DIVINE_UNION_DRIVE_FOLDER_ID", e.DIVINE_UNION_DRIVE_FOLDER_ID],
  );
  return {
    databaseUrl: e.DATABASE_URL,
    r2: {
      accountId: e.R2_ACCOUNT_ID,
      accessKeyId: e.R2_ACCESS_KEY_ID,
      secretAccessKey: e.R2_SECRET_ACCESS_KEY,
      bucket: e.R2_BUCKET,
    },
    telegram: {
      botToken: e.DU_TELEGRAM_BOT_TOKEN,
      ownerChatId: e.DU_TELEGRAM_OWNER_CHAT_ID,
      senderIds: parseSenderIds(e.DU_TELEGRAM_SENDER_IDS),
      localServer:
        apiId !== undefined && e.DU_TELEGRAM_API_HASH
          ? {
              apiId,
              apiHash: e.DU_TELEGRAM_API_HASH,
              stateDir: e.RAILWAY_VOLUME_MOUNT_PATH ? join(e.RAILWAY_VOLUME_MOUNT_PATH, "telegram-bot-api") : null,
            }
          : null,
    },
    drive:
      serviceAccountJson && e.DIVINE_UNION_DRIVE_FOLDER_ID
        ? { serviceAccountJson, folderId: e.DIVINE_UNION_DRIVE_FOLDER_ID, pollMinutes: e.DRIVE_POLL_MINUTES }
        : null,
    deepgram: { apiKey: e.DEEPGRAM_API_KEY, model: e.DEEPGRAM_MODEL },
    storyBrain: { model: e.STORY_BRAIN_MODEL, modelLong: e.STORY_BRAIN_MODEL_LONG },
    dailyClaudeBudgetUsd: e.DAILY_CLAUDE_BUDGET_USD,
    enabledPlatforms: parsePlatforms(e.ENABLED_PLATFORMS),
    timezone: e.TZ,
    whisper: e.WHISPER_BIN && e.WHISPER_MODEL ? { bin: e.WHISPER_BIN, model: e.WHISPER_MODEL } : null,
    docsDir: REPO_DOCS_DIR,
    promptsDir: REPO_PROMPTS_DIR,
  };
}
```

Apply this diff to `stations/01-capture/capture.ts`:

```diff
@@ -1,5 +1,6 @@
 // Copies a received file into R2 (inbox/{source_id}/...). Runs as a worker
 // stage, so the ack never waits on a download.
+import type { Readable } from "node:stream";
 import type { BlobStore } from "../../shared/blob.ts";
 import type { Db } from "../../shared/db/client.ts";
 import type { TelegramFiles } from "../../shared/messenger.ts";
@@ -7,14 +8,17 @@ import { getUpload } from "../../shared/repo.ts";
 import { transitionUpload } from "../../shared/status.ts";
 import type { DriveClient } from "./drive.ts";
 
-export type CaptureDeps = { db: Db; blobs: BlobStore; telegramFiles: TelegramFiles; drive: DriveClient };
+export type CaptureDeps = { db: Db; blobs: BlobStore; telegramFiles: TelegramFiles; drive: DriveClient | null };
+
+function fromDrive(drive: DriveClient | null, fileId: string): Promise<Readable> {
+  if (!drive) throw new Error("the Drive door is off (GOOGLE_SERVICE_ACCOUNT_JSON isn't set), so this Drive file can't be fetched");
+  return drive.download(fileId);
+}
 
 export async function captureStation(deps: CaptureDeps, sourceId: string): Promise<void> {
   const up = await getUpload(deps.db, sourceId);
   const body =
-    up.origin === "telegram"
-      ? await deps.telegramFiles.download(up.originRef)
-      : await deps.drive.download(up.originRef);
+    up.origin === "telegram" ? await deps.telegramFiles.download(up.originRef) : await fromDrive(deps.drive, up.originRef);
   await deps.blobs.putStream(up.r2Key, body, up.mime);
   await transitionUpload(deps.db, sourceId, "received");
 }
```


**Step 4: Run the tests and the typecheck**

Run: `pnpm test tests/unit/config.test.ts tests/unit/drive-off.test.ts tests/acceptance/02-drive-large-video.test.ts && pnpm typecheck`

Expected: `Test Files  3 passed (3)` and `Tests  14 passed (14)`, then no typecheck output.

**Step 5: Run the full suite**

Run: `pnpm test`

Expected: `Test Files  38 passed (38)` and `Tests  171 passed (171)`.

**Step 6: Commit**

```bash
git add app/build.ts app/context.ts app/main.ts shared/config.ts stations/01-capture/capture.ts tests/acceptance/02-drive-large-video.test.ts tests/helpers/app.ts tests/helpers/config.ts tests/unit/config.test.ts tests/unit/drive-off.test.ts
git commit -m "feat(config): optional Drive door, partner senders, big-file mode settings"
```

### Task 2: Replies that fit the setup

**Goal:** Only the cloud Bot API's 20 MB cap refuses a file, and the help text and the "I take..." reply say how to send big files in whichever setup is running.

**Notes:**

- `HELP` becomes `helpText(config)`.
- `sizeRefusal` and `captureHint` live in `stations/01-capture/telegram.ts`, next to `TELEGRAM_BOT_FILE_LIMIT`.

**Files:**

- Modify: `app/commands.ts`
- Modify: `app/inbound.ts`
- Modify: `stations/01-capture/telegram.ts`
- Test (modify): `tests/unit/commands.test.ts`
- Test: `tests/unit/replies.test.ts`

**Step 1: Write the failing tests**

Apply this diff to `tests/unit/commands.test.ts`:

```diff
@@ -1,7 +1,7 @@
 import { afterEach, beforeEach, expect, test } from "vitest";
 import { agentRuns, uploads } from "../../shared/db/schema.ts";
 import { getUpload } from "../../shared/repo.ts";
-import { HELP } from "../../app/commands.ts";
+import { helpText } from "../../app/commands.ts";
 import { modelOutput } from "../helpers/builders.ts";
 import { command, video } from "../helpers/events.ts";
 import { success } from "../helpers/fake-agent.ts";
@@ -59,7 +59,7 @@ test("/kill needs a whole upload; unknown commands get the help text", async ()
   expect(t.messenger.texts()).toEqual([
     "Which one? /kill 42, or reply /kill to its message.",
     "/kill stops a whole upload. To drop just #42-1, tap Kill on its card.",
-    HELP,
+    helpText(t.config),
   ]);
 });
```

Create `tests/unit/replies.test.ts`:

```ts
import { expect, test } from "vitest";
import { helpText } from "../../app/commands.ts";
import { captureHint, sizeRefusal } from "../../stations/01-capture/telegram.ts";
import { makeTestApp } from "../helpers/app.ts";
import { telegramConfig, testConfig } from "../helpers/config.ts";

const MB = 1024 * 1024;
const bigFileMode = testConfig(telegramConfig({ localServer: { apiId: 1, apiHash: "test-hash", stateDir: null } }));
const driveOnly = testConfig();
const neither = testConfig({ drive: null });

test("only the cloud Bot API's 20 MB cap refuses a file", () => {
  expect(sizeRefusal(bigFileMode, 1536 * MB)).toBeNull();
  expect(sizeRefusal(driveOnly, 20 * MB)).toBeNull();
  expect(sizeRefusal(driveOnly, null)).toBeNull();
  expect(sizeRefusal(driveOnly, 25 * MB)).toBe(
    "That file is 25 MB. Telegram bots can only fetch 20 MB, so drop this one in the Drive folder.",
  );
  expect(sizeRefusal(neither, 25 * MB)).toBe("That file is 25 MB. The bot can only fetch 20 MB until big-file mode is on.");
});

test("the help text says how to send big files in each setup", () => {
  expect(captureHint(bigFileMode)).toBe("Send videos as a file (paperclip, then File) to keep full quality. Up to 2 GB.");
  expect(captureHint(driveOnly)).toBe("Files over 20 MB go in the Drive folder.");
  expect(captureHint(neither)).toBe("Files over 20 MB need big-file mode.");
  expect(helpText(bigFileMode).split("\n")[0]).toBe(
    "Send video, voice notes, or text. Send videos as a file (paperclip, then File) to keep full quality. Up to 2 GB.",
  );
});

test("a photo gets the list of what the bot takes, with the hint for this setup", async () => {
  const t = await makeTestApp({ config: telegramConfig({ localServer: { apiId: 1, apiHash: "test-hash", stateDir: null } }) });
  try {
    await t.app.handle({ type: "unsupported", messageId: 5 });
    expect(t.messenger.texts()).toEqual([
      "I take video, voice notes, audio, and text. Send videos as a file (paperclip, then File) to keep full quality. Up to 2 GB.",
    ]);
  } finally {
    await t.cleanup();
  }
});
```


**Step 2: Run them and watch them fail**

Run: `pnpm test tests/unit/replies.test.ts tests/unit/commands.test.ts`

Expected: `tests/unit/replies.test.ts (3 tests | 3 failed)`: `sizeRefusal is not a function`, `captureHint is not a function`, and the old Drive wording in the photo reply; `tests/unit/commands.test.ts (6 tests | 1 failed)`: `helpText is not a function`.

**Step 3: Write the implementation**

Apply this diff to `app/commands.ts`:

```diff
@@ -1,28 +1,31 @@
 import { eq } from "drizzle-orm";
 import { spentTodayUsd } from "../shared/budget.ts";
+import type { Config } from "../shared/config.ts";
 import { canonWithStatus, decideCanon, addCanonItems, type CanonType } from "../shared/canon.ts";
 import { CANON_TYPES, uploads } from "../shared/db/schema.ts";
 import { clipCode, parseCode } from "../shared/ids.ts";
 import { STAGE_LABEL } from "../shared/notify.ts";
 import { clipsOf, findUploadByAck, findUploadBySeq, recentUploads, type UploadRow } from "../shared/repo.ts";
 import { killUpload, retryUpload, type Stage } from "../shared/status.ts";
-import type { Inbound } from "../stations/01-capture/telegram.ts";
+import { captureHint, type Inbound } from "../stations/01-capture/telegram.ts";
 import { ingestIdea } from "../stations/01-capture/ingest.ts";
 import { saturdayBatch, sendCards } from "../stations/05-review/review.ts";
 import type { Ctx } from "./context.ts";
 
 type Command = Extract<Inbound, { type: "command" }>;
 
-export const HELP = [
-  "Send video, voice notes, or text. Files over 20 MB go in the Drive folder.",
-  "/status  the last 10 uploads",
-  "/rush 42  send #42's review cards now",
-  "/reel  send every waiting card now, without waiting for Saturday",
-  "/kill 42  stop #42 and drop it",
-  "/retry 42  re-run #42 from where it failed",
-  "/idea <text>  save a standalone idea",
-  "/canon  list the canon inbox. /canon <text> adds one; /canon approve 3, /canon reject 3",
-].join("\n");
+export function helpText(config: Config): string {
+  return [
+    `Send video, voice notes, or text. ${captureHint(config)}`,
+    "/status  the last 10 uploads",
+    "/rush 42  send #42's review cards now",
+    "/reel  send every waiting card now, without waiting for Saturday",
+    "/kill 42  stop #42 and drop it",
+    "/retry 42  re-run #42 from where it failed",
+    "/idea <text>  save a standalone idea",
+    "/canon  list the canon inbox. /canon <text> adds one; /canon approve 3, /canon reject 3",
+  ].join("\n");
+}
 
 /** The code in the args ("42", "#42"), else the upload whose ack was replied to. */
 async function target(ctx: Ctx, c: Command, allowLatest: boolean): Promise<UploadRow | null> {
@@ -141,6 +144,6 @@ export async function runCommand(ctx: Ctx, c: Command): Promise<void> {
     case "canon":
       return canon(ctx, c.args);
     default:
-      await ctx.deps.messenger.send(HELP);
+      await ctx.deps.messenger.send(helpText(ctx.deps.config));
   }
 }
```

Apply this diff to `app/inbound.ts`:

```diff
@@ -4,7 +4,7 @@ import { clipCode } from "../shared/ids.ts";
 import { clipsOf, findClipByRedoPrompt, findUploadByAck, latestMediaSince, type UploadRow } from "../shared/repo.ts";
 import { transitionUpload } from "../shared/status.ts";
 import { ingest, ingestIdea } from "../stations/01-capture/ingest.ts";
-import { TELEGRAM_BOT_FILE_LIMIT, type Inbound } from "../stations/01-capture/telegram.ts";
+import { captureHint, sizeRefusal, type Inbound } from "../stations/01-capture/telegram.ts";
 import { onButton, setRedoNote } from "../stations/05-review/review.ts";
 import { runCommand } from "./commands.ts";
 import type { Ctx } from "./context.ts";
@@ -58,11 +58,8 @@ export async function handleInbound(ctx: Ctx, i: Inbound): Promise<void> {
   const { messenger } = ctx.deps;
   switch (i.type) {
     case "media": {
-      if (i.fileSize !== null && i.fileSize > TELEGRAM_BOT_FILE_LIMIT) {
-        const mb = Math.round(i.fileSize / (1024 * 1024));
-        await messenger.send(`That file is ${mb} MB. Telegram bots can only fetch 20 MB, so drop this one in the Drive folder.`);
-        return;
-      }
+      const refusal = sizeRefusal(ctx.deps.config, i.fileSize);
+      if (refusal) return void (await messenger.send(refusal));
       await ingest(ctx.deps, {
         origin: "telegram",
         originRef: i.fileId,
@@ -82,6 +79,6 @@ export async function handleInbound(ctx: Ctx, i: Inbound): Promise<void> {
     case "button":
       return onButton(ctx.deps, i.callbackId, i.data);
     case "unsupported":
-      await messenger.send("I take video, voice notes, audio, and text. Big files go in the Drive folder.");
+      await messenger.send(`I take video, voice notes, audio, and text. ${captureHint(ctx.deps.config)}`);
   }
 }
```

Apply this diff to `stations/01-capture/telegram.ts`:

```diff
@@ -1,9 +1,27 @@
 // The Telegram ear: turns grammY updates into plain Inbound events.
 import type { Bot } from "grammy";
 import type { Message } from "grammy/types";
+import type { Config } from "../../shared/config.ts";
 
+/** The cloud Bot API's getFile cap. Big-file mode has none (Telegram itself caps files at 2 GB). */
 export const TELEGRAM_BOT_FILE_LIMIT = 20 * 1024 * 1024;
 
+/** Why the bot can't take a file this size, or null if it can. */
+export function sizeRefusal(config: Config, fileSize: number | null): string | null {
+  if (config.telegram.localServer || fileSize === null || fileSize <= TELEGRAM_BOT_FILE_LIMIT) return null;
+  const mb = Math.round(fileSize / (1024 * 1024));
+  return config.drive
+    ? `That file is ${mb} MB. Telegram bots can only fetch 20 MB, so drop this one in the Drive folder.`
+    : `That file is ${mb} MB. The bot can only fetch 20 MB until big-file mode is on.`;
+}
+
+/** How to send big files in this setup, for the help text and the "I take..." reply. */
+export function captureHint(config: Config): string {
+  if (config.telegram.localServer) return "Send videos as a file (paperclip, then File) to keep full quality. Up to 2 GB.";
+  if (config.drive) return "Files over 20 MB go in the Drive folder.";
+  return "Files over 20 MB need big-file mode.";
+}
+
 export type Inbound =
   | {
       type: "media";
```


**Step 4: Run the tests and the typecheck**

Run: `pnpm test tests/unit/replies.test.ts tests/unit/commands.test.ts && pnpm typecheck`

Expected: `Test Files  2 passed (2)` and `Tests  9 passed (9)`, then no typecheck output.

**Step 5: Run the full suite**

Run: `pnpm test`

Expected: `Test Files  39 passed (39)` and `Tests  174 passed (174)`.

**Step 6: Commit**

```bash
git add app/commands.ts app/inbound.ts stations/01-capture/telegram.ts tests/unit/commands.test.ts tests/unit/replies.test.ts
git commit -m "feat(capture): replies about file size and help that fit the setup"
```

### Task 3: Rye's partner can send material; strangers are reported

**Goal:** The ear passes a listed sender's private messages on, tagged with who sent them, turns anyone else's private message into a `stranger` event, and drops groups. The partner gets receipts; Rye keeps the acks, the cards, and the commands.

**Notes:**

- `Messenger.sendTo(chatId, text)` sends a one-line receipt to another chat. Acks, cards, and alerts still go only to Rye.
- A partner's caption becomes the note `From <name>: <caption>`, so the story brain knows who said it.
- A partner's duplicate is theirs to hear about: `ingest` stays quiet to Rye when `from` is set, and the partner gets `Already have that one: #N.`
- `registerTelegramEar` now takes `{ ownerChatId, senderIds }`; `app/main.ts` passes both.
- A stranger's name and ID go to Rye once a day per person, for at most `STRANGER_NOTES_PER_DAY` (5) people a day, then one line says more came. The send is not awaited, so it never holds up the next update. The tally lives in `Ctx.strangers`, in memory: a restart can repeat a note, which is harmless.

**Files:**

- Modify: `app/build.ts`
- Modify: `app/context.ts`
- Modify: `app/inbound.ts`
- Modify: `app/main.ts`
- Modify: `shared/messenger.ts`
- Modify: `shared/telegram.ts`
- Modify: `stations/01-capture/ingest.ts`
- Modify: `stations/01-capture/telegram.ts`
- Test: `tests/acceptance/11-partner.test.ts`
- Modify: `tests/helpers/events.ts`
- Modify: `tests/helpers/fake-telegram.ts`
- Test (modify): `tests/unit/telegram-ear.test.ts`

**Step 1: Write the failing tests**

Create `tests/acceptance/11-partner.test.ts`:

```ts
// Acceptance test 11: Rye's partner, listed in DU_TELEGRAM_SENDER_IDS, sends
// material to the bot. They get a short receipt; Rye gets the ack naming them
// and, later, the cards. Only Rye runs commands. Anyone not on the list is
// reported to Rye once, and nothing they send is kept.
import { afterEach, beforeEach, expect, test } from "vitest";
import { uploads } from "../../shared/db/schema.ts";
import type { Sender } from "../../stations/01-capture/telegram.ts";
import { modelOutput } from "../helpers/builders.ts";
import { telegramConfig } from "../helpers/config.ts";
import { command, text, video } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const JESS: Sender = { chatId: 555, name: "Jess" };

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp({ config: telegramConfig({ senderIds: [JESS.chatId] }) });
});
afterEach(() => t.cleanup());

test("the partner's video gets a receipt, Rye's ack names them, and it is briefed", async () => {
  t.agent.enqueue(success(modelOutput()));
  await t.app.handle(video({ caption: "the late fee bit", from: JESS }));
  expect(t.messenger.sentTo).toEqual([{ chatId: 555, text: "Got it. #1. Rye gets the cards." }]);
  expect(t.messenger.find(/^Got it\. #1 \([0-9A-Z]{26}\) from Jess\. Transcribing\.$/)).toBeDefined();
  await t.app.drain();
  const [up] = await t.db.select().from(uploads);
  expect(up?.status).toBe("briefed");
  expect(up?.note).toBe("From Jess: the late fee bit");
  expect(t.agent.requests[0]?.prompt).toContain("From Jess: the late fee bit");
});

test("the partner's text is always an idea, never a note on Rye's latest upload", async () => {
  await t.app.handle(video());
  await t.app.handle(text("tighter", 2, null, JESS));
  const rows = await t.db.select().from(uploads);
  expect(rows.map((r) => [r.kind, r.note])).toEqual([
    ["media", null],
    ["idea", null],
  ]);
  expect(t.messenger.sentTo).toEqual([{ chatId: 555, text: "Saved as idea #2." }]);
  expect(t.messenger.find(/^Got it\. #2 \([0-9A-Z]{26}\) from Jess\. Saved as an idea\.$/)).toBeDefined();
});

test("the same message id in two chats makes two ideas", async () => {
  await t.app.handle(text("Rye's idea", 7));
  await t.app.handle(text("Jess's idea", 7, null, JESS));
  expect(await t.db.select().from(uploads)).toHaveLength(2);
});

test("a video Rye already sent is caught, and only the partner hears about it", async () => {
  await t.app.handle(video());
  t.messenger.clear();
  await t.app.handle(video({ messageId: 40, fileId: "other-id", from: JESS }));
  expect(await t.db.select().from(uploads)).toHaveLength(1);
  expect(t.messenger.sent).toEqual([]);
  expect(t.messenger.sentTo).toEqual([{ chatId: 555, text: "Already have that one: #1." }]);
});

test("only Rye runs commands", async () => {
  await t.app.handle(command("reel", "", null, JESS));
  expect(t.messenger.sent).toEqual([]);
  expect(t.messenger.sentTo).toEqual([{ chatId: 555, text: "Commands are Rye's. Send video, voice notes, audio, or text." }]);
});

test("someone not on the list is reported to Rye once, and nothing they sent is kept", async () => {
  const sam = { type: "stranger" as const, chatId: 777, name: "Sam", username: "sam" };
  await t.app.handle(sam);
  await t.app.handle(sam);
  expect(t.messenger.texts()).toEqual([
    "Sam (@sam) messaged the bot. Their Telegram ID is 777. To let them send material, add it to DU_TELEGRAM_SENDER_IDS in Railway.",
  ]);
  expect(await t.db.select().from(uploads)).toHaveLength(0);
});

test("a burst of strangers gets five notes, then one line that more came", async () => {
  for (let id = 1; id <= 8; id++) await t.app.handle({ type: "stranger", chatId: 900 + id, name: `S${id}`, username: null });
  const texts = t.messenger.texts();
  expect(texts).toHaveLength(6);
  expect(texts[4]).toBe(
    "S5 messaged the bot. Their Telegram ID is 905. To let them send material, add it to DU_TELEGRAM_SENDER_IDS in Railway.",
  );
  expect(texts[5]).toBe("More people are messaging the bot. No more notes about them today.");
});
```

Apply this diff to `tests/helpers/events.ts`:

```diff
@@ -1,6 +1,6 @@
-import type { Inbound } from "../../stations/01-capture/telegram.ts";
+import type { Inbound, MessageInbound, Sender } from "../../stations/01-capture/telegram.ts";
 
-export function video(over: Partial<Extract<Inbound, { type: "media" }>> = {}): Inbound {
+export function video(over: Partial<Extract<MessageInbound, { type: "media" }>> = {}): Inbound {
   return {
     type: "media",
     messageId: 1,
@@ -14,19 +14,24 @@ export function video(over: Partial<Extract<Inbound, { type: "media" }>> = {}):
   };
 }
 
-export const text = (body: string, messageId = 2, replyTo: number | null = null): Inbound => ({
+/** `from` is set only for someone other than Rye, as the ear does. */
+const sender = (from?: Sender) => (from ? { from } : {});
+
+export const text = (body: string, messageId = 2, replyTo: number | null = null, from?: Sender): Inbound => ({
   type: "text",
   messageId,
   text: body,
   replyTo,
+  ...sender(from),
 });
 
-export const command = (name: string, args = "", replyTo: number | null = null): Inbound => ({
+export const command = (name: string, args = "", replyTo: number | null = null, from?: Sender): Inbound => ({
   type: "command",
   messageId: 3,
   name,
   args,
   replyTo,
+  ...sender(from),
 });
 
 export const button = (data: string): Inbound => ({ type: "button", callbackId: "cb-1", data });
```

Apply this diff to `tests/helpers/fake-telegram.ts`:

```diff
@@ -5,6 +5,8 @@ export type SentMessage = { id: number; text: string; opts: SendOptions };
 
 export class FakeMessenger implements Messenger {
   readonly sent: SentMessage[] = [];
+  /** Receipts sent to chats other than Rye's. */
+  readonly sentTo: { chatId: number; text: string }[] = [];
   readonly answers: { callbackId: string; text?: string }[] = [];
   private nextId = 1000;
   private failing: RegExp | null = null;
@@ -24,6 +26,10 @@ export class FakeMessenger implements Messenger {
     return id;
   }
 
+  async sendTo(chatId: number, text: string): Promise<void> {
+    this.sentTo.push({ chatId, text });
+  }
+
   async answerButton(callbackId: string, text?: string): Promise<void> {
     this.answers.push({ callbackId, text });
   }
@@ -42,6 +48,7 @@ export class FakeMessenger implements Messenger {
 
   clear(): void {
     this.sent.length = 0;
+    this.sentTo.length = 0;
     this.answers.length = 0;
   }
 }
```

Replace `tests/unit/telegram-ear.test.ts` with:

```ts
import { Bot } from "grammy";
import type { Message, Update } from "grammy/types";
import { expect, test } from "vitest";
import { registerTelegramEar, toInbound, type Inbound } from "../../stations/01-capture/telegram.ts";

const OWNER = 4242;
const base = { message_id: 10, date: 0, chat: { id: OWNER, type: "private" as const, first_name: "Rye" } };
const msg = (extra: Partial<Message>): Message => ({ ...base, ...extra }) as Message;

test("video, round video, voice, and audio become media", () => {
  expect(toInbound(msg({ video: { file_id: "v", file_unique_id: "vu", width: 1, height: 1, duration: 30, file_size: 9, mime_type: "video/mp4" }, caption: "cut it hard" }))).toEqual({
    type: "media", messageId: 10, fileId: "v", fileUniqueId: "vu", fileSize: 9, mime: "video/mp4", fileName: null, caption: "cut it hard",
  });
  expect(toInbound(msg({ video_note: { file_id: "n", file_unique_id: "nu", length: 1, duration: 5 } }))).toMatchObject({ type: "media", mime: "video/mp4" });
  expect(toInbound(msg({ voice: { file_id: "o", file_unique_id: "ou", duration: 5, mime_type: "audio/ogg" } }))).toMatchObject({ type: "media", mime: "audio/ogg" });
});

test("a video sent as a file counts; a photo does not", () => {
  expect(toInbound(msg({ document: { file_id: "d", file_unique_id: "du", mime_type: "video/quicktime", file_name: "take.mov" } }))).toMatchObject({ type: "media", fileName: "take.mov" });
  expect(toInbound(msg({ photo: [{ file_id: "p", file_unique_id: "pu", width: 1, height: 1 }] }))).toEqual({ type: "unsupported", messageId: 10 });
});

test("commands drop the bot mention; replies keep the replied-to id", () => {
  const reply = msg({ message_id: 5 });
  expect(toInbound(msg({ text: "/rush@DivineUnionBot 42", reply_to_message: reply as never }))).toEqual({
    type: "command", messageId: 10, name: "rush", args: "42", replyTo: 5,
  });
  expect(toInbound(msg({ text: "the aura tax bit" }))).toEqual({ type: "text", messageId: 10, text: "the aura tax bit", replyTo: null });
});

const PARTNER = 555;

/** A bot wired to the ear, and every event the ear hands on. */
function ear() {
  const bot = new Bot("123:test", { botInfo: { id: 1, is_bot: true, first_name: "DU", username: "DivineUnionBot", can_join_groups: false, can_read_all_group_messages: false, supports_inline_queries: false, can_connect_to_business: false, has_main_web_app: false } as never });
  bot.api.config.use(async () => ({ ok: true, result: true }) as never);
  const seen: Inbound[] = [];
  registerTelegramEar(bot, { ownerChatId: OWNER, senderIds: [PARTNER] }, async (i) => void seen.push(i));
  return { bot, seen };
}

let nextUpdate = 1;
function message(chat: { id: number; type: "private" | "group" }, from: { first_name: string; username?: string }): Update {
  return {
    update_id: nextUpdate++,
    message: { ...base, chat: { ...chat, first_name: from.first_name }, from: { id: chat.id, is_bot: false, ...from }, text: "hello" },
  } as unknown as Update;
}

test("Rye's chat comes through untouched", async () => {
  const { bot, seen } = ear();
  await bot.handleUpdate(message({ id: OWNER, type: "private" }, { first_name: "Rye" }));
  expect(seen).toEqual([{ type: "text", messageId: 10, text: "hello", replyTo: null }]);
});

test("a listed sender's messages come through tagged with who sent them", async () => {
  const { bot, seen } = ear();
  await bot.handleUpdate(message({ id: PARTNER, type: "private" }, { first_name: "Jess" }));
  expect(seen).toEqual([{ type: "text", messageId: 10, text: "hello", replyTo: null, from: { chatId: PARTNER, name: "Jess" } }]);
});

test("anyone else in a private chat is reported by name and ID, and nothing they sent is read", async () => {
  const { bot, seen } = ear();
  await bot.handleUpdate(message({ id: 999, type: "private" }, { first_name: "Sam", username: "sam" }));
  expect(seen).toEqual([{ type: "stranger", chatId: 999, name: "Sam", username: "sam" }]);
});

test("groups never reach a handler", async () => {
  const { bot, seen } = ear();
  await bot.handleUpdate(message({ id: -100, type: "group" }, { first_name: "Sam" }));
  expect(seen).toEqual([]);
});
```


**Step 2: Run them and watch them fail**

Run: `pnpm test tests/unit/telegram-ear.test.ts tests/acceptance/11-partner.test.ts`

Expected: `tests/unit/telegram-ear.test.ts (7 tests | 3 failed)`: the old ear takes a bare chat id, not `{ ownerChatId, senderIds }`, so nothing reaches the handler (`expected [] to deeply equal [ { type: 'text', ... } ]`), and `tests/acceptance/11-partner.test.ts (7 tests | 7 failed)`, starting with `expected [] to deeply equal [ { chatId: 555, ... } ]` (no receipt) and `expected [ [ 'media', 'tighter' ] ] to deeply equal [ [ 'media', null ], [ 'idea', null ] ]` (the partner's text became a note on Rye's video).

**Step 3: Write the implementation**

Apply this diff to `app/build.ts`:

```diff
@@ -40,6 +40,7 @@ export function buildApp(deps: Deps): App {
     claimed: { uploads: new Set(), clips: new Set() },
     shuttingDown: false,
     alerter: new Alerter(deps.messenger),
+    strangers: { day: "", told: new Set(), capped: false },
   };
   let loops: Promise<void>[] = [];
   return {
```

Apply this diff to `app/context.ts`:

```diff
@@ -29,4 +29,6 @@ export type Ctx = {
   /** Set on SIGTERM: stop claiming work, and release instead of failing. */
   shuttingDown: boolean;
   alerter: Alerter;
+  /** Strangers Rye has been told about today (UTC), so each is named once and the notes stop at a cap. */
+  strangers: { day: string; told: Set<number>; capped: boolean };
 };
```

Replace `app/inbound.ts` with:

```ts
import { eq } from "drizzle-orm";
import { uploads } from "../shared/db/schema.ts";
import { clipCode } from "../shared/ids.ts";
import { clipsOf, findClipByRedoPrompt, findUploadByAck, latestMediaSince, type UploadRow } from "../shared/repo.ts";
import { transitionUpload } from "../shared/status.ts";
import { ingest, ingestIdea, type NewUpload } from "../stations/01-capture/ingest.ts";
import { captureHint, sizeRefusal, type Inbound, type MessageInbound, type Sender } from "../stations/01-capture/telegram.ts";
import { onButton, setRedoNote } from "../stations/05-review/review.ts";
import { runCommand } from "./commands.ts";
import type { Ctx } from "./context.ts";

const NOTE_WINDOW_MS = 60 * 60_000;

async function attachNote(ctx: Ctx, up: UploadRow, text: string): Promise<void> {
  const { db, messenger } = ctx.deps;
  await db
    .update(uploads)
    .set({ note: up.note ? `${up.note}\n${text}` : text })
    .where(eq(uploads.sourceId, up.sourceId));
  if (up.status !== "briefed") {
    await messenger.send(`Added that note to #${up.seq}.`);
    return;
  }
  const unreviewed = (await clipsOf(db, up.sourceId)).every((c) => c.state === "drafted");
  if (unreviewed) {
    await transitionUpload(db, up.sourceId, "transcribed");
    await messenger.send(`Added that note to #${up.seq}. Re-running the story brain with it.`);
  } else {
    await messenger.send(`Saved the note on #${up.seq}, but its cards are already out. Use Redo on a card to apply it.`);
  }
}

async function onText(ctx: Ctx, i: Extract<Inbound, { type: "text" }>): Promise<void> {
  const { db, messenger } = ctx.deps;
  if (i.replyTo !== null) {
    const redo = await findClipByRedoPrompt(db, i.replyTo);
    if (redo) {
      const upload = (await db.select().from(uploads).where(eq(uploads.sourceId, redo.sourceId)))[0];
      const code = upload ? clipCode(upload.seq, redo.n) : redo.clipId;
      const ok = await setRedoNote(db, redo.clipId, i.text);
      await messenger.send(ok ? `Redoing ${code}.` : `${code} is no longer waiting for a redo note.`);
      return;
    }
    const acked = await findUploadByAck(db, i.replyTo);
    if (acked) return attachNote(ctx, acked, i.text);
  }
  const recent = await latestMediaSince(db, new Date(Date.now() - NOTE_WINDOW_MS));
  if (recent) return attachNote(ctx, recent, i.text);
  await ingestIdea(ctx.deps, i.messageId, i.text);
}

function extensionFor(mime: string): string {
  const sub = mime.split("/")[1] ?? "bin";
  return sub === "quicktime" ? "mov" : sub === "mpeg" ? "mp3" : sub.replace(/[^a-z0-9]/g, "") || "bin";
}

type Media = Extract<MessageInbound, { type: "media" }>;

function mediaUpload(i: Media, note: string | null, from?: string): NewUpload {
  return {
    origin: "telegram",
    originRef: i.fileId,
    contentHash: `tg:${i.fileUniqueId}`,
    kind: "media",
    filename: i.fileName ?? `telegram-${i.messageId}.${extensionFor(i.mime)}`,
    mime: i.mime,
    bytes: i.fileSize ?? 0,
    note,
    from,
  };
}

/** Rye's partner: material goes in, they get a one-line receipt, and Rye keeps the controls. */
async function fromPartner(ctx: Ctx, i: MessageInbound, from: Sender): Promise<void> {
  const reply = (text: string) => ctx.deps.messenger.sendTo(from.chatId, text);
  switch (i.type) {
    case "media": {
      const refusal = sizeRefusal(ctx.deps.config, i.fileSize);
      if (refusal) return reply(refusal);
      const note = i.caption ? `From ${from.name}: ${i.caption}` : `From ${from.name}.`;
      const res = await ingest(ctx.deps, mediaUpload(i, note, from.name));
      return reply(res.created ? `Got it. #${res.seq}. Rye gets the cards.` : `Already have that one: #${res.seq}.`);
    }
    case "text": {
      // Never a note on the latest upload, which may be Rye's.
      const res = await ingestIdea(ctx.deps, i.messageId, i.text, from);
      return reply(res.created ? `Saved as idea #${res.seq}.` : `Already have that one: #${res.seq}.`);
    }
    case "command":
      return reply("Commands are Rye's. Send video, voice notes, audio, or text.");
    case "unsupported":
      return reply(`I take video, voice notes, audio, and text. ${captureHint(ctx.deps.config)}`);
  }
}

/** A bot's username can be found, so a burst of strangers must not flood Rye's chat. */
export const STRANGER_NOTES_PER_DAY = 5;

/**
 * Tells Rye who it was, once a day per person, so they can be added to
 * DU_TELEGRAM_SENDER_IDS. After five people in a day, one line says more came.
 */
function stranger(ctx: Ctx, s: Extract<Inbound, { type: "stranger" }>): void {
  const today = new Date().toISOString().slice(0, 10);
  if (ctx.strangers.day !== today) ctx.strangers = { day: today, told: new Set(), capped: false };
  const seen = ctx.strangers;
  if (seen.told.has(s.chatId)) return;
  let text: string;
  if (seen.told.size < STRANGER_NOTES_PER_DAY) {
    seen.told.add(s.chatId);
    const who = s.username ? `${s.name} (@${s.username})` : s.name;
    text = `${who} messaged the bot. Their Telegram ID is ${s.chatId}. To let them send material, add it to DU_TELEGRAM_SENDER_IDS in Railway.`;
  } else if (!seen.capped) {
    seen.capped = true;
    text = "More people are messaging the bot. No more notes about them today.";
  } else {
    return;
  }
  // Not awaited: the bot handles one update at a time, and a slow send would hold up real acks.
  ctx.deps.messenger.send(text).catch((err) => console.error("Couldn't tell Rye about a stranger:", err));
}

export async function handleInbound(ctx: Ctx, i: Inbound): Promise<void> {
  const { messenger } = ctx.deps;
  if (i.type === "stranger") return stranger(ctx, i);
  if (i.type !== "button" && i.from) return fromPartner(ctx, i, i.from);
  switch (i.type) {
    case "media": {
      const refusal = sizeRefusal(ctx.deps.config, i.fileSize);
      if (refusal) return void (await messenger.send(refusal));
      await ingest(ctx.deps, mediaUpload(i, i.caption));
      return;
    }
    case "text":
      return onText(ctx, i);
    case "command":
      return runCommand(ctx, i);
    case "button":
      return onButton(ctx.deps, i.callbackId, i.data);
    case "unsupported":
      await messenger.send(`I take video, voice notes, audio, and text. ${captureHint(ctx.deps.config)}`);
  }
}
```

Apply this diff to `app/main.ts`:

```diff
@@ -48,7 +48,7 @@ process.on("unhandledRejection", (reason) => {
   app.ctx.alerter.alert("unhandled", `Unexpected error: ${errorText(reason)}`).catch(logAlertFailure);
 });
 
-registerTelegramEar(bot, config.telegram.ownerChatId, app.handle);
+registerTelegramEar(bot, { ownerChatId: config.telegram.ownerChatId, senderIds: config.telegram.senderIds }, app.handle);
 bot.catch((err) =>
   app.ctx.alerter.alert("telegram", `Telegram handler error: ${errorText(err.error)}`).catch(logAlertFailure),
 );
```

Apply this diff to `shared/messenger.ts`:

```diff
@@ -9,10 +9,12 @@ export type SendOptions = {
   forceReply?: boolean;
 };
 
-/** Everything the system says to Rye. There is only one chat: the owner's. */
+/** Everything the system says. Acks, cards, and alerts all go to Rye's chat. */
 export interface Messenger {
-  /** Returns the Telegram message id. */
+  /** To Rye. Returns the Telegram message id. */
   send(text: string, opts?: SendOptions): Promise<number>;
+  /** A one-line receipt in someone else's chat, such as Rye's partner's. */
+  sendTo(chatId: number, text: string): Promise<void>;
   answerButton(callbackId: string, text?: string): Promise<void>;
 }
```

Apply this diff to `shared/telegram.ts`:

```diff
@@ -39,6 +39,10 @@ export class GrammyMessenger implements Messenger {
     return msg.message_id;
   }
 
+  async sendTo(chatId: number, text: string): Promise<void> {
+    await this.api.sendMessage(chatId, text, { link_preview_options: { is_disabled: true } });
+  }
+
   async answerButton(callbackId: string, text?: string): Promise<void> {
     await this.api.answerCallbackQuery(callbackId, text ? { text } : undefined);
   }
```

Apply this diff to `stations/01-capture/ingest.ts`:

```diff
@@ -7,6 +7,7 @@ import { newSourceId } from "../../shared/ids.ts";
 import type { Messenger } from "../../shared/messenger.ts";
 import { findDuplicate, getUpload } from "../../shared/repo.ts";
 import { initialUploadStatus } from "../../shared/status.ts";
+import type { Sender } from "./telegram.ts";
 
 export type NewUpload = {
   origin: "telegram" | "drive";
@@ -21,6 +22,8 @@ export type NewUpload = {
   note: string | null;
   /** Idea text. Ideas are stored at once; there is nothing to download. */
   text?: string;
+  /** The sender's name when it wasn't Rye. Named in Rye's ack; the sender hears about duplicates, not Rye. */
+  from?: string;
 };
 
 export type IngestResult = { created: boolean; sourceId: string; seq: number };
@@ -32,10 +35,11 @@ export function safeFilename(name: string): string {
   return cleaned.slice(-120) || "upload";
 }
 
-export function ackText(seq: number, sourceId: string, input: Pick<NewUpload, "origin" | "kind">): string {
-  if (input.kind === "idea") return `Got it. #${seq} (${sourceId}). Saved as an idea.`;
+export function ackText(seq: number, sourceId: string, input: Pick<NewUpload, "origin" | "kind" | "from">): string {
+  const by = input.from ? ` from ${input.from}` : "";
+  if (input.kind === "idea") return `Got it. #${seq} (${sourceId})${by}. Saved as an idea.`;
   if (input.origin === "drive") return `Got it. #${seq} (${sourceId}), origin: drive. Transcribing.`;
-  return `Got it. #${seq} (${sourceId}). Transcribing.`;
+  return `Got it. #${seq} (${sourceId})${by}. Transcribing.`;
 }
 
 function isDuplicateKey(err: unknown): boolean {
@@ -46,7 +50,8 @@ function isDuplicateKey(err: unknown): boolean {
 async function alreadyHave(deps: IngestDeps, input: NewUpload): Promise<IngestResult | null> {
   const existing = await findDuplicate(deps.db, input.origin, input.originRef, input.contentHash);
   if (!existing) return null;
-  await deps.messenger.send(`Already have that: #${existing.seq}.`);
+  // Someone else's duplicate is theirs to hear about; the caller replies to them.
+  if (!input.from) await deps.messenger.send(`Already have that: #${existing.seq}.`);
   return { created: false, sourceId: existing.sourceId, seq: existing.seq };
 }
 
@@ -88,10 +93,11 @@ export async function ingest(deps: IngestDeps, input: NewUpload): Promise<Ingest
 }
 
 /** A text message that is not a note on a recent upload. */
-export async function ingestIdea(deps: IngestDeps, messageId: number, text: string): Promise<IngestResult> {
+export async function ingestIdea(deps: IngestDeps, messageId: number, text: string, from?: Sender): Promise<IngestResult> {
   return ingest(deps, {
     origin: "telegram",
-    originRef: `msg:${messageId}`,
+    // Message ids count up separately in each chat, so someone else's carry their chat id.
+    originRef: from ? `msg:${from.chatId}:${messageId}` : `msg:${messageId}`,
     contentHash: null,
     kind: "idea",
     filename: null,
@@ -99,5 +105,6 @@ export async function ingestIdea(deps: IngestDeps, messageId: number, text: stri
     bytes: Buffer.byteLength(text),
     note: null,
     text,
+    from: from?.name,
   });
 }
```

Apply this diff to `stations/01-capture/telegram.ts`:

```diff
@@ -22,7 +22,11 @@ export function captureHint(config: Config): string {
   return "Files over 20 MB need big-file mode.";
 }
 
-export type Inbound =
+/** Who sent a message, when it wasn't Rye. A private chat's id is the sender's user ID. */
+export type Sender = { chatId: number; name: string };
+
+/** A message's contents. `from` is set only when someone other than Rye sent it. */
+export type MessageInbound =
   | {
       type: "media";
       messageId: number;
@@ -32,11 +36,17 @@ export type Inbound =
       mime: string;
       fileName: string | null;
       caption: string | null;
+      from?: Sender;
     }
-  | { type: "text"; messageId: number; text: string; replyTo: number | null }
-  | { type: "command"; messageId: number; name: string; args: string; replyTo: number | null }
+  | { type: "text"; messageId: number; text: string; replyTo: number | null; from?: Sender }
+  | { type: "command"; messageId: number; name: string; args: string; replyTo: number | null; from?: Sender }
+  | { type: "unsupported"; messageId: number; from?: Sender };
+
+export type Inbound =
+  | MessageInbound
   | { type: "button"; callbackId: string; data: string }
-  | { type: "unsupported"; messageId: number };
+  /** A private message from someone not on the list. Only who they are is kept. */
+  | { type: "stranger"; chatId: number; name: string; username: string | null };
 
 type FileLike = { file_id: string; file_unique_id: string; file_size?: number; mime_type?: string; file_name?: string };
 
@@ -50,7 +60,7 @@ function mediaOf(msg: Message): { file: FileLike; defaultMime: string } | null {
   return null;
 }
 
-export function toInbound(msg: Message): Inbound {
+export function toInbound(msg: Message): MessageInbound {
   const replyTo = msg.reply_to_message?.message_id ?? null;
   const media = mediaOf(msg);
   if (media) {
@@ -74,10 +84,23 @@ export function toInbound(msg: Message): Inbound {
   return { type: "unsupported", messageId: msg.message_id };
 }
 
-/** Owner only: every update from any other chat is dropped before it is read. */
-export function registerTelegramEar(bot: Bot, ownerChatId: number, handle: (i: Inbound) => Promise<void>): void {
+/** Rye's chat, plus the people Rye has let send material (DU_TELEGRAM_SENDER_IDS). */
+export type Access = { ownerChatId: number; senderIds: readonly number[] };
+
+/**
+ * Rye's chat gets everything. A listed sender's private messages come through
+ * tagged with who sent them. Any other private message becomes a "stranger"
+ * event carrying only the sender's name and ID, so Rye can add them.
+ * Groups, channels, and everything else are dropped unread.
+ */
+export function registerTelegramEar(bot: Bot, access: Access, handle: (i: Inbound) => Promise<void>): void {
   bot.use(async (ctx, next) => {
-    if (ctx.chat?.id === ownerChatId) await next();
+    const chat = ctx.chat;
+    if (chat?.id === access.ownerChatId) return next();
+    if (chat?.type !== "private" || !ctx.message) return;
+    const name = ctx.from?.first_name ?? "Someone";
+    if (access.senderIds.includes(chat.id)) return handle({ ...toInbound(ctx.message), from: { chatId: chat.id, name } });
+    return handle({ type: "stranger", chatId: chat.id, name, username: ctx.from?.username ?? null });
   });
   bot.on("message", (ctx) => handle(toInbound(ctx.message)));
   bot.on("callback_query:data", (ctx) =>
```


**Step 4: Run the tests and the typecheck**

Run: `pnpm test tests/unit/telegram-ear.test.ts tests/acceptance/11-partner.test.ts && pnpm typecheck`

Expected: `Test Files  2 passed (2)` and `Tests  14 passed (14)`, then no typecheck output.

**Step 5: Run the full suite**

Run: `pnpm test`

Expected: `Test Files  40 passed (40)` and `Tests  184 passed (184)`.

**Step 6: Commit**

```bash
git add app/build.ts app/context.ts app/inbound.ts app/main.ts shared/messenger.ts shared/telegram.ts stations/01-capture/ingest.ts stations/01-capture/telegram.ts tests/acceptance/11-partner.test.ts tests/helpers/events.ts tests/helpers/fake-telegram.ts tests/unit/telegram-ear.test.ts
git commit -m "feat(capture): Rye's partner can send material; strangers are reported with their ID"
```

### Task 4: Leave Telegram's cloud server once, safely

**Goal:** A small `app_state` key-value table, and `moveToLocalServer`: it proves the local server accepts the bot (`getMe`), then logs the bot out of Telegram's cloud server once per bot and remembers it. `forgetCloudLogout` drops the record when the app starts in cloud mode.

**Notes:**

- Why `getMe` first, and why only once: see D7. An answer from Telegram to the logout (even an error such as "already logged out") settles it; a network error leaves it for the next start.
- A failed `getMe` throws an error that names the three variables to check. Task 7 prints it and exits before anything leaves the cloud.
- The record's key is `telegram_cloud_logout:<bot id>`, the bot id being the token's part before the colon, so a new bot token logs out of the cloud again.
- The migration is generated, not written by hand. Step 3 shows the command and the SQL it must produce.
- `tests/unit/db.test.ts` lists every table, so it gains `app_state`.

**Files:**

- Create: `drizzle/0001_app_state.sql` (generated in Step 3)
- Create: `drizzle/meta/0001_snapshot.json` (generated in Step 3)
- Modify: `drizzle/meta/_journal.json` (generated in Step 3)
- Create: `shared/app-state.ts`
- Create: `shared/bot-api-server.ts`
- Modify: `shared/db/schema.ts`
- Test: `tests/unit/bot-api-server.test.ts`
- Test (modify): `tests/unit/db.test.ts`

**Step 1: Write the failing tests**

Create `tests/unit/bot-api-server.test.ts`:

```ts
import { GrammyError, HttpError } from "grammy";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { deleteState, getState, setState } from "../../shared/app-state.ts";
import { botIdOf, forgetCloudLogout, moveToLocalServer } from "../../shared/bot-api-server.ts";
import type { Db } from "../../shared/db/client.ts";
import { appState } from "../../shared/db/schema.ts";
import { createTestDb } from "../helpers/db.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());
beforeEach(async () => {
  await db.delete(appState);
});

const ok = async () => true as const;
const refused = (description: string) => async (): Promise<true> => {
  throw new GrammyError(`Call failed!`, { ok: false, error_code: 401, description }, "getMe", {});
};

/** Counts calls to a cloud logout that succeeds. */
function cloudLogout() {
  const calls = { count: 0 };
  return {
    calls,
    logOut: async () => {
      calls.count++;
      return true as const;
    },
  };
}

test("app state keeps one value per key, and forgets it on request", async () => {
  expect(await getState(db, "k")).toBeNull();
  await setState(db, "k", "one");
  await setState(db, "k", "two");
  expect(await getState(db, "k")).toBe("two");
  await deleteState(db, "k");
  expect(await getState(db, "k")).toBeNull();
});

test("the bot id is the token's number", () => {
  expect(botIdOf("123456:ABC-def")).toBe("123456");
});

test("the bot leaves Telegram's cloud server once, and only after the local server accepts it", async () => {
  const cloud = cloudLogout();
  await moveToLocalServer(db, "123", ok, cloud.logOut);
  await moveToLocalServer(db, "123", ok, cloud.logOut);
  expect(cloud.calls.count).toBe(1);
  expect(await getState(db, "telegram_cloud_logout:123")).not.toBeNull();
});

test("a local server that refuses the keys stops the start before the cloud logout", async () => {
  const cloud = cloudLogout();
  await expect(moveToLocalServer(db, "123", refused("Unauthorized: invalid api-id/api-hash"), cloud.logOut)).rejects.toThrow(
    "Telegram's Bot API server won't run the bot: Unauthorized: invalid api-id/api-hash. Check DU_TELEGRAM_API_ID and DU_TELEGRAM_API_HASH against my.telegram.org, and DU_TELEGRAM_BOT_TOKEN.",
  );
  expect(cloud.calls.count).toBe(0);
  expect(await getState(db, "telegram_cloud_logout:123")).toBeNull();
});

test("Telegram answering the logout with an error settles it too", async () => {
  await moveToLocalServer(db, "123", ok, refused("Bad Request: logged out"));
  expect(await getState(db, "telegram_cloud_logout:123")).not.toBeNull();
});

test("a network error leaves the logout for the next start", async () => {
  const offline = async (): Promise<true> => {
    throw new HttpError("Network request for 'logOut' failed!", new Error("ECONNRESET"));
  };
  await moveToLocalServer(db, "123", ok, offline);
  expect(await getState(db, "telegram_cloud_logout:123")).toBeNull();
});

test("a start in cloud mode forgets the logout, so the next big-file start logs out again; each bot has its own", async () => {
  const cloud = cloudLogout();
  await moveToLocalServer(db, "123", ok, cloud.logOut);
  await moveToLocalServer(db, "456", ok, cloud.logOut);
  await forgetCloudLogout(db, "123");
  await moveToLocalServer(db, "123", ok, cloud.logOut);
  await moveToLocalServer(db, "456", ok, cloud.logOut);
  expect(cloud.calls.count).toBe(3);
});
```

Apply this diff to `tests/unit/db.test.ts`:

```diff
@@ -22,7 +22,7 @@ const upload = (sourceId: string, originRef: string) => ({
 test("the migration creates every table", async () => {
   const [rows] = await db.execute(sql`SHOW TABLES`);
   const names = (rows as unknown as Record<string, string>[]).map((r) => Object.values(r)[0]).sort();
-  expect(names).toEqual(["__drizzle_migrations", "agent_runs", "briefs", "canon_inbox", "clips", "drive_seen", "transcripts", "uploads"]);
+  expect(names).toEqual(["__drizzle_migrations", "agent_runs", "app_state", "briefs", "canon_inbox", "clips", "drive_seen", "transcripts", "uploads"]);
 });
 
 test("uploads get sequential numbers, and a repeated origin_ref is refused", async () => {
```


**Step 2: Run them and watch them fail**

Run: `pnpm test tests/unit/bot-api-server.test.ts tests/unit/db.test.ts`

Expected: `tests/unit/bot-api-server.test.ts` fails to load: `Cannot find module '../../shared/app-state.ts'`, and `tests/unit/db.test.ts (3 tests | 1 failed)`: the table list has no `app_state` (`expected [ '__drizzle_migrations', ...(7) ] to deeply equal [ '__drizzle_migrations', ...(8) ]`).

**Step 3: Write the implementation**

Create `shared/app-state.ts`:

```ts
// A tiny key-value table for facts the app keeps between runs.
import { eq } from "drizzle-orm";
import type { Db } from "./db/client.ts";
import { appState } from "./db/schema.ts";

export async function getState(db: Db, key: string): Promise<string | null> {
  const [row] = await db.select().from(appState).where(eq(appState.key, key));
  return row?.value ?? null;
}

export async function setState(db: Db, key: string, value: string): Promise<void> {
  await db.insert(appState).values({ key, value }).onDuplicateKeyUpdate({ set: { value } });
}

export async function deleteState(db: Db, key: string): Promise<void> {
  await db.delete(appState).where(eq(appState.key, key));
}
```

Create `shared/bot-api-server.ts`:

```ts
// Big-file mode: Telegram's own Bot API server, run next to the app in
// --local mode, lets the bot fetch files up to 2 GB instead of 20 MB.
import { GrammyError } from "grammy";
import { deleteState, getState, setState } from "./app-state.ts";
import type { Db } from "./db/client.ts";
import { errorText } from "./notify.ts";

/** The bot's numeric id: the part of its token before the colon. */
export function botIdOf(token: string): string {
  return token.split(":")[0] ?? "";
}

const cloudLogoutKey = (botId: string) => `telegram_cloud_logout:${botId}`;

/**
 * Big-file mode starts here. It first proves the local server accepts these
 * keys (getMe), and only then logs the bot out of api.telegram.org, because
 * Telegram only promises every update to one server at a time. The logout
 * happens once per bot and is recorded: any later call to the cloud server
 * would log the bot back in there and could swallow messages.
 */
export async function moveToLocalServer(
  db: Db,
  botId: string,
  getMe: () => Promise<unknown>,
  logOutOfCloud: () => Promise<true>,
): Promise<void> {
  try {
    await getMe();
  } catch (err) {
    const why = err instanceof GrammyError ? err.description : errorText(err);
    throw new Error(
      `Telegram's Bot API server won't run the bot: ${why}. Check DU_TELEGRAM_API_ID and DU_TELEGRAM_API_HASH against my.telegram.org, and DU_TELEGRAM_BOT_TOKEN.`,
    );
  }
  const key = cloudLogoutKey(botId);
  if (await getState(db, key)) return;
  try {
    await logOutOfCloud();
  } catch (err) {
    // An answer from Telegram (say, "already logged out") settles it. A network error doesn't.
    if (!(err instanceof GrammyError)) {
      console.warn(`Couldn't reach Telegram's cloud server to log the bot out; trying again next start. ${errorText(err)}`);
      return;
    }
    console.warn(`Telegram's cloud server answered the logout with: ${err.description}`);
  }
  await setState(db, key, new Date().toISOString());
}

/** Back on the cloud server: if big-file mode returns later, it must log out of the cloud again. */
export async function forgetCloudLogout(db: Db, botId: string): Promise<void> {
  await deleteState(db, cloudLogoutKey(botId));
}
```

Apply this diff to `shared/db/schema.ts`:

```diff
@@ -126,3 +126,11 @@ export const driveSeen = mysqlTable("drive_seen", {
   fileId: varchar("file_id", { length: 128 }).primaryKey(),
   createdAt: createdAt(),
 });
+
+// Small facts the app keeps between runs, such as having moved the bot off
+// Telegram's cloud server.
+export const appState = mysqlTable("app_state", {
+  key: varchar("key", { length: 64 }).primaryKey(),
+  value: text("value").notNull(),
+  updatedAt: updatedAt(),
+});
```


Then generate the migration:

Run: `pnpm db:generate --name app_state`

Expected: `Your SQL migration file ➜ drizzle/0001_app_state.sql`, a new `drizzle/meta/0001_snapshot.json`, and a new entry in `drizzle/meta/_journal.json`. The SQL file must read:

```sql
CREATE TABLE `app_state` (
	`key` varchar(64) NOT NULL,
	`value` text NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `app_state_key` PRIMARY KEY(`key`)
);
```

**Step 4: Run the tests and the typecheck**

Run: `pnpm test tests/unit/bot-api-server.test.ts tests/unit/db.test.ts && pnpm typecheck`

Expected: `Test Files  2 passed (2)` and `Tests  10 passed (10)`, then no typecheck output.

**Step 5: Run the full suite**

Run: `pnpm test`

Expected: `Test Files  41 passed (41)` and `Tests  191 passed (191)`.

**Step 6: Commit**

```bash
git add drizzle/0001_app_state.sql drizzle/meta/0001_snapshot.json drizzle/meta/_journal.json shared/app-state.ts shared/bot-api-server.ts shared/db/schema.ts tests/unit/bot-api-server.test.ts tests/unit/db.test.ts
git commit -m "feat(telegram): app_state table; log the bot out of Telegram's cloud server once"
```

### Task 5: Run Telegram's Bot API server

**Goal:** `BotApiServer` starts `telegram-bot-api` in `--local` mode on 127.0.0.1 with the keys in its environment only, waits until it answers, restarts it after a crash, calls `onGiveUp` after five crashes in ten minutes (by default it exits, so Railway restarts the service), and stops it with SIGTERM, then SIGKILL.

**Notes:**

- The flags (`--local`, `--dir`, `--files-dir`, `--temp-dir`, `--http-ip-address`, `--http-port`) and the `TELEGRAM_API_ID` / `TELEGRAM_API_HASH` variables come from the real binary's `--help`. The server answers `404` at `/` as soon as it listens, which is what the readiness probe waits for.
- `dir` (`--dir`) holds the server's login and message queue: the volume when Task 7 passes one, else `/tmp/telegram-bot-api`. `filesDir` (`--files-dir`, with `--temp-dir` under it) holds downloads and always stays on the container's own disk, `/tmp/telegram-bot-api-files`.
- The child gets `PATH` and the two keys, nothing else from the app's environment, and the keys never appear in its arguments.
- Tests use a fake child process; the real binary was checked separately (see "What was verified").

**Files:**

- Modify: `shared/bot-api-server.ts`
- Test: `tests/unit/bot-api-supervisor.test.ts`

**Step 1: Write the failing tests**

Create `tests/unit/bot-api-supervisor.test.ts`:

```ts
import type { ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { expect, test } from "vitest";
import { BotApiServer, type BotApiServerOptions } from "../../shared/bot-api-server.ts";

/** Stands in for the telegram-bot-api process. */
class FakeChild extends EventEmitter {
  readonly signals: string[] = [];
  exitOnTerm = true;
  kill(signal: string): boolean {
    this.signals.push(signal);
    if (signal === "SIGKILL" || this.exitOnTerm) queueMicrotask(() => this.emit("exit", null, signal));
    return true;
  }
}

function fakeServer(over: Partial<BotApiServerOptions> = {}) {
  const spawned: { bin: string; args: string[]; env: NodeJS.ProcessEnv; child: FakeChild }[] = [];
  const answers: boolean[] = [];
  const root = mkdtempSync(join(tmpdir(), "botapi-"));
  const server = new BotApiServer({
    apiId: 123456,
    apiHash: "0123abcd",
    dir: join(root, "state"),
    filesDir: join(root, "files"),
    restartDelayMs: 1,
    spawn: (bin, args, env) => {
      const child = new FakeChild();
      spawned.push({ bin, args, env, child });
      return child as unknown as ChildProcess;
    },
    probe: async () => answers.shift() ?? true,
    ...over,
  });
  return { server, spawned, answers };
}

test("start runs the server in local mode on localhost, keys in its environment only, and waits for it", async () => {
  const { server, spawned, answers } = fakeServer({ port: 18081 });
  answers.push(false, false);
  await server.start();
  expect(server.apiRoot).toBe("http://127.0.0.1:18081");
  const [run] = spawned;
  expect(run?.bin).toBe("telegram-bot-api");
  expect(run?.args.filter((a) => !/^--(dir|files-dir|temp-dir)=/.test(a))).toEqual([
    "--local",
    "--http-ip-address=127.0.0.1",
    "--http-port=18081",
  ]);
  expect(run?.args.join(" ")).not.toContain("0123abcd");
  expect(Object.keys(run?.env ?? {}).sort()).toEqual(["PATH", "TELEGRAM_API_HASH", "TELEGRAM_API_ID"]);
  expect([run?.env.TELEGRAM_API_ID, run?.env.TELEGRAM_API_HASH]).toEqual(["123456", "0123abcd"]);
});

test("the login and queue live in dir; downloads live in filesDir, off any volume", async () => {
  const { server, spawned } = fakeServer({ dir: "/tmp/du-test/state", filesDir: "/tmp/du-test/files" });
  await server.start();
  expect(spawned[0]?.args.filter((a) => /^--(dir|files-dir|temp-dir)=/.test(a))).toEqual([
    "--dir=/tmp/du-test/state",
    "--files-dir=/tmp/du-test/files",
    "--temp-dir=/tmp/du-test/files/http-tmp",
  ]);
});

test("a server that never answers fails the start", async () => {
  const { server } = fakeServer({ probe: async () => false });
  await expect(server.start(300)).rejects.toThrow("Telegram's Bot API server didn't answer within 0.3 s");
});

test("a binary that can't run fails the start at once", async () => {
  const { server } = fakeServer({
    spawn: () => {
      const child = new FakeChild();
      queueMicrotask(() => child.emit("error", new Error("spawn telegram-bot-api ENOENT")));
      return child as unknown as ChildProcess;
    },
    probe: async () => false,
  });
  await expect(server.start(5000)).rejects.toThrow("Couldn't run telegram-bot-api: spawn telegram-bot-api ENOENT");
});

test("a crash restarts it, and a stop ends it for good", async () => {
  const { server, spawned } = fakeServer();
  await server.start();
  spawned[0]?.child.emit("exit", 1, null);
  await sleep(20);
  expect(spawned).toHaveLength(2);
  await server.stop();
  expect(spawned[1]?.child.signals).toEqual(["SIGTERM"]);
  await sleep(20);
  expect(spawned).toHaveLength(2);
});

test("five crashes within ten minutes give up instead of looping", async () => {
  let gaveUp = false;
  const { server, spawned } = fakeServer({ onGiveUp: () => void (gaveUp = true) });
  await server.start();
  for (let i = 0; i < 5; i++) {
    spawned[i]?.child.emit("exit", 1, null);
    await sleep(10);
  }
  expect(gaveUp).toBe(true);
  expect(spawned).toHaveLength(5);
});

test("a server that ignores SIGTERM is killed", async () => {
  const { server, spawned } = fakeServer();
  await server.start();
  const child = spawned[0]?.child;
  if (child) child.exitOnTerm = false;
  await server.stop(20);
  expect(child?.signals).toEqual(["SIGTERM", "SIGKILL"]);
});
```


**Step 2: Run them and watch them fail**

Run: `pnpm test tests/unit/bot-api-supervisor.test.ts`

Expected: `tests/unit/bot-api-supervisor.test.ts (7 tests | 7 failed)`: `BotApiServer is not a constructor`.

**Step 3: Write the implementation**

Replace `shared/bot-api-server.ts` with:

```ts
// Big-file mode: Telegram's own Bot API server, run next to the app in
// --local mode, lets the bot fetch files up to 2 GB instead of 20 MB.
import { spawn as spawnProcess, type ChildProcess } from "node:child_process";
import { mkdirSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { GrammyError } from "grammy";
import { deleteState, getState, setState } from "./app-state.ts";
import type { Db } from "./db/client.ts";
import { errorText } from "./notify.ts";

export type BotApiServerOptions = {
  apiId: number;
  apiHash: string;
  port?: number;
  /**
   * The server's working directory: its login and message queue. On a Railway
   * volume they survive deploys and restarts.
   */
  dir?: string;
  /** Where downloaded files land until they are in R2. Kept off the volume. */
  filesDir?: string;
  bin?: string;
  spawn?: (bin: string, args: string[], env: NodeJS.ProcessEnv) => ChildProcess;
  /** True once the server answers HTTP at all (it answers 404 at /). */
  probe?: (url: string) => Promise<boolean>;
  restartDelayMs?: number;
  /** When it keeps crashing. The default exits, so Railway restarts the whole service. */
  onGiveUp?: () => void;
};

const CRASH_WINDOW_MS = 10 * 60_000;
const MAX_CRASHES = 5;

async function answersHttp(url: string): Promise<boolean> {
  try {
    await fetch(url, { signal: AbortSignal.timeout(1000) });
    return true;
  } catch {
    return false;
  }
}

/** Runs telegram-bot-api as a child process, restarts it if it crashes, and stops it on shutdown. */
export class BotApiServer {
  readonly apiRoot: string;
  private readonly bin: string;
  private readonly dir: string;
  private readonly filesDir: string;
  private readonly args: string[];
  private readonly env: NodeJS.ProcessEnv;
  private readonly spawnFn: NonNullable<BotApiServerOptions["spawn"]>;
  private readonly probe: (url: string) => Promise<boolean>;
  private readonly restartDelayMs: number;
  private readonly onGiveUp: () => void;
  private child: ChildProcess | null = null;
  private startError: Error | null = null;
  private stopping = false;
  private crashes: number[] = [];

  constructor(opts: BotApiServerOptions) {
    const port = opts.port ?? 8081;
    this.apiRoot = `http://127.0.0.1:${port}`;
    this.bin = opts.bin ?? "telegram-bot-api";
    this.dir = opts.dir ?? "/tmp/telegram-bot-api";
    this.filesDir = opts.filesDir ?? "/tmp/telegram-bot-api-files";
    this.args = [
      "--local",
      `--dir=${this.dir}`,
      `--files-dir=${this.filesDir}`,
      `--temp-dir=${this.filesDir}/http-tmp`,
      "--http-ip-address=127.0.0.1",
      `--http-port=${port}`,
    ];
    // The keys go in its environment, not its arguments, so a process list never shows them.
    // Nothing else from the app's environment goes along.
    this.env = { PATH: process.env.PATH, TELEGRAM_API_ID: String(opts.apiId), TELEGRAM_API_HASH: opts.apiHash };
    this.spawnFn = opts.spawn ?? ((bin, args, env) => spawnProcess(bin, args, { env, stdio: ["ignore", "inherit", "inherit"] }));
    this.probe = opts.probe ?? answersHttp;
    this.restartDelayMs = opts.restartDelayMs ?? 2000;
    this.onGiveUp =
      opts.onGiveUp ??
      (() => {
        console.error("Telegram's Bot API server keeps crashing. Exiting so Railway restarts the service.");
        process.exit(1);
      });
  }

  /** Starts the server and waits until it answers. */
  async start(timeoutMs = 30_000): Promise<void> {
    mkdirSync(this.dir, { recursive: true });
    mkdirSync(`${this.filesDir}/http-tmp`, { recursive: true });
    this.launch();
    const deadline = Date.now() + timeoutMs;
    while (!(await this.probe(`${this.apiRoot}/`))) {
      if (this.startError) throw new Error(`Couldn't run ${this.bin}: ${this.startError.message}`);
      if (Date.now() > deadline) throw new Error(`Telegram's Bot API server didn't answer within ${timeoutMs / 1000} s`);
      await sleep(100);
    }
  }

  private launch(): void {
    const child = this.spawnFn(this.bin, this.args, this.env);
    child.once("error", (err) => {
      this.startError = err;
      console.error(`Couldn't run ${this.bin}:`, err);
    });
    child.once("exit", (code, signal) => this.exited(code, signal));
    this.child = child;
  }

  private exited(code: number | null, signal: NodeJS.Signals | null): void {
    this.child = null;
    if (this.stopping) return;
    const now = Date.now();
    this.crashes = [...this.crashes.filter((t) => now - t < CRASH_WINDOW_MS), now];
    if (this.crashes.length >= MAX_CRASHES) return this.onGiveUp();
    console.error(`Telegram's Bot API server exited (${signal ?? `code ${code}`}); restarting it.`);
    setTimeout(() => {
      if (!this.stopping) this.launch();
    }, this.restartDelayMs).unref();
  }

  /** SIGTERM, then SIGKILL if it hasn't exited within graceMs. */
  async stop(graceMs = 5000): Promise<void> {
    this.stopping = true;
    const child = this.child;
    if (!child) return;
    const exited = new Promise<boolean>((resolve) => child.once("exit", () => resolve(true)));
    child.kill("SIGTERM");
    if (!(await Promise.race([exited, sleep(graceMs, false, { ref: false })]))) child.kill("SIGKILL");
  }
}

/** The bot's numeric id: the part of its token before the colon. */
export function botIdOf(token: string): string {
  return token.split(":")[0] ?? "";
}

const cloudLogoutKey = (botId: string) => `telegram_cloud_logout:${botId}`;

/**
 * Big-file mode starts here. It first proves the local server accepts these
 * keys (getMe), and only then logs the bot out of api.telegram.org, because
 * Telegram only promises every update to one server at a time. The logout
 * happens once per bot and is recorded: any later call to the cloud server
 * would log the bot back in there and could swallow messages.
 */
export async function moveToLocalServer(
  db: Db,
  botId: string,
  getMe: () => Promise<unknown>,
  logOutOfCloud: () => Promise<true>,
): Promise<void> {
  try {
    await getMe();
  } catch (err) {
    const why = err instanceof GrammyError ? err.description : errorText(err);
    throw new Error(
      `Telegram's Bot API server won't run the bot: ${why}. Check DU_TELEGRAM_API_ID and DU_TELEGRAM_API_HASH against my.telegram.org, and DU_TELEGRAM_BOT_TOKEN.`,
    );
  }
  const key = cloudLogoutKey(botId);
  if (await getState(db, key)) return;
  try {
    await logOutOfCloud();
  } catch (err) {
    // An answer from Telegram (say, "already logged out") settles it. A network error doesn't.
    if (!(err instanceof GrammyError)) {
      console.warn(`Couldn't reach Telegram's cloud server to log the bot out; trying again next start. ${errorText(err)}`);
      return;
    }
    console.warn(`Telegram's cloud server answered the logout with: ${err.description}`);
  }
  await setState(db, key, new Date().toISOString());
}

/** Back on the cloud server: if big-file mode returns later, it must log out of the cloud again. */
export async function forgetCloudLogout(db: Db, botId: string): Promise<void> {
  await deleteState(db, cloudLogoutKey(botId));
}
```


**Step 4: Run the tests and the typecheck**

Run: `pnpm test tests/unit/bot-api-supervisor.test.ts && pnpm typecheck`

Expected: `Test Files  1 passed (1)` and `Tests  7 passed (7)`, then no typecheck output.

**Step 5: Run the full suite**

Run: `pnpm test`

Expected: `Test Files  42 passed (42)` and `Tests  198 passed (198)`.

**Step 6: Commit**

```bash
git add shared/bot-api-server.ts tests/unit/bot-api-supervisor.test.ts
git commit -m "feat(telegram): run and supervise Telegram's Bot API server"
```

### Task 6: Read big files straight off the server's disk

**Goal:** In big-file mode, `LocalTelegramFiles` asks the local server for the file (it downloads it and answers with a path on this machine), reads it off disk, and deletes it once it is in R2. The capture lease grows to 30 minutes. Acceptance test 10.

**Notes:**

- `getFile` skips grammY here: in `--local` mode it answers only once the whole file is downloaded. Each ask is cut off after 4 minutes (Node's fetch gives up on a reply after 5, and the server drops an idle connection after 500 seconds) and made again a second later, which joins the same download. After 25 minutes it gives up, inside the 30-minute lease (D11).
- An `ok: false` answer (a bad file id, or a file over 2 GB) fails at once with Telegram's description.
- The server names the bot's folder after its token, so errors and logs give only the file's name, never its path.
- `TelegramFiles.release` is optional, so the cloud downloader needs no change. The capture station calls it only after the upload to R2 succeeds; a failed capture keeps the file for its retry.

**Files:**

- Modify: `app/worker.ts`
- Modify: `shared/messenger.ts`
- Modify: `shared/telegram.ts`
- Modify: `stations/01-capture/capture.ts`
- Test: `tests/acceptance/10-telegram-big-file.test.ts`
- Modify: `tests/helpers/fake-telegram.ts`
- Test (modify): `tests/unit/capture.test.ts`
- Test: `tests/unit/local-files.test.ts`

**Step 1: Write the failing tests**

Create `tests/acceptance/10-telegram-big-file.test.ts`:

```ts
// Acceptance test 10: in big-file mode, a 400 MB video sent to the bot as a
// file is acked at once, streamed to R2, briefed, and its local copy freed.
import { Readable } from "node:stream";
import { afterEach, beforeEach, expect, test } from "vitest";
import { getUpload } from "../../shared/repo.ts";
import { modelOutput } from "../helpers/builders.ts";
import { telegramConfig } from "../helpers/config.ts";
import { video } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const SIZE = 400 * 1024 * 1024;
const CHUNK = Buffer.alloc(1024 * 1024);

function fourHundredMegabytes(): Readable {
  return Readable.from(
    (function* () {
      for (let sent = 0; sent < SIZE; sent += CHUNK.length) yield CHUNK;
    })(),
  );
}

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp({ config: { ...telegramConfig({ localServer: { apiId: 1, apiHash: "test-hash", stateDir: null } }), drive: null } });
});
afterEach(() => t.cleanup());

test("a 400 MB video sent as a file is acked in under 5 seconds, streamed to R2, and briefed", async () => {
  t.blobs.keepStreams = false;
  t.telegramFiles.streams.set("big-file", fourHundredMegabytes);
  t.agent.enqueue(success(modelOutput()));

  const started = Date.now();
  await t.app.handle(video({ fileId: "big-file", fileUniqueId: "big-uniq", fileSize: SIZE, mime: "video/quicktime", fileName: "long-take.mov" }));
  const ack = t.messenger.find(/^Got it\. #1 \(([0-9A-Z]{26})\)\. Transcribing\.$/);
  expect(ack).toBeDefined();
  expect(Date.now() - started).toBeLessThan(5000);

  await t.app.drain();

  const up = await getUpload(t.db, /\(([0-9A-Z]{26})\)/.exec(ack?.text ?? "")?.[1] ?? "");
  expect(up.status).toBe("briefed");
  expect(up.bytes).toBe(SIZE);
  expect(t.blobs.streamedBytes.get(up.r2Key)).toBe(SIZE);
  expect(t.telegramFiles.released).toEqual(["big-file"]);
});
```

Apply this diff to `tests/helpers/fake-telegram.ts`:

```diff
@@ -55,10 +55,19 @@ export class FakeMessenger implements Messenger {
 
 export class FakeTelegramFiles implements TelegramFiles {
   readonly files = new Map<string, Buffer>();
+  /** Files too big to hold in memory, made on demand. */
+  readonly streams = new Map<string, () => Readable>();
+  readonly released: string[] = [];
 
   async download(fileId: string): Promise<Readable> {
+    const make = this.streams.get(fileId);
+    if (make) return make();
     const file = this.files.get(fileId);
     if (!file) throw new Error(`FakeTelegramFiles: no file ${fileId}`);
     return Readable.from([file]);
   }
+
+  async release(fileId: string): Promise<void> {
+    this.released.push(fileId);
+  }
 }
```

Apply this diff to `tests/unit/capture.test.ts`:

```diff
@@ -26,6 +26,8 @@ test("a Telegram upload is copied into R2 and moves to received", async () => {
   const up = await getUpload(db, sourceId);
   expect(up.status).toBe("received");
   expect((await d.blobs.get(up.r2Key)).toString()).toBe("mp4 bytes");
+  // Once it is in R2, big-file mode can delete its local copy.
+  expect(d.telegramFiles.released).toEqual(["tg-file"]);
 });
 
 test("a Drive upload is streamed from Drive", async () => {
@@ -41,4 +43,5 @@ test("a download failure throws and leaves the upload where it was", async () =>
   const { sourceId } = await ingest(d, { origin: "telegram", originRef: "gone", contentHash: "tg:u3", kind: "media", filename: "c.mp4", mime: "video/mp4", bytes: 1, note: null });
   await expect(captureStation(d, sourceId)).rejects.toThrow("FakeTelegramFiles: no file gone");
   expect((await getUpload(db, sourceId)).status).toBe("receiving");
+  expect(d.telegramFiles.released).toEqual([]);
 });
```

Create `tests/unit/local-files.test.ts`:

```ts
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { text } from "node:stream/consumers";
import { expect, test } from "vitest";
import { LocalTelegramFiles } from "../../shared/telegram.ts";

const ROOT = "http://127.0.0.1:8081";

/** A fetch that fails the first `failures` calls (as a timed-out getFile does), then answers with `body`. */
function answering(body: unknown, urls: string[] = [], failures = 0): typeof fetch {
  let calls = 0;
  return (async (url: string) => {
    urls.push(url);
    if (calls++ < failures) throw new Error("The operation was aborted due to timeout");
    return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
}

function downloaded(name: string, contents: string): string {
  const path = join(mkdtempSync(join(tmpdir(), "tg-")), name);
  writeFileSync(path, contents);
  return path;
}

test("getFile's local path is read straight off disk, and release deletes it", async () => {
  const path = downloaded("file_1.mov", "big video bytes");
  const urls: string[] = [];
  const files = new LocalTelegramFiles(ROOT, "123:abc", { fetchFn: answering({ ok: true, result: { file_id: "a/b", file_path: path } }, urls) });
  expect(await text(await files.download("a/b"))).toBe("big video bytes");
  expect(urls).toEqual([`${ROOT}/bot123:abc/getFile?file_id=a%2Fb`]);
  await files.release("a/b");
  expect(existsSync(path)).toBe(false);
});

test("a download that outlasts one request is asked for again until the file is there", async () => {
  const path = downloaded("file_2.mov", "slow bytes");
  const urls: string[] = [];
  const files = new LocalTelegramFiles(ROOT, "123:abc", {
    fetchFn: answering({ ok: true, result: { file_path: path } }, urls, 2),
    retryDelayMs: 1,
  });
  expect(await text(await files.download("slow"))).toBe("slow bytes");
  expect(urls).toHaveLength(3);
});

test("past the deadline it gives up and says so", async () => {
  const files = new LocalTelegramFiles(ROOT, "123:abc", {
    fetchFn: answering({ ok: true, result: { file_path: "/nowhere" } }, [], 1000),
    deadlineMs: 20,
    retryDelayMs: 5,
  });
  await expect(files.download("stuck")).rejects.toThrow("Telegram's server still didn't have the file after 0 minutes");
});

test("Telegram's refusal is passed on at once", async () => {
  const urls: string[] = [];
  const files = new LocalTelegramFiles(ROOT, "123:abc", {
    fetchFn: answering({ ok: false, error_code: 400, description: "Bad Request: invalid file_id" }, urls),
  });
  await expect(files.download("nope")).rejects.toThrow("Telegram getFile failed: Bad Request: invalid file_id");
  expect(urls).toHaveLength(1);
});

test("a file that can't be read is named, but its path, which holds the bot token, is not", async () => {
  const files = new LocalTelegramFiles(ROOT, "123456:SECRET", {
    fetchFn: answering({ ok: true, result: { file_path: "/tmp/no-such-dir/123456:SECRET/videos/file_9.mp4" } }),
  });
  const err = await files.download("gone").catch((e: Error) => e);
  expect(String(err)).toContain("can't read the downloaded file file_9.mp4: ENOENT");
  expect(String(err)).not.toContain("SECRET");
});
```


**Step 2: Run them and watch them fail**

Run: `pnpm test tests/unit/local-files.test.ts tests/unit/capture.test.ts tests/acceptance/10-telegram-big-file.test.ts`

Expected: `tests/unit/local-files.test.ts (5 tests | 5 failed)`: `LocalTelegramFiles is not a constructor`; `tests/unit/capture.test.ts (3 tests | 1 failed)`: `expected [] to deeply equal [ 'tg-file' ]`; and `tests/acceptance/10-telegram-big-file.test.ts (1 test | 1 failed)`: `expected [] to deeply equal [ 'big-file' ]`. Everything else in test 10 already passes: Task 2 lifted the size cap in big-file mode.

**Step 3: Write the implementation**

Apply this diff to `app/worker.ts`:

```diff
@@ -17,7 +17,8 @@ const MINUTE = 60_000;
 // How long a claim lasts. Shutdown hands claims back, so a lease only runs
 // out after a crash. Each is longer than its stage's slowest normal run.
 const LEASE_MS: Record<Stage | "redo", number> = {
-  capture: 15 * MINUTE,
+  // Big-file mode: Telegram's server fetches up to 2 GB (getFile allows 25 minutes), then it streams to R2.
+  capture: 30 * MINUTE,
   transcribe: 30 * MINUTE,
   // Two attempts, each capped at AGENT_TIMEOUT_MS (15 minutes).
   story_brain: 35 * MINUTE,
```

Apply this diff to `shared/messenger.ts`:

```diff
@@ -18,7 +18,9 @@ export interface Messenger {
   answerButton(callbackId: string, text?: string): Promise<void>;
 }
 
-/** Downloads a file Rye sent to the bot (Telegram caps these at 20 MB). */
+/** Downloads a file sent to the bot: up to 20 MB from Telegram's cloud server, up to 2 GB in big-file mode. */
 export interface TelegramFiles {
   download(fileId: string): Promise<Readable>;
+  /** Called once the file is safely in R2. Big-file mode deletes its local copy. */
+  release?(fileId: string): Promise<void>;
 }
```

Replace `shared/telegram.ts` with:

```ts
// grammY implementations of the Messenger and TelegramFiles interfaces.
import { type Api, InlineKeyboard } from "grammy";
import { open, rm } from "node:fs/promises";
import { basename } from "node:path";
import { Readable } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import type { Button, Messenger, SendOptions, TelegramFiles } from "./messenger.ts";
import { errorText } from "./notify.ts";

const MAX_TEXT = 4000;

function keyboard(rows: Button[][]): InlineKeyboard {
  const kb = new InlineKeyboard();
  rows.forEach((row, i) => {
    if (i > 0) kb.row();
    for (const b of row) kb.text(b.text, b.data);
  });
  return kb;
}

export class GrammyMessenger implements Messenger {
  private readonly api: Api;
  private readonly chatId: number;

  constructor(api: Api, chatId: number) {
    this.api = api;
    this.chatId = chatId;
  }

  async send(text: string, opts: SendOptions = {}): Promise<number> {
    const body = text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}\n(cut for length)` : text;
    const reply_markup = opts.forceReply
      ? { force_reply: true as const }
      : opts.buttons
        ? keyboard(opts.buttons)
        : undefined;
    const msg = await this.api.sendMessage(this.chatId, body, {
      reply_markup,
      reply_parameters: opts.replyTo ? { message_id: opts.replyTo, allow_sending_without_reply: true } : undefined,
      link_preview_options: { is_disabled: true },
    });
    return msg.message_id;
  }

  async sendTo(chatId: number, text: string): Promise<void> {
    await this.api.sendMessage(chatId, text, { link_preview_options: { is_disabled: true } });
  }

  async answerButton(callbackId: string, text?: string): Promise<void> {
    await this.api.answerCallbackQuery(callbackId, text ? { text } : undefined);
  }
}

export class TelegramFileDownloader implements TelegramFiles {
  private readonly api: Api;
  private readonly token: string;

  constructor(api: Api, token: string) {
    this.api = api;
    this.token = token;
  }

  async download(fileId: string): Promise<Readable> {
    const file = await this.api.getFile(fileId);
    if (!file.file_path) throw new Error("Telegram returned no file_path");
    const res = await fetch(`https://api.telegram.org/file/bot${this.token}/${file.file_path}`);
    if (!res.ok || !res.body) throw new Error(`Telegram file download failed: ${res.status}`);
    return Readable.fromWeb(res.body as unknown as WebReadableStream);
  }
}

type GetFileReply = { ok: boolean; description?: string; result?: { file_path?: string } };

export type LocalFilesOptions = {
  fetchFn?: typeof fetch;
  /** One getFile call. Under Node's 5-minute wait for a reply and the server's 500-second idle limit. */
  attemptMs?: number;
  /** How long a file may take in all. Inside the capture stage's 30-minute lease. */
  deadlineMs?: number;
  retryDelayMs?: number;
};

/**
 * Big-file mode. Telegram's Bot API server (--local) fetches the file itself
 * and answers getFile with a path on this machine, so the file is read
 * straight off disk. getFile answers only once the whole file is there, which
 * for a big file can outlast one HTTP request, so it asks again every few
 * minutes: each ask joins the same download, which keeps going in between.
 */
export class LocalTelegramFiles implements TelegramFiles {
  private readonly apiRoot: string;
  private readonly token: string;
  private readonly fetchFn: typeof fetch;
  private readonly attemptMs: number;
  private readonly deadlineMs: number;
  private readonly retryDelayMs: number;
  private readonly paths = new Map<string, string>();

  constructor(apiRoot: string, token: string, opts: LocalFilesOptions = {}) {
    this.apiRoot = apiRoot;
    this.token = token;
    this.fetchFn = opts.fetchFn ?? fetch;
    this.attemptMs = opts.attemptMs ?? 4 * 60_000;
    this.deadlineMs = opts.deadlineMs ?? 25 * 60_000;
    this.retryDelayMs = opts.retryDelayMs ?? 1000;
  }

  async download(fileId: string): Promise<Readable> {
    const path = await this.localPath(fileId);
    this.paths.set(fileId, path);
    try {
      return (await open(path)).createReadStream();
    } catch (err) {
      // The server names the bot's folder after its token, so the path never goes in an error.
      throw new Error(`can't read the downloaded file ${basename(path)}: ${(err as NodeJS.ErrnoException).code ?? errorText(err)}`);
    }
  }

  private async localPath(fileId: string): Promise<string> {
    const url = `${this.apiRoot}/bot${this.token}/getFile?file_id=${encodeURIComponent(fileId)}`;
    const deadline = Date.now() + this.deadlineMs;
    for (;;) {
      let body: GetFileReply;
      try {
        const res = await this.fetchFn(url, { signal: AbortSignal.timeout(this.attemptMs) });
        body = (await res.json()) as GetFileReply;
      } catch (err) {
        // Timed out or dropped: the server is still downloading. Asking again joins that download.
        if (Date.now() >= deadline) {
          throw new Error(`Telegram's server still didn't have the file after ${Math.round(this.deadlineMs / 60_000)} minutes (${errorText(err)})`);
        }
        await sleep(this.retryDelayMs);
        continue;
      }
      const path = body.result?.file_path;
      if (!body.ok || !path) throw new Error(`Telegram getFile failed: ${body.description ?? "no file_path"}`);
      return path;
    }
  }

  async release(fileId: string): Promise<void> {
    const path = this.paths.get(fileId);
    if (!path) return;
    this.paths.delete(fileId);
    // The upload already worked; a file left behind only costs disk until the next deploy.
    await rm(path, { force: true }).catch((err) =>
      console.warn(`Couldn't delete the downloaded file ${basename(path)}: ${(err as NodeJS.ErrnoException).code ?? errorText(err)}`),
    );
  }
}
```

Apply this diff to `stations/01-capture/capture.ts`:

```diff
@@ -17,8 +17,9 @@ function fromDrive(drive: DriveClient | null, fileId: string): Promise<Readable>
 
 export async function captureStation(deps: CaptureDeps, sourceId: string): Promise<void> {
   const up = await getUpload(deps.db, sourceId);
-  const body =
-    up.origin === "telegram" ? await deps.telegramFiles.download(up.originRef) : await fromDrive(deps.drive, up.originRef);
+  const fromTelegram = up.origin === "telegram";
+  const body = fromTelegram ? await deps.telegramFiles.download(up.originRef) : await fromDrive(deps.drive, up.originRef);
   await deps.blobs.putStream(up.r2Key, body, up.mime);
+  if (fromTelegram) await deps.telegramFiles.release?.(up.originRef);
   await transitionUpload(deps.db, sourceId, "received");
 }
```


**Step 4: Run the tests and the typecheck**

Run: `pnpm test tests/unit/local-files.test.ts tests/unit/capture.test.ts tests/acceptance/10-telegram-big-file.test.ts && pnpm typecheck`

Expected: `Test Files  3 passed (3)` and `Tests  9 passed (9)`, then no typecheck output.

**Step 5: Run the full suite**

Run: `pnpm test`

Expected: `Test Files  44 passed (44)` and `Tests  204 passed (204)`.

**Step 6: Commit**

```bash
git add app/worker.ts shared/messenger.ts shared/telegram.ts stations/01-capture/capture.ts tests/acceptance/10-telegram-big-file.test.ts tests/helpers/fake-telegram.ts tests/unit/capture.test.ts tests/unit/local-files.test.ts
git commit -m "feat(capture): read big files straight off the Bot API server's disk; 30-minute capture lease"
```

### Task 7: Big-file mode at boot and shutdown

**Goal:** `app/main.ts` starts the server (its state on the volume when there is one), moves the bot to it with `moveToLocalServer`, and points grammY and file downloads at it. On shutdown in big-file mode it keeps polling while running work finishes, then stops polling and releases the server: without a volume it logs the bot out of it first.

**Notes:**

- `shutdownSequence` gains `releaseTelegram` and the `keepPollingWhileDraining` option (D9). The logout gets 5 seconds and the server's stop always runs after it (`finally`); the whole release is capped at 8 seconds. Worst case: 90 s of running work, 10 s to abort it, 5 s for the bot, and 8 s for the server, 113 s in all, inside the 115-second watchdog and Railway's 120-second drain.
- If the local server won't run the bot (a wrong api_id or api_hash), the app prints why, stops the server, and exits 1 without touching the cloud.
- If the server keeps crashing, the app exits 1 so Railway restarts the service: at once during startup, and after the normal shutdown once the app is up.
- Starting in cloud mode calls `forgetCloudLogout` (D7).
- The boot log line now names the mode: `listening as @<bot> (big-file mode, login kept on the volume)`, `(big-file mode)`, or `(files up to 20 MB)`.

**Files:**

- Modify: `app/lifecycle.ts`
- Modify: `app/main.ts`
- Test (modify): `tests/unit/lifecycle.test.ts`

**Step 1: Write the failing tests**

Apply this diff to `tests/unit/lifecycle.test.ts`:

```diff
@@ -42,10 +42,35 @@ test("a Telegram stop that hangs never holds up releasing leases", async () => {
         return new Promise<void>(() => {});
       },
       stopApp: async (graceMs) => void order.push(`app ${graceMs}`),
+      releaseTelegram: async () => void order.push("telegram"),
       closeDb: async () => void order.push("db"),
     },
     90_000,
-    10,
+    { botWaitMs: 10 },
   );
-  expect(order).toEqual(["jobs", "bot", "app 90000", "db"]);
+  expect(order).toEqual(["jobs", "bot", "app 90000", "telegram", "db"]);
+});
+
+test("big-file mode keeps polling until running work is done, then releases the server, and a hang there can't block the exit", async () => {
+  const order: string[] = [];
+  let polling = true;
+  await shutdownSequence(
+    {
+      stopJobs: () => void order.push("jobs"),
+      stopBot: async () => {
+        polling = false;
+        order.push("bot");
+      },
+      // Messages still arrive while the work finishes, and running work can still send a failure notice.
+      stopApp: async () => void order.push(polling ? "app while polling" : "app"),
+      releaseTelegram: () => {
+        order.push("telegram");
+        return new Promise<void>(() => {});
+      },
+      closeDb: async () => void order.push("db"),
+    },
+    90_000,
+    { keepPollingWhileDraining: true, botWaitMs: 10, telegramWaitMs: 10 },
+  );
+  expect(order).toEqual(["jobs", "app while polling", "bot", "telegram", "db"]);
 });
```


**Step 2: Run them and watch them fail**

Run: `pnpm test tests/unit/lifecycle.test.ts`

Expected: `tests/unit/lifecycle.test.ts (5 tests | 2 failed)`: `The "delay" argument must be of type number. Received an instance of Object` (the old `shutdownSequence` takes a number where the new tests pass options), and `expected [ 'jobs', 'bot', 'app', 'db' ] to deeply equal [ 'jobs', 'app while polling', ... ]` (big-file mode must keep polling until the work is done).

**Step 3: Write the implementation**

Replace `app/lifecycle.ts` with:

```ts
// Startup and shutdown for app/main.ts, kept here so tests can reach them.
import { GrammyError } from "grammy";
import { setTimeout as sleep } from "node:timers/promises";

/**
 * Long-polls Telegram until the bot stops. During a deploy the old and new
 * instances overlap for a moment, and Telegram answers the second poller
 * with 409, so it waits for the old one to stop. Once shutdown has begun, a
 * start that fails or is aborted is expected: it ends quietly, so the
 * shutdown can finish releasing leases.
 */
export async function pollTelegram(start: () => Promise<void>, isStopping: () => boolean, retryMs = 5000): Promise<void> {
  while (!isStopping()) {
    try {
      await start();
      return;
    } catch (err) {
      if (isStopping()) return;
      if (!(err instanceof GrammyError && err.error_code === 409)) throw err;
      console.warn(`Another instance is still polling Telegram; retrying in ${retryMs / 1000} seconds.`);
      await sleep(retryMs);
    }
  }
}

export type ShutdownParts = {
  stopJobs(): void;
  stopBot(): Promise<void>;
  stopApp(graceMs: number): Promise<void>;
  /**
   * Big-file mode: stop this machine's Bot API server, first logging the bot
   * out of it unless its login lives on a volume. A no-op otherwise.
   */
  releaseTelegram(): Promise<void>;
  closeDb(): Promise<void>;
};

export type ShutdownOptions = {
  /**
   * Big-file mode: keep taking messages while running work finishes. Each
   * deployment runs its own Bot API server, so there is no cloud 409 to make
   * way for, and anything Telegram hands this server is lost if nobody polls it.
   */
  keepPollingWhileDraining?: boolean;
  botWaitMs?: number;
  telegramWaitMs?: number;
};

/**
 * Gives running work its grace period and hands back leases. In cloud mode
 * polling stops first, so the new instance can take over; in big-file mode
 * it stops after the work does. bot.stop() confirms the update offset with
 * one more Telegram call, which retries for minutes when Telegram is
 * unreachable, so it never holds up the rest. The server is released only
 * after running work has sent its last message. Worst case: 90 + 10 s for
 * the work, 5 s for the bot, 8 s for the server, inside the 115 s watchdog.
 */
export async function shutdownSequence(parts: ShutdownParts, graceMs: number, opts: ShutdownOptions = {}): Promise<void> {
  const { keepPollingWhileDraining = false, botWaitMs = 5000, telegramWaitMs = 8000 } = opts;
  const stopBot = () => parts.stopBot().catch((err) => console.error("Telegram stop failed:", err));
  parts.stopJobs();
  let botStopped: Promise<void>;
  if (keepPollingWhileDraining) {
    await parts.stopApp(graceMs);
    botStopped = stopBot();
  } else {
    botStopped = stopBot();
    await parts.stopApp(graceMs);
  }
  await Promise.race([botStopped, sleep(botWaitMs, undefined, { ref: false })]);
  const released = parts.releaseTelegram().catch((err) => console.error("Releasing Telegram's server failed:", err));
  await Promise.race([released, sleep(telegramWaitMs, undefined, { ref: false })]);
  await parts.closeDb();
}
```

Apply this diff to `app/main.ts`:

```diff
@@ -1,13 +1,15 @@
 // Production entry: `node app/main.ts` (Node 22 runs TypeScript directly).
 import { autoRetry } from "@grammyjs/auto-retry";
 import { Cron } from "croner";
-import { Bot } from "grammy";
+import { Api, Bot } from "grammy";
+import { setTimeout as sleep } from "node:timers/promises";
 import { SdkAgentRunner } from "../shared/agent.ts";
 import { R2BlobStore } from "../shared/blob.ts";
+import { BotApiServer, botIdOf, forgetCloudLogout, moveToLocalServer } from "../shared/bot-api-server.ts";
 import { loadConfig } from "../shared/config.ts";
 import { makeDb, migrateDb } from "../shared/db/client.ts";
 import { errorText } from "../shared/notify.ts";
-import { GrammyMessenger, TelegramFileDownloader } from "../shared/telegram.ts";
+import { GrammyMessenger, LocalTelegramFiles, TelegramFileDownloader } from "../shared/telegram.ts";
 import { GoogleDriveClient } from "../stations/01-capture/drive.ts";
 import { registerTelegramEar } from "../stations/01-capture/telegram.ts";
 import { DeepgramTranscriber } from "../stations/02-transcribe/deepgram.ts";
@@ -23,9 +25,42 @@ const SHUTDOWN_GRACE_MS = 90_000;
 const config = loadConfig();
 const { db, pool } = makeDb(config.databaseUrl);
 await migrateDb(db);
-const bot = new Bot(config.telegram.botToken);
+
+// Big-file mode: Telegram's own Bot API server runs next to the app, so files
+// up to 2 GB come through. On a Railway volume its login and message queue
+// survive deploys and restarts; without one, each start logs in fresh.
+const botId = botIdOf(config.telegram.botToken);
+const local = config.telegram.localServer;
+// If the server keeps crashing, exit 1 so Railway restarts the service. Until
+// the app is up there is no work to finish, so it exits at once; once it is
+// up, it shuts down cleanly first (set below, next to the signal handlers).
+let serverGaveUp = (): void => {
+  console.error("Telegram's Bot API server keeps crashing. Exiting so Railway restarts the service.");
+  process.exit(1);
+};
+const telegramServer = local
+  ? new BotApiServer({
+      apiId: local.apiId,
+      apiHash: local.apiHash,
+      ...(local.stateDir ? { dir: local.stateDir } : {}),
+      onGiveUp: () => serverGaveUp(),
+    })
+  : null;
+if (telegramServer) await telegramServer.start();
+// Back on Telegram's cloud server: a later switch to big-file mode must log out of the cloud again.
+else await forgetCloudLogout(db, botId);
+
+const bot = new Bot(config.telegram.botToken, telegramServer ? { client: { apiRoot: telegramServer.apiRoot } } : undefined);
 // Waits out Telegram's rate limit instead of failing (the Saturday reel sends many cards at once).
 bot.api.config.use(autoRetry({ maxRetryAttempts: 5, maxDelaySeconds: 300 }));
+if (telegramServer) {
+  // Proves the keys work on the local server before the bot leaves the cloud one.
+  await moveToLocalServer(db, botId, () => bot.init(), () => new Api(config.telegram.botToken).logOut()).catch(async (err) => {
+    console.error(errorText(err));
+    await telegramServer.stop();
+    process.exit(1);
+  });
+}
 const messenger = new GrammyMessenger(bot.api, config.telegram.ownerChatId);
 const whisper = config.whisper ? new WhisperTranscriber(config.whisper.bin, config.whisper.model) : null;
 
@@ -34,7 +69,9 @@ const app = buildApp({
   db,
   messenger,
   blobs: new R2BlobStore(config.r2),
-  telegramFiles: new TelegramFileDownloader(bot.api, config.telegram.botToken),
+  telegramFiles: telegramServer
+    ? new LocalTelegramFiles(telegramServer.apiRoot, config.telegram.botToken)
+    : new TelegramFileDownloader(bot.api, config.telegram.botToken),
   drive: config.drive ? GoogleDriveClient.fromServiceAccount(config.drive.serviceAccountJson) : null,
   transcriber: new FallbackTranscriber(new DeepgramTranscriber(config.deepgram.apiKey, config.deepgram.model), whisper),
   agent: new SdkAgentRunner(),
@@ -74,10 +111,10 @@ const jobs = [
 ];
 
 let stopping = false;
-async function shutdown(signal: string): Promise<void> {
+async function shutdown(reason: string, exitCode: number): Promise<void> {
   if (stopping) return;
   stopping = true;
-  console.log(`${signal}: finishing running work, then exiting.`);
+  console.log(`${reason}: finishing running work, then exiting.`);
   // Whatever hangs below, never outlive Railway's drain window.
   setTimeout(() => process.exit(1), SHUTDOWN_GRACE_MS + 25_000).unref();
   await shutdownSequence(
@@ -87,21 +124,39 @@ async function shutdown(signal: string): Promise<void> {
       },
       stopBot: () => bot.stop(),
       stopApp: (graceMs) => app.stop(graceMs),
+      releaseTelegram: async () => {
+        if (!telegramServer) return;
+        try {
+          // Without a volume, the next deployment's server logs in fresh, and Telegram only
+          // promises updates to one server, so this one logs out. On a volume the login stays.
+          if (!local?.stateDir) {
+            const loggedOut = bot.api
+              .logOut()
+              .catch((err) => console.warn(`Logging out of the local Bot API server failed: ${errorText(err)}`));
+            await Promise.race([loggedOut, sleep(5000, undefined, { ref: false })]);
+          }
+        } finally {
+          await telegramServer.stop(2500);
+        }
+      },
       closeDb: () => pool.end(),
     },
     SHUTDOWN_GRACE_MS,
+    { keepPollingWhileDraining: telegramServer !== null },
   );
-  process.exit(0);
+  process.exit(exitCode);
 }
-const onSignal = (signal: string) =>
-  shutdown(signal).catch((err) => {
+const onSignal = (reason: string, exitCode = 0) =>
+  shutdown(reason, exitCode).catch((err) => {
     console.error("Shutdown failed:", err);
     process.exit(1);
   });
 process.once("SIGTERM", () => void onSignal("SIGTERM"));
 process.once("SIGINT", () => void onSignal("SIGINT"));
+serverGaveUp = () => void onSignal("Telegram's Bot API server keeps crashing", 1);
 
+const mode = !telegramServer ? "files up to 20 MB" : local?.stateDir ? "big-file mode, login kept on the volume" : "big-file mode";
 await pollTelegram(
-  () => bot.start({ onStart: (me) => console.log(`Divine Union Studio listening as @${me.username}`) }),
+  () => bot.start({ onStart: (me) => console.log(`Divine Union Studio listening as @${me.username} (${mode})`) }),
   () => stopping,
 );
```


**Step 4: Run the tests and the typecheck**

Run: `pnpm test tests/unit/lifecycle.test.ts && pnpm typecheck`

Expected: `Test Files  1 passed (1)` and `Tests  5 passed (5)`, then no typecheck output.

**Step 5: Optional: boot it against a stand-in server**

This needs a MySQL you can throw away (for example `mysql-memory-server`, which the tests already use). Save this as an executable file named `telegram-bot-api` in an empty folder, say `/tmp/stub-bin/`:

```js
#!/usr/bin/env node
// A stand-in for telegram-bot-api: answers the calls grammY makes, delivers one
// /check from Rye, and logs every call and reply to <dir>/calls.log.
const http = require("node:http");
const fs = require("node:fs");
const arg = (name) => (process.argv.find((a) => a.startsWith(`--${name}=`)) || "").split("=")[1];
const log = `${arg("dir")}/calls.log`;
const note = (line) => fs.appendFileSync(log, `${line}\n`);
note(`start env=${Object.keys(process.env).sort().join(",")}`);
const me = { id: 1, is_bot: true, first_name: "DU", username: "DivineUnionBot" };
const check = { update_id: 1, message: { message_id: 5, date: 0, chat: { id: 4242, type: "private", first_name: "Rye" },
  from: { id: 4242, is_bot: false, first_name: "Rye" }, text: "/check", entities: [{ type: "bot_command", offset: 0, length: 6 }] } };
let delivered = false;
http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c)).on("end", () => {
    if (!req.url.startsWith("/bot")) return res.writeHead(404).end('{"ok":false,"error_code":404,"description":"Not Found"}');
    const method = req.url.split("/")[2].split("?")[0];
    const reply = (result, delay = 0) => setTimeout(() => res.end(JSON.stringify({ ok: true, result })), delay);
    note(method);
    if (method === "getMe") return reply(me);
    if (method === "getUpdates") {
      if (!delivered) return (delivered = true), reply([check]);
      return reply([], /"timeout":0/.test(body) || !/"timeout"/.test(body) ? 0 : 1000);
    }
    if (method === "sendMessage") {
      note(`TEXT ${JSON.stringify(JSON.parse(body).text)}`);
      return reply({ message_id: 7, date: 0, chat: { id: 4242, type: "private" } });
    }
    return reply(true);
  });
}).listen(Number(arg("http-port")), "127.0.0.1");
process.on("SIGTERM", () => (note("SIGTERM"), process.exit(0)));
```

Then, with `DATABASE_URL` pointing at the throwaway database:

```bash
rm -rf /tmp/telegram-bot-api /tmp/telegram-bot-api-files
PATH=/tmp/stub-bin:$PATH DU_TELEGRAM_BOT_TOKEN=123:abc DU_TELEGRAM_OWNER_CHAT_ID=4242 \
  DU_TELEGRAM_API_ID=12345 DU_TELEGRAM_API_HASH=0123abcd R2_ACCOUNT_ID=a R2_ACCESS_KEY_ID=b \
  R2_SECRET_ACCESS_KEY=c DEEPGRAM_API_KEY=d ANTHROPIC_API_KEY=e STORY_BRAIN_MODEL=m1 \
  STORY_BRAIN_MODEL_LONG=m2 node app/main.ts & APP=$!
sleep 20; kill -TERM $APP; wait $APP; echo "exit code $?"
cat /tmp/telegram-bot-api/calls.log
```

Stop it with `kill -TERM` on the app's own process, not Ctrl-C: Ctrl-C signals the stand-in too, and it would quit before the app hands the bot over.

Expected in the app's output: a warning that the cloud logout couldn't reach Telegram (only if this machine can't; it tries again next start), `listening as @DivineUnionBot (big-file mode)`, `SIGTERM: finishing running work, then exiting.`, and `exit code 0`. `calls.log` starts with `start env=PATH,TELEGRAM_API_HASH,TELEGRAM_API_ID`, then `getMe`, `deleteWebhook`, and `getUpdates`. The stand-in's `/check` gets the help text as a `TEXT` line, since the app learns `/check` in Task 8. The log ends with `logOut`, then `SIGTERM`.

Once Task 8 is done, the same run answers `/check` with `TEXT "Checking every service. ..."`, then, a few seconds later, `TEXT "Something needs fixing:\nPASS  telegram: big-file mode, files up to 2 GB\n..."`, with the other checks failing on the fake keys and `getUpdates` going on in between.

To see the volume at work, run it again with `RAILWAY_VOLUME_MOUNT_PATH=/tmp/du-vol` added (after `rm -rf /tmp/du-vol/telegram-bot-api`): the log line ends `(big-file mode, login kept on the volume)`, the log is `/tmp/du-vol/telegram-bot-api/calls.log`, and it ends with `SIGTERM` but no `logOut`.

**Step 6: Run the full suite**

Run: `pnpm test`

Expected: `Test Files  44 passed (44)` and `Tests  205 passed (205)`.

**Step 7: Commit**

```bash
git add app/lifecycle.ts app/main.ts tests/unit/lifecycle.test.ts
git commit -m "feat(app): big-file mode at boot and shutdown: start the server, move the bot, hand it over on exit"
```

### Task 8: /check from Telegram

**Goal:** `/check` runs one live call to each outside service from inside the running app and reports PASS or FAIL for each; `pnpm smoke` shares the same checks and never calls Telegram's cloud server in big-file mode.

**Notes:**

- The checks move from `scripts/smoke.ts` into `shared/checks.ts`. The smoke script's output is unchanged, so its existing test still passes.
- `/check` answers at once and runs the checks in the background (D10), each within 3 minutes, then sends one message with a line per check. The test proves a slow check never holds up the next message.
- In the app, Deepgram is checked on its own: through the fallback transcriber, a bad Deepgram key would hide behind whisper.
- The Claude checks go through `runAgent` with purpose `check`, so they count toward the daily budget and show in `/status` (about a cent each). Each is cut off after 2 minutes.
- `Deps` gains `checks: () => Check[]`; tests push fakes onto `t.checks`.

**Files:**

- Modify: `app/commands.ts`
- Modify: `app/context.ts`
- Modify: `app/main.ts`
- Modify: `scripts/smoke.ts`
- Modify: `shared/agent.ts`
- Create: `shared/checks.ts`
- Modify: `tests/helpers/app.ts`
- Test: `tests/unit/checks.test.ts`
- Test (modify): `tests/unit/commands.test.ts`
- Test (modify): `tests/unit/smoke.test.ts`

**Step 1: Write the failing tests**

Apply this diff to `tests/helpers/app.ts`:

```diff
@@ -1,3 +1,4 @@
+import type { Check } from "../../shared/checks.ts";
 import type { Config } from "../../shared/config.ts";
 import type { Transcript } from "../../shared/transcript.ts";
 import { buildApp } from "../../app/build.ts";
@@ -20,10 +21,22 @@ export async function makeTestApp(opts: { transcript?: Transcript; config?: Part
   const transcriber = new FakeTranscriber(opts.transcript ?? AURA_TAX);
   const agent = new FakeAgent();
   const config = testConfig(opts.config);
-  // The fake Drive always exists so tests can fill it; the app only sees it when the door is on.
-  const app = buildApp({ config, db, blobs, messenger, telegramFiles, drive: config.drive ? drive : null, transcriber, agent });
+  /** What /check runs. Tests push fakes. */
+  const checks: Check[] = [];
+  const app = buildApp({
+    config,
+    db,
+    blobs,
+    messenger,
+    telegramFiles,
+    // The fake Drive always exists so tests can fill it; the app only sees it when the door is on.
+    drive: config.drive ? drive : null,
+    transcriber,
+    agent,
+    checks: () => checks,
+  });
   telegramFiles.files.set("file-1", Buffer.from("fake mp4 bytes"));
-  return { app, db, messenger, blobs, telegramFiles, drive, transcriber, agent, config, cleanup: drop };
+  return { app, db, messenger, blobs, telegramFiles, drive, transcriber, agent, config, checks, cleanup: drop };
 }
 
 export type TestApp = Awaited<ReturnType<typeof makeTestApp>>;
```

Create `tests/unit/checks.test.ts`:

```ts
import { expect, test } from "vitest";
import { briefSchemaCheck, claudeCheck, deepgramCheck, driveCheck, r2Check, runChecks, type AskClaude } from "../../shared/checks.ts";
import { FakeDrive } from "../helpers/fake-drive.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";

test("the R2 check writes, streams, and reads back through a presigned link", async () => {
  const store = new MemoryBlobStore();
  // MemoryBlobStore's presigned links are https://r2.test/<key>?ttl=...
  const fetchFn = (async (url: string) =>
    new Response((await store.get(new URL(url).pathname.slice(1))).toString())) as unknown as typeof fetch;
  expect(await r2Check(store, "divine-union", fetchFn).run()).toBe(
    "put, streamed put, presigned read, and get all work on divine-union (test files under smoke/)",
  );
});

test("the Deepgram check transcribes silence from a presigned R2 link", async () => {
  const store = new MemoryBlobStore();
  const urls: string[] = [];
  const check = deepgramCheck(store, {
    transcribeUrl: async (url) => {
      urls.push(url);
      return { duration_sec: 2 };
    },
  });
  expect(await check.run()).toBe("transcribed 2.0 s of silence from a presigned R2 link");
  expect(urls[0]).toMatch(/^https:\/\/r2\.test\/smoke\/\d+\.wav\?ttl=600$/);
});

test("the Claude checks want exact structured output", async () => {
  const ok: AskClaude = async () => ({ output: { ok: true }, costUsd: 0.004 });
  expect(await claudeCheck(ok).run()).toBe("structured output works ($0.004)");
  const wrong: AskClaude = async () => ({ output: { ok: false }, costUsd: 0 });
  await expect(claudeCheck(wrong).run()).rejects.toThrow('unexpected output {"ok":false}');
  const empty: AskClaude = async () => ({ output: {}, costUsd: 0.01 });
  await expect(briefSchemaCheck(empty).run()).rejects.toThrow(/gold/);
});

test("the Drive check reads the folder", async () => {
  const drive = new FakeDrive();
  expect(await driveCheck(drive, "folder-1").run()).toBe("the folder is shared and readable");
  drive.folderError = new Error("File not found: folder-1.");
  await expect(driveCheck(drive, "folder-1").run()).rejects.toThrow("File not found: folder-1.");
});

test("a check that never answers fails at its deadline, and the rest still run", async () => {
  const results = await runChecks(
    [
      { name: "slow", run: () => new Promise<string>(() => {}) },
      { name: "fast", run: async () => "fine" },
    ],
    20,
  );
  expect(results).toEqual([
    { name: "slow", ok: false, detail: "no answer within 0.02 s" },
    { name: "fast", ok: true, detail: "fine" },
  ]);
});
```

Apply this diff to `tests/unit/commands.test.ts`:

```diff
@@ -1,4 +1,4 @@
-import { afterEach, beforeEach, expect, test } from "vitest";
+import { afterEach, beforeEach, expect, test, vi } from "vitest";
 import { agentRuns, uploads } from "../../shared/db/schema.ts";
 import { getUpload } from "../../shared/repo.ts";
 import { helpText } from "../../app/commands.ts";
@@ -63,6 +63,39 @@ test("/kill needs a whole upload; unknown commands get the help text", async ()
   ]);
 });
 
+test("/check answers at once, then reports each check; a failure doesn't stop the rest", async () => {
+  t.checks.push(
+    { name: "r2", run: async () => "put and get work" },
+    {
+      name: "deepgram",
+      run: async () => {
+        throw new Error("401: invalid credentials");
+      },
+    },
+    { name: "claude", run: async () => "structured output works ($0.004)" },
+  );
+  await t.app.handle(command("check"));
+  expect(t.messenger.texts()[0]).toBe("Checking every service. The results come in about a minute and cost a few cents.");
+  await vi.waitFor(() => expect(t.messenger.texts()).toHaveLength(2));
+  expect(t.messenger.texts()[1]).toBe(
+    "Something needs fixing:\nPASS  r2: put and get work\nFAIL  deepgram: 401: invalid credentials\nPASS  claude: structured output works ($0.004)",
+  );
+});
+
+test("/check says so when everything passes", async () => {
+  t.checks.push({ name: "r2", run: async () => "put and get work" });
+  await t.app.handle(command("check"));
+  await vi.waitFor(() => expect(t.messenger.texts().at(-1)).toBe("All good.\nPASS  r2: put and get work"));
+});
+
+test("/check never holds up the next message", async () => {
+  // The bot handles one update at a time; a check still running must not delay the next ack.
+  t.checks.push({ name: "slow", run: () => new Promise<string>(() => {}) });
+  await t.app.handle(command("check"));
+  await t.app.handle(video());
+  expect(t.messenger.texts()[1]).toMatch(/^Got it\. #1 /);
+});
+
 test("/reel sends every waiting card now", async () => {
   t.agent.enqueue(success(modelOutput()));
   await t.app.handle(video());
```

Apply this diff to `tests/unit/smoke.test.ts`:

```diff
@@ -14,3 +14,11 @@ test("pnpm smoke skips every check whose keys are missing, and exits 0", async (
     "SKIP  claude-brief-schema: set ANTHROPIC_API_KEY, STORY_BRAIN_MODEL",
   ]);
 });
+
+test("in big-file mode pnpm smoke never calls Telegram's cloud server", async () => {
+  const env = { PATH: process.env.PATH, DU_TELEGRAM_BOT_TOKEN: "123:abc", DU_TELEGRAM_OWNER_CHAT_ID: "4242", DU_TELEGRAM_API_ID: "12345" };
+  const { stdout } = await run("node", ["scripts/smoke.ts"], { env });
+  expect(stdout.split("\n")[0]).toBe(
+    "SKIP  telegram: big-file mode is on, and a cloud call would pull the bot off its own server. Send /check in Telegram instead.",
+  );
+});
```


**Step 2: Run them and watch them fail**

Run: `pnpm test tests/unit/checks.test.ts tests/unit/commands.test.ts tests/unit/smoke.test.ts`

Expected: `tests/unit/checks.test.ts` fails to load: `Cannot find module '../../shared/checks.ts'`; `tests/unit/commands.test.ts (9 tests | 2 failed)`: `/check` gets the help text; `tests/unit/smoke.test.ts (2 tests | 1 failed)`: `Command failed: node scripts/smoke.ts` (it tried the cloud server).

**Step 3: Write the implementation**

Apply this diff to `app/commands.ts`:

```diff
@@ -2,6 +2,7 @@ import { eq } from "drizzle-orm";
 import { spentTodayUsd } from "../shared/budget.ts";
 import type { Config } from "../shared/config.ts";
 import { canonWithStatus, decideCanon, addCanonItems, type CanonType } from "../shared/canon.ts";
+import { runChecks } from "../shared/checks.ts";
 import { CANON_TYPES, uploads } from "../shared/db/schema.ts";
 import { clipCode, parseCode } from "../shared/ids.ts";
 import { STAGE_LABEL } from "../shared/notify.ts";
@@ -24,9 +25,25 @@ export function helpText(config: Config): string {
     "/retry 42  re-run #42 from where it failed",
     "/idea <text>  save a standalone idea",
     "/canon  list the canon inbox. /canon <text> adds one; /canon approve 3, /canon reject 3",
+    "/check  test every outside service live (a few cents)",
   ].join("\n");
 }
 
+/**
+ * The checks run in the background: the bot handles one update at a time,
+ * and a minute of checks would hold up every ack behind them.
+ */
+async function check(ctx: Ctx): Promise<void> {
+  const { messenger } = ctx.deps;
+  await messenger.send("Checking every service. The results come in about a minute and cost a few cents.");
+  void runChecks(ctx.deps.checks())
+    .then((results) => {
+      const lines = results.map((r) => `${r.ok ? "PASS" : "FAIL"}  ${r.name}: ${r.detail}`);
+      return messenger.send([results.every((r) => r.ok) ? "All good." : "Something needs fixing:", ...lines].join("\n"));
+    })
+    .catch((err) => console.error("Couldn't send the /check results:", err));
+}
+
 /** The code in the args ("42", "#42"), else the upload whose ack was replied to. */
 async function target(ctx: Ctx, c: Command, allowLatest: boolean): Promise<UploadRow | null> {
   const { db } = ctx.deps;
@@ -143,6 +160,8 @@ export async function runCommand(ctx: Ctx, c: Command): Promise<void> {
       return;
     case "canon":
       return canon(ctx, c.args);
+    case "check":
+      return check(ctx);
     default:
       await ctx.deps.messenger.send(helpText(ctx.deps.config));
   }
```

Apply this diff to `app/context.ts`:

```diff
@@ -1,5 +1,6 @@
 import type { AgentRunner } from "../shared/agent.ts";
 import type { BlobStore } from "../shared/blob.ts";
+import type { Check } from "../shared/checks.ts";
 import type { Config } from "../shared/config.ts";
 import type { Db } from "../shared/db/client.ts";
 import type { Messenger, TelegramFiles } from "../shared/messenger.ts";
@@ -18,6 +19,8 @@ export type Deps = {
   drive: DriveClient | null;
   transcriber: Transcriber;
   agent: AgentRunner;
+  /** The live checks /check runs: one real call to each outside service. */
+  checks: () => Check[];
 };
 
 export type Ctx = {
```

Apply this diff to `app/main.ts`:

```diff
@@ -3,9 +3,10 @@ import { autoRetry } from "@grammyjs/auto-retry";
 import { Cron } from "croner";
 import { Api, Bot } from "grammy";
 import { setTimeout as sleep } from "node:timers/promises";
-import { SdkAgentRunner } from "../shared/agent.ts";
+import { SdkAgentRunner, describeStop, runAgent } from "../shared/agent.ts";
 import { R2BlobStore } from "../shared/blob.ts";
 import { BotApiServer, botIdOf, forgetCloudLogout, moveToLocalServer } from "../shared/bot-api-server.ts";
+import { briefSchemaCheck, claudeCheck, deepgramCheck, driveCheck, r2Check, type AskClaude } from "../shared/checks.ts";
 import { loadConfig } from "../shared/config.ts";
 import { makeDb, migrateDb } from "../shared/db/client.ts";
 import { errorText } from "../shared/notify.ts";
@@ -63,18 +64,52 @@ if (telegramServer) {
 }
 const messenger = new GrammyMessenger(bot.api, config.telegram.ownerChatId);
 const whisper = config.whisper ? new WhisperTranscriber(config.whisper.bin, config.whisper.model) : null;
+const blobs = new R2BlobStore(config.r2);
+const deepgram = new DeepgramTranscriber(config.deepgram.apiKey, config.deepgram.model);
+const drive = config.drive ? GoogleDriveClient.fromServiceAccount(config.drive.serviceAccountJson) : null;
+const agent = new SdkAgentRunner();
+
+// /check's Claude calls go through runAgent, so they count toward the daily
+// budget and show in /status. Each is cut off after 2 minutes.
+const askClaude: AskClaude = async (prompt, jsonSchema, caps) => {
+  const res = await runAgent(
+    { db, agent, dailyBudgetUsd: config.dailyClaudeBudgetUsd, timeZone: config.timezone },
+    {
+      purpose: "check",
+      sourceId: null,
+      model: config.storyBrain.model,
+      systemPrompt: "You are a smoke test. Follow the instructions exactly.",
+      prompt,
+      jsonSchema,
+      ...caps,
+      signal: AbortSignal.timeout(2 * 60_000),
+    },
+  );
+  if (res.outcome !== "success") throw new Error(`run ended with ${describeStop(res)}`);
+  return res;
+};
 
 const app = buildApp({
   config,
   db,
   messenger,
-  blobs: new R2BlobStore(config.r2),
+  blobs,
   telegramFiles: telegramServer
     ? new LocalTelegramFiles(telegramServer.apiRoot, config.telegram.botToken)
     : new TelegramFileDownloader(bot.api, config.telegram.botToken),
-  drive: config.drive ? GoogleDriveClient.fromServiceAccount(config.drive.serviceAccountJson) : null,
-  transcriber: new FallbackTranscriber(new DeepgramTranscriber(config.deepgram.apiKey, config.deepgram.model), whisper),
-  agent: new SdkAgentRunner(),
+  drive,
+  transcriber: new FallbackTranscriber(deepgram, whisper),
+  agent,
+  checks: () => [
+    // /check arriving at all proves the bot works; this line says which mode it is in.
+    { name: "telegram", run: async () => (telegramServer ? "big-file mode, files up to 2 GB" : "files up to 20 MB") },
+    r2Check(blobs, config.r2.bucket),
+    // Deepgram on its own: through the fallback, a bad key would hide behind whisper.
+    deepgramCheck(blobs, deepgram),
+    claudeCheck(askClaude),
+    briefSchemaCheck(askClaude),
+    ...(drive && config.drive ? [driveCheck(drive, config.drive.folderId)] : []),
+  ],
 });
 
 const logAlertFailure = (err: unknown) => console.error("Could not send an alert to Telegram:", err);
```

Replace `scripts/smoke.ts` with:

```ts
// pnpm smoke: one live call to each outside service, so a wrong key or a
// rejected schema shows up before anything is built on top of it. Needs no
// database. A check whose env vars are unset is skipped. Costs a few cents.
// Exits 1 if any check fails. The deployed app runs the same checks on /check.
import { Bot } from "grammy";
import { SdkAgentRunner } from "../shared/agent.ts";
import { R2BlobStore } from "../shared/blob.ts";
import { briefSchemaCheck, claudeCheck, deepgramCheck, r2Check, type AskClaude } from "../shared/checks.ts";
import { errorText } from "../shared/notify.ts";
import { GrammyMessenger } from "../shared/telegram.ts";
import { DeepgramTranscriber } from "../stations/02-transcribe/deepgram.ts";

type SmokeCheck = { name: string; needs: string[]; skip?: string; run: () => Promise<string> };

const env = process.env;
const R2_VARS = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"];
const CLAUDE_VARS = ["ANTHROPIC_API_KEY", "STORY_BRAIN_MODEL"];
const bucket = env.R2_BUCKET || "divine-union";

const r2 = () =>
  new R2BlobStore({
    accountId: env.R2_ACCOUNT_ID ?? "",
    accessKeyId: env.R2_ACCESS_KEY_ID ?? "",
    secretAccessKey: env.R2_SECRET_ACCESS_KEY ?? "",
    bucket,
  });

// Attended and tiny, so these call the runner directly, without the cost
// log. The caps are still required by AgentRequest.
const askClaude: AskClaude = async (prompt, jsonSchema, caps) => {
  const res = await new SdkAgentRunner().run({
    purpose: "check",
    sourceId: null,
    model: env.STORY_BRAIN_MODEL ?? "",
    systemPrompt: "You are a smoke test. Follow the instructions exactly.",
    prompt,
    jsonSchema,
    ...caps,
  });
  if (res.outcome !== "success") throw new Error(`run ended with ${res.outcome}`);
  return res;
};

const CHECKS: SmokeCheck[] = [
  {
    name: "telegram",
    needs: ["DU_TELEGRAM_BOT_TOKEN", "DU_TELEGRAM_OWNER_CHAT_ID"],
    // In big-file mode the bot lives on the app's own Bot API server. Any call
    // to the cloud server would log it back in there and could swallow messages.
    skip: env.DU_TELEGRAM_API_ID
      ? "big-file mode is on, and a cloud call would pull the bot off its own server. Send /check in Telegram instead."
      : undefined,
    run: async () => {
      const bot = new Bot(env.DU_TELEGRAM_BOT_TOKEN ?? "");
      const messenger = new GrammyMessenger(bot.api, Number(env.DU_TELEGRAM_OWNER_CHAT_ID));
      await messenger.send("Smoke test: the bot can reach you.");
      return "sent you a message";
    },
  },
  { name: "r2", needs: R2_VARS, run: () => r2Check(r2(), bucket).run() },
  {
    name: "deepgram",
    needs: ["DEEPGRAM_API_KEY", ...R2_VARS],
    run: () => deepgramCheck(r2(), new DeepgramTranscriber(env.DEEPGRAM_API_KEY ?? "", env.DEEPGRAM_MODEL || "nova-3")).run(),
  },
  { name: "claude", needs: CLAUDE_VARS, run: () => claudeCheck(askClaude).run() },
  { name: "claude-brief-schema", needs: CLAUDE_VARS, run: () => briefSchemaCheck(askClaude).run() },
];

let failed = false;
for (const check of CHECKS) {
  const missing = check.needs.filter((name) => !env[name]);
  if (missing.length) {
    console.log(`SKIP  ${check.name}: set ${missing.join(", ")}`);
    continue;
  }
  if (check.skip) {
    console.log(`SKIP  ${check.name}: ${check.skip}`);
    continue;
  }
  try {
    console.log(`PASS  ${check.name}: ${await check.run()}`);
  } catch (err) {
    failed = true;
    console.log(`FAIL  ${check.name}: ${errorText(err)}`);
  }
}
process.exit(failed ? 1 : 0);
```

Apply this diff to `shared/agent.ts`:

```diff
@@ -16,7 +16,8 @@ export type AgentOutcome =
   | "timed_out";
 
 export type AgentRequest = {
-  purpose: "story_brain" | "redo";
+  /** "check" is /check's tiny test calls. */
+  purpose: "story_brain" | "redo" | "check";
   sourceId: string | null;
   model: string;
   systemPrompt: string;
```

Create `shared/checks.ts`:

```ts
// One live call to each outside service, so a wrong key shows up before
// anything is built on top of it. `pnpm smoke` runs these from a laptop;
// `/check` runs them from inside the deployed app.
import { Readable } from "node:stream";
import type { DriveClient } from "../stations/01-capture/drive.ts";
import type { BlobStore } from "./blob.ts";
import { ModelOutput, modelOutputJsonSchema } from "./contract.ts";
import { errorText } from "./notify.ts";

/** Resolves with a line saying what worked, or throws saying what didn't. */
export type Check = { name: string; run: () => Promise<string> };
export type CheckResult = { name: string; ok: boolean; detail: string };

/** Structured output from Claude, with the caps every call must carry. */
export type AskClaude = (
  prompt: string,
  jsonSchema: Record<string, unknown>,
  caps: { maxTurns: number; maxBudgetUsd: number },
) => Promise<{ output: unknown; costUsd: number }>;

/** Rejects if the promise hasn't settled within ms. The timer never keeps the process alive. */
function withDeadline<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer within ${ms / 1000} s`)), ms);
    timer.unref();
  });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

/** Runs every check in order, each within perCheckMs. One failing never stops the rest. */
export async function runChecks(checks: Check[], perCheckMs = 3 * 60_000): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  for (const check of checks) {
    try {
      results.push({ name: check.name, ok: true, detail: await withDeadline(check.run(), perCheckMs) });
    } catch (err) {
      results.push({ name: check.name, ok: false, detail: errorText(err) });
    }
  }
  return results;
}

/** Silence as a 16 kHz, 16-bit mono WAV. */
export function silentWav(seconds: number): Buffer {
  const rate = 16_000;
  const size = seconds * rate * 2;
  const b = Buffer.alloc(44 + size);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + size, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(size, 40);
  return b;
}

export function r2Check(store: BlobStore, bucket: string, fetchFn: typeof fetch = fetch): Check {
  return {
    name: "r2",
    run: async () => {
      const key = `smoke/${Date.now()}`;
      await store.put(`${key}.txt`, "put", "text/plain");
      await store.putStream(`${key}-stream.txt`, Readable.from([Buffer.from("stream")]), "text/plain");
      const viaUrl = await (await fetchFn(await store.presignGet(`${key}.txt`, 300))).text();
      const direct = (await store.get(`${key}-stream.txt`)).toString();
      if (viaUrl !== "put" || direct !== "stream") throw new Error(`read back "${viaUrl}" and "${direct}"`);
      return `put, streamed put, presigned read, and get all work on ${bucket} (test files under smoke/)`;
    },
  };
}

export function deepgramCheck(store: BlobStore, deepgram: { transcribeUrl(url: string): Promise<{ duration_sec: number }> }): Check {
  return {
    name: "deepgram",
    run: async () => {
      const key = `smoke/${Date.now()}.wav`;
      await store.put(key, silentWav(2), "audio/wav");
      const t = await deepgram.transcribeUrl(await store.presignGet(key, 600));
      return `transcribed ${t.duration_sec.toFixed(1)} s of silence from a presigned R2 link`;
    },
  };
}

export function claudeCheck(ask: AskClaude): Check {
  return {
    name: "claude",
    run: async () => {
      const schema = { type: "object", properties: { ok: { type: "boolean" } }, required: ["ok"], additionalProperties: false };
      const res = await ask("Return ok: true.", schema, { maxTurns: 3, maxBudgetUsd: 0.25 });
      if ((res.output as { ok?: unknown } | null)?.ok !== true) throw new Error(`unexpected output ${JSON.stringify(res.output)}`);
      return `structured output works ($${res.costUsd.toFixed(3)})`;
    },
  };
}

/** Sends the real brief schema, so a keyword the API rejects shows up now, not on the first upload. */
export function briefSchemaCheck(ask: AskClaude): Check {
  return {
    name: "claude-brief-schema",
    run: async () => {
      const res = await ask(
        "A text-only idea came in: 'The aura needs a passport.' Return a brief with gold [], clips [], longform null, canon_updates [], arcs_touched ['aura-tax'], and one shoot gap for arc 'aura-tax' at priority 1.",
        modelOutputJsonSchema(),
        { maxTurns: 4, maxBudgetUsd: 0.5 },
      );
      const parsed = ModelOutput.safeParse(res.output);
      if (!parsed.success) throw new Error(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
      return `the real brief schema is accepted ($${res.costUsd.toFixed(3)})`;
    },
  };
}

export function driveCheck(drive: DriveClient, folderId: string): Check {
  return {
    name: "drive",
    run: async () => {
      await drive.checkFolder(folderId);
      return "the folder is shared and readable";
    },
  };
}
```


**Step 4: Run the tests and the typecheck**

Run: `pnpm test tests/unit/checks.test.ts tests/unit/commands.test.ts tests/unit/smoke.test.ts && pnpm typecheck`

Expected: `Test Files  3 passed (3)` and `Tests  16 passed (16)`, then no typecheck output.

**Step 5: Run the full suite**

Run: `pnpm test`

Expected: `Test Files  45 passed (45)` and `Tests  214 passed (214)`.

**Step 6: Commit**

```bash
git add app/commands.ts app/context.ts app/main.ts scripts/smoke.ts shared/agent.ts shared/checks.ts tests/helpers/app.ts tests/unit/checks.test.ts tests/unit/commands.test.ts tests/unit/smoke.test.ts
git commit -m "feat(app): /check runs one live call to each service from Telegram; smoke shares the checks"
```

### Task 9: Build Telegram's Bot API server into the image

**Goal:** The Dockerfile compiles `telegram-bot-api` from Telegram's source at a pinned commit and copies the stripped binary into the service image.

**Notes:**

- Pinned to commit `e3e9dd8e5b3d7ab8537cd5a10dc31d5ffa8f82d1` (Bot API 10.3). This exact stage's commands built the binary on Ubuntu 24.04 in 25.5 minutes with 4 jobs.
- At most 4 compile jobs: the largest file alone needs 2.6 GB. If Railway's builder runs out of memory, use `-j2`.
- The runtime image adds `libssl3` and `zlib1g`, the two libraries the binary needs beyond what Node's image has.

**Files:**

- Modify: `Dockerfile`

**Step 1: Make the change**

Apply this diff to `Dockerfile`:

```diff
@@ -9,10 +9,25 @@ RUN git clone --depth 1 --branch v1.7.6 https://github.com/ggml-org/whisper.cpp
  && cmake --build /whisper/build --config Release -j --target whisper-cli \
  && sh /whisper/models/download-ggml-model.sh base.en /models
 
-# Stage 2: the service.
+# Stage 2: Telegram's own Bot API server, for big-file mode (files up to 2 GB
+# instead of 20 MB). Built from Telegram's source at a pinned commit (Bot API
+# 10.3). The first build takes about 25 minutes on 4 cores; later deploys reuse
+# the cached layer. At most 4 compile jobs: the largest file alone needs 2.6 GB.
+FROM debian:bookworm-slim AS botapi
+RUN apt-get update \
+ && apt-get install -y --no-install-recommends build-essential cmake git gperf zlib1g-dev libssl-dev ca-certificates \
+ && rm -rf /var/lib/apt/lists/*
+RUN git clone https://github.com/tdlib/telegram-bot-api /botapi \
+ && git -C /botapi checkout e3e9dd8e5b3d7ab8537cd5a10dc31d5ffa8f82d1 \
+ && git -C /botapi submodule update --init --recursive --depth 1 \
+ && cmake -S /botapi -B /botapi/build -DCMAKE_BUILD_TYPE=Release \
+ && cmake --build /botapi/build --target telegram-bot-api -j"$(( $(nproc) < 4 ? $(nproc) : 4 ))" \
+ && strip /botapi/build/telegram-bot-api
+
+# Stage 3: the service.
 FROM node:22-bookworm-slim
 RUN apt-get update \
- && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
+ && apt-get install -y --no-install-recommends ffmpeg ca-certificates libssl3 zlib1g \
  && rm -rf /var/lib/apt/lists/*
 ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NODE_ENV=production \
     WHISPER_BIN=/usr/local/bin/whisper-cli WHISPER_MODEL=/models/ggml-base.en.bin
@@ -22,6 +37,7 @@ COPY package.json pnpm-lock.yaml ./
 RUN pnpm install --frozen-lockfile --prod
 COPY --from=whisper /whisper/build/bin/whisper-cli /usr/local/bin/whisper-cli
 COPY --from=whisper /models/ggml-base.en.bin /models/ggml-base.en.bin
+COPY --from=botapi /botapi/build/telegram-bot-api /usr/local/bin/telegram-bot-api
 COPY . .
 # Node 22 runs the TypeScript sources directly; there is no build step.
 CMD ["node", "app/main.ts"]
```


**Step 2: Check it**

If a Docker daemon is available, run `docker build -t du-check .` and expect it to finish, then `docker run --rm --entrypoint telegram-bot-api du-check --version` to print `Bot API 10.3`. Without one, the first Railway build is the check.

**Step 3: Run the full suite**

Run: `pnpm test`

Expected: `Test Files  45 passed (45)` and `Tests  214 passed (214)`.

**Step 4: Commit**

```bash
git add Dockerfile
git commit -m "build: compile Telegram's Bot API server into the image"
```

### Task 10: Docs: PLAN.md, CLAUDE.md, and .env.example

**Goal:** The spec, the project guide, and the env template describe big-file mode, the partner, `/check`, and the optional Drive door.

**Notes:**

- `PLAN.md` keeps a note where it changed "Drive is the big-file door", pointing at this plan.

**Files:**

- Modify: `.env.example`
- Modify: `CLAUDE.md`
- Modify: `PLAN.md`

**Step 1: Make the change**

Apply this diff to `.env.example`:

```diff
@@ -8,6 +8,17 @@ R2_SECRET_ACCESS_KEY=
 R2_BUCKET=divine-union
 DU_TELEGRAM_BOT_TOKEN=
 DU_TELEGRAM_OWNER_CHAT_ID=
+# Optional: others allowed to send material (Rye's partner), as numeric
+# Telegram user IDs, comma-separated. The bot tells Rye a newcomer's ID.
+DU_TELEGRAM_SENDER_IDS=
+# Optional big-file mode (files up to 2 GB): api_id and api_hash from
+# my.telegram.org. It runs the telegram-bot-api binary, which the Dockerfile
+# builds, so leave these unset locally. Once the production bot runs in
+# big-file mode, never use its token anywhere else: one call to Telegram's
+# cloud server would pull it off its own server.
+DU_TELEGRAM_API_ID=
+DU_TELEGRAM_API_HASH=
+# Optional second door, the Drive folder: set both or neither.
 GOOGLE_SERVICE_ACCOUNT_JSON=
 DIVINE_UNION_DRIVE_FOLDER_ID=
 DEEPGRAM_API_KEY=
```

Apply this diff to `CLAUDE.md`:

````diff
@@ -40,14 +40,15 @@ import anything from outside it.
 ## Stack
 
 TypeScript, Node 22 (fnm), Railway service + MySQL, Drizzle ORM, Cloudflare
-R2, grammY, Google Drive API, Deepgram, Claude Agent SDK, Upload-Post API
-(v2), OpusClip API (v2), ffmpeg (fallback).
+R2, grammY with Telegram's own Bot API server (big-file mode), Google Drive
+API (optional door), Deepgram, Claude Agent SDK, Upload-Post API (v2),
+OpusClip API (v2), ffmpeg (fallback).
 
 ## Layout
 
 ```
 stations/
-  01-capture/    telegram bot + drive poller -> uploads table + R2 inbox
+  01-capture/    telegram bot (+ optional drive poller) -> uploads table + R2 inbox
   02-transcribe/ deepgram + whisper fallback
   03-story-brain/ agent sdk run -> brief.json
   04-cut/        opusclip (v2), ffmpeg fallback
@@ -98,10 +99,14 @@ pnpm canon:merge      fold approved canon-inbox items into docs/canon.md
 pnpm smoke            one live call to each outside service (keys in .env)
 ```
 
+In Telegram, `/check` runs the same live checks from inside the deployed app.
+Once the production bot runs in big-file mode, never use its token anywhere
+but Railway: a call to Telegram's cloud server pulls it off its own server.
+
 ## Human handoff
 
 Rye does anything needing Railway, Cloudflare, Google Cloud, Telegram
-BotFather, platform logins, or env vars. End every session summary with a
+BotFather, my.telegram.org, platform logins, or env vars. End every session summary with a
 Handoff Breakdown table: YOU / CLAUDE CODE / WAITING ON YOU. See
 `PLAN.md` for the pattern.
````

Apply this diff to `PLAN.md`:

```diff
@@ -6,8 +6,9 @@
 > bite-sized TDD tasks, then `executing-plans` in a fresh session. Gate the
 > plan with `/plan-ceo-review` before executing.
 
-**Goal:** Rye records raw material on his phone and sends it through one of
-two doors (Telegram bot or Google Drive folder). Everything after that is
+**Goal:** Rye records raw material on a phone and sends it to the Telegram
+bot, and so can Rye's partner. A Google Drive folder is an optional second
+door. Everything after that is
 automated: transcription, storyline extraction, packaging, cuts, a weekly
 review card on Telegram, scheduled publishing, in-character community
 replies, and an analytics loop that makes the system funnier over time.
@@ -39,7 +40,7 @@ shoot, the shoot feeds cuts, cuts feed data.
 | When | What | Who |
 |------|------|-----|
 | Sunday 8am | **Shoot sheet** lands on Telegram: what to record this week, driven by arcs, gaps, and `what-works.md` | System |
-| Any day | **Capture**: Rye sends video, voice memo, or text via Telegram or Drive | Rye |
+| Any day | **Capture**: Rye or Rye's partner sends video, voice memo, or text via Telegram (or the optional Drive folder) | Rye, partner |
 | On upload | **Transcribe, story brain, cut, package** run automatically | System |
 | Saturday 9am | **Review reel**: one Telegram message per cut with Approve / Redo / Kill | Rye, 15 min |
 | All week | **Publish, reply, measure** on schedule, unattended | System |
@@ -53,7 +54,9 @@ batch and sends the review card immediately.
 
 ### Station 1: Capture (two ears, one mouth)
 
-**Drive ear.** Poll the folder `DIVINE_UNION_DRIVE_FOLDER_ID` every 15
+**Drive ear (optional).** Runs only when `GOOGLE_SERVICE_ACCOUNT_JSON` and
+`DIVINE_UNION_DRIVE_FOLDER_ID` are both set. Poll the folder
+`DIVINE_UNION_DRIVE_FOLDER_ID` every 15
 minutes (Drive `changes.list` with a stored page token; push notifications
 are a v2 nicety). Any new file with `video/*`, `audio/*`, or `text/*` mime
 type is copied to R2 at `inbox/{source_id}/{original_filename}`.
@@ -66,9 +69,22 @@ type is copied to R2 at `inbox/{source_id}/{original_filename}`.
 - commands: `/rush`, `/status`, `/canon <text>` (appends to canon inbox),
   `/kill <source_id>`
 
-Files over Telegram's bot download limit (20 MB via getFile) trigger a reply
-telling Rye to use the Drive folder for that one. Do not try to work around
-this; Drive is the big-file door.
+**Big files (big-file mode).** Telegram's cloud Bot API lets a bot fetch
+only 20 MB. With `DU_TELEGRAM_API_ID` and `DU_TELEGRAM_API_HASH` set, the
+app runs Telegram's own Bot API server next to itself in `--local` mode, so
+the bot takes anything Telegram does (2 GB a file). With a Railway volume
+attached, that server keeps its login and message queue on the volume, so
+deploys and restarts lose nothing. Without big-file mode, a file over 20 MB
+gets a reply pointing at the Drive folder, or at big-file mode when there is
+no folder. (Changed 2026-09-28: Drive used to be the only big-file door; see
+`docs/plans/2026-09-28-telegram-inbox-and-railway.md`.)
+
+**Who can send.** Rye's chat, plus the numeric Telegram user IDs in
+`DU_TELEGRAM_SENDER_IDS` (Rye's partner). A partner's material gets a
+one-line receipt in their chat, and a partner's plain text is always a
+standalone idea. Rye gets every ack and card, and only Rye runs commands.
+Anyone else is ignored, and Rye is told their name and ID so they can be
+added: once a day per person, at most five people a day.
 
 **One mouth.** Both ears write a row to `uploads`:
 
@@ -297,6 +313,14 @@ runtime. Do not bake their contents into code or prompts.
    message.
 9. Kill a story-brain run mid-flight: the budget cap stops it under $2 and
    Telegram receives a failure notice with the `source_id`.
+10. In big-file mode, send a 400 MB video to the bot as a file. Within 5
+    seconds: ack. Within 20 minutes: briefed, and the server's local copy
+    is deleted once the video is in R2.
+11. Rye's partner (in `DU_TELEGRAM_SENDER_IDS`) sends a video: the partner
+    gets a receipt, Rye's ack names them, and it is briefed. The partner's
+    plain text becomes an idea, never a note on Rye's upload; the partner
+    can't run commands. A message from anyone else stores nothing and tells
+    Rye the sender's ID once.
 
 ---
 
@@ -306,7 +330,10 @@ runtime. Do not bake their contents into code or prompts.
 DATABASE_URL
 R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET=divine-union
 DU_TELEGRAM_BOT_TOKEN, DU_TELEGRAM_OWNER_CHAT_ID
-GOOGLE_SERVICE_ACCOUNT_JSON (base64), DIVINE_UNION_DRIVE_FOLDER_ID
+DU_TELEGRAM_API_ID, DU_TELEGRAM_API_HASH   (big-file mode; from my.telegram.org)
+DU_TELEGRAM_SENDER_IDS   (optional: the partner's numeric Telegram ID)
+RAILWAY_VOLUME_MOUNT_PATH   (set by Railway when a volume is attached; big-file mode keeps the server's login there)
+GOOGLE_SERVICE_ACCOUNT_JSON (base64), DIVINE_UNION_DRIVE_FOLDER_ID   (optional pair)
 DEEPGRAM_API_KEY
 ANTHROPIC_API_KEY
 STORY_BRAIN_MODEL, STORY_BRAIN_MODEL_LONG   (current Sonnet / current Opus)
@@ -335,7 +362,9 @@ OPUSCLIP_API_KEY
 | H1 | Create new Telegram bot via BotFather, save token, and note your numeric Telegram chat ID for `DU_TELEGRAM_OWNER_CHAT_ID` | Needs your Telegram account | BotFather → `/newbot` |
 | H2 | Create the Railway project `divine-union-studio` with MySQL, deploying from the `rye-cordon-website` repo with Root Directory `/divine-union-studio` | Railway login | Railway dashboard |
 | H3 | Create R2 bucket `divine-union` and API token | Cloudflare login | Cloudflare → R2 |
-| H4 | Create a Google Cloud service account, enable Drive API, share the Drive folder with the service account email | Google login | console.cloud.google.com |
+| H4 | (Optional, only for the Drive door) Create a Google Cloud service account, enable Drive API, share the Drive folder with the service account email | Google login | console.cloud.google.com |
+| H12 | Create a Telegram API app for big-file mode and copy its api_id and api_hash | Needs your Telegram account | my.telegram.org → API development tools |
+| H15 | Have your partner message the bot once; add the ID the bot reports to `DU_TELEGRAM_SENDER_IDS` | Needs your partner's Telegram | Telegram, then Railway → Variables |
 | H5 | Create platform accounts (YouTube channel, TikTok, Instagram Business/Creator), put "a comedy ministry" in every bio (the guard that checks it arrives in v2) | Platform logins, identity | Each platform |
 | H6 | (v2) Sign up for Upload-Post on the Basic plan or higher (the free plan excludes TikTok), connect the three accounts (grant TikTok profile analytics, which the bio guard reads), copy API key and profile name | Platform OAuth flows, billing | upload-post.com |
 | H7 | Sign up for Deepgram, copy API key | Billing | deepgram.com |
@@ -363,7 +392,7 @@ OPUSCLIP_API_KEY
 
 ### WAITING ON YOU before Claude Code can proceed
 
-- H1 to H4, H7, H8, and H11 (all v1 env vars). Claude Code can scaffold and
-  write tests against mocks, but nothing runs end to end until the keys
-  exist.
+- H1 to H3, H7, H8, H11, and H12 (all v1 env vars; H4 only if you want the
+  Drive door). Claude Code can scaffold and write tests against mocks, but
+  nothing runs end to end until the keys exist.
 - H10 for the story brain to produce useful output rather than placeholders.
```


**Step 2: Check the wording**

Run: `git diff -U0 | grep '^+' | grep -c $'\xe2\x80\x94'`

Expected: `0`. No em-dashes in anything Rye reads.

**Step 3: Run the full suite**

Run: `pnpm test`

Expected: `Test Files  45 passed (45)` and `Tests  214 passed (214)`.

**Step 4: Commit**

```bash
git add .env.example CLAUDE.md PLAN.md
git commit -m "docs: big-file mode, the partner, the optional Drive door"
```

## After Task 10: set up Railway from a phone (Rye)

Everything here works in a phone browser. It replaces the v1 plan's laptop steps (`pnpm smoke` from `.env`, `pnpm brain:dry` against the production database): `/check` covers the first, and the first real video covers the second.

**Before Railway: the keys.** Collect these first (details in the handoff table at the end). Each goes into Railway, never into a chat.

1. **Telegram bot token:** message @BotFather, send `/newbot`, copy the token. Then open your new bot and tap Start.
2. **Your Telegram ID:** message @userinfobot; it replies with your numeric ID.
3. **Big-file keys:** my.telegram.org, sign in with your phone number (Telegram sends the code to the Telegram app), then API development tools. App title `Divine Union Studio`, short name `divineunion`, platform Other, URL blank. Copy `api_id` and `api_hash`. If the page only says "ERROR", turn off any VPN or ad blocker and try again.
4. **R2:** in Cloudflare, R2, create the bucket `divine-union`. Then Manage R2 API Tokens, Create API token, Object Read & Write, applied to that bucket only. Copy the access key ID and secret; the account ID is on the R2 overview page.
5. **Deepgram:** console.deepgram.com, API Keys, Create.
6. **Anthropic:** console.anthropic.com, API Keys, Create. Set a monthly spend limit under Settings, Limits.

**Railway.** A new project, separate from any other (CLAUDE.md: nothing shared with ReGen Civics).

1. On the dashboard's home page: New Project, Deploy from GitHub repo, `rye-cordon-website`. Name the project `divine-union-studio`. Railway starts a build of the whole repo right away, from its root; that one fails or builds the website. Ignore it.
2. Open the new service, then Settings:
   - Source, Branch: `claude/divine-union-starter-kit-xc4lb4` until PR #2 is merged, then `main`
   - Root Directory: `/divine-union-studio`
   - Config file (config as code): `/divine-union-studio/railway.json`
   - Watch paths: `/divine-union-studio/**`
   - Keep one replica: long polling and the schedules assume a single process.
3. In the project: Create, Database, MySQL.
4. In the project: Create, Volume. Attach it to the app service with mount path `/data`. Telegram's server keeps its login and message queue there, so deploys and restarts lose nothing (D8). Railway sets `RAILWAY_VOLUME_MOUNT_PATH` for the app by itself.
5. Back on the app service: Variables, Raw Editor. Paste this and fill in each value:

   ```
   DATABASE_URL=${{MySQL.MYSQL_URL}}
   RAILWAY_DEPLOYMENT_DRAINING_SECONDS=120
   DU_TELEGRAM_BOT_TOKEN=
   DU_TELEGRAM_OWNER_CHAT_ID=
   DU_TELEGRAM_API_ID=
   DU_TELEGRAM_API_HASH=
   R2_ACCOUNT_ID=
   R2_ACCESS_KEY_ID=
   R2_SECRET_ACCESS_KEY=
   DEEPGRAM_API_KEY=
   ANTHROPIC_API_KEY=
   STORY_BRAIN_MODEL=
   STORY_BRAIN_MODEL_LONG=
   ```

   The two model variables take the current Sonnet and Opus model IDs from Anthropic's models page. Every other variable has a default (see `PLAN.md` section 7), and a variable left blank counts as unset.
6. Railway holds all of these as staged changes: tap Deploy to apply them. The first build takes about half an hour, most of it compiling Telegram's Bot API server; later builds reuse that layer.
7. In the service's Deployments, open the logs. Expected: `Divine Union Studio listening as @<your bot> (big-file mode, login kept on the volume)`. The app applies migrations at boot, so a database problem shows up before that line. If the logs say `Telegram's Bot API server won't run the bot: Unauthorized: invalid api-id/api-hash`, copy the two values from my.telegram.org again. The bot has not left Telegram's cloud server in that case, so nothing else needs undoing.
8. Optional hygiene: in @BotFather, `/setjoingroups`, Disable, so nobody can add the bot to a group.
9. Your partner: they open the bot, tap Start, and send any message. You get `<name> messaged the bot. Their Telegram ID is <id>. ...`. Add `DU_TELEGRAM_SENDER_IDS=<id>` in Variables, then tap Deploy.

If the build fails in the `botapi` stage with an out-of-memory error, change `-j"$(( $(nproc) < 4 ? $(nproc) : 4 ))"` in the Dockerfile to `-j2` and push. If Railway stops the build for taking too long, tell Claude Code: the fix is a prebuilt binary instead of compiling on every cache miss. If it fails in the `whisper` stage, see the notes on Task 22 of the v1 plan.

## First live test (Rye, with Claude Code reading along)

Each step names the acceptance test it covers.

1. Send `/status`. Expected: `No uploads yet.` and `Claude today: $0.00 of $10.00`.
2. Send `/check`. Expected: `Checking every service...`, then `All good.` and five PASS lines: telegram (big-file mode), r2, deepgram, claude, claude-brief-schema. A FAIL line names the service and the error; fix that variable in Railway and send `/check` again.
3. Send a 30-second video the normal way. Expected: `Got it. #1 (...). Transcribing.` within 5 seconds, then `#1 briefed: N cards...` within 5 minutes (test 1, live).
4. Send a long video as a file: paperclip, File, then pick it from Photos or Videos. Expected: the ack within 5 seconds of the upload finishing, then the brief within 20 minutes (test 10, live).
5. Send that same file again. Expected: `Already have that: #2.` and nothing else.
6. Your partner sends a video. Expected: they get `Got it. #3. Rye gets the cards.`; you get `Got it. #3 (...) from <name>. Transcribing.` (test 11, live).
7. Send `/rush 1`, then tap Approve on a card. Expected: the copy-ready messages (tests 6 and 7, live).
8. Send `/idea The aura needs a passport.` Expected: an ack, then `#4 briefed: no clips, N shoot gaps saved.` (test 4, live).
9. Send `/status` again and compare the Claude line with the Anthropic console.
10. Deploy check: send a video, and while its brief runs, push a docs-only commit. Send a text while the old deployment is draining and another once the new one is up. Expected: both texts are acked, the old deployment's logs show `SIGTERM: finishing running work, then exiting.`, and no `Failed:` message arrives.

## Known limits

- **Telegram's own cap.** Telegram carries files up to 2 GB (4 GB with Premium). An iPhone records about 30 minutes of 1080p video, or 12 minutes of 4K, in 2 GB. Record long takes in 1080p, or split them.
- **Send as a file.** A video sent the normal way is compressed by Telegram. Paperclip, then File, keeps the original.
- **Without the volume.** Deploys then overlap for a few seconds, each deployment with its own server and its own fresh login. The old one keeps taking messages until its work is done and then hands the bot over (D9), so the window is small but not zero, and a crash can't hand anything over. Attach the volume.
- **The production token lives on Railway only.** Once big-file mode has run, don't use the production bot's token anywhere else, not even `pnpm dev`: one call to Telegram's cloud server logs the bot back in there, and messages can go missing. Use the dev bot locally. If it happens anyway, delete the `telegram_cloud_logout:<bot id>` row from `app_state` and redeploy; the next start logs the bot out of the cloud server again.
- **Downloads that fail.** A capture that fails leaves its downloaded file on the container's disk until the next deploy. Hobby's disk has room for many 2 GB files.

## Plan review

`/plan-ceo-review` isn't installed, so a separate reviewer read the draft plan, its reference code, and the Bot API server's C++ source, and probed the built binary. It reported 12 findings. Every one below was applied, then the suite and the task-by-task replay ran again.

| # | Finding | What changed | Task |
|---|---|---|---|
| 1 | High: Node's fetch gives up on a reply after 5 minutes and the server drops idle connections after 500 s, so a slow 2 GB download failed | `getFile` asks again every 4 minutes for up to 25; each ask joins the same download (D11) | 6 |
| 2 | High: logging out only after the drain lost messages Telegram sent the old server meanwhile | Big-file mode polls until the work is done (D9), and with a volume the login survives deploys and nothing is logged out (D8) | 1, 5, 7 |
| 3 | High: the phone steps deployed the default branch from the repo root, which has no app | Source branch, root directory, and config file set explicitly; the first root build is expected to fail | Railway steps |
| 4 | Medium: a wrong api_id logged the bot out of the cloud and left it on neither server; a switch back and forth skipped the logout | `getMe` on the local server first; the record is per bot and cleared by any cloud-mode start (D7) | 4, 7 |
| 5 | Medium: `/check` blocked every other message for up to a minute, or 15 on a stuck Claude call | Checks run in the background, 3 minutes each, Claude calls cut off at 2 (D10) | 8 |
| 6 | Medium: a blank `DU_TELEGRAM_OWNER_CHAT_ID` loaded as 0 | Every blank variable counts as unset; the owner ID must be positive | 1 |
| 7 | Medium-low: strangers could flood Rye's chat and stall acks | Five people a day at most, one line after that, never awaited (D6) | 3 |
| 8 | Low-medium: the server names folders after the bot token, which could reach error messages | File errors name only the file | 6 |
| 9 | Low: Rye's plain text can become a note on the partner's upload | Kept on purpose and written down (D5) | none |
| 10 | Low: a hung logout could leave the server running; a give-up exit skipped the lease release; Ctrl-C in the boot check signals the stand-in directly | Logout capped at 5 s with the stop in `finally`; give-up exits 1, after the normal shutdown once the app is up; the step uses `kill -TERM` | 7 |
| 11 | Low: staged variable changes need a tap on Deploy; the memory setting is a cap, not a reservation; build time and compiler differ from the verification build | Steps say "tap Deploy", the memory step is gone, and both caveats are under "What was not verified" | Railway steps |
| 12 | Nits: a pronoun in PLAN.md's goal line; the worst-case shutdown exactly hit the watchdog | Reworded; the server release is now capped at 8 s (113 s in all, inside 115) | 7, 10 |

## Handoff Breakdown: Who Does What

### YOU (Rye): things only you can do

| # | Task | Where | Gives you |
|---|---|---|---|
| H1 | Create the bot and tap Start in it | Telegram, @BotFather, `/newbot` | `DU_TELEGRAM_BOT_TOKEN` |
| H1b | Get your numeric Telegram ID | Telegram, @userinfobot | `DU_TELEGRAM_OWNER_CHAT_ID` |
| H12 | Create a Telegram API app for big-file mode | my.telegram.org, API development tools | `DU_TELEGRAM_API_ID`, `DU_TELEGRAM_API_HASH` |
| H3 | R2 bucket `divine-union` and a token with Object Read & Write on it only | Cloudflare, R2 | `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` |
| H7 | A Deepgram API key | console.deepgram.com, API Keys | `DEEPGRAM_API_KEY` |
| H11 | An Anthropic API key for this project only, with a monthly spend limit | console.anthropic.com | `ANTHROPIC_API_KEY` |
| H2 | The Railway project, MySQL, the volume, and service settings (Railway steps 1 to 4 above) | railway.com | `DATABASE_URL` as `${{MySQL.MYSQL_URL}}` |
| H8 | Paste the variables and tap Deploy (Railway steps 5 to 7) | Railway, the service, Variables, Raw Editor | |
| H15 | Have your partner message the bot, then add the ID it reports | Telegram, then Railway Variables | `DU_TELEGRAM_SENDER_IDS` |
| H9 | The first live test above | Telegram | |
| H4 | Optional: only if you want the Drive folder as a second door | console.cloud.google.com (see the v1 plan's H4) | `GOOGLE_SERVICE_ACCOUNT_JSON`, `DIVINE_UNION_DRIVE_FOLDER_ID` |
| H10 | Fill in the character titles and your partner's character in `docs/canon.md`, the open questions in `docs/voice.md`, and real rows in `docs/real-offers.md` | The repo | Output worth reading instead of placeholders |

### CLAUDE CODE: can be done without you

| # | Task | Status |
|---|---|---|
| C1 | Tasks 0 to 10 of this plan, on the PR #2 branch, with executing-plans | Ready now |
| C2 | Read `/check` results and deploy logs with you during H9, and fix whatever fails | At H9 |

### WAITING ON YOU before Claude Code can proceed

- Nothing blocks Tasks 0 to 10. Every test runs offline.
- H1, H1b, H3, H7, H11, and H12 before the first deploy. H2 and H8 to deploy.
- H15 before your partner can send.
- H10 before the story brain's output is worth reading.
