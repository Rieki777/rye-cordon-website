// The provider layer: every paid generation or enhancement call goes through
// here. docs/plans/wp-0.6-providers.md has the design; in short:
//
//   const shot = await deps.providers.video.generate("performance", { prompt, durationSec: 8 }, {
//     lane: "seeds", purpose: "shot 3", key: paidCallKey(job, "shot-3"), signal, subject: orderId,
//   });
//   shot.assets[0].r2Key   // the clip, already in R2
//
// For each call, under its idempotency key:
// 1. A saved row decides first: succeeded hands back the result (free);
//    running polls the saved job id (free); failed or timed out rethrows
//    (money may have gone, so that key never submits again); refused, rate
//    limited and interrupted spent nothing, so they submit again.
// 2. Estimate from the route's price, take the provider's semaphore slot,
//    reserve in the ledger (BudgetExceeded stops it here), write the row.
// 3. Submit. Save the provider's job id before the first poll.
// 4. Poll until done or the route's deadline (counted from submit).
// 5. Copy every output to R2, then settle at the real cost (reported cost,
//    reported usage times the price, or the estimate). One poller wins.
// Refused and rate limited release the reservation; anything else that may
// have cost money settles at the estimate. A stop (shutdown, a lost lease)
// leaves the reservation open for the retry.
import { Readable } from "node:stream";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import { setTimeout as sleepFor } from "node:timers/promises";
import { ulid } from "ulid";
import type { BlobStore } from "../blob.ts";
import type { MonthlyBudgets } from "../config.ts";
import type { Db } from "../db/client.ts";
import { ensureJob } from "../jobs.ts";
import { isLaneId } from "../lanes.ts";
import { recordSafely, release, reserve, settle } from "../ledger.ts";
import { errorText } from "../notify.ts";
import type { Adapter, AdapterRequest, Done, Output, ResolvedInput } from "./adapter.ts";
import { QUIET_MS, beginAttempt, callById, callByKey, isDuplicateKey, touchCall, updateCall, type ProviderCall } from "./calls.ts";
import { ProviderError, ProviderFailed, ProviderRateLimited, ProviderRefused, ProviderTimedOut, providerError, type ProviderErrorKind } from "./errors.ts";
import { DEFAULT_ROUTES, PROVIDER_CONCURRENCY, estimateUsd, resolveTarget, targetFor, type ResolvedTarget, type Route, type Routes } from "./routes.ts";
import { Semaphore } from "./semaphore.ts";
import type {
  Asset,
  CallContext,
  Embed,
  Enhance,
  GenericInput,
  Gpu,
  ImageGen,
  MediaRef,
  Music,
  Op,
  ProviderId,
  ProviderResult,
  Sfx,
  Submission,
  VideoGen,
  Voice,
} from "./types.ts";

/** The env var each provider's key comes from, for "isn't set up" errors. */
export const KEY_VARS: Record<ProviderId, string> = {
  replicate: "REPLICATE_API_TOKEN",
  fal: "FAL_KEY",
  gemini: "GEMINI_API_KEY",
  elevenlabs: "ELEVENLABS_API_KEY",
  auphonic: "AUPHONIC_API_KEY",
  modal: "MODAL_TOKEN_ID and MODAL_TOKEN_SECRET",
};

export type LayerDeps = {
  db: Db;
  timeZone: string;
  budgets: MonthlyBudgets;
  /** Every output is copied here. */
  blobs: BlobStore;
  /** Only the providers whose keys are set. */
  adapters: Partial<Record<ProviderId, Adapter>>;
  routes?: Routes;
  concurrency?: Partial<Record<ProviderId, number>>;
  clock?: () => Date;
  /** Waits between polls. Tests skip the wait. */
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
};

/** One side of a shadow run. */
export type Tagged =
  | { role: "primary" | "candidate"; route: string; provider: ProviderId; model: string; ok: true; result: ProviderResult }
  | { role: "primary" | "candidate"; route: string; provider: ProviderId; model: string; ok: false; error: unknown };
