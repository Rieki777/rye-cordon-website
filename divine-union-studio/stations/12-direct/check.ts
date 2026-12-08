// Check (M1 plan 1.4; WP 1.4): the craft rules an EDL must pass before
// anything renders. Pure code over the EDL, the words, the lane's brand kit
// and the platform profiles; every ceiling is a kit setting. Errors send the
// Director back once; warnings travel with the EDL to Rye's card.
//
// Ported as rules, not prompts: video-use's hard rules 3, 5, 6 and 7
// (fades, captions on the output timeline, no cut inside a word, pads) and IT
// Reelsmaker's measured ones (edges, the 30 to 60 ms dip inside a word, an
// anchor matching an earlier occurrence, tone ceilings, the virtual camera,
// no pause compression in Divine Union). Live spine, AI fills: fills only
// from the plan's intents, never over a punchline, a face mid-line or a
// reaction hold. Per-platform versions and the near-duplicate check follow
// the social plan 3.1. C23 (review round): a segment's sound is its own take or a synced angle.
// C24 and C25 (WP 1.8 review): the disclosure line and the end card are never lost.
// C26 (WP 1.8 review): in Divine Union no anchored beat lands on a punchline or shows over a hold.
// C27 (red-team H2): in Divine Union what is said, captioned, never names the joke or Rye.
// C28 (Ask and Learn G5): an edit for a piece with a direction line says how it follows it (a warning).
// C10 and music beds (upgrades v2 item 6): sound.bed is a bed in the lane's library
// (ctx.beds); one with no paid-plan licence on record is a bed_licence_unknown warning, never an error.
import { CEILING_MOTIONS, captionBox, layoutFor, safeZoneFor, type BrandKit, type Box } from "../../shared/brand.ts";
import {
  beatWindows,
  captionCues,
  outputTime,
  readingTimeSec,
  segmentHas,
  timeline,
  timelineDuration,
  viewerTexts,
  wordParts,
  type Beat,
  type Edl,
  type EdlCheck,
  type Version,
  type VersionPick,
  type WordIndex,
} from "../../shared/edl.ts";
import { accountOf, editProfileFor } from "../../shared/edit-profiles.ts";
import { DEFAULT_PRICE_FLOOR_USD, tellsIn } from "../../shared/absurdity.ts";
import { TRIGGERS, identityIn } from "../../shared/kayfabe.ts";
import { spokenScan } from "../../shared/caption-scan.ts";
import { laneOf } from "../../shared/lanes.ts";
import { licenceNote } from "../../shared/beds.ts";
import type { Fill, Protect } from "../../shared/order-contract.ts";
import { PROFILES, SAFE_ZONES, type Aspect, type PlatformId } from "../../shared/platforms.ts";

export const CHECK_RULES = "check@1";

/** An edge in a gap between two words shorter than this is inside a word (IT Reelsmaker: a word heard twice from a 30 to 60 ms dip). */
export const DIP_SEC = 0.07;
/** A gap at most this long is connected speech (two words touching), not a dip inside one word. */
export const TOUCH_SEC = 0.01;

/**
 * C01's dip: a 30 to 60 ms dip is the transcriber splitting one word (a word heard twice), an
 * error. Words that touch (TOUCH_SEC or less) are connected speech: order 2 had lines of 40
 * words with every boundary at 0 ms, so no clean edge was near. An edge there is a normal cut,
 * a warning that QC and Rye's review still hear.
 */
function dip(o: { errors: string[]; warnings: string[] }, msg: string, gap: number): void {
  if (gap <= TOUCH_SEC) o.warnings.push(`${msg} (connected speech, no pause near)`);
  else o.errors.push(`${msg}, inside a word`);
}

/** A pad may shrink to the gap to the next word less this margin when speech is tight. */
export const PAD_MARGIN_SEC = 0.02;
export const FADE_MS = { min: 20, max: 40 } as const;
export const MAX_LEAD_FRAMES = 2;
/** A shot changes only in a word gap at least this long, or at a join. */
export const SHOT_GAP_SEC = 0.1;
export const HOOK_WINDOW_SEC = 2;
/** A version opens on a spoken hook when this many words start in its first 2 s. */
export const SPOKEN_HOOK_WORDS = 3;
/** A version's length may miss the piece's range by this much. */
export const LENGTH_SLACK_SEC = 1;
/** Word trigram overlap above this is a near-duplicate on one account (the social plan 3.1). */
export const MAX_TRIGRAM_JACCARD = 0.6;
const ALLOWED_LICENSES = new Set(["own", "CC0", "OFL", "Apache-2.0", "generated"]);
const isBedId = (id: string): boolean => /^bed-\d+$/.test(id);
const PICTURE_FILLS =new Set(["cutaway", "broll", "illustrated_moment", "transition", "jumpcut_cover"]);

/** One mined moment of the piece: its words, and the hold after its punchline. */
/** One mined moment of the piece: its words, the hold after its punchline, and the synced angles the miner allowed (src keys). */
export type CheckMoment = { src: string; in_word: string; out_word: string; end_hold_ms: number; angles?: readonly string[] };

export type CheckContext = {
  words: WordIndex;
  kit: BrandKit;
  /** The piece as the plan gave it. */
  piece: {
    length_sec: { min: number; max: number };
    platforms: readonly PlatformId[];
    fills: readonly Fill[];
    protect: readonly Protect[];
    /** The piece's own videos (source ids); left out: not checked. */
    sources?: readonly string[];
    /** G5: the plan's direction line for the piece (C28); empty or left out: none. */
    direction?: string;
  };
  /** The piece's moments (C05 holds, C19 punchlines, C22 the spine). Left out: those rules skip. */
  moments?: readonly CheckMoment[];
  /** 1.3's enhanced windows; null until 1.3 makes them. */
  windows?: readonly { src: string; in: number; out: number }[] | null;
  /** The order's other EDLs in this lane, for the near-duplicate check. */
  others?: readonly Edl[];
  /**
   * What the lane posted in the last 90 days (the post history, upgrades v2
   * item 5), one print per post, each from its own order's words. C21 holds
   * every version to them on the same account. Left out: not checked.
   */
  posted?: readonly PostedPrint[];
  priceFloorUsd?: number;
  now?: Date;
  /** The lane's bed library ("bed-12"), for sound.bed. Left out: any listed bed asset passes. */
  beds?: readonly string[];
};

