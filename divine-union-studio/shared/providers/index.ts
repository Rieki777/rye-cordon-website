// Builds the real adapters from the keys that are set, and the live checks
// for /check and pnpm smoke: one free call per configured provider (account
// info or a model list, never a generation). A check's line is the
// provider's name and OK, or the error, with every key scrubbed out.
import type { Check } from "../checks.ts";
import type { Adapter } from "./adapter.ts";
import { AuphonicAdapter } from "./adapters/auphonic.ts";
import { ElevenLabsAdapter } from "./adapters/elevenlabs.ts";
import { FalAdapter } from "./adapters/fal.ts";
import { GeminiAdapter } from "./adapters/gemini.ts";
import { ModalStub } from "./adapters/modal.ts";
import { ReplicateAdapter } from "./adapters/replicate.ts";
import type { Resolver } from "./download.ts";
import { scrub } from "./http.ts";
import type { ProviderId } from "./types.ts";

export type ProviderKeys = Partial<Record<"replicate" | "fal" | "gemini" | "elevenlabs" | "auphonic", string>> & {
  modal?: { tokenId: string; tokenSecret: string };
};

/** Each provider's key env var. Modal takes two. */
export const PROVIDER_ENV: Record<Exclude<ProviderId, "modal">, string> = {
  replicate: "REPLICATE_API_TOKEN",
  fal: "FAL_KEY",
  gemini: "GEMINI_API_KEY",
  elevenlabs: "ELEVENLABS_API_KEY",
  auphonic: "AUPHONIC_API_KEY",
};

/** The keys in an environment: blank counts as unset. */
export function providerKeysFrom(env: NodeJS.ProcessEnv): ProviderKeys {
  const get = (name: string) => (env[name] ?? "").trim() || undefined;
  const keys: ProviderKeys = {};
  for (const [p, name] of Object.entries(PROVIDER_ENV) as [Exclude<ProviderId, "modal">, string][]) {
    const v = get(name);
    if (v) keys[p] = v;
  }
  const tokenId = get("MODAL_TOKEN_ID");
  const tokenSecret = get("MODAL_TOKEN_SECRET");
  if (tokenId && tokenSecret) keys.modal = { tokenId, tokenSecret };
  return keys;
}

/** resolve: how download hosts are looked up (DNS by default), so an internal address is never fetched. */
export function buildAdapters(keys: ProviderKeys, fetchImpl: typeof fetch = fetch, resolve?: Resolver): Partial<Record<ProviderId, Adapter>> {
  const out: Partial<Record<ProviderId, Adapter>> = {};
  const opts = { fetchImpl, ...(resolve ? { resolve } : {}) };
  if (keys.replicate) out.replicate = new ReplicateAdapter({ token: keys.replicate, ...opts });
  if (keys.fal) out.fal = new FalAdapter({ key: keys.fal, ...opts });
  if (keys.gemini) out.gemini = new GeminiAdapter({ key: keys.gemini, ...opts });
  if (keys.elevenlabs) out.elevenlabs = new ElevenLabsAdapter({ key: keys.elevenlabs, ...opts });
  if (keys.auphonic) out.auphonic = new AuphonicAdapter({ key: keys.auphonic, ...opts });
  if (keys.modal) out.modal = new ModalStub();
  return out;
}

/** Every secret in the keys, for scrubbing. */
export function secretsOf(keys: ProviderKeys): string[] {
  const { modal, ...rest } = keys;
  return [...Object.values(rest), ...(modal ? [modal.tokenId, modal.tokenSecret] : [])].filter((s): s is string => !!s);
}

/**
 * One free check per configured provider. Modal is a stub with no API to
 * ask yet, so it has no check.
 */
export function providerChecks(adapters: Adapter[], secrets: readonly string[], timeoutMs = 30_000): Check[] {
  return adapters
    .filter((a) => a.provider !== "modal")
    .map((a) => ({
      name: a.provider,
      run: async () => {
        try {
          await a.check(AbortSignal.timeout(timeoutMs));
        } catch (err) {
          throw new Error(scrub(err instanceof Error ? err.message : String(err), secrets));
        }
        return "OK";
      },
    }));
}
