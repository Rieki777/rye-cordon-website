// WP 1.5: the virtual camera. The crop path stays in frame, changes only in
// word gaps, holds within the lane ceiling, follows the diarized speaker.
import { describe, expect, test } from "vitest";
import type { FaceBox } from "../../stations/09-normalize/faces.ts";
import { cropOf, frameSegment, fullCrop, resolveMode, sendcmdFile, wordGaps, type CropPiece, type FramingInput, type FramingWord } from "../../stations/14-render/framing.ts";

const LANDSCAPE = { width: 1920, height: 1080 };
const VERTICAL = { width: 1080, height: 1920 };

/** Words of 0.3 s with 0.1 s between, a 0.6 s pause every `every` words; speaker by a function of the index. */
function talk(from: number, to: number, every = 6, speaker: (i: number) => number = () => 0): FramingWord[] {
  const out: FramingWord[] = [];
  let t = from;
  let i = 0;
  while (t + 0.3 <= to) {
    out.push({ start: t, end: t + 0.3, speaker: speaker(i) });
    i++;
    t += 0.3 + (i % every === 0 ? 0.6 : 0.05);
  }
  return out;
}

/** A face track at 5 fps: speaker 0 on the left, speaker 1 on the right. */
function faces(from: number, to: number, opts: { drift?: number } = {}): FaceBox[] {
  const out: FaceBox[] = [];
  for (let t = from; t <= to; t += 0.2) {
    const d = (opts.drift ?? 0) * (t - from);
    out.push({ t, x: 0.18 + d, y: 0.25, w: 0.12, h: 0.22, score: 0.9, luma: 0.5, speaker: 0 });
    out.push({ t, x: 0.7, y: 0.27, w: 0.12, h: 0.22, score: 0.9, luma: 0.5, speaker: 1 });
  }
  return out;
}

const base = (over: Partial<FramingInput> = {}): FramingInput => ({
  source: LANDSCAPE,
  output: VERTICAL,
  mode: "auto",
  inSec: 10,
  outSec: 30,
  fps: 30,
  faces: faces(9, 31),
  words: talk(10, 30),
  shots: [],
  ceilingSec: 6,
  ...over,
});

const crops = (pieces: ReturnType<typeof frameSegment>): CropPiece[] => pieces.filter((p): p is CropPiece => p.kind === "crop");

/** Every frame index (from the segment's start) that falls inside a word gap. */
function gapFrames(input: FramingInput): Set<number> {
  const set = new Set<number>();
  for (const [a, b] of wordGaps(input.words)) for (let k = Math.ceil((a - input.inSec) * input.fps); k <= Math.floor((b - input.inSec) * input.fps); k++) set.add(k);
  return set;
}

