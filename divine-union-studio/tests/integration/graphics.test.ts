// WP 1.5, the graphics layer on real HyperFrames and Chrome (spike S1): a
// 5 s overlay window renders as transparent RGBA, packs to FFV1 with alpha,
// and composites with its first frame on its start frame and nothing before
// it; a HyperFrames that fails leaves the variant to libass, and the file
// still arrives. Skips without the pinned CLI or ffmpeg, except in the
// image's verify stage (DU_REQUIRE_MEDIA_TOOLS=1), where both must be there.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { RENDER_DEFAULTS } from "../../shared/stations.ts";
import { MediaTools } from "../../stations/09-normalize/tools.ts";
import { assemble } from "../../stations/14-render/assemble.ts";
import { defaultKits, type RenderKit } from "../../stations/14-render/graphics/kit.ts";
import { HyperframesCli, buildProject, hyperframesInstalled, packFrames } from "../../stations/14-render/graphics/render.ts";
import { overlayWindows, type LayoutItem } from "../../stations/14-render/graphics/vars.ts";
import { planVariant, type MediaLookup } from "../../stations/14-render/plan.ts";
import { FfmpegVariantRenderer, downloadResolve, type RenderRow } from "../../stations/14-render/station.ts";
import { variantMatrix } from "../../stations/14-render/variants.ts";
import { edlFixture, sixBySix, wordsOf } from "../helpers/edl.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { mediaTools } from "./media.ts";

const have = mediaTools();
// The pinned CLI and the pinned browser: the image sets HYPERFRAMES_BROWSER_PATH. Without it HyperFrames
// falls back to whatever Chrome the machine has (on the dev machine it hung on a desktop Chrome), so it skips.
const installed = hyperframesInstalled() && (!!process.env.HYPERFRAMES_BROWSER_PATH || process.env.DU_REQUIRE_MEDIA_TOOLS === "1");
if (process.env.DU_REQUIRE_MEDIA_TOOLS === "1" && !installed) throw new Error("DU_REQUIRE_MEDIA_TOOLS is set, but the pinned HyperFrames CLI is not installed");
const dir = mkdtempSync(path.join(tmpdir(), "graphics-"));
const tools = new MediaTools();
const W = 1080;
const H = 1920;
const FPS = 30;
let kit: RenderKit;

const ffmpeg = (args: string[]) => {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostdin", "-v", "error", "-y", ...args], { encoding: "utf8", maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(r.stderr);
};

/** The raw RGBA (or the Y plane) of one frame of a file. */
function frameOf(file: string, n: number, fmt: "rgba" | "y"): Buffer {
  const vf = `select=eq(n\\,${n}),${fmt === "y" ? "extractplanes=y" : "format=rgba"}`;
  const r = spawnSync("ffmpeg", ["-hide_banner", "-v", "error", "-i", file, "-vf", vf, "-frames:v", "1", "-f", "rawvideo", "-"], { maxBuffer: 1 << 26 });
  return r.stdout as Buffer;
}

