// What the renderer reads from a lane's brand kit (WP 1.5). WP 1.4 owns the
// kits: shared/brand.ts, read from docs/lanes/<lane>/brand.json through
// BrandKits. A new look is a new brand.json (and the lane's style.css), never
// code. This file only names the folders and the fonts.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FileBrandKits, layoutFor, safeZoneFor, type BrandKit, type BrandKits } from "../../../shared/brand.ts";
import { REPO_DOCS_DIR } from "../../../shared/config.ts";

export type RenderKit = BrandKit;
export type RenderKits = BrandKits;
export type KitBox = { x: number; y: number; w: number; h: number };

export const GRAPHICS_DIR = path.dirname(fileURLToPath(import.meta.url));
export const TEMPLATES_DIR = path.join(GRAPHICS_DIR, "templates");
/** The project's root (fonts live under assets/fonts/, as the kits name them). */
export const PROJECT_DIR = path.resolve(GRAPHICS_DIR, "..", "..", "..");

/** The app's kits: each lane's docs/lanes/<lane>/brand.json (1.4). */
export const defaultKits = (docsDir = REPO_DOCS_DIR): BrandKits => new FileBrandKits(docsDir);

export const kitSafeZone = safeZoneFor;
export const kitLayout = layoutFor;

/** A kit font's file on disk, or null when the kit names one the project doesn't vendor. */
export function fontFile(kit: Pick<RenderKit, "fonts">, id: string): { family: string; path: string } | null {
  const f = kit.fonts.find((x) => x.id === id);
  return f ? { family: f.family, path: path.join(PROJECT_DIR, f.file) } : null;
}

const fileHashes = new Map<string, string>();
/** SHA-256 of a file (first 16 hex), or "missing". Cached per process. */
export function fileHash(file: string): string {
  let h = fileHashes.get(file);
  if (!h) {
    h = existsSync(file) ? createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 16) : "missing";
    fileHashes.set(file, h);
  }
  return h;
}

/**
 * Everything about the look a render depends on: the kit's resolved values
 * (grade, colors, fonts, captions, layouts, safe boxes, end card,
 * disclosure, shot ceiling) and the bytes of every font file it names. A
 * change to any of them is a new content address.
 */
export function lookOf(kit: RenderKit): Record<string, unknown> {
  return {
    ref: kit.ref,
    grade: kit.grade,
    colors: kit.colors,
    captions: kit.captions,
    layouts: kit.layouts,
    safe_box: kit.safe_box,
    end_card: kit.end_card,
    disclosure_line: kit.disclosure_line,
    shot_hold_ceiling_sec: kit.shot_hold_ceiling_sec,
    fonts: kit.fonts.map((f) => ({ id: f.id, family: f.family, file: f.file, sha: fileHash(path.join(PROJECT_DIR, f.file)) })),
  };
}
