// F12: a hold past MAX_HOLD_MS is trimmed before the schema reads the Director's output
// (order 2, live: a revise asked for hold_after_ms over 10000 and lost the whole edit).
import { expect, test } from "vitest";
import { MAX_HOLD_MS } from "../../shared/edl.ts";
import { clampHolds } from "../../stations/12-direct/director.ts";

test("holds over the ceiling come down to it; everything else is left alone", () => {
  const out = clampHolds({
    ops: [
      { op: "set", segment: "g1", set: { hold_after_ms: 15_000, pad_out_ms: 150 } },
      { op: "set", segment: "g2", set: { hold_after_ms: 900 } },
    ],
    segments: [{ id: "g3", end_hold_ms: 12_000, protected_pauses: [{ after_word: "s1:w4", ms: 11_000 }, { after_word: "s1:w9", ms: 600 }] }],
    other: { ms: 50_000 },
    approve_odds: 0.6,
  });
  expect(out).toEqual({
    ops: [
      { op: "set", segment: "g1", set: { hold_after_ms: MAX_HOLD_MS, pad_out_ms: 150 } },
      { op: "set", segment: "g2", set: { hold_after_ms: 900 } },
    ],
    segments: [{ id: "g3", end_hold_ms: MAX_HOLD_MS, protected_pauses: [{ after_word: "s1:w4", ms: MAX_HOLD_MS }, { after_word: "s1:w9", ms: 600 }] }],
    other: { ms: 50_000 },
    approve_odds: 0.6,
  });
});

test("non-objects pass through", () => {
  expect(clampHolds(null)).toBeNull();
  expect(clampHolds("text")).toBe("text");
  expect(clampHolds([1, 2])).toEqual([1, 2]);
});
