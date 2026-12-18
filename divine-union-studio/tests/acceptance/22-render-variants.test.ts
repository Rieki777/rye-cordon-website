// M1 acceptance test 22 (docs/plans/m1-drop-and-uplevel.md 1.5; fake
// renderer): a piece with a checked EDL walks the flow. The master renders
// first, with its graphics layer, and nothing else does while the critic is
// not done; once it is, every other variant renders (shared variants once,
// the recaption on the render it names), and the piece walks on to review.
// A graphics failure falls back to libass and the variant still arrives.
import { eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { jobs, moments, pieces, renders } from "../../shared/db/schema.ts";
import { enqueue } from "../../shared/jobs.ts";
import { mineSubject } from "../../stations/12-direct/steps.ts";
import type { Version } from "../../shared/edl.ts";
import { rendersSource } from "../../stations/15-qc/renders-source.ts";
import { success } from "../helpers/fake-agent.ts";
import { criticAnswer, fakeTechnical } from "../helpers/fake-qc.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { EDL_ORDER, EDL_PIECE, EDL_SOURCE, edlFixture, sixBySix, wordsOf } from "../helpers/edl.ts";
import { FakeGraphics, FakeVariantRenderer, fakeMediaTools, putEdl } from "../helpers/fake-render.ts";
import { seedOrder } from "../helpers/order-plans.ts";

// 1.8's QC and critic run on the renders (technical QC measures only the layout here); the critic
// holds until the test lets it answer, so the variants wait for it.
let criticDone = false;

let t: TestApp;
let renderer: FakeVariantRenderer;
let graphics: FakeGraphics;
const words = wordsOf(sixBySix());

const v = (platform: Version["platform"], over: Partial<Version> = {}): Version => ({
  platform,
  hook: "h1",
  length: "full",
  aspect: "9:16",
  onscreen_text: "Your aura has been assessed.",
  ending: { kind: "loop", text: null },
  recaption_of: null,
  ...over,
});

beforeEach(async () => {
  criticDone = false;
  t = await makeTestApp();
  renderer = new FakeVariantRenderer();
  graphics = new FakeGraphics();
  Object.assign(t.app.ctx.deps, { variantRenderer: renderer, graphics, renderTools: fakeMediaTools(), qcRenders: rendersSource(t.db), qcTechnical: fakeTechnical().run });
  t.agent.otherwise((req) => (req.purpose === "critic" && criticDone ? success(criticAnswer()) : null));
  await seedOrder(t.db, t.blobs, { orderId: EDL_ORDER, status: "producing", sources: [{ sourceId: EDL_SOURCE, transcript: sixBySix() }] });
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
      v("tiktok"),
      v("instagram_reel"),
      v("facebook_reel", { onscreen_text: "Plainer words.", recaption_of: "instagram_reel" }),
      v("youtube_short", { hook: "h2", onscreen_text: "The aura tax, explained." }),
      v("linkedin", { aspect: "4:5", hook: "h2", onscreen_text: "The point, in one line." }),
    ],
  });
  await putEdl(t.blobs, edl);
  await t.db.insert(pieces).values({ id: EDL_PIECE, orderId: EDL_ORDER, n: 1, lane: "divine-union", series: null, format: "short", status: "queued", spec: { sources: [{ source_id: EDL_SOURCE, hint_lines: [] }] }, planVersion: 1, edlVersion: 1 });
  // 1.4's mining and Director already ran: the lane's mine job is done, the piece has its moment and EDL v1.
  const { id: mineJob } = await enqueue(t.db, { kind: "mine", subject: mineSubject(EDL_ORDER, "divine-union"), idempotencyKey: `mine:${mineSubject(EDL_ORDER, "divine-union")}:0`, laneId: "divine-union" });
  await t.db.update(jobs).set({ status: "done", finishedAt: new Date() }).where(eq(jobs.id, mineJob));
  await t.db.insert(moments).values({
    id: "01JMOMENT00000000000000001",
    orderId: EDL_ORDER,
    lane: "divine-union",
    sourceId: EDL_SOURCE,
    lineFrom: "s1:L1",
    lineTo: "s1:L3",
    wordFrom: "s1:w1",
    wordTo: "s1:w18",
    startSec: 1,
    endSec: 9,
    premise: "aura tax",
    momentType: "bit",
    standsAlone: true,
    fits: [EDL_PIECE],
    scores: {},
    pieceId: EDL_PIECE,
    ord: 1,
    picked: true,
  });
});
afterEach(() => t.cleanup());

