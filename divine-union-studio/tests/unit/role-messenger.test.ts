// WP 0.5: worker and render send through a bare Api that never polls, and
// never touch Telegram's cloud server while the bot lives on its own server.
import { expect, test } from "vitest";
import { bigFileInDb, sendOnlyMessenger, sendRoute } from "../../app/roles.ts";
import { BotApiServer, botIdOf, moveToLocalServer } from "../../shared/bot-api-server.ts";
import { createTestDb } from "../helpers/db.ts";
import { BIG_FILE_UPLOAD_BYTES, CLOUD_UPLOAD_BYTES } from "../../shared/telegram.ts";
import { telegramConfig, testConfig } from "../helpers/config.ts";

const bigFile = { localServer: { apiId: 1, apiHash: "h", stateDir: null } };

test("cloud mode sends to Telegram's cloud server, with the cloud's upload limit", () => {
  expect(sendRoute(testConfig(), false)).toEqual({ apiRoot: null, maxUploadBytes: CLOUD_UPLOAD_BYTES });
});

test("big-file mode sends through the api's own Bot API server", () => {
  const config = testConfig(telegramConfig({ ...bigFile, apiRoot: "http://studio-api.railway.internal:8081" }));
  expect(sendRoute(config, true)).toEqual({ apiRoot: "http://studio-api.railway.internal:8081", maxUploadBytes: BIG_FILE_UPLOAD_BYTES });
});

test("big-file mode without DU_TELEGRAM_API_ROOT refuses to start, whichever way it is known", () => {
  // The worker has the api's variables...
  expect(() => sendRoute(testConfig(telegramConfig(bigFile)), false)).toThrow(/DU_TELEGRAM_API_ROOT/);
  // ...or only the database's record that the bot left the cloud server.
  expect(() => sendRoute(testConfig(), true)).toThrow(/big-file mode/);
});

test("a worker learns big-file mode from the row the api writes when the bot leaves the cloud", async () => {
  const { db, drop } = await createTestDb();
  try {
    const token = "123:abc";
    expect(await bigFileInDb(db, token)).toBe(false);
    await moveToLocalServer(db, botIdOf(token), async () => ({}), async () => true);
    expect(await bigFileInDb(db, token)).toBe(true);
    expect(await bigFileInDb(db, "456:other")).toBe(false);
  } finally {
    await drop();
  }
});

test("the send-only messenger sends, and never asks for updates", async () => {
  const calls: string[] = [];
  const fetchFn = (async (url: string | URL) => {
    calls.push(String(url));
    return new Response(JSON.stringify({ ok: true, result: { message_id: 77, date: 0, chat: { id: 4242, type: "private" } } }), {
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  const config = testConfig(telegramConfig({ apiRoot: "http://studio-api.railway.internal:8081" }));
  const messenger = sendOnlyMessenger(config, sendRoute(config, false), fetchFn);
  expect(await messenger.send("Dead job: cut on X.")).toBe(77);
  expect(calls).toEqual(["http://studio-api.railway.internal:8081/bottest-token/sendMessage"]);
  expect(messenger.maxUploadBytes).toBe(CLOUD_UPLOAD_BYTES);
});

test("the api's Bot API server can listen on the private network, and still talks to itself locally", () => {
  const def = new BotApiServer({ apiId: 1, apiHash: "h", port: 18081 });
  expect(def.apiRoot).toBe("http://127.0.0.1:18081");
  const v6 = new BotApiServer({ apiId: 1, apiHash: "h", port: 18081, listen: "::" });
  expect(v6.apiRoot).toBe("http://[::1]:18081");
  const v4 = new BotApiServer({ apiId: 1, apiHash: "h", port: 18081, listen: "0.0.0.0" });
  expect(v4.apiRoot).toBe("http://127.0.0.1:18081");
});