type Out = { errors: string[]; warnings: string[]; flags: { flag: string; note: string }[] };

const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;
const norm = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * Every (hook, length) pick the EDL could render: each hook variant with
 * each length variant, whether or not a version uses it today, since Rye can
 * pick any of them in the review room.
 */
function picksOf(edl: Edl): VersionPick[] {
  return edl.variants.hooks.flatMap((h) => edl.variants.lengths.map((l) => ({ hook: h.id, length: l.id })));
}

const pickName = (p: VersionPick): string => `${p.hook ?? "h?"}/${p.length ?? "full"}`;

// ---- C01 to C05: edges, pads, fades, pace, pauses ------------------------------------

function edgeRules(edl: Edl, ctx: CheckContext, o: Out): void {
  const { words, kit } = ctx;
  for (const s of edl.segments) {
    const a = words.get(s.in_word);
    const b = words.get(s.out_word);
    if (!a || !b) continue; // C11 says so.
    const own = words.of(s.src);
    // C01: nothing but the segment's own words between its edges; never an edge inside a word or a dip.
    for (const w of own) {
      if (w.k < a.k && w.end > s.in + 1e-6) o.errors.push(`C01 ${s.id}: the in edge at ${s.in.toFixed(3)} s is inside ${w.id} "${w.text}"`);
      if (w.k > b.k && w.start < s.out - 1e-6) o.errors.push(`C01 ${s.id}: the out edge at ${s.out.toFixed(3)} s is inside ${w.id} "${w.text}"`);
    }
    // A dip under DIP_SEC between two words: the edit snaps away from it when a real gap is near
    // (times.ts snapToWords). See dip() for which dips fail.
    const before = words.prev(s.in_word);
    if (before && a.start - before.end < DIP_SEC) dip(o, `C01 ${s.id}: the in edge sits in a ${Math.round((a.start - before.end) * 1000)} ms dip between ${before.id} and ${a.id}`, a.start - before.end);
    const after = words.next(s.out_word);
    if (after && after.start - b.end < DIP_SEC) dip(o, `C01 ${s.id}: the out edge sits in a ${Math.round((after.start - b.end) * 1000)} ms dip between ${b.id} and ${after.id}`, after.start - b.end);
    // C02: pads in the kit's range, or shrunk to a tight gap.
    const roomIn = before ? (a.start - before.end - PAD_MARGIN_SEC) * 1000 : Infinity;
    const roomOut = after ? (after.start - b.end - PAD_MARGIN_SEC) * 1000 : Infinity;
    for (const [side, pad, room] of [["in", s.pad_in_ms, roomIn], ["out", s.pad_out_ms, roomOut]] as const) {
      const min = Math.min(kit.pad_ms.min, Math.max(0, Math.floor(room)));
      if (pad < min || pad > kit.pad_ms.max) o.errors.push(`C02 ${s.id}: pad_${side}_ms ${pad} is outside ${kit.pad_ms.min} to ${kit.pad_ms.max} ms`);
    }
    // C03
    if (s.fade_ms < FADE_MS.min || s.fade_ms > FADE_MS.max) o.errors.push(`C03 ${s.id}: fade_ms ${s.fade_ms} is outside ${FADE_MS.min} to ${FADE_MS.max} ms`);
  }
  // C04: pace, per version. Deliberately the plan's average (duration over
  // shots), not a per-gap minimum: a quick pair of cuts can sit inside a calm
  // piece. The lane's tighter rule is the edit profile's cuts a second.
  for (const v of edl.versions) {
    const tl = timeline(edl, { hook: v.hook, length: v.length });
    const cuts = tl.length - 1 + edl.framing.shots.filter((x) => x.after_word !== null && tl.some((t) => t.segment.id === x.segment)).length;
    const dur = timelineDuration(tl);
    if (cuts === 0 || dur === 0) continue;
    const avg = dur / (cuts + 1);
    if (avg < kit.cut_floor_sec - 1e-6) o.errors.push(`C04 ${v.platform}: shots average ${avg.toFixed(2)} s, under the ${kit.cut_floor_sec} s floor`);
    const pace = editProfileFor(v.platform, edl.lane).maxCutsPerSec;
    if (pace !== null && cuts / dur > pace + 1e-6) o.errors.push(`C04 ${v.platform}: ${(cuts / dur).toFixed(2)} cuts a second, over ${pace}`);
  }
  // C05: holds and protected pauses never shortened.
  if (laneOf(edl.lane).kayfabe && edl.pause_policy !== "keep") o.errors.push("C05: Divine Union never compresses a pause (pause_policy keep)");
  if (kit.pause_policy === "keep" && edl.pause_policy !== "keep") o.errors.push(`C05: this lane's kit keeps every pause; pause_policy is ${edl.pause_policy}`);
  const needs: { word: string; ms: number; why: string }[] = [
    ...(ctx.moments ?? []).filter((m) => m.end_hold_ms > 0).map((m) => ({ word: m.out_word, ms: m.end_hold_ms, why: "the moment's hold" })),
    ...edl.segments.flatMap((s) => s.protected_pauses.map((p) => ({ word: p.after_word, ms: p.ms, why: "a protected pause" }))),
  ];
  for (const n of needs) {
    const s = edl.segments.find((x) => segmentHas(x, n.word));
    if (!s) continue;
    if (s.out_word === n.word) {
      if (s.hold_after_ms < n.ms) o.errors.push(`C05 ${s.id}: ${n.why} after ${n.word} is ${n.ms} ms; the segment keeps ${s.hold_after_ms} ms`);
      continue;
    }
    const kept = s.protected_pauses.find((p) => p.after_word === n.word);
    if (edl.pause_policy !== "keep" && (!kept || kept.ms < n.ms)) o.errors.push(`C05 ${s.id}: ${n.why} after ${n.word} (${n.ms} ms) would be compressed; protect it`);
  }
}

// ---- C06 to C10: captions, safe zones, motion, licenses ---------------------------

