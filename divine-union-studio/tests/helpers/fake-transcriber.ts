import type { Transcript } from "../../shared/transcript.ts";
import type { Transcriber } from "../../stations/02-transcribe/transcriber.ts";

export class FakeTranscriber implements Transcriber {
  readonly calls: string[] = [];
  result: Transcript | Error;

  constructor(result: Transcript | Error) {
    this.result = result;
  }

  async transcribeUrl(url: string): Promise<Transcript> {
    this.calls.push(url);
    if (this.result instanceof Error) throw this.result;
    return structuredClone(this.result);
  }
}
