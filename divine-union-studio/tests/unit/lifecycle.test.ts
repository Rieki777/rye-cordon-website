import { GrammyError } from "grammy";
import { expect, test } from "vitest";
import { pollTelegram, shutdownSequence } from "../../app/lifecycle.ts";

const conflict = () =>
  new GrammyError("Call to 'getUpdates' failed!", { ok: false, error_code: 409, description: "Conflict" }, "getUpdates", {});

test("a start cut short by shutdown ends quietly instead of crashing the exit", async () => {
  let stopping = false;
  const start = async () => {
    stopping = true; // SIGTERM arrives while the bot is still starting
    throw new Error("Request aborted while waiting between retries");
  };
  await expect(pollTelegram(start, () => stopping)).resolves.toBeUndefined();
});

test("a 409 from a deploy overlap waits for the old instance, then polls", async () => {
  let calls = 0;
  const start = async () => {
    calls++;
    if (calls === 1) throw conflict();
  };
  await pollTelegram(start, () => false, 1);
  expect(calls).toBe(2);
});

test("any other startup failure is thrown, so the process restarts", async () => {
  const start = async () => {
    throw new Error("401: Unauthorized");
  };
  await expect(pollTelegram(start, () => false)).rejects.toThrow("401: Unauthorized");
});

test("a Telegram stop that hangs never holds up releasing leases", async () => {
  const order: string[] = [];
  await shutdownSequence(
    {
      stopJobs: () => void order.push("jobs"),
      // With Telegram unreachable, bot.stop() retries its last call for minutes.
      stopBot: () => {
        order.push("bot");
        return new Promise<void>(() => {});
      },
      stopApp: async (graceMs) => void order.push(`app ${graceMs}`),
      releaseTelegram: async () => void order.push("telegram"),
      closeDb: async () => void order.push("db"),
    },
    90_000,
    { botWaitMs: 10 },
  );
  expect(order).toEqual(["jobs", "bot", "app 90000", "telegram", "db"]);
});

test("big-file mode keeps polling until running work is done, then releases the server, and a hang there can't block the exit", async () => {
  const order: string[] = [];
  let polling = true;
  await shutdownSequence(
    {
      stopJobs: () => void order.push("jobs"),
      stopBot: async () => {
        polling = false;
        order.push("bot");
      },
      // Messages still arrive while the work finishes, and running work can still send a failure notice.
      stopApp: async () => void order.push(polling ? "app while polling" : "app"),
      releaseTelegram: () => {
        order.push("telegram");
        return new Promise<void>(() => {});
      },
      closeDb: async () => void order.push("db"),
    },
    90_000,
    { keepPollingWhileDraining: true, botWaitMs: 10, telegramWaitMs: 10 },
  );
  expect(order).toEqual(["jobs", "app while polling", "bot", "telegram", "db"]);
});
