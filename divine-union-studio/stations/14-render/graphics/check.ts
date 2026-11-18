// /check's graphics line (WP 1.5; spike S1 section 5): a real 2-second
// HyperFrames overlay on this image's Chrome, packed to FFV1 with alpha, so a
// Chrome that won't launch on Railway's runtime shows up before an order does.
// It runs only where renders run (ROLE all or render): on a split api it says
// where graphics run instead of starting a browser there. Its own abort comes
// before /check's deadline, so a hung Chrome is killed, never left running.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Check } from "../../../shared/checks.ts";
import type { Role } from "../../../shared/jobs.ts";
import type { MediaTools } from "../../09-normalize/tools.ts";
import { defaultKits } from "./kit.ts";
import { HYPERFRAMES_VERSION, HyperframesCli, buildProject, hyperframesInstalled, packFrames, type GraphicsRenderer } from "./render.ts";

/** Under runChecks' 3-minute deadline. */
export const GRAPHICS_CHECK_MS = 150_000;

export function graphicsCheck(tools: MediaTools, opts: { role: Role; cli?: GraphicsRenderer & { workers?: number }; timeoutMs?: number; installed?: () => boolean } = { role: "all" }): Check {
  return {
    name: "graphics",
    run: async () => {
      if (opts.role !== "all" && opts.role !== "render") return "runs on the render role";
      if (!(opts.installed ?? hyperframesInstalled)()) throw new Error(`hyperframes ${HYPERFRAMES_VERSION} is not installed; renders fall back to libass captions`);
      const cli = opts.cli ?? new HyperframesCli();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? GRAPHICS_CHECK_MS);
      const kit = await defaultKits().kitFor("divine-union", null);
      const dir = await mkdtemp(path.join(tmpdir(), "du-gfx-check-"));
      try {
        const box = { x: 192, y: 400, w: 696, h: 300 };
        const win = {
          index: 0,
          startFrame: 0,
          frames: 60,
          start: 0,
          items: [{ id: "hook", kind: "hook_card" as const, text: "Your aura has been assessed.", html: "Your aura has been <em>assessed.</em>", sub: null, start: 0, end: 2, enter: 0.35, exit: 0, motion: "fade" as const, box, px: 80, lines: 2, card: false, overflow: false }],
        };
        await buildProject(path.join(dir, "p"), kit, win, { width: 1080, height: 1920 }, 30);
        const t0 = Date.now();
        const frames = await cli.renderWindow(path.join(dir, "p"), path.join(dir, "out"), { frames: 60, signal: controller.signal });
        const ms = Date.now() - t0;
        await packFrames(tools, frames, 30, 60, path.join(dir, "w.mkv"), controller.signal);
        return `hyperframes ${HYPERFRAMES_VERSION}: ${frames.length} frames 1080x1920 in ${(ms / 1000).toFixed(1)} s on ${cli.workers ?? "?"} workers`;
      } finally {
        clearTimeout(timer);
        await rm(dir, { recursive: true, force: true }).catch(() => undefined);
      }
    },
  };
}
