// The review room's renders source (M1 1.7 over 1.5) on real MySQL with
// fixture renders: the newest attempt of each variant wins; a failed or
// still-rendering one says so; a fallback edit that failed Check shows
// Check's errors and no media; only the piece's own keys ever appear; the
// real fps and frame count reach the frame-note check; packages come from an
// injected source.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { pieces, renders } from "../../shared/db/schema.ts";
import { rendersOf, type PackageSource } from "../../shared/review-source.ts";
import { RendersReviewSource, newestPerVariant } from "../../stations/14-render/review-source.ts";
import { cuesVtt } from "../../stations/14-render/review-assets.ts";
import { createTestDb } from "../helpers/db.ts";
import { EDL_ORDER, EDL_PIECE, edlFixture, sixBySix, wordsOf } from "../helpers/edl.ts";
import { putEdl } from "../helpers/fake-render.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { seedRender } from "../helpers/render-rows.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

const words = wordsOf(sixBySix());
const OTHER = `${EDL_ORDER}-p02`;
let blobs: MemoryBlobStore;

const pieceRow = async (id = EDL_PIECE) => (await db.select().from(pieces)).find((p) => p.id === id)!;

beforeEach(async () => {
  for (const t of [pieces, renders]) await db.delete(t);
  blobs = new MemoryBlobStore();
  const edl = edlFixture(words, {
    variants: {
      hooks: [
        { id: "h1", hook_card: null, open_segment: null },
        { id: "h2", hook_card: "An aura tax.", open_segment: null },
      ],
      lengths: [{ id: "full", drop_segments: [] }],
      aspects: ["9:16", "4:5"],
    },
    versions: [
      { platform: "tiktok", hook: "h1", length: "full", aspect: "9:16", onscreen_text: null, ending: { kind: "loop", text: null }, recaption_of: null },
      { platform: "youtube_short", hook: "h2", length: "full", aspect: "9:16", onscreen_text: null, ending: { kind: "loop", text: null }, recaption_of: null },
      { platform: "linkedin", hook: "h1", length: "full", aspect: "4:5", onscreen_text: null, ending: { kind: "button", text: null }, recaption_of: null },
    ],
  });
  await putEdl(blobs, edl);
  await putEdl(blobs, { ...edl, piece_id: OTHER });
  for (const [id, n] of [[EDL_PIECE, 1], [OTHER, 2]] as const) {
    await db.insert(pieces).values({ id, orderId: EDL_ORDER, n, lane: "divine-union", series: null, format: "short", status: "in_review", spec: { intent: n === 1 ? "The aura tax" : "Another piece" }, planVersion: 1, edlVersion: 1 });
  }
});

