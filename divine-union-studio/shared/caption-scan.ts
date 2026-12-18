// Red-team H2 (2026-11-19): what the characters say, read the way kayfabe
// reads what viewers see. Every spoken word is burned in as a caption and
// written to the SRT and VTT (captionCues), so in a kayfabe lane:
//
//   a tell or Rye's identity, captioned   an error: the Director cuts it, or
//                                         masks it (Captions.mask, "[ ]")
//   the same, masked or captions off      a "bleep or cut" item on Rye's card:
//                                         the audio still says it
//   a cheap price, a health claim, money, a flag, never a block (rule 1)
//   a financial instruction, an emergency
//
// Check (C27) runs it on every EDL; the review room's source runs it again,
// so an EDL checked before it existed still shows its flags.
import { DEFAULT_PRICE_FLOOR_USD, plainText, tellsIn } from "./absurdity.ts";
import { timeline, outputTime, type Edl, type VersionPick, type WordIndex } from "./edl.ts";
import type { Flag } from "./flags.ts";
import { TRIGGERS, hasTell, identityIn } from "./kayfabe.ts";
import { laneOf } from "./lanes.ts";

/** The longest run of words one tell or name can span ("c o m e d y", "multiplayer dot earth"). */
const MAX_SPAN = 6;

/** The triggers read on spoken words. pseudo_medical stays off: Divine Union speaks of fields all day. */
export const SPOKEN_FLAGS: readonly Flag[] = ["health_claim", "financial_instruction", "emergency", "money_mention", "price_too_plausible"];

export type SpokenWord = { id: string; text: string };
export type SpokenFinding = { kind: "tell" | "identity"; ids: string[]; said: string; what: string };

const bare = (s: string): string => s.replace(/^[^\p{L}\p{N}@#$]+|[^\p{L}\p{N}]+$/gu, "");

/**
 * Every run of words that names the joke or Rye, each as short as it can be
 * ("not a comedy show." finds "comedy"; "Rye says" stays two words).
 */
export function spokenFindings(list: readonly SpokenWord[]): SpokenFinding[] {
  if (!hasTell(list.map((w) => w.text).join(" "))) return [];
  const text = (i: number, len: number) => list.slice(i, i + len).map((w) => w.text).join(" ");
  const hit = (i: number, len: number) => len > 0 && i + len <= list.length && hasTell(text(i, len));
  const out: SpokenFinding[] = [];
  let i = 0;
  while (i < list.length) {
    let len = 0;
    for (let n = 1; n <= MAX_SPAN && i + n <= list.length; n++) {
      // The span starts here only if dropping this word loses the hit.
      if (hit(i, n) && (n === 1 || !hit(i + 1, n - 1))) {
        len = n;
        break;
      }
    }
    if (len === 0) {
      i++;
      continue;
    }
    while (len > 1 && hit(i, len - 1)) len--;
    const said = text(i, len);
    const tell = tellsIn(said)[0];
    out.push({ kind: tell ? "tell" : "identity", ids: list.slice(i, i + len).map((w) => w.id), said: bare(said), what: tell ?? identityIn(said).join(", ") });
    i += len;
  }
  return out;
}

export type SpokenScan = { errors: string[]; warnings: string[]; flags: { flag: string; note: string }[] };
export type SpokenOptions = { priceFloorUsd?: number };

const span = (ids: readonly string[]): string => (ids.length === 1 ? ids[0]! : `${ids[0]}-${ids.at(-1)}`);

/**
 * The spoken words of every version (and every other hook and length Rye
 * can pick in the room), held to kayfabe. Empty for a sincere lane.
 */
export function spokenScan(edl: Pick<Edl, "lane" | "segments" | "variants" | "versions" | "captions">, words: WordIndex, opts: SpokenOptions = {}): SpokenScan {
  const out: SpokenScan = { errors: [], warnings: [], flags: [] };
  if (!laneOf(edl.lane).kayfabe) return out;
  const floor = { priceFloorUsd: opts.priceFloorUsd ?? DEFAULT_PRICE_FLOOR_USD };
  const mask = new Set(edl.captions.mask ?? []);
  const captioned = edl.captions.mode !== "none";
  const picks: { label: string; pick: VersionPick }[] = [
    ...edl.versions.map((v) => ({ label: v.platform as string, pick: { hook: v.hook, length: v.length } })),
    ...edl.variants.hooks.flatMap((h) => edl.variants.lengths.map((l) => ({ label: `${h.id}/${l.id}`, pick: { hook: h.id, length: l.id } }))),
  ];
  const seen = new Set<string>();
  const flagged = new Set<string>();
  for (const { label, pick } of picks) {
    const tl = timeline(edl, pick);
    const list = tl.flatMap((t) => words.range(t.segment.in_word, t.segment.out_word));
    for (const f of spokenFindings(list)) {
      const key = f.ids.join(",");
      if (seen.has(key)) continue;
      seen.add(key);
      const why = f.kind === "tell" ? `"${f.what}" names the joke; in Divine Union the absurdity is the tell` : `it names Rye's real identity (${f.what}); in Divine Union he is Brad Gardens`;
      if (captioned && !f.ids.every((id) => mask.has(id))) {
        out.errors.push(`C27 ${label}: the audio says "${f.said}" (${span(f.ids)}) and the captions show it; ${why}. Cut it, or put ${f.ids.join(", ")} in captions.mask`);
      } else {
        const where = captioned ? `is masked in the ${label} captions` : `isn't captioned in the ${label} version (captions off)`;
        const note = `bleep_or_cut: "${f.said}" (${span(f.ids)}) ${where}; the audio still says it: bleep it or cut it`;
        out.flags.push({ flag: "bleep_or_cut", note });
        out.warnings.push(`C27 ${note}`);
      }
    }
    // The flags: the first of each, said in any version.
    const offsets: number[] = [];
    let joined = "";
    for (const w of list) {
      offsets.push(joined.length);
      joined += `${plainText(w.text)} `;
    }
    for (const { flag, find, why } of TRIGGERS) {
      if (!SPOKEN_FLAGS.includes(flag) || flagged.has(flag)) continue;
      const m = find(joined, floor);
      if (!m) continue;
      let k = offsets.length - 1;
      while (k > 0 && (offsets[k] ?? 0) > m.index) k--;
      const at = list[k] ? outputTime(tl, words, list[k]!.id) : null;
      const note = `${flag}: '${m.match}' said in the ${label} version${at === null ? "" : ` at ${at.toFixed(1)} s`}${why?.(floor) ?? ""}`;
      flagged.add(flag);
      out.flags.push({ flag, note });
      out.warnings.push(`C27 ${note}`);
    }
  }
  return out;
}
