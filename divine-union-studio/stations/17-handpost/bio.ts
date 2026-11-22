// /bio <pasted bio> (upgrades v2 item 5): one line on whether an account's bio
// is safe to post under. Pure.
//
// A Divine Union bio must carry the tell (KAYFABE_BIO_TELL, CLAUDE.md rule 2,
// checked with bioHasTell), never name the joke and never name Rye. The tell
// is Divine Union's alone: any other lane's bio must carry nothing of Divine
// Union (the tell or a piece of it, a character's name, the show's name),
// because the lanes never cross.
import { bioHasTell, tellsIn } from "../../shared/absurdity.ts";
import { identityIn } from "../../shared/kayfabe.ts";
import type { Lane } from "../../shared/lanes.ts";

export type BioResult = { ok: boolean; line: string };

/** The tell's sentences ("11,111 lifetimes together.", "Field Adjacency from $111,111."), each looked for on its own. */
export function tellParts(tell: string): string[] {
  return (tell.match(/[^.!?]+[.!?]*/g) ?? []).map((s) => s.trim()).filter((s) => s !== "");
}

/** Divine Union's names, as they read: Brad Gardens is Rye's character (canon.md), the rest is the show. */
export const DIVINE_UNION_MARKS = ["Brad Gardens", "Divine Union", "Field Adjacency", "11,111 lifetimes"] as const;

/** Lowercase letters and digits only, so "#BradGardens", "brad_gardens" and "Brad  Gardens" read alike. */
const squash = (s: string): string => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const quoted = (xs: readonly string[]): string => xs.map((x) => `"${x}"`).join(", ");

/** What of Divine Union a text carries: the tell or a piece of it, and its names. */
export function divineUnionIn(text: string, tell: string): string[] {
  const flat = squash(text);
  const parts = tellParts(tell).filter((p) => squash(p) !== "" && flat.includes(squash(p)));
  const marks = DIVINE_UNION_MARKS.filter((m) => flat.includes(squash(m)) && !parts.some((p) => squash(p).includes(squash(m))));
  return [...parts, ...marks];
}

/** The answer to /bio for a lane's account. */
export function checkBio(lane: Pick<Lane, "label" | "kayfabe">, bio: string, tell: string): BioResult {
  const text = bio.trim();
  if (text === "") return { ok: false, line: `Paste the bio after /bio. For ${lane.label}: /bio ${lane.kayfabe ? "du" : "civics"} <bio>` };
  if (!lane.kayfabe) {
    const found = divineUnionIn(text, tell);
    if (found.length) return { ok: false, line: `Take out ${quoted(found)}: nothing from Divine Union goes in a ${lane.label} bio.` };
    return { ok: true, line: `Bio OK for ${lane.label}: nothing from Divine Union in it.` };
  }
  const problems: string[] = [];
  if (!bioHasTell(text, tell)) {
    const missing = tellParts(tell).filter((p) => !bioHasTell(text, p));
    problems.push(missing.length ? `missing ${quoted(missing)}` : `the tell is split up; paste it as one line: "${tell}"`);
  }
  const tells = tellsIn(text);
  if (tells.length) problems.push(`it names the joke (${quoted(tells)})`);
  const who = identityIn(text);
  if (who.length) problems.push(`it names Rye (${quoted(who)}); he is Brad Gardens here`);
  if (problems.length) return { ok: false, line: `Bio not ready: ${problems.join("; ")}.` };
  return { ok: true, line: "Bio OK: it carries the tell." };
}
