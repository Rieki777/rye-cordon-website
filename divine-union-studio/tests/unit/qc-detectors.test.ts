// QC's detectors (WP 1.8): the parsers read what ffmpeg prints, and the pure
// checks sort what they find into fails and flags.
import { describe, expect, test } from "vitest";
import {
  avIssues,
  blackIssues,
  cutRateIssues,
  cutsOf,
  deadAirIssues,
  endCardIssues,
  excused,
  faceLumaIssues,
  fillIssues,
  flickerIssues,
  freezeIssues,
  frozenStartIssues,
  loudnessIssues,
  medianOffsetMs,
  parseBlack,
  parseEbur128,
  parseFreeze,
  parseSilence,
  passes,
  profileIssues,
  textIssues,
  voiceIssues,
  type LumaFrame,
  type QcLayout,
} from "../../stations/15-qc/detectors.ts";
import { profileFor } from "../../stations/15-qc/technical.ts";

// Real lines from ffmpeg 8.1 (the same format as 5.1 and 7.1).
const LOG = `[Parsed_silencedetect_0 @ 000001ef5699cec0] silence_start: 0.814375
[Parsed_silencedetect_0 @ 000001ef5699cec0] silence_end: 1.002542 | silence_duration: 0.188167
[Parsed_blackdetect_0 @ 000001ef572eba00] black_start:3 black_end:4 black_duration:1
[Parsed_freezedetect_1 @ 000001ef572ec380] lavfi.freezedetect.freeze_start: 4.033333
[Parsed_freezedetect_1 @ 000001ef572ec380] lavfi.freezedetect.freeze_duration: 2.5
[Parsed_freezedetect_1 @ 000001ef572ec380] lavfi.freezedetect.freeze_end: 6.533333
[Parsed_freezedetect_1 @ 000001ef572ec380] lavfi.freezedetect.freeze_start: 7.5
[Parsed_silencedetect_0 @ 000001ef5699cec0] silence_start: 8.810812
[Parsed_ebur128_1 @ 000001ef57256c80] Summary:

  Integrated loudness:
    I:         -24.2 LUFS
    Threshold: -34.2 LUFS

  Loudness range:
    LRA:         0.1 LU
    Threshold: -44.2 LUFS

  True peak:
    Peak:      -13.8 dBFS
`;

describe("parsers", () => {
  test("black, freeze and silence ranges; an open one runs to the end", () => {
    expect(parseBlack(LOG)).toEqual([{ start: 3, end: 4 }]);
    expect(parseFreeze(LOG, 9)).toEqual([
      { start: 4.033333, end: 6.533333 },
      { start: 7.5, end: 9 },
    ]);
    expect(parseSilence(LOG, 9.5)).toEqual([
      { start: 0.814375, end: 1.002542 },
      { start: 8.810812, end: 9.5 },
    ]);
  });
  test("ebur128's summary", () => {
    expect(parseEbur128(LOG)).toEqual({ i: -24.2, tp: -13.8, lra: 0.1 });
    expect(parseEbur128("no summary here")).toBeNull();
  });
});

describe("loudness", () => {
  const target = { lufs: -14, truePeakDb: -1.5 };
  test("within 1 LU and under -1 dBTP passes", () => {
    expect(loudnessIssues({ i: -14.6, tp: -1.2, lra: 4 }, target)).toEqual([]);
  });
  test("a miss is auto-fixable with the gain that fixes it; a hot peak too", () => {
    const out = loudnessIssues({ i: -18, tp: -0.4, lra: 4 }, target);
    expect(out.map((i) => [i.code, i.class, i.fail])).toEqual([
      ["loudness", "auto", true],
      ["true_peak", "auto", true],
    ]);
    expect(out[0]!.data).toEqual({ gain_db: 4 });
  });
});

describe("black, freeze and dead air", () => {
  test("black over 0.5 s fails; inside an intended fade it passes", () => {
    expect(blackIssues([{ start: 2, end: 2.4 }])).toEqual([]);
    expect(blackIssues([{ start: 2, end: 3 }]).map((i) => i.code)).toEqual(["black"]);
    expect(blackIssues([{ start: 9, end: 10 }], [{ start: 9, end: 10 }])).toEqual([]);
  });
  test("a freeze over 3 s fails unless it is a protected hold", () => {
    expect(freezeIssues([{ start: 1, end: 3.5 }], [])).toEqual([]);
    expect(freezeIssues([{ start: 1, end: 5 }], []).map((i) => i.code)).toEqual(["freeze"]);
    expect(freezeIssues([{ start: 1, end: 5 }], [{ start: 1.1, end: 5 }])).toEqual([]);
  });
  test("dead air: Divine Union's protected pauses pass, and nothing longer than them", () => {
    const pause = { start: 4, end: 6 };
    expect(deadAirIssues([{ start: 4.05, end: 6.1 }], [pause], "divine-union")).toEqual([]);
    expect(deadAirIssues([{ start: 4.05, end: 7 }], [pause], "divine-union").map((i) => i.code)).toEqual(["dead_air"]);
    // Outside a pause: 1.5 s in Divine Union, 1.2 s in the sincere lanes.
    expect(deadAirIssues([{ start: 1, end: 2.4 }], [], "divine-union")).toEqual([]);
    expect(deadAirIssues([{ start: 1, end: 2.4 }], [], "regen-civics").map((i) => i.class)).toEqual(["rye"]);
    expect(excused({ start: 3.8, end: 6.2 }, [pause])).toBe(true);
  });
});

