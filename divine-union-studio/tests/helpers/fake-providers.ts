// A fake adapter for every provider, so no test ever calls a real API. Each
// one is scripted: what submit answers, then what each poll answers, and it
// counts every submit, poll, cancel and download.
import type { Adapter, AdapterRequest, Done, Failed, Running } from "../../shared/providers/adapter.ts";
import { ProviderLayer, type LayerDeps } from "../../shared/providers/layer.ts";
import { PROVIDERS, type ProviderId } from "../../shared/providers/types.ts";
import { DEFAULT_MONTHLY_BUDGETS } from "../../shared/config.ts";
import type { Db } from "../../shared/db/client.ts";
import { MemoryBlobStore } from "./fake-storage.ts";

type Step<T> = T | Error | ((req: AdapterRequest) => T | Promise<T>);

export const doneWith = (urls: string[], extra: Partial<Done> = {}): Done => ({
  state: "done",
  providerJobId: extra.providerJobId ?? null,
  outputs: urls.map((url) => ({ url, contentType: "video/mp4" })),
  ...extra,
});

export class FakeAdapter implements Adapter {
  readonly provider: ProviderId;
  readonly submits: AdapterRequest[] = [];
  /** The signal each submit got: the submit's own timeout, never the shutdown signal. */
  readonly signals: AbortSignal[] = [];
  readonly polls: Record<string, unknown>[] = [];
  readonly cancels: Record<string, unknown>[] = [];
  readonly downloads: string[] = [];
  checks = 0;
  /** What each submit answers, in order; the last one repeats. Default: running as `<provider>-job-<n>`. */
  submitScript: Step<Done | Running>[] = [];
  /** What each poll answers, in order; the last one repeats. Default: done with one video link. */
  pollScript: Step<Done | Running | Failed>[] = [];
  checkError: Error | null = null;
  /** Bytes each download returns, by link. Default: "media:<url>". */
  readonly files = new Map<string, { body: Buffer; contentType: string }>();

  constructor(provider: ProviderId) {
    this.provider = provider;
  }

  private async play<T>(script: Step<T>[], n: number, req: AdapterRequest | null, fallback: () => T): Promise<T> {
    const step = script.length ? script[Math.min(n, script.length - 1)] : undefined;
    if (step === undefined) return fallback();
    if (step instanceof Error) throw step;
    if (typeof step === "function") return (step as (r: AdapterRequest) => T | Promise<T>)(req as AdapterRequest);
    return structuredClone(step);
  }

  async submit(req: AdapterRequest, signal: AbortSignal): Promise<Done | Running> {
    signal.throwIfAborted();
    this.submits.push(req);
    this.signals.push(signal);
    const n = this.submits.length;
    return this.play(this.submitScript, n - 1, req, () => ({
      state: "running",
      providerJobId: `${this.provider}-job-${n}`,
      handle: { id: `${this.provider}-job-${n}` },
    }));
  }

  async poll(handle: Record<string, unknown>, signal: AbortSignal): Promise<Done | Running | Failed> {
    signal.throwIfAborted();
    this.polls.push(handle);
    return this.play(this.pollScript, this.polls.length - 1, null, () =>
      doneWith([`https://cdn.${this.provider}.test/${String(handle.id)}.mp4`], { providerJobId: String(handle.id) }),
    );
  }

  async cancel(handle: Record<string, unknown>): Promise<void> {
    this.cancels.push(handle);
  }

  async download(url: string, signal: AbortSignal): Promise<Response> {
    signal.throwIfAborted();
    this.downloads.push(url);
    const file = this.files.get(url) ?? { body: Buffer.from(`media:${url}`), contentType: "video/mp4" };
    return new Response(new Uint8Array(file.body), { headers: { "content-type": file.contentType } });
  }

  async check(): Promise<void> {
    this.checks++;
    if (this.checkError) throw this.checkError;
  }
}

export type FakeAdapters = Record<ProviderId, FakeAdapter>;

export function fakeAdapters(): FakeAdapters {
  return Object.fromEntries(PROVIDERS.map((p) => [p, new FakeAdapter(p)])) as FakeAdapters;
}

/** A clock tests can move. */
export class FakeClock {
  now: Date;
  constructor(start = new Date("2026-11-17T20:00:00Z")) {
    this.now = new Date(start);
  }
  advance(ms: number): void {
    this.now = new Date(this.now.getTime() + ms);
  }
}

/**
 * The real layer over fake adapters, an in-memory R2 and the test database.
 * Polls don't wait: sleep just moves the fake clock.
 */
export function makeTestLayer(db: Db, over: Partial<LayerDeps> & { without?: ProviderId[] } = {}) {
  const adapters = fakeAdapters();
  const clock = new FakeClock();
  const { without = [], blobs: given, ...rest } = over;
  const blobs = (given as MemoryBlobStore | undefined) ?? new MemoryBlobStore();
  const layer = new ProviderLayer({
    db,
    timeZone: "America/Los_Angeles",
    budgets: DEFAULT_MONTHLY_BUDGETS,
    blobs,
    adapters: Object.fromEntries(Object.entries(adapters).filter(([p]) => !without.includes(p as ProviderId))),
    clock: () => clock.now,
    sleep: async (ms, signal) => {
      signal.throwIfAborted();
      clock.advance(ms);
    },
    // A fake ffprobe: every file we hold is a minute long.
    probeDurationSec: async () => 60,
    ...rest,
  });
  return { layer, adapters, blobs, clock };
}
