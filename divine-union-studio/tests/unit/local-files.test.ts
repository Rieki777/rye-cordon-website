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