/** Characters a box takes at a type size: a rough width of half the size per character, 1.2 lines. */
export function textFits(text: string, box: Box, px: number, frame: { width: number; height: number }): boolean {
  const perLine = Math.max(1, Math.floor((box.w * frame.width) / (px * 0.5)));
  const lines = Math.max(1, Math.floor((box.h * frame.height) / (px * 1.2)));
  let used = 0;
  let line = 0;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const add = line === 0 ? word.length : line + 1 + word.length;
    if (add > perLine && line > 0) {
      used++;
      line = word.length;
    } else line = add;
  }
  return used + 1 <= lines;
}

function inside(box: Box, aspect: Aspect, kit: BrandKit): boolean {
  const { width, height } = SAFE_ZONES[aspect];
  const z = safeZoneFor(kit, aspect);
  const e = 1e-6;
  return box.x * width >= z.left - e && (box.x + box.w) * width <= width - z.right + e && box.y * height >= z.top - e && (box.y + box.h) * height <= height - z.bottom + e;
}

function screenRules(edl: Edl, ctx: CheckContext, o: Out): void {
  const { words, kit } = ctx;
  // C07
  if (edl.captions.lead_frames > MAX_LEAD_FRAMES) o.errors.push(`C07: captions fade in ${edl.captions.lead_frames} frames early; at most ${MAX_LEAD_FRAMES}, so no punchline shows early`);
  const aspects = [...new Set<Aspect>([...edl.variants.aspects, ...edl.versions.map((v) => v.aspect)])];
  for (const pick of picksOf(edl)) {
    const cues = captionCues(edl, words, pick);
    // C06
    for (const c of cues) {
      const need = readingTimeSec(c.text);
      if (c.end - c.start >= need - 1e-3) continue;
      const msg = `C06 ${pickName(pick)}: "${c.text}" is on screen ${(c.end - c.start).toFixed(2)} s; it needs ${need.toFixed(2)} s`;
      // A caption up for as long as its own words are spoken can't be slower than the speech
      // (fast talk past about 2.5 words a second): a warning. Only a caption cut short of its
      // words is an error, since an edit can fix that.
      const first = c.words[0] ? words.get(c.words[0]) : undefined;
      const last = c.words.at(-1) ? words.get(c.words.at(-1)!) : undefined;
      const spoken = first && last ? last.end - first.start : 0;
      if (spoken > 0 && c.end - c.start >= spoken - 1e-3) o.warnings.push(`${msg} (the words go by that fast)`);
      else o.errors.push(msg);
    }
    // C09: one moving thing at a time.
    const wins = beatWindows(edl, words, pick);
    for (let i = 0; i < wins.length; i++) {
      for (let j = i + 1; j < wins.length; j++) {
        const a = wins[i]!;
        const b = wins[j]!;
        const hit = [a.enter, a.exit].some((x) => [b.enter, b.exit].some((y) => x[0] < y[1] - 1e-6 && y[0] < x[1] - 1e-6));
        if (hit) o.errors.push(`C09 ${pickName(pick)}: beats ${a.beat.id} and ${b.beat.id} move at the same time`);
      }
    }
    // C08: captions inside the safe zone and their box.
    for (const aspect of aspects) {
      const layout = layoutFor(kit, aspect);
      const frame = SAFE_ZONES[aspect];
      // M1 1.8: the box of the EDL's caption band (the critic's caption_band fix), the kit's when it has none.
      const box = captionBox(kit, aspect, edl.captions.band);
      if (cues.length && !inside(box, aspect, kit)) o.errors.push(`C08 ${aspect}: the caption box${edl.captions.band && edl.captions.band !== "kit" ? ` (band ${edl.captions.band})` : ""} is outside the safe zone`);
      const long = cues.reduce((m, c) => (c.text.length > m.length ? c.text : m), "");
      if (long && !textFits(long, box, layout.caption_px, frame)) o.errors.push(`C08 ${aspect}: the caption "${long}" overflows its box`);
    }
  }
  // C08: beats.
  for (const aspect of aspects) {
    const layout = layoutFor(kit, aspect);
    for (const b of edl.beats) {
      const slot = layout.beats[b.kind];
      if (!slot) {
        o.errors.push(`C08 ${aspect}: beat ${b.id} (${b.kind}) has no box in the kit`);
        continue;
      }
      if (!inside(slot.box, aspect, kit)) o.errors.push(`C08 ${aspect}: beat ${b.id}'s box is outside the safe zone`);
      for (const t of [b.text, b.cta, b.who].filter((x): x is string => !!x)) {
        if (!textFits(t, slot.box, slot.px, SAFE_ZONES[aspect])) o.errors.push(`C08 ${aspect}: beat ${b.id}'s "${t}" overflows its box`);
      }
    }
  }
  // C10
  const ids = new Map(edl.assets.map((a) => [a.id, a]));
  const library = ctx.beds ? new Set(ctx.beds) : null;
  for (const a of edl.assets) {
    if (!ALLOWED_LICENSES.has(a.license)) o.errors.push(`C10: asset ${a.id} has license ${a.license}; only own, CC0, OFL, Apache-2.0 or generated with commercial rights`);
    // Upgrades v2 item 6: a library bed with no paid-plan licence on record renders for review and is flagged, never blocked.
    const libraryBed = a.kind === "music" && isBedId(a.id) && (library?.has(a.id) ?? true);
    if ((a.license === "generated" || a.ai_generated) && !a.commercial_rights) {
      if (libraryBed) o.warnings.push(`C10 ${licenceNote(a.id)}`);
      else o.errors.push(`C10: asset ${a.id} is generated without commercial rights`);
    }
  }
  const sounds = [...(edl.sound.bed ? [edl.sound.bed] : []), ...edl.sound.hits.map((h) => h.id)];
  for (const id of sounds) if (!ids.has(id)) o.errors.push(`C10: sound ${id} is not a listed asset`);
  // The bed comes from the lane's active library, and nowhere else.
  if (edl.sound.bed && library && !library.has(edl.sound.bed)) o.errors.push(`C10: bed ${edl.sound.bed} is not in ${laneOf(edl.lane).label}'s bed library${library.size ? ` (${[...library].join(", ")})` : " (it has none yet)"}`);
}

