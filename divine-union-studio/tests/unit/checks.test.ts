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
