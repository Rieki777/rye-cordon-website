// FCPXML for DaVinci Resolve's File > Import > Timeline (stations/18-resolve).
// Version 1.9: the oldest that carries media as <media-rep>, imported by
// Resolve since 17.4 (Blackmagic's forum, 2021: 1.9 imports where 1.10 did
// not yet); Resolve 18 to 20 import it too. docs/plans/wp-resolve-export.md.
//
// The picture is the primary storyline (V1), each clip on whole frames. The
// voice (lane -1) and the bed (lane -2) are clips connected to the picture
// clip they start under, timed on 48 kHz samples. Fills have no clip in
// FCPXML (an empty storyline is the import most likely to fail); each is a
// marker as long as the fill, named FILL. Every marker sits on the picture
// clip under it, in that clip's own time, as FCPXML wants.
//
// Media paths are relative (media/s1-picture.mp4), so the bundle works
// wherever it is unzipped. If Resolve asks, the media is in the media folder.
import type { ExportClip, ExportItem, ExportMarker, ExportTimeline, FrameRate, MediaFile } from "./timeline.ts";

export const FCPXML_VERSION = "1.9";
const AUDIO_RATE = 48_000;

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/** A rational time: "0s", "3s", "1001/30000s". */
export function rational(num: number, den: number): string {
  if (num === 0) return "0s";
  const g = gcd(Math.abs(num), den);
  const n = num / g;
  const d = den / g;
  return d === 1 ? `${n}s` : `${n}/${d}s`;
}

/** frames as a time at this rate. */
export const frameTime = (frames: number, rate: FrameRate): string => rational(frames * rate.num, rate.den);
/** Seconds on the nearest whole frame. */
export const framesOf = (sec: number, rate: FrameRate): number => Math.round((sec * rate.den) / rate.num);
/** Seconds on the nearest 48 kHz sample. */
export const sampleTime = (sec: number): string => rational(Math.round(sec * AUDIO_RATE), AUDIO_RATE);

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/\r?\n/g, " ");

const clipsOf = (items: readonly ExportItem[]): ExportClip[] => items.filter((i): i is ExportClip => i.kind === "clip").sort((a, b) => a.offset - b.offset);

/** A spine element: a picture clip, or a gap where the timeline has no picture. */
type SpineItem = { offset: number; duration: number; startFrames: number; clip: ExportClip | null };

/** V1 end to end, with a gap wherever it has no picture, so every frame of the sequence is in the spine. */
function spineOf(t: ExportTimeline, picture: readonly ExportClip[]): SpineItem[] {
  const out: SpineItem[] = [];
  let at = 0;
  for (const c of picture) {
    if (c.offset > at) out.push({ offset: at, duration: c.offset - at, startFrames: 0, clip: null });
    out.push({ offset: c.offset, duration: c.duration, startFrames: framesOf(c.sourceSec, t.rate), clip: c });
    at = c.offset + c.duration;
  }
  if (at < t.frames) out.push({ offset: at, duration: t.frames - at, startFrames: 0, clip: null });
  return out;
}

/** The spine element a frame falls in (the last one for the very end). */
const under = (spine: readonly SpineItem[], frame: number): SpineItem => spine.find((s) => frame >= s.offset && frame < s.offset + s.duration) ?? spine.at(-1)!;

