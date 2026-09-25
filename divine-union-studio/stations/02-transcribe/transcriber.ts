import { setTimeout as sleep } from "node:timers/promises";
import type { Transcript } from "../../shared/transcript.ts";

export interface Transcriber {
  /** `url` is a short-lived presigned R2 link to the media file. */
  transcribeUrl(url: string): Promise<Transcript>;
}

/** Deepgram first; after two failures, whisper.cpp if it is installed. */
export class FallbackTranscriber implements Transcriber {
  private readonly primary: Transcriber;
  private readonly fallback: Transcriber | null;
  private readonly retryDelayMs: number;

  constructor(primary: Transcriber, fallback: Transcriber | null, retryDelayMs = 5000) {
    this.primary = primary;
    this.fallback = fallback;
    this.retryDelayMs = retryDelayMs;
  }

  async transcribeUrl(url: string): Promise<Transcript> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        return await this.primary.transcribeUrl(url);
      } catch (err) {
        lastError = err;
        if (attempt === 1) await sleep(this.retryDelayMs);
      }
    }
    if (!this.fallback) throw lastError;
    return this.fallback.transcribeUrl(url);
  }
}