// ---- C11 to C15: anchors, lengths, ceilings, text ---------------------------------

function anchorRules(edl: Edl, ctx: CheckContext, o: Out): void {
  const { words } = ctx;
  const segIds = new Set(edl.segments.map((s) => s.id));
  if (segIds.size !== edl.segments.length) o.errors.push("C11: two segments share an id");
  for (const s of edl.segments) {
    for (const [what, id] of [["in_word", s.in_word], ["out_word", s.out_word]] as const) {
      if (!words.has(id)) o.errors.push(`C11 ${s.id}: ${what} ${id} is not a word in the transcripts`);
      else if (wordParts(id).src !== s.src) o.errors.push(`C11 ${s.id}: ${what} ${id} is not a word of ${s.src}`);
    }
    if (wordParts(s.in_word).k > wordParts(s.out_word).k) o.errors.push(`C11 ${s.id}: in_word ${s.in_word} comes after out_word ${s.out_word}`);
    if (!edl.sources[s.src]) o.errors.push(`C11 ${s.id}: source ${s.src} is not in sources`);
    if (!edl.sources[s.audio_from]) o.errors.push(`C11 ${s.id}: audio_from ${s.audio_from} is not in sources`);
  }
  const kept = (id: string) => edl.segments.some((s) => segmentHas(s, id));
  const anchor = (where: string, id: string) => {
    const w = words.get(id);
    if (!w) return void o.errors.push(`C11 ${where}: ${id} is not a word in the transcripts`);
    if (kept(id)) return;
    // The IT Reelsmaker pitfall: the anchor points at an earlier (or later) occurrence of the word the cut keeps.
    const same = edl.segments.flatMap((s) => words.range(s.in_word, s.out_word)).find((x) => norm(x.text) === norm(w.text));
    o.errors.push(`C11 ${where}: ${id} "${w.text}" is not in the cut${same ? `; the cut has the same word at ${same.id}` : ""}`);
  };
  for (const b of edl.beats) if (b.at) anchor(`beat ${b.id}`, b.at);
  // Per pick: it plays something, and every anchored beat is on a word it plays (an end card on a dropped segment would vanish).
  for (const pick of picksOf(edl)) {
    const tl = timeline(edl, pick);
    if (tl.length === 0) {
      o.errors.push(`C11 ${pickName(pick)}: plays nothing`);
      continue;
    }
    for (const b of edl.beats) {
      if (b.at && edl.segments.some((s) => segmentHas(s, b.at!)) && !tl.some((t) => segmentHas(t.segment, b.at!))) o.errors.push(`C11 ${pickName(pick)}: beat ${b.id} is on ${b.at}, which this version drops`);
    }
  }
  for (const id of edl.captions.emphasis) anchor("caption emphasis", id);
  // Red-team H2: a masked word is a word the piece plays.
  for (const id of edl.captions.mask ?? []) {
    if (!ctx.words.has(id) || !edl.segments.some((s) => segmentHas(s, id))) o.errors.push(`C11: the caption mask names ${id}, which no segment plays`);
  }
  for (const h of edl.sound.hits) anchor(`sound hit ${h.id}`, h.at);
  for (const c of edl.chapters) anchor(`chapter "${c.title}"`, c.at);
  for (const f of edl.fills) {
    anchor(`fill ${f.id}`, f.from_word);
    anchor(`fill ${f.id}`, f.to_word);
  }
  for (const s of edl.segments) for (const p of s.protected_pauses) if (!segmentHas(s, p.after_word)) o.errors.push(`C11 ${s.id}: protected pause after ${p.after_word} is outside the segment`);
  for (const x of edl.framing.shots) {
    if (!segIds.has(x.segment)) o.errors.push(`C11: a shot names segment ${x.segment}, which is not in the EDL`);
    else if (x.after_word && !segmentHas(edl.segments.find((s) => s.id === x.segment)!, x.after_word)) o.errors.push(`C11: the shot after ${x.after_word} is outside ${x.segment}`);
  }
  for (const h of edl.variants.hooks) if (h.open_segment && !segIds.has(h.open_segment)) o.errors.push(`C11: hook ${h.id} opens on ${h.open_segment}, which is not a segment`);
  for (const l of edl.variants.lengths) for (const d of l.drop_segments) if (!segIds.has(d)) o.errors.push(`C11: length ${l.id} drops ${d}, which is not a segment`);
  for (const id of Object.keys(edl.framing.segments)) if (!segIds.has(id)) o.errors.push(`C11: framing names segment ${id}, which is not in the EDL`);
}

function lengthRules(edl: Edl, ctx: CheckContext, o: Out): void {
  const { min, max } = ctx.piece.length_sec;
  for (const v of edl.versions) {
    if (!edl.variants.hooks.some((h) => h.id === v.hook) || !edl.variants.lengths.some((l) => l.id === v.length)) continue; // C20 says so.
    const dur = timelineDuration(timeline(edl, { hook: v.hook, length: v.length }));
    if (dur < min - LENGTH_SLACK_SEC || dur > max + LENGTH_SLACK_SEC) o.errors.push(`C12 ${v.platform}: ${dur.toFixed(1)} s is outside the piece's ${min} to ${max} s`);
    const hard = PROFILES[v.platform].durationSec;
    if (dur > hard.max || dur < hard.min) o.errors.push(`C12 ${v.platform}: ${dur.toFixed(1)} s is outside ${PROFILES[v.platform].label}'s ${hard.min} to ${hard.max} s`);
    const aim = editProfileFor(v.platform, edl.lane).lengthSec;
    if (dur < aim.min || dur > aim.max) o.warnings.push(`C12 ${v.platform}: ${dur.toFixed(1)} s is outside the ${aim.min} to ${aim.max} s that works there`);
  }
}

