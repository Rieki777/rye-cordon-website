// M1 1.7: the review room's API. Every route needs the session and every
// POST the CSRF header; presigned media only after the session check, and no
// R2 key in any answer; the Approve's choice is checked against the piece;
// package edits keep their before and after; frame notes are checked against
// the render they name; voice notes go to a key the server picks.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { feedbackEvents, gates, jobs, pieces, reviewNotes } from "../../shared/db/schema.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { FPS, fixtureMaterials, seedReviewOrder } from "../helpers/review.ts";
import { signIn, startWeb, type Browser } from "../helpers/web.ts";

let t: TestApp;
let web: Awaited<ReturnType<typeof startWeb>>;
let api: Browser;
let order: Awaited<ReturnType<typeof seedReviewOrder>>;
let signed: string[];

beforeEach(async () => {
  t = await makeTestApp();
  signed = [];
  const presign = t.blobs.presignGet.bind(t.blobs);
  t.blobs.presignGet = async (key, ttl) => {
    signed.push(key);
    return presign(key, ttl);
  };
  web = await startWeb(t);
  order = await seedReviewOrder(t.db, t.review, [{}, { critic: "flagged" }, {}]);
  api = await signIn(t, web.base);
});
afterEach(async () => {
  await web.stop();
  await t.cleanup();
});

const pieceStatus = async (id: string) => (await t.db.select().from(pieces).where(eq(pieces.id, id)))[0]!.status;
const gateStatus = async (id: string) => (await t.db.select().from(gates).where(eq(gates.id, id)))[0]!.status;
const body = async (r: Response) => (await r.json()) as Record<string, any>;

test("every route needs the session, and nothing is signed for a caller without one", async () => {
  const g = order.gates[0]!;
  const p = order.pieceIds[0]!;
  const tries: [string, unknown?][] = [
    ["/api/review"],
    [`/api/orders/${order.orderId}/review`],
    [`/api/pieces/${p}`],
    [`/api/gates/${g.id}/decide`, { decision: "approve", version: 0 }],
    ["/api/gates/batch", { orderId: order.orderId, items: [{ gateId: g.id, version: 0 }], count: 1 }],
    [`/api/pieces/${p}/notes`, { edlVersion: 1, text: "x" }],
    ["/api/notes/audio", { pieceId: p, type: "audio/mp4", size: 10 }],
    [`/api/packages/${p}-pkg-tiktok/edit`, { pieceId: p, fields: { title: "x" } }],
    [`/api/windows/${p}-win-voice/choice`, { pieceId: p, choice: "original" }],
    ["/api/feedback", { text: "the board is slow" }],
  ];
  for (const [path, b] of tries) {
    const res = await api(path, { cookies: false, ...(b !== undefined ? { body: b } : {}) });
    expect([path, res.status]).toEqual([path, 401]);
  }
  expect(signed).toEqual([]);
  expect(await gateStatus(g.id)).toBe("open");
});

test("every POST needs the CSRF header", async () => {
  const g = order.gates[0]!;
  const res = await api(`/api/gates/${g.id}/decide`, { csrf: false, body: { decision: "approve", version: g.version } });
  expect(res.status).toBe(403);
  expect((await api("/api/feedback", { csrf: false, body: { text: "hi" } })).status).toBe(403);
  expect(await gateStatus(g.id)).toBe("open");
});

