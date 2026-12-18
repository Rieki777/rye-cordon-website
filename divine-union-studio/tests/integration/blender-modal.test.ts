// The Blender station on a real Modal L40S: one tiny frame (270x480, 8
// samples) of a kit scene through still(), with the container's guard, its
// no-secrets and no-network settings, and the runner's black-frame check
// (modal/blender_render.py::smoke). About 3 to 5 cents. Skipped unless
// MODAL_TOKEN_ID and MODAL_TOKEN_SECRET are set and uvx is on PATH; never
// runs on the image. Nothing it prints names a token.
import { spawnSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";

const ROOT = path.join(import.meta.dirname, "..", "..");
const hasTokens = !!process.env.MODAL_TOKEN_ID?.trim() && !!process.env.MODAL_TOKEN_SECRET?.trim();
const hasUvx = hasTokens && spawnSync("uvx", ["--version"], { encoding: "utf8" }).status === 0;

/** Output with every Modal secret taken out, in case a tool ever echoes one. */
function scrub(text: string): string {
  let out = text;
  for (const name of ["MODAL_TOKEN_ID", "MODAL_TOKEN_SECRET", "MODAL_PROXY_TOKEN_ID", "MODAL_PROXY_TOKEN_SECRET"]) {
    const v = process.env[name]?.trim();
    if (v && v.length >= 4) out = out.split(v).join("[key]");
  }
  return out;
}

describe.skipIf(!hasUvx)("Blender on Modal: one tiny frame", () => {
  test(
    "renders a kit scene's still on an L40S, not black, and says what it cost",
    () => {
      const out = path.join(tmpdir(), `blender-smoke-${process.pid}.png`);
      const r = spawnSync("uvx", ["--python", "3.12", "--from", "modal", "modal", "run", "modal/blender_render.py::smoke", "--out", out], {
        cwd: ROOT,
        env: { ...process.env, PYTHONIOENCODING: "utf-8" },
        encoding: "utf8",
        timeout: 25 * 60_000,
      });
      const lines = scrub(`${r.stdout}\n${r.stderr}`).split(/\r?\n/);
      const smoke = lines.filter((l) => l.includes("STUDIO-SMOKE"));
      console.log(smoke.join("\n"));
      expect(r.status, lines.slice(-40).join("\n")).toBe(0);
      expect(smoke.join("\n")).toMatch(/STUDIO-SMOKE still ok bytes=\d+ gpu_seconds=[\d.]+ usd=[\d.]+/);
      const png = readFileSync(out);
      expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      rmSync(out, { force: true });
    },
    30 * 60_000,
  );
});
