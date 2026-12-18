// The Resolve room's export (stations/18-resolve): the timeline model from a
// render plan, and the FCPXML and OTIO written from it. Frame math, relative
// media paths, fills as placeholders, the bed on its own track. jsdom gives
// the XML parser that proves the FCPXML well formed.
// @ts-expect-error jsdom ships no types; the test needs only its DOMParser.
import { JSDOM } from "jsdom";
import { beforeAll, describe, expect, test } from "vitest";
import type { Edl } from "../../shared/edl.ts";
import { RENDER_DEFAULTS } from "../../shared/stations.ts";
import { defaultKits, type RenderKit } from "../../stations/14-render/graphics/kit.ts";
import { planVariant, type MediaLookup, type VariantPlan } from "../../stations/14-render/plan.ts";
import { variantMatrix } from "../../stations/14-render/variants.ts";
import { FCPXML_VERSION, frameTime, rational, toFcpxml } from "../../stations/18-resolve/fcpxml.ts";
import { toOtio } from "../../stations/18-resolve/otio.ts";
import { MediaCatalog, exportTimeline, frameRate, type ExportClip, type ExportTimeline, type TimedFill } from "../../stations/18-resolve/timeline.ts";
import { edlFixture, sixBySix, wordsOf } from "../helpers/edl.ts";

const words = wordsOf(sixBySix());
const lookup: MediaLookup = {
  picture: async (_id, from, to) => [{ kind: "mezz", key: "mezz/01JSRCA.mp4", fileStart: 0, from, to, windowId: null, original: false }],
  voice: async (_id, from, to) => [{ kind: "flac", key: "audio/01JSRCA.flac", fileStart: 0, from, to, windowId: null, original: true }],
  faces: async () => null,
  bed: async (id) => (id === "bed-3" ? { key: "beds/divine-union/3/calm.mp3", loudnessLufs: -18 } : null),
};
let kit: RenderKit;
beforeAll(async () => {
  kit = await defaultKits().kitFor("divine-union", null);
});

async function planOf(edl: Edl, l: MediaLookup = lookup): Promise<VariantPlan> {
  const { plan } = await planVariant({ lookup: l }, { edl, words, spec: variantMatrix(edl).master, kit, recipe: RENDER_DEFAULTS.render, graphicsRecipe: RENDER_DEFAULTS.graphics, pieceId: "p", orderId: "o", edlVersion: 1 });
  return plan;
}

const FILL: TimedFill = { id: "f1", kind: "broll", show: "hands over a singing bowl", why: "covers the jump", sources: ["library", "stock"], start: 1.0, end: 2.5 };

function timelineOf(plan: VariantPlan, edl: Edl, o: { fills?: TimedFill[]; bed?: { durationSec: number | null; gainDb: number } | null; catalog?: MediaCatalog } = {}): ExportTimeline {
  return exportTimeline({
    code: "14-2",
    platform: "tiktok",
    plan,
    edl,
    version: edl.versions[0]!,
    fills: o.fills ?? [],
    chapters: [],
    bed: o.bed ?? null,
    catalog: o.catalog ?? new MediaCatalog(),
  });
}

const clips = (t: ExportTimeline, name: string): ExportClip[] => (t.tracks.find((x) => x.name === name)?.items ?? []).filter((i): i is ExportClip => i.kind === "clip");

