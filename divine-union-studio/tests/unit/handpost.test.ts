// The hand-posting bridge through the app (upgrades v2 item 5): /today, the
// daily list and its retry, Mark posted with and without a link, /posted,
// the per-lane switch, the Divine Union checklist and /bio, and the post
// history feeding spacing and Check C21's look back.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { DEFAULT_BIO_TELL } from "../../shared/absurdity.ts";
import { getState } from "../../shared/app-state.ts";
import { jobs, orders, packages, pieces, posts } from "../../shared/db/schema.ts";
import type { PackageFields } from "../../shared/packages.ts";
import { postingOn } from "../../shared/posting.ts";
import { postedPrints } from "../../stations/12-direct/posted.ts";
import { takenSlots } from "../../stations/16-package/station.ts";
import { SENT_KEY } from "../../stations/17-handpost/station.ts";
import { dayOf } from "../../stations/17-handpost/today.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { button, command, text } from "../helpers/events.ts";
import { seedPackagePiece } from "../helpers/fake-package.ts";
import { P01, P02A, P02B } from "../helpers/mining.ts";
import { ORDER_ID } from "../helpers/order-plans.ts";

const HST = "Pacific/Honolulu";
// Rye's day, as the app reads it: the real clock, since /today reads it.
const day = dayOf(new Date(), HST);
const at = (hours: number) => new Date(day.start.getTime() + hours * 3_600_000);

const ID = (c: string) => `01JPKG${c.repeat(20)}`;
const A = ID("A"); // Regen Civics, piece 2a, TikTok, today, zipped
const B = ID("B"); // Regen Civics, piece 1, YouTube Shorts, today, no zip yet
const C = ID("C"); // Divine Union, piece 2b, TikTok, today
const D = ID("D"); // Regen Civics, piece 2a, Instagram Reels, tomorrow

const fields = (over: Partial<PackageFields>): PackageFields => ({
  title: null,
  description: "Rent is due, and the soil does not care.",
  hashtags: ["#regen"],
  first_comment: "Which part of your street could hold water?",
  alt_text: null,
  search_phrase: null,
  chapters: [],
  localizations: {},
  ai_label: false,
  made_for_kids: false,
  paid_placement: false,
  post_at: at(12).toISOString(),
  cover_key: null,
  thumb_keys: [],
  captions_srt_key: null,
  captions_vtt_key: null,
  cover_timestamp_ms: null,
  ...over,
});

let t: TestApp;
let seq: number;

async function addPackage(id: string, pieceId: string, lane: string, platform: string, f: Partial<PackageFields>, over: Partial<typeof packages.$inferInsert> = {}) {
  await t.db.insert(packages).values({ id, pieceId, orderId: ORDER_ID, lane, platform, version: 1, renderId: null, fields: fields(f), lint: [], status: "approved", recipe: "claude@1", zipKey: null, ...over });
}

beforeEach(async () => {
  t = await makeTestApp();
  // An order with its pieces, and piece 2a's EDL v1 in R2 (for the C21 look back).
  await seedPackagePiece(t.db, t.blobs, "regen-civics", ["tiktok", "instagram_reel"]);
  await t.db.update(pieces).set({ edlVersion: 1, status: "approved" });
  await t.db.update(pieces).set({ lane: "divine-union" }).where(eq(pieces.id, P02B));
  seq = (await t.db.select({ seq: orders.seq }).from(orders))[0]!.seq;
  await addPackage(A, P02A, "regen-civics", "tiktok", {}, { zipKey: "packages/a.zip" });
  await addPackage(B, P01, "regen-civics", "youtube_short", { title: "Who owns the rain?", post_at: at(13).toISOString() });
  await addPackage(C, P02B, "divine-union", "tiktok", { description: "Field Adjacency begins at $111,111.", hashtags: ["#fieldadjacency"], first_comment: "Proximity is the service.", ai_label: true });
  await addPackage(D, P02A, "regen-civics", "instagram_reel", { post_at: at(36).toISOString() });
});
afterEach(() => t.cleanup());

