// What a source file is, as ffprobe tells it (WP 1.3): the picture as
// displayed, HDR and how, frame rate and whether it varies, the sound, and
// when and on what it was recorded. Normalize records this in
// source_media.probe; the cut renderer (stations/04-cut/ffmpeg.ts) shares
// isHdr from here.

export type HdrKind = "hlg" | "pq" | null;

export type MediaProbe = {
  durationSec: number;
  /** As displayed: a quarter-turn rotation swaps them. */
  width: number;
  height: number;
  /** The display rotation in degrees, as stored (90, -90, 180), or 0. */
  rotation: number;
  videoCodec: string;
  profile: string | null;
  pixFmt: string | null;
  bitDepth: number | null;
  transfer: string | null;
  primaries: string | null;
  /** Full ("pc": yuvj420p, or tagged full) or limited ("tv") range; null when the file doesn't say (treated as limited). */
  range: "pc" | "tv" | null;
  hdr: HdrKind;
  /** Has a Dolby Vision configuration record: profile 8.4 is treated as its HLG base. */
  dolbyVision: boolean;
  /** The average rate, and the stream's base rate; they differ on variable frame rate files. */
  fps: number;
  baseFps: number;
  vfr: boolean;
  audio: { codec: string; channels: number | null; layout: string | null; sampleRate: number | null } | null;
  /** Every audio stream (an iPhone adds a spatial audio track after the first). */
  audioStreams: number;
  /** ISO time the recording started, when the file says. */
  recordedAt: string | null;
  make: string | null;
  model: string | null;
  /** "Apple iPhone 16 Pro", or "unknown camera". */
  camera: string;
};

type Stream = {
  codec_type?: string;
  codec_name?: string;
  codec_tag_string?: string;
  profile?: string;
  pix_fmt?: string;
  bits_per_raw_sample?: string;
  channels?: number;
  channel_layout?: string;
  sample_rate?: string;
  width?: number;
  height?: number;
  sample_aspect_ratio?: string;
  avg_frame_rate?: string;
  r_frame_rate?: string;
  duration?: string;
  color_transfer?: string;
  color_primaries?: string;
  color_range?: string;
  tags?: Record<string, string>;
  side_data_list?: { side_data_type?: string; rotation?: number | string }[];
  disposition?: { attached_pic?: number };
};
export type ProbeJson = { streams?: Stream[]; format?: { duration?: string; tags?: Record<string, string> } };

/** PQ (HDR10, Dolby Vision 5) or HLG (iPhone, Dolby Vision 8.4), or the BT.2020 gamut that comes with them. */
export function isHdr(v: { color_transfer?: string; color_primaries?: string }): boolean {
  return v.color_transfer === "smpte2084" || v.color_transfer === "arib-std-b67" || v.color_primaries === "bt2020";
}

export function hdrKind(v: { color_transfer?: string; color_primaries?: string }): HdrKind {
  if (v.color_transfer === "arib-std-b67") return "hlg";
  if (v.color_transfer === "smpte2084") return "pq";
  // BT.2020 with no transfer named: treat as HLG, the phone default.
  return v.color_primaries === "bt2020" ? "hlg" : null;
}

const ratio = (s: string | undefined): number => {
  const m = /^(-?\d+(?:\.\d+)?)[:/](\d+(?:\.\d+)?)$/.exec(s ?? "");
  if (!m) return Number(s) || 0;
  return Number(m[2]) ? Number(m[1]) / Number(m[2]) : 0;
};

const num = (s: string | number | undefined): number | null => {
  const n = Number(s);
  return s === undefined || s === "N/A" || !Number.isFinite(n) ? null : n;
};

function tag(tags: Record<string, string> | undefined, ...names: string[]): string | null {
  if (!tags) return null;
  const lower = new Map(Object.entries(tags).map(([k, v]) => [k.toLowerCase(), v]));
  for (const n of names) {
    const v = lower.get(n.toLowerCase());
    if (v && v.trim()) return v.trim();
  }
  return null;
}

