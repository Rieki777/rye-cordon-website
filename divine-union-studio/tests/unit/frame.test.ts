// M1 1.7: the review room's frame math (web/src/review/frame.ts) and the
// feed's gestures. A note says "frame 412" and means the frame Rye saw.
import { expect, test } from "vitest";
import { clampFrame, fraction, frameAt, frameDuring, seekTime, stepFrame, timecode } from "../../web/src/review/frame.ts";
import { gestureOf } from "../../web/src/review/gestures.ts";

test("a frame's presentation time is that frame, at common rates", () => {
  for (const fps of [24, 25, 30, 60, 30000 / 1001]) {
    for (const f of [0, 1, 29, 412, 1349]) expect([fps, frameAt(f / fps, fps)]).toEqual([fps, f]);
  }
});

test("iOS float error in mediaTime still lands on the right frame", () => {
  // WebKit reports 412/30 = 13.7333... as a hair under or over.
  expect(frameAt(13.733332, 30)).toBe(412);
  expect(frameAt(13.733335, 30)).toBe(412);
  expect(frameAt(0.0333333, 30)).toBe(1);
  expect(frameAt(0.999999 / 30, 30)).toBe(1);
  // 29.97: frame 1000 is 33.3666... s.
  expect(frameAt(33.36666, 30000 / 1001)).toBe(1000);
});

test("a stream that doesn't start at 0 counts from its first frame", () => {
  const start = 0.021333; // a 1024-sample AAC priming offset, as some encoders leave it
  expect(frameAt(start, 30, start)).toBe(0);
  expect(frameAt(start + 412 / 30, 30, start)).toBe(412);
  expect(frameAt(0, 30, start)).toBe(0);
  expect(seekTime(412, 30, start)).toBeCloseTo(start + 412.5 / 30, 9);
});

test("seeking lands inside the frame, and reading it back gives the frame", () => {
  for (const fps of [24, 30, 30000 / 1001, 60]) {
    for (const f of [0, 7, 412, 1799]) {
      const t = seekTime(f, fps, 0.5);
      expect(frameDuring(t, fps, 0.5)).toBe(f);
      expect(t).toBeGreaterThan(0.5 + f / fps);
      expect(t).toBeLessThan(0.5 + (f + 1) / fps);
    }
  }
});

test("currentTime without a frame callback: the frame that started at or before it", () => {
  expect(frameDuring(412 / 30, 30)).toBe(412);
  expect(frameDuring(412 / 30 - 1e-9, 30)).toBe(412);
  expect(frameDuring(412.9 / 30, 30)).toBe(412);
  expect(frameDuring(-1, 30)).toBe(0);
});

test("stepping stays inside the render", () => {
  expect(stepFrame(0, -1, 100)).toBe(0);
  expect(stepFrame(99, 1, 100)).toBe(99);
  expect(stepFrame(10, 1, 100)).toBe(11);
  expect(clampFrame(4.6, 100)).toBe(5);
  expect(clampFrame(3, 0)).toBe(0);
  expect(fraction(50, 101)).toBe(0.5);
});

test("timecodes read like the server's", () => {
  expect(timecode(412, 30)).toBe("0:13.7");
  expect(timecode(0, 30)).toBe("0:00.0");
  expect(timecode(30 * 75, 30)).toBe("1:15.0");
});

test("the feed's gestures: right approves, left redoes, a still long press pins a note, a scroll is nothing", () => {
  expect(gestureOf({ dx: 120, dy: 10, ms: 300 })).toBe("approve");
  expect(gestureOf({ dx: -120, dy: -20, ms: 300 })).toBe("redo");
  expect(gestureOf({ dx: 50, dy: 0, ms: 60 })).toBe("approve");
  expect(gestureOf({ dx: 50, dy: 0, ms: 400 })).toBeNull();
  expect(gestureOf({ dx: 90, dy: 200, ms: 300 })).toBeNull();
  expect(gestureOf({ dx: 3, dy: 2, ms: 650 })).toBe("note");
  expect(gestureOf({ dx: 3, dy: 2, ms: 120 })).toBeNull();
});