const still = (n: number, mean = 100): LumaFrame[] => Array.from({ length: n }, (_, i) => ({ mean, diff: i === 0 ? 255 : 0 }));
const moving = (n: number, mean = 100): LumaFrame[] => Array.from({ length: n }, () => ({ mean, diff: 3 }));

describe("the gray decode", () => {
  test("W10: a clip held on its first frame more than 2 frames is flagged, 2 is fine", () => {
    const frames = [...moving(30), { mean: 90, diff: 60 }, ...still(4).slice(1), ...moving(20)];
    const two = [...moving(30), { mean: 90, diff: 60 }, { mean: 90, diff: 0 }, ...moving(20)];
    const flagged = frozenStartIssues(frames, [{ frame: 0, clip: "g1" }, { frame: 30, clip: "g2" }], 30);
    expect(flagged.map((i) => [i.code, i.fail, i.at, i.data?.frames])).toEqual([["frozen_first_frame", false, 1, 4]]);
    expect(frozenStartIssues(two, [{ frame: 30, clip: "g2" }], 30)).toEqual([]);
  });
  test("cuts are jumps; a flicker is a jump that comes straight back, never a cut", () => {
    const frames: LumaFrame[] = [...moving(10), { mean: 160, diff: 60 }, ...moving(10, 160)];
    expect(cutsOf(frames)).toEqual([10]);
    expect(flickerIssues(frames, 30, cutsOf(frames))).toEqual([]);
    const flick: LumaFrame[] = [...moving(10), { mean: 130, diff: 10 }, { mean: 100, diff: 10 }, ...moving(10)];
    expect(flickerIssues(flick, 30, cutsOf(flick)).map((i) => [i.code, i.fail])).toEqual([["flicker", false]]);
  });
  test("cut rate: flagged only when it misses the edit by half and by more than two", () => {
    expect(cutRateIssues(5, 4, 30)).toEqual([]);
    expect(cutRateIssues(12, 4, 30).map((i) => i.code)).toEqual(["cut_rate"]);
  });
});

const LAYOUT: QcLayout = {
  width: 1080,
  height: 1920,
  safe: { x: 60, y: 210, w: 900, h: 1290 },
  items: [
    { id: "c1", kind: "caption", text: "There is a tax on auras.", start: 1, end: 3, box: { x: 120, y: 1300, w: 840, h: 160 } },
    { id: "b1", kind: "hook_card", text: "Your aura has been assessed.", start: 0, end: 2.5, box: { x: 120, y: 300, w: 840, h: 200 } },
  ],
};

describe("text and faces", () => {
  test("every box inside the safe zone and off every face passes", () => {
    const faces = [{ t: 1.5, box: { x: 400, y: 700, w: 300, h: 360 }, luma: 0.5 }];
    expect(textIssues(LAYOUT, faces)).toEqual([]);
  });
  test("a caption below the safe zone is the Director's to fix, with the side it fell off", () => {
    const low = { ...LAYOUT, items: [{ ...LAYOUT.items[0]!, box: { x: 120, y: 1450, w: 840, h: 160 } }] };
    const out = textIssues(low, null);
    expect(out.map((i) => [i.code, i.class, i.fail, i.target, i.data])).toEqual([["text_outside_safe", "director", true, { item: "c1", kind: "caption" }, { side: "bottom" }]]);
  });
  test("a hook card over a face, with the face's half", () => {
    const faces = [{ t: 1, box: { x: 400, y: 350, w: 300, h: 360 }, luma: 0.5 }];
    const out = textIssues(LAYOUT, faces);
    expect(out.map((i) => [i.code, i.target?.item, i.at, i.data?.face_side])).toEqual([["text_on_face", "b1", 1, "top"]]);
  });
  test("face luma across cuts", () => {
    const faces = [0.5, 0.52, 0.2, 0.22].map((luma, i) => ({ t: i, box: { x: 0, y: 0, w: 1, h: 1 }, luma }));
    const segs = [{ id: "g1", start: 0, end: 2 }, { id: "g2", start: 2, end: 4 }];
    expect(faceLumaIssues(faces, segs).issues.map((i) => i.code)).toEqual(["face_luma"]);
    expect(faceLumaIssues(faces.map((f) => ({ ...f, luma: 0.5 })), segs).issues).toEqual([]);
  });
  test("a layout at another size is scaled into the render's pixels before faces and the profile's zone", () => {
    // The same layout at half size (540x960) on a 1080x1920 render.
    const half: QcLayout = { width: 540, height: 960, safe: { x: 30, y: 105, w: 450, h: 645 }, items: [{ ...LAYOUT.items[1]!, box: { x: 60, y: 150, w: 420, h: 100 } }] };
    const face = [{ t: 1, box: { x: 400, y: 350, w: 300, h: 360 }, luma: 0.5 }];
    const profile = { x: 60, y: 210, w: 900, h: 1290 };
    expect(textIssues(half, face, profile, { width: 1080, height: 1920 }).map((i) => [i.code, i.data?.face_side])).toEqual([["text_on_face", "top"]]);
    // Unscaled, the half-size box would miss the face and sit outside the profile's zone.
    expect(textIssues(half, face, profile).map((i) => i.code)).toEqual(["text_outside_safe"]);
  });
  test("an end card under 1.5 s is a flag", () => {
    const card = { ...LAYOUT, items: [{ id: "e1", kind: "end_card", text: "", start: 9, end: 10, box: { x: 120, y: 300, w: 840, h: 200 } }] };
    expect(endCardIssues(card).map((i) => [i.code, i.fail])).toEqual([["end_card_short", false]]);
  });
});

