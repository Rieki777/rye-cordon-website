// Check C16 to C22 (WP 1.4): the virtual camera, the hook window, enhanced
// windows, and the rules decided since the M1 plan: live spine, AI fills
// (fills only from the plan's intents, never over a punchline, a face
// mid-line or a reaction hold), per-platform versions, and the near-duplicate
// check.
import { beforeAll, describe, expect, test } from "vitest";
import type { BrandKit } from "../../../shared/brand.ts";
import type { Edl, EdlFill, Version } from "../../../shared/edl.ts";
import type { Fill } from "../../../shared/order-contract.ts";
import { checkEdl, jaccard, versionPrint } from "../../../stations/12-direct/check.ts";
import { codes, kitOf, lintContext } from "../../helpers/check.ts";
import { EDL_ORDER, SIX_BY_SIX, edlFixture, seg, sixBySix, timedTranscript, wordsOf } from "../../helpers/edl.ts";

const words = wordsOf(sixBySix());
let du: BrandKit;
let civics: BrandKit;
beforeAll(async () => {
  du = await kitOf("divine-union");
  civics = await kitOf("regen-civics");
});

describe("C16: the virtual camera", () => {
  const tight = wordsOf(timedTranscript(SIX_BY_SIX, { gapSec: 0.05 }));
  test("fail: a shot change in a 50 ms gap, and an opening wide", () => {
    const edl = edlFixture(tight, {
      framing: {
        default: "auto",
        segments: {},
        aspects: {},
        shots: [
          { segment: "g1", after_word: null, size: "wide" },
          { segment: "g1", after_word: "s1:w3", size: "close" },
        ],
      },
    });
    const errors = checkEdl(edl, lintContext(tight, du)).errors.filter((e) => e.startsWith("C16"));
    expect(errors).toContain("C16 g1: a shot change after s1:w3 sits in a 50 ms gap; it needs 100 ms or a join");
    expect(errors).toContain("C16 h1/full: never open on a static wide shot");
  });

  test("pass: a push in at a sentence gap; the same hold is over Regen Civics' 4 s ceiling without it", () => {
    const shots = (withChange: boolean) => ({
      default: "auto" as const,
      segments: {},
      aspects: {},
      shots: [{ segment: "g1", after_word: null, size: "medium" as const }, ...(withChange ? [{ segment: "g1", after_word: "s1:w6", size: "close" as const }] : [])],
    });
    expect(codes(checkEdl(edlFixture(words, { framing: shots(true) }), lintContext(words, du)).errors)).not.toContain("C16");
    const civicsEdl = edlFixture(words, { lane: "regen-civics", framing: shots(false), segments: [seg("g1", "s1:w1", "s1:w12", { pad_in_ms: 100, pad_out_ms: 100 }), seg("g2", "s1:w13", "s1:w18", { pad_in_ms: 100, pad_out_ms: 100, hold_after_ms: 900 })] });
    expect(checkEdl(civicsEdl, lintContext(words, civics)).errors).toContain("C16 g1: one shot size held 5.8 s, over the 4 s ceiling");
  });
});

describe("C17: a hook in the first 2 s (warning)", () => {
  test("a long silence-like opening with no card and no on-screen text is warned", () => {
    const slow = wordsOf(timedTranscript(["Well.", "Your aura has been assessed today."], { wordSec: 2.4, gapSec: 0.1 }));
    const edl = edlFixture(slow, {
      segments: [seg("g1", "s1:w1", "s1:w2")],
      beats: [],
      captions: { mode: "none", emphasis: [], max_words: 6, lead_frames: 2 },
      versions: [{ ...edlFixture(words).versions[0]!, onscreen_text: null }],
    });
    const res = checkEdl(edl, lintContext(slow, du, { moments: [{ src: "s1", in_word: "s1:w1", out_word: "s1:w7", end_hold_ms: 0 }] }));
    expect(res.warnings).toContain("C17 tiktok: no hook card and no spoken hook in the first 2 s");
    expect(codes(checkEdl(edlFixture(words), lintContext(words, du)).warnings)).not.toContain("C17");
  });
});

describe("C18: enhanced windows (warning)", () => {
  test("a segment outside every window asks for one", () => {
    const res = checkEdl(edlFixture(words), lintContext(words, du, { windows: [{ src: "s1", in: 0, out: 7 }] }));
    expect(res.warnings).toContain("C18 g2: outside every enhanced window; it asks for one");
    expect(res.warnings.filter((w) => w.startsWith("C18"))).toHaveLength(1);
  });
});

