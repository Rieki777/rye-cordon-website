// The G0 card as Rye reads it (QA and the steelman, 2026-11-19): one line
// first with the count, the cost, when it's ready and how long his review
// takes; then the pieces in plain words; the brief check, fills and tier A
// notes on the order sheet instead; every "Not yet" on one line with when it
// lands; never "1 pieces".
import { expect, test } from "vitest";
import { Plan } from "../../shared/order-contract.ts";
import { aboutUsd, clockTime, deferredItem, notYetLine, questionButtons, renderPlanCard, reviewMinutes, summaryLine } from "../../stations/10-plan/card.ts";
import { ownChoices } from "../../stations/10-plan/clarify.ts";
import { planQuestions } from "../../stations/10-plan/plan.ts";
import { ORDER_ID, SOURCE_A, orderSheet, planPiece } from "../helpers/order-plans.ts";

const NOW = new Date("2026-11-19T22:00:00.000Z"); // 2:00 pm in Los Angeles
const TZ = "America/Los_Angeles";

function plan(over: Partial<Plan> = {}): Plan {
  return {
    version: 1,
    made_by: "planner",
    mode: "pieces",
    shoot_list: [],
    notes: [],
    pieces: [
      planPiece(1, { count: 12, est_usd: 3.6, tier_a_only: true, deferred: ["narration in your voice (M2, voiceover)"] }),
      planPiece(2, { status: "dropped", intent: "A dropped one" }),
    ],
    questions: [],
    deferred: ["B-roll (M2)"],
    est_usd_total: 4.2,
    est_ready_minutes: 100,
    ...over,
  };
}

test("the plain pieces of the first line", () => {
  expect(aboutUsd(4.2)).toBe("about $4");
  expect(aboutUsd(0.42)).toBe("about 42 cents");
  expect(clockTime(new Date(NOW.getTime() + 100 * 60_000), TZ)).toBe("3:40 pm");
  expect(reviewMinutes(plan())).toBe(15);
  expect(summaryLine(plan(), NOW, TZ)).toBe("12 pieces, about $4, ready by 3:40 pm, about 15 minutes of your review");
  const one = plan({ pieces: [planPiece(1)] });
  expect(summaryLine(one, NOW, TZ)).toMatch(/^1 piece, /);
});

test("the card leads with that line, then the pieces in plain words; the check and tier A note are on the sheet", () => {
  const card = renderPlanCard(orderSheet(), plan(), "G1", { now: NOW, timeZone: TZ });
  const lines = card.text.split("\n");
  expect(lines[0]).toBe("Order 14 plan: 12 pieces, about $4, ready by 3:40 pm, about 15 minutes of your review.");
  expect(lines).toContain(" 1  12 shorts, 30-45 s, for Shorts, TikTok, Reels: The aura tax, explained (video 1)");
  expect(lines).toContain(" 2  Dropped: Short, 30-45 s, for Shorts, TikTok, Reels: A dropped one (video 1)");
  expect(card.text).not.toMatch(/turn:|payoff:|motif:|tier A only|fills:/);
  expect(lines.at(-1)).toBe("Not yet: B-roll (next build), narration in your voice (next build). Piece 1 ships without them.");
  expect(lines.filter((l) => l.startsWith("Not yet"))).toHaveLength(1);
});

test("a later version says it's a new plan; a shoot list says parts", () => {
  const v2 = renderPlanCard(orderSheet(), plan({ version: 2 }), "G1", { now: NOW, timeZone: TZ });
  expect(v2.text.split("\n")[0]).toMatch(/^Order \d+ new plan: 12 pieces/);
  const shoot = renderPlanCard(
    orderSheet(),
    plan({
      mode: "director",
      pieces: [],
      deferred: [],
      shoot_list: [{ n: 1, lane: "divine-union", series: null, intent: "x", say: "There is a tax on your aura.", angle: "close", phone: "main phone", place: "the temple", length_sec: 30, fills: [] }],
    }),
    "G1",
    { now: NOW, timeZone: TZ },
  );
  expect(shoot.text.split("\n")[0]).toMatch(/^Order \d+ shoot list: 1 part to film, about \$4\.$/);
});

test("Not yet says when each lands", () => {
  expect(deferredItem("narration in your voice (M2, voiceover)")).toEqual({ what: "narration in your voice", when: "next build" });
  expect(deferredItem("auto-posting (M3)")).toEqual({ what: "auto-posting", when: "with posting" });
  expect(deferredItem("posting")).toEqual({ what: "posting", when: "later" });
  expect(notYetLine({ deferred: [], pieces: [planPiece(1)] })).toBeNull();
  expect(notYetLine({ deferred: [], pieces: [planPiece(1, { deferred: ["B-roll (M2)"] }), planPiece(3, { deferred: ["B-roll (M2)"] })] })).toBe("Not yet: B-roll (next build). Pieces 1, 3 ship without it.");
  expect(ORDER_ID && SOURCE_A).toBeTruthy();
});

// G4 (Rye's answer 4c): the planner's questions as buttons under the card.
test("a question with choices: one line on the card, one button per choice under Approve, Edit and Kill", () => {
  const q = { question: "Open on the receipt or the stare?", options: ["On the receipt", "On the stare"] };
  const card = renderPlanCard(orderSheet(), plan({ questions: [q] }), "G1", { now: NOW, timeZone: TZ });
  expect(card.text).toContain("\nQuestion: Open on the receipt or the stare?");
  expect(card.buttons.slice(1)).toEqual([[{ text: "On the receipt", data: "q:G1:0:0" }], [{ text: "On the stare", data: "q:G1:0:1" }]]);
});

test("two questions are numbered, and their buttons say which; an old plan's plain question has no buttons and says Edit", () => {
  const both = plan({ questions: [{ question: "Long or short?", options: ["Long", "Short"] }, { question: "Which hook?", options: ["The price", "The stare"] }] });
  const card = renderPlanCard(orderSheet(), both, "G1", { now: NOW, timeZone: TZ });
  expect(card.text).toContain("\nQuestion 1: Long or short?\nQuestion 2: Which hook?");
  expect(card.buttons.slice(1).map((r) => r[0]!.text)).toEqual(["1: Long", "1: Short", "2: The price", "2: The stare"]);
  const old = Plan.parse({ ...plan(), questions: ["Which hook first?"] });
  const oldCard = renderPlanCard(orderSheet(), old, "G1", { now: NOW, timeZone: TZ });
  expect(oldCard.text).toContain("\nQuestion: Which hook first? (answer with Edit)");
  expect(oldCard.buttons).toHaveLength(1);
});

test("item 2: a choice that means You decide or Skip never gets a button, whatever its case", () => {
  const q = { question: "Long or short?", options: ["Long", "YOU DECIDE", "skip.", "Your call", "Short"] };
  expect(questionButtons({ questions: [q] }, "G1").map((r) => r[0]!.text)).toEqual(["Long", "Short"]);
  expect(planQuestions([q, { question: " Long or short? ", options: ["a", "b"] }])).toEqual([{ question: "Long or short?", options: ["Long", "Short"] }]);
  expect(ownChoices(["A", "a", "You decide!", "B"])).toEqual(["A", "B"]);
});
