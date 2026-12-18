// OpenTimelineIO JSON for the same timeline (stations/18-resolve): Kdenlive
// (free, Windows and Mac) opens it, and Resolve 18.5 and later import it.
// Written by hand in OTIO's own schema (Timeline.1, Stack.1, Track.1,
// Clip.2, Gap.1, ExternalReference.1, Marker.2), so the Studio needs no
// Python; scripts/otio-validate.ts reads a bundle's files back with the real
// opentimelineio package when uvx is installed.
//
// Every track is laid end to end with gaps, as OTIO wants. Fills are named
// gaps on their own track; markers sit on the timeline's stack (timeline
// markers). Times are at the timeline's rate; media paths are relative.
import type { ExportItem, ExportMarker, ExportTimeline, ExportTrack, MediaFile } from "./timeline.ts";

type Json = Record<string, unknown>;

/** A time in frames at the timeline's rate, to a thousandth of a frame (no float noise like 26.00001). */
const rt = (value: number, rate: number): Json => ({ OTIO_SCHEMA: "RationalTime.1", rate, value: Math.round(value * 1000) / 1000 });
const range = (start: number, duration: number, rate: number): Json => ({ OTIO_SCHEMA: "TimeRange.1", start_time: rt(start, rate), duration: rt(duration, rate) });

/** OTIO's marker colors for each kind. */
const COLOR: Record<ExportMarker["kind"], string> = { hook: "GREEN", warning: "RED", flag: "RED", fill: "YELLOW", beat: "BLUE", chapter: "PURPLE", ending: "CYAN" };

function gap(name: string, duration: number, rate: number, metadata: Json = {}): Json {
  return { OTIO_SCHEMA: "Gap.1", name, source_range: range(0, duration, rate), effects: [], markers: [], enabled: true, metadata };
}

function clipJson(c: Extract<ExportItem, { kind: "clip" }>, media: MediaFile | undefined, rate: number): Json {
  const studio: Json = c.gainDb !== undefined ? { gain_db: c.gainDb } : {};
  return {
    OTIO_SCHEMA: "Clip.2",
    name: c.gainDb !== undefined ? `${c.name} (${c.gainDb} dB)` : c.name,
    source_range: range(c.sourceSec * rate, c.duration, rate),
    effects: [],
    markers: [],
    enabled: true,
    media_references: {
      DEFAULT_MEDIA: {
        OTIO_SCHEMA: "ExternalReference.1",
        name: c.media.replace(/^media\//, ""),
        target_url: c.media,
        available_range: media ? range(0, Math.ceil(media.durationSec * rate), rate) : null,
        available_image_bounds: null,
        metadata: {},
      },
    },
    active_media_reference_key: "DEFAULT_MEDIA",
    metadata: { studio },
  };
}

/** A track's items end to end: a gap before each item that starts later than the one before ended. */
function trackJson(track: ExportTrack, t: ExportTimeline): Json {
  const byName = new Map(t.media.map((m) => [m.name, m]));
  const children: Json[] = [];
  let at = 0;
  for (const item of [...track.items].sort((a, b) => a.offset - b.offset)) {
    if (item.offset < at) throw new Error(`${track.name}: ${item.name} overlaps the item before it`);
    if (item.offset > at) children.push(gap("", item.offset - at, t.fps));
    children.push(item.kind === "clip" ? clipJson(item, byName.get(item.media), t.fps) : gap(item.name, item.duration, t.fps, { studio: { placeholder: true, note: item.note } }));
    at = item.offset + item.duration;
  }
  return { OTIO_SCHEMA: "Track.1", name: track.name, kind: track.kind === "video" ? "Video" : "Audio", source_range: null, effects: [], markers: [], enabled: true, children, metadata: {} };
}

/** The .otio file's JSON for one timeline. */
export function toOtio(t: ExportTimeline): Json {
  return {
    OTIO_SCHEMA: "Timeline.1",
    name: t.name,
    global_start_time: rt(0, t.fps),
    metadata: { studio: { platform: t.platform, width: t.width, height: t.height, fps: t.fps } },
    tracks: {
      OTIO_SCHEMA: "Stack.1",
      name: "tracks",
      source_range: null,
      effects: [],
      enabled: true,
      metadata: {},
      markers: t.markers.map((m) => ({ OTIO_SCHEMA: "Marker.2", name: m.name, color: COLOR[m.kind], comment: m.note, marked_range: range(m.at, Math.max(1, m.duration), t.fps), metadata: { studio: { kind: m.kind } } })),
      children: t.tracks.map((tr) => trackJson(tr, t)),
    },
  };
}

export const otioText = (t: ExportTimeline): string => `${JSON.stringify(toOtio(t), null, 2)}\n`;