export type ShadowResult = { primary: Tagged; candidate: Tagged | null };

/** Presigned input links last this long: a busy queue can take hours to start. */
const INPUT_LINK_TTL_S = 12 * 3600;
/** A row still `submitting` after this was left by a run that crashed mid-submit. */
const STALE_SUBMIT_MS = QUIET_MS;

const round6 = (n: number): number => Math.round(n * 1e6) / 1e6;

const EXT: Record<string, string> = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
  "audio/flac": "flac",
  "audio/ogg": "ogg",
  "audio/aac": "aac",
  "audio/mp4": "m4a",
};

function extensionOf(contentType: string | null, url: string | null): string {
  const ct = contentType?.split(";")[0]?.trim().toLowerCase();
  if (ct && EXT[ct]) return EXT[ct];
  const fromUrl = url ? /\.([a-z0-9]{2,5})(?:$|\?)/i.exec(new URL(url).pathname)?.[1] : undefined;
  return fromUrl?.toLowerCase() ?? "bin";
}

function asProviderError(err: unknown, provider: string): ProviderError {
  if (err instanceof ProviderError) return err;
  return new ProviderFailed(provider, `${provider}: ${errorText(err)}`);
}

/** The route a row ran under: a candidate's rows are named "<route>/candidate". */
function routeFor(routes: Routes, name: string): { route: Route } | null {
  const [base, side] = name.split("/");
  const route = base ? routes[base] : undefined;
  if (!route) return null;
  if (side === "candidate") return route.candidate ? { route: { ...route, ...route.candidate, candidate: undefined } } : null;
  return { route };
}

export class ProviderLayer {
  readonly routes: Routes;
  private readonly deps: LayerDeps;
  private readonly sem = new Semaphore();
  private readonly clock: () => Date;
  private readonly sleep: (ms: number, signal: AbortSignal) => Promise<void>;

  readonly image: ImageGen;
  readonly video: VideoGen;
  readonly voice: Voice;
  readonly music: Music;
  readonly sfx: Sfx;
  readonly enhance: Enhance;
  readonly gpu: Gpu;
  readonly embed: Embed;

  constructor(deps: LayerDeps) {
    this.deps = deps;
    this.routes = deps.routes ?? DEFAULT_ROUTES;
    this.clock = deps.clock ?? (() => new Date());
    this.sleep = deps.sleep ?? ((ms, signal) => sleepFor(ms, undefined, { signal }));
    this.image = {
      generate: (input, call, route = "stills") => this.run(route, input.refs?.length ? "image.withRefs" : "image.generate", input, call),
    };
    this.video = {
      generate: (route, input, call) => this.run(route, "video.generate", input, call),
      imageToVideo: (route, input, call) => this.run(route, "video.imageToVideo", input, call),
      transform: (route, input, call) => this.run(route, "video.transform", input, call),
      extend: (route, input, call) => this.run(route, "video.extend", input, call),
      submit: (route, op, input, call) => this.submit(route, op, input, call),
    };
    this.voice = {
      tts: (input, call, route = "voice") => this.run(route, "voice.tts", input, call),
      isolate: (input, call, route = "isolate") => this.run(route, "voice.isolate", input, call),
    };
    this.music = { compose: (input, call, route = "music") => this.run(route, "music.compose", input, call) };
    this.sfx = { generate: (input, call, route = "sfx") => this.run(route, "sfx.generate", input, call) };
    this.enhance = {
      clean: (input, call, route = "enhance") => {
        // Auphonic is optional: with no key the audio goes on as it came, free.
        const r = this.routes[route];
        if (r?.provider === "auphonic" && !this.deps.adapters.auphonic) return Promise.resolve(this.skipped(route, r, input.audio));
        return this.run(route, "enhance.clean", input, call);
      },
    };
    this.gpu = { run: (input, call, route = "gpu") => this.run(route, "gpu.run", input, call) };
    this.embed = {
      embed: async (input, call, route = "embed") => {
        const res = await this.run(route, "embed.text", input, call);
        return { ...res, data: (res.data ?? []) as number[][] };
      },
    };
  }

