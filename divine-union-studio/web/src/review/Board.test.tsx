// Red-team H3 (2026-11-19): the Board's "Kayfabe flagged" filter reads the
// flags the renders source now fills in (it always read 0 before).
import { expect, test } from "vitest";
import { matches } from "./Board.tsx";
import { piece } from "./fixtures.test-util.ts";

test("a piece with a kayfabe flag is in the Kayfabe filter; one without is not", () => {
  expect(matches(piece({ kayfabe: ["bleep_or_cut: \"comedy\" (s1:w11) is masked in the tiktok captions"] }), "kayfabe")).toBe(true);
  expect(matches(piece({ kayfabe: [] }), "kayfabe")).toBe(false);
});