/** An Apple creation date carries the local zone ("2026-11-12T08:02:11-0800"); creation_time is UTC. */
function isoTime(s: string | null): string | null {
  if (!s) return null;
  const fixed = s.replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
  const d = new Date(fixed);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** A color tag, or null when the file says nothing ("unknown", "unspecified"). */
const tagged = (s: string | undefined): string | null => (s && !["unknown", "unspecified", "reserved"].includes(s) ? s : null);

export function parseMediaProbe(json: ProbeJson): MediaProbe {
  const streams = json.streams ?? [];
  const v = streams.find((s) => s.codec_type === "video" && !s.disposition?.attached_pic);
  if (!v) throw new Error("the source has no video stream");
  const audios = streams.filter((s) => s.codec_type === "audio");
  const a = audios[0];
  let rotation = 0;
  for (const sd of v.side_data_list ?? []) if (sd.rotation !== undefined) rotation = Number(sd.rotation) || 0;
  if (!rotation && v.tags?.rotate !== undefined) rotation = Number(v.tags.rotate) || 0;
  const quarterTurn = Math.abs(Math.round(rotation / 90)) % 2 === 1;
  const sar = ratio(v.sample_aspect_ratio) || 1;
  const w = Math.round(Number(v.width ?? 0) * sar);
  const h = Number(v.height ?? 0);
  if (!(w > 0 && h > 0)) throw new Error("the source's video has no size");
  const fps = ratio(v.avg_frame_rate) || ratio(v.r_frame_rate) || 30;
  const baseFps = ratio(v.r_frame_rate) || fps;
  const ftags = json.format?.tags;
  const make = tag(ftags, "com.apple.quicktime.make", "make", "com.android.manufacturer") ?? tag(v.tags, "make");
  const model = tag(ftags, "com.apple.quicktime.model", "model", "com.android.model") ?? tag(v.tags, "model");
  const bits = num(v.bits_per_raw_sample) ?? (/(1[02])le$/.exec(v.pix_fmt ?? "") ? Number(/(1[02])le$/.exec(v.pix_fmt ?? "")?.[1]) : v.pix_fmt ? 8 : null);
  const layout = a?.channel_layout && a.channel_layout !== "unknown" ? a.channel_layout : null;
  return {
    durationSec: num(json.format?.duration) ?? num(v.duration) ?? 0,
    width: quarterTurn ? h : w,
    height: quarterTurn ? w : h,
    rotation,
    videoCodec: v.codec_name ?? v.codec_tag_string ?? "unknown",
    profile: v.profile ?? null,
    pixFmt: v.pix_fmt ?? null,
    bitDepth: bits,
    transfer: tagged(v.color_transfer),
    primaries: tagged(v.color_primaries),
    range: v.color_range === "pc" || /^yuvj/.test(v.pix_fmt ?? "") ? "pc" : v.color_range === "tv" ? "tv" : null,
    hdr: hdrKind(v),
    dolbyVision: (v.side_data_list ?? []).some((sd) => /dovi|dolby vision/i.test(sd.side_data_type ?? "")),
    fps,
    baseFps,
    vfr: Math.abs(baseFps - fps) / Math.max(baseFps, 1) > 0.0005,
    audio: a
      ? { codec: a.codec_name ?? a.codec_tag_string ?? "unknown", channels: num(a.channels), layout, sampleRate: num(a.sample_rate) }
      : null,
    audioStreams: audios.length,
    recordedAt: isoTime(tag(ftags, "com.apple.quicktime.creationdate")) ?? isoTime(tag(ftags, "creation_time") ?? tag(v.tags, "creation_time")),
    make,
    model,
    camera: cameraName(make, model),
  };
}

/** "Apple iPhone 16 Pro": the make once, then the model. */
export function cameraName(make: string | null, model: string | null): string {
  if (!make && !model) return "unknown camera";
  if (!make) return model as string;
  if (!model) return make;
  return model.toLowerCase().startsWith(make.toLowerCase()) ? model : `${make} ${model}`;
}

/** The size that fits inside `short` px on the short edge (never upscaled), both even. */
export function fitShortEdge(width: number, height: number, short: number): { width: number; height: number } {
  const scale = Math.min(1, short / Math.min(width, height));
  const even = (x: number) => Math.max(2, 2 * Math.round((x * scale) / 2));
  return { width: even(width), height: even(height) };
}

/** The size that fits inside `long` px on the long edge (never upscaled), both even. */
export function fitLongEdge(width: number, height: number, long: number): { width: number; height: number } {
  const scale = Math.min(1, long / Math.max(width, height));
  const even = (x: number) => Math.max(2, 2 * Math.round((x * scale) / 2));
  return { width: even(width), height: even(height) };
}