  /** True when the provider's key is set. */
  configured(provider: ProviderId): boolean {
    return this.deps.adapters[provider] !== undefined;
  }

  /** The adapters whose keys are set, for the live checks. */
  adapters(): Adapter[] {
    return Object.values(this.deps.adapters).filter((a): a is Adapter => a !== undefined);
  }

  // ---- The call ------------------------------------------------------------

  /** Runs an op on a route to the end: submit, poll, R2, settle. */
  async run(routeName: string, op: Op, input: GenericInput, call: CallContext): Promise<ProviderResult> {
    return this.runOn(routeName, this.route(routeName), op, input, call);
  }

  /**
   * Runs the route and its shadow candidate at once (package 0.8). The
   * candidate pays under `<key>:shadow`. Neither side throws; each comes back tagged.
   */
  async runWithShadow(routeName: string, op: Op, input: GenericInput, call: CallContext): Promise<ShadowResult> {
    const route = this.route(routeName);
    const tag = async (role: "primary" | "candidate", name: string, r: Route, c: CallContext): Promise<Tagged> => {
      const t = resolveTarget(r, op);
      const base = { role, route: name, provider: t.provider, model: t.model };
      try {
        return { ...base, ok: true, result: await this.runOn(name, r, op, input, c) };
      } catch (error) {
        return { ...base, ok: false, error };
      }
    };
    const primary = tag("primary", routeName, route, call);
    const candidate = route.candidate
      ? tag("candidate", `${routeName}/candidate`, { ...route, ...route.candidate, candidate: undefined }, {
          ...call,
          key: `${call.key}:shadow`,
          purpose: `${call.purpose} (shadow)`.slice(0, 64),
        })
      : Promise.resolve(null);
    return { primary: await primary, candidate: await candidate };
  }

  /**
   * Submits and returns: done already (a fast or synchronous provider), or
   * running, with a provider_poll job that polls it to the end. The result
   * is then resultOf(key). parentJobId makes the poll job its child.
   */
  async submit(routeName: string, op: Op, input: GenericInput, call: CallContext & { parentJobId?: string | null }): Promise<Submission> {
    const route = this.route(routeName);
    const target = targetFor(route, op, routeName);
    const adapter = this.adapterFor(target.provider);
    const existing = await callByKey(this.deps.db, call.key);
    if (existing) {
      if (existing.status === "succeeded") return { state: "done", result: this.toResult(existing) };
      if (existing.status === "running") return this.running(existing, call);
      this.rejectExisting(existing);
    }
    const free = await this.sem.acquire(target.provider, this.limit(target.provider), call.signal);
    try {
      const started = await this.start(existing, routeName, route, target, adapter, op, input, call, "job");
      if (started.result) return { state: "done", result: started.result };
      return this.running(started.row, call);
    } finally {
      free();
    }
  }

  /** A finished call's result by its key: null while it runs; its error if it failed. */
  async resultOf(key: string): Promise<ProviderResult | null> {
    const row = await callByKey(this.deps.db, key);
    if (!row) return null;
    if (row.status === "succeeded") return this.toResult(row);
    if (row.status === "failed" || row.status === "timed_out") throw this.savedError(row);
    return null;
  }

