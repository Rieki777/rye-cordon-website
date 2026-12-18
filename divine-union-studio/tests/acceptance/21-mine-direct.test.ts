// M1 acceptance test 21 (docs/plans/m1-drop-and-uplevel.md 1.4): a planned
// order with two sources and fake runs gets moments, a stitched piece and
// checked EDLs. The order is planned and approved as Rye would (G0), then the
// worker drains: one mine job for the lane, one direct job per piece, every
// later step passing through until its package lands, up to 1.7's review.
import { asc, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { getJson } from "../../shared/blob.ts";
import { agentRuns, edls, jobs, moments, pieces } from "../../shared/db/schema.ts";
import { Edl, edlKey } from "../../shared/edl.ts";
import { latestGate } from "../../shared/gates.ts";
import { button } from "../helpers/events.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { timedTranscript } from "../helpers/edl.ts";
import { success } from "../helpers/fake-agent.ts";
import { studioResponder } from "../helpers/fake-studio.ts";
import { SPOKEN_A, SPOKEN_B } from "../helpers/mining.ts";
import { ORDER_ID, SOURCE_A, SOURCE_B, modelPiece, routeOut, seedOrder } from "../helpers/order-plans.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

test("a planned order with two videos gets moments, a stitched piece and checked EDLs", async () => {
  await seedOrder(t.db, t.blobs, {
    status: "submitted",
    briefText: "One short that pulls both videos together, and two shorts from the first.",
    sources: [
      { sourceId: SOURCE_A, transcript: timedTranscript(SPOKEN_A) },
      { sourceId: SOURCE_B, transcript: timedTranscript(SPOKEN_B) },
    ],
  });
  const short = { length_sec: { min: 3, max: 30 } };
  t.agent.enqueue(
    success(routeOut([{ lane: "divine-union", series: null, ask: "a short across both videos and two from the first", videos: [1, 2] }])),
    success({
      pieces: [modelPiece({ ...short, intent: "The aura tax, from both rooms", videos: [{ video: 1, hint_lines: [] }, { video: 2, hint_lines: [] }] }), modelPiece({ ...short, count: 2, intent: "Two notices from the Ministry" })],
      shoot_list: [],
      questions: [],
      deferred: [],
    }),
  );
  await t.app.drain();
  const gate = await latestGate(t.db, ORDER_ID);
  t.agent.otherwise(studioResponder());
  await t.app.handle(button(`g:${gate!.id}:a`));
  await t.app.drain();

  // Every piece walked through mining and the Director to the review step (1.7), where it waits for Rye on v1.
  const made = await t.db.select().from(pieces).orderBy(asc(pieces.id));
  expect(made.map((p) => [p.id, p.status, p.step, p.edlVersion])).toEqual([
    [`${ORDER_ID}-p01`, "in_review", "review", 1],
    [`${ORDER_ID}-p02a`, "in_review", "review", 1],
    [`${ORDER_ID}-p02b`, "in_review", "review", 1],
  ]);
  // One mine job for the lane (a child of the first piece's driver), one direct job per piece, all done.
  const work = (await t.db.select().from(jobs).orderBy(asc(jobs.id))).filter((j) => ["mine", "direct"].includes(j.kind));
  expect(work.map((j) => [j.kind, j.subject, j.status])).toEqual([
    ["mine", `${ORDER_ID}:divine-union`, "done"],
    ["direct", `${ORDER_ID}-p01`, "done"],
    ["direct", `${ORDER_ID}-p02a`, "done"],
    ["direct", `${ORDER_ID}-p02b`, "done"],
  ]);
  expect(work.every((j) => j.recipe !== null)).toBe(true);

  // Moments: more candidates than slots, kept; the stitched piece draws on both videos in outline order.
  const all = await t.db.select().from(moments);
  expect(all.length).toBeGreaterThan(made.length);
  const p01 = all.filter((m) => m.pieceId === `${ORDER_ID}-p01`).sort((a, b) => a.ord! - b.ord!);
  expect(p01.map((m) => m.sourceId)).toEqual([SOURCE_A, SOURCE_B]);

  // Checked EDLs v3 in R2, each made by the Director with Check passing, the stitch across two sources.
  for (const p of made) {
    const edl = Edl.parse(await getJson(t.blobs, edlKey(ORDER_ID, p.id, 1)));
    expect(edl).toMatchObject({ schema_version: 3, made_by: "director", lane: "divine-union" });
    expect(edl.check).toMatchObject({ ok: true, errors: [], rules: "check@1" });
    expect(edl.fills.every((f) => f.placeholder)).toBe(true);
    expect(edl.versions.map((v) => v.platform)).toEqual(["youtube_short", "tiktok", "instagram_reel"]);
  }
  const stitched = Edl.parse(await getJson(t.blobs, edlKey(ORDER_ID, `${ORDER_ID}-p01`, 1)));
  expect(new Set(stitched.segments.map((s) => s.src))).toEqual(new Set(["s1", "s2"]));
  expect((await t.db.select().from(edls).where(eq(edls.checkOk, true))).length).toBe(3);

  // Every Claude run was capped and booked to the order.
  const runs = await t.db.select().from(agentRuns);
  const purposes = new Set(runs.map((r) => r.purpose));
  for (const p of ["mine_chunk", "mine_judge", "mine_select", "direct"]) expect(purposes.has(p)).toBe(true);
  expect(runs.filter((r) => r.purpose.startsWith("mine") || r.purpose === "direct").every((r) => r.sourceId === ORDER_ID)).toBe(true);
}, 120_000);
