import { expect, test } from "vitest";
import { DEFAULT_BIO_TELL, DEFAULT_PRICE_FLOOR_USD, bioHasTell, plausiblePrice, pricesIn } from "../../shared/absurdity.ts";

const FLOOR = DEFAULT_PRICE_FLOOR_USD;
const plausible = (text: string, floor = FLOOR) => plausiblePrice(text, floor)?.match ?? null;

test("the floor is $11,111 by default, and the bio tell is the in-world line (Rye, 2026-11-17)", () => {
  expect(DEFAULT_PRICE_FLOOR_USD).toBe(11111);
  expect(DEFAULT_BIO_TELL).toBe("11,111 lifetimes together. Field Adjacency from $111,111.");
  expect(DEFAULT_BIO_TELL.toLowerCase()).not.toContain("comedy");
  expect(plausible(DEFAULT_BIO_TELL)).toBeNull();
});

test("reads dollar amounts in digits and in words", () => {
  const amounts = (text: string) => pricesIn(text).map((p) => [p.match, p.usd]);
  expect(amounts("It is $40.")).toEqual([["$40", 40]]);
  expect(amounts("$111,111 and $2k and $1.5 million")).toEqual([["$111,111", 111111], ["$2k", 2000], ["$1.5 million", 1500000]]);
  expect(amounts("Forty dollars. Four hundred bucks.")).toEqual([["Forty dollars", 40], ["Four hundred bucks", 400]]);
  expect(amounts("eleven thousand one hundred eleven dollars")).toEqual([["eleven thousand one hundred eleven dollars", 11111]]);
  expect(amounts("40 USD")).toEqual([["40 USD", 40]]);
  // A bare number is not a price the code can see.
  expect(amounts("The aura tax is four hundred. Per aura.")).toEqual([]);
  expect(amounts("We have 40 auras.")).toEqual([]);
});

test("a price under the floor in a normal unit is too plausible", () => {
  expect(plausible("A session is $40.")).toBe("$40");
  expect(plausible("It is forty dollars an hour.")).toBe("forty dollars");
  expect(plausible("Just $11,110.")).toBe("$11,110");
});

test("a price at or over the floor passes", () => {
  expect(plausible("Field Adjacency from $111,111.")).toBeNull();
  expect(plausible("It is $11,111.")).toBeNull();
  expect(plausible("$40", 40)).toBeNull();
});

test("an absurd unit or duration lets a small price pass", () => {
  expect(plausible("It is $400 per aura.")).toBeNull();
  expect(plausible("It is $400. Per aura.")).toBeNull();
  expect(plausible("$40 per lifetime")).toBeNull();
  expect(plausible("$4 per breath")).toBeNull();
  expect(plausible("Forty dollars per incarnation.")).toBeNull();
  expect(plausible("$40 in abundance units")).toBeNull();
  expect(plausible("$40. Four hours, you sit near us.")).toBeNull();
  expect(plausible("$40 for three lifetimes")).toBeNull();
  expect(plausible("$90 for two days in our field")).toBeNull();
});

test("an absurd unit belongs to its own price, never the next one", () => {
  expect(plausible("$40 for the session. $400 per aura.")).toBe("$40");
  expect(plausible("$40 an hour, and the aura is extra")).toBe("$40");
  // Hours alone, with no proximity, are a normal unit.
  expect(plausible("$40 for four hours of coaching")).toBe("$40");
});

test("the first too-plausible price is the one reported, with where it starts", () => {
  expect(plausiblePrice("$111,111 now, or $40 later", FLOOR)).toEqual({ match: "$40", index: 17 });
});

test("the bio guard looks for the tell, ignoring case and spacing", () => {
  expect(bioHasTell(`The Most Divine Union. ${DEFAULT_BIO_TELL}`, DEFAULT_BIO_TELL)).toBe(true);
  expect(bioHasTell("11,111 lifetimes  together.\nField adjacency from $111,111.", DEFAULT_BIO_TELL)).toBe(true);
  expect(bioHasTell("11,111 lifetimes together.", DEFAULT_BIO_TELL)).toBe(false);
  expect(bioHasTell("anything", "")).toBe(false);
});