  /**
   * One poll of a job-mode call, for the provider_poll job. "running" says
   * when to look again; "idle" means there is nothing to poll (it never got
   * a job id). A failure throws its ProviderError.
   */
  async pollOnce(
    callId: string,
    signal: AbortSignal,
  ): Promise<{ state: "running"; retryMs: number } | { state: "done"; result: ProviderResult } | { state: "idle" }> {
    const row = await callById(this.deps.db, callId);
    if (!row) return { state: "idle" };
    if (row.status === "succeeded") return { state: "done", result: this.toResult(row) };
    if (row.status === "failed" || row.status === "timed_out") throw this.savedError(row);
    if (row.status !== "running") return { state: "idle" };
    const found = routeFor(this.routes, row.route);
    const pollMs = found?.route.pollMs ?? 10_000;
    const step = await this.pollStep(row, this.adapterFor(row.provider as ProviderId), found?.route ?? null, signal);
    return step.state === "done" ? step : { state: "running", retryMs: pollMs };
  }

  /** A poll job that ran out of tries: the call fails at its estimate. */
  async failCall(callId: string, message: string): Promise<boolean> {
    const row = await callById(this.deps.db, callId);
    if (!row || row.status !== "running") return false;
    return this.fail(row, "failed", message, null, row.estimateUsd);
  }

  // ---- Inside ----------------------------------------------------------------

  private route(name: string): Route {
    const route = this.routes[name];
    if (!route) throw new ProviderRefused("router", `No route "${name}"`);
    return route;
  }

  private limit(provider: ProviderId): number {
    return this.deps.concurrency?.[provider] ?? PROVIDER_CONCURRENCY[provider];
  }

  private adapterFor(provider: ProviderId): Adapter {
    const adapter = this.deps.adapters[provider];
    if (!adapter) throw new ProviderRefused(provider, `${provider} isn't set up: set ${KEY_VARS[provider]}`);
    return adapter;
  }

  private async runOn(routeName: string, route: Route, op: Op, input: GenericInput, call: CallContext): Promise<ProviderResult> {
    const target = targetFor(route, op, routeName);
    const adapter = this.adapterFor(target.provider);
    const existing = await callByKey(this.deps.db, call.key);
    if (existing?.status === "succeeded") return this.toResult(existing);
    if (existing && existing.status !== "running") this.rejectExisting(existing);
    const free = await this.sem.acquire(target.provider, this.limit(target.provider), call.signal);
    try {
      if (existing?.status === "running") return await this.pollToEnd(existing, adapter, route, call.signal);
      const started = await this.start(existing, routeName, route, target, adapter, op, input, call, "inline");
      if (started.result) return started.result;
      return await this.pollToEnd(started.row, adapter, route, call.signal);
    } finally {
      free();
    }
  }

  /** Throws for a row that must not submit again; returns for one that may. */
  private rejectExisting(row: ProviderCall): void {
    if (row.status === "failed" || row.status === "timed_out") throw this.savedError(row);
    if (row.status === "submitting" && this.clock().getTime() - row.updatedAt.getTime() < STALE_SUBMIT_MS) {
      throw new ProviderRateLimited(row.provider, `${row.provider}: another run is submitting this call (${row.purpose}); try again shortly`, 60_000, null);
    }
  }

  private savedError(row: ProviderCall): ProviderError {
    const err = providerError((row.errorKind as ProviderErrorKind | null) ?? "failed", row.provider, row.error ?? `${row.provider}: the call failed`, row.errorStatus);
    err.providerJobId = row.providerJobId;
    return err;
  }

  private async resolveRef(ref: MediaRef | undefined): Promise<string | undefined> {
    if (!ref) return undefined;
    return "url" in ref ? ref.url : this.deps.blobs.presignGet(ref.r2Key, INPUT_LINK_TTL_S);
  }

  private async request(op: Op, target: ResolvedTarget, input: GenericInput): Promise<AdapterRequest> {
    const { image, video, audio, refs, ...rest } = input;
    const resolved: ResolvedInput = { ...rest };
    if (image) resolved.image = await this.resolveRef(image);
    if (video) resolved.video = await this.resolveRef(video);
    if (audio) resolved.audio = await this.resolveRef(audio);
    if (refs) resolved.refs = (await Promise.all(refs.map((r) => this.resolveRef(r)))).filter((u): u is string => !!u);
    return { op, model: target.model, params: target.params, inputs: target.inputs, input: resolved, pricePer: target.price.per };
  }

