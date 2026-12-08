// The fallback EDL (WP 1.4): when the Director's output fails Check twice,
// a piece still arrives. Its moments as segments, calm captions, no beats, no
// fills, one version per platform and at most one per account (a second
// surface of the same account would be a near-duplicate). Made by code from
// the kit, so it needs no paid call.
import type { BrandKit } from "../../shared/brand.ts";
import type { Beat, Ending, ModelEdl, ModelSegment, Version, WordIndex } from "../../shared/edl.ts";
import { accountOf, editProfileFor } from "../../shared/edit-profiles.ts";
import { spokenFindings } from "../../shared/caption-scan.ts";
import { laneOf, type LaneId } from "../../shared/lanes.ts";
import { PROFILES, type PlatformId } from "../../shared/platforms.ts";
import { PAD_MARGIN_SEC, type CheckMoment } from "./check.ts";

export type Fallback = { model: ModelEdl; warnings: string[] };

/** A pad in the kit's range, shrunk to the gap when the next word is close. */
function padFor(kit: BrandKit, gapSec: number | null): number {
  const mid = Math.round((kit.pad_ms.min + kit.pad_ms.max) / 2);
  if (gapSec === null) return mid;
  return Math.max(0, Math.min(mid, Math.floor((gapSec - PAD_MARGIN_SEC) * 1000)));
}

/**
 * A version's ending (QA M2): the profile's first, unless that is an end
 * card the kit can't fill. With the kit's card text an end card is fine (the
 * fallback adds the card as a beat, Check C25); without it, or when asked to
 * avoid cards, the first other ending the platform takes here. Only a
 * platform whose sole ending is an end card keeps one with no card.
 */
export function fallbackEnding(endings: readonly Ending[], kit: BrandKit, avoidEndCard = false): Ending {
  const canCard = !!kit.end_card.text?.trim() && !avoidEndCard;
  if (endings[0] !== "end_card" || canCard) return endings[0]!;
  return endings.find((e) => e !== "end_card") ?? endings[0]!;
}

/** bed: the library bed the Director's pick chose (bedOfScene), or none; left out, none. */
export function fallbackModel(o: { lane: LaneId; platforms: readonly PlatformId[]; moments: readonly CheckMoment[]; kit: BrandKit; words: WordIndex; avoidEndCard?: boolean; bed?: string | null }): Fallback {
  const { kit, words } = o;
  const warnings: string[] = [];
  const segments: ModelSegment[] = o.moments.map((m, i) => {
    const a = words.get(m.in_word);
    const b = words.get(m.out_word);
    const before = words.prev(m.in_word);
    const after = words.next(m.out_word);
    return {
      id: `g${i + 1}`,
      src: m.src,
      in_word: m.in_word,
      out_word: m.out_word,
      pad_in_ms: padFor(kit, a && before ? a.start - before.end : null),
      pad_out_ms: padFor(kit, b && after ? after.start - b.end : null),
      fade_ms: 30,
      audio_from: m.src,
      hold_after_ms: m.end_hold_ms,
      protected_pauses: m.end_hold_ms > 0 ? [{ after_word: m.out_word, ms: m.end_hold_ms }] : [],
    };
  });
  const accounts = new Set<string>();
  const versions: Version[] = [];
  for (const p of o.platforms) {
    const prof = editProfileFor(p, o.lane);
    if (prof.recaptionOf && o.platforms.includes(prof.recaptionOf) && p !== prof.recaptionOf) continue; // added after its source below
    if (accounts.has(accountOf(p))) {
      warnings.push(`fallback: left out ${PROFILES[p].label}, which would repeat another version on the same ${accountOf(p)} account`);
      continue;
    }
    accounts.add(accountOf(p));
    versions.push({ platform: p, hook: "h1", length: "full", aspect: PROFILES[p].aspect, onscreen_text: null, ending: { kind: fallbackEnding(prof.endings, kit, o.avoidEndCard), text: null }, recaption_of: null });
  }
  for (const p of o.platforms) {
    const src = editProfileFor(p, o.lane).recaptionOf;
    const from = versions.find((v) => v.platform === src);
    if (src && from && p !== src) versions.push({ ...from, platform: p, recaption_of: src });
  }
  // Red-team H2: code can't cut inside a moment, so a tell or Rye's name said in one is masked in the captions (Check C27 then asks Rye to bleep or cut it).
  const mask = laneOf(o.lane).kayfabe ? [...new Set(o.moments.flatMap((m) => spokenFindings(words.range(m.in_word, m.out_word)).flatMap((f) => f.ids)))] : [];
  if (mask.length) warnings.push(`fallback: masked ${mask.length} spoken word${mask.length === 1 ? "" : "s"} in the captions (${mask.join(", ")}) that name the joke or Rye; bleep or cut them`);
  // A lane or series with a disclosure line shows it (Check C24), placed at the end.
  const beats: Beat[] = kit.disclosure_line
    ? [{ id: "d1", kind: "disclosure", at: null, text: kit.disclosure_line, who: null, cta: null, motion: "fade", duration: kit.motion.durations[0]!, hold_sec: null }]
    : [];
  // A version that ends on an end card gets the kit's card, at the end (Check C25).
  const cardText = kit.end_card.text?.trim();
  if (cardText && versions.some((v) => v.ending.kind === "end_card")) {
    beats.push({ id: "e1", kind: "end_card", at: null, text: cardText, who: null, cta: null, motion: "fade", duration: kit.motion.durations[0]!, hold_sec: null });
  }
  return {
    model: {
      segments,
      framing: { default: "auto", per_segment: [], per_aspect: [], shots: [] },
      captions: { mode: kit.captions.style, emphasis: [], max_words: kit.captions.max_words, lead_frames: kit.captions.lead_frames, ...(mask.length ? { mask } : {}) },
      beats,
      sound: { voice: kit.voice_preset, bed: o.bed ?? null, bed_db: kit.sound.bed_db, hits: [] },
      grade: kit.grade.name,
      pause_policy: kit.pause_policy,
      variants: { hooks: [{ id: "h1", hook_card: null, open_segment: null }], lengths: [{ id: "full", drop_segments: [] }], aspects: [...new Set(versions.map((v) => v.aspect))] },
      versions,
      fills: [],
      chapters: [],
      approve_odds: 0,
    },
    warnings,
  };
}
