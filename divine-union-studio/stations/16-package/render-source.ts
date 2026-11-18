// What packaging reads from a render (WP 1.6b), and what makes its covers.
// 1.5 (stations/14-render) is not merged; this is the whole seam. The 1.5
// merge writes one PackageRenderSource over its renders table and sets
// Deps.packageRenders, and sets Deps.covers to hyperframesCovers(new
// HyperframesCli()) (stations/16-package/cover.ts); nothing else changes.
// Without a source the package step passes through, as 1.8's QC steps do.
import type { Cue } from "../../shared/edl.ts";
import type { PlatformId } from "../../shared/platforms.ts";

/** One finished render of a piece's EDL version, as packaging needs it (1.5's renders row, done). */
export type PackageRender = {
  id: string;
  role: "master" | "variant";
  edlVersion: number;
  /** The platform versions it serves, recaptions included (renders.platforms). */
  platforms: readonly PlatformId[];
  /** The version pick it was cut with (renders.hook_id, renders.length_id). */
  hookId: string;
  lengthId: string;
  /** final/{orderId}/{pieceId}/{variantKey}-e{v}-r{n}.mp4 */
  finalKey: string;
  /** review/.../cues.json: `{ schema: "cues/1", fps, cues }` (renders.cues_key). */
  cuesKey: string | null;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
};

/** A still of the master at a time, with what cover scoring needs. Boxes are 0..1 of the frame. */
export type CoverFrame = {
  timeSec: number;
  /** The still in R2 (a JPEG at the render's size). */
  key: string;
  /** Variance of the Laplacian on the luma, normalized so 1 is sharp (about 400 raw at 1080p). */
  sharpness: number;
  /** The largest face, or null. */
  face: { x: number; y: number; w: number; h: number } | null;
};

export interface PackageRenderSource {
  /** The piece's done renders of this EDL version (master first). */
  rendersOf(pieceId: string, edlVersion: number): Promise<PackageRender[]>;
  /** A render's caption cues on its own output timeline. */
  cuesOf(render: PackageRender): Promise<Cue[]>;
  /** Stills of a render at these times, each scored (ffmpeg and the face model on the render role). */
  framesAt(render: PackageRender, times: readonly number[], signal?: AbortSignal): Promise<CoverFrame[]>;
}

/** What a cover shows: the still behind, the title, the face box to keep inside the safe area. */
export type CoverInput = {
  lane: string;
  /** "cover" is 1080x1920 (the Instagram grid's 1080x1440 inside); "thumb" is 1280x720. */
  kind: "cover" | "thumb";
  width: number;
  height: number;
  /** The background still, as bytes (JPEG). */
  still: Buffer;
  title: string;
  face: CoverFrame["face"];
};

export interface CoverRenderer {
  /** One cover image (PNG bytes). */
  renderCover(input: CoverInput, signal?: AbortSignal): Promise<Buffer>;
}