  /** Reserve, write the row, submit, save the job id. A synchronous provider comes back done. */
  private async start(
    existing: ProviderCall | null,
    routeName: string,
    route: Route,
    target: ResolvedTarget,
    adapter: Adapter,
    op: Op,
    input: GenericInput,
    call: CallContext,
    mode: "inline" | "job",
  ): Promise<{ row: ProviderCall; result?: ProviderResult }> {
    const { db } = this.deps;
    const req = await this.request(op, target, input);
    const estimate = estimateUsd(target.price, input);
    const note = `${call.purpose}: ${routeName}, ${target.model}`;
    const reservation = await reserve(
      { db, timeZone: this.deps.timeZone, budgets: this.deps.budgets },
      { lane: call.lane, provider: target.provider, estimateUsd: estimate, key: call.key, subject: call.subject ?? null, jobId: call.jobId ?? null, note },
      this.clock(),
    );
    const id = existing?.id ?? ulid();
    const fields = {
      id,
      idempotencyKey: call.key,
      laneId: call.lane ?? "reserve",
      purpose: call.purpose.slice(0, 64),
      route: routeName,
      provider: target.provider,
      model: target.model,
      op,
      mode,
      ledgerKey: reservation.key,
      estimateUsd: estimate,
      subject: call.subject ?? null,
      jobId: call.jobId ?? null,
    };
    let won: boolean;
    try {
      won = await beginAttempt(db, fields, this.clock(), existing);
    } catch (err) {
      if (!isDuplicateKey(err)) throw err;
      won = false;
    }
    if (!won) {
      await recordSafely(target.provider, () => release(db, reservation.key));
      throw new ProviderRateLimited(target.provider, `${target.provider}: another run is submitting this call (${call.purpose}); try again shortly`, 60_000, null);
    }
    let row = (await callById(db, id)) as ProviderCall;
    let submitted: Awaited<ReturnType<Adapter["submit"]>>;
    try {
      submitted = await adapter.submit(req, call.signal);
    } catch (err) {
      if (call.signal.aborted) {
        // We can't know whether it reached the provider: the reservation stays
        // open, and the retry's reserve books it provisionally at the estimate.
        await updateCall(db, id, ["submitting"], { status: "interrupted", error: errorText(err).slice(0, 2000) }, this.clock());
        throw err;
      }
      const pe = asProviderError(err, target.provider);
      await this.fail(row, pe.kind, pe.message, pe.status, pe.kind === "refused" || pe.kind === "rate_limited" ? null : estimate);
      throw pe;
    }
    if (submitted.state === "running") {
      const now = this.clock();
      await updateCall(
        db,
        id,
        ["submitting"],
        { status: "running", providerJobId: submitted.providerJobId, handle: submitted.handle, submittedAt: now, deadlineAt: new Date(now.getTime() + route.maxWaitMs) },
        now,
      );
      row = (await callById(db, id)) as ProviderCall;
      return { row };
    }
    return { row, result: await this.finish(row, submitted, target.price, call.signal) };
  }

  private async pollToEnd(row: ProviderCall, adapter: Adapter, route: Route, signal: AbortSignal): Promise<ProviderResult> {
    for (;;) {
      const step = await this.pollStep(row, adapter, route, signal);
      if (step.state === "done") return step.result;
      await this.sleep(route.pollMs, signal);
    }
  }

