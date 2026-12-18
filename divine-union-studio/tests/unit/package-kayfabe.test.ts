// WP 1.6b review fixes: what a Divine Union viewer reads never names the joke
// (even inside a compound hashtag), never names Rye (however it's run
// together), and a first comment never sells (links, payment and contact
// words, prices in any currency). Every case here is one the review found.
import { expect, test } from "vitest";
import { EXPLICIT_TELL, plausiblePrice, pricesIn } from "../../shared/absurdity.ts";
import { lintPackageFields } from "../../shared/kayfabe.ts";
import { checkEdl } from "../../stations/12-direct/check.ts";
import { kitOf, lintContext } from "../helpers/check.ts";
import { edlFixture, sixBySix, wordsOf } from "../helpers/edl.ts";

const refused = (fields: Record<string, string>) => lintPackageFields(fields).refused;

// ---- 1. Tells inside compound hashtags and word forms --------------------------------

test("the reviewer's compound hashtags and 'comedian' are all refused", () => {
  const r = refused({ hashtags: "#comedytok #darkcomedy #sketchcomedy #parodyvideo #satiricalcomedy comedian" });
  expect(r).toHaveLength(1);
  for (const w of ["comedy", "parody", "satirical", "comedian"]) expect(r[0]).toContain(`"${w}"`);
});

test("every stem is caught, inside words too", () => {
  for (const s of ["comedy", "comedies", "comedic", "comedian", "comedically", "#comedytok", "satire", "satirical", "satirist", "satirize", "#satire", "parody", "parodies", "parodic", "parodying", "parodied", "spoof", "spoofing", "just kidding", "justkidding", "jk"]) {
    expect([s, EXPLICIT_TELL.test(s)]).toEqual([s, true]);
  }
});

test("ordinary words pass: 'comedown' (a stem with no tell after it), 'jerky', 'Satyr', 'paroled'", () => {
  // Decision: "comedown" is not a tell. Only comed + y, ies, ic, ian(s), ically, ienne is.
  for (const s of ["comedown", "jerky", "jkl", "Satyr", "paroled", "a com edy", "spook"]) expect([s, EXPLICIT_TELL.test(s)]).toEqual([s, false]);
});

test("Check C14 has the same coverage on EDL text", async () => {
  const words = wordsOf(sixBySix());
  const edl = edlFixture(words, {
    beats: [{ id: "b1", kind: "hook_card", at: "s1:w1", text: "Tonight on #darkcomedytok", who: null, cta: null, motion: "fade", duration: 0.7, hold_sec: 1.4 }],
  });
  const out = checkEdl(edl, lintContext(words, await kitOf()));
  expect(out.errors.some((e) => e.startsWith("C14") && e.includes('"comedy"'))).toBe(true);
});

// ---- 2. Rye's identity, however it's written -------------------------------------------

test("Rye's name, sites and handles are refused in every run-together form", () => {
  const forms = [
    "#RyeCordon",
    "#ryecordon",
    "ryecordon.com",
    "RYE",
    "Rye-Cordon",
    "rye_cordon",
    "r.y.e cordon",
    "Cordon",
    "#rieki",
    "Rieki777",
    "#multiplayerearth",
    "multiplayer.earth",
    "#RegenCivics",
    "regencivics.earth",
    "#regenearth",
    "SEEDS Regenerative",
    "rye-cordon-website",
    "@rye",
    "@regencivics",
  ];
  for (const f of forms) expect([f, refused({ description: `By ${f} today.` }).some((r) => r.includes("real identity"))]).toEqual([f, true]);
});

test("Divine Union's own handle and ordinary words pass", () => {
  for (const f of ["@themostdivineunion", "Brad Gardens", "rye bread", "a field of rye", "seeds in the soil", "recordings"]) {
    expect([f, refused({ description: f })]).toEqual([f, []]);
  }
});

// ---- 3. First comments that sell -----------------------------------------------------------

test("the reviewer's selling first comments are all refused", () => {
  for (const c of [
    "bit.ly/brad",
    "linktr.ee/bradgardens",
    "bradgardens.tv",
    "Venmo @bradgardens to begin",
    "Schedule your appointment, message us",
    "Comment FIELD and we'll send details",
    "Only €40 per session",
    "Visit bradgardens dot com",
    "DM us",
    "PayPal is fine",
    "cashapp works",
    "Zelle accepted",
    "Link in bio",
    "Book now",
  ]) {
    expect([c, refused({ first_comment: c }).length > 0]).toEqual([c, true]);
  }
  // In character and selling nothing: fine.
  expect(refused({ first_comment: "The Ministry has noted your attendance." })).toEqual([]);
});

test("euros and pounds are prices, held to the same floor", () => {
  expect(pricesIn("€40, £1,200, 40 euros, twelve pounds").map((p) => p.usd)).toEqual([40, 1200, 40, 12]);
  expect(plausiblePrice("Only €40 per session", 11111)?.match).toBe("€40");
  expect(plausiblePrice("£111,111 per lifetime", 11111)).toBeNull();
  expect(lintPackageFields({ description: "Sessions from £99." }).flags).toEqual([expect.stringMatching(/^price_too_plausible: '£99' in the description/)]);
});
