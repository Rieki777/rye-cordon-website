// The variant matrix (WP 1.5): one EDL version and the platform profiles
// (1.6a) give every render a piece needs. A variant is (aspect, length id,
// hook id) plus what it draws: the version's on-screen text and ending,
// burned captions or none, and the loudness target. Versions that draw the
// same thing share one render (TikTok, Reels and Shorts on 9x16-full-h1 when
// they agree); a recaption_of version takes the render of the platform it
// names and never renders itself. Hook variants other than a version's own
// render only on the primary aspect, the master's, so Rye can pick one;
// other aspects use the first hook until he does. Pure: no media, no db.
import { createHash } from "node:crypto";
import { timeline, timelineDuration, type Edl, type Ending, type Version } from "../../shared/edl.ts";
import { PROFILES, SAFE_ZONES, type Aspect, type PlatformId, type SafeZone } from "../../shared/platforms.ts";

export type VariantRole = "master" | "variant";

export type VariantSpec = {
  /** 9x16-full-h1, or 9x16-full-h1-tiktok when two overlays share one cut. */
  key: string;
  aspect: Aspect;
  length: string;
  hook: string;
  role: VariantRole;
  /** The platform versions this render serves, recaptions included. Empty: an alternate hook for Rye to pick. */
  platforms: PlatformId[];
  /** The platforms that take it by re-captioning another's render. */
  recaptions: PlatformId[];
  width: number;
  height: number;
  fps: number;
  safe: SafeZone;
  /** Burn captions into the picture: some platform it serves shows none of its own (profile captions burned or burned_and_file). */
  burnCaptions: boolean;
  onscreenText: string | null;
  ending: { kind: Ending; text: string | null };
  loudness: { lufs: number; truePeakDb: number };
  /** The cut's length on the output timeline. */
  durationSec: number;
  /** Platform limits this variant breaks (its length over a platform's maximum): QC shows them. */
  warnings: string[];
};

export type Matrix = { master: VariantSpec; variants: VariantSpec[]; all: VariantSpec[] };

export const aspectSlug = (a: Aspect): string => a.replace(":", "x");
/** A hook or length id as it goes in a variant key: letters, digits, - and _ only, at most 16. */
export const keyPart = (id: string): string => id.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 16) || "_";

/** What a render draws besides the cut: two versions with the same signature share a render. */
type Signature = { onscreenText: string | null; ending: { kind: Ending; text: string | null }; burn: boolean; lufs: number; tp: number };
const signatureOf = (s: Signature): string => JSON.stringify([s.onscreenText, s.ending.kind, s.ending.text, s.burn, s.lufs, s.tp]);

const burns = (p: PlatformId, edl: Pick<Edl, "captions">): boolean => edl.captions.mode !== "none" && PROFILES[p].captions !== "file";

function sigOfVersion(v: Version, edl: Pick<Edl, "captions">): Signature {
  const prof = PROFILES[v.platform];
  return { onscreenText: v.onscreen_text, ending: v.ending, burn: burns(v.platform, edl), lufs: prof.loudness.lufs, tp: prof.loudness.truePeakDb };
}

/**
 * The matrix of one EDL version: the master (the first version's variant,
 * the primary platform) and the rest, in version order, then the
 * alternate hooks on the primary aspect.
 */
export function variantMatrix(edl: Pick<Edl, "segments" | "variants" | "versions" | "captions" | "fps">): Matrix {
  const firstHook = edl.variants.hooks[0]!.id;
  const primary = edl.versions[0]!;
  const primaryAspect = primary.aspect;
  type Group = { aspect: Aspect; length: string; hook: string; sig: Signature; platforms: PlatformId[]; recaptions: PlatformId[]; order: number };
  const groups: Group[] = [];
  const byPlatform = new Map<PlatformId, Group>();
  const own = edl.versions.filter((v) => v.recaption_of === null || !edl.versions.some((o) => o.platform === v.recaption_of && o.recaption_of === null));
  own.forEach((v, i) => {
    const hook = v.aspect === primaryAspect ? v.hook : firstHook;
    const sig = sigOfVersion(v, edl);
    let g = groups.find((x) => x.aspect === v.aspect && x.length === v.length && x.hook === hook && signatureOf(x.sig) === signatureOf(sig));
    if (!g) {
      g = { aspect: v.aspect, length: v.length, hook, sig, platforms: [], recaptions: [], order: i };
      groups.push(g);
    }
    g.platforms.push(v.platform);
    byPlatform.set(v.platform, g);
  });
  for (const v of edl.versions) {
    if (byPlatform.has(v.platform) || v.recaption_of === null) continue;
    const g = byPlatform.get(v.recaption_of);
    if (!g) continue;
    g.platforms.push(v.platform);
    g.recaptions.push(v.platform);
    byPlatform.set(v.platform, g);
  }
  // Alternate hooks: on the master's aspect and length, every hook no version renders there.
  const masterGroup = byPlatform.get(primary.platform)!;
  for (const h of edl.variants.hooks) {
    if (groups.some((g) => g.aspect === primaryAspect && g.length === masterGroup.length && g.hook === h.id)) continue;
    groups.push({ aspect: primaryAspect, length: masterGroup.length, hook: h.id, sig: masterGroup.sig, platforms: [], recaptions: [], order: groups.length });
  }
  // Ids are checked by the EDL schema; the key is made safe for storage keys whatever comes in.
  const base = (g: Group) => `${aspectSlug(g.aspect)}-${keyPart(g.length)}-${keyPart(g.hook)}`;
  const clash = (g: Group) => groups.filter((x) => base(x) === base(g)).length > 1;
  const specs = groups.map((g): VariantSpec => {
    const size = SAFE_ZONES[g.aspect];
    const durationSec = timelineDuration(timeline(edl, { length: g.length, hook: g.hook }));
    const warnings = g.platforms
      .filter((p) => durationSec > PROFILES[p].durationSec.max)
      .map((p) => `${durationSec.toFixed(1)} s is over ${PROFILES[p].label}'s ${PROFILES[p].durationSec.max} s`);
    return {
      key: clash(g) ? `${base(g)}-${g.platforms[0] ?? `alt${g.order}`}` : base(g),
      aspect: g.aspect,
      length: g.length,
      hook: g.hook,
      role: g === masterGroup ? "master" : "variant",
      platforms: g.platforms,
      recaptions: g.recaptions,
      width: size.width,
      height: size.height,
      fps: edl.fps,
      safe: size.zone,
      burnCaptions: g.sig.burn,
      onscreenText: g.sig.onscreenText,
      ending: g.sig.ending,
      loudness: { lufs: g.sig.lufs, truePeakDb: g.sig.tp },
      durationSec,
      warnings,
    };
  });
  const master = specs.find((s) => s.role === "master")!;
  return { master, variants: specs.filter((s) => s !== master), all: specs };
}

/** The variant a platform's version is posted from (1.6 and 1.7 look it up this way). */
export function variantFor(matrix: Matrix, platform: PlatformId): VariantSpec | null {
  return matrix.all.find((v) => v.platforms.includes(platform)) ?? null;
}

/** A short stable hash of JSON-able data, sorted keys. */
export function stableHash(value: unknown): string {
  const stable = (v: unknown): string => {
    if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
    if (v && typeof v === "object")
      return `{${Object.keys(v)
        .sort()
        .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
        .map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`)
        .join(",")}}`;
    return JSON.stringify(v);
  };
  return createHash("sha256").update(stable(value)).digest("hex");
}