function ceilingRules(edl: Edl, ctx: CheckContext, o: Out): void {
  const { kit } = ctx;
  const motions = CEILING_MOTIONS[kit.tone_ceiling];
  for (const b of edl.beats) {
    if (!kit.beats.allowed.includes(b.kind)) o.errors.push(`C13 beat ${b.id}: ${b.kind} is not one of this lane's beats (${kit.beats.allowed.join(", ")})`);
    if (!motions.includes(b.motion)) o.errors.push(`C13 beat ${b.id}: ${b.motion} is over the ${kit.tone_ceiling} ceiling (${motions.join(", ")})`);
    if (!kit.motion.durations.some((d) => near(d, b.duration))) o.errors.push(`C13 beat ${b.id}: ${b.duration} s is not one of the kit's durations (${kit.motion.durations.join(", ")})`);
    const t = kit.beats.templates[b.kind];
    if (t && b.text && b.text.length > t.max_chars) o.errors.push(`C13 beat ${b.id}: ${b.text.length} characters, the template takes ${t.max_chars}`);
  }
}

function textRules(edl: Edl, ctx: CheckContext, o: Out): void {
  const texts = viewerTexts(edl);
  for (const [where, text] of texts) if (text.includes("—")) o.errors.push(`C15 ${where}: no em-dash ("${text}")`);
  if (!laneOf(edl.lane).kayfabe) return;
  for (const [where, text] of texts) {
    const tell = tellsIn(text)[0];
    if (tell) o.errors.push(`C14 ${where}: "${tell}" names the joke; in Divine Union the absurdity is the tell`);
    // Red-team M8: nor Rye himself, burned into a lower third or an end card.
    const who = identityIn(text);
    if (who.length) o.errors.push(`C14 ${where}: names Rye's real identity (${who.map((w) => `"${w}"`).join(", ")}); in Divine Union he is Brad Gardens`);
  }
  const opts = { priceFloorUsd: ctx.priceFloorUsd ?? DEFAULT_PRICE_FLOOR_USD };
  for (const { flag, find, why } of TRIGGERS) {
    for (const [where, text] of texts) {
      const m = find(text, opts);
      if (!m) continue;
      const note = `${flag}: '${m.match}' in ${where}${why?.(opts) ?? ""}`;
      o.flags.push({ flag, note });
      o.warnings.push(`C14 ${note}`);
      break;
    }
  }
  // C27 (red-team H2): what is said is captioned, so it is held to the same rules (shared/caption-scan.ts).
  const spoken = spokenScan(edl, ctx.words, opts);
  o.errors.push(...spoken.errors);
  o.warnings.push(...spoken.warnings);
  o.flags.push(...spoken.flags);
}

// ---- C16 to C18: framing, hooks, enhanced windows -------------------------------------

function framingRules(edl: Edl, ctx: CheckContext, o: Out): void {
  const { words, kit } = ctx;
  for (const x of edl.framing.shots) {
    const s = edl.segments.find((g) => g.id === x.segment);
    if (!s || !x.after_word || x.after_word === s.out_word) continue;
    const w = words.get(x.after_word);
    const next = words.next(x.after_word);
    if (w && next && next.start - w.end < SHOT_GAP_SEC - 1e-6) o.errors.push(`C16 ${s.id}: a shot change after ${x.after_word} sits in a ${Math.round((next.start - w.end) * 1000)} ms gap; it needs ${SHOT_GAP_SEC * 1000} ms or a join`);
  }
  for (const pick of picksOf(edl)) {
    const tl = timeline(edl, pick);
    const first = tl[0]?.segment;
    if (first) {
      const opening = edl.framing.shots.find((x) => x.segment === first.id && x.after_word === null);
      if (opening?.size === "wide") o.errors.push(`C16 ${pickName(pick)}: never open on a static wide shot`);
    }
    for (const t of tl) {
      const own = edl.framing.shots.filter((x) => x.segment === t.segment.id);
      if (own.length === 0) continue;
      const changes = [t.start, ...own.filter((x) => x.after_word).map((x) => outputTime(tl, words, x.after_word!, "end") ?? t.start), t.end].sort((a, b) => a - b);
      for (let i = 1; i < changes.length; i++) {
        if (changes[i]! - changes[i - 1]! > kit.shot_hold_ceiling_sec + 1e-6) {
          o.errors.push(`C16 ${t.segment.id}: one shot size held ${(changes[i]! - changes[i - 1]!).toFixed(1)} s, over the ${kit.shot_hold_ceiling_sec} s ceiling`);
          break;
        }
      }
    }
  }
  // C17
  for (const v of edl.versions) {
    const pick = { hook: v.hook, length: v.length };
    const tl = timeline(edl, pick);
    const card = edl.variants.hooks.find((h) => h.id === v.hook)?.hook_card;
    const beat = beatWindows(edl, words, pick).some((b) => (b.beat.kind === "hook_card" || b.beat.kind === "title") && b.start < HOOK_WINDOW_SEC);
    // A spoken hook: the talking is under way, at least SPOKEN_HOOK_WORDS words in the first 2 s.
    const opening = tl.flatMap((t) => words.range(t.segment.in_word, t.segment.out_word)).filter((w) => (outputTime(tl, words, w.id) ?? Infinity) < HOOK_WINDOW_SEC);
    const spoken = opening.length >= SPOKEN_HOOK_WORDS;
    if (!card && !beat && !spoken && !v.onscreen_text) o.warnings.push(`C17 ${v.platform}: no hook card and no spoken hook in the first ${HOOK_WINDOW_SEC} s`);
  }
  // C18
  if (!ctx.windows) {
    o.warnings.push("C18: no enhanced windows yet; every segment asks for one");
  } else {
    for (const s of edl.segments) {
      if (!ctx.windows.some((w) => w.src === s.src && w.in <= s.in + 1e-6 && w.out >= s.out - 1e-6)) o.warnings.push(`C18 ${s.id}: outside every enhanced window; it asks for one`);
    }
  }
}

// ---- C19 to C22: the live spine, platform versions, near-duplicates ---------------------

const overlapsRange = (from: string, to: string, a: string, b: string): boolean => {
  const f = wordParts(from);
  const t = wordParts(to);
  const x = wordParts(a);
  const y = wordParts(b);
  return f.src === x.src && f.k <= y.k && x.k <= t.k;
};

/** The punchline of a moment: its last line's words. */
function punchlineOf(m: CheckMoment, words: WordIndex): [string, string] | null {
  const last = words.get(m.out_word);
  if (!last) return null;
  const line = words.range(m.in_word, m.out_word).filter((w) => w.line === last.line);
  return line.length ? [line[0]!.id, last.id] : null;
}