/** The FCPXML document for one timeline. Assets are numbered after the format, r2 on. */
export function toFcpxml(t: ExportTimeline): string {
  const assetId = new Map<string, string>();
  t.media.forEach((m, i) => assetId.set(m.name, `r${i + 2}`));
  const picture = clipsOf(t.tracks.find((x) => x.kind === "video")?.items ?? []);
  const audio = t.tracks.filter((x) => x.kind === "audio");
  const spine = spineOf(t, picture);
  // What hangs off each spine element: connected sound and markers, in its own time.
  const children = new Map<SpineItem, string[]>(spine.map((s) => [s, []]));
  const local = (s: SpineItem, frame: number) => s.startFrames + (frame - s.offset);
  for (const m of t.markers) {
    const s = under(spine, m.at);
    children.get(s)!.push(markerXml(m, local(s, m.at), t.rate));
  }
  audio.forEach((track, i) => {
    const lane = -(i + 1);
    const role = track.name === "Music bed" ? "music" : "dialogue";
    for (const c of clipsOf(track.items)) {
      const s = under(spine, c.offset);
      children.get(s)!.push(connectedAudio(c, lane, role, local(s, c.offset), assetId, t.rate));
    }
  });
  const spineXml = spine.map((s) => {
    const kids = children.get(s)!;
    const inner = kids.length ? `\n${kids.map((k) => `              ${k}`).join("\n")}\n            ` : "";
    if (!s.clip) return `<gap name="Gap" offset="${frameTime(s.offset, t.rate)}" start="0s" duration="${frameTime(s.duration, t.rate)}">${inner}</gap>`;
    const c = s.clip;
    return `<asset-clip ref="${assetId.get(c.media)}" name="${esc(c.name)}" offset="${frameTime(c.offset, t.rate)}" start="${frameTime(s.startFrames, t.rate)}" duration="${frameTime(c.duration, t.rate)}" tcFormat="NDF">${inner}</asset-clip>`;
  });
  const fd = rational(t.rate.num, t.rate.den);
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<!DOCTYPE fcpxml>`,
    `<fcpxml version="${FCPXML_VERSION}">`,
    `  <resources>`,
    `    <format id="r1" name="FFVideoFormatRateUndefined" frameDuration="${fd}" width="${t.width}" height="${t.height}" colorSpace="1-1-1 (Rec. 709)"/>`,
    ...t.media.map((m) => `    ${assetXml(m, assetId.get(m.name)!, t.rate)}`),
    `  </resources>`,
    `  <library>`,
    `    <event name="${esc(t.name)}">`,
    `      <project name="${esc(t.name)}">`,
    `        <sequence format="r1" duration="${frameTime(t.frames, t.rate)}" tcStart="0s" tcFormat="NDF" audioLayout="stereo" audioRate="48k">`,
    `          <spine>`,
    ...spineXml.map((x) => `            ${x}`),
    `          </spine>`,
    `        </sequence>`,
    `      </project>`,
    `    </event>`,
    `  </library>`,
    `</fcpxml>`,
    ``,
  ].join("\n");
}

function assetXml(m: MediaFile, id: string, rate: FrameRate): string {
  // The picture's own sound stays out: the voice comes from its own files, as in the Studio's mix.
  const kind = m.hasVideo ? `hasVideo="1"` : `hasAudio="1" audioSources="1" audioChannels="2" audioRate="48000"`;
  const duration = m.hasVideo ? frameTime(Math.ceil((m.durationSec * rate.den) / rate.num), rate) : sampleTime(m.durationSec);
  return `<asset id="${id}" name="${esc(m.name.replace(/^media\//, ""))}" start="0s" duration="${duration}" ${kind}><media-rep kind="original-media" src="${esc(m.name)}"/></asset>`;
}

function connectedAudio(c: ExportClip, lane: number, role: string, offsetFrames: number, ids: ReadonlyMap<string, string>, rate: FrameRate): string {
  const volume = c.gainDb !== undefined ? `<adjust-volume amount="${c.gainDb.toFixed(2)}dB"/>` : "";
  return `<asset-clip ref="${ids.get(c.media)}" lane="${lane}" name="${esc(c.name)}" offset="${frameTime(offsetFrames, rate)}" start="${sampleTime(c.sourceSec)}" duration="${frameTime(c.duration, rate)}" audioRole="${role}">${volume}</asset-clip>`;
}

function markerXml(m: ExportMarker, startFrames: number, rate: FrameRate): string {
  return `<marker start="${frameTime(startFrames, rate)}" duration="${frameTime(Math.max(1, m.duration), rate)}" value="${esc(m.name)}" note="${esc(m.note)}"/>`;
}