const card = (packageId: string) => t.messenger.cards().find((m) => m.opts.buttons?.some((row) => row.some((b) => b.data === `mp:${packageId}`)));
const postRow = async (packageId: string) => (await t.db.select().from(posts).where(eq(posts.packageId, packageId)))[0];

/** Taps Mark posted on a package's card and answers its prompt. */
async function markPosted(packageId: string, reply: string) {
  await t.app.handle(button(`mp:${packageId}`));
  const prompt = t.messenger.sent.at(-1)!;
  expect(prompt.opts.forceReply).toBe(true);
  await t.app.handle(text(reply, 50, prompt.id));
}

describe("/today", () => {
  test("lists today's approved packages in lanes that are on: a card each, then its texts", async () => {
    await t.app.handle(command("today"));
    const texts = t.messenger.texts();
    expect(texts[0]).toMatch(/^Post today, .*: 2 \(Regen Civics 2\)\.\nEach one: download the zip, post it, then tap Mark posted\.\nDivine Union posting is off: 1 package not listed\. \/posting du on$/);
    // A is zipped: the link to it. B isn't: its zip job is queued and the card says so.
    expect(card(A)!.text).toContain(`Regen Civics, TikTok,`);
    expect(card(A)!.text).toContain(`Piece ${seq}-2a.`);
    expect(card(A)!.opts.buttons![0]![0]).toMatchObject({ text: "Download zip", url: expect.stringContaining("packages/a.zip") });
    expect(card(B)!.text).toContain("Zip: being made.");
    expect((await t.db.select().from(jobs).where(eq(jobs.kind, "package_zip"))).map((j) => j.subject)).toEqual([B]);
    expect(texts).toContain("Who owns the rain?");
    expect(texts).toContain("Which part of your street could hold water?");
    // Tomorrow's and Divine Union's (off) aren't listed.
    expect(card(C)).toBeUndefined();
    expect(card(D)).toBeUndefined();
  });

  test("an excluded package, or one of an older version, isn't listed", async () => {
    await t.db.update(packages).set({ status: "excluded" }).where(eq(packages.id, B));
    await t.db.update(pieces).set({ edlVersion: 2 }).where(eq(pieces.id, P02A));
    await t.app.handle(command("today"));
    expect(t.messenger.texts()[0]).toMatch(/^Nothing to post today/);
  });
});

describe("Mark posted", () => {
  test("with a link: the link's host is checked, then a posts row", async () => {
    await markPosted(A, "https://www.instagram.com/reel/abc/");
    expect(await postRow(A)).toBeUndefined();
    expect(t.messenger.sent.at(-1)!.text).toBe(`Not marked: www.instagram.com is not a TikTok link. Paste the TikTok link for piece ${seq}-2a, or reply skip.`);
    expect(t.messenger.sent.at(-1)!.opts.forceReply).toBe(true);
    // The new prompt takes the right link.
    await t.app.handle(text("https://www.tiktok.com/@regencivics/video/7311", 51, t.messenger.sent.at(-1)!.id));
    expect(t.messenger.texts().at(-1)).toBe(`Marked posted: piece ${seq}-2a on TikTok.`);
    const row = await postRow(A);
    expect(row).toMatchObject({ pieceId: P02A, packageId: A, orderId: ORDER_ID, lane: "regen-civics", platform: "tiktok", account: "tiktok", url: "https://www.tiktok.com/@regencivics/video/7311", markedBy: "rye", markedVia: "telegram" });
    // A second tap: already done.
    await t.app.handle(button(`mp:${A}`));
    expect(t.messenger.answers.at(-1)).toEqual({ callbackId: "cb-1", text: "Already marked posted." });
    // /today now shows it as posted, with no card.
    t.messenger.clear();
    await t.app.handle(command("today"));
    expect(t.messenger.texts()[0]).toContain(`Posted: ${seq}-2a TikTok.`);
    expect(card(A)).toBeUndefined();
  });

  test("without a link: skip, then /posted fills it in later", async () => {
    await markPosted(A, "skip");
    expect(t.messenger.texts().at(-1)).toBe(`Marked posted: piece ${seq}-2a on TikTok, no link yet. Add it later: /posted ${seq}-2a <link>`);
    const before = await postRow(A);
    expect(before).toMatchObject({ url: null, platform: "tiktok" });
    await t.app.handle(command("posted", `${seq}-2a https://x.com/regencivics/status/1`));
    expect(t.messenger.texts().at(-1)).toBe(`x.com isn't where piece ${seq}-2a goes (TikTok, Instagram Reels).`);
    await t.app.handle(command("posted", `${seq}-2a https://www.tiktok.com/@regencivics/video/7311`));
    expect(t.messenger.texts().at(-1)).toBe(`Added the link for piece ${seq}-2a on TikTok.`);
    const after = await postRow(A);
    expect(after!.url).toBe("https://www.tiktok.com/@regencivics/video/7311");
    // The time Rye tapped stays.
    expect(after!.postedAt.getTime()).toBe(before!.postedAt.getTime());
  });

  test("/posted marks a post Rye never tapped, picks the platform by the link, and says how to use it", async () => {
    await t.app.handle(command("posted", `${seq} 2a https://www.instagram.com/reel/abc/`));
    expect(t.messenger.texts().at(-1)).toBe(`Marked posted: piece ${seq}-2a on Instagram Reels.`);
    expect(await postRow(D)).toMatchObject({ platform: "instagram_reel", account: "instagram", url: "https://www.instagram.com/reel/abc/" });
    await t.app.handle(command("posted", ""));
    expect(t.messenger.texts().at(-1)).toMatch(/^Usage: \/posted 14-2 <link>/);
    await t.app.handle(command("posted", `${seq}-9 https://www.tiktok.com/x`));
    expect(t.messenger.texts().at(-1)).toBe(`No piece ${seq}-9.`);
  });
});

