// WP 1.5: the filter graphs as text. Captions last, after the grade and
// every overlay; overlays on exact frame times (spike S1); the voice mapped
// through the sync; fades at every join and only there; the grade seeded.
import { describe, expect, test } from "vitest";
import { tmpdir } from "node:os";
import { PAD_FRAMES, assembleArgs, pictureGraph, encodeArgs, DEFAULT_ENCODE, type PictureSpan } from "../../stations/14-render/assemble.ts";
import { gradeFilter } from "../../stations/14-render/grade.ts";
import { buildFallbackAss, assColor, assTime } from "../../stations/14-render/graphics/libass.ts";
import { defaultKits } from "../../stations/14-render/graphics/kit.ts";
import { graphicsWorkers } from "../../stations/14-render/graphics/render.ts";
import { graphicsLayout } from "../../stations/14-render/graphics/vars.ts";
import { PAD_SAMPLES, levelGain, mapSourceTime, mixGraph, samplesOf } from "../../stations/14-render/mix.ts";
import { variantMatrix } from "../../stations/14-render/variants.ts";
import { edlFixture, sixBySix, wordsOf } from "../helpers/edl.ts";

const span = (over: Partial<PictureSpan> = {}): PictureSpan => ({ input: "a.mp4", seek: 1, frames: 60, source: { width: 1920, height: 1080 }, toSdr: null, framing: { kind: "fit", from: 0, to: 60 }, ...over });

describe("the picture graph", () => {
  test("grade, then overlays on exact frames, then captions, then exact output timestamps", () => {
    const g = pictureGraph(
      {
        size: { width: 1080, height: 1920 },
        fps: 30,
        spans: [span(), span({ input: "b.mp4", framing: { kind: "crop", from: 0, to: 60, size: "medium", crop: { width: 520, height: 924 }, path: [{ x: 10, y: 20 }] } })],
        grade: "curves=r='0/0.05 1/0.96'",
        overlays: [{ input: "w0.mkv", startFrame: 45, frames: 90 }],
        ass: { path: "/tmp/c.ass", fontsDir: "/app/assets/fonts" },
      },
      [null, "/tmp/crop-1.cmd"],
    );
    const at = (s: string) => g.indexOf(s);
    expect(at("concat=n=2:v=1:a=0[vcat]")).toBeGreaterThan(0);
    expect(at("[vcat]curves")).toBeGreaterThan(at("concat=n=2"));
    expect(g).toContain("[2:v:0]format=yuva444p,setpts=(N+45)/(30*TB)[ov0]");
    expect(g).toContain("overlay=x=0:y=0:eof_action=pass:format=auto[vo0]");
    expect(at("ass=filename=")).toBeGreaterThan(at("[vo0]"));
    expect(g).toMatch(/ass=filename=[^;]*,setpts=N\/\(30\*TB\),format=yuv420p,setparams=[^;]*\[vout\]$/);
    // A crop follows its sendcmd file and starts where the path does.
    expect(g).toContain("sendcmd=f=");
    expect(g).toContain("crop@fr1=w=520:h=924:x=10:y=20:exact=1");
    // Never an option newer than 5.1.
    expect(encodeArgs(DEFAULT_ENCODE, 30, 120).join(" ")).not.toContain("fps_mode");
    expect(encodeArgs(DEFAULT_ENCODE, 30, 120)).toEqual(expect.arrayContaining(["-frames:v", "120", "-flags", "+cgop", "-threads", "8"]));
  });

  test("a short read fails instead of freezing: links reconnect, -xerror, and at most two frames of padding", async () => {
    const plan = {
      size: { width: 1080, height: 1920 },
      fps: 30,
      spans: [span({ input: "https://r2.example/raw/a.mov?sig=1" }), span({ input: "/tmp/enhanced.mp4" })],
      grade: null,
      overlays: [],
      ass: null,
      audio: "/tmp/mix.wav",
      out: "/tmp/out.mp4",
      encode: DEFAULT_ENCODE,
    };
    const args = await assembleArgs(plan, tmpdir());
    expect(args[0]).toBe("-xerror");
    const link = args.indexOf("https://r2.example/raw/a.mov?sig=1");
    expect(args.slice(Math.max(0, link - 20), link)).toEqual(expect.arrayContaining(["-reconnect", "1", "-reconnect_streamed", "1"]));
    const file = args.indexOf("/tmp/enhanced.mp4");
    expect(args.slice(link + 1, file)).not.toContain("-reconnect");
    const graph = args[args.indexOf("-filter_complex") + 1]!;
    expect(graph).toContain(`tpad=stop=${PAD_FRAMES}:stop_mode=clone`);
    expect(graph).not.toContain("tpad=stop=-1");
    const mix = mixGraph([{ id: "g1", spans: [{ input: "a.flac", seek: 0, dur: 1 }], samples: 48000, fadeMs: 20 }], { gains: [0], target: { lufs: -14, truePeakDb: -1.5 }, measured: null, measure: true });
    expect(mix.graph).toContain(`apad=pad_len=${PAD_SAMPLES}`);
  });

  test("the grade's curve scales with strength and its grain is seeded", () => {
    expect(gradeFilter(null).chain).toBeNull();
    const full = gradeFilter({ name: "warm_low_contrast", strength: 1, grain: 0.15 }).chain!;
    expect(full).toContain("r='0/0.05 0.5/0.53 1/0.96'");
    expect(full).toContain("noise=alls=4:allf=t:all_seed=1111");
    expect(gradeFilter({ name: "warm_low_contrast", strength: 0.5, grain: 0 }).chain).toContain("r='0/0.025 0.5/0.515 1/0.98'");
    expect(gradeFilter({ name: "nope", strength: 0.5, grain: 0 }).unknown).toBe(true);
  });
});

