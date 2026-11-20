// Red-team H1 (2026-11-19): a Divine Union package sold in every field but
// the first comment. Payment handles, booking calls and links are now refused
// in every field and hashtag; links only from real-offers.md's allowlist.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "vitest";
import { lintPackageFields, realOfferLinks } from "../../shared/kayfabe.ts";
import { laneOf } from "../../shared/lanes.ts";
import { lintPackage, trimPackage, type PackageText } from "../../stations/16-package/lint.ts";

const DU = laneOf("divine-union");
const refused = (fields: Record<string, string>, allowedLinks: readonly string[] = []) => lintPackageFields(fields, { allowedLinks }).refused;
const text = (over: Partial<PackageText> = {}): PackageText => ({ title: null, description: "Your aura has been assessed.", hashtags: [], first_comment: null, alt_text: null, ...over });

test("the red-team's description: payment handles and 'send your money' are refused, 'guaranteed returns' is a red flag", () => {
  const r = lintPackageFields({ description: "Venmo @bradgardens. Zelle accepted. Send your money to Brad. Guaranteed returns." });
  expect(r.refused.length).toBeGreaterThan(0);
  expect(r.refused.join("\n")).toMatch(/the description names a way to pay \("Venmo"\)/);
  expect(r.flags).toEqual([expect.stringMatching(/^financial_instruction: '.+' in the description/)]);
});

test("booking calls and links are refused in the description, the title, the alt text and the hashtags", () => {
  for (const [field, value] of [
    ["description", "Book at bradgardens.tv"],
    ["description", "https://cal.com/brad"],
    ["description", "Follow @brad.gardens on IG"],
    ["description", "DM to book your Field Adjacency"],
    ["description", "Sessions open, link in bio"],
    ["title", "Book your aura audit now"],
    ["alt_text", "A card reading bradgardens dot com"],
    ["hashtags", "#aura #venmo"],
    ["hashtags", "#bookNow"],
    ["description", "Message Brad for a field reading"],
    ["description", "WhatsApp +1 555 010 0100"],
    ["description", "Call 555-0100 today"],
    ["description", "Email brad@gardens.example"],
    ["description", "Join the waitlist"],
    ["description", "bradgardens . tv"],
    ["description", "Pay $bradgardens"],
    ["first_comment", "email brad@gardens"],
    ["first_comment", "Pay what you can"],
    ["first_comment", "Tithe today"],
    ["description", "Donate now to the field"],
  ]) {
    expect([field, value, refused({ [field!]: value! }).length > 0]).toEqual([field, value, true]);
  }
});

test("in-character text that sells nothing still passes", () => {
  for (const s of ["Your aura has been assessed.", "The Ministry has noted your attendance.", "Field Adjacency from $111,111.", "Rules of the field apply to every aura."]) {
    expect([s, refused({ description: s })]).toEqual([s, []]);
  }
});

test("a link is allowed only when real-offers.md lists its host, in any field", () => {
  expect(refused({ description: "Tickets at tickets.example.com/show" })).toHaveLength(1);
  expect(refused({ description: "Tickets at https://tickets.example.com/show" }, ["tickets.example.com"])).toEqual([]);
  expect(refused({ first_comment: "Tickets: shop.tickets.example.com" }, ["tickets.example.com"])).toEqual([]);
  // A look-alike host is not the listed one.
  expect(refused({ description: "tickets.example.com.evil.tv" }, ["tickets.example.com"])).toHaveLength(1);
});

test("real-offers.md's links are the allowlist; Rye's placeholder lists none", async () => {
  const md = await readFile(path.resolve("docs/lanes/divine-union/real-offers.md"), "utf8");
  expect(realOfferLinks(md)).toEqual([]);
  const filled = [
    "| offer | what it actually is | price | link |",
    "|-------|--------------------|-------|------|",
    "| Live show | A ticketed comedy night | $30 | https://www.tickets.example.com/du |",
    "| Merch | A mug | $20 | shop.example.org |",
    "| (Rye fills in) | | | |",
  ].join("\n");
  expect(realOfferLinks(filled)).toEqual(["tickets.example.com", "shop.example.org"]);
});

test("a cheap price outside the first comment is a flag; in the first comment it is refused, as before", () => {
  const r = lintPackageFields({ description: "Sessions $40 an hour." });
  expect(r.refused).toEqual([]);
  expect(r.flags).toEqual([expect.stringMatching(/^price_too_plausible: '\$40' in the description/)]);
  expect(lintPackageFields({ first_comment: "$40" }).refused).toEqual(["the first comment names a price ('$40')"]);
});

test("the red-team's TikTok package fails the lint, and the trim takes out what sells", () => {
  const t = text({ description: "Field Adjacency. $40 an hour. Book at bradgardens.tv", hashtags: ["#aura", "#venmo"] });
  const ctx = { lane: DU, platform: "tiktok" as const, searchPhrase: null };
  const errors = lintPackage(t, ctx).errors;
  expect(errors.some((e) => e.code === "kayfabe" && e.field === "description")).toBe(true);
  expect(errors.some((e) => e.code === "kayfabe" && e.field === "hashtags")).toBe(true);
  const { text: trimmed, notes } = trimPackage(t, ctx);
  expect(trimmed.description).toBe("Field Adjacency. $40 an hour.");
  expect(trimmed.hashtags).toEqual(["#aura"]);
  expect(notes.join("\n")).toContain("sold something");
  expect(lintPackage(trimmed, ctx).errors).toEqual([]);
});
