// M1 acceptance test 25 (docs/plans/m1-drop-and-uplevel.md 1.6b): a rendered
// piece (1.5's render jobs on its fake renderer, read back from the renders
// table) gets a package per platform, all lint-clean. The order is planned
// and approved as Rye would (G0), the worker drains: mining and the Director
// (fake runs), 1.5's renders, QC passing through until 1.8 lands, then the
// package step's two jobs (the copy run; the covers, through HyperFrames'
// fake), then 1.7's review.
import { asc, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { getJson } from "../../shared/blob.ts";
import { agentRuns, jobs, pieces, renders } from "../../shared/db/schema.ts";
import { latestGate } from "../../shared/gates.ts";
import { pieceJsonKey } from "../../shared/order-contract.ts";
import { packagesOf } from "../../shared/packages.ts";
import type { PieceJson } from "../../shared/pieces.ts";
import { lintEntries } from "../../stations/16-package/lint.ts";
import { laneOf } from "../../shared/lanes.ts";
import { effectiveFields } from "../../shared/packages.ts";
import type { PlatformId } from "../../shared/platforms.ts";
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

test("a rendered piece gets a lint-clean package per platform, then goes to review", async () => {
  await seedOrder(t.db, t.blobs, {
    status: "submitted",
    briefText: "Two shorts from the first video.",
    sources: [
      { sourceId: SOURCE_A, transcript: timedTranscript(SPOKEN_A) },
      { sourceId: SOURCE_B, transcript: timedTranscript(SPOKEN_B) },
    ],
  });
  t.agent.enqueue(
    success(routeOut([{ lane: "divine-union", series: null, ask: "two shorts from the first video", videos: [1] }])),
    success({ pieces: [modelPiece({ length_sec: { min: 3, max: 30 }, count: 2, intent: "Two notices from the Ministry" })], shoot_list: [], questions: [], deferred: [] }),
  );
  await t.app.drain();
  const gate = await latestGate(t.db, ORDER_ID);
  t.agent.otherwise(studioResponder());
  await t.app.handle(button(`g:${gate!.id}:a`));
  await t.app.drain();

  const made = await t.db.select().from(pieces).orderBy(asc(pieces.id));
  expect(made.map((p) => [p.status, p.step])).toEqual([
    ["in_review", "review"],
    ["in_review", "review"],
  ]);
  const want: PlatformId[] = ["youtube_short", "tiktok", "instagram_reel"];
  for (const p of made) {
    const rows = await packagesOf(t.db, p.id, p.edlVersion);
    // One package per platform, ready, every one lint-clean, as stored and when linted again now.
    expect(rows.map((r) => [r.platform, r.status, r.lint])).toEqual(want.map((w) => [w, "ready", []]));
    for (const r of rows) {
      const f = effectiveFields(r);
      expect(lintEntries(f, { lane: laneOf(r.lane), platform: r.platform as PlatformId, searchPhrase: f.search_phrase, chapters: f.chapters })).toEqual([]);
      expect(r.renderId).not.toBeNull();
      expect(f.ai_label).toBe(false);
    }
    const by = Object.fromEntries(rows.map((r) => [r.platform, r.fields]));
    expect(by.youtube_short!.captions_srt_key).toMatch(/\.srt$/);
    expect(by.youtube_short!.cover_key).toMatch(/cover-1080x1920\.png$/);
    expect(by.tiktok!.cover_timestamp_ms).toEqual(expect.any(Number));
    // piece.json carries them.
    const snap = (await getJson(t.blobs, pieceJsonKey(ORDER_ID, p.id))) as PieceJson;
    expect(snap.packages?.map((x) => [x.platform, x.status])).toEqual(want.map((w) => [w, "ready"]));
  }
  // One package job (worker) and one cover job (render) per piece, all done; the runs capped and booked.
  const work = (await t.db.select().from(jobs).orderBy(asc(jobs.id))).filter((j) => ["package", "cover"].includes(j.kind));
  expect(work.map((j) => `${j.kind} ${j.subject} ${j.status}`).sort()).toEqual(made.flatMap((p) => [`cover ${p.id} done`, `package ${p.id} done`]).sort());
  expect(work.filter((j) => j.kind === "package").every((j) => j.recipe !== null)).toBe(true);
  const runs = (await t.db.select().from(agentRuns)).filter((r) => r.purpose === "package");
  expect(runs).toHaveLength(2);
  expect(runs.every((r) => r.sourceId === ORDER_ID && r.lane === "divine-union")).toBe(true);
  // Every render the packages name is a finished row in 1.5's table, and each cover is a PNG HyperFrames drew.
  const rendered = await t.db.select().from(renders);
  for (const p of made) for (const r of await packagesOf(t.db, p.id, p.edlVersion)) {
    expect(rendered.find((x) => x.id === r.renderId)).toMatchObject({ status: "done", pieceId: p.id });
    if (r.fields.cover_key) expect((await t.blobs.get(r.fields.cover_key)).subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  }
  expect(await t.db.select().from(pieces).where(eq(pieces.status, "failed"))).toEqual([]);
});
