// To SDR BT.709 limited range at a size, from what the probe says the source
// is (WP 1.3), shared by normalize, the mezzanine and enhance's picture.
// - HDR: zscale with the input's transfer, primaries, matrix and range given
//   outright (tin, pin, min, rin) rather than trusted from the frame tags, so
//   a BT.2020 file with no transfer tag still tone-maps (as HLG, the phone
//   default) instead of failing with "no path between colorspaces". The
//   output side names 2020 too, for the same reason. Then the mobius curve
//   the cut renderer uses.
// - SDR: scale with out_range=tv, and in_range=pc for a full-range source
//   (yuvj420p, or color_range pc), so full-range levels are converted, not
//   relabeled (which would crush blacks and clip whites).
// All of it is in 5.1: zscale's tin, pin, min, rin, t, p, m, r, npl, w, h, f;
// scale's in_range and out_range.
import type { MediaProbe } from "../../shared/media.ts";

export type Size = { width: number; height: number };

const ZTRANSFER: Record<"hlg" | "pq", string> = { hlg: "arib-std-b67", pq: "smpte2084" };

export function hdrChain(probe: Pick<MediaProbe, "hdr" | "range">, size: Size | null): string {
  const t = ZTRANSFER[probe.hdr ?? "hlg"];
  const resize = size ? `w=${size.width}:h=${size.height}:f=spline36:` : "";
  const rin = probe.range === "pc" ? "full" : "limited";
  return (
    `zscale=${resize}tin=${t}:pin=2020:min=2020_ncl:rin=${rin}:t=linear:p=2020:m=2020_ncl:npl=100,format=gbrpf32le,zscale=p=bt709,` +
    "tonemap=tonemap=mobius:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p"
  );
}

export function sdrScale(probe: Pick<MediaProbe, "range">, size: Size, flags: "bicubic" | "lanczos" | "area" = "bicubic"): string {
  const inRange = probe.range === "pc" ? ":in_range=pc" : "";
  return `scale=w=${size.width}:h=${size.height}:flags=${flags}${inRange}:out_range=tv,format=yuv420p`;
}

/** The chain to SDR at `size`: tone-mapped when HDR and zscale is there, else scaled. */
export function sdrChain(
  probe: Pick<MediaProbe, "hdr" | "range">,
  size: Size,
  filters: ReadonlySet<string>,
  flags: "bicubic" | "lanczos" = "bicubic",
): { chain: string; toneMapped: boolean } {
  if (probe.hdr && filters.has("zscale") && filters.has("tonemap")) return { chain: `${hdrChain(probe, size)},setsar=1`, toneMapped: true };
  return { chain: `${sdrScale(probe, size, flags)},setsar=1`, toneMapped: false };
}

/**
 * A time limit that scales with the work: seconds of source times its
 * pixels against 1080p, at `secPerHdSec` seconds of wall time per second of
 * 1080p (HDR costs about 3x), plus a floor. A render past it is a real
 * problem, not a slow machine, and is not retried (see app/media-jobs.ts).
 */
export function mediaLimitMs(durationSec: number, size: Size, opts: { secPerHdSec?: number; hdr?: boolean; floorMs?: number } = {}): number {
  const hd = (size.width * size.height) / (1920 * 1080);
  const per = (opts.secPerHdSec ?? 2) * (opts.hdr ? 3 : 1);
  return Math.round((opts.floorMs ?? 5 * 60_000) + Math.max(0, durationSec) * Math.max(0.1, hd) * per * 1000);
}

/** ffmpeg's message for a run past its limit (runProcess), which retrying would only repeat. */
export const isMediaTimeout = (err: unknown): boolean => err instanceof Error && /ran past the .* limit and was killed/.test(err.message);
