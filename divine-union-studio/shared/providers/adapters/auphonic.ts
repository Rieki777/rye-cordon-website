// Auphonic's JSON API (auphonic.com/help/api), "Authorization: bearer <key>"
// from AUPHONIC_API_KEY. Optional: with no key the layer's Enhance is a no-op.
// POST /api/productions.json makes a production from a link, POST
// /api/production/{uuid}/start.json starts it, GET /api/production/{uuid}.json
// polls it (status 3 is Done, 2 is Error). used_credits.combined is the
// hours it cost; output_files[].download_url needs the key to download.
import type { Adapter, AdapterRequest, Done, Failed, Running } from "../adapter.ts";
import { ProviderFailed, ProviderRefused } from "../errors.ts";
import { safeFetch, type Resolver } from "../download.ts";
import { ProviderHttp } from "../http.ts";

const API = "https://auphonic.com/api";

/** Where Auphonic serves results; its download links need the key. */
export const AUPHONIC_FILE_HOSTS = ["auphonic.com", "*.auphonic.com"];
const DONE = 3;
/** Error, incomplete, outdated, stopping: none of them will finish. */
const ENDED_BADLY = new Set([2, 9, 11, 13]);

type Production = {
  uuid: string;
  status: number;
  status_string?: string;
  error_message?: string;
  output_files?: { format?: string; download_url?: string }[];
  used_credits?: { combined?: number };
};

const MIME: Record<string, string> = { wav: "audio/wav", flac: "audio/flac", mp3: "audio/mpeg", aac: "audio/aac", opus: "audio/ogg", video: "video/mp4" };

export class AuphonicAdapter implements Adapter {
  readonly provider = "auphonic" as const;
  private readonly http: ProviderHttp;
  private readonly key: string;
  private readonly fetchImpl: typeof fetch;
  private readonly resolve: Resolver | undefined;

  constructor(opts: { key: string; fetchImpl?: typeof fetch; resolve?: Resolver }) {
    this.key = opts.key;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.resolve = opts.resolve;
    this.http = new ProviderHttp("auphonic", this.fetchImpl, [opts.key]);
  }

  private headers(json = false): Record<string, string> {
    return json ? { Authorization: `bearer ${this.key}`, "Content-Type": "application/json" } : { Authorization: `bearer ${this.key}` };
  }

  async submit(req: AdapterRequest, signal: AbortSignal): Promise<Running> {
    if (req.op !== "enhance.clean") throw new ProviderRefused("auphonic", `Auphonic can't do ${req.op}`);
    if (!req.input.audio) throw new ProviderRefused("auphonic", "Auphonic needs the audio");
    const { output = "wav", denoise, leveler, loudnesstarget, ...algorithms } = req.params;
    const body = {
      input_file: req.input.audio,
      ...(req.input.preset ? { preset: req.input.preset } : {}),
      algorithms: {
        ...(denoise !== undefined ? { denoise } : {}),
        ...(leveler !== undefined ? { leveler } : {}),
        ...(loudnesstarget !== undefined ? { loudnesstarget } : {}),
        ...algorithms,
      },
      output_files: [{ format: output }],
    };
    const { body: made } = await this.http.json<{ data?: Production }>(`${API}/productions.json`, { method: "POST", headers: this.headers(true), body: JSON.stringify(body) }, signal, "Auphonic");
    const uuid = made.data?.uuid;
    if (!uuid) throw new ProviderFailed("auphonic", "Auphonic made no production");
    await this.http.request(`${API}/production/${encodeURIComponent(uuid)}/start.json`, { method: "POST", headers: this.headers() }, signal, "Auphonic start");
    return { state: "running", providerJobId: uuid, handle: { uuid, per: req.pricePer, format: String(output) } };
  }

  async poll(handle: Record<string, unknown>, signal: AbortSignal): Promise<Done | Running | Failed> {
    const uuid = String(handle.uuid);
    const { body } = await this.http.json<{ data?: Production }>(`${API}/production/${encodeURIComponent(uuid)}.json`, { headers: this.headers() }, signal, "Auphonic");
    const p = body.data;
    if (!p) throw new ProviderFailed("auphonic", "Auphonic answered with no production");
    if (ENDED_BADLY.has(p.status)) return { state: "failed", message: this.http.scrub(p.error_message || p.status_string || `status ${p.status}`) };
    if (p.status !== DONE) return { state: "running", providerJobId: uuid, handle };
    const outputs = (p.output_files ?? [])
      .filter((f): f is { format?: string; download_url: string } => typeof f.download_url === "string")
      .map((f) => ({ url: f.download_url, contentType: MIME[f.format ?? String(handle.format)] ?? "audio/wav" }));
    const done: Done = { state: "done", providerJobId: uuid, outputs };
    const hours = p.used_credits?.combined;
    if (typeof hours === "number") {
      if (handle.per === "minute") done.units = hours * 60;
      else if (handle.per === "second") done.units = hours * 3600;
    }
    return done;
  }

  async cancel(): Promise<void> {
    // Auphonic finishes what it started; an unfinished production costs nothing to leave.
  }

  async download(url: string, signal: AbortSignal): Promise<Response> {
    // Output links need the key, and only Auphonic's own hosts are ever fetched.
    return safeFetch(this.fetchImpl, url, { hosts: AUPHONIC_FILE_HOSTS, headersFor: () => this.headers() }, signal, {
      resolve: this.resolve,
      provider: "auphonic",
    });
  }

  async check(signal: AbortSignal): Promise<void> {
    await this.http.json(`${API}/user.json`, { headers: this.headers() }, signal, "Auphonic");
  }
}