function spineRules(edl: Edl, ctx: CheckContext, o: Out): void {
  const { words } = ctx;
  const du = laneOf(edl.lane).kayfabe;
  for (const f of edl.fills) {
    const at = `C19 fill ${f.id}`;
    const intent = ctx.piece.fills[f.intent];
    if (!intent) {
      o.errors.push(`${at}: fills come only from the plan's fill intents; there is no intent ${f.intent}`);
      continue;
    }
    if (intent.kind !== f.kind) o.errors.push(`${at}: intent ${f.intent} is a ${intent.kind}, not a ${f.kind}`);
    if (!f.placeholder) o.errors.push(`${at}: M1 renders no fills, so it is a placeholder (placeholder true)`);
    const a = words.get(f.from_word);
    const b = words.get(f.to_word);
    if (!a || !b) continue; // C11 says so.
    if (!edl.segments.some((s) => segmentHas(s, f.from_word) && segmentHas(s, f.to_word)) || a.k > b.k) o.errors.push(`${at}: it sits on the kept words of one segment, from first to last`);
    for (const p of ctx.piece.protect) {
      if (overlapsRange(f.from_word, f.to_word, p.from, p.to)) o.errors.push(`${at}: it would cover a protected ${p.kind.replace(/_/g, " ")} (${p.from}-${p.to})`);
    }
    for (const m of ctx.moments ?? []) {
      const line = punchlineOf(m, words);
      if (line && overlapsRange(f.from_word, f.to_word, line[0], line[1])) o.errors.push(`${at}: it would cover a punchline (${line[0]}-${line[1]})`);
      if (du && m.end_hold_ms > 0 && f.to_word === m.out_word) o.errors.push(`${at}: it would run into the reaction hold after ${m.out_word}`);
    }
    for (const s of edl.segments) {
      for (const p of s.protected_pauses) if (a.src === wordParts(p.after_word).src && a.k <= wordParts(p.after_word).k && wordParts(p.after_word).k < b.k) o.errors.push(`${at}: it would cover the protected pause after ${p.after_word}`);
      if (du && s.hold_after_ms > 0 && f.to_word === s.out_word) o.errors.push(`${at}: it would cover the reaction hold after ${s.out_word}`);
    }
    if (PICTURE_FILLS.has(f.kind)) {
      const lineStart = words.prev(f.from_word)?.line !== a.line;
      const lineEnd = words.next(f.to_word)?.line !== b.line;
      if (!lineStart || !lineEnd) o.errors.push(`${at}: a ${f.kind} covers the picture, so it starts and ends on a line boundary, never on a face mid-line`);
    }
  }
  // C22: real talking is the backbone; segments come only from the piece's moments (one line of context either side).
  if (ctx.moments?.length) {
    const lineK = (id: string) => Number(/:L(\d+)$/.exec(words.get(id)?.line ?? "")?.[1] ?? 0);
    for (const s of edl.segments) {
      const m = ctx.moments.find((x) => x.src === s.src && lineK(s.in_word) >= lineK(x.in_word) - 1 && lineK(s.out_word) <= lineK(x.out_word) + 1);
      if (!m) o.errors.push(`C22 ${s.id}: ${s.in_word}-${s.out_word} is not from this piece's moments`);
      // Its sound too: its own take, or an angle the miner allowed for that moment.
      else if (s.audio_from !== s.src && !(m.angles ?? []).includes(s.audio_from)) o.errors.push(`C22 ${s.id}: its sound ${s.audio_from} is not one of this moment's angles`);
    }
  }
  // Lane wall: every source the EDL names is one of the piece's own videos.
  if (ctx.piece.sources) {
    for (const [key, src] of Object.entries(edl.sources)) if (!ctx.piece.sources.includes(src.source_id)) o.errors.push(`C22: source ${key} (${src.source_id}) is not one of this piece's videos`);
  }
  // C23: a segment's sound is its own source, or a source synced with it.
  for (const s of edl.segments) {
    if (s.audio_from === s.src) continue;
    const own = edl.sources[s.src]?.sync_group ?? null;
    const other = edl.sources[s.audio_from]?.sync_group ?? null;
    if (own === null || other !== own) o.errors.push(`C23 ${s.id}: audio_from ${s.audio_from} is not ${s.src} or a synced angle of it`);
  }
}

function versionRules(edl: Edl, ctx: CheckContext, o: Out): void {
  const soft = edl.made_by === "fallback";
  const say = (msg: string) => (soft ? o.warnings : o.errors).push(soft ? `${msg} (fallback)` : msg);
  const platforms = new Set(ctx.piece.platforms);
  for (const p of ctx.piece.platforms) {
    const n = edl.versions.filter((v) => v.platform === p).length;
    if (n === 0) say(`C20: no version for ${PROFILES[p].label} (${p})`);
    if (n > 1) o.errors.push(`C20: ${n} versions for ${p}; one each`);
  }
  for (const v of edl.versions) {
    const at = `C20 ${v.platform}`;
    if (!platforms.has(v.platform)) o.errors.push(`${at}: the piece does not go to ${v.platform}`);
    if (!edl.variants.hooks.some((h) => h.id === v.hook)) o.errors.push(`${at}: hook ${v.hook} is not a hook variant`);
    if (!edl.variants.lengths.some((l) => l.id === v.length)) o.errors.push(`${at}: length ${v.length} is not a length variant`);
    if (!PROFILES[v.platform].aspectsAccepted.includes(v.aspect)) o.errors.push(`${at}: ${PROFILES[v.platform].label} does not take ${v.aspect}`);
    if (!edl.variants.aspects.includes(v.aspect)) o.errors.push(`${at}: ${v.aspect} is not in variants.aspects`);
    const prof = editProfileFor(v.platform, edl.lane);
    if (v.recaption_of) {
      const src = edl.versions.find((x) => x.platform === v.recaption_of);
      if (prof.recaptionOf !== v.recaption_of) o.errors.push(`${at}: it may not re-caption ${v.recaption_of}`);
      else if (!src) o.errors.push(`${at}: it re-captions ${v.recaption_of}, which has no version`);
      else if (src.hook !== v.hook || src.length !== v.length || src.aspect !== v.aspect) o.errors.push(`${at}: a re-caption uses ${v.recaption_of}'s render (same hook, length and aspect)`);
      continue;
    }
    if (!prof.endings.includes(v.ending.kind)) o.errors.push(`${at}: ending ${v.ending.kind} is not one ${PROFILES[v.platform].label} takes here (${prof.endings.join(", ")})`);
    if (prof.onscreenText && !v.onscreen_text) say(`${at}: it needs on-screen text in its first frames`);
    if (prof.loopUnderSec !== null && prof.endings.includes("loop") && v.ending.kind !== "loop" && edl.variants.hooks.some((h) => h.id === v.hook)) {
      const dur = timelineDuration(timeline(edl, { hook: v.hook, length: v.length }));
      if (dur < prof.loopUnderSec) o.warnings.push(`${at}: ${dur.toFixed(0)} s is under ${prof.loopUnderSec} s, where a loop works best`);
    }
  }
  const own = edl.versions.filter((v) => !v.recaption_of);
  for (let i = 0; i < own.length; i++) {
    for (let j = i + 1; j < own.length; j++) {
      const a = own[i]!;
      const b = own[j]!;
      if (a.hook === b.hook) say(`C20 ${a.platform} and ${b.platform}: the same hook ${a.hook}; each platform gets its own`);
      if (a.onscreen_text && b.onscreen_text && norm(a.onscreen_text) === norm(b.onscreen_text)) say(`C20 ${a.platform} and ${b.platform}: the same on-screen text`);
      if (a.ending.kind === b.ending.kind && a.length === b.length) o.warnings.push(`C20 ${a.platform} and ${b.platform}: the same ending and length`);
    }
  }
}

