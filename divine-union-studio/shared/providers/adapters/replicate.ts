// Replicate's predictions API (replicate.com/docs/reference/http). Official
// models take POST /v1/models/{owner}/{name}/predictions; a pinned version
// ("owner/name:version") takes POST /v1/predictions. Async: we poll
// GET /v1/predictions/{id}. Bearer token from REPLICATE_API_TOKEN.
import type { Adapter, AdapterRequest, Done, Failed, Running } from "../adapter.ts";
import { safeFetch, type DownloadPolicy, type Resolver } from "../download.ts";
import { ProviderHttp } from "../http.ts";
import { findMediaUrls, mapInputs } from "../map.ts";

const API = "https://api.replicate.com/v1";

/** Where Replicate serves outputs. Its own API (file links) gets the token; the CDN never does. */
export const REPLICATE_FILE_HOSTS = ["replicate.delivery", "*.replicate.delivery", "api.replicate.com"];

type Prediction = {
  id: string;
  status: "starting" | "processing" | "succeeded" | "failed" | "canceled";
  output?: unknown;
  error?: string | null;
  metrics?: { predict_time?: number };
};

export class ReplicateAdapter implements Adapter {
  readonly provider = "replicate" as const;
  private readonly http: ProviderHttp;
  private readonly token: string;
  private readonly fetchImpl: typeof fetch;
  private readonly resolve: Resolver | undefined;
  private readonly files: DownloadPolicy;

  constructor(opts: { token: string; fetchImpl?: typeof fetch; resolve?: Resolver }) {
    this.token = opts.token;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.resolve = opts.resolve;
    this.files = {
      hosts: REPLICATE_FILE_HOSTS,
      headersFor: (u) => (u.hostname === "api.replicate.com" ? { Authorization: `Bearer ${this.token}` } : undefined),
    };
    this.http = new ProviderHttp("replicate", this.fetchImpl, [opts.token]);
  }

  private headers(): Record<string, string> {
    return { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" };
  }

  async submit(req: AdapterRequest, signal: AbortSignal): Promise<Done | Running> {
    const input = mapInputs(req.input, req.inputs, req.params);
    const [name, version] = req.model.split(":");
    const { url, body } = version
      ? { url: `${API}/predictions`, body: { version, input } }
      : { url: `${API}/models/${name}/predictions`, body: { input } };
    const { body: p } = await this.http.json<Prediction>(url, { method: "POST", headers: this.headers(), body: JSON.stringify(body) }, signal, `Replicate ${req.model}`);
    const handle = { id: p.id, per: req.pricePer };
    const now = this.read(p, handle);
    if (now.state === "failed") return { state: "running", providerJobId: p.id, handle };
    return now;
  }

  async poll(handle: Record<string, unknown>, signal: AbortSignal): Promise<Done | Running | Failed> {
    const id = String(handle.id);
    const { body } = await this.http.json<Prediction>(`${API}/predictions/${encodeURIComponent(id)}`, { headers: this.headers() }, signal, "Replicate");
    return this.read(body, handle);
  }

  private read(p: Prediction, handle: Record<string, unknown>): Done | Running | Failed {
    if (p.status === "succeeded") {
      const done: Done = { state: "done", providerJobId: p.id, outputs: findMediaUrls(p.output) };
      // Community models bill by GPU-second; official ones by output, which the estimate already counts.
      if (handle.per === "gpu_second" && typeof p.metrics?.predict_time === "number") done.units = p.metrics.predict_time;
      return done;
    }
    if (p.status === "failed" || p.status === "canceled") {
      return { state: "failed", message: this.http.scrub(p.error ?? p.status) };
    }
    return { state: "running", providerJobId: p.id, handle };
  }

  async cancel(handle: Record<string, unknown>, signal: AbortSignal): Promise<void> {
    await this.http.request(`${API}/predictions/${encodeURIComponent(String(handle.id))}/cancel`, { method: "POST", headers: this.headers() }, signal);
  }

  async download(url: string, signal: AbortSignal): Promise<Response> {
    return safeFetch(this.fetchImpl, url, this.files, signal, { resolve: this.resolve, provider: "replicate" });
  }

  async check(signal: AbortSignal): Promise<void> {
    await this.http.json(`${API}/account`, { headers: this.headers() }, signal, "Replicate");
  }
}
