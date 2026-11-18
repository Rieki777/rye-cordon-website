// What can go wrong with a provider call, as four clear types. The layer
// decides the money from the type: refused and rate limited were turned away
// before any work (the reservation is released); failed and timed out may
// have cost money (the reservation is settled at its estimate).

export type ProviderErrorKind = "refused" | "rate_limited" | "failed" | "timed_out";

export abstract class ProviderError extends Error {
  abstract readonly kind: ProviderErrorKind;
  readonly provider: string;
  /** The HTTP status, when there was one. */
  readonly status: number | null;
  providerJobId: string | null = null;

  constructor(provider: string, message: string, status: number | null = null) {
    super(message);
    this.provider = provider;
    this.status = status;
  }
}

/** Turned away before any work: bad input, a bad key, no credit, moderation, an op the route can't do. */
export class ProviderRefused extends ProviderError {
  readonly kind = "refused" as const;
}

/** Too many requests (429), or another run is submitting the same call right now. */
export class ProviderRateLimited extends ProviderError {
  readonly kind = "rate_limited" as const;
  readonly retryAfterMs: number;

  constructor(provider: string, message: string, retryAfterMs = 30_000, status: number | null = 429) {
    super(provider, message, status);
    this.retryAfterMs = retryAfterMs;
  }
}

/** A 5xx, a job that failed at the provider, or an answer we can't read. */
export class ProviderFailed extends ProviderError {
  readonly kind = "failed" as const;
}

/** Still not done at the route's deadline, counted from submit. */
export class ProviderTimedOut extends ProviderError {
  readonly kind = "timed_out" as const;
}

/** Rebuilds a saved error with its type, so a rethrow from a call's row reads the same as the first throw. */
export function providerError(kind: ProviderErrorKind, provider: string, message: string, status: number | null = null): ProviderError {
  switch (kind) {
    case "refused":
      return new ProviderRefused(provider, message, status);
    case "rate_limited":
      return new ProviderRateLimited(provider, message, 30_000, status);
    case "timed_out":
      return new ProviderTimedOut(provider, message, status);
    default:
      return new ProviderFailed(provider, message, status);
  }
}

/** "Retry-After: 12" (seconds) or an HTTP date, as milliseconds. */
export function retryAfterMs(header: string | null, fallbackMs = 30_000): number {
  if (!header) return fallbackMs;
  const secs = Number(header);
  if (Number.isFinite(secs)) return Math.max(0, secs * 1000);
  const at = Date.parse(header);
  return Number.isFinite(at) ? Math.max(0, at - Date.now()) : fallbackMs;
}

/** An HTTP status as one of the four types: 429 rate limited, other 4xx refused, the rest failed. */
export function errorForStatus(provider: string, status: number, message: string, retryAfter: string | null = null): ProviderError {
  if (status === 429) return new ProviderRateLimited(provider, message, retryAfterMs(retryAfter), status);
  if (status >= 400 && status < 500 && status !== 408) return new ProviderRefused(provider, message, status);
  return new ProviderFailed(provider, message, status);
}