/** What a version keeps, as the near-duplicate check compares it. */
export type VersionPrint = { piece: string; platform: PlatformId; account: string; hookText: string | null; opening: string; trigrams: Set<string>; recaptionOf: PlatformId | null };
/** A version Rye posted, and when (ISO). Its opening's word ids are its own order's, so only the same account is compared. */
export type PostedPrint = VersionPrint & { postedAt: string };

export function versionPrint(edl: Edl, v: Version, words: WordIndex): VersionPrint {
  const tl = timeline(edl, { hook: v.hook, length: v.length });
  const kept = tl.flatMap((t) => words.range(t.segment.in_word, t.segment.out_word));
  const toks = kept.map((w) => norm(w.text)).filter(Boolean);
  const trigrams = new Set<string>();
  for (let i = 0; i + 2 < toks.length; i++) trigrams.add(`${toks[i]} ${toks[i + 1]} ${toks[i + 2]}`);
  const opening = kept
    .filter((w) => (outputTime(tl, words, w.id) ?? Infinity) < HOOK_WINDOW_SEC)
    .map((w) => w.id)
    .join(",");
  const card = edl.variants.hooks.find((h) => h.id === v.hook)?.hook_card ?? null;
  const hookText = card ?? v.onscreen_text;
  return { piece: edl.piece_id, platform: v.platform, account: accountOf(v.platform), hookText: hookText ? norm(hookText) : null, opening, trigrams, recaptionOf: v.recaption_of };
}

export function jaccard(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  let both = 0;
  for (const x of a) if (b.has(x)) both++;
  return both / (a.size + b.size - both);
}

/** Why two versions are too alike to post, or null. Same account: trigram overlap or the same hook text. Across accounts: the same hook and the same first two seconds. */
export function nearDuplicate(a: VersionPrint, b: VersionPrint): string | null {
  // A re-caption is the same render on purpose, on another account.
  if (a.piece === b.piece && (a.recaptionOf === b.platform || b.recaptionOf === a.platform)) return null;
  if (a.account === b.account) {
    const j = jaccard(a.trigrams, b.trigrams);
    if (j > MAX_TRIGRAM_JACCARD) return `they keep the same words (trigram overlap ${j.toFixed(2)}, over ${MAX_TRIGRAM_JACCARD}) on one ${a.account} account`;
    if (a.hookText && a.hookText === b.hookText) return `the same hook text on one ${a.account} account`;
    return null;
  }
  if (a.hookText && a.hookText === b.hookText && a.opening === b.opening) return "the same hook text and the same first two seconds";
  return null;
}

function distinctRules(edl: Edl, ctx: CheckContext, o: Out): void {
  const { words } = ctx;
  const valid = (e: Edl, v: Version) => e.variants.hooks.some((h) => h.id === v.hook) && e.variants.lengths.some((l) => l.id === v.length);
  const mine = edl.versions.filter((v) => valid(edl, v)).map((v) => versionPrint(edl, v, words));
  for (let i = 0; i < mine.length; i++) {
    for (let j = i + 1; j < mine.length; j++) {
      const why = nearDuplicate(mine[i]!, mine[j]!);
      if (why) o.errors.push(`C21 ${mine[i]!.platform} and ${mine[j]!.platform}: near-identical, ${why}`);
    }
  }
  for (const other of ctx.others ?? []) {
    if (other.piece_id === edl.piece_id || other.lane !== edl.lane) continue;
    const theirs = other.versions.filter((v) => valid(other, v)).map((v) => versionPrint(other, v, words));
    for (const a of mine) {
      for (const b of theirs) {
        const why = nearDuplicate(a, b);
        if (why) o.errors.push(`C21 ${a.platform}: near-identical to piece ${other.piece_id}'s ${b.platform} version, ${why}`);
      }
    }
  }
  // The social plan 3.1: never the same thing to one account inside 90 days. A sibling in
  // this order was compared just above, with this order's words.
  const siblings = new Set((ctx.others ?? []).map((e) => e.piece_id));
  for (const p of ctx.posted ?? []) {
    if (p.piece === edl.piece_id || siblings.has(p.piece)) continue;
    for (const a of mine) {
      if (a.account !== p.account) continue;
      const why = nearDuplicate(a, p);
      if (why) o.errors.push(`C21 ${a.platform}: near-identical to piece ${p.piece}, posted to ${p.platform} on ${p.postedAt.slice(0, 10)}, ${why}`);
    }
  }
}