describe("frame math", () => {
  test("whole and NTSC rates, as rational frame durations", () => {
    expect(frameRate(30)).toEqual({ num: 1, den: 30 });
    expect(frameRate(25)).toEqual({ num: 1, den: 25 });
    expect(frameRate(29.97)).toEqual({ num: 1001, den: 30000 });
    expect(frameRate(23.976)).toEqual({ num: 1001, den: 24000 });
    expect(rational(90, 30)).toBe("3s");
    expect(rational(0, 30)).toBe("0s");
    expect(frameTime(45, { num: 1, den: 30 })).toBe("3/2s");
    expect(frameTime(3, { num: 1001, den: 30000 })).toBe("1001/10000s");
  });

  test("picture and voice sit on the Studio's cut points, end to end, every frame accounted for", async () => {
    const edl = edlFixture(words);
    const plan = await planOf(edl);
    const t = timelineOf(plan, edl);
    expect([t.width, t.height, t.fps, t.frames]).toEqual([1080, 1920, 30, plan.frames]);
    const pic = clips(t, "Picture");
    expect(pic.map((c) => [c.offset, c.duration, c.sourceSec])).toEqual(plan.segments.map((s) => [s.startFrame, s.frames, s.in]));
    // End to end: each clip starts where the one before ended, and the last ends on the timeline's last frame.
    pic.forEach((c, i) => expect(c.offset).toBe(i === 0 ? 0 : pic[i - 1]!.offset + pic[i - 1]!.duration));
    expect(pic.at(-1)!.offset + pic.at(-1)!.duration).toBe(t.frames);
    // The voice has the same cuts, from its own file.
    expect(clips(t, "Voice").map((c) => [c.offset, c.duration, c.media])).toEqual(pic.map((c) => [c.offset, c.duration, "media/s1-voice.flac"]));
    // Relative paths only, one file per key.
    expect(t.media.map((m) => [m.name, m.key, m.hasVideo, m.hasAudio])).toEqual([
      ["media/s1-picture.mp4", "mezz/01JSRCA.mp4", true, false],
      ["media/s1-voice.flac", "audio/01JSRCA.flac", false, true],
    ]);
    // A file's duration covers its last use.
    const last = plan.segments.at(-1)!;
    expect(t.media[0]!.durationSec).toBeGreaterThanOrEqual(last.in + last.frames / 30 - 1e-6);
  });

  test("a segment split across an enhanced window and the mezzanine is two clips, still end to end", async () => {
    const edl = edlFixture(words);
    const split: MediaLookup = {
      ...lookup,
      picture: async (_id, from, to) => {
        const mid = from + 1.01;
        return [
          { kind: "enhanced", key: "enhanced/01JSRCA/w7.mp4", fileStart: from - 0.5, from, to: mid, windowId: "w7", original: false },
          { kind: "mezz", key: "mezz/01JSRCA.mp4", fileStart: 0, from: mid, to, windowId: null, original: false },
        ];
      },
    };
    const plan = await planOf(edl, split);
    const t = timelineOf(plan, edl);
    const pic = clips(t, "Picture");
    const s0 = plan.segments[0]!;
    expect(pic.slice(0, 2).map((c) => [c.media, c.offset, c.duration])).toEqual([
      ["media/s1-picture-w7.mp4", 0, 30],
      ["media/s1-picture.mp4", 30, s0.frames - 30],
    ]);
    // In the window's own file, the segment starts half a second in.
    expect(pic[0]!.sourceSec).toBeCloseTo(0.5, 6);
    // The mezzanine part starts on the frame it was rounded to (1.01 s rounds to 30 frames, so 0.01 s earlier).
    expect(pic[1]!.sourceSec).toBeCloseTo(s0.in + 1.0, 6);
    expect(pic.reduce((n, c) => n + c.duration, 0)).toBe(t.frames);
  });
});

