// The bed sheet (upgrades v2 item 6): ten Suno-ready instrumental style
// prompts per lane, made by a fixed template from the lane's brand.json
// sound.sheet (written from the lane's sound identity in narrative-brief.md
// and its voice). No Claude call. Rye pastes each into Suno's custom mode,
// downloads the take from his paid plan, and sends it to the bot with #bed.
// /beds sheet <lane> replies with it; docs/lanes/<lane>/bed-sheet.md is the
// same sheet as a page (pnpm beds:sheet writes them; a test keeps them equal).
//
// Never an artist or a song name in a prompt (Suno and ElevenLabs forbid it):
// the template is lowercase words from the kit, and a capital letter in the
// kit's sheet (a name, most likely) is refused.
import path from "node:path";
import { FileBrandKits, type BedSheetSpec, type BrandKit } from "./brand.ts";
import { LANE_IDS, laneDir, laneOf, type LaneId } from "./lanes.ts";

export const SHEET_SIZE = 10;
/** Every prompt says this, whatever the lane. */
export const ALWAYS = ["instrumental", "no vocals"] as const;
export const ROOM_FOR_SPEECH = "quiet sparse mix that leaves room for speech";
export const LOOPABLE = "loopable with a seamless ending";
const LENGTHS = [60, 75, 90] as const;
/** Suno's style box takes 1,000 characters on v4.5 and later; staying far under keeps older models happy too. */
export const MAX_PROMPT_CHARS = 400;

export type BedPrompt = {
  n: number;
  /** A title to give it in Suno: the file comes back under this name, which becomes the bed's title. */
  title: string;
  style: string;
  exclude: string;
  lengthSec: number;
  moods: string[];
  /** What to send with the file. */
  caption: string;
};

export class BadBedSheet extends Error {}

const at = <T>(xs: readonly T[], i: number): T => xs[i % xs.length]!;

/** A kit sheet word with a capital letter may be a name: refused. */
function refuseNames(spec: BedSheetSpec, lane: string): void {
  const all = [spec.feel, ...spec.genres, ...spec.instruments, ...spec.moods, ...spec.exclude];
  const named = all.find((w) => /\p{Lu}/u.test(w));
  if (named) throw new BadBedSheet(`${lane}'s bed sheet has "${named}": sheet words are lowercase, and never an artist or a song`);
}

/** The lane's ten prompts, the same every time for the same kit. */
export function bedSheet(kit: Pick<BrandKit, "lane" | "sound">): BedPrompt[] {
  const spec = kit.sound.sheet;
  if (!spec) throw new BadBedSheet(`${laneOf(kit.lane).label}'s brand.json has no sound.sheet, so there is no bed sheet yet`);
  refuseNames(spec, kit.lane);
  const tag = laneOf(kit.lane).tags[0]!;
  const exclude = [...new Set(["vocals", ...spec.exclude])].join(", ");
  return Array.from({ length: SHEET_SIZE }, (_, i) => {
    const genre = at(spec.genres, i);
    const tempo = at(spec.tempos, i);
    const instruments = at(spec.instruments, i);
    const moods = [at(spec.moods, i), at(spec.moods, i + 3)].filter((m, k, xs) => xs.indexOf(m) === k);
    const lengthSec = at(LENGTHS, i);
    const style = [...ALWAYS, genre, `${tempo} bpm`, instruments, moods.join(" and "), spec.feel, ROOM_FOR_SPEECH, `about ${lengthSec} seconds`, LOOPABLE].join(", ");
    const n = i + 1;
    return {
      n,
      title: `${tag.toUpperCase()}-B${String(n).padStart(2, "0")} ${moods[0]} ${genre}`,
      style,
      exclude,
      lengthSec,
      moods,
      caption: `#bed #${tag} ${moods.join(" ")} ${tempo}bpm pro`,
    };
  });
}

/** /beds sheet du: the ten prompts, and how to send them back. */
export function bedSheetText(lane: LaneId, prompts: readonly BedPrompt[]): string {
  const tag = laneOf(lane).tags[0]!;
  return [
    `${laneOf(lane).label} bed sheet. In Suno: Custom, Instrumental on, paste one style each.`,
    ...prompts.map((p) => `${p.n}. ${p.style}`),
    `Exclude: ${prompts[0]?.exclude ?? "vocals"}`,
    `Download each from your paid plan and send it here with #bed #${tag}, its moods, and your plan: pro or premier.`,
  ].join("\n");
}

/** docs/lanes/<lane>/bed-sheet.md. */
export function bedSheetMarkdown(lane: LaneId, prompts: readonly BedPrompt[]): string {
  const l = laneOf(lane);
  const tag = l.tags[0]!;
  const lines = [
    `# ${l.label}: bed sheet`,
    "",
    `Ten instrumental beds for ${l.label}, for Suno. Written by \`pnpm beds:sheet\``,
    `from \`docs/lanes/${lane}/brand.json\` (sound.sheet); edit that, not this page.`,
    `The same sheet comes back in Telegram with \`/beds sheet ${tag}\`.`,
    "",
    "## How to make them",
    "",
    "1. In Suno, choose Custom and turn Instrumental on.",
    "2. Paste one style into Styles, the exclude line into Exclude Styles, and the title into Title.",
    "3. Make it, listen, keep the take that loops cleanly and stays out of the way of a voice.",
    "4. Download it from your paid plan (Pro or Premier). Only paid-plan downloads may be posted.",
    `5. Send the file to the bot with its caption below. Change \`pro\` to \`premier\` if that is your plan.`,
    "",
    "The Studio measures it, adds it to the library, and replies in one line.",
    `\`/beds ${tag}\` lists the library, \`/bed fav 12\` marks a favorite, \`/bed off 12\` retires one.`,
    "",
  ];
  for (const p of prompts) {
    lines.push(`## ${p.n}. ${p.title}`, "", `- Styles: ${p.style}`, `- Exclude styles: ${p.exclude}`, `- Length: about ${p.lengthSec} seconds`, `- Caption: \`${p.caption}\``, "");
  }
  return lines.join("\n");
}

/** Every lane's sheet page: its path and text (pnpm beds:sheet writes them; tests compare them). */
export async function bedSheetPages(docsDir: string): Promise<{ lane: LaneId; file: string; text: string }[]> {
  const kits = new FileBrandKits(docsDir);
  const pages: { lane: LaneId; file: string; text: string }[] = [];
  for (const lane of LANE_IDS) {
    const kit = await kits.kitFor(lane, null);
    if (!kit.sound.sheet) continue;
    pages.push({ lane, file: path.join(laneDir(docsDir, laneOf(lane)), "bed-sheet.md"), text: bedSheetMarkdown(lane, bedSheet(kit)) });
  }
  return pages;
}
