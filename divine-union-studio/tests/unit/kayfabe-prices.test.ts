// Red-team M6 (2026-11-19): the price detector. Every case here is one the
// red-team's probes (probe.ts, probe2.ts) found passing the absurdity floor.
import { expect, test } from "vitest";
import { DEFAULT_PRICE_FLOOR_USD, plausiblePrice, pricesIn } from "../../shared/absurdity.ts";
import { lintPackageFields } from "../../shared/kayfabe.ts";

const FLOOR = DEFAULT_PRICE_FLOOR_USD;
const plausible = (text: string) => plausiblePrice(text, FLOOR)?.match ?? null;
const usdOf = (text: string) => pricesIn(text).map((p) => p.usd);

test("a unit belongs to the price it follows: '$400 per aura or $40 an hour' flags the $40", () => {
  expect(plausible("$400 per aura or $40 an hour")).toBe("$40");
  expect(plausible("$400 per aura, but a private session is $40.")).toBe("$40");
  expect(plausible("$999 per aura... no wait $40 an hour")).toBe("$40");
  expect(plausible("$40 per breath ($40/hr)")).toBe("$40");
});

test("a sentence end closes a price's unit window: '$40 an hour. Results last lifetimes.' flags", () => {
  expect(plausible("$40 an hour. Results last lifetimes.")).toBe("$40");
  expect(plausible("$40 for the hour. A lifetime of auras follows.")).toBe("$40");
});

test("a price that ends its own sentence still takes its unit from the next one (kayfabe.md's examples)", () => {
  expect(plausible("$40. Four hours, you sit near us.")).toBeNull();
  expect(plausible("It is $400. Per aura.")).toBeNull();
});

test("currency codes before the amount, symbols after it, and the yen are prices", () => {
  expect(plausible("USD 40")).toBe("USD 40");
  expect(plausible("Only EUR 40 tonight")).toBe("EUR 40");
  expect(plausible("40$")).toBe("40$");
  expect(plausible("40 € a session")).toBe("40 €");
  expect(plausible("40usd")).toBe("40usd");
  expect(plausible("¥4000")).toBe("¥4000");
  // The yen reads at about a hundredth of a dollar: ¥4000 is $40, ¥1,111,100 clears the floor.
  expect(usdOf("¥4000")).toEqual([40]);
  expect(plausible("¥1,111,100")).toBeNull();
});

test("full-width digits and signs are read after NFKC", () => {
  expect(plausible("＄40")).toBe("$40");
  expect(plausible("$４０")).toBe("$40");
  expect(plausible("￥4000")).toBe("¥4000");
});

test("'grand' is a thousand", () => {
  expect(usdOf("2 grand")).toEqual([2000]);
  expect(plausible("2 grand")).toBe("2 grand");
  expect(plausible("Twelve grand, per incarnation.")).toBeNull();
  expect(plausible("The grand prize is an aura.")).toBeNull();
  expect(plausible("one grand prize")).toBeNull();
});

test("'$4O' with a letter O reads as a disguised price and is flagged, whatever it adds up to", () => {
  expect(plausible("$4O")).toBe("$4O");
  expect(plausible("Just $1l,OOO per aura")).toBe("$1l,OOO");
  // Ordinary text next to a price is not a disguise.
  expect(plausible("$40 Off")).toBe("$40");
  expect(plausible("$111,111 Only")).toBeNull();
});

test("what kept passing before still passes", () => {
  for (const s of ["$111,111", "$11,111 per minute", "$40 per aura", "only $40 for every soul in your family", "$40 per lifetime of payments", "$40k", "$1.5 million"]) {
    expect([s, plausible(s)]).toEqual([s, null]);
  }
});

test("the package lint flags the new forms too", () => {
  expect(lintPackageFields({ description: "Sessions from ＄40." }).flags).toEqual([expect.stringMatching(/^price_too_plausible: '\$40' in the description/)]);
  expect(lintPackageFields({ first_comment: "USD 40" }).refused.some((r) => r.includes("names a price"))).toBe(true);
});