describe("placeholders, the bed and markers", () => {
  test("a fill is a named gap on its own track and a marker as long as it; nothing plays there", async () => {
    const edl = edlFixture(words);
    const t = timelineOf(await planOf(edl), edl, { fills: [FILL] });
    const fills = t.tracks.find((x) => x.name === "Fills (placeholders)")!;
    expect(fills.kind).toBe("video");
    expect(fills.items).toEqual([{ kind: "gap", name: "FILL f1 (broll): hands over a singing bowl", offset: 30, duration: 45, note: expect.stringContaining("hands over a singing bowl") }]);
    expect(t.markers.find((m) => m.kind === "fill")).toMatchObject({ at: 30, duration: 45, name: "FILL f1 (broll): hands over a singing bowl" });
  });

  test("the bed is its own audio track, looped as the mix loops it, at the mix's gain", async () => {
    const edl = edlFixture(words, { sound: { voice: "lane", bed: "bed-3", bed_db: -13, hits: [] } });
    const plan = await planOf(edl);
    const t = timelineOf(plan, edl, { bed: { durationSec: 2, gainDb: -9 } });
    const bed = clips(t, "Music bed");
    expect(bed.length).toBe(Math.ceil(plan.frames / 60));
    expect(bed.every((c) => c.media === "media/bed-3.mp3" && c.gainDb === -9 && c.sourceSec === 0)).toBe(true);
    expect(bed.map((c) => c.offset)).toEqual(bed.map((_, i) => i * 60));
    expect(bed.at(-1)!.offset + bed.at(-1)!.duration).toBe(plan.frames);
    expect(t.tracks.map((x) => x.name)).toEqual(["Picture", "Fills (placeholders)", "Voice", "Music bed"]);
    // No bed: no track.
    const plain = timelineOf(await planOf(edlFixture(words)), edlFixture(words));
    expect(plain.tracks.map((x) => x.name)).toEqual(["Picture", "Fills (placeholders)", "Voice"]);
  });

  test("markers: the hook first, every Check warning and flag, the beats, the ending on the last frame", async () => {
    const edl = edlFixture(words, {
      check: { ok: true, errors: [], warnings: ["C09: the hook runs 2.4 s"], flags: [{ flag: "health_claim", note: "says the field heals" }], rules: "check@1", checked_at: "2026-11-17T12:00:00.000Z" },
    });
    const t = timelineOf(await planOf(edl), edl);
    expect(t.markers[0]).toMatchObject({ kind: "hook", at: 0, name: "Hook h1", note: expect.stringContaining("On-screen text: Your aura has been assessed.") });
    expect(t.markers.filter((m) => m.kind === "warning").map((m) => m.note)).toEqual(["C09: the hook runs 2.4 s"]);
    expect(t.markers.find((m) => m.kind === "flag")).toMatchObject({ name: "Flag: health claim", note: "says the field heals" });
    // What the Studio draws on top, from the render's graphics layout.
    expect(t.markers.filter((m) => m.kind === "beat").map((m) => [m.name, m.note])).toContainEqual(["Hook card", "Your aura has been assessed."]);
    expect(t.markers.at(-1)).toMatchObject({ kind: "ending", at: t.frames - 1, name: "Ending: loop" });
  });
});

describe("FCPXML", () => {
  const parse = (xml: string) => {
    const doc: Document = new (new JSDOM("").window.DOMParser)().parseFromString(xml, "application/xml");
    expect(doc.getElementsByTagName("parsererror").length).toBe(0);
    return doc;
  };

  test("well formed 1.9, the platform's size and rate, picture in the spine on frames, sound connected under it", async () => {
    const edl = edlFixture(words, { sound: { voice: "lane", bed: "bed-3", bed_db: -13, hits: [] } });
    const plan = await planOf(edl);
    const t = timelineOf(plan, edl, { fills: [FILL], bed: { durationSec: null, gainDb: -9.5 } });
    const doc = parse(toFcpxml(t));
    expect(doc.documentElement.getAttribute("version")).toBe(FCPXML_VERSION);
    const format = doc.getElementsByTagName("format")[0]!;
    expect([format.getAttribute("width"), format.getAttribute("height"), format.getAttribute("frameDuration")]).toEqual(["1080", "1920", "1/30s"]);
    expect(doc.getElementsByTagName("sequence")[0]!.getAttribute("duration")).toBe(frameTime(plan.frames, { num: 1, den: 30 }));
    // Every asset points at its file in media/, relative.
    const srcs = [...doc.getElementsByTagName("media-rep")].map((m) => m.getAttribute("src"));
    expect(srcs).toEqual(["media/s1-picture.mp4", "media/s1-voice.flac", "media/bed-3.mp3"]);
    // The spine: one asset-clip per segment, at its frame, from its source frame.
    const spine = [...doc.getElementsByTagName("spine")[0]!.children];
    expect(spine.map((c) => [c.tagName, c.getAttribute("offset"), c.getAttribute("start"), c.getAttribute("duration")])).toEqual(
      plan.segments.map((s) => ["asset-clip", frameTime(s.startFrame, { num: 1, den: 30 }), frameTime(Math.round(s.in * 30), { num: 1, den: 30 }), frameTime(s.frames, { num: 1, den: 30 })]),
    );
    // Voice on lane -1 (one per segment), the bed on lane -2 at its gain.
    const connected = [...doc.getElementsByTagName("asset-clip")].filter((c) => c.getAttribute("lane"));
    expect(connected.filter((c) => c.getAttribute("lane") === "-1")).toHaveLength(plan.segments.length);
    const bed = connected.filter((c) => c.getAttribute("lane") === "-2");
    expect(bed).toHaveLength(1);
    expect(bed[0]!.getAttribute("audioRole")).toBe("music");
    expect(bed[0]!.getElementsByTagName("adjust-volume")[0]!.getAttribute("amount")).toBe("-9.50dB");
    // A connected clip's offset is in its parent's time: the first voice clip starts at its parent's start.
    expect(connected[0]!.getAttribute("offset")).toBe(spine[0]!.getAttribute("start"));
    // The fill is a marker named FILL, as long as the fill.
    const fill = [...doc.getElementsByTagName("marker")].find((m) => m.getAttribute("value")!.startsWith("FILL f1"))!;
    expect(fill.getAttribute("duration")).toBe("3/2s");
  });

  test("names and notes are escaped", async () => {
    const edl = edlFixture(words, { check: { ok: true, errors: [], warnings: ['a "quote" & <tag>'], flags: [], rules: "check@1", checked_at: "2026-11-17T12:00:00.000Z" } });
    const doc = parse(toFcpxml(timelineOf(await planOf(edl), edl)));
    expect([...doc.getElementsByTagName("marker")].map((m) => m.getAttribute("note"))).toContain('a "quote" & <tag>');
  });
});

