// The Divine Union look swap (upgrades v2, item 8): round 2's three
// directions (C, D, E in docs/plans/2026-11-17-divine-union-visual-brief.md)
// as data in docs/lanes/divine-union/launch/looks.json. Rye picks one and
// `pnpm look:swap C` writes it into brand.json and the lane's style.css.
// The kit stays DRAFT until Rye approves it (status: "approved", by hand).
// docs/lanes/divine-union/launch/look-swap.md says which fields change.
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { BrandKitFile, kitErrors } from "./brand.ts";

export const LOOK_IDS = ["C", "D", "E"] as const;
export type LookId = (typeof LOOK_IDS)[number];

/** The brand.json fields a look swap writes. Everything else in the kit stays as it is. */
export const LOOK_FIELDS = ["direction", "fonts", "colors", "captions.font", "captions.emphasis", "grade", "assets", "version", "status"] as const;

const Hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/);

export const LookPreset = z.object({
  label: z.string().min(1),
  direction: z.string().min(1),
  fonts: BrandKitFile.shape.fonts,
  colors: z.record(z.string(), Hex),
  captions: z.object({ font: z.string().min(1), emphasis: z.enum(["italic", "none"]) }),
  grade: BrandKitFile.shape.grade,
});
export type LookPreset = z.infer<typeof LookPreset>;

export const LooksFile = z.object({
  schema: z.literal("looks/1"),
  lane: z.literal("divine-union"),
  source: z.string(),
  looks: z.object({ C: LookPreset, D: LookPreset, E: LookPreset }),
});
export type LooksFile = z.infer<typeof LooksFile>;

export const isLookId = (s: string): s is LookId => (LOOK_IDS as readonly string[]).includes(s);

/**
 * The kit with the look applied: its direction, fonts (and their font
 * assets), colors, caption font and emphasis, and grade; version up by one;
 * status back to draft. Throws when the result isn't a sound kit.
 */
export function applyLook(kit: BrandKitFile, look: LookPreset): BrandKitFile {
  const fontAssets = look.fonts.map((f) => ({ id: f.id, kind: "font" as const, license: "OFL" as const, ai_generated: false, commercial_rights: false }));
  const next = {
    ...structuredClone(kit),
    direction: look.direction,
    fonts: structuredClone(look.fonts),
    colors: { ...look.colors },
    captions: { ...kit.captions, font: look.captions.font, emphasis: look.captions.emphasis },
    grade: { ...look.grade },
    assets: [...fontAssets, ...kit.assets.filter((a) => a.kind !== "font")],
    version: kit.version + 1,
    status: "draft" as const,
  };
  const parsed = BrandKitFile.safeParse(next);
  if (!parsed.success) throw new Error(`The look doesn't make a valid kit: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  const errors = kitErrors(parsed.data);
  if (errors.length) throw new Error(`The look doesn't make a sound kit: ${errors.join("; ")}`);
  return parsed.data;
}

/** The look's font files that aren't in the project yet (under assets/fonts/, from github.com/google/fonts with their licenses). */
export function missingFonts(look: LookPreset, projectDir: string): string[] {
  return look.fonts.filter((f) => !existsSync(path.join(projectDir, f.file))).map((f) => f.file);
}

const baseFamily = (family: string): string => family.replace(/\s+Italic$/i, "");
const display = (fonts: readonly { family: string; role: string }[]) => fonts.find((f) => f.role === "display");
const secondary = (fonts: readonly { family: string; role: string }[]) => fonts.find((f) => f.role !== "display");

const rgb = (hex: string): string => {
  const n = Number.parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
};

/**
 * The lane's style.css with the look's families and colors in place of the
 * kit's: the display family, the first other family, each `--color: #hex`
 * the look names, and its `--color-2: rgba(...)` tint (alpha kept). The
 * opening comment says which look it is.
 */
export function restyleCss(css: string, from: Pick<BrandKitFile, "fonts">, look: LookPreset): string {
  let out = css.replace(/^\s*\/\*[\s\S]*?\*\//, `/* Divine Union, ${look.direction}. Written by pnpm look:swap from launch/looks.json; DRAFT until Rye approves. */`);
  const pairs: [string | undefined, string | undefined][] = [
    [display(from.fonts)?.family, display(look.fonts)?.family],
    [secondary(from.fonts)?.family, secondary(look.fonts)?.family],
  ];
  for (const [a, b] of pairs) {
    if (!a || !b) continue;
    out = out.replaceAll(`"${baseFamily(a)}"`, () => `"${baseFamily(b)}"`);
  }
  for (const [key, hex] of Object.entries(look.colors)) {
    const name = key.replace(/_/g, "-");
    out = out
      .replace(new RegExp(`(--${name}:\\s*)#[0-9A-Fa-f]{6}`, "g"), (_m, pre: string) => `${pre}${hex}`)
      .replace(new RegExp(`(--${name}-2:\\s*rgba\\()\\s*\\d+\\s*,\\s*\\d+\\s*,\\s*\\d+\\s*,(\\s*[\\d.]+\\))`, "g"), (_m, pre: string, alpha: string) => `${pre}${rgb(hex)},${alpha}`);
  }
  return out;
}

export type SwapPaths = {
  /** The project root: font files are named relative to it. */
  projectDir: string;
  /** docs/lanes/divine-union: brand.json and launch/looks.json. */
  laneDir: string;
  /** stations/14-render/graphics/templates/divine-union/style.css. */
  styleCss: string;
};

export type SwapResult =
  | { ok: true; look: LookId; label: string; version: number; wrote: boolean; changed: string[] }
  | { ok: false; look: LookId; reason: string };

/** The fields of the kit that differ after the swap, as LOOK_FIELDS names them. */
function changedFields(before: BrandKitFile, after: BrandKitFile): string[] {
  const at = (k: BrandKitFile, f: string): unknown => f.split(".").reduce<unknown>((o, p) => (o as Record<string, unknown>)[p], k);
  return LOOK_FIELDS.filter((f) => JSON.stringify(at(before, f)) !== JSON.stringify(at(after, f)));
}

/**
 * The swap in one step: reads looks.json and brand.json, applies the look,
 * and writes brand.json and style.css. Refuses, writing nothing, while a
 * font the look names isn't vendored yet. dryRun: checks and reports only.
 */
export async function swapLook(paths: SwapPaths, id: LookId, opts: { dryRun?: boolean } = {}): Promise<SwapResult> {
  const looks = LooksFile.parse(JSON.parse(await readFile(path.join(paths.laneDir, "launch", "looks.json"), "utf8")));
  const look = looks.looks[id];
  const brandPath = path.join(paths.laneDir, "brand.json");
  const kit = BrandKitFile.parse(JSON.parse(await readFile(brandPath, "utf8")));
  const missing = missingFonts(look, paths.projectDir);
  if (missing.length) return { ok: false, look: id, reason: `Add these font files first (OFL, from github.com/google/fonts, with their license files): ${missing.join(", ")}` };
  const next = applyLook(kit, look);
  const css = restyleCss(await readFile(paths.styleCss, "utf8"), kit, look);
  const changed = changedFields(kit, next);
  if (!opts.dryRun) {
    await writeFile(brandPath, `${JSON.stringify(next, null, 2)}\n`, "utf8");
    await writeFile(paths.styleCss, css, "utf8");
  }
  return { ok: true, look: id, label: look.label, version: next.version, wrote: !opts.dryRun, changed };
}