describe("the mix", () => {
  test("a synced source's time maps through both offsets and drifts", () => {
    const a = { offset_sec: 0, drift_ppm: 0 };
    const b = { offset_sec: -1.5, drift_ppm: 0 };
    expect(mapSourceTime(5.95, b, a)).toBeCloseTo(7.45, 9);
    expect(mapSourceTime(10, a, { offset_sec: 2, drift_ppm: 100 })).toBeCloseTo(12.001, 9);
  });

  test("fades at every join and only there, every segment exactly its picture's samples, leveled, then the master pass", () => {
    const segs = [
      { id: "g1", spans: [{ input: "a.flac", seek: 1, dur: 2 }], samples: samplesOf(60, 30), fadeMs: 30 },
      { id: "g2", spans: [{ input: "", seek: 0, dur: 0.5 }, { input: "a.flac", seek: 0, dur: 1.5 }], samples: samplesOf(60, 30), fadeMs: 5 },
    ];
    const { inputs, graph } = mixGraph(segs, { gains: [2, -3], target: { lufs: -14, truePeakDb: -1.5 }, measured: null, measure: false });
    expect(inputs.map((i) => i.input)).toEqual(["a.flac", "a.flac"]);
    expect(graph).toContain("atrim=end_sample=96000");
    // g2's silence then its sound, 24000 + 72000 samples.
    expect(graph).toContain("anullsrc=r=48000:cl=stereo,atrim=end_sample=24000");
    expect(graph).toContain("atrim=end_sample=72000");
    // g1 fades out only, g2 fades in only; 5 ms is raised to the 12 ms floor.
    expect(graph).toContain("volume=2.00dB,afade=t=out:ss=94560:ns=1440[a0]");
    expect(graph).toContain("volume=-3.00dB,afade=t=in:ss=0:ns=576[a1]");
    expect(graph).toContain("loudnorm=I=-14:TP=-1.5:LRA=11");
    expect(levelGain(-26)).toBe(6);
    expect(levelGain(-80)).toBe(0);
    expect(levelGain(0)).toBe(-12);
  });
});