describe("OTIO", () => {
  test("the same timeline: tracks end to end in frames, relative media, fills as named gaps, markers on the stack", async () => {
    const edl = edlFixture(words, { sound: { voice: "lane", bed: "bed-3", bed_db: -13, hits: [] } });
    const plan = await planOf(edl);
    const t = timelineOf(plan, edl, { fills: [FILL], bed: { durationSec: null, gainDb: -9 } });
    const o = toOtio(t) as { OTIO_SCHEMA: string; tracks: { OTIO_SCHEMA: string; markers: { name: string; marked_range: { start_time: { value: number } } }[]; children: { name: string; kind: string; children: Record<string, any>[] }[] } };
    expect(o.OTIO_SCHEMA).toBe("Timeline.1");
    expect(o.tracks.OTIO_SCHEMA).toBe("Stack.1");
    expect(o.tracks.children.map((c) => [c.name, c.kind])).toEqual([
      ["Picture", "Video"],
      ["Fills (placeholders)", "Video"],
      ["Voice", "Audio"],
      ["Music bed", "Audio"],
    ]);
    const length = (tr: { children: Record<string, any>[] }) => tr.children.reduce((n, c) => n + c.source_range.duration.value, 0);
    for (const tr of [o.tracks.children[0]!, o.tracks.children[2]!, o.tracks.children[3]!]) expect(length(tr)).toBe(plan.frames);
    const first = o.tracks.children[0]!.children[0]!;
    expect(first.OTIO_SCHEMA).toBe("Clip.2");
    expect(first.source_range.start_time).toEqual({ OTIO_SCHEMA: "RationalTime.1", rate: 30, value: plan.segments[0]!.in * 30 });
    expect(first.source_range.duration.value).toBe(plan.segments[0]!.frames);
    expect(first.media_references.DEFAULT_MEDIA.target_url).toBe("media/s1-picture.mp4");
    // The fill: a gap before it, then the named gap itself.
    const fills = o.tracks.children[1]!.children;
    expect(fills.map((c) => [c.OTIO_SCHEMA, c.name, c.source_range.duration.value])).toEqual([
      ["Gap.1", "", 30],
      ["Gap.1", "FILL f1 (broll): hands over a singing bowl", 45],
    ]);
    expect(o.tracks.markers[0]!.name).toBe("Hook h1");
    expect(o.tracks.markers.find((m) => m.name.startsWith("FILL"))!.marked_range.start_time.value).toBe(30);
  });
});
