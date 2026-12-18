import { writeFile } from "node:fs/promises";
import type { LongformRequest, Probe, Rendered, Renderer, ShortRequest } from "../../stations/04-cut/renderer.ts";

/** A landscape phone clip, a minute long. */
export const LANDSCAPE: Probe = { width: 1920, height: 1080, durationSec: 60, fps: 30, hasAudio: true };

/** Writes a few bytes where the MP4 would go and records every request. */
export class FakeRenderer implements Renderer {
  readonly probes: string[] = [];
  readonly shorts: ShortRequest[] = [];
  readonly longforms: LongformRequest[] = [];
  probeResult: Probe = LANDSCAPE;
  private failing: RegExp | null = null;

  /** The next render whose output path matches throws, as ffmpeg does on a bad file. */
  failNext(pattern: RegExp): void {
    this.failing = pattern;
  }

  private check(out: string): void {
    if (this.failing?.test(out)) {
      this.failing = null;
      throw new Error("ffmpeg exited with code 1: Invalid data found when processing input");
    }
  }

  async probe(source: string): Promise<Probe> {
    this.probes.push(source);
    return this.probeResult;
  }

  async renderShort(req: ShortRequest): Promise<Rendered> {
    this.shorts.push(req);
    this.check(req.out);
    const body = Buffer.from(`fake short ${req.start}-${req.end}`);
    await writeFile(req.out, body);
    return { path: req.out, durationSec: req.end - req.start, width: 1080, height: 1920, bytes: body.length };
  }

  async renderLongform(req: LongformRequest): Promise<Rendered & { srtPath: string }> {
    this.longforms.push(req);
    this.check(req.out);
    const body = Buffer.from(`fake long-form of ${req.segments.length} segments`);
    await writeFile(req.out, body);
    await writeFile(req.srtOut, "1\n00:00:00,000 --> 00:00:01,000\nfake\n");
    const durationSec = req.segments.reduce((sum, s) => sum + (s.end - s.start), 0);
    return { path: req.out, srtPath: req.srtOut, durationSec, width: 1920, height: 1080, bytes: body.length };
  }
}