describe("the per-lane switch and the Divine Union checklist", () => {
  test("Regen Civics starts on and Divine Union off; /posting du on lists Divine Union with its checklist", async () => {
    expect(await postingOn(t.db, "regen-civics")).toBe(true);
    expect(await postingOn(t.db, "divine-union")).toBe(false);
    await t.app.handle(command("posting"));
    expect(t.messenger.texts().at(-1)).toMatch(/^Posting: Divine Union off, Regen Civics on, Rye off\./);
    await t.app.handle(command("posting", "du on"));
    expect(t.messenger.texts().at(-1)).toBe("Divine Union posting is on. Its packages go on the post today list. Each of its items carries the pre-post checklist.");
    t.messenger.clear();
    await t.app.handle(command("today"));
    expect(t.messenger.texts()[0]).toMatch(/: 3 \(Divine Union 1, Regen Civics 2\)\./);
    const du = card(C)!.text;
    expect(du).toContain("Before you post (Divine Union):");
    expect(du).toContain("CHECK  Bio not checked yet. Paste the TikTok bio: /bio du tiktok <bio>");
    expect(du).toContain("OK  AI label on");
    expect(du).toContain("OK  No caption tell (the package lint passed)");
    expect(du).toContain("OK  No link to Rye");
    expect(du).toContain("OK  Nothing for sale");
    // Regen Civics cards carry no checklist.
    expect(card(A)!.text).not.toContain("Before you post");
    // A bio that passes is remembered for the checklist.
    await t.app.handle(command("bio", `du tiktok Brad and his beloved. ${DEFAULT_BIO_TELL}`));
    expect(t.messenger.texts().at(-1)).toBe("Bio OK: it carries the tell. Saved for the TikTok account.");
    t.messenger.clear();
    await t.app.handle(command("today"));
    expect(card(C)!.text).toMatch(/OK {2}Bio carries the tell \(checked /);
    // Off again: gone from the list.
    await t.app.handle(command("posting", "du off"));
    expect(t.messenger.texts().at(-1)).toBe("Divine Union posting is off. It leaves the post today list.");
    t.messenger.clear();
    await t.app.handle(command("today"));
    expect(card(C)).toBeUndefined();
    await t.app.handle(command("posting", "du maybe"));
    expect(t.messenger.texts().at(-1)).toMatch(/^Usage: \/posting/);
  });
});

describe("/bio", () => {
  test("one line: what's missing for Divine Union, nothing of Divine Union for Regen Civics", async () => {
    await t.app.handle(command("bio", "11,111 lifetimes together. Abundance by proximity."));
    expect(t.messenger.texts().at(-1)).toBe('Bio not ready: missing "Field Adjacency from $111,111.".');
    expect(await getState(t.db, "bio_ok:divine-union")).toBeNull();
    await t.app.handle(command("bio", `du ${DEFAULT_BIO_TELL}`));
    expect(t.messenger.texts().at(-1)).toBe("Bio OK: it carries the tell. Saved for every Divine Union account.");
    await t.app.handle(command("bio", "civics Regenerative civics. Ask Brad Gardens."));
    expect(t.messenger.texts().at(-1)).toBe('Take out "Brad Gardens": nothing from Divine Union goes in a Regen Civics bio.');
    await t.app.handle(command("bio", "civics Regenerative civics, one street at a time."));
    expect(t.messenger.texts().at(-1)).toBe("Bio OK for Regen Civics: nothing from Divine Union in it.");
    await t.app.handle(command("bio", ""));
    expect(t.messenger.texts().at(-1)).toMatch(/^Usage: \/bio du tiktok/);
  });
});

describe("the daily list", () => {
  test("waits for the hour, sends once, and a failed send goes again next pass without repeating the rest", async () => {
    expect(await t.app.postToday(at(7))).toBe("early");
    expect(t.messenger.sent).toEqual([]);
    // Telegram refuses A's caption.
    t.messenger.failNext(/^Rent is due/);
    expect(await t.app.postToday(at(8))).toBe("failed");
    const sentBefore = t.messenger.texts();
    expect(sentBefore.at(-1)).toMatch(/^The post today list didn't all send \(Telegram: 502 Bad Gateway\)\. It tries again in 15 minutes; \/today sends it now\.$/);
    expect(JSON.parse((await getState(t.db, SENT_KEY))!)).toMatchObject({ day: day.key, done: false });
    t.messenger.clear();
    expect(await t.app.postToday(at(8.25))).toBe("sent");
    const resent = t.messenger.texts();
    // Picks up at A's caption: no second header, no second A card.
    expect(resent[0]).toBe("Rent is due, and the soil does not care.\n\n#regen");
    expect(resent.filter((m) => m.startsWith("Post today"))).toEqual([]);
    expect(card(A)).toBeUndefined();
    expect(card(B)).toBeDefined();
    t.messenger.clear();
    expect(await t.app.postToday(at(8.5))).toBe("done");
    expect(t.messenger.sent).toEqual([]);
  });

  test("a day with nothing to post stays quiet", async () => {
    await t.db.update(packages).set({ status: "excluded" });
    expect(await t.app.postToday(at(9))).toBe("nothing");
    expect(t.messenger.sent).toEqual([]);
  });
});

describe("the post history feeds spacing and the 90-day check", () => {
  test("spacing: a posted package counts at its real time, not its suggested one", async () => {
    await markPosted(A, "skip");
    const postedAt = (await postRow(A))!.postedAt;
    const taken = await takenSlots(t.db, "regen-civics", "tiktok", "another-piece");
    expect(taken.map((d) => d.getTime())).toContain(postedAt.getTime());
    expect(taken.map((d) => d.toISOString())).not.toContain(at(12).toISOString());
  });

  test("C21's look back: a post's print from its own EDL version and words", async () => {
    await markPosted(A, "https://www.tiktok.com/@regencivics/video/1");
    const prints = await postedPrints(t, "regen-civics", "another-piece");
    expect(prints).toHaveLength(1);
    expect(prints[0]).toMatchObject({ piece: P02A, platform: "tiktok", account: "tiktok" });
    expect(prints[0]!.trigrams.size).toBeGreaterThan(0);
    // The piece itself, and another lane, look back at nothing.
    expect(await postedPrints(t, "regen-civics", P02A)).toEqual([]);
    expect(await postedPrints(t, "divine-union", "another-piece")).toEqual([]);
  });
});