describe("C19: fills, live spine", () => {
  const intent: Fill = { anchor: { source_id: "S", from: "s1:w1", to: "s1:w6" }, kind: "cutaway", show: "the aura tax notice", why: "shows the notice he describes", sources: ["graphic", "ai_image"], est_usd: 0.04 };
  const overlay: Fill = { ...intent, kind: "overlay", show: "sacred geometry behind him" };
  const fill = (over: Partial<EdlFill>): EdlFill => ({ id: "f1", intent: 0, kind: "cutaway", from_word: "s1:w1", to_word: "s1:w6", show: intent.show, why: intent.why, sources: intent.sources, placeholder: true, ...over });
  const ctxWith = (fills: Fill[], protect = [] as { source_id: string; from: string; to: string; kind: "punchline" | "face_mid_line" | "reaction_hold" }[]) =>
    lintContext(words, du, { piece: { length_sec: { min: 5, max: 15 }, platforms: ["tiktok"], fills, protect } });

  test("pass: a planned cutaway over a whole line, a placeholder", () => {
    expect(codes(checkEdl(edlFixture(words, { fills: [fill({})] }), ctxWith([intent])).errors)).not.toContain("C19");
  });

  test("fail: a fill with no planned intent, and one that would render in M1", () => {
    const errors = checkEdl(edlFixture(words, { fills: [fill({ intent: 3 }), fill({ id: "f2", placeholder: false })] }), ctxWith([intent])).errors;
    expect(errors).toContain("C19 fill f1: fills come only from the plan's fill intents; there is no intent 3");
    expect(errors).toContain("C19 fill f2: M1 renders no fills, so it is a placeholder (placeholder true)");
  });

  test("fail: over the punchline and into Divine Union's reaction hold", () => {
    const errors = checkEdl(edlFixture(words, { fills: [fill({ from_word: "s1:w13", to_word: "s1:w18" })] }), ctxWith([intent])).errors;
    expect(errors).toContain("C19 fill f1: it would cover a punchline (s1:w13-s1:w18)");
    expect(errors).toContain("C19 fill f1: it would run into the reaction hold after s1:w18");
  });

  test("fail: a cutaway mid-line covers a face mid-line; an overlay there is fine", () => {
    expect(checkEdl(edlFixture(words, { fills: [fill({ from_word: "s1:w2", to_word: "s1:w5" })] }), ctxWith([intent])).errors).toContain(
      "C19 fill f1: a cutaway covers the picture, so it starts and ends on a line boundary, never on a face mid-line",
    );
    const ok = checkEdl(edlFixture(words, { fills: [fill({ kind: "overlay", from_word: "s1:w2", to_word: "s1:w5" })] }), ctxWith([overlay]));
    expect(codes(ok.errors)).not.toContain("C19");
  });

  test("fail: over a range the plan protects", () => {
    const errors = checkEdl(edlFixture(words, { fills: [fill({})] }), ctxWith([intent], [{ source_id: "S", from: "s1:w2", to: "s1:w3", kind: "face_mid_line" }])).errors;
    expect(errors).toContain("C19 fill f1: it would cover a protected face mid line (s1:w2-s1:w3)");
  });
});

// Four platforms, three hooks, one re-caption: the social plan's 3.1.
const hooks = [
  { id: "h1", hook_card: "Your aura has been assessed.", open_segment: null },
  { id: "h2", hook_card: "There is a tax on your aura.", open_segment: null },
  { id: "h3", hook_card: "Per aura.", open_segment: "g2" },
];
const v = (platform: Version["platform"], hook: string, ending: Version["ending"]["kind"], over: Partial<Version> = {}): Version => ({
  platform,
  hook,
  length: "full",
  aspect: "9:16",
  onscreen_text: `${platform} line`,
  ending: { kind: ending, text: null },
  recaption_of: null,
  ...over,
});
const four = (versions: Version[], over: Partial<Edl> = {}) =>
  edlFixture(words, { variants: { hooks, lengths: [{ id: "full", drop_segments: [] }, { id: "L5", drop_segments: ["g1"] }], aspects: ["9:16"] }, versions, beats: [], ...over });
const platforms4 = ["tiktok", "youtube_short", "instagram_reel", "facebook_reel"] as const;
const ctx4 = () => lintContext(words, du, { piece: { length_sec: { min: 2, max: 15 }, platforms: [...platforms4], fills: [], protect: [] } });
const good = () => [
  v("tiktok", "h1", "loop"),
  v("youtube_short", "h2", "point_to_related"),
  v("instagram_reel", "h3", "end_card"),
  v("facebook_reel", "h3", "end_card", { recaption_of: "instagram_reel", onscreen_text: "facebook copy" }),
];

