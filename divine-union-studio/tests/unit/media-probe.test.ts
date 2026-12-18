// WP 1.3: what normalize reads from ffprobe (shared/media.ts).
import { expect, test } from "vitest";
import { cameraName, fitLongEdge, fitShortEdge, parseMediaProbe, type ProbeJson } from "../../shared/media.ts";

const iphone: ProbeJson = {
  streams: [
    {
      codec_type: "video", codec_name: "hevc", profile: "Main 10", pix_fmt: "yuv420p10le", width: 3840, height: 2160,
      avg_frame_rate: "59.94", r_frame_rate: "60/1", color_transfer: "arib-std-b67", color_primaries: "bt2020",
      side_data_list: [{ side_data_type: "DOVI configuration record" }, { side_data_type: "Display Matrix", rotation: -90 }],
    },
    { codec_type: "audio", codec_name: "aac", channels: 2, channel_layout: "stereo", sample_rate: "44100" },
    { codec_type: "audio", codec_name: "apac", channels: 4, sample_rate: "48000" },
  ],
  format: {
    duration: "612.4",
    tags: {
      "com.apple.quicktime.make": "Apple",
      "com.apple.quicktime.model": "iPhone 16 Pro",
      "com.apple.quicktime.creationdate": "2026-11-12T08:02:11-0800",
      creation_time: "2026-11-12T16:02:12.000000Z",
    },
  },
};

test("an iPhone HDR clip: HLG with Dolby Vision, turned, variable rate, camera and local recorded time", () => {
  const p = parseMediaProbe(iphone);
  expect(p).toMatchObject({
    width: 2160, height: 3840, rotation: -90, videoCodec: "hevc", bitDepth: 10, hdr: "hlg", dolbyVision: true,
    vfr: true, fps: 59.94, baseFps: 60, audioStreams: 2, camera: "Apple iPhone 16 Pro",
    recordedAt: "2026-11-12T16:02:11.000Z", durationSec: 612.4,
  });
  expect(p.audio).toEqual({ codec: "aac", channels: 2, layout: "stereo", sampleRate: 44100 });
});

test("PQ, SDR, constant rate, no tags, an unspecified layout", () => {
  const pq = parseMediaProbe({ streams: [{ codec_type: "video", codec_name: "hevc", width: 1920, height: 1080, avg_frame_rate: "30/1", r_frame_rate: "30/1", color_transfer: "smpte2084", color_primaries: "bt2020" }] });
  expect(pq).toMatchObject({ hdr: "pq", dolbyVision: false, vfr: false, audio: null, camera: "unknown camera", recordedAt: null, rotation: 0 });
  const sdr = parseMediaProbe({
    streams: [
      { codec_type: "video", codec_name: "h264", pix_fmt: "yuv420p", width: 1280, height: 720, avg_frame_rate: "30000/1001", r_frame_rate: "30000/1001", tags: { rotate: "90" } },
      { codec_type: "audio", codec_name: "aac", channels: 4, channel_layout: "unknown" },
    ],
    format: { duration: "12", tags: { creation_time: "2026-11-12T16:00:00.000000Z" } },
  });
  expect(sdr).toMatchObject({ hdr: null, bitDepth: 8, width: 720, height: 1280, rotation: 90, vfr: false, recordedAt: "2026-11-12T16:00:00.000Z" });
  expect(sdr.audio?.layout).toBeNull();
});

test("no video is an error", () => {
  expect(() => parseMediaProbe({ streams: [{ codec_type: "audio" }] })).toThrow(/no video/);
});

test("camera names and edge fits", () => {
  expect(cameraName("samsung", "SM-S928B")).toBe("samsung SM-S928B");
  expect(cameraName("Google", "Google Pixel 9")).toBe("Google Pixel 9");
  expect(fitShortEdge(3840, 2160, 540)).toEqual({ width: 960, height: 540 });
  expect(fitShortEdge(1080, 1920, 540)).toEqual({ width: 540, height: 960 });
  expect(fitShortEdge(640, 360, 540)).toEqual({ width: 640, height: 360 });
  expect(fitLongEdge(1920, 1080, 3840)).toEqual({ width: 1920, height: 1080 });
  expect(fitLongEdge(7680, 4320, 3840)).toEqual({ width: 3840, height: 2160 });
});
