import type { Transcript } from "../../shared/transcript.ts";
import type { TranscribeOptions, Transcriber } from "../../stations/02-transcribe/transcriber.ts";

export class FakeTranscriber implements Transcriber {
  readonly calls: string[] = [];
  /** The idempotency key each call carried. */
  readonly keys: (string | undefined)[] = [];
  result: Transcript | Error;

  constructor(result: Transcript | Error) {
    this.result = result;
  }

  async transcribeUrl(url: string, opts: TranscribeOptions = {}): Promise<Transcript> {
    this.calls.push(url);
    this.keys.push(opts.idempotencyKey);
    if (this.result instanceof Error) throw this.result;
    return structuredClone(this.result);
  }
}
