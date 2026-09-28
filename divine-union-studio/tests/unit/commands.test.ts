import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { agentRuns, uploads } from "../../shared/db/schema.ts";
import { getUpload } from "../../shared/repo.ts";
import { helpText } from "../../app/commands.ts";
import { modelOutput } from "../helpers/builders.ts";
import { command, video } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

test("/status lists recent uploads and today's Claude spend", async () => {
  t.agent.enqueue(success(modelOutput(), 0.4));
  await t.app.handle(video());
  await t.app.drain();
  t.messenger.clear();
  await t.app.handle(command("status"));
  expect(t.messenger.texts()).toEqual(["Last 10 uploads:\n#1 video: briefed, clips 1 drafted\nClaude today: $0.40 of $10.00"]);
});

test("/retry re-runs a failed upload from its stage", async () => {
  t.agent.enqueue({ outcome: "error_max_turns", output: null, costUsd: 0.5, turns: 12 }, success(modelOutput()));
  await t.app.handle(video());
  await t.app.drain();
  await t.app.handle(command("retry", "1"));
  expect(t.messenger.texts()).toContain("Retrying #1 from the story brain.");
  await t.app.drain();
  const [up] = await t.db.select().from(uploads);
  expect((await getUpload(t.db, up?.sourceId ?? "")).status).toBe("briefed");
  expect(await t.db.select().from(agentRuns)).toHaveLength(2);
});

test("/canon adds, lists, and approves", async () => {
  await t.app.handle(command("canon", "catchphrase: Is anything, until it is."));
  await t.app.handle(command("canon"));
  expect(t.messenger.texts()[1]).toMatch(/^Canon inbox:\n(\d+)\. \[catchphrase\] Is anything, until it is\.\n/);
  const id = /^Canon inbox:\n(\d+)\./.exec(t.messenger.texts()[1] ?? "")?.[1];
  await t.app.handle(command("canon", `approve ${id}`));
  expect(t.messenger.texts().at(-1)).toBe(`Canon item ${id} approved.`);
  await t.app.handle(command("canon", `reject ${id}`));
  expect(t.messenger.texts().at(-1)).toBe(`No pending canon item ${id}.`);
});

test("/idea saves a standalone idea even right after a video", async () => {
  await t.app.handle(video());
  await t.app.handle(command("idea", "A refund policy for past lives"));
  const rows = await t.db.select().from(uploads);
  expect(rows.map((r) => r.kind)).toEqual(["media", "idea"]);
});

test("/kill needs a whole upload; unknown commands get the help text", async () => {
  await t.app.handle(command("kill"));
  await t.app.handle(command("kill", "42-1"));
  await t.app.handle(command("dance"));
  expect(t.messenger.texts()).toEqual([
    "Which one? /kill 42, or reply /kill to its message.",
    "/kill stops a whole upload. To drop just #42-1, tap Kill on its card.",
    helpText(t.config),
  ]);
});

test("/check answers at once, then reports each check; a failure doesn't stop the rest", async () => {
  t.checks.push(
    { name: "r2", run: async () => "put and get work" },
    {
      name: "deepgram",
      run: async () => {
        throw new Error("401: invalid credentials");
      },
    },
    { name: "claude", run: async () => "structured output works ($0.004)" },
  );
  await t.app.handle(command("check"));
  expect(t.messenger.texts()[0]).toBe("Checking every service. The results come in about a minute and cost a few cents.");
  await vi.waitFor(() => expect(t.messenger.texts()).toHaveLength(2));
  expect(t.messenger.texts()[1]).toBe(
    "Something needs fixing:\nPASS  r2: put and get work\nFAIL  deepgram: 401: invalid credentials\nPASS  claude: structured output works ($0.004)",
  );
});

test("/check says so when everything passes", async () => {
  t.checks.push({ name: "r2", run: async () => "put and get work" });
  await t.app.handle(command("check"));
  await vi.waitFor(() => expect(t.messenger.texts().at(-1)).toBe("All good.\nPASS  r2: put and get work"));
});

test("/check never holds up the next message", async () => {
  // The bot handles one update at a time; a check still running must not delay the next ack.
  t.checks.push({ name: "slow", run: () => new Promise<string>(() => {}) });
  await t.app.handle(command("check"));
  await t.app.handle(video());
  expect(t.messenger.texts()[1]).toMatch(/^Got it\. #1 /);
});

test("/reel sends every waiting card now", async () => {
  t.agent.enqueue(success(modelOutput()));
  await t.app.handle(video());
  await t.app.drain();
  t.messenger.clear();
  await t.app.handle(command("reel"));
  expect(t.messenger.texts()[0]).toBe("Review reel. One card per clip: Approve, Redo, or Kill.");
  expect(t.messenger.cards()).toHaveLength(1);
  await t.app.handle(command("reel"));
  expect(t.messenger.texts().at(-1)).toBe("Review reel: no cards waiting.");
});