describe("live spine", () => {
  const speech = [{ start: 1, end: 4 }];
  test("a cutaway over talking with a face on screen is flagged; an overlay is not; no talking, no flag", () => {
    const faces = [{ t: 2, box: { x: 0, y: 0, w: 10, h: 10 }, luma: 0.5 }];
    const fills = [
      { id: "f1", kind: "cutaway", start: 1.5, end: 3 },
      { id: "f2", kind: "overlay", start: 1.5, end: 3 },
      { id: "f3", kind: "broll", start: 5, end: 6 },
    ];
    expect(fillIssues(fills, speech, faces).map((i) => [i.code, i.target?.item, i.fail])).toEqual([["fill_covers_talking", "f1", false]]);
  });
  test("with no face model, words alone", () => {
    expect(fillIssues([{ id: "f1", kind: "cutaway", start: 1.5, end: 3 }], speech, null).length).toBe(1);
    expect(fillIssues([{ id: "f1", kind: "cutaway", start: 1.5, end: 3 }], speech, [])).toEqual([]);
  });
});

describe("the file against its profile", () => {
  const p = profileFor(["youtube_short", "tiktok", "instagram_reel"]);
  const good = { formatName: "mov,mp4,m4a,3gp,3g2,mj2", videoCodec: "h264", audioCodec: "aac", width: 1080, height: 1920, fps: 30, durationSec: 40, bytes: 50e6 };
  test("the strictest of the platforms it serves", () => {
    expect(p).toMatchObject({ width: 1080, height: 1920, durationSec: { min: 3, max: 180 }, lufs: -14, truePeakDb: -1.5, container: "mp4" });
  });
  test("a good file passes; each miss is named", () => {
    expect(profileIssues(good, p, 40)).toEqual([]);
    const bad = profileIssues({ ...good, formatName: "matroska,webm", videoCodec: "hevc", width: 720, fps: 15, durationSec: 240, bytes: 9e12 }, p);
    expect(bad.map((i) => i.code)).toEqual(["container", "codec", "size", "fps", "duration", "file_size"]);
    expect(profileIssues({ ...good, durationSec: 38 }, p, 40).map((i) => i.code)).toEqual(["duration"]);
  });
});

describe("A/V and the voice", () => {
  test("the median of the confident offsets; over 40 ms is auto-fixable with the offset", () => {
    expect(medianOffsetMs([null, 118, 122, 121])).toBe(121);
    expect(medianOffsetMs([null])).toBeNull();
    expect(avIssues(30)).toEqual([]);
    expect(avIssues(120).map((i) => [i.code, i.class, i.data])).toEqual([["av_offset", "auto", { offset_ms: 120 }]]);
    expect(avIssues(-60)[0]!.message).toContain("60 ms early");
  });
  test("a voice worse than its source is a flag", () => {
    expect(voiceIssues([{ segment: "g1", before: 20, after: 19 }])).toEqual([]);
    expect(voiceIssues([{ segment: "g1", before: 20, after: 12 }]).map((i) => [i.code, i.fail])).toEqual([["voice_worse", false]]);
  });
  test("flags never fail a render", () => {
    expect(passes(voiceIssues([{ segment: "g1", before: 20, after: 12 }]))).toBe(true);
    expect(passes(avIssues(120))).toBe(false);
  });
});
