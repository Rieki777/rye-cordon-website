// WP 1.5 review fix 4: an aborted or timed-out HyperFrames render leaves no
// browser behind. A stand-in CLI starts a long-lived child (as the real one
// starts Chrome); aborting the render kills its whole process group (its
// tree on Windows), the child included.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, expect, test } from "vitest";
import { HyperframesCli } from "../../stations/14-render/graphics/render.ts";

const dir = mkdtempSync(path.join(tmpdir(), "gfx-proc-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

async function until(check: () => boolean, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return check();
}

function standIn(): { cli: string; pidFile: string } {
  const pidFile = path.join(dir, "child.pid");
  const cli = path.join(dir, "fake-hyperframes.mjs");
  writeFileSync(
    cli,
    [
      'import { spawn } from "node:child_process";',
      'import { writeFileSync } from "node:fs";',
      'const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 120000)"], { stdio: "ignore" });',
      `writeFileSync(${JSON.stringify(pidFile)}, String(child.pid));`,
      "setTimeout(() => {}, 120000);",
    ].join("\n"),
  );
  return { cli, pidFile };
}

test("an abort kills the CLI and the browser it started", async () => {
  const { cli, pidFile } = standIn();
  const controller = new AbortController();
  const run = new HyperframesCli({ cli, workers: 1 }).renderWindow(dir, path.join(dir, "out"), { frames: 1, signal: controller.signal });
  const rejected = run.then(
    () => null,
    (err: Error) => err,
  );
  expect(await until(() => existsSync(pidFile), 10_000)).toBe(true);
  const child = Number(readFileSync(pidFile, "utf8"));
  expect(alive(child)).toBe(true);
  controller.abort();
  const err = await rejected;
  expect(err?.name).toBe("AbortError");
  expect(await until(() => !alive(child), 5_000)).toBe(true);
}, 30_000);

test("a time limit kills the tree too", async () => {
  rmSync(path.join(dir, "child.pid"), { force: true });
  const { cli, pidFile } = standIn();
  const { runGroup } = await import("../../stations/14-render/graphics/render.ts");
  const run = runGroup(process.execPath, [cli], { deadline: Date.now() + 1500, limit: "1-second" }).then(
    () => null,
    (e: Error) => e,
  );
  expect(await until(() => existsSync(pidFile), 10_000)).toBe(true);
  const child = Number(readFileSync(pidFile, "utf8"));
  const err = await run;
  expect(err?.message).toMatch(/ran past the 1-second limit/);
  expect(await until(() => !alive(child), 5_000)).toBe(true);
}, 30_000);
