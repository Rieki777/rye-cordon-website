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
