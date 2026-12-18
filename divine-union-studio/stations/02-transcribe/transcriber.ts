import { setTimeout as sleep } from "node:timers/promises";
import type { Transcript } from "../../shared/transcript.ts";

/**
 * Wraps one paid request (red team M4): the station's meter reserves its
 * estimate in the ledger before the request and settles or releases it
 * after, so every request Deepgram gets is booked on its own.
 */
export type Meter = <T extends Transcript>(request: () => Promise<T>) => Promise<T>;

/**
 * idempotencyKey is the same on every retry of the job (paidCallKey in
 * shared/jobs.ts). Deepgram itself takes no key (its /v1/listen has no
 * idempotency header), so the ledger, and the raw answer checkpointed by
 * this key (onRaw), are what tell a retry from a new spend.
 */
export type TranscribeOptions = {
  idempotencyKey?: string;
  /** M1 1.2: ask for filler words (um, uh) too: an order's sources, which the planner and miner read as lines. */
  fillerWords?: boolean;
  /** Stops the call (the worker lost its job, or is shutting down). */
  signal?: AbortSignal;
  /** Red team M4: a metered transcriber wraps each paid request in this. */
  meter?: Meter;
  /** Red team M4: the paid service's raw answer, before it is read, for the station to keep. */
  onRaw?: (raw: unknown) => Promise<void>;
};

/**
 * The service turned the request down before doing any work (a 4xx: a bad
 * key, a bad link, a rate limit). The only failure the ledger gives back.
 */
export class TranscriptionRefused extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export interface Transcriber {
  /** `url` is a short-lived presigned R2 link to the media file. */
  transcribeUrl(url: string, opts?: TranscribeOptions): Promise<Transcript>;
  /**
   * True: the transcriber wraps each paid request in opts.meter itself (one
   * call may make several, or none). Otherwise the caller meters the whole
   * call as one request.
   */
  readonly metered?: boolean;
}

/** Deepgram first; after two failures, whisper.cpp if it is installed. Each Deepgram attempt is metered on its own; whisper is free. */
export class FallbackTranscriber implements Transcriber {
  readonly metered = true;
  private readonly primary: Transcriber;
  private readonly fallback: Transcriber | null;
  private readonly retryDelayMs: number;

  constructor(primary: Transcriber, fallback: Transcriber | null, retryDelayMs = 5000) {
    this.primary = primary;
    this.fallback = fallback;
    this.retryDelayMs = retryDelayMs;
  }

  async transcribeUrl(url: string, opts: TranscribeOptions = {}): Promise<Transcript> {
    const { meter, onRaw, ...plain } = opts;
    let lastError: unknown;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        if (this.primary.metered || !meter) return await this.primary.transcribeUrl(url, opts);
        return await meter(() => this.primary.transcribeUrl(url, { ...plain, ...(onRaw ? { onRaw } : {}) }));
      } catch (err) {
        // Stopped on purpose: no retry, no fallback.
        if (opts.signal?.aborted) throw err;
        lastError = err;
        if (attempt === 1) await sleep(this.retryDelayMs);
      }
    }
    if (!this.fallback) throw lastError;
    return this.fallback.transcribeUrl(url, plain);
  }
}