  private async pollStep(
    row: ProviderCall,
    adapter: Adapter,
    route: Route | null,
    signal: AbortSignal,
  ): Promise<{ state: "running" } | { state: "done"; result: ProviderResult }> {
    const { db } = this.deps;
    const handle = row.handle ?? {};
    const now = this.clock();
    if (row.deadlineAt && now.getTime() >= row.deadlineAt.getTime()) {
      await adapter.cancel(handle, signal).catch(() => undefined);
      const waited = route ? `${Math.round(route.maxWaitMs / 60_000)} minutes` : "its deadline";
      const message = `${row.provider}: ${row.purpose} was still running after ${waited} (job ${row.providerJobId}), so it was cancelled`;
      await this.fail(row, "timed_out", message, null, row.estimateUsd);
      throw this.savedError({ ...row, errorKind: "timed_out", error: message });
    }
    let r: Awaited<ReturnType<Adapter["poll"]>>;
    try {
      r = await adapter.poll(handle, signal);
    } catch (err) {
      if (signal.aborted) throw err;
      const pe = asProviderError(err, row.provider);
      if (pe.kind === "refused") {
        // The provider has no such job any more (a 404, say): it can't finish.
        await this.fail(row, "failed", pe.message, pe.status, row.estimateUsd);
        throw this.savedError({ ...row, errorKind: "failed", error: pe.message, errorStatus: pe.status });
      }
      // A 5xx, a rate limit or a dropped connection on a poll: the job is fine; look again.
      await touchCall(db, row.id, now);
      return { state: "running" };
    }
    if (r.state === "running") {
      await touchCall(db, row.id, now);
      return { state: "running" };
    }
    if (r.state === "failed") {
      const message = `${row.provider}: ${row.purpose} failed at the provider (job ${row.providerJobId}): ${r.message}`.slice(0, 2000);
      await this.fail(row, "failed", message, null, r.chargedUsd ?? row.estimateUsd);
      throw this.savedError({ ...row, errorKind: "failed", error: message });
    }
    const price = (route ?? routeFor(this.routes, row.route)?.route)?.price ?? null;
    const done = { ...r, providerJobId: r.providerJobId ?? row.providerJobId };
    return { state: "done", result: await this.finish(row, done, price, signal) };
  }

  /** Ends a call that didn't succeed. costUsd null: nothing spent, release; else settle at it. One writer wins. */
  private async fail(row: ProviderCall, kind: ProviderErrorKind, message: string, status: number | null, costUsd: number | null): Promise<boolean> {
    const { db } = this.deps;
    const statusOf = { refused: "refused", rate_limited: "rate_limited", failed: "failed", timed_out: "timed_out" } as const;
    const won = await updateCall(
      db,
      row.id,
      ["submitting", "running"],
      {
        status: statusOf[kind],
        error: message.slice(0, 2000),
        errorKind: kind,
        errorStatus: status,
        costUsd: costUsd === null ? null : round6(costUsd),
        finishedAt: this.clock(),
      },
      this.clock(),
    );
    if (won && row.ledgerKey) {
      const key = row.ledgerKey;
      await recordSafely(row.provider, () =>
        costUsd === null ? release(db, key) : settle(db, key, round6(costUsd), { note: `${row.purpose}: ${kind.replace("_", " ")}` }),
      );
    }
    return won;
  }

