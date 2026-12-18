// Red-team LOW (2026-11-19): Rye's identity, read in both directions. No
// false alarm on bread, fields or cordons; no miss on a lowercase name that
// is clearly his, a spelled-out site, or a disguised letter.
import { expect, test } from "vitest";
import { hasTell, identityIn } from "../../shared/kayfabe.ts";

const named = (s: string) => [s, identityIn(s).length > 0];

test("ordinary words are not Rye: bread, fields, cordons", () => {
  for (const s of [
    "cordon bleu",
    "Cordon Bleu",
    "chicken cordon bleu tonight",
    "the street was cordoned off",
    "police cordon off the plaza",
    "a police cordon",
    "rye bread",
    "Rye Bread",
    "RYE BREAD",
    "a field of rye",
    "Rye whiskey",
    "rye fields at dawn",
    "Rye field of dreams",
    "Brad Gardens",
    "@themostdivineunion",
    "Ryan",
  ]) {
    expect(named(s)).toEqual([s, false]);
  }
});

test("Rye's name, handles and sites are caught, a lowercase 'rye' only when it is clearly a name", () => {
  for (const s of [
    "Rye",
    "RYE",
    "Rye's field",
    "rye's field",
    "rye’s field",
    "rye says hello",
    "and rye said no",
    "@rye",
    "@ryecordon",
    "rye cordon",
    "Rye Cordon",
    "Mr. Cordon",
    "#cordon",
    "multiplayer.earth",
    "multiplayer dot earth",
    "multiplayer . earth",
    "regencivics dot earth",
    "ryecordon dot com",
    "Rуe", // Cyrillic u
    "R y e",
    "R.Y.E.",
  ]) {
    expect(named(s)).toEqual([s, true]);
  }
});

test("hasTell reads the same identity", () => {
  expect(hasTell("Find us at multiplayer dot earth")).toBe(true);
  expect(hasTell("Chicken cordon bleu and rye bread")).toBe(false);
});
