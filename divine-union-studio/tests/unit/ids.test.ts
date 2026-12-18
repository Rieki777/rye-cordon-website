import { expect, test } from "vitest";
import { clipCode, clipIdFor, newSourceId, parseCode } from "../../shared/ids.ts";

test("source ids are ULIDs; clip ids hang off them", () => {
  const id = newSourceId();
  expect(id).toMatch(/^[0-9A-Z]{26}$/);
  expect(clipIdFor(id, 1)).toBe(`${id}-c01`);
  expect(clipIdFor(id, 12)).toBe(`${id}-c12`);
  expect(clipIdFor(id, 0)).toBe(`${id}-long`);
});

test("the short codes Rye sees", () => {
  expect([clipCode(42, 3), clipCode(42, 0)]).toEqual(["#42-3", "#42-long"]);
});

test("parses what Rye types", () => {
  expect(parseCode("#42-1")).toEqual({ seq: 42, n: 1 });
  expect(parseCode(" 42 ")).toEqual({ seq: 42, n: null });
  expect(parseCode("42-long")).toEqual({ seq: 42, n: 0 });
  expect(parseCode("abc")).toBeNull();
});
