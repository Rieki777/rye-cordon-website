// order/1 (shared/order-contract.ts): valid and invalid sheets, count
// expansion, and a platform that doesn't take the piece's format.
import { describe, expect, test } from "vitest";
import { laneFromText } from "../../shared/lanes.ts";
import { expandPieces, expandedIds, pieceCount, pieceId, validateOrder, type OrderV1, type PlanPiece } from "../../shared/order-contract.ts";
import { orderSheet, planPiece, ORDER_ID } from "../helpers/order-plans.ts";

const errorsFor = (mutate: (o: OrderV1) => void): string[] => {
  const o = orderSheet();
  mutate(o);
  const v = validateOrder(o);
  return v.ok ? [] : v.errors;
};
const piece = (o: OrderV1, i: number): PlanPiece => o.plan!.pieces[i]!;

describe("valid sheets", () => {
  test("the fixture order validates, with or without a plan", () => {
    expect(validateOrder(orderSheet())).toMatchObject({ ok: true });
    expect(validateOrder({ ...orderSheet(), plan: null })).toMatchObject({ ok: true });
  });

  test("tier_a_only defaults to false; deferred defaults to empty", () => {
    const o = orderSheet() as unknown as { plan: { deferred?: unknown; pieces: { tier_a_only?: unknown }[] } };
    delete o.plan.pieces[0]!.tier_a_only;
    delete o.plan.deferred;
    const v = validateOrder(o);
    expect(v.ok && v.order.plan?.pieces[0]?.tier_a_only).toBe(false);
    expect(v.ok && v.order.plan?.deferred).toEqual([]);
  });

  test("Amora is a series on Regen Civics; the Ship is one on SEEDS", () => {
    expect(errorsFor((o) => void Object.assign(piece(o, 0), { lane: "regen-civics", series: "Amora" }))).toEqual([]);
    expect(laneFromText("build week #amora")).toEqual({ lane: "regen-civics", series: "Amora" });
    expect(errorsFor((o) => void Object.assign(piece(o, 0), { lane: "seeds", series: "Amora" }))).toEqual([
      "piece 1: series Amora is not a series of SEEDS (ReGen Ship)",
    ]);
  });
});

describe("invalid sheets", () => {
  test("the wrong schema, an unknown lane or platform fail on shape", () => {
    expect(errorsFor((o) => void ((o as { schema: string }).schema = "order/2"))[0]).toMatch(/^schema/);
    expect(errorsFor((o) => void ((piece(o, 0) as { lane: string }).lane = "amora"))[0]).toMatch(/^plan\.pieces\.0\.lane/);
    expect(errorsFor((o) => void (piece(o, 0).platforms as string[]).push("myspace"))[0]).toMatch(/^plan\.pieces\.0\.platforms\.\d/);
  });

  test("a platform that does not take the format fails", () => {
    expect(errorsFor((o) => void Object.assign(piece(o, 1), { platforms: ["youtube_long", "tiktok"] }))).toEqual([
      "piece 2: TikTok (tiktok) does not take a longform",
      "piece 2: length up to 720 s is over the 600 s its platforms allow",
    ]);
    expect(errorsFor((o) => void (piece(o, 0).platforms = ["youtube_long"]))).toEqual(["piece 1: YouTube (youtube_long) does not take a short"]);
  });

  test("a length over the strictest platform's limit, or upside down, fails", () => {
    expect(errorsFor((o) => void (piece(o, 0).length_sec = { min: 30, max: 200 }))).toEqual([
      "piece 1: length up to 200 s is over the 180 s its platforms allow",
    ]);
    expect(errorsFor((o) => void (piece(o, 0).length_sec = { min: 50, max: 40 }))).toEqual(["piece 1: length min 50 s is over max 40 s"]);
  });

  test("no source, a source not in the order, a wrong id, a repeated number", () => {
    expect(errorsFor((o) => void (piece(o, 0).sources = []))).toEqual(["piece 1: no source"]);
    expect(errorsFor((o) => void (piece(o, 0).sources = [{ source_id: "01JNOTHERE", hint_lines: [] }]))).toEqual([
      "piece 1: source 01JNOTHERE is not in this order",
    ]);
    expect(errorsFor((o) => void (piece(o, 0).piece_id = `${ORDER_ID}-p09`))).toEqual([`piece 1: piece_id ${ORDER_ID}-p09 is not ${ORDER_ID}-p01`]);
    expect(errorsFor((o) => void Object.assign(piece(o, 1), { n: 1, piece_id: pieceId(ORDER_ID, 1) }))).toContain("plan: two pieces share a number");
  });
});

describe("count expansion", () => {
  test("count 1 keeps its id; count 3 becomes a, b, c; dropped pieces make none", () => {
    expect(expandedIds({ piece_id: `${ORDER_ID}-p01`, count: 1 })).toEqual([`${ORDER_ID}-p01`]);
    expect(expandedIds({ piece_id: `${ORDER_ID}-p02`, count: 3 })).toEqual([`${ORDER_ID}-p02a`, `${ORDER_ID}-p02b`, `${ORDER_ID}-p02c`]);
    const o = orderSheet();
    piece(o, 0).count = 3;
    o.plan!.pieces.push(planPiece(3, { status: "dropped", count: 2 }));
    expect(expandPieces(o.plan!).map((e) => e.id)).toEqual([`${ORDER_ID}-p01a`, `${ORDER_ID}-p01b`, `${ORDER_ID}-p01c`, `${ORDER_ID}-p02`]);
    expect(pieceCount(o.plan!)).toBe(4);
  });
});
