// HyperFrames, the graphics layer (WP 1.5; spike S1). One overlay window at
// a time: a project is built from the lane's template (the shared skeleton
// and engine, the lane's style.css, the kit's fonts, GSAP), stamped with the
// window's size, fps and length (compile-time values, never variables), and
// rendered as an RGBA PNG sequence with --strict-variables, the software
// browser path and an explicit worker count (auto reads the host, not the
// cgroup: S1). The frames are then packed losslessly into an FFV1 yuva444p
// file, small on transparency, which is what the encode composites.
//
// Pinned: hyperframes 0.8.160 (package.json, exact) and the
// chrome-headless-shell its `browser ensure` fetches (the Dockerfile checks
// it). Telemetry, update checks, skills and auto-installs are off; the CLI
// is always node_modules/hyperframes/bin/hyperframes.mjs, never npx (npx
// from another folder reaches for the registry: S1).
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { runProcess, type Runner } from "../../04-cut/ffmpeg.ts";
import type { MediaTools } from "../../09-normalize/tools.ts";
import { PROJECT_DIR, TEMPLATES_DIR, type RenderKit } from "./kit.ts";
import type { OverlayWindow } from "./vars.ts";

export const HYPERFRAMES_VERSION = "0.8.160";
export const HYPERFRAMES_CLI = path.join(PROJECT_DIR, "node_modules", "hyperframes", "bin", "hyperframes.mjs");

/** The environment every HyperFrames call runs with (design/exploration-2026-10-15/scripts/env.sh, S1 section 3). */
export const HYPERFRAMES_ENV: Readonly<Record<string, string>> = {
  HYPERFRAMES_NO_TELEMETRY: "1",
  DO_NOT_TRACK: "1",
  HYPERFRAMES_NO_UPDATE_CHECK: "1",
  HYPERFRAMES_SKIP_SKILLS: "1",
  HYPERFRAMES_NO_AUTO_INSTALL: "1",
  npm_config_update_notifier: "false",
  npm_config_offline: "true",
  PUPPETEER_SKIP_DOWNLOAD: "1",
};

export type HyperframesOptions = {
  /** The CLI script. Default: the pinned package's. */
  cli?: string;
  /** Node, to run it. Default: this process's. */
  node?: string;
  /** Workers per render (S1: 2 to 4 on Railway). Default HYPERFRAMES_WORKERS, else 2. */
  workers?: number;
  /** HYPERFRAMES_BROWSER_PATH when set; otherwise the CLI finds the one `browser ensure` put in its cache. */
  browserPath?: string | null;
  run?: Runner;
};

export type GraphicsRenderer = {
  /** Renders one window's PNG frames into outDir; returns them in order. */
  renderWindow(projectDir: string, outDir: string, opts: { frames: number; signal?: AbortSignal }): Promise<string[]>;
};

/** Whether the pinned CLI is installed here (the integration test skips without it, except in the image). */
export const hyperframesInstalled = (cli = HYPERFRAMES_CLI): boolean => existsSync(cli);

/** A time limit for a window: setup plus about 0.3 s of wall time per frame on one worker (S1: 18.7 s for 450 frames), doubled, with a floor. */
export const windowLimitMs = (frames: number, workers: number): number => Math.round(90_000 + (frames * 600) / Math.max(1, Math.min(workers, 4)) + frames * 100);

export class HyperframesCli implements GraphicsRenderer {
  private readonly cli: string;
  private readonly node: string;
  readonly workers: number;
  private readonly browserPath: string | null;
  private readonly run: Runner;

  constructor(opts: HyperframesOptions = {}) {
    this.cli = opts.cli ?? HYPERFRAMES_CLI;
    this.node = opts.node ?? process.execPath;
    this.workers = opts.workers ?? (Number(process.env.HYPERFRAMES_WORKERS) || 2);
    this.browserPath = opts.browserPath !== undefined ? opts.browserPath : (process.env.HYPERFRAMES_BROWSER_PATH ?? null);
    this.run = opts.run ?? runProcess;
    // Children inherit this process's environment (runProcess). These only switch things off, so
    // they are set for the process once rather than per call, where two renders at once would race.
    Object.assign(process.env, HYPERFRAMES_ENV, this.browserPath ? { HYPERFRAMES_BROWSER_PATH: this.browserPath } : {});
  }

