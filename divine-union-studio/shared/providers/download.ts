// Fetching files from providers, safely. Every output download and every
// input an adapter fetches for itself goes through safeFetch:
// - https only;
// - the host must be on the provider's allowlist ("*" for our own inputs:
//   any public host);
// - never an internal, loopback or link-local address, whether written as
//   an IP or resolved from the name;
// - redirects are followed by hand, each hop checked again, and a key
//   header goes only to the hosts headersFor names;
// - outputs are capped in bytes and must be media.
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { Readable, Transform } from "node:stream";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import { ProviderFailed, ProviderRefused } from "./errors.ts";

export type Resolver = (host: string) => Promise<string[]>;

/**
 * An output we won't keep: over the cap, not media, or on a host off the
 * list. The provider made it, so the call fails at its cost; fetching it
 * again wouldn't change anything.
 */
export class OutputRejected extends ProviderFailed {}

/** A link we never fetch: not https, off the provider's hosts, internal, or too many redirects. */
export class LinkRefused extends ProviderRefused {}

export const dnsResolver: Resolver = async (host) => (await lookup(host, { all: true })).map((a) => a.address);

export type DownloadPolicy = {
  /** Exact hosts, or "*.example.com" for its subdomains. "*" allows any public host. */
  hosts: readonly string[];
  /** Headers for this hop: a key only for the provider's own hosts. */
  headersFor?: (url: URL) => Record<string, string> | undefined;
};

/** Byte caps per kind of media. */
export type DownloadCaps = { video: number; audio: number; image: number };
export const DEFAULT_DOWNLOAD_CAPS: DownloadCaps = { video: 2 * 1024 ** 3, audio: 200 * 1024 ** 2, image: 200 * 1024 ** 2 };

const MAX_HOPS = 5;

export function hostAllowed(host: string, hosts: readonly string[]): boolean {
  const h = host.toLowerCase().replace(/\.$/, "");
  return hosts.some((p) => p === "*" || p === h || (p.startsWith("*.") && h.endsWith(p.slice(1))));
}

/** Loopback, private, link-local, carrier-grade NAT, multicast, unspecified: anything that isn't the public internet. */
export function isInternalAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a = 0, b = 0] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  if (v === 6) {
    const s = ip.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s)?.[1];
    if (mapped) return isInternalAddress(mapped);
    return s === "::" || s === "::1" || /^f[cd]/.test(s) || /^fe[89ab]/.test(s) || s.startsWith("ff");
  }
  return true;
}

/** Throws ProviderRefused unless the link is https, on the allowlist, and public. */
export async function checkUrl(raw: string, policy: DownloadPolicy, resolve: Resolver, provider: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new LinkRefused(provider, `${provider}: not a link: ${raw.slice(0, 80)}`);
  }
  const where = `${url.protocol}//${url.hostname}`;
  if (url.protocol !== "https:") throw new LinkRefused(provider, `${provider}: only https links are fetched, not ${where}`);
  if (url.username || url.password) throw new LinkRefused(provider, `${provider}: a link with a login in it is never fetched`);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal")) {
    throw new LinkRefused(provider, `${provider}: ${host} is an internal host`);
  }
  if (!hostAllowed(host, policy.hosts)) throw new LinkRefused(provider, `${provider}: ${host} isn't one of ${provider}'s file hosts`);
  const addresses = isIP(host) ? [host] : await resolve(host).catch((err: unknown) => {
    throw new LinkRefused(provider, `${provider}: couldn't resolve ${host}: ${err instanceof Error ? err.message : String(err)}`);
  });
  if (addresses.length === 0 || addresses.some(isInternalAddress)) throw new LinkRefused(provider, `${provider}: ${host} points at an internal address`);
  return url;
}

/**
 * GET a file under the policy, following up to five redirects by hand.
 * Answers that aren't 2xx are refused (4xx) or failed (5xx).
 */