describe("C20: one version per platform, each its own", () => {
  test("pass: its own hook, text and ending per platform; Facebook re-captions the Reel", () => {
    const res = checkEdl(four(good()), ctx4());
    expect(res.errors.filter((e) => /^C2[01]/.test(e))).toEqual([]);
  });

  test("fail: a platform left out, two sharing a hook, an ending the lane doesn't use, a re-caption with its own cut", () => {
    const versions = [v("tiktok", "h1", "loop"), v("youtube_short", "h1", "point_to_related"), v("instagram_reel", "h3", "send_line"), v("facebook_reel", "h2", "end_card", { recaption_of: "instagram_reel" })];
    const errors = checkEdl(four(versions), ctx4()).errors.filter((e) => e.startsWith("C20"));
    expect(errors).toContain("C20 tiktok and youtube_short: the same hook h1; each platform gets its own");
    expect(errors).toContain("C20 instagram_reel: ending send_line is not one Instagram Reels takes here (loop, end_card)");
    expect(errors).toContain("C20 facebook_reel: a re-caption uses instagram_reel's render (same hook, length and aspect)");
    const missing = checkEdl(four(good().slice(0, 3)), ctx4()).errors;
    expect(missing).toContain("C20: no version for Facebook Reels (facebook_reel)");
  });

  test("TikTok needs on-screen text; in a fallback the differences are warnings", () => {
    const bare = [v("tiktok", "h1", "loop", { onscreen_text: null }), v("youtube_short", "h1", "point_to_related", { onscreen_text: null }), v("instagram_reel", "h3", "end_card"), good()[3]!];
    expect(checkEdl(four(bare), ctx4()).errors).toContain("C20 tiktok: it needs on-screen text in its first frames");
    const fb = checkEdl(four(bare, { made_by: "fallback" }), ctx4());
    expect(fb.errors.filter((e) => e.startsWith("C20"))).toEqual([]);
    expect(fb.warnings).toContain("C20 tiktok and youtube_short: the same hook h1; each platform gets its own (fallback)");
  });
});

describe("C21: no near-duplicates", () => {
  test("fail: two surfaces of one account keep the same words", () => {
    const ctx = lintContext(words, du, { piece: { length_sec: { min: 2, max: 15 }, platforms: ["instagram_reel", "instagram_story"], fills: [], protect: [] } });
    const same = four([v("instagram_reel", "h1", "end_card"), v("instagram_story", "h2", "end_card")]);
    expect(checkEdl(same, ctx).errors).toContain("C21 instagram_reel and instagram_story: near-identical, they keep the same words (trigram overlap 1.00, over 0.6) on one instagram account");
    const distinct = four([v("instagram_reel", "h1", "end_card"), v("instagram_story", "h2", "end_card", { length: "L5" })]);
    expect(codes(checkEdl(distinct, ctx).errors)).not.toContain("C21");
  });

  test("fail: across accounts, the same hook text and the same first two seconds", () => {
    const twin = [{ id: "h1", hook_card: "Per aura.", open_segment: null }, { id: "h2", hook_card: "Per aura.", open_segment: null }];
    const edl = edlFixture(words, { variants: { hooks: twin, lengths: [{ id: "full", drop_segments: [] }], aspects: ["9:16"] }, beats: [], versions: [v("tiktok", "h1", "loop"), v("youtube_short", "h2", "point_to_related")] });
    const ctx = lintContext(words, du, { piece: { length_sec: { min: 2, max: 15 }, platforms: ["tiktok", "youtube_short"], fills: [], protect: [] } });
    expect(checkEdl(edl, ctx).errors).toContain("C21 tiktok and youtube_short: near-identical, the same hook text and the same first two seconds");
  });

  test("fail: another piece of the order already says the same thing on TikTok", () => {
    const other = { ...edlFixture(words), piece_id: `${EDL_ORDER}-p02` };
    const res = checkEdl(edlFixture(words), lintContext(words, du, { others: [other] }));
    expect(res.errors).toContain(`C21 tiktok: near-identical to piece ${EDL_ORDER}-p02's tiktok version, they keep the same words (trigram overlap 1.00, over 0.6) on one tiktok account`);
  });

  test("fail: the lane posted the same words to this account inside 90 days (the post history)", () => {
    const posted = { ...edlFixture(words), piece_id: "01JOTHERORDER0000000000000-p01" };
    const print = { ...versionPrint(posted, posted.versions[0]!, words), postedAt: "2026-11-01T20:00:00.000Z" };
    const res = checkEdl(edlFixture(words), lintContext(words, du, { posted: [print] }));
    expect(res.errors).toContain("C21 tiktok: near-identical to piece 01JOTHERORDER0000000000000-p01, posted to tiktok on 2026-11-01, they keep the same words (trigram overlap 1.00, over 0.6) on one tiktok account");
    // Another account's post isn't compared: its word ids are another order's.
    const elsewhere = { ...print, platform: "youtube_short" as const, account: "youtube" };
    expect(codes(checkEdl(edlFixture(words), lintContext(words, du, { posted: [elsewhere] })).errors)).not.toContain("C21");
    // The piece's own post is skipped.
    const own = { ...print, piece: edlFixture(words).piece_id };
    expect(codes(checkEdl(edlFixture(words), lintContext(words, du, { posted: [own] })).errors)).not.toContain("C21");
  });

  test("jaccard", () => {
    expect(jaccard(new Set(["a", "b"]), new Set(["b", "c"]))).toBeCloseTo(1 / 3);
  });
});

