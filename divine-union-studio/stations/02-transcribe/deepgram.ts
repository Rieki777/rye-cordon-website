import { Transcript } from "../../shared/transcript.ts";
import { TranscriptionRefused, type TranscribeOptions, type Transcriber } from "./transcriber.ts";

/**
 * What a minute of audio costs on pay-as-you-go: Nova-3 pre-recorded
 * ($0.0043) plus speaker diarization ($0.0020), from deepgram.com/pricing
 * as recalled on 2026-11-17. Check it there when the bill disagrees; the
 * ledger's estimates and actuals both use it.
 */
export const DEEPGRAM_USD_PER_MINUTE = 0.0043 + 0.002;

type DeepgramWord ={ word: string; punctuated_word?: string; start: number; end: number };
type DeepgramResponse = {
  metadata?: { duration?: number };
  results?: {
    utterances?: { start: number; end: number; speaker?: number; transcript: string; words: DeepgramWord[] }[];
    channels?: { alternatives?: { transcript?: string; words?: DeepgramWord[] }[] }[];
  };
};

const word = (w: DeepgramWord) => ({ word: w.punctuated_word ?? w.word, start: w.start, end: w.end });

export function normalizeDeepgram(json: DeepgramResponse): Transcript {
  let utterances = (json.results?.utterances ?? []).map((u) => ({
    start: u.start,
    end: u.end,
    speaker: u.speaker ?? 0,
    text: u.transcript,
    words: u.words.map(word),
  }));
  if (utterances.length === 0) {
    // No utterances block: fall back to one utterance from the channel words.
    const alt = json.results?.channels?.[0]?.alternatives?.[0];
    const words = (alt?.words ?? []).map(word);
    if (words.length) {
      utterances = [
        { start: words[0]?.start ?? 0, end: words.at(-1)?.end ?? 0, speaker: 0, text: alt?.transcript ?? "", words },
      ];
    }
  }
  const duration = json.metadata?.duration ?? utterances.at(-1)?.end ?? 0;
  return Transcript.parse({
    engine: "deepgram",
    duration_sec: duration,
    speakers: new Set(utterances.map((u) => u.speaker)).size,
    utterances,
  });
}

/**
 * One request per call, metered on its own (opts.meter). Deepgram's
 * /v1/listen takes no idempotency key (its API reference documents only the
 * Authorization and Content-Type headers, and request_id only in answers),
 * so opts.idempotencyKey is never sent: the raw answer goes to opts.onRaw,
 * and the station keeps it in R2 under the key for a retry to read back.
 */
export class DeepgramTranscriber implements Transcriber {
  readonly metered = true;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly fetchImpl: typeof fetch;

  constructor(apiKey: string, model: string, fetchImpl: typeof fetch = fetch) {
    this.apiKey = apiKey;
    this.model = model;
    this.fetchImpl = fetchImpl;
  }

  async transcribeUrl(url: string, opts: TranscribeOptions = {}): Promise<Transcript> {
    const request = () => this.request(url, opts);
    return opts.meter ? opts.meter(request) : request();
  }

  private async request(url: string, opts: TranscribeOptions): Promise<Transcript> {
    const timeout = AbortSignal.timeout(15 * 60_000);
    const params = new URLSearchParams({
      model: this.model,
      punctuate: "true",
      smart_format: "true",
      utterances: "true",
      diarize: "true",
      ...(opts.fillerWords ? { filler_words: "true" } : {}),
    });
    const res = await this.fetchImpl(`https://api.deepgram.com/v1/listen?${params}`, {
      method: "POST",
      headers: { Authorization: `Token ${this.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
      signal: opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout,
    });
    if (!res.ok) {
      // A short excerpt of the answer, on one line: enough to name the problem, too little to carry what was said.
      const message = `Deepgram ${res.status}: ${(await res.text()).replace(/\s+/g, " ").trim().slice(0, 80)}`;
      // A 4xx is refused before any work; a 5xx may come after it.
      throw res.status >= 400 && res.status < 500 ? new TranscriptionRefused(message, res.status) : new Error(message);
    }
    const raw = (await res.json()) as DeepgramResponse;
    // Paid for: kept before it is read, so a retry never pays for it again.
    await opts.onRaw?.(raw);
    return normalizeDeepgram(raw);
  }
}