export async function safeFetch(
  fetchImpl: typeof fetch,
  raw: string,
  policy: DownloadPolicy,
  signal: AbortSignal,
  opts: { resolve?: Resolver; provider: string },
): Promise<Response> {
  const resolve = opts.resolve ?? dnsResolver;
  let next = raw;
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    const url = await checkUrl(next, policy, resolve, opts.provider);
    let res: Response;
    try {
      res = await fetchImpl(url.href, { headers: policy.headersFor?.(url), redirect: "manual", signal });
    } catch (err) {
      if (signal.aborted) throw signal.reason ?? err;
      throw new ProviderFailed(opts.provider, `${opts.provider}: fetching ${url.hostname} failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      await res.body?.cancel().catch(() => undefined);
      if (!location) throw new ProviderFailed(opts.provider, `${opts.provider}: a redirect from ${url.hostname} with nowhere to go`);
      next = new URL(location, url).href;
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      const msg = `${opts.provider}: fetching a file from ${url.hostname} answered ${res.status}`;
      throw res.status >= 400 && res.status < 500 ? new ProviderRefused(opts.provider, msg, res.status) : new ProviderFailed(opts.provider, msg, res.status);
    }
    return res;
  }
  throw new LinkRefused(opts.provider, `${opts.provider}: more than ${MAX_HOPS} redirects`);
}

export type MediaKind = keyof DownloadCaps;

const GENERIC = new Set(["application/octet-stream", "binary/octet-stream"]);

/** The media kind of a content type: video, audio, image, or null. */
export function mediaKind(contentType: string | null | undefined): MediaKind | null {
  const ct = contentType?.split(";")[0]?.trim().toLowerCase() ?? "";
  if (ct.startsWith("video/")) return "video";
  if (ct.startsWith("audio/")) return "audio";
  if (ct.startsWith("image/")) return "image";
  return null;
}

/**
 * The type to store and the cap to hold a download to. The server's type
 * must be media; a generic octet-stream passes only when the provider's
 * answer said what media it is.
 */
export function mediaOf(served: string | null, declared: string | null | undefined, caps: DownloadCaps, provider: string): { contentType: string; kind: MediaKind; limit: number } {
  const servedType = served?.split(";")[0]?.trim().toLowerCase() || null;
  const declaredType = declared?.split(";")[0]?.trim().toLowerCase() || null;
  const servedOk = servedType === null || GENERIC.has(servedType) || mediaKind(servedType) !== null;
  // The provider's own answer names the type best; the server's must at least not contradict it.
  const contentType = servedOk ? (mediaKind(declaredType) ? declaredType : mediaKind(servedType) ? servedType : null) : null;
  const kind = mediaKind(contentType);
  if (!contentType || !kind) throw new OutputRejected(provider, `${provider}: the output isn't media (${servedType ?? "no content type"})`);
  return { contentType, kind, limit: caps[kind] };
}

const capText = (bytes: number): string => (bytes >= 1024 ** 2 ? `${Math.round(bytes / 1024 ** 2)} MB` : `${bytes} bytes`);

/** Throws OutputRejected once a stream passes limit bytes. */
export function capStream(body: Readable, limit: number, provider: string): Readable {
  let seen = 0;
  const counter = new Transform({
    transform(chunk: Buffer, _enc, done) {
      seen += chunk.length;
      if (seen > limit) done(new OutputRejected(provider, `${provider}: the output is over the ${capText(limit)} cap`));
      else done(null, chunk);
    },
  });
  body.on("error", (err) => counter.destroy(err));
  return body.pipe(counter);
}

/** A response's body, held to the cap: refused up front by content-length, then counted. */
export function cappedBody(res: Response, limit: number, provider: string): Readable {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > limit) {
    void res.body?.cancel().catch(() => undefined);
    throw new OutputRejected(provider, `${provider}: the output is ${capText(declared)}, over the ${capText(limit)} cap`);
  }
  if (!res.body) throw new ProviderFailed(provider, `${provider}: the output has no body`);
  return capStream(Readable.fromWeb(res.body as WebReadableStream), limit, provider);
}

/**
 * Our own input (an R2 link, or one a station passed), fetched by an adapter
 * to send inline. Any failure is refused: nothing reached the provider.
 */
export async function fetchInput(
  fetchImpl: typeof fetch,
  url: string,
  signal: AbortSignal,
  opts: { resolve?: Resolver; provider: string; limit?: number },
): Promise<{ data: Buffer; contentType: string }> {
  try {
    const res = await safeFetch(fetchImpl, url, { hosts: ["*"] }, signal, opts);
    const contentType = res.headers.get("content-type")?.split(";")[0]?.trim() || "application/octet-stream";
    return { data: await readCapped(res, opts.limit ?? DEFAULT_DOWNLOAD_CAPS.audio, opts.provider), contentType };
  } catch (err) {
    if (signal.aborted) throw signal.reason ?? err;
    const why = err instanceof Error ? err.message : String(err);
    throw new ProviderRefused(opts.provider, `${opts.provider}: couldn't fetch our own input, so nothing was sent: ${why}`);
  }
}

/** A whole response read into memory, held to the cap (inputs an adapter sends inline). */
export async function readCapped(res: Response, limit: number, provider: string): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of cappedBody(res, limit, provider)) chunks.push(Buffer.from(chunk as Buffer));
  return Buffer.concat(chunks);
}