  async renderWindow(projectDir: string, outDir: string, opts: { frames: number; signal?: AbortSignal }): Promise<string[]> {
    const limitMs = windowLimitMs(opts.frames, this.workers);
    const args = [
      this.cli,
      "render",
      projectDir,
      "--format",
      "png-sequence",
      "--output",
      outDir,
      "--variables-file",
      path.join(projectDir, "vars.json"),
      "--strict-variables",
      "--no-browser-gpu",
      "--workers",
      String(this.workers),
    ];
    await this.run(this.node, args, { signal: opts.signal, deadline: Date.now() + limitMs, limit: `${Math.round(limitMs / 60_000)}-minute` });
    return framesIn(outDir);
  }
}

/** The PNG frames a render wrote, in frame order, wherever under outDir it put them. */
export async function framesIn(outDir: string): Promise<string[]> {
  const found: string[] = [];
  const walk = async (dir: string) => {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) await walk(p);
      else if (/\.png$/i.test(e.name)) found.push(p);
    }
  };
  if (existsSync(outDir)) await walk(outDir);
  const num = (f: string) => Number(/(\d+)\.png$/i.exec(f)?.[1] ?? 0);
  return found.sort((a, b) => num(a) - num(b) || a.localeCompare(b));
}

const FONT_FACE = (family: string, file: string, italic: boolean) =>
  `  @font-face { font-family: "${family}"; src: url("fonts/${file}") format("truetype"); font-weight: 100 900; font-style: ${italic ? "italic" : "normal"}; }`;

/**
 * Builds one window's project in dir: index.html stamped with the size, fps
 * and length, the lane's style inline, the kit's vendored fonts as local
 * @font-face (S1: the compiler embeds them, nothing is fetched), the engine
 * and GSAP, and vars.json with the window's items.
 */
export async function buildProject(dir: string, kit: Pick<RenderKit, "lane" | "fonts">, win: OverlayWindow, size: { width: number; height: number }, fps: number): Promise<void> {
  await mkdir(path.join(dir, "vendor"), { recursive: true });
  await mkdir(path.join(dir, "fonts"), { recursive: true });
  const shared = path.join(TEMPLATES_DIR, "shared");
  await copyFile(path.join(shared, "engine.js"), path.join(dir, "vendor", "engine.js"));
  await copyFile(path.join(shared, "gsap.min.js"), path.join(dir, "vendor", "gsap.min.js"));
  const faces: string[] = [];
  for (const f of kit.fonts) {
    const src = path.join(PROJECT_DIR, f.file);
    if (!existsSync(src)) continue;
    const file = path.basename(f.file);
    await copyFile(src, path.join(dir, "fonts", file));
    const italic = /italic/i.test(file);
    faces.push(FONT_FACE(f.family.replace(/\s+Italic$/i, ""), file, italic));
  }
  const style = await readFile(path.join(TEMPLATES_DIR, kit.lane, "style.css"), "utf8");
  const duration = win.frames / fps;
  const html = (await readFile(path.join(shared, "index.html"), "utf8"))
    .replaceAll("{{WIDTH}}", String(size.width))
    .replaceAll("{{HEIGHT}}", String(size.height))
    .replaceAll("{{FPS}}", String(fps))
    .replaceAll("{{DURATION}}", String(Math.round(duration * 1e6) / 1e6))
    .replace("{{FONTS}}", faces.join("\n"))
    .replace("{{STYLE}}", style);
  await writeFile(path.join(dir, "index.html"), html, "utf8");
  // Every declared variable, with its declared type (strict variables).
  await writeFile(path.join(dir, "vars.json"), JSON.stringify({ items: JSON.stringify(win.items) }), "utf8");
}

/** The PNG frames as one lossless FFV1 file with alpha, exactly `frames` long (a short render is padded with its last frame). */
export async function packFrames(tools: MediaTools, frames: readonly string[], fps: number, want: number, out: string, signal?: AbortSignal): Promise<void> {
  if (!frames.length) throw new Error("HyperFrames wrote no frames");
  const dir = path.dirname(frames[0]!);
  const list = path.join(dir, "frames.txt");
  // The concat demuxer with one entry per frame works whatever the CLI names them.
  const lines = frames.flatMap((f) => [`file '${f.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`, `duration ${(1 / fps).toFixed(6)}`]);
  await writeFile(list, `ffconcat version 1.0\n${lines.join("\n")}\n`, "utf8");
  await tools.ffmpeg(
    [
      "-f", "concat", "-safe", "0", "-i", list,
      "-vf", `setpts=N/(${fps}*TB),tpad=stop=-1:stop_mode=clone,trim=end_frame=${want},format=yuva444p`,
      "-c:v", "ffv1", "-level", "3", "-g", "1", "-pix_fmt", "yuva444p", "-r", String(fps), "-frames:v", String(want),
      "-fflags", "+bitexact", "-flags:v", "+bitexact", out,
    ],
    { signal, limitMs: 10 * 60_000 },
  );
}
