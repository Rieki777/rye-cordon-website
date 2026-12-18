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
