// A fetch that only replays recorded HTTP exchanges (tests/fixtures/providers),
// in order, and fails on anything else. No test that uses it can reach the network.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect } from "vitest";

export type Exchange = {
  request: {
    method: string;
    url: string;
    /** Headers that must be there, with these values (names in any case). */
    headers?: Record<string, string>;
    /** The JSON body, exactly. */
    json?: unknown;
    /** For multipart: the form field names sent. */
    form?: string[];
  };
  response: {
    status: number;
    headers?: Record<string, string>;
    json?: unknown;
    body?: string;
    base64?: string;
  };
};

/** Every request that didn't match its recording. A test file checks this is empty after each test. */
export const replayMismatches: string[] = [];

const FIXTURES = fileURLToPath(new URL("../fixtures/providers/", import.meta.url));

export function loadFixtures(provider: string): Record<string, Exchange[]> {
  return JSON.parse(readFileSync(`${FIXTURES}${provider}.json`, "utf8")) as Record<string, Exchange[]>;
}

export class ReplayFetch {
  readonly seen: { method: string; url: string; headers: Record<string, string>; body: unknown }[] = [];
  private readonly exchanges: Exchange[];
  private next = 0;

  constructor(exchanges: Exchange[]) {
    this.exchanges = exchanges;
  }

  readonly fetch: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    const headers = Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]));
    let body: unknown = undefined;
    if (typeof init?.body === "string") body = JSON.parse(init.body);
    else if (init?.body instanceof FormData) body = { form: [...init.body.keys()] };
    this.seen.push({ method, url, headers, body });
    init?.signal?.throwIfAborted();
    const ex = this.exchanges[this.next++];
    try {
      if (!ex) throw new Error(`ReplayFetch: no recorded exchange for ${method} ${url}`);
      expect(`${method} ${url}`).toBe(`${ex.request.method} ${ex.request.url}`);
      for (const [name, value] of Object.entries(ex.request.headers ?? {})) expect(headers[name.toLowerCase()], `header ${name}`).toBe(value);
      if (ex.request.json !== undefined) expect(body).toEqual(ex.request.json);
      if (ex.request.form !== undefined) expect(body).toEqual({ form: ex.request.form });
    } catch (err) {
      // Kept apart, so an adapter that wraps the error can't hide a request that was sent wrong.
      replayMismatches.push(`${method} ${url}: ${err instanceof Error ? err.message : String(err)}`);
      throw err;
    }
    const r = ex.response;
    const payload =
      r.json !== undefined ? JSON.stringify(r.json) : r.base64 !== undefined ? new Uint8Array(Buffer.from(r.base64, "base64")) : (r.body ?? "");
    const respHeaders = { ...(r.json !== undefined ? { "content-type": "application/json" } : {}), ...(r.headers ?? {}) };
    return new Response(r.status === 204 ? null : payload, { status: r.status, headers: respHeaders });
  };

  /** Every recorded exchange was used. */
  done(): void {
    expect(this.next, "exchanges used").toBe(this.exchanges.length);
  }
}
