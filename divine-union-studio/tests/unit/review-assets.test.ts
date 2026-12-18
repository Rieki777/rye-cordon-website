// WP 1.5 review fix 7: review assets for a long-form stay inside JPEG's
// 65,500 px limit; a short keeps a frame every 3 s and every beat.
import { describe, expect, test } from "vitest";
import { JPEG_MAX_SIDE, MAX_CONTACT_TILES, SHEET_MAX_EDGE, contactFrames, contactLayout, sheetFit, spriteStep, SPRITE_COLS, SPRITE_WIDTH } from "../../stations/14-render/review-assets.ts";

describe("the contact sheet", () => {
  test("a 40-minute long-form with a beat a minute: at most 60 tiles, under JPEG's limit, beats kept", () => {
    const beats = Array.from({ length: 40 }, (_, i) => i * 60 + 12.5);
    const frames = contactFrames(beats, 40 * 60, 30);
    expect(frames.length).toBeLessThanOrEqual(MAX_CONTACT_TILES);
    expect(frames.length).toBeGreaterThan(40);
    expect(new Set(frames).size).toBe(frames.length);
    expect(frames.every((f) => f >= 0 && f < 40 * 60 * 30)).toBe(true);
    // Half the tiles at most go to beats; every one of these 30 kept is a real beat frame.
    const beatFrames = new Set(beats.map((b) => Math.round(b * 30)));
    expect(frames.filter((f) => beatFrames.has(f)).length).toBeGreaterThanOrEqual(20);
    for (const portrait of [true, false]) {
      const g = contactLayout(frames.length, portrait);
      expect(g.height).toBeLessThan(JPEG_MAX_SIDE);
      expect(g.width).toBeLessThan(JPEG_MAX_SIDE);
    }
    // Before the fix: 800 frames, 134 rows of 640 px = 85,760 px.
    expect(contactLayout(800, true).height).toBeGreaterThan(JPEG_MAX_SIDE);
  });

  test("a 30 s short keeps every beat and a frame every 3 s", () => {
    const frames = contactFrames([1.2, 7.5], 30, 30);
    expect(frames).toEqual(expect.arrayContaining([36, 225, 0, 90, 180, 270, 360, 450, 540, 630, 720, 810]));
    expect(frames.length).toBe(13);
  });

  // M1 1.8: the critic's images are at most 1568 px on the long edge.
  test("the critic's sheets fit 1568 px on the long edge, even sides; a small one is left alone", () => {
    expect(SHEET_MAX_EDGE).toBe(1568);
    expect(sheetFit(2160, 640)).toEqual({ width: 1568, height: 464 });
    expect(sheetFit(2160, 3200)).toEqual({ width: 1058, height: 1568 });
    expect(sheetFit(1440, 640)).toBeNull();
    for (const portrait of [true, false]) {
      const g = contactLayout(40, portrait);
      const f = sheetFit(g.width, g.height) ?? g;
      expect(Math.max(f.width, f.height)).toBeLessThanOrEqual(1568);
    }
  });

  test("the sprite sheet of a 40-minute piece stays small too", () => {
    const step = spriteStep(40 * 60);
    const tiles = Math.ceil((40 * 60) / step);
    const rows = Math.ceil(tiles / SPRITE_COLS);
    expect(rows * Math.round((SPRITE_WIDTH * 1080) / 1920)).toBeLessThan(JPEG_MAX_SIDE);
  });
});
