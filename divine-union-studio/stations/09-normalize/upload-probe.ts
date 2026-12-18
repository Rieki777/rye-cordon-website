// M12: each dropped file is probed once, when its upload completes, so one
// bad file is refused alone instead of sinking the order later. ffprobe reads
// a presigned link (it range-reads the header and index: nothing is
// downloaded), with a time limit. The verdict:
//   ok          a picture or sound stream ffprobe can read
//   unreadable  ffprobe read the bytes and refused them, or found no picture
//               or sound: the file is refused, in plain words
//   unknown     the probe itself didn't finish (a timeout, the link, ffprobe
//               missing): the file is kept and normalize decides
// The link never appears in a reason, a log line or an error.
import type { UploadProbe, UploadProber } from "../../shared/orders.ts";
import { runProcess, type Runner } from "../04-cut/ffmpeg.ts";

export const UPLOAD_PROBE_MS = 60_000;

/** ffprobe's words that mean it read the bytes and they aren't media it can use, in Rye's words. */
const UNREADABLE: [RegExp, string][] = [
  [/moov atom not found/i, "the file is cut off: its index is missing, so the recording may not have finished saving"],
  [/Invalid data found when processing input/i, "it isn't a video or audio file the Studio can read"],
  [/could not find codec parameters|unknown codec|codec not currently supported|Unsupported codec/i, "its video or audio is in a format the Studio can't decode"],
  [/does not contain any stream|Output file #0 does not contain/i, "it has no picture or sound in it"],
  [/End of file|truncated|partial file/i, "the file is cut off partway"],
];

/** A probe that failed, sorted into "the file is bad" or "the probe didn't finish". */
export function classifyProbeError(message: string): Exclude<UploadProbe, { verdict: "ok" }> {
  for (const [pattern, reason] of UNREADABLE) if (pattern.test(message)) return { verdict: "unreadable", reason };
  if (/limit and was killed|timed out/i.test(message)) return { verdict: "unknown", reason: "the probe ran out of time" };
  if (/could not run/i.test(message)) return { verdict: "unknown", reason: "ffprobe isn't available here" };
  return { verdict: "unknown", reason: "the probe didn't finish" };
}

type ProbeStreams = { format?: { duration?: string }; streams?: { codec_type?: string; duration?: string; disposition?: { attached_pic?: number } }[] };

/** What a successful ffprobe said: a picture, else sound, else nothing usable. */
export function classifyProbeJson(json: ProbeStreams): UploadProbe {
  const streams = json.streams ?? [];
  const video = streams.find((s) => s.codec_type === "video" && !s.disposition?.attached_pic);
  const audio = streams.find((s) => s.codec_type === "audio");
  const d = Number(json.format?.duration ?? video?.duration ?? audio?.duration);
  if (!video && !audio) return { verdict: "unreadable", reason: "it has no picture or sound in it" };
  return { verdict: "ok", kind: video ? "video" : "audio", durationSec: Number.isFinite(d) ? d : 0 };
}

/** The production prober: ffprobe over the link, a minute at most. */
export function ffprobeUploadProber(opts: { ffprobe?: string; run?: Runner; limitMs?: number } = {}): UploadProber {
  const run = opts.run ?? runProcess;
  const limitMs = opts.limitMs ?? UPLOAD_PROBE_MS;
  return async (url) => {
    try {
      const { stdout } = await run(opts.ffprobe ?? "ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", url], {
        deadline: Date.now() + limitMs,
        limit: `${Math.round(limitMs / 1000)}-second`,
      });
      return classifyProbeJson(JSON.parse(stdout) as ProbeStreams);
    } catch (err) {
      return classifyProbeError(err instanceof Error ? err.message : String(err));
    }
  };
}
