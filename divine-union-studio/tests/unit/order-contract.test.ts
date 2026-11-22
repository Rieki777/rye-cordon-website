// order/1 (shared/order-contract.ts): valid and invalid sheets, count
// expansion, and a platform that doesn't take the piece's format.
import { describe, expect, test } from "vitest";
import { laneFromText } from "../../shared/lanes.ts";
import { expandPieces, expandedIds, pieceCount, pieceId, validateOrder, type Fill, type OrderV1, type PlanPiece, type ShootItem } from "../../shared/order-contract.ts";
import { orderSheet, planPiece, ORDER_ID, SOURCE_A } from "../helpers/order-plans.ts";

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

  test("Amora, the Ship and the priestess are series on Regen Civics (SEEDS merged in, 2026-11-17)", () => {
    for (const series of ["Amora", "ReGen Ship", "Priestess"]) {
      expect(errorsFor((o) => void Object.assign(piece(o, 0), { lane: "regen-civics", series }))).toEqual([]);
    }
    expect(laneFromText("build week #amora")).toEqual({ lane: "regen-civics", series: "Amora" });
    expect(errorsFor((o) => void Object.assign(piece(o, 0), { lane: "divine-union", series: "Amora" }))).toEqual([
      "piece 1: series Amora is not a series of Divine Union (none)",
    ]);
    // A stored piece from the Rye lane reads as Regen Civics (folded in, 2026-11-22), so Amora is its series.
    expect(errorsFor((o) => void Object.assign(piece(o, 0), { lane: "rye", series: "Amora" }))).toEqual([]);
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

// ---- Live spine, AI fills (the Studio plan 2b) and the brief check (W2) ----------

const fill = (over: Partial<Fill> = {}): Fill => ({
  anchor: { source_id: SOURCE_A, from: "s1:w10", to: "s1:w14" },
  kind: "cutaway",
  show: "the roof going on",
  why: "shows what he describes",
  sources: ["library", "stock", "ai_image"],
  est_usd: 0.04,
  ...over,
});
const sincere = (o: OrderV1) => Object.assign(piece(o, 0), { lane: "regen-civics" as const, platforms: ["youtube_short" as const, "tiktok" as const] });

describe("the brief check and fills", () => {
  test("every piece names its turn, payoff, memorable moment and motif", () => {
    expect(errorsFor((o) => void delete (piece(o, 0) as Partial<PlanPiece>).check)[0]).toMatch(/^plan\.pieces\.0\.check/);
    expect(errorsFor((o) => void (piece(o, 0).check.payoff = ""))[0]).toMatch(/^plan\.pieces\.0\.check\.payoff/);
  });

  test("a good fill passes; fills and protect default to empty", () => {
    expect(errorsFor((o) => void Object.assign(sincere(o), { fills: [fill()] }))).toEqual([]);
    const o = orderSheet() as unknown as { plan: { pieces: Record<string, unknown>[] } };
    delete o.plan.pieces[0]!.fills;
    delete o.plan.pieces[0]!.protect;
    const v = validateOrder(o);
    expect(v.ok && [v.order.plan?.pieces[0]?.fills, v.order.plan?.pieces[0]?.protect]).toEqual([[], []]);
  });

  test("sources go cheapest and most real first; anchors sit on the order's own video words", () => {
    expect(errorsFor((o) => void Object.assign(sincere(o), { fills: [fill({ sources: ["ai_video", "stock"] })] }))).toEqual([
      "piece 1 fill 1: sources go in the order library > stock > graphic > still_parallax > ai_image > ai_video",
    ]);
    expect(errorsFor((o) => void Object.assign(sincere(o), { fills: [fill({ anchor: { source_id: SOURCE_A, from: "s2:w1", to: "s2:w4" } })] }))).toEqual([
      "piece 1 fill 1: words s2:w1-s2:w4 are not video 1's",
    ]);
    expect(errorsFor((o) => void Object.assign(sincere(o), { fills: [fill({ anchor: { source_id: SOURCE_A, from: "s1:w9", to: "s1:w2" } })] }))).toEqual([
      "piece 1 fill 1: words s1:w9-s1:w2 run backwards",
    ]);
    expect(errorsFor((o) => void Object.assign(sincere(o), { fills: [fill({ anchor: null })] }))).toEqual(["piece 1 fill 1: no anchor words"]);
  });

  test("never a fill over a punchline or a face mid-line", () => {
    expect(
      errorsFor((o) =>
        void Object.assign(sincere(o), {
          fills: [fill()],
          protect: [{ source_id: SOURCE_A, from: "s1:w12", to: "s1:w20", kind: "punchline" }],
        }),
      ),
    ).toEqual(["piece 1 fill 1: it would cover a punchline (s1:w12-s1:w20)"]);
    // Next to it, not over it: fine.
    expect(
      errorsFor((o) => void Object.assign(sincere(o), { fills: [fill()], protect: [{ source_id: SOURCE_A, from: "s1:w15", to: "s1:w20", kind: "face_mid_line" }] })),
    ).toEqual([]);
  });

  test("a Divine Union piece with fills names the reaction holds it leaves alone", () => {
    expect(errorsFor((o) => void (piece(o, 0).fills = [fill()]))).toEqual([
      "piece 1: a Divine Union piece with fills names the reaction holds they must leave alone",
    ]);
    expect(
      errorsFor((o) => void Object.assign(piece(o, 0), { fills: [fill()], protect: [{ source_id: SOURCE_A, from: "s1:w30", to: "s1:w33", kind: "reaction_hold" }] })),
    ).toEqual([]);
    expect(
      errorsFor((o) => void Object.assign(piece(o, 0), { fills: [fill()], protect: [{ source_id: SOURCE_A, from: "s1:w13", to: "s1:w15", kind: "reaction_hold" }] })),
    ).toEqual(["piece 1 fill 1: it would cover a reaction hold (s1:w13-s1:w15)"]);
  });

  test("a platform outside the lane's own list fails when the check knows the list", () => {
    const o = orderSheet();
    const v = validateOrder(o, { lanePlatforms: { "divine-union": ["youtube_long", "youtube_short", "tiktok"] } });
    expect(v.ok ? [] : v.errors).toEqual(["piece 1: Divine Union does not post to Instagram Reels (instagram_reel)"]);
  });
});

describe("director mode", () => {
  const shoot = (over: Partial<ShootItem> = {}): ShootItem => ({
    n: 1,
    lane: "regen-civics",
    series: null,
    intent: "Why we plant in guilds",
    say: "This apple tree has six friends.",
    angle: "eye level, wide",
    phone: "main phone",
    place: "the orchard",
    length_sec: 40,
    fills: [fill({ anchor: null, kind: "illustrated_moment" })],
    ...over,
  });
  const director = (o: OrderV1, items: ShootItem[]) => {
    o.sources = [];
    o.plan = { ...o.plan!, mode: "director", pieces: [], shoot_list: items };
  };

  test("no footage: a shoot list of live parts with the fills around them", () => {
    expect(errorsFor((o) => director(o, [shoot()]))).toEqual([]);
  });

  test("director mode plans no pieces and needs a shoot list; fills have no anchor yet", () => {
    expect(errorsFor((o) => director(o, []))).toEqual(["plan: director mode needs a shoot list"]);
    expect(errorsFor((o) => director(o, [shoot({ fills: [fill()] })]))).toEqual(["shoot 1 fill 1: nothing is filmed yet, so no anchor"]);
    expect(
      errorsFor((o) => {
        o.plan = { ...o.plan!, mode: "director", shoot_list: [shoot()] };
      }),
    ).toEqual(["plan: director mode plans a shoot list, not pieces"]);
    expect(errorsFor((o) => void (o.plan!.shoot_list = [shoot()]))).toEqual(["plan: a shoot list is only for director mode"]);
  });
});
