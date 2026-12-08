// Red-team M8 (2026-11-19): Check C14 and the brand kit refused the words that
// name the joke but not Rye himself, so "Rye Cordon", "@ryecordon" and
// "multiplayer.earth" could be burned into a lower third or an end card.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "vitest";
import { BrandKitFile, kitErrors } from "../../shared/brand.ts";
import { compileFixes } from "../../stations/15-qc/fixes.ts";
import { checkEdl } from "../../stations/12-direct/check.ts";
import { kitOf, lintContext } from "../helpers/check.ts";
import { edlFixture, sixBySix, wordsOf } from "../helpers/edl.ts";

const DOCS = path.resolve("docs");

test("C14 refuses Rye's identity in a lower third, its name line, an end card's call to action and a version's text", async () => {
  const words = wordsOf(sixBySix());
  const edl = edlFixture(words, {
    beats: [
      { id: "b1", kind: "hook_card", at: "s1:w1", text: "Your aura has been assessed.", who: null, cta: null, motion: "fade", duration: 0.7, hold_sec: 1.4 },
      { id: "lt", kind: "lower_third", at: "s1:w7", text: "Rye Cordon", who: "@ryecordon", cta: null, motion: "fade", duration: 0.7, hold_sec: 1.4 },
      { id: "end", kind: "end_card", at: null, text: "Now booking.", who: null, cta: "multiplayer.earth", motion: "fade", duration: 0.7, hold_sec: 1.4 },
    ],
  });
  edl.versions[0]!.ending = { kind: "end_card", text: "multiplayer dot earth" };
  const out = checkEdl(edl, lintContext(words, await kitOf()));
  const c14 = out.errors.filter((e) => e.startsWith("C14"));
  for (const where of ["beat lt:", "beat lt name:", "beat end call to action:", "the tiktok ending:"]) {
    expect([where, c14.some((e) => e.includes(where) && e.includes("Rye's real identity"))]).toEqual([where, true]);
  }
  expect(out.ok).toBe(false);
});

test("C14 leaves Brad Gardens and the cordon bleu alone", async () => {
  const words = wordsOf(sixBySix());
  const edl = edlFixture(words, {
    beats: [
      { id: "b1", kind: "hook_card", at: "s1:w1", text: "Cordon bleu, per aura.", who: null, cta: null, motion: "fade", duration: 0.7, hold_sec: 1.4 },
      { id: "lt", kind: "lower_third", at: "s1:w7", text: "Brad Gardens", who: "Brad Gardens", cta: null, motion: "fade", duration: 0.7, hold_sec: 1.4 },
    ],
  });
  const out = checkEdl(edl, lintContext(words, await kitOf()));
  expect(out.errors.filter((e) => e.startsWith("C14"))).toEqual([]);
});

test.each(["Visit multiplayer.earth", "Rye Cordon, now booking.", "@ryecordon"])("Divine Union's kit refuses Rye's identity %j in its own lines", async (line) => {
  const raw = BrandKitFile.parse(JSON.parse(await readFile(path.join(DOCS, "lanes/divine-union/brand.json"), "utf8")));
  expect(kitErrors({ ...raw, disclosure_line: line }).join("\n")).toContain("Rye's real identity");
  expect(kitErrors({ ...raw, end_card: { ...raw.end_card, text: line } }).join("\n")).toContain("Rye's real identity");
  // A sincere lane may name him (his own first-person pieces folded into Regen Civics, 2026-11-22).
  const civics = BrandKitFile.parse(JSON.parse(await readFile(path.join(DOCS, "lanes/regen-civics/brand.json"), "utf8")));
  expect(kitErrors({ ...civics, disclosure_line: line })).toEqual([]);
});

test("a critic's shorten_text fix can't put Rye's name on screen", async () => {
  const words = wordsOf(sixBySix());
  const edl = edlFixture(words);
  const out = compileFixes(edl, words, await kitOf(), [{ op: "shorten_text", target: "beat", id: "b1", text: "Rye Cordon assesses" }]);
  expect(out.compiled).toEqual([]);
  expect(out.rejected[0]?.why).toContain("Rye's real identity");
});
