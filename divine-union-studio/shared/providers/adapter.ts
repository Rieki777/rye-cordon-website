// What every provider adapter does, so the layer drives them all the same
// way: submit, poll a saved handle, cancel, download an output, and one free
// call for /check. Adapters only talk HTTP; the layer owns the ledger, the
// provider_calls row, the semaphore and R2.
import type { InputMapping, PriceUnit } from "./routes.ts";
import type { GenericInput, Op, ProviderId } from "./types.ts";

/** The input with every MediaRef turned into a link the provider can fetch. */
export type ResolvedInput = Omit<GenericInput, "image" | "video" | "audio" | "refs"> & {
  image?: string;
  video?: string;
  audio?: string;
  refs?: string[];
};

export type AdapterRequest = {
  op: Op;
  model: string;
  params: Record<string, unknown>;
  inputs: InputMapping;
  input: ResolvedInput;
  /** The route's price unit, so an adapter can report usage in it. */
  pricePer: PriceUnit;
};

/** An output: a link to fetch, or the bytes themselves (ElevenLabs answers with audio). */
export type Output = { url: string; contentType?: string } | { data: Buffer; contentType: string };

export type Done = {
  state: "done";
  providerJobId: string | null;
  outputs: Output[];
  data?: unknown;
  /** The real cost, when the provider says it. */
  costUsd?: number;
  /** Usage in the route's price unit, when the provider reports it (tokens, characters, hours as minutes). */
  units?: number;
};
/** Accepted and working. handle is everything a poll needs, saved on the call's row; never a key. */
export type Running = { state: "running"; providerJobId: string; handle: Record<string, unknown> };
/**
 * The provider ran it and it failed. chargedUsd: what that cost, when known
 * (fal bills failures at 0). units: what it used in the route's price unit,
 * when the provider reports it (Modal's GPU seconds); the layer prices it.
 */
export type Failed = { state: "failed"; message: string; chargedUsd?: number; units?: number };

export interface Adapter {
  readonly provider: ProviderId;
  submit(req: AdapterRequest, signal: AbortSignal): Promise<Done | Running>;
  poll(handle: Record<string, unknown>, signal: AbortSignal): Promise<Done | Running | Failed>;
  /** Best effort; a failure is ignored. */
  cancel(handle: Record<string, unknown>, signal: AbortSignal): Promise<void>;
  /** Fetches an output link, with the key when the provider's links need it. */
  download(url: string, signal: AbortSignal): Promise<Response>;
  /** One free call (account info, a model list) that proves the key works. Never a generation. */
  check(signal: AbortSignal): Promise<void>;
}
