// M1 1.7 over 1.5: the review room's API on the renders source. A piece's
// answer carries signed media for that piece's renders only (proxy, poster,
// sprite, captions, the critic's sheets), minted after the session check;
// a frame note naming another piece's render, or frames past the real
// render's end, is refused.
import { afterEach, beforeEach, expect, test } from "vitest";
import { rendersSource } from "../../stations/15-qc/renders-source.ts";
import { withQc } from "../../stations/15-qc/review.ts";
import { RendersReviewSource } from "../../stations/14-render/review-source.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { edlFixture, sixBySix, wordsOf } from "../helpers/edl.ts";
import { putEdl } from "../helpers/fake-render.ts";
import { seedRender } from "../helpers/render-rows.ts";
import { seedReviewOrder } from "../helpers/review.ts";
import { signIn, startWeb, type Browser } from "../helpers/web.ts";

let t: TestApp;
let web: Awaited<ReturnType<typeof startWeb>>;
let api: Browser;
let signed: string[];
let ids: string[];
let orderId: string;
const words = wordsOf(sixBySix());

beforeEach(async () => {
  t = await makeTestApp();
  t.app.ctx.deps.review = withQc(new RendersReviewSource({ blobs: t.blobs }), () => rendersSource(t.db));
  signed = [];
  const presign = t.blobs.presignGet.bind(t.blobs);
  t.blobs.presignGet = async (key, ttl) => {
    signed.push(key);
    return presign(key, ttl);
  };
  web = await startWeb(t);
  const order = await seedReviewOrder(t.db, t.review, [{}, {}]);
  ({ orderId } = order);
  ids = order.pieceIds;
  for (const id of ids) {
    await putEdl(t.blobs, edlFixture(words, { order_id: orderId, piece_id: id, lane: "regen-civics" }));
    await seedRender(t.db, t.blobs, id, orderId, { captions: true });
  }
  api = await signIn(t, web.base);
});
afterEach(async () => {
  await web.stop();
  await t.cleanup();
});

const body = async (r: Response) => (await r.json()) as Record<string, any>;

test("a piece's answer carries signed media for its own renders only, and no key", async () => {
  const [mine, theirs] = ids as [string, string];
  const res = await api(`/api/pieces/${mine}`);
  expect(res.status).toBe(200);
  const p = (await body(res)).piece;
  expect(p.master).toMatchObject({ fps: 30, frames: 360, width: 1080, height: 1920 });
  for (const url of [p.master.url, p.master.poster, p.master.sprite, p.master.spriteVtt, p.master.captions, p.sheets.contact, p.sheets.hooks]) expect(url).toMatch(/^https:\/\/r2\.test\/review\//);
  expect(p.segments).toHaveLength(2);
  expect(p.notices).toEqual([]);
  // Everything signed for this answer is this piece's; no R2 key in the answer itself.
  expect(signed.length).toBeGreaterThan(6);
  expect(signed.every((k) => k.startsWith(`review/${orderId}/${mine}/`))).toBe(true);
  expect(JSON.stringify(p)).not.toMatch(/"(proxyKey|posterKey|contactKey|hookSheetKey)"/);
  expect(signed.some((k) => k.includes(theirs))).toBe(false);
});

test("frame notes are checked against the real render: another piece's is refused, and so are frames past its end", async () => {
  const [mine, theirs] = ids as [string, string];
  const masterOf = async (id: string) => (await body(await api(`/api/pieces/${id}`))).piece.master.renderId as string;
  const own = await masterOf(mine);
  const other = await masterOf(theirs);
  const note = (b: Record<string, unknown>) => api(`/api/pieces/${mine}/notes`, { body: { edlVersion: 1, ...b } });
  expect((await note({ renderId: other, frameIn: 3, fps: 30, text: "x" })).status).toBe(400);
  expect((await note({ renderId: own, frameIn: 360, fps: 30, text: "x" })).status).toBe(400);
  expect((await note({ renderId: own, frameIn: 3, fps: 25, text: "x" })).status).toBe(400);
  const ok = await note({ renderId: own, frameIn: 200, frameOut: 359, fps: 30, text: "the second segment drags" });
  expect(ok.status).toBe(200);
  expect((await body(ok)).note).toMatchObject({ renderId: own, frameIn: 200, frameOut: 359, fps: 30 });
});
