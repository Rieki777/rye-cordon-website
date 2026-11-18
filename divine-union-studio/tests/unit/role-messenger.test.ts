// WP 0.5: worker and render send through a bare Api that never polls, and
// never touch Telegram's cloud server while the bot lives on its own server.
// The route follows the bot: big-file mode is read from the database before
// sends (cached about 30 s), so a mode switch on the api is followed without
// a restart.
import { expect, test } from "vitest";
import { RoutedMessenger, TelegramRouteRefused, bigFileInDb } from "../../app/roles.ts";
import { BotApiServer, botIdOf, forgetCloudLogout, moveToLocalServer } from "../../shared/bot-api-server.ts";
import { BIG_FILE_UPLOAD_BYTES, CLOUD_UPLOAD_BYTES } from "../../shared/telegram.ts";
import { createTestDb } from "../helpers/db.ts";

const API_ROOT = "http://studio-api.railway.internal:8081";
const CLOUD = "https://api.telegram.org";

/** A Telegram stand-in: records every URL, answers every call with message 77. */
function telegram() {
  const calls: string[] = [];
  const fetchFn = (async (url: string | URL) => {
    calls.push(String(url));
    return new Response(JSON.stringify({ ok: true, result: { message_id: 77, date: 0, chat: { id: 4242, type: "private" } } }), {
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  return { calls, fetchFn };
}

/** A messenger whose big-file flag and clock the test controls. */
function routed(opts: { apiRoot: string | null; bigFile: boolean; staticBigFile?: boolean }) {
  const tg = telegram();
  const state = { bigFile: opts.bigFile, now: 0, checks: 0, dbDown: false };
  const warnings: string[] = [];
  const refusals: unknown[] = [];
  const messenger = new RoutedMessenger("test-token", 4242, {
    apiRoot: opts.apiRoot,
    staticBigFile: opts.staticBigFile ?? false,
    isBigFile: async () => {
      state.checks++;
      if (state.dbDown) throw new Error("db down");
      return state.bigFile;
    },
    now: () => state.now,
    fetchFn: tg.fetchFn,
    warn: (m) => void warnings.push(m),
    reportRefusal: (err) => void refusals.push(err),
  });
  return { messenger, state, warnings, refusals, calls: tg.calls };
}

const sendMessage = (root: string) => `${root}/bottest-token/sendMessage`;

test("cloud mode sends to Telegram's cloud server, with the cloud's upload limit, and never asks for updates", async () => {
  const r = routed({ apiRoot: null, bigFile: false });
  await r.messenger.bootCheck();
  expect(await r.messenger.send("Dead job: cut on X.")).toBe(77);
  expect(r.calls).toEqual([sendMessage(CLOUD)]);
  expect(r.messenger.maxUploadBytes).toBe(CLOUD_UPLOAD_BYTES);
  expect(r.warnings).toEqual([]);
});

test("big-file mode sends through the api's own Bot API server, with the big upload limit", async () => {
  const r = routed({ apiRoot: API_ROOT, bigFile: true });
  await r.messenger.bootCheck();
  expect(await r.messenger.send("#3 ready")).toBe(77);
  expect(r.calls).toEqual([sendMessage(API_ROOT)]);
  expect(r.messenger.maxUploadBytes).toBe(BIG_FILE_UPLOAD_BYTES);
});

test("big-file mode without DU_TELEGRAM_API_ROOT refuses to start, whichever way it is known", async () => {
  // The database's record that the bot left the cloud server...
  await expect(routed({ apiRoot: null, bigFile: true }).messenger.bootCheck()).rejects.toThrow(/DU_TELEGRAM_API_ROOT/);
  // ...or the worker has the api's big-file variables.
  await expect(routed({ apiRoot: null, bigFile: false, staticBigFile: true }).messenger.bootCheck()).rejects.toThrow(/big-file mode/);
});

test("an api root on a bot that is on the cloud server is warned about at boot", async () => {
  const r = routed({ apiRoot: API_ROOT, bigFile: false });
  await r.messenger.bootCheck();
  expect(r.warnings).toHaveLength(1);
  expect(r.warnings[0]).toMatch(/DU_TELEGRAM_API_ROOT is set, but the bot is on Telegram's cloud server/);
});

test("the mode is read again after about 30 seconds, not on every send", async () => {
  const r = routed({ apiRoot: API_ROOT, bigFile: true });
  await r.messenger.send("a");
  await r.messenger.send("b");
  expect(r.state.checks).toBe(1);
  r.state.now = 29_000;
  await r.messenger.send("c");
  expect(r.state.checks).toBe(1);
  r.state.now = 31_000;
  await r.messenger.send("d");
  expect(r.state.checks).toBe(2);
});

test("cloud to big-file, with an api root: sends move to the api's server once the cache runs out", async () => {
  const r = routed({ apiRoot: API_ROOT, bigFile: false });
  await r.messenger.send("before");
  r.state.bigFile = true;
  r.state.now = 31_000;
  await r.messenger.send("after");
  expect(r.calls).toEqual([sendMessage(CLOUD), sendMessage(API_ROOT)]);
  expect(r.messenger.maxUploadBytes).toBe(BIG_FILE_UPLOAD_BYTES);
});

test("cloud to big-file, with no api root: the send is refused and reported, and the cloud is never called", async () => {
  const r = routed({ apiRoot: null, bigFile: false });
  await r.messenger.send("before");
  r.state.bigFile = true;
  r.state.now = 31_000;
  await expect(r.messenger.send("after")).rejects.toBeInstanceOf(TelegramRouteRefused);
  await expect(r.messenger.sendVideo({ path: "x.mp4" }, { caption: "card" })).rejects.toBeInstanceOf(TelegramRouteRefused);
  expect(r.calls).toEqual([sendMessage(CLOUD)]);
  expect(r.refusals).toHaveLength(2);
});

test("big-file to cloud, with an api root: sends go to the cloud server, with one warning", async () => {
  const r = routed({ apiRoot: API_ROOT, bigFile: true });
  await r.messenger.send("before");
  r.state.bigFile = false;
  r.state.now = 31_000;
  await r.messenger.send("after 1");
  await r.messenger.send("after 2");
  expect(r.calls).toEqual([sendMessage(API_ROOT), sendMessage(CLOUD), sendMessage(CLOUD)]);
  expect(r.warnings).toHaveLength(1);
  expect(r.messenger.maxUploadBytes).toBe(CLOUD_UPLOAD_BYTES);
});

test("the api's big-file variables on this service pin big-file mode, whatever the database says", async () => {
  const r = routed({ apiRoot: API_ROOT, bigFile: false, staticBigFile: true });
  await r.messenger.send("x");
  expect(r.calls).toEqual([sendMessage(API_ROOT)]);
});

test("a failed mode check keeps the last known route instead of guessing the cloud", async () => {
  const r = routed({ apiRoot: API_ROOT, bigFile: true });
  await r.messenger.send("a");
  r.state.dbDown = true;
  r.state.now = 31_000;
  await r.messenger.send("b");
  expect(r.calls).toEqual([sendMessage(API_ROOT), sendMessage(API_ROOT)]);
});

test("a worker learns big-file mode from the row the api writes, and sees it go when the api returns to the cloud", async () => {
  const { db, drop } = await createTestDb();
  try {
    const token = "123:abc";
    expect(await bigFileInDb(db, token)).toBe(false);
    await moveToLocalServer(db, botIdOf(token), async () => ({}), async () => true);
    expect(await bigFileInDb(db, token)).toBe(true);
    expect(await bigFileInDb(db, "456:other")).toBe(false);
    await forgetCloudLogout(db, botIdOf(token));
    expect(await bigFileInDb(db, token)).toBe(false);
  } finally {
    await drop();
  }
});

test("the api's Bot API server can listen on the private network, and still talks to itself locally", () => {
  const def = new BotApiServer({ apiId: 1, apiHash: "h", port: 18081 });
  expect(def.apiRoot).toBe("http://127.0.0.1:18081");
  const v6 = new BotApiServer({ apiId: 1, apiHash: "h", port: 18081, listen: "::" });
  expect(v6.apiRoot).toBe("http://[::1]:18081");
  const v4 = new BotApiServer({ apiId: 1, apiHash: "h", port: 18081, listen: "0.0.0.0" });
  expect(v4.apiRoot).toBe("http://127.0.0.1:18081");
});