describe("the crop path", () => {
  test("stays in frame, every frame, at every size", () => {
    const input = base({ faces: faces(9, 31, { drift: -0.02 }) });
    const pieces = crops(frameSegment(input));
    expect(pieces.length).toBeGreaterThan(1);
    for (const p of pieces) {
      expect(p.path).toHaveLength(p.to - p.from);
      for (const pos of p.path) {
        expect(pos.x).toBeGreaterThanOrEqual(0);
        expect(pos.y).toBeGreaterThanOrEqual(0);
        expect(pos.x + p.crop.width).toBeLessThanOrEqual(LANDSCAPE.width);
        expect(pos.y + p.crop.height).toBeLessThanOrEqual(LANDSCAPE.height);
      }
    }
    // The pieces cover the segment back to back.
    expect(pieces[0]!.from).toBe(0);
    pieces.slice(1).forEach((p, i) => expect(p.from).toBe(pieces[i]!.to));
    expect(pieces.at(-1)!.to).toBe(600);
  });

  test("size changes and cuts land only in word gaps", () => {
    const input = base({ words: talk(10, 30, 6, (i) => Math.floor(i / 9) % 2) });
    const pieces = crops(frameSegment(input));
    const gaps = gapFrames(input);
    for (const p of pieces.slice(1)) expect(gaps.has(p.from) || gaps.has(p.from - 1)).toBe(true);
    // A jump bigger than the spring moves in one frame is a cut, and only in a gap.
    for (const p of pieces) {
      for (let i = 1; i < p.path.length; i++) {
        const step = Math.hypot(p.path[i]!.x - p.path[i - 1]!.x, p.path[i]!.y - p.path[i - 1]!.y);
        if (step > 40) expect(gaps.has(p.from + i)).toBe(true);
      }
    }
  });

  test("no shot size holds past the lane ceiling, and it never opens on a wide", () => {
    const input = base({ ceilingSec: 5 });
    const pieces = crops(frameSegment(input));
    expect(pieces[0]!.size).not.toBe("wide");
    for (const p of pieces) expect((p.to - p.from) / input.fps).toBeLessThanOrEqual(5 + 1e-9);
    // Sizes alternate.
    pieces.slice(1).forEach((p, i) => expect(p.size).not.toBe(pieces[i]!.size));
  });

  test("follows the speaker diarization names", () => {
    // Speaker 0 (left) for the first 10 s, then speaker 1 (right).
    const words = talk(10, 30, 6, (i) => (i < 22 ? 0 : 1));
    const input = base({ words, ceilingSec: 30 });
    const [p] = crops(frameSegment(input));
    const centerAt = (k: number) => (p!.path[k]!.x + p!.crop.width / 2) / LANDSCAPE.width;
    expect(centerAt(30)).toBeLessThan(0.4);
    expect(centerAt(p!.path.length - 1)).toBeGreaterThan(0.6);
  });

  test("a nod inside the dead zone never moves the frame", () => {
    const steady = faces(9, 31).map((f, i) => (f.speaker === 0 ? { ...f, x: f.x + (i % 4 === 0 ? 0.004 : 0) } : f));
    const [p] = crops(frameSegment(base({ faces: steady, ceilingSec: 30 })));
    expect(new Set(p!.path.map((q) => q.x)).size).toBe(1);
  });

  test("explicit EDL shots win over the camera's own plan", () => {
    const words = talk(10, 30);
    const gapEnd = wordGaps(words)[1]![0];
    const pieces = crops(frameSegment(base({ words, shots: [{ at: null, size: "medium" }, { at: gapEnd, size: "close" }], ceilingSec: 3 })));
    expect(pieces.map((p) => p.size)).toEqual(["medium", "close"]);
  });
});

describe("modes", () => {
  test("no faces: a landscape source fits a vertical frame, a vertical one center-crops", () => {
    expect(resolveMode({ ...base({ faces: [] }) })).toBe("fit");
    expect(resolveMode({ ...base({ faces: [], source: VERTICAL }) })).toBe("center");
    expect(frameSegment(base({ faces: [] }))).toEqual([{ kind: "fit", from: 0, to: 600 }]);
  });

  test("a two-shot frames both faces when they fit, and fits the picture when they don't", () => {
    const close = faces(9, 31).map((f) => ({ ...f, x: f.speaker === 0 ? 0.4 : 0.5 }));
    expect(resolveMode(base({ mode: "two_shot", faces: close }))).toBe("two_shot");
    expect(resolveMode(base({ mode: "two_shot" }))).toBe("fit");
    const [p] = crops(frameSegment(base({ mode: "two_shot", faces: close })));
    expect(p!.size).toBe("wide");
  });

  test("crop sizes keep the output's shape and stay even", () => {
    expect(fullCrop(LANDSCAPE, VERTICAL)).toEqual({ width: 606, height: 1080 });
    const c = cropOf(LANDSCAPE, VERTICAL, "close");
    expect(c.width % 2).toBe(0);
    expect(Math.abs(c.width / c.height - 9 / 16)).toBeLessThan(0.01);
  });

  test("the sendcmd file has one command per change", () => {
    const piece: CropPiece = { kind: "crop", from: 0, to: 3, size: "medium", crop: { width: 100, height: 100 }, path: [{ x: 10, y: 20 }, { x: 10, y: 20 }, { x: 12, y: 20 }] };
    expect(sendcmdFile(piece, 30)).toBe("0.0000 crop@fr x 10, crop@fr y 20;\n0.0500 crop@fr x 12, crop@fr y 20;\n");
  });
});