const rows = () => t.db.select().from(renders).where(eq(renders.pieceId, EDL_PIECE));
/** Drivers look again after a while and failed jobs back off; the test doesn't wait. */
const wake = () => t.db.update(jobs).set({ runAfter: new Date(0) }).where(inArray(jobs.status, ["queued", "failed"]));

test("a checked EDL gives the master first, then the variants once the critic is done", async () => {
  await t.app.drain();
  // Only the master, with its HyperFrames layer, while the critic holds.
  expect(renderer.calls.map((c) => [c.key, c.role, c.graphics])).toEqual([["9x16-full-h1", "master", "hyperframes"]]);
  const [master] = await rows();
  expect(master).toMatchObject({ status: "done", role: "master", platforms: ["tiktok", "instagram_reel", "facebook_reel"], graphics: "hyperframes" });
  expect(master!.cuesKey && master!.timelineKey && master!.layoutKey && master!.contactKey && master!.hookSheetKey).toBeTruthy();
  expect(graphics.windows.length).toBeGreaterThan(0);
  expect((await t.db.select().from(pieces).where(eq(pieces.id, EDL_PIECE)))[0]?.step).toBe("critic");

  criticDone = true;
  await wake();
  await t.app.drain();
  const keys = renderer.calls.map((c) => c.key);
  // Shorts on h2 render once; LinkedIn's 4:5 takes h1 (hooks only on the primary aspect); Facebook re-captions Reels.
  expect(keys).toEqual(["9x16-full-h1", "9x16-full-h2", "4x5-full-h1"]);
  const all = await rows();
  expect(all.every((r) => r.status === "done")).toBe(true);
  expect(all.find((r) => r.variantKey === "4x5-full-h1")).toMatchObject({ width: 1080, height: 1350, platforms: ["linkedin"], role: "variant" });
  // On to 1.7's review step, where the piece waits for Rye.
  expect((await t.db.select().from(pieces).where(eq(pieces.id, EDL_PIECE)))[0]?.step).toBe("review");
});

test("a graphics layer that fails still gives a render, with libass captions, and says so", async () => {
  graphics.fail = new Error("chrome-headless-shell crashed");
  criticDone = true;
  for (let i = 0; i < 6; i++) {
    await t.app.drain(200);
    await wake();
  }
  const all = await rows();
  expect(all.length).toBe(3);
  expect(all.every((r) => r.status === "done" && r.graphics === "libass_fallback")).toBe(true);
  expect(all[0]!.flags.some((f) => f.startsWith("graphics_failed:"))).toBe(true);
  expect(all[0]!.flags).toContain("graphics_libass_fallback");
});

test("an overlay a frame short is never padded: the graphics job fails and the variant falls back to libass", async () => {
  graphics.short = 1;
  criticDone = true;
  for (let i = 0; i < 6; i++) {
    await t.app.drain(200);
    await wake();
  }
  const all = await rows();
  expect(all.every((r) => r.status === "done" && r.graphics === "libass_fallback")).toBe(true);
  expect(all[0]!.flags.find((f) => f.startsWith("graphics_failed:"))).toMatch(/frames, the window has/);
});

test("an EDL that failed Check (a fallback) is never rendered: the piece goes on to review with no render", async () => {
  const bad = edlFixture(words, { check: { ok: false, errors: ["C15: an em-dash in beat b1"], warnings: [], flags: [], rules: "check@1", checked_at: "2026-11-17T12:00:00.000Z" } });
  await putEdl(t.blobs, bad);
  criticDone = true;
  await t.app.drain();
  expect(renderer.calls).toEqual([]);
  expect(await rows()).toEqual([]);
  expect(await t.db.select().from(jobs).where(eq(jobs.kind, "render_piece"))).toEqual([]);
  const [piece] = await t.db.select().from(pieces).where(eq(pieces.id, EDL_PIECE));
  expect(piece).toMatchObject({ status: "in_review", step: "review" });
});

test("an EDL that crosses the lane wall fails the piece and is never rendered", async () => {
  const base = edlFixture(words);
  await putEdl(t.blobs, { ...base, sources: { ...base.sources, s2: { source_id: "01JSRCOTHER000000000000000", sync_group: null, offset_sec: 0, drift_ppm: 0 } } });
  await t.app.drain();
  expect(renderer.calls).toEqual([]);
  const [piece] = await t.db.select().from(pieces).where(eq(pieces.id, EDL_PIECE));
  expect(piece).toMatchObject({ status: "failed", failedStage: "render_master" });
  expect(piece!.lastError).toMatch(/lane wall/);
});