  /** Outputs to R2, then the cost, then the row. Only the winner of the update settles. */
  private async finish(row: ProviderCall, done: Done, price: Route["price"] | null, signal: AbortSignal): Promise<ProviderResult> {
    const { db } = this.deps;
    let assets: Asset[];
    try {
      assets = await this.persist(row, done.outputs, signal);
    } catch (err) {
      if (signal.aborted) throw err;
      const message = `${row.provider}: ${row.purpose} finished, but its output couldn't be saved to R2: ${errorText(err)}`;
      // A running job's output can be fetched again on the next poll; a synchronous answer is gone.
      if (row.status === "running") throw new ProviderFailed(row.provider, message);
      const cost = this.costOf(done, price, row.estimateUsd);
      await this.fail(row, "failed", message, null, cost);
      throw this.savedError({ ...row, errorKind: "failed", error: message });
    }
    const costUsd = this.costOf(done, price, row.estimateUsd);
    const won = await updateCall(
      db,
      row.id,
      ["submitting", "running"],
      { status: "succeeded", providerJobId: done.providerJobId, assets, data: done.data ?? null, costUsd, finishedAt: this.clock() },
      this.clock(),
    );
    if (!won) {
      // Another poller finished it first, and settled it.
      const now = await callById(db, row.id);
      if (now?.status === "succeeded") return this.toResult(now);
      throw new ProviderFailed(row.provider, `${row.provider}: ${row.purpose} changed while it was being finished (${now?.status ?? "gone"})`);
    }
    if (row.ledgerKey) {
      const key = row.ledgerKey;
      await recordSafely(row.provider, () => settle(db, key, costUsd, { note: `${row.purpose}: ${row.route}, ${row.model}` }));
    }
    return this.toResult((await callById(db, row.id)) as ProviderCall);
  }

  private costOf(done: Done, price: Route["price"] | null, estimate: number): number {
    if (done.costUsd !== undefined && Number.isFinite(done.costUsd)) return round6(Math.max(0, done.costUsd));
    if (done.units !== undefined && Number.isFinite(done.units) && price) return round6(Math.max(0, done.units) * price.usd);
    return round6(estimate);
  }

  private async persist(row: ProviderCall, outputs: Output[], signal: AbortSignal): Promise<Asset[]> {
    const adapter = this.adapterFor(row.provider as ProviderId);
    const base = `providers/${row.laneId}/${row.id}`;
    const assets: Asset[] = [];
    for (const [i, out] of outputs.entries()) {
      if ("data" in out) {
        const key = `${base}/${i}.${extensionOf(out.contentType, null)}`;
        await this.deps.blobs.put(key, out.data, out.contentType);
        assets.push({ r2Key: key, url: null, contentType: out.contentType });
        continue;
      }
      const res = await adapter.download(out.url, signal);
      if (!res.ok || !res.body) throw new Error(`downloading output ${i} answered ${res.status}`);
      const contentType = out.contentType ?? res.headers.get("content-type")?.split(";")[0]?.trim() ?? null;
      const key = `${base}/${i}.${extensionOf(contentType, out.url)}`;
      await this.deps.blobs.putStream(key, Readable.fromWeb(res.body as WebReadableStream), contentType ?? "application/octet-stream");
      assets.push({ r2Key: key, url: out.url, contentType });
    }
    return assets;
  }

  private async running(row: ProviderCall, call: CallContext & { parentJobId?: string | null }): Promise<Submission> {
    const job = await ensureJob(this.deps.db, {
      kind: "provider_poll",
      subject: row.id,
      laneId: isLaneId(row.laneId) ? row.laneId : null,
      parentId: call.parentJobId ?? null,
      maxAttempts: 10,
    });
    return { state: "running", callId: row.id, pollJobId: job.id };
  }

  private toResult(row: ProviderCall): ProviderResult {
    return {
      callId: row.id,
      route: row.route,
      provider: row.provider as ProviderId,
      model: row.model,
      op: row.op as Op,
      providerJobId: row.providerJobId,
      assets: row.assets ?? [],
      costUsd: row.costUsd ?? 0,
      estimateUsd: row.estimateUsd,
      ...(row.data !== null && row.data !== undefined ? { data: row.data } : {}),
    };
  }

  private skipped(routeName: string, route: Route, audio: MediaRef): ProviderResult {
    return {
      callId: "",
      route: routeName,
      provider: route.provider,
      model: route.model,
      op: "enhance.clean",
      providerJobId: null,
      assets: [{ r2Key: "r2Key" in audio ? audio.r2Key : null, url: "url" in audio ? audio.url : null, contentType: null }],
      costUsd: 0,
      estimateUsd: 0,
      skipped: true,
    };
  }
}
