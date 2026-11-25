// Modal GPU jobs (WP 1.3: tier D voice rescue; enhance.md section 5). One
// deployed app, modal/voice_enhance.py (`pnpm modal:deploy`), behind a web
// endpoint with Modal's proxy auth (headers Modal-Key and Modal-Secret):
//   POST https://<workspace>--<app>.modal.run/submit   {fn, input} -> {call_id}
//   GET  https://<workspace>--<app>.modal.run/result/<call_id>
//        202 {state: "running"} | 200 audio bytes | 200 {state: "failed", error}
//   GET  https://<workspace>--<app>.modal.run/health
// Modal's deploy token (MODAL_TOKEN_ID/SECRET, for the CLI) and its proxy
// auth token (MODAL_PROXY_TOKEN_ID/SECRET, for the endpoint) are different
// things, and the endpoint's host needs MODAL_WORKSPACE. Without all of them
// the ModalStub stays in place and refuses every job before any money moves.
import type { Adapter, AdapterRequest, Done, Failed, Running } from "../adapter.ts";
import { safeFetch, type Resolver } from "../download.ts";
import { ProviderFailed, ProviderRefused } from "../errors.ts";
import { ProviderHttp } from "../http.ts";

const NOT_YET = "Modal GPU jobs aren't built yet";

/** What the layer keeps when Modal's endpoint keys aren't all set: refuses before any money moves. */
export class ModalStub implements Adapter {
  readonly provider = "modal" as const;

  async submit(): Promise<Done | Running> {
    throw new ProviderRefused("modal", `${NOT_YET}: set MODAL_WORKSPACE, MODAL_PROXY_TOKEN_ID and MODAL_PROXY_TOKEN_SECRET and run pnpm modal:deploy`);
  }

  async poll(): Promise<Done | Running | Failed> {
    throw new ProviderRefused("modal", NOT_YET);
  }

  async cancel(): Promise<void> {}

  async download(): Promise<Response> {
    throw new ProviderRefused("modal", NOT_YET);
  }

  async check(): Promise<void> {
    throw new ProviderRefused("modal", NOT_YET);
  }
}

/** Where a deployed app's endpoint lives, and the only hosts results come from. */
export const MODAL_FILE_HOSTS = ["*.modal.run"];
/** The apps the Studio deploys; anything else is refused before a request goes out. */
export const MODAL_APPS = ["voice-enhance", "blender-render"] as const;

export type ModalKeys = { workspace: string; proxyTokenId: string; proxyTokenSecret: string };

/** Input links Modal may be handed: R2's presigned hosts only, so the app never fetches anything else. */
export const MODAL_INPUT_HOSTS = ["*.r2.cloudflarestorage.com"];
/** The most audio a result may be (a 10-minute window of 48 kHz stereo FLAC is about 60 MB). */
export const MODAL_MAX_RESULT_BYTES = 200 * 1024 * 1024;

const hostOk = (host: string, allowed: readonly string[]) =>
  allowed.some((h) => (h.startsWith("*.") ? host.endsWith(h.slice(1)) && host.length > h.length - 1 : host === h));

export class ModalAdapter implements Adapter {
  readonly provider = "modal" as const;
  private readonly http: ProviderHttp;
  private readonly keys: ModalKeys;
  private readonly fetchImpl: typeof fetch;
  private readonly resolve: Resolver | undefined;
  private readonly inputHosts: readonly string[];
  private readonly maxBytes: number;

  constructor(opts: ModalKeys & { fetchImpl?: typeof fetch; resolve?: Resolver; inputHosts?: readonly string[]; maxBytes?: number }) {
    this.keys = { workspace: opts.workspace, proxyTokenId: opts.proxyTokenId, proxyTokenSecret: opts.proxyTokenSecret };
    this.inputHosts = opts.inputHosts ?? MODAL_INPUT_HOSTS;
    this.maxBytes = opts.maxBytes ?? MODAL_MAX_RESULT_BYTES;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.resolve = opts.resolve;
    this.http = new ProviderHttp("modal", this.fetchImpl, [opts.proxyTokenId, opts.proxyTokenSecret]);
  }

  private base(app: string): string {
    if (!(MODAL_APPS as readonly string[]).includes(app)) throw new ProviderRefused("modal", `Modal has no deployed app "${app}"`);
    if (!/^[a-z0-9-]+$/.test(this.keys.workspace)) throw new ProviderRefused("modal", "MODAL_WORKSPACE is not a workspace name");
    return `https://${this.keys.workspace}--${app}.modal.run`;
  }