beforeAll(async () => {
  kit = await defaultKits().kitFor("divine-union", null);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe.skipIf(!have.ffmpeg || !installed)("HyperFrames overlays", () => {
  test("a 5 s window renders transparent and composites with its first frame on its start frame", async () => {
    // A hook card in its box from 1.0 s to 6.0 s, cut in (no entrance), so frame 0 of the window shows it.
    const box = { x: 192, y: 400, w: 696, h: 300 };
    const item: LayoutItem = { id: "hook", kind: "hook_card", text: "Your aura has been assessed.", html: "Your aura has been <em>assessed.</em>", sub: null, start: 1, end: 6, enter: 0, exit: 0, motion: "cut", box, px: 80, lines: 2, card: false, overflow: false };
    const [win] = overlayWindows({ items: [item], fps: FPS, durationSec: 7 });
    expect(win).toMatchObject({ startFrame: 30, frames: 151 });
    const project = path.join(dir, "w0");
    await buildProject(project, kit, win!, { width: W, height: H }, FPS);
    const cli = new HyperframesCli({ workers: 2 });
    const t0 = Date.now();
    const frames = await cli.renderWindow(project, path.join(dir, "w0-out"), { frames: win!.frames });
    console.log(`hyperframes: ${frames.length} frames ${W}x${H} in ${((Date.now() - t0) / 1000).toFixed(1)} s, 2 workers`);
    expect(frames.length).toBe(win!.frames);
    const packed = path.join(dir, "w0.mkv");
    await packFrames(tools, frames, FPS, win!.frames, packed);
    // Transparent outside the card, opaque text inside it.
    const rgba = frameOf(packed, 10, "rgba");
    expect(rgba.length).toBe(W * H * 4);
    expect(rgba[3]).toBe(0);
    let inked = 0;
    for (let y = box.y; y < box.y + box.h; y += 4) for (let x = box.x; x < box.x + box.w; x += 4) if ((rgba[(y * W + x) * 4 + 3] ?? 0) > 200) inked++;
    expect(inked).toBeGreaterThan(20);
    // Composite over a 7 s gray plate: frame 29 is the plate, frame 30 has the card.
    const plate = path.join(dir, "plate.mp4");
    ffmpeg(["-f", "lavfi", "-i", `color=c=0x404040:s=${W}x${H}:r=${FPS}:d=7`, "-c:v", "libx264", "-preset", "ultrafast", "-qp", "0", plate]);
    const wav = path.join(dir, "quiet.wav");
    ffmpeg(["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", "7", wav]);
    const out = path.join(dir, "composite.mp4");
    await assemble(
      tools,
      {
        size: { width: W, height: H },
        fps: FPS,
        spans: [{ input: plate, seek: 0, frames: 210, source: { width: W, height: H }, toSdr: null, framing: { kind: "center", from: 0, to: 210 } }],
        grade: null,
        overlays: [{ input: packed, startFrame: win!.startFrame, frames: win!.frames }],
        ass: null,
        audio: wav,
        out,
        encode: { preset: "veryfast", crf: 18, threads: 4, audioKbps: 128 },
      },
      dir,
    );
    const bright = (n: number) => {
      const y = frameOf(out, n, "y");
      let max = 0;
      for (let yy = box.y; yy < box.y + box.h; yy += 2) for (let xx = box.x; xx < box.x + box.w; xx += 2) max = Math.max(max, y[yy * W + xx] ?? 0);
      return max;
    };
    expect(bright(29)).toBeLessThan(90);
    expect(bright(30)).toBeGreaterThan(150);
    expect(bright(100)).toBeGreaterThan(150);
    const r = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", out], { encoding: "utf8" });
    expect(Number(r.stdout.trim())).toBe(210);
  }, 300_000);
});

describe.skipIf(!have.ffmpeg)("the libass fallback", () => {
  test("a HyperFrames that fails leaves libass captions, and the file still arrives", async () => {
    const broken = new HyperframesCli({ cli: path.join(dir, "no-such-hyperframes.mjs") });
    await expect(broken.renderWindow(dir, path.join(dir, "none"), { frames: 30 })).rejects.toThrow();
    // The variant renders with libass captions instead.
    const words = wordsOf(sixBySix());
    const edl = edlFixture(words);
    const src = path.join(dir, "src.mp4");
    ffmpeg(["-f", "lavfi", "-i", "testsrc2=s=640x360:r=30:d=12", "-f", "lavfi", "-i", "sine=f=440:r=48000:d=12", "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", "-ac", "2", src]);
    const blobs = new MemoryBlobStore();
    await blobs.put("src.mp4", readFileSync(src), "video/mp4");
    const lookup: MediaLookup = {
      picture: async (_id, from, to) => [{ kind: "mezz", key: "src.mp4", fileStart: 0, from, to, windowId: null, original: false }],
      voice: async (_id, from, to) => [{ kind: "flac", key: "src.mp4", fileStart: 0, from, to, windowId: null, original: true }],
      faces: async () => null,
    };
    const spec = variantMatrix(edl).master;
    const { plan } = await planVariant({ lookup }, { edl, words, spec, kit, recipe: { ...RENDER_DEFAULTS.render, params: { ...RENDER_DEFAULTS.render.params, preset: "veryfast", threads: 4 } }, graphicsRecipe: RENDER_DEFAULTS.graphics, pieceId: "p", orderId: "o", edlVersion: 1 });
    const row = { id: "r", pieceId: "p", orderId: "o", edlVersion: 1, variantKey: spec.key, attempt: 1, role: "master", graphics: "libass_fallback" } as RenderRow;
    const out = await new FfmpegVariantRenderer().render(
      { db: null as never, blobs, tools, kits: { kitFor: async () => kit }, graphics: broken, resolve: downloadResolve(blobs) },
      row,
      plan,
      null,
    );
    expect(out.frames).toBe(plan.frames);
    expect((await blobs.head(out.finalKey))?.bytes).toBeGreaterThan(1000);
    expect(out.review.contactKey).toBeTruthy();
    // M1 1.8: the critic sees both sheets at most 1568 px on the long edge.
    for (const key of [out.review.contactKey!, out.review.hookSheetKey!]) {
      const file = path.join(dir, path.basename(key));
      await blobs.download(key, file);
      const p = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", file], { encoding: "utf8" });
      const [w, h] = p.stdout.trim().split(",").map(Number);
      expect(Math.max(w!, h!), key).toBeLessThanOrEqual(1568);
    }
  }, 300_000);
});
