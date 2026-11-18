// What the renderer reads from a lane's brand kit (WP 1.5). WP 1.4 owns the
// kits (shared/brand.ts, docs/lanes/<lane>/brand.json); this is the part of
// that shape the renderer needs, typed structurally so 1.4's BrandKit fits
// it as is. Until 1.4 merges, each lane's template folder carries a copy of
// its brand.json (templates/<lane>/kit.json) and TemplateKits reads it. A new
// look is a new kit and a new style.css, never code.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { BeatKind } from "../../../shared/edl.ts";
import type { LaneId } from "../../../shared/lanes.ts";
import { SAFE_ZONES, type Aspect, type SafeZone } from "../../../shared/platforms.ts";

/** A box as fractions of the frame's width and height. */
export type KitBox = { x: number; y: number; w: number; h: number };
export type KitLayout = { caption: KitBox; caption_px: number; beats: Partial<Record<BeatKind, { box: KitBox; px: number }>> };

export type RenderKit = {
  lane: LaneId;
  /** divine-union@1-draft: stamped into every render's recipe hash. */
  ref: string;
  fonts: readonly { id: string; family: string; file: string; role: string }[];
  colors: Record<string, string>;
  captions: { font: string; style: "calm" | "plain"; emphasis: "italic" | "none" };
  layouts: { default: KitLayout } & Record<string, KitLayout>;
  safe_box: Partial<Record<Aspect, SafeZone>>;
  grade: { name: string; strength: number; grain: number };
  shot_hold_ceiling_sec: number;
  disclosure_line: string | null;
  end_card: { text: string | null };
};

export interface RenderKits {
  kitFor(lane: LaneId, series: string | null): Promise<RenderKit>;
}

export const GRAPHICS_DIR = path.dirname(fileURLToPath(import.meta.url));
export const TEMPLATES_DIR = path.join(GRAPHICS_DIR, "templates");
/** The project's root (fonts live under assets/fonts/, as the kits name them). */
export const PROJECT_DIR = path.resolve(GRAPHICS_DIR, "..", "..", "..");

/** The lane kits the template folders carry (1.4's brand.json, copied); series overrides are applied over the lane's. */
export class TemplateKits implements RenderKits {
  private readonly cache = new Map<LaneId, Promise<Record<string, unknown>>>();

  async kitFor(lane: LaneId, series: string | null): Promise<RenderKit> {
    let p = this.cache.get(lane);
    if (!p) {
      p = readFile(path.join(TEMPLATES_DIR, lane, "kit.json"), "utf8").then((s) => JSON.parse(s) as Record<string, unknown>);
      this.cache.set(lane, p);
      p.catch(() => this.cache.delete(lane));
    }
    const file = (await p) as Record<string, unknown> & { version: number; status: string; series?: Record<string, Record<string, unknown>> };
    const over = series ? (file.series?.[series] ?? {}) : {};
    const tag = series ? `+${series.toLowerCase().replace(/\s+/g, "-")}` : "";
    return { ...(file as unknown as RenderKit), ...(over as Partial<RenderKit>), lane, ref: `${lane}${tag}@${file.version}${file.status === "draft" ? "-draft" : ""}` };
  }
}

/** The safe zone text keeps inside for one aspect: the profile's, narrowed (never widened) by the kit. */
export function kitSafeZone(kit: Pick<RenderKit, "safe_box">, aspect: Aspect): SafeZone {
  const base = SAFE_ZONES[aspect].zone;
  const own = kit.safe_box[aspect];
  if (!own) return base;
  return { top: Math.max(base.top, own.top), bottom: Math.max(base.bottom, own.bottom), left: Math.max(base.left, own.left), right: Math.max(base.right, own.right) };
}

export const kitLayout = (kit: Pick<RenderKit, "layouts">, aspect: Aspect): KitLayout => kit.layouts[aspect] ?? kit.layouts.default;

/** A kit font's file on disk, or null when the kit names one the project doesn't vendor. */
export function fontFile(kit: Pick<RenderKit, "fonts">, id: string): { family: string; path: string } | null {
  const f = kit.fonts.find((x) => x.id === id);
  return f ? { family: f.family, path: path.join(PROJECT_DIR, f.file) } : null;
}
