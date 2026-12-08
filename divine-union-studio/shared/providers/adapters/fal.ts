// fal's queue API (fal.ai/docs/model-apis/model-endpoints/queue): POST
// https://queue.fal.run/{model} to submit, then the status_url, response_url
// and cancel_url it returns. Those use only owner/app, not the full model id
// (a subpath there answers 405), so we save and use the returned links. The
// key (FAL_KEY, "Authorization: Key ...") only ever goes to queue.fal.run
// and api.fal.ai. fal bills nothing for a failed request.
import type { Adapter, AdapterRequest, Done, Failed, Running } from "../adapter.ts";
import { ProviderFailed, ProviderRefused } from "../errors.ts";
import { safeFetch, type Resolver } from "../download.ts";
import { ProviderHttp } from "../http.ts";
import { findMediaUrls, mapInputs } from "../map.ts";

const QUEUE = "https://queue.fal.run";

/** Where fal serves outputs. None of them gets the key. */
export const FAL_FILE_HOSTS = ["fal.media", "*.fal.media", "v3.fal.media", "storage.googleapis.com"];

type Submitted = { request_id: string; status_url: string; response_url: string; cancel_url: string };
type Status = { status: "IN_QUEUE" | "IN_PROGRESS" | "COMPLETED"; error?: string | null; error_type?: string | null };

export class FalAdapter implements Adapter {
  readonly provider = "fal" as const;
  private readonly http: ProviderHttp;
  private readonly key: string;
  private readonly fetchImpl: typeof fetch;
  private readonly resolve: Resolver | undefined;

  constructor(opts: { key: string; fetchImpl?: typeof fetch; resolve?: Resolver }) {
    this.key = opts.key;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.resolve = opts.resolve;
    this.http = new ProviderHttp("fal", this.fetchImpl, [opts.key]);
  }

  private headers(): Record<string, string> {
    return { Authorization: `Key ${this.key}`, "Content-Type": "application/json" };
  }

  /** Only fal's own queue gets the key; a saved link anywhere else is refused. */
  private queueUrl(value: unknown): string {
    const url = String(value ?? "");
    if (!url.startsWith(`${QUEUE}/`)) throw new ProviderRefused("fal", `fal: a queue link outside queue.fal.run (${url.slice(0, 60)})`);
    return url;
  }

  async submit(req: AdapterRequest, signal: AbortSignal): Promise<Running> {
    const body = mapInputs(req.input, req.inputs, req.params);
    const { body: s } = await this.http.json<Submitted>(
      `${QUEUE}/${req.model}`,
      { method: "POST", headers: this.headers(), body: JSON.stringify(body) },
      signal,
      `fal ${req.model}`,
    );
    if (!s.request_id) throw new ProviderFailed("fal", "fal: the queue answered without a request_id");
    return {
      state: "running",
      providerJobId: s.request_id,
      handle: { requestId: s.request_id, statusUrl: s.status_url, responseUrl: s.response_url, cancelUrl: s.cancel_url },
    };
  }

  async poll(handle: Record<string, unknown>, signal: AbortSignal): Promise<Done | Running | Failed> {
    const requestId = String(handle.requestId);
    const { body: st } = await this.http.json<Status>(this.queueUrl(handle.statusUrl), { headers: this.headers() }, signal, "fal status");
    if (st.status !== "COMPLETED") return { state: "running", providerJobId: requestId, handle };
    if (st.error) return { state: "failed", message: this.http.scrub(`${st.error_type ?? "error"}: ${st.error}`), chargedUsd: 0 };
    let result: unknown;
    try {
      ({ body: result } = await this.http.json(this.queueUrl(handle.responseUrl), { headers: this.headers() }, signal, "fal result"));
    } catch (err) {
      // A finished request whose result is an error (a 422 after the queue): it failed, and fal bills nothing.
      if (err instanceof ProviderRefused) return { state: "failed", message: err.message, chargedUsd: 0 };
      throw err;
    }
    return { state: "done", providerJobId: requestId, outputs: findMediaUrls(result) };
  }

  async cancel(handle: Record<string, unknown>, signal: AbortSignal): Promise<void> {
    await this.http.request(this.queueUrl(handle.cancelUrl), { method: "PUT", headers: this.headers() }, signal, "fal cancel");
  }

  async download(url: string, signal: AbortSignal): Promise<Response> {
    return safeFetch(this.fetchImpl, url, { hosts: FAL_FILE_HOSTS }, signal, { resolve: this.resolve, provider: "fal" });
  }

  async check(signal: AbortSignal): Promise<void> {
    // The model list answers 401 to a bad key, and costs nothing.
    await this.http.json("https://api.fal.ai/v1/models?limit=1", { headers: { Authorization: `Key ${this.key}` } }, signal, "fal");
  }
}
