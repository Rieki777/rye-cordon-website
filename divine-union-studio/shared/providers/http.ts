// The HTTP every adapter shares: errors mapped to the four provider error
// types, with a short one-line excerpt of the answer and every key scrubbed
// out of anything that could reach a log, Telegram or Sentry.
import { ProviderFailed, errorForStatus } from "./errors.ts";

/** Removes every secret from a piece of text. */
export function scrub(text: string, secrets: readonly string[]): string {
  let out = text;
  for (const s of secrets) if (s && s.length >= 4) out = out.split(s).join("[key]");
  return out;
}

/** The answer's first words on one line: enough to name the problem, too little to carry a payload. */
export function excerpt(body: string, max = 160): string {
  return body.replace(/\s+/g, " ").trim().slice(0, max);
}

export class ProviderHttp {
  readonly provider: string;
  private readonly fetchImpl: typeof fetch;
  private readonly secrets: readonly string[];

  constructor(provider: string, fetchImpl: typeof fetch, secrets: readonly string[]) {
    this.provider = provider;
    this.fetchImpl = fetchImpl;
    this.secrets = secrets;
  }

  scrub(text: string): string {
    return scrub(text, this.secrets);
  }

  /**
   * The response if it is 2xx; otherwise the right ProviderError. A stop
   * rethrows as is. Redirects are never followed: these requests carry a
   * key, and a redirect would carry it to another host. A 3xx fails.
   */
  async request(url: string, init: RequestInit, signal: AbortSignal, label = this.provider): Promise<Response> {
    let res: Response;
    try {
      res = await this.fetchImpl(url, { ...init, redirect: "manual", signal });
    } catch (err) {
      if (signal.aborted) throw signal.reason ?? err;
      throw new ProviderFailed(this.provider, this.scrub(`${label}: ${err instanceof Error ? err.message : String(err)}`));
    }
    if (res.ok) return res;
    const body = await res.text().catch(() => "");
    const message = this.scrub(`${label} ${res.status}: ${excerpt(body)}`.trim());
    throw errorForStatus(this.provider, res.status, message, res.headers.get("retry-after"));
  }

  async json<T>(url: string, init: RequestInit, signal: AbortSignal, label?: string): Promise<{ body: T; res: Response }> {
    const res = await this.request(url, init, signal, label);
    const text = await res.text();
    try {
      return { body: (text ? JSON.parse(text) : {}) as T, res };
    } catch {
      throw new ProviderFailed(this.provider, this.scrub(`${label ?? this.provider}: an answer that isn't JSON: ${excerpt(text, 80)}`));
    }
  }
}