describe("C22 and C23: a segment's sound is its own take, or a synced angle of it from the piece's own videos", () => {
  const two = wordsOf(sixBySix(), sixBySix());
  const src = (group: string | null) => ({ source_id: "01JSRCB0000000000000000000", sync_group: group, offset_sec: 0.4, drift_ppm: 0 });
  const withAudio = (group: string | null, sGroup: string | null = group) =>
    edlFixture(two, {
      sources: { s1: { source_id: "01JSRCA0000000000000000000", sync_group: sGroup, offset_sec: 0, drift_ppm: 0 }, s2: src(group) },
      segments: [seg("g1", "s1:w1", "s1:w12", { audio_from: "s2" }), seg("g2", "s1:w13", "s1:w18", { hold_after_ms: 900 })],
    });
  const angled = [
    { src: "s1", in_word: "s1:w1", out_word: "s1:w12", end_hold_ms: 0, angles: ["s2"] },
    { src: "s1", in_word: "s1:w13", out_word: "s1:w18", end_hold_ms: 900, angles: [] },
  ];
  const ctxFor = (moments: typeof angled, sources = ["01JSRCA0000000000000000000", "01JSRCB0000000000000000000"]) =>
    lintContext(two, du, { moments, piece: { length_sec: { min: 5, max: 15 }, platforms: ["tiktok"], fills: [], protect: [], sources } });

  test("pass: the synced second phone's sound, named as the moment's angle", () => {
    const res = checkEdl(withAudio("g1"), ctxFor(angled));
    expect(res.errors.filter((e) => /^C2[23]/.test(e))).toEqual([]);
  });

  test("fail: sound from a phone that isn't synced with the take", () => {
    expect(checkEdl(withAudio(null, null), ctxFor(angled)).errors).toContain("C23 g1: audio_from s2 is not s1 or a synced angle of it");
    expect(checkEdl(withAudio("g2", "g1"), ctxFor(angled)).errors).toContain("C23 g1: audio_from s2 is not s1 or a synced angle of it");
  });

  test("fail: a synced angle the miner never named for this moment, or a video that isn't the piece's", () => {
    const noAngle = angled.map((m) => ({ ...m, angles: [] }));
    expect(checkEdl(withAudio("g1"), ctxFor(noAngle)).errors).toContain("C22 g1: its sound s2 is not one of this moment's angles");
    expect(checkEdl(withAudio("g1"), ctxFor(angled, ["01JSRCA0000000000000000000"])).errors).toContain("C22: source s2 (01JSRCB0000000000000000000) is not one of this piece's videos");
  });
});

describe("C22: real talking is the backbone", () => {
  test("fail: footage from outside the piece's moments; one line of context is fine", () => {
    const far = edlFixture(words, { segments: [seg("g1", "s1:w1", "s1:w12"), seg("g2", "s1:w25", "s1:w30")], beats: [] });
    expect(checkEdl(far, lintContext(words, du)).errors).toContain("C22 g2: s1:w25-s1:w30 is not from this piece's moments");
    const near = edlFixture(words, { segments: [seg("g1", "s1:w1", "s1:w12"), seg("g2", "s1:w13", "s1:w24", { hold_after_ms: 900 })], beats: [] });
    expect(codes(checkEdl(near, lintContext(words, du)).errors)).not.toContain("C22");
  });
});
