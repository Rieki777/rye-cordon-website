// Station 4's view of the renderer. The cut stage decides what to render;
// a Renderer turns one source file into one finished file. Tests use a fake.
import type { Edit, Segment } from "../../shared/contract.ts";

/** One word with its time in the source, in seconds. */
export type TimedWord = { word: string; start: number; end: number };

/** What the renderer needs to know about a source file. Width and height are as displayed, after rotation. */
export type Probe = {
  width: number;
  height: number;
  durationSec: number;
  fps: number;
  hasAudio: boolean;
  /** The first audio stream's channel count, when the renderer can tell. */
  channels?: number;
  /** Its channel layout as ffmpeg names it ("stereo", "5.1"), or null when the file leaves it unspecified. */
  channelLayout?: string | null;
};

/** One vertical short: the clip window, cut and captioned as its edit says. */
export type ShortRequest = {
  /** Local path of the source video. */
  source: string;
  probe: Probe;
  /** Every word of the transcript, in source time. */
  words: readonly TimedWord[];
  /** The clip window, in source seconds. */
  start: number;
  end: number;
  edit: Edit;
  /** An overlay hook shows as a title for the first 3 seconds; a spoken one is already in the audio. */
  hook: { line: string; mode: "spoken" | "overlay" };
  /** Local path to write the MP4 to. */
  out: string;
  signal?: AbortSignal;
};

/** The long-form rough cut: the kept segments, in order, plus an SRT for YouTube. */
export type LongformRequest = {
  source: string;
  probe: Probe;
  words: readonly TimedWord[];
  segments: readonly Segment[];
  out: string;
  srtOut: string;
  signal?: AbortSignal;
};

export type Rendered = {
  path: string;
  durationSec: number;
  width: number;
  height: number;
  bytes: number;
  /** The fonts the captions and hook were drawn in (PostScript names, such as Inter-Bold), when the renderer can tell. */
  fonts?: string[];
};

export interface Renderer {
  probe(source: string, signal?: AbortSignal): Promise<Probe>;
  renderShort(req: ShortRequest): Promise<Rendered>;
  renderLongform(req: LongformRequest): Promise<Rendered & { srtPath: string }>;
}