  private headers(json = false): Record<string, string> {
    const h: Record<string, string> = { "Modal-Key": this.keys.proxyTokenId, "Modal-Secret": this.keys.proxyTokenSecret };
    if (json) h["Content-Type"] = "application/json";
    return h;
  }

  async submit(req: AdapterRequest, signal: AbortSignal): Promise<Running> {
    if (req.op !== "gpu.run") throw new ProviderRefused("modal", `Modal can't do ${req.op}`);
    const app = String(req.input.app ?? "");
    const fn = String(req.input.fn ?? "");
    if (!fn) throw new ProviderRefused("modal", "A Modal job needs a function");
    const base = this.base(app);
    // Every link in the input must be https on R2, so the app can be handed nothing else to fetch.
    for (const v of Object.values((req.input.input ?? {}) as Record<string, unknown>)) {
      if (typeof v !== "string" || !/^https?:/i.test(v)) continue;
      const u = new URL(v);
      if (u.protocol !== "https:" || !hostOk(u.hostname, this.inputHosts)) throw new ProviderRefused("modal", `Modal takes input links on R2 only, not ${u.hostname}`);
    }
    const { body } = await this.http.json<{ call_id?: string }>(
      `${base}/submit`,
      { method: "POST", headers: this.headers(true), body: JSON.stringify({ fn, input: req.input.input ?? {} }) },
      signal,
      "Modal",
    );
    if (!body.call_id) throw new ProviderFailed("modal", "Modal accepted the job but gave no call id");
    return { state: "running", providerJobId: body.call_id, handle: { app, callId: body.call_id, per: req.pricePer } };
  }

  async poll(handle: Record<string, unknown>, signal: AbortSignal): Promise<Done | Running | Failed> {
    const app = String(handle.app);
    const callId = String(handle.callId);
    const res = await this.http.request(`${this.base(app)}/result/${encodeURIComponent(callId)}`, { headers: this.headers() }, signal, "Modal");
    const type = res.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
    if (res.status === 202) return { state: "running", providerJobId: callId, handle };
    if (type === "application/json") {
      const j = (await res.json().catch(() => ({}))) as { state?: string; error?: string; gpu_seconds?: unknown };
      if (j.state === "running") return { state: "running", providerJobId: callId, handle };
      const failed: Failed = { state: "failed", message: this.http.scrub(`Modal: ${j.error ?? "the job failed"}`) };
      // A Blender call reports what it used even when it fails; the layer settles at that, not the estimate.
      const used = Number(j.gpu_seconds);
      if (j.gpu_seconds !== undefined && Number.isFinite(used) && used >= 0 && handle.per === "gpu_second") failed.units = used;
      return failed;
    }
    const declared = Number(res.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > this.maxBytes) {
      void res.body?.cancel().catch(() => undefined);
      return { state: "failed", message: `Modal: the result is ${declared} bytes, over the ${this.maxBytes} cap` };
    }
    const data = Buffer.from(await res.arrayBuffer());
    if (data.length > this.maxBytes) return { state: "failed", message: `Modal: the result is over the ${this.maxBytes} byte cap` };
    if (!data.length) throw new ProviderFailed("modal", "Modal answered with no audio");
    const done: Done = { state: "done", providerJobId: callId, outputs: [{ data, contentType: type || "audio/flac" }] };
    const gpuSeconds = Number(res.headers.get("x-gpu-seconds"));
    if (Number.isFinite(gpuSeconds) && gpuSeconds > 0 && handle.per === "gpu_second") done.units = gpuSeconds;
    return done;
  }

  /** Apps with a /cancel endpoint. Elsewhere a spawned call runs to its own timeout; leaving it costs at most that. */
  static readonly CANCELS: readonly string[] = ["blender-render"];

  async cancel(handle: Record<string, unknown>, signal: AbortSignal): Promise<void> {
    const app = String(handle.app ?? "");
    if (!ModalAdapter.CANCELS.includes(app)) return;
    await this.http.request(`${this.base(app)}/cancel/${encodeURIComponent(String(handle.callId))}`, { method: "POST", headers: this.headers() }, signal, "Modal");
  }

  async download(url: string, signal: AbortSignal): Promise<Response> {
    return safeFetch(this.fetchImpl, url, { hosts: MODAL_FILE_HOSTS, headersFor: () => this.headers() }, signal, { resolve: this.resolve, provider: "modal" });
  }

  async check(signal: AbortSignal): Promise<void> {
    await this.http.json(`${this.base("voice-enhance")}/health`, { headers: this.headers() }, signal, "Modal");
  }
}