// ---- C26 (WP 1.8 review): Divine Union's punchlines and holds stay clear of beats ------------

/**
 * Why an anchored beat in a kayfabe lane can't sit where it is, or null: it
 * lands on a punchline word, or it shows over a reaction hold or a protected
 * pause. Cards placed at the end (an end card, a disclosure) are left out.
 * Moments when known, else the segments themselves.
 */
export function beatSpineConflict(edl: Edl, words: WordIndex, beat: Beat, moments?: readonly CheckMoment[]): string | null {
  if (!laneOf(edl.lane).kayfabe || beat.at === null) return null;
  const spans: CheckMoment[] = moments?.length ? [...moments] : edl.segments.map((s) => ({ src: s.src, in_word: s.in_word, out_word: s.out_word, end_hold_ms: s.hold_after_ms }));
  for (const m of spans) {
    const line = punchlineOf(m, words);
    if (line && overlapsRange(beat.at, beat.at, line[0], line[1])) return `it lands on a punchline (${line[0]}-${line[1]})`;
  }
  for (const pick of picksOf(edl)) {
    const tl = timeline(edl, pick);
    const win = beatWindows({ ...edl, beats: [beat] }, words, pick)[0];
    if (!win) continue;
    for (const t of tl) {
      const s = t.segment;
      const holds = [...s.protected_pauses.map((p) => ({ after: p.after_word, ms: p.ms })), ...(s.hold_after_ms > 0 ? [{ after: s.out_word, ms: s.hold_after_ms }] : [])];
      for (const h of holds) {
        const from = outputTime(tl, words, h.after, "end");
        if (from === null) continue;
        if (Math.min(win.end, from + h.ms / 1000) - Math.max(win.start, from) > 0.05) return `it shows over the reaction hold after ${h.after}`;
      }
    }
  }
  return null;
}

function beatSpineRules(edl: Edl, ctx: CheckContext, o: Out): void {
  for (const b of edl.beats) {
    const why = beatSpineConflict(edl, ctx.words, b, ctx.moments);
    if (why) o.errors.push(`C26 beat ${b.id}: ${why}; in Divine Union a beat never covers the payoff`);
  }
}

// ---- C24 and C25 (WP 1.8 review): the cards no edit may lose -------------------------------

function cardRules(edl: Edl, ctx: CheckContext, o: Out): void {
  const { kit } = ctx;
  // C24: a lane or series with a disclosure line shows it, word for word.
  if (kit.disclosure_line) {
    const own = edl.beats.filter((b) => b.kind === "disclosure");
    if (own.length === 0) o.errors.push(`C24: this series carries the disclosure "${kit.disclosure_line}"; the edit has no disclosure beat`);
    for (const b of own) if ((b.text ?? "").trim() !== kit.disclosure_line.trim()) o.errors.push(`C24 beat ${b.id}: the disclosure reads "${b.text ?? ""}"; it must read "${kit.disclosure_line}"`);
  }
  // C25: a version that ends on an end card has one.
  const beat = edl.beats.some((b) => b.kind === "end_card");
  for (const v of edl.versions) {
    if (v.ending.kind !== "end_card" || beat) continue;
    if (kit.end_card.required) o.errors.push(`C25 ${v.platform}: it ends on an end card and the kit requires one; the edit has no end_card beat`);
    else if (!v.ending.text && !kit.end_card.text) o.errors.push(`C25 ${v.platform}: it ends on an end card with no card: add an end_card beat or the card's text`);
  }
}

/** Every rule over one EDL. ok: no errors. */
/** A warning's rule text, without the note that says why it is soft. */
const softText = (w: string): string => w.replace(/ \((?:fallback|kept from the edit before)\)$/, "");

/**
 * A revise or a critic's fix of an edit that passed with warnings (a
 * fallback's soft rules): an error the edit before already carried as a
 * warning stays a warning, marked "kept from the edit before", so a Redo is
 * refused only for what it broke, never for a gap it inherited and Rye's
 * note didn't touch (QA test 26, 2026-11-22). New errors still refuse it.
 */
export function keepInherited(check: EdlCheck, before: EdlCheck): EdlCheck {
  const had = new Set(before.warnings.map(softText));
  const kept = check.errors.filter((e) => had.has(e));
  if (!kept.length) return check;
  const errors = check.errors.filter((e) => !had.has(e));
  return { ...check, ok: errors.length === 0, errors, warnings: [...check.warnings, ...kept.map((e) => `${e} (kept from the edit before)`)] };
}

// ---- C28 (Ask and Learn G5): the plan's direction reaches the cut -----------------------------

/**
 * A piece the plan gave a direction ("slow pace, hold the stare after the
 * price") gets an edit that says how it follows it. A warning, never an
 * error: a missing line must not swap a good edit for the fallback, and Rye
 * sees it on the piece.
 */
function directionRules(edl: Edl, ctx: CheckContext, o: Out): void {
  const want = ctx.piece.direction?.trim();
  if (!want) return;
  if (edl.made_by === "fallback") o.warnings.push(`C28: the fallback edit doesn't follow the piece's direction "${want}"`);
  else if (!edl.direction?.trim()) o.warnings.push(`C28: the piece's direction is "${want}"; the edit doesn't say how it follows it`);
}

export function checkEdl(edl: Edl, ctx: CheckContext): EdlCheck {
  const o: Out = { errors: [], warnings: [], flags: [] };
  anchorRules(edl, ctx, o);
  edgeRules(edl, ctx, o);
  screenRules(edl, ctx, o);
  lengthRules(edl, ctx, o);
  ceilingRules(edl, ctx, o);
  textRules(edl, ctx, o);
  framingRules(edl, ctx, o);
  spineRules(edl, ctx, o);
  cardRules(edl, ctx, o);
  beatSpineRules(edl, ctx, o);
  versionRules(edl, ctx, o);
  distinctRules(edl, ctx, o);
  directionRules(edl, ctx, o);
  const dedupe = (xs: string[]) => [...new Set(xs)];
  const errors = dedupe(o.errors);
  return { ok: errors.length === 0, errors, warnings: dedupe(o.warnings), flags: o.flags, rules: CHECK_RULES, checked_at: (ctx.now ?? new Date()).toISOString() };
}
