// The production Renderer: ffmpeg and ffprobe, which the image already has.
import type { LongformRequest, Probe, Rendered, Renderer, ShortRequest } from "./renderer.ts";

export type FfmpegOptions = { ffmpeg?: string; ffprobe?: string };

export class FfmpegRenderer implements Renderer {
  constructor(_opts: FfmpegOptions = {}) {}

  async probe(_source: string, _signal?: AbortSignal): Promise<Probe> {
    throw new Error("FfmpegRenderer.probe is not built yet");
  }

  async renderShort(_req: ShortRequest): Promise<Rendered> {
    throw new Error("FfmpegRenderer.renderShort is not built yet");
  }

  async renderLongform(_req: LongformRequest): Promise<Rendered & { srtPath: string }> {
    throw new Error("FfmpegRenderer.renderLongform is not built yet");
  }
}