describe("recipe values are the ones that run (review fix 15)", () => {
  test("HyperFrames workers: the variable, else 1 in the single service and 2 on a render service", () => {
    expect(graphicsWorkers({ HYPERFRAMES_WORKERS: "3", ROLE: "render" })).toBe(3);
    expect(graphicsWorkers({})).toBe(1);
    expect(graphicsWorkers({ ROLE: "all" })).toBe(1);
    expect(graphicsWorkers({ ROLE: "render" })).toBe(2);
    expect(graphicsWorkers({ HYPERFRAMES_WORKERS: "auto", ROLE: "render" })).toBe(2);
  });

  test("the recipe's level_lufs is the leveling target", () => {
    expect(levelGain(-26, -20)).toBe(6);
    expect(levelGain(-26, -23)).toBe(3);
  });
});

describe("the libass fallback", () => {
  test("captions in the kit's font and color, inside the caption box, with the calm fade and italic emphasis", async () => {
    const words = wordsOf(sixBySix());
    const edl = edlFixture(words);
    const kit = await defaultKits().kitFor("divine-union", null);
    const layout = graphicsLayout(edl, words, variantMatrix(edl).master, kit);
    const ass = buildFallbackAss(layout, kit)!;
    const cap = layout.items.find((i) => i.kind === "caption")!;
    expect(ass).toContain("PlayResX: 1080");
    expect(ass).toContain(`Style: Cap,Newsreader,${cap.px},${assColor("#F4EDE1")}`);
    expect(ass).toContain(`,2,${cap.box.x},${1080 - cap.box.x - cap.box.w},${1920 - cap.box.y - cap.box.h},1`);
    // Captions on the top layer, over every beat.
    expect(ass).toContain(`Dialogue: 9,${assTime(cap.start)},${assTime(cap.end)},Cap,,0,0,0,,{\\fad(`);
    expect(ass).toContain("{\\i1}auras.{\\i0}");
    expect(assTime(3723.456)).toBe("1:02:03.46");
    expect(buildFallbackAss({ ...layout, items: [] }, kit)).toBeNull();
  });

  test("the fallback never drops a disclosure line, and draws the end card and every beat's text in its box", async () => {
    const words = wordsOf(sixBySix());
    const kit = await defaultKits().kitFor("regen-civics", "Priestess");
    const edl = edlFixture(words, {
      lane: "regen-civics",
      beats: [
        { id: "b1", kind: "disclosure", at: "s1:w2", text: "Animated with AI tools", who: null, cta: null, motion: "fade", duration: 0.35, hold_sec: 2 },
        { id: "b2", kind: "end_card", at: null, text: "Join the build", who: null, cta: "multiplayer.earth", motion: "fade", duration: 0.7, hold_sec: 1.4 },
      ],
      versions: [{ ...edlFixture(words).versions[0]!, ending: { kind: "end_card", text: null } }],
    });
    const layout = graphicsLayout(edl, words, variantMatrix(edl).master, kit);
    const ass = buildFallbackAss(layout, kit)!;
    const disclosure = layout.items.find((i) => i.kind === "disclosure")!;
    expect(ass).toMatch(new RegExp(`Dialogue: 3,${assTime(disclosure.start).replace(/\./g, "\\.")},[^\\n]*,Beat,,${disclosure.box.x},[^\\n]*Animated with AI tools`));
    expect(ass).toContain("Style: Card,");
    expect(ass).toMatch(/Dialogue: 1,[^\n]*,Card,,[^\n]*\\p1\}m 0 0 l 1080 0 1080 1920 0 1920/);
    expect(ass).toMatch(/Dialogue: 2,[^\n]*,CardText,,[^\n]*Join the build\\N\{\\fs\d+\}multiplayer\.earth/);
    // The on-screen text is drawn too.
    expect(ass).toContain("Your aura has been assessed.");
  });
});
