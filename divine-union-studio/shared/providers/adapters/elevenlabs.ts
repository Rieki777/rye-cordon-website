// ElevenLabs (elevenlabs.io/docs/api-reference), key in xi-api-key. Every
// call here answers with the audio itself, so there is nothing to poll; the
// request-id header is the job id.
// - TTS: POST /v1/text-to-speech/{voice_id}
// - Voice isolation: POST /v1/audio-isolation (multipart, takes video too)
// - SFX: POST /v1/sound-generation (up to 30 s)
// - Music: POST /v1/music (3 s to 10 min)
// Default voices expire 2026-12-31 (audio.md section 0): pass a designed or cloned voice id.
import type { Adapter, AdapterRequest, Done, Failed, Running } from "../adapter.ts";
import { ProviderFailed, ProviderRefused } from "../errors.ts";
import { fetchInput, safeFetch, type Resolver } from "../download.ts";
import { ProviderHttp } from "../http.ts";

const API = "https://api.elevenlabs.io";

/** ElevenLabs answers with the audio itself; a link would only ever be its own API host. */
export const ELEVENLABS_FILE_HOSTS = ["api.elevenlabs.io"];

export class ElevenLabsAdapter implements Adapter {
  readonly provider = "elevenlabs" as const;
  private readonly http: ProviderHttp;
  private readonly key: string;
  private readonly fetchImpl: typeof fetch;
  private readonly resolve: Resolver | undefined;

  constructor(opts: { key: string; fetchImpl?: typeof fetch; resolve?: Resolver }) {
    this.key = opts.key;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.resolve = opts.resolve;
    this.http = new ProviderHttp("elevenlabs", this.fetchImpl, [opts.key]);
  }

  private json(body: unknown): RequestInit {
    return { method: "POST", headers: { "xi-api-key": this.key, "Content-Type": "application/json" }, body: JSON.stringify(body) };
  }

  async submit(req: AdapterRequest, signal: AbortSignal): Promise<Done> {
    const { output_format, ...params } = req.params;
    const query = output_format ? `?output_format=${encodeURIComponent(String(output_format))}` : "";
    let res: Response;
    let units: number | undefined;
    switch (req.op) {
      case "voice.tts": {
        const voice = req.input.voiceId;
        if (!voice) throw new ProviderRefused("elevenlabs", "ElevenLabs TTS needs a voice id");
        const text = req.input.text ?? "";
        res = await this.http.request(`${API}/v1/text-to-speech/${encodeURIComponent(voice)}${query}`, this.json({ text, model_id: req.model, ...params }), signal, "ElevenLabs TTS");
        units = text.length / 1000;
        break;
      }
      case "voice.isolate": {
        if (!req.input.audio) throw new ProviderRefused("elevenlabs", "Voice isolation needs the audio");
        // A failure fetching our own audio is refused: nothing reached ElevenLabs.
        const source = await fetchInput(this.fetchImpl, req.input.audio, signal, { resolve: this.resolve, provider: "elevenlabs" });
        const form = new FormData();
        form.append("audio", new Blob([new Uint8Array(source.data)], { type: source.contentType }), "audio");
        res = await this.http.request(`${API}/v1/audio-isolation`, { method: "POST", headers: { "xi-api-key": this.key }, body: form }, signal, "ElevenLabs isolation");
        break;
      }
      case "sfx.generate":
        res = await this.http.request(
          `${API}/v1/sound-generation${query}`,
          this.json({ text: req.input.prompt ?? "", model_id: req.model, ...(req.input.durationSec ? { duration_seconds: req.input.durationSec } : {}), ...params }),
          signal,
          "ElevenLabs SFX",
        );
        break;
      case "music.compose":
        res = await this.http.request(
          `${API}/v1/music${query}`,
          this.json({
            prompt: req.input.prompt ?? "",
            model_id: req.model,
            music_length_ms: Math.round((req.input.durationSec ?? 30) * 1000),
            ...(req.input.instrumental ? { force_instrumental: true } : {}),
            ...params,
          }),
          signal,
          "ElevenLabs music",
        );
        break;
      default:
        throw new ProviderRefused("elevenlabs", `ElevenLabs can't do ${req.op}`);
    }
    const data = Buffer.from(await res.arrayBuffer());
    if (data.length === 0) throw new ProviderFailed("elevenlabs", "ElevenLabs answered with no audio");
    const contentType = res.headers.get("content-type")?.split(";")[0]?.trim() || "audio/mpeg";
    const done: Done = { state: "done", providerJobId: res.headers.get("request-id") ?? res.headers.get("song-id"), outputs: [{ data, contentType }] };
    if (units !== undefined && req.pricePer === "1k_chars") done.units = units;
    return done;
  }

  async poll(): Promise<Done | Running | Failed> {
    throw new ProviderFailed("elevenlabs", "ElevenLabs answers at once; there is nothing to poll");
  }

  async cancel(): Promise<void> {}

  async download(url: string, signal: AbortSignal): Promise<Response> {
    return safeFetch(this.fetchImpl, url, { hosts: ELEVENLABS_FILE_HOSTS, headersFor: () => ({ "xi-api-key": this.key }) }, signal, {
      resolve: this.resolve,
      provider: "elevenlabs",
    });
  }

  async check(signal: AbortSignal): Promise<void> {
    await this.http.json(`${API}/v1/user/subscription`, { headers: { "xi-api-key": this.key } }, signal, "ElevenLabs");
  }
}