const source = (packages?: PackageSource) => new RendersReviewSource({ blobs, ...(packages ? { packages } : {}) });
const allKeys = (m: unknown): string[] => JSON.stringify(m).match(/review\/[^"]+/g) ?? [];

describe("the piece's renders", () => {
  test("master, hook variants and platform renders, with the real fps and frame count", async () => {
    const master = await seedRender(db, blobs, EDL_PIECE, EDL_ORDER, { platforms: ["tiktok"], captions: true });
    const h2 = await seedRender(db, blobs, EDL_PIECE, EDL_ORDER, { role: "variant", variantKey: "9x16-full-h2", hookId: "h2", platforms: ["youtube_short"], fps: 29.97, frames: 359 });
    const wide = await seedRender(db, blobs, EDL_PIECE, EDL_ORDER, { role: "variant", variantKey: "4x5-full-h1", aspect: "4:5", platforms: ["linkedin"], width: 1080, height: 1350 });
    const m = await source().materials(db, await pieceRow());
    expect(m.title).toBe("The aura tax");
    expect(m.master).toMatchObject({ renderId: master.id, proxyKey: master.proxyKey, posterKey: master.posterKey, spriteKey: master.spriteKey, spriteVttKey: master.vttKey, fps: 30, frames: 360, width: 1080, height: 1920 });
    expect(m.master!.captionsKey).toMatch(/captions\.vtt$/);
    expect(m.hooks.map((h) => [h.id, h.label, h.media.renderId])).toEqual([
      ["h1", "Hook h1", master.id],
      ["h2", "h2: An aura tax.", h2.id],
    ]);
    // TikTok plays the master (no media of its own); Shorts and LinkedIn their own renders.
    expect(m.platforms.map((p) => [p.platform, p.label, p.media?.renderId ?? null])).toEqual([
      ["tiktok", "TikTok", null],
      ["youtube_short", "YouTube Shorts", h2.id],
      ["linkedin", "LinkedIn", wide.id],
    ]);
    expect(m.platforms[1]!.media).toMatchObject({ fps: 29.97, frames: 359 });
    // Frame notes are checked against these (1.7's rendersOf).
    expect(rendersOf(m).get(h2.id)?.media).toMatchObject({ fps: 29.97, frames: 359 });
    expect(m.segments).toEqual([
      { id: "g1", startFrame: 0, endFrame: 150, beat: "b1" },
      { id: "g2", startFrame: 150, endFrame: 360, beat: null },
    ]);
    expect(m.sheets).toEqual({ contactKey: master.contactKey, hookSheetKey: master.hookSheetKey });
    expect(m.notices).toEqual([]);
  });

  test("the newest attempt of each variant wins", async () => {
    await seedRender(db, blobs, EDL_PIECE, EDL_ORDER, { attempt: 1 });
    const second = await seedRender(db, blobs, EDL_PIECE, EDL_ORDER, { attempt: 2 });
    const m = await source().materials(db, await pieceRow());
    expect(m.master?.renderId).toBe(second.id);
    expect(m.hooks.map((h) => h.media.renderId)).toEqual([second.id]);
    expect(newestPerVariant(await db.select().from(renders)).map((r) => r.attempt)).toEqual([2]);
  });

  test("a master re-rendering, or a variant that failed, says so and shows no media for it", async () => {
    await seedRender(db, blobs, EDL_PIECE, EDL_ORDER, { attempt: 1 });
    await seedRender(db, blobs, EDL_PIECE, EDL_ORDER, { attempt: 2, status: "running" });
    await seedRender(db, blobs, EDL_PIECE, EDL_ORDER, { role: "variant", variantKey: "4x5-full-h1", aspect: "4:5", platforms: ["linkedin"], status: "failed", error: "ffmpeg exited with code 1\nmore" });
    const m = await source().materials(db, await pieceRow());
    expect(m.master).toBeNull();
    expect(m.sheets).toBeNull();
    expect(m.notices).toEqual(["The master is still rendering", "LinkedIn failed to render: ffmpeg exited with code 1"]);
    expect(m.platforms.find((p) => p.platform === "linkedin")!.media).toBeNull();
  });

  test("H6: media R2 deleted under the storage rules says so instead of a broken player", async () => {
    const master = await seedRender(db, blobs, EDL_PIECE, EDL_ORDER, { platforms: ["tiktok"] });
    const variant = await seedRender(db, blobs, EDL_PIECE, EDL_ORDER, { role: "variant", variantKey: "4x5-full-h1", aspect: "4:5", platforms: ["linkedin"] });
    await blobs.delete(master.proxyKey!);
    await blobs.delete(variant.proxyKey!);
    await blobs.delete(master.contactKey!);
    const m = await source().materials(db, await pieceRow());
    expect(m.master).toBeNull();
    expect(m.platforms.find((p) => p.platform === "linkedin")!.media).toBeNull();
    expect(m.notices).toEqual(["This media expired under the storage rules (60 days). Redo re-renders it."]);
    expect(m.sheets).toEqual({ contactKey: null, hookSheetKey: master.hookSheetKey });
  });

  test("nothing rendered yet", async () => {
    const m = await source().materials(db, await pieceRow());
    expect([m.master, m.hooks, m.notices]).toEqual([null, [], ["Not rendered yet"]]);
  });

  test("a fallback edit that failed Check shows Check's errors and no media", async () => {
    const edl = edlFixture(words);
    await putEdl(blobs, { ...edl, made_by: "fallback", check: { ...edl.check, ok: false, errors: ["C03 g1: fade_ms 90", "C08 9:16: the caption box is outside the safe zone"] } });
    await seedRender(db, blobs, EDL_PIECE, EDL_ORDER);
    const m = await source().materials(db, await pieceRow());
    expect(m.master).toBeNull();
    expect(m.platforms).toEqual([]);
    expect(m.notices).toEqual(["This edit failed Check, so it wasn't rendered: C03 g1: fade_ms 90; C08 9:16: the caption box is outside the safe zone"]);
  });

  test("lane wall: only the piece's own keys, never another piece's", async () => {
    await seedRender(db, blobs, EDL_PIECE, EDL_ORDER);
    const theirs = await seedRender(db, blobs, OTHER, EDL_ORDER, { role: "variant", variantKey: "9x16-full-h2", hookId: "h2", platforms: ["youtube_short"] });
    const m = await source().materials(db, await pieceRow());
    const keys = allKeys(m);
    expect(keys.length).toBeGreaterThan(5);
    expect(keys.every((k) => k.startsWith(`review/${EDL_ORDER}/${EDL_PIECE}/`))).toBe(true);
    expect(rendersOf(m).has(theirs.id)).toBe(false);
  });
});

describe("packages (1.6b's seam)", () => {
  test("an injected source puts each package on its platform and takes its edits", async () => {
    await seedRender(db, blobs, EDL_PIECE, EDL_ORDER);
    const edits: string[] = [];
    const packages: PackageSource = {
      packagesOf: async () => [{ platform: "tiktok", packageId: "pkg-1", fields: { caption: "The aura tax is due." }, lint: ["price_too_plausible"] }],
      editPackage: async (_c, id, fields) => {
        edits.push(id);
        return { pieceId: EDL_PIECE, platform: "tiktok", before: { caption: "x" }, after: fields };
      },
    };
    const s = source(packages);
    const m = await s.materials(db, await pieceRow());
    expect(m.platforms[0]).toMatchObject({ platform: "tiktok", packageId: "pkg-1", fields: { caption: "The aura tax is due." }, lint: ["price_too_plausible"] });
    expect(m.platforms[1]).toMatchObject({ platform: "youtube_short", packageId: null, fields: {} });
    expect(await s.editPackage(db, "pkg-1", { caption: "y" })).toMatchObject({ platform: "tiktok" });
    expect(edits).toEqual(["pkg-1"]);
    expect(await source().editPackage(db, "pkg-1", { caption: "y" })).toBeNull();
  });
});

test("captions the file doesn't burn in, as WebVTT", () => {
  expect(cuesVtt([{ text: "There is a *tax* on auras.", start: 0.2, end: 1.5 }])).toBe("WEBVTT\n\n1\n00:00:00.200 --> 00:00:01.500\nThere is a <i>tax</i> on auras.\n");
});