test("the order's review: pieces, gates and presigned media for 4 hours, never an R2 key", async () => {
  const res = await api(`/api/orders/${order.orderId}/review`);
  expect(res.status).toBe(200);
  const text = await res.clone().text();
  expect(text).not.toMatch(/proxyKey|posterKey|spriteKey|"review\//);
  const b = await body(res);
  expect(b.counts).toMatchObject({ ready: 3, passedQc: 2, flagged: 1 });
  expect(b.batch.count).toBe(2);
  const first = b.pieces[0];
  expect(first.gate).toMatchObject({ id: order.gates[0]!.id, version: 0, status: "open" });
  expect(first.master.url).toBe(`https://r2.test/review/${order.pieceIds[0]}-master/proxy.mp4?ttl=14400`);
  expect(first.fills.map((f: { id: string; state: unknown }) => [f.id, f.state])).toEqual([
    ["f1", null],
    ["f2", null],
  ]);
  expect(signed.length).toBeGreaterThan(0);
  expect((await api("/api/orders/01J8X0000000000000000NOPE1/review")).status).toBe(404);
});

test("the Approve's choice is checked against the piece, then saved", async () => {
  const g = order.gates[0]!;
  for (const choice of [{ hook: "h7" }, { platforms: { linkedin: false } }, { edits: { "nope": { title: "x" } } }, { edits: { [`${order.pieceIds[0]}-pkg-tiktok`]: { nope: "x" } } }]) {
    const res = await api(`/api/gates/${g.id}/decide`, { body: { decision: "approve", version: g.version, choice } });
    expect([JSON.stringify(choice), res.status, (await body(res)).code]).toEqual([JSON.stringify(choice), 400, "bad_choice"]);
  }
  const bad = await api(`/api/gates/${g.id}/decide`, { body: { decision: "approve", version: g.version, choice: { hook: "h2", extra: true } } });
  expect([bad.status, (await body(bad)).code]).toEqual([422, "not_allowed"]);
  expect(await gateStatus(g.id)).toBe("open");

  const pkg = `${order.pieceIds[0]}-pkg-tiktok`;
  const ok = await api(`/api/gates/${g.id}/decide`, {
    body: { decision: "approve", version: g.version, choice: { hook: "h2", platforms: { youtube_shorts: false }, edits: { [pkg]: { title: "Rain day" } } } },
  });
  expect(ok.status).toBe(200);
  expect((await body(ok)).piece.status).toBe("approved");
  const [row] = await t.db.select().from(gates).where(eq(gates.id, g.id));
  expect(row?.choice).toEqual({ hook: "h2", platforms: { youtube_shorts: false }, edits: { [pkg]: { title: "Rain day" } } });
  const edit = (await t.db.select().from(feedbackEvents)).find((e) => e.target === `package:${pkg}`);
  expect(edit).toMatchObject({ stage: "package", platform: "tiktok", text: 'Changed the title from "Planting day" to "Rain day"' });

  const again = await api(`/api/gates/${g.id}/decide`, { body: { decision: "kill", version: g.version } });
  expect([again.status, (await body(again)).code]).toEqual([409, "already_decided"]);
});

test("a package edit keeps its before and after, per platform", async () => {
  const p = order.pieceIds[1]!;
  const res = await api(`/api/packages/${p}-pkg-yt/edit`, { body: { pieceId: p, fields: { title: "Rain, then seeds", hashtags: "#shorts" } } });
  expect(res.status).toBe(200);
  expect(await body(res)).toMatchObject({ before: { title: "Planting day in the rain" }, after: { title: "Rain, then seeds" } });
  const rows = (await t.db.select().from(feedbackEvents)).filter((e) => e.stage === "package");
  // An unchanged field (hashtags) isn't an edit.
  expect(rows.map((e) => [e.lane, e.platform, e.target, e.text])).toEqual([
    ["regen-civics", "youtube_shorts", `package:${p}-pkg-yt`, 'Changed the title from "Planting day in the rain" to "Rain, then seeds"'],
  ]);
  expect((await api(`/api/packages/${order.pieceIds[0]}-pkg-yt/edit`, { body: { pieceId: p, fields: { title: "x" } } })).status).toBe(404);
  expect((await api(`/api/packages/${p}-pkg-yt/edit`, { body: { pieceId: p, fields: { color: "x" } } })).status).toBe(400);
});

test("frame notes are checked against the render they name", async () => {
  const p = order.pieceIds[0]!;
  const note = (b: Record<string, unknown>) => api(`/api/pieces/${p}/notes`, { body: { edlVersion: 1, ...b } });
  expect((await note({ renderId: "someone-else", frameIn: 3, fps: FPS, text: "x" })).status).toBe(400);
  expect((await note({ renderId: `${p}-master`, frameIn: 3, fps: 25, text: "x" })).status).toBe(400);
  expect((await note({ renderId: `${p}-master`, frameIn: 45 * FPS, fps: FPS, text: "x" })).status).toBe(400);
  expect((await note({ renderId: `${p}-master`, frameIn: 50, frameOut: 40, fps: FPS, text: "x" })).status).toBe(400);
  expect((await note({ frameIn: 50, text: "x" })).status).toBe(400);
  expect((await note({ renderId: `${p}-master`, frameIn: 3, fps: FPS })).status).toBe(400);
  expect((await note({ edlVersion: 2, renderId: `${p}-master`, frameIn: 3, fps: FPS, text: "x" })).status).toBe(409);

  const good = await note({ renderId: `${p}-yt`, frameIn: 640, frameOut: 700, fps: FPS, shape: { kind: "box", x: 0.2, y: 0.3, w: 0.4, h: 0.2 }, text: "logo covers the face" });
  expect(good.status).toBe(200);
  const saved = (await body(good)).note;
  expect(saved).toMatchObject({ frameIn: 640, frameOut: 700, fps: FPS, text: "logo covers the face", voice: false });
  const [ev] = await t.db.select().from(feedbackEvents).where(eq(feedbackEvents.target, `piece:${p}@f640`));
  expect(ev).toMatchObject({ lane: "regen-civics", stage: "edit", platform: "youtube_shorts", kind: "taste", summary: "From 0:21.3 to 0:23.3 (frames 640 to 700), segment s3, beat payoff" });
  const reply = await note({ parentId: saved.id, text: "and the caption too" });
  expect((await body(reply)).note).toMatchObject({ parentId: saved.id, frameIn: null });
});

test("a planned fill can be kept, dropped or noted, at stage fill", async () => {
  const p = order.pieceIds[0]!;
  const fill = (b: Record<string, unknown>) => api(`/api/pieces/${p}/notes`, { body: { edlVersion: 1, ...b } });
  expect((await fill({ fill: { id: "f9", action: "keep" } })).status).toBe(400);
  expect((await fill({ fill: { id: "f1", action: "note" } })).status).toBe(400);
  expect((await fill({ fill: { id: "f1", action: "drop" } })).status).toBe(200);
  expect((await fill({ fill: { id: "f2", action: "note" }, text: "make the card bigger" })).status).toBe(200);
  const view = await body(await api(`/api/pieces/${p}`));
  expect(view.piece.fills.map((f: { id: string; state: unknown }) => [f.id, f.state])).toEqual([
    ["f1", "drop"],
    ["f2", null],
  ]);
  const ev = (await t.db.select().from(feedbackEvents)).filter((e) => e.stage === "fill");
  expect(ev.map((e) => [e.target, e.text])).toEqual([
    [`fill:${p}/f1`, "Dropped the planned broll fill (hands pressing seeds into wet soil)."],
    [`fill:${p}/f2`, "make the card bigger"],
  ]);
});

test("a voice note goes to a key the server picks, and only counts once it is there", async () => {
  const p = order.pieceIds[0]!;
  expect((await api("/api/notes/audio", { body: { pieceId: p, type: "audio/x-wav", size: 10 } })).status).toBe(400);
  expect((await api("/api/notes/audio", { body: { pieceId: p, type: "audio/mp4", size: 26_000_000 } })).status).toBe(413);
  const presign = await body(await api("/api/notes/audio", { body: { pieceId: p, type: "audio/mp4;codecs=mp4a.40.2", size: 4000 } }));
  expect(presign.putUrl).toMatch(new RegExp(`^https://acct\\.r2\\.test/bucket/notes/${p}/[0-9A-Z]{26}\\.m4a\\?put=1&type=audio%2Fmp4&X-Amz-Expires=900&len=4000$`));
  const send = (ticket: string, piece = p) => api(`/api/pieces/${piece}/notes`, { body: { edlVersion: 1, renderId: `${piece}-master`, frameIn: 30, fps: FPS, voice: ticket } });

  expect((await send(presign.ticket)).status).toBe(409);
  await t.s3.put(presign.putUrl, Buffer.alloc(4000));
  expect((await send(`${presign.ticket.slice(0, -3)}abc`)).status).toBe(400);
  expect((await send(presign.ticket, order.pieceIds[1]!)).status).toBe(400);
  const ok = await send(presign.ticket);
  expect(ok.status).toBe(200);
  expect((await body(ok)).note).toMatchObject({ voice: true, text: null });
  const queued = await t.db.select().from(jobs).where(eq(jobs.kind, "note_transcribe"));
  expect(queued).toHaveLength(1);
  const voiced = (await t.db.select().from(reviewNotes)).filter((r) => r.voiceKey !== null);
  expect(voiced.map((r) => r.voiceKey)).toEqual([new URL(presign.putUrl).pathname.replace("/bucket/", "")]);
});

test("a Redo with only a voice note is allowed and waits for its words", async () => {
  const p = order.pieceIds[2]!;
  const g = order.gates[2]!;
  const presign = await body(await api("/api/notes/audio", { body: { pieceId: p, type: "audio/webm", size: 900 } }));
  await t.s3.put(presign.putUrl, Buffer.alloc(900));
  expect((await api(`/api/gates/${g.id}/decide`, { body: { decision: "redo", version: g.version } })).status).toBe(422);
  const res = await api(`/api/gates/${g.id}/decide`, { body: { decision: "redo", version: g.version, voice: presign.ticket } });
  expect(res.status).toBe(200);
  expect(await pieceStatus(p)).toBe("redo");
  const [job] = await t.db.select().from(jobs).where(eq(jobs.kind, "note_transcribe"));
  expect(job?.payload).toEqual({ gateId: g.id, decision: "redo" });
});

test("batch: the count must match the items, and each gate must be the order's", async () => {
  const items = order.gates.map((g) => ({ gateId: g.id, version: g.version }));
  expect((await api("/api/gates/batch", { body: { orderId: order.orderId, items, count: 2 } })).status).toBe(400);
  const other = await seedReviewOrder(t.db, t.review, [{}]);
  const mixed = [...items, { gateId: other.gates[0]!.id, version: 0 }];
  expect((await api("/api/gates/batch", { body: { orderId: order.orderId, items: mixed, count: 4 } })).status).toBe(400);
  const res = await api("/api/gates/batch", { body: { orderId: order.orderId, items: [items[0], items[2]], count: 2 } });
  expect(res.status).toBe(200);
  expect(await body(res)).toMatchObject({ decided: [order.pieceIds[0], order.pieceIds[2]], skipped: [] });
});

test("an enhance choice and the feedback door are notes too", async () => {
  const p = order.pieceIds[0]!;
  expect((await api(`/api/windows/${p}-win-voice/choice`, { body: { pieceId: p, choice: "original" } })).status).toBe(200);
  expect((await api(`/api/windows/nope/choice`, { body: { pieceId: p, choice: "original" } })).status).toBe(404);
  expect((await api("/api/feedback", { body: { text: "the board should remember my filter", page: "/review" } })).status).toBe(200);
  const rows = await t.db.select().from(feedbackEvents);
  expect(rows.map((e) => [e.stage, e.kind, e.target, e.text])).toEqual([
    ["enhance", "taste", `window:${p}-win-voice`, "Picked the original voice over the enhanced one"],
    [null, "unsorted", "page:/review", "the board should remember my filter"],
  ]);
});

test("a batch that names a gate twice is a bad request, not a crash", async () => {
  const g = order.gates[0]!;
  const twice = [
    { gateId: g.id, version: g.version },
    { gateId: g.id, version: g.version },
  ];
  const res = await api("/api/gates/batch", { body: { orderId: order.orderId, items: twice, count: 2 } });
  expect([res.status, (await body(res)).code]).toEqual([400, "bad_request"]);
  expect(await gateStatus(g.id)).toBe("open");
});

test("batch: a piece that can't go in a batch now is refused by name, so nothing in it is approved", async () => {
  const [a, flagged, c] = order.gates.map((g) => ({ gateId: g.id, version: g.version }));
  // The critic flagged the second piece: a crafted body can't batch it.
  const crafted = await api("/api/gates/batch", { body: { orderId: order.orderId, items: [a, flagged], count: 2 } });
  expect(crafted.status).toBe(400);
  expect(await body(crafted)).toMatchObject({ code: "not_batchable" });
  expect((await body(await api("/api/gates/batch", { body: { orderId: order.orderId, items: [a, flagged], count: 2 } }))).error).toMatch(/piece 2/i);
  // A kayfabe flag that lands after the board loaded blocks the third.
  t.review.set(order.pieceIds[2]!, fixtureMaterials(order.pieceIds[2]!, { kayfabe: ["health_claim: 'cures' at 3.0s"] }));
  const late = await api("/api/gates/batch", { body: { orderId: order.orderId, items: [a, c], count: 2 } });
  expect([late.status, (await body(late)).code]).toEqual([400, "not_batchable"]);
  expect(await Promise.all(order.gates.map((g) => gateStatus(g.id)))).toEqual(["open", "open", "open"]);
});

test("a voice ticket works once: a second note or decision with it is refused", async () => {
  const p = order.pieceIds[0]!;
  const g = order.gates[0]!;
  const presign = await body(await api("/api/notes/audio", { body: { pieceId: p, type: "audio/mp4", size: 1200 } }));
  await t.s3.put(presign.putUrl, Buffer.alloc(1200));
  const send = () => api(`/api/pieces/${p}/notes`, { body: { edlVersion: 1, renderId: `${p}-master`, frameIn: 30, fps: FPS, voice: presign.ticket } });
  expect((await send()).status).toBe(200);
  const again = await send();
  expect([again.status, (await body(again)).code]).toEqual([409, "voice_used"]);
  const decide = await api(`/api/gates/${g.id}/decide`, { body: { decision: "redo", version: g.version, voice: presign.ticket } });
  expect([decide.status, (await body(decide)).code]).toEqual([409, "voice_used"]);
  expect(await gateStatus(g.id)).toBe("open");
  expect((await t.db.select().from(reviewNotes)).filter((r) => r.voiceKey !== null)).toHaveLength(1);
  expect(await t.db.select().from(jobs).where(eq(jobs.kind, "note_transcribe"))).toHaveLength(1);
});

test("a decision on a gate that isn't the piece's newest is refused", async () => {
  const p = order.pieceIds[0]!;
  const g = order.gates[0]!;
  const redo = await body(await api(`/api/gates/${g.id}/decide`, { body: { decision: "redo", version: g.version, note: "slower" } }));
  const { fakeRevise } = await import("../helpers/review.ts");
  await fakeRevise(t.db, p);
  const res = await api(`/api/gates/${g.id}/decide`, { body: { decision: "kill", version: redo.gate.version, note: "never mind" } });
  expect([res.status, (await body(res)).code]).toEqual([409, "old_gate"]);
  expect(await pieceStatus(p)).toBe("in_review");
});

// 1.7 follow-up: a Redo whose re-edit ended without a new version is back in review, and the room says why.
test("a piece reopened after a failed re-edit carries the reason, and its fresh gate takes Approve, Redo and Kill", async () => {
  const p = order.pieceIds[0]!;
  const g = order.gates[0]!;
  const redo = await body(await api(`/api/gates/${g.id}/decide`, { body: { decision: "redo", version: g.version, note: "slower" } }));
  const { reopenAfterRevise } = await import("../../stations/05-review/piece-review.ts");
  const fresh = await reopenAfterRevise(t.db, p, { kind: "failed", error: "C07: a cut lands mid-word" });
  const why = "The re-edit didn't pass its checks: captions show up before the words are said. Redo again with a different note, Approve as is, or Kill.";
  const room = await body(await api(`/api/orders/${order.orderId}/review`));
  expect(room.pieces[0]).toMatchObject({ status: "in_review", reopened: why, waiting: true, batchable: false, gate: { id: fresh!.id, status: "open" } });
  expect(room.pieces[2]).toMatchObject({ reopened: null });
  expect((await body(await api(`/api/pieces/${p}`))).piece).toMatchObject({ reopened: why });
  // The old Redo's gate is refused; the fresh one decides.
  const old = await api(`/api/gates/${g.id}/decide`, { body: { decision: "kill", version: redo.gate.version } });
  expect([old.status, (await body(old)).code]).toEqual([409, "old_gate"]);
  const res = await api(`/api/gates/${fresh!.id}/decide`, { body: { decision: "approve", version: fresh!.version } });
  expect(res.status).toBe(200);
  expect(await pieceStatus(p)).toBe("approved");
  expect((await body(await api(`/api/orders/${order.orderId}/review`))).pieces[0].reopened).toBeNull();
});

// CLAUDE.md rule 2 on Divine Union: an edit that adds "comedy" or #satire to what viewers read is refused;
// a price under the floor is a price_too_plausible flag on the package, never a block.
test("Divine Union package edits are linted before the Approve: an explicit tell is refused, a plausible price flagged", async () => {
  const du = await seedReviewOrder(t.db, t.review, [{}, {}], "divine-union");
  const [p1, p2] = du.pieceIds as [string, string];
  const [g1, g2] = du.gates;
  const pkg1 = `${p1}-pkg-tiktok`;
  const told = await api(`/api/gates/${g1!.id}/decide`, { body: { decision: "approve", version: g1!.version, choice: { edits: { [pkg1]: { title: "A comedy about seeds" } } } } });
  expect([told.status, (await body(told)).code]).toEqual([422, "kayfabe_tell"]);
  expect(await gateStatus(g1!.id)).toBe("open");
  expect(t.review.get(p1)!.platforms[0]!.fields.title).toBe("Planting day");

  const pkg2 = `${p2}-pkg-tiktok`;
  const priced = await api(`/api/gates/${g2!.id}/decide`, {
    body: { decision: "approve", version: g2!.version, choice: { edits: { [pkg2]: { description: "Field Adjacency, now $40." } } } },
  });
  expect(priced.status).toBe(200);
  expect(await body(priced)).toMatchObject({ piece: { status: "approved" }, flags: [expect.stringMatching(/^price_too_plausible: '\$40' in the description/)] });
  expect(t.review.get(p2)!.platforms[0]!.lint).toEqual([expect.stringMatching(/^price_too_plausible: '\$40'/)]);
  const edit = (await t.db.select().from(feedbackEvents)).find((e) => e.target === `package:${pkg2}`);
  expect(edit?.text).toBe('Changed the description from "Seeds in, hands dirty." to "Field Adjacency, now $40."');
});

test("the package edit route lints a Divine Union package the same way; other lanes aren't held to it", async () => {
  const du = await seedReviewOrder(t.db, t.review, [{}], "divine-union");
  const p = du.pieceIds[0]!;
  const edit = (piece: string, fields: Record<string, string>) => api(`/api/packages/${piece}-pkg-tiktok/edit`, { body: { pieceId: piece, fields } });
  const tagged = await edit(p, { hashtags: "#garden #satire" });
  expect([tagged.status, (await body(tagged)).code]).toEqual([422, "kayfabe_tell"]);
  expect(t.review.get(p)!.platforms[0]!.fields.hashtags).toBe("#garden #seeds");
  const priced = await edit(p, { title: "Sessions from $99" });
  expect(priced.status).toBe(200);
  expect((await body(priced)).flags).toEqual([expect.stringMatching(/^price_too_plausible: '\$99' in the title/)]);
  // A flagged package keeps the piece out of the batch.
  const review = await body(await api(`/api/orders/${du.orderId}/review`));
  expect(review.batch.count).toBe(0);
  // The fix clears the flag.
  expect((await body(await edit(p, { title: "Sessions from $111,111" }))).flags).toEqual([]);
  expect(t.review.get(p)!.platforms[0]!.lint).toEqual([]);
  // Regen Civics is sincere: rule 2 is Divine Union's.
  expect((await edit(order.pieceIds[0]!, { title: "No comedy here" })).status).toBe(200);
});
