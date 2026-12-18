// Chapters for long-form (WP 1.6b): the EDL's chapters (each on a word) placed
// on the long-form version's output timeline, held to YouTube's rules (the
// profile's chapters: first at 00:00, at least 3, each at least 10 s). A set
// that breaks a rule gives no chapters at all, never a half-valid list.
import { outputTime, timeline, timelineDuration, type Edl, type VersionPick, type WordIndex } from "../../shared/edl.ts";
import { PROFILES, type PlatformId } from "../../shared/platforms.ts";

export type PackageChapter = { at_sec: number; title: string };

/** "4:05", "12:00", "1:02:03": how YouTube reads a chapter time. The first is always "00:00". */
export function chapterClock(sec: number): string {
  const t = Math.max(0, Math.floor(sec));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${String(m).padStart(2, "0")}:${ss}`;
}

/**
 * The chapters of one version, or [] when the platform has none or the EDL's
 * chapters don't make a valid set. The first chapter starts the piece (its
 * opening belongs to it).
 */
export function chaptersFor(platform: PlatformId, edl: Pick<Edl, "chapters" | "segments" | "variants">, words: WordIndex, pick: VersionPick): PackageChapter[] {
  const rules = PROFILES[platform].chapters;
  if (!rules.supported || edl.chapters.length === 0) return [];
  const tl = timeline(edl, pick);
  const total = timelineDuration(tl);
  const placed = edl.chapters
    .map((c) => ({ at_sec: outputTime(tl, words, c.at), title: c.title.replace(/\s+/g, " ").trim() }))
    .filter((c): c is PackageChapter => c.at_sec !== null && c.title !== "")
    .sort((a, b) => a.at_sec - b.at_sec);
  if (placed.length < (rules.minCount ?? 1)) return [];
  placed[0] = { ...placed[0]!, at_sec: 0 };
  const minLen = rules.minLenSec ?? 0;
  for (const [i, c] of placed.entries()) {
    const end = placed[i + 1]?.at_sec ?? total;
    if (end - c.at_sec < minLen) return [];
  }
  return placed;
}

/** The lines that go into the description: "00:00 The assessment". */
export const chaptersBlock = (chapters: readonly PackageChapter[]): string => chapters.map((c) => `${chapterClock(c.at_sec)} ${c.title}`).join("\n");
