// Downloads from providers: https only, each provider's own file hosts,
// never an internal address, redirects checked hop by hop with the key only
// for the provider's hosts, outputs capped and media-only. No network: the
// fetch and DNS are fakes.
import { expect, test } from "vitest";
import { ReplicateAdapter } from "../../shared/providers/adapters/replicate.ts";
import { FalAdapter } from "../../shared/providers/adapters/fal.ts";
import { GeminiAdapter } from "../../shared/providers/adapters/gemini.ts";
import { AuphonicAdapter } from "../../shared/providers/adapters/auphonic.ts";
import { ElevenLabsAdapter } from "../../shared/providers/adapters/elevenlabs.ts";
import {
  DEFAULT_DOWNLOAD_CAPS,
  cappedBody,
  checkUrl,
  hostAllowed,
  isInternalAddress,
  mediaOf,
  readCapped,
  safeFetch,
  type Resolver,
} from "../../shared/providers/download.ts";
import { ProviderFailed, ProviderRefused } from "../../shared/providers/errors.ts";
import { ProviderHttp } from "../../shared/providers/http.ts";

const PUBLIC: Resolver = async () => ["93.184.216.34"];
const signal = () => new AbortController().signal;

/** A fetch that answers from a table by URL and records what it was sent. */
function table(answers: Record<string, () => Response>) {
  const seen: { url: string; headers: Record<string, string> | undefined; redirect: string | undefined }[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    seen.push({ url, headers: init?.headers as Record<string, string> | undefined, redirect: init?.redirect });
    const answer = answers[url];
    if (!answer) throw new Error(`unexpected fetch ${url}`);
    return answer();
  };
  return { fetchImpl, seen };
}

const media = (type = "video/mp4", body = "bytes") => () => new Response(body, { headers: { "content-type": type } });
const redirect = (to: string) => () => new Response(null, { status: 302, headers: { location: to } });

test("hosts match exactly or as subdomains of a wildcard", () => {
  expect(hostAllowed("replicate.delivery", ["replicate.delivery", "*.replicate.delivery"])).toBe(true);
  expect(hostAllowed("pbxt.replicate.delivery", ["*.replicate.delivery"])).toBe(true);
  expect(hostAllowed("evilreplicate.delivery", ["*.replicate.delivery"])).toBe(false);
  expect(hostAllowed("fal.media.evil.test", ["fal.media", "*.fal.media"])).toBe(false);
});

test("internal, loopback, link-local and private addresses are named as internal", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.100.0.1", "0.0.0.0", "::1", "fe80::1", "fd00::1", "::ffff:10.0.0.1"]) {
    expect(isInternalAddress(ip), ip).toBe(true);
  }
  for (const ip of ["93.184.216.34", "8.8.8.8", "2606:4700::1111"]) expect(isInternalAddress(ip), ip).toBe(false);
});

test("http, other hosts, logins in links, internal names and internal addresses are refused before any fetch", async () => {
  const policy = { hosts: ["replicate.delivery", "*.replicate.delivery"] };
  const refused = (url: string, resolve = PUBLIC) => expect(checkUrl(url, policy, resolve, "replicate")).rejects.toBeInstanceOf(ProviderRefused);
  await refused("http://replicate.delivery/a.mp4");
  await refused("https://example.com/a.mp4");
  await refused("https://user:pw@replicate.delivery/a.mp4");
  await refused("https://localhost/a.mp4");
  await refused("https://169.254.169.254/latest/meta-data");
  await refused("https://replicate.delivery/a.mp4", async () => ["10.0.0.5"]);
  await expect(checkUrl("https://pbxt.replicate.delivery/a.mp4", policy, PUBLIC, "replicate")).resolves.toBeInstanceOf(URL);
  // "*" is any public host, for inputs, but still never an internal one.
  await expect(checkUrl("https://r2.test/a.png", { hosts: ["*"] }, PUBLIC, "gemini")).resolves.toBeInstanceOf(URL);
  await expect(checkUrl("https://127.0.0.1/a.png", { hosts: ["*"] }, PUBLIC, "gemini")).rejects.toBeInstanceOf(ProviderRefused);
});

test("redirects are followed by hand, each hop checked; the key goes only to the provider's own host", async () => {
  const { fetchImpl, seen } = table({
    "https://generativelanguage.googleapis.com/v1beta/files/a:download?alt=media": redirect("https://storage.googleapis.com/bucket/a.mp4"),
    "https://storage.googleapis.com/bucket/a.mp4": media(),
  });
  const policy = {
    hosts: ["generativelanguage.googleapis.com", "storage.googleapis.com"],
    headersFor: (u: URL) => (u.hostname === "generativelanguage.googleapis.com" ? { "x-goog-api-key": "k" } : undefined),
  };
  const res = await safeFetch(fetchImpl, "https://generativelanguage.googleapis.com/v1beta/files/a:download?alt=media", policy, signal(), { resolve: PUBLIC, provider: "gemini" });
  expect(await res.text()).toBe("bytes");
  expect(seen.map((s) => [s.url, s.headers?.["x-goog-api-key"] ?? null, s.redirect])).toEqual([
    ["https://generativelanguage.googleapis.com/v1beta/files/a:download?alt=media", "k", "manual"],
    ["https://storage.googleapis.com/bucket/a.mp4", null, "manual"],
  ]);
});

test("a redirect to a host off the list, or to an internal address, is refused and never fetched", async () => {
  const { fetchImpl, seen } = table({
    "https://fal.media/a.mp4": redirect("https://evil.test/a.mp4"),
    "https://v3.fal.media/b.mp4": redirect("https://169.254.169.254/latest"),
  });
  const policy = { hosts: ["fal.media", "*.fal.media"] };
  await expect(safeFetch(fetchImpl, "https://fal.media/a.mp4", policy, signal(), { resolve: PUBLIC, provider: "fal" })).rejects.toThrow("evil.test isn't one of fal's file hosts");
  await expect(safeFetch(fetchImpl, "https://v3.fal.media/b.mp4", policy, signal(), { resolve: PUBLIC, provider: "fal" })).rejects.toBeInstanceOf(ProviderRefused);
  expect(seen.map((s) => s.url)).toEqual(["https://fal.media/a.mp4", "https://v3.fal.media/b.mp4"]);
});

test("outputs must be media, and are held to the cap by length and by count", async () => {
  expect(mediaOf("video/mp4", null, DEFAULT_DOWNLOAD_CAPS, "fal")).toEqual({ contentType: "video/mp4", kind: "video", limit: 2 * 1024 ** 3 });
  expect(mediaOf("application/octet-stream", "audio/wav", DEFAULT_DOWNLOAD_CAPS, "fal")).toMatchObject({ contentType: "audio/wav", kind: "audio", limit: 200 * 1024 ** 2 });
  expect(() => mediaOf("text/html", "video/mp4", DEFAULT_DOWNLOAD_CAPS, "fal")).toThrow(ProviderFailed);
  expect(() => mediaOf("application/octet-stream", null, DEFAULT_DOWNLOAD_CAPS, "fal")).toThrow("isn't media");
  const big = new Response("x".repeat(10), { headers: { "content-length": "10" } });
  expect(() => cappedBody(big, 5, "fal")).toThrow("over the");
  // No length header: counted as it streams.
  const sneaky = new Response(new ReadableStream({ start: (c) => (c.enqueue(new TextEncoder().encode("x".repeat(10))), c.close()) }));
  await expect(readCapped(sneaky, 5, "fal")).rejects.toThrow("over the");
  expect((await readCapped(new Response("abc"), 5, "fal")).toString()).toBe("abc");
});

test("each adapter downloads only from its own file hosts", async () => {
  const { fetchImpl } = table({});
  const opts = { fetchImpl, resolve: PUBLIC };
  const cases: [{ download(u: string, s: AbortSignal): Promise<Response> }, string][] = [
    [new ReplicateAdapter({ token: "t", ...opts }), "https://evil.test/out.mp4"],
    [new FalAdapter({ key: "k", ...opts }), "https://replicate.delivery/out.mp4"],
    [new GeminiAdapter({ key: "k", ...opts }), "https://fal.media/out.mp4"],
    [new ElevenLabsAdapter({ key: "k", ...opts }), "https://generativelanguage.googleapis.com/x"],
    [new AuphonicAdapter({ key: "k", ...opts }), "http://auphonic.com/api/download/x.wav"],
  ];
  for (const [adapter, url] of cases) await expect(adapter.download(url, signal()), url).rejects.toBeInstanceOf(ProviderRefused);
});

test("every API request goes out with redirect manual, so a key never follows a redirect", async () => {
  const { fetchImpl, seen } = table({ "https://api.example.test/x": () => new Response("{}", { status: 200 }) });
  await new ProviderHttp("gemini", fetchImpl, ["k"]).json("https://api.example.test/x", { headers: { "x-goog-api-key": "k" } }, signal());
  expect(seen[0]?.redirect).toBe("manual");
  const moved = table({ "https://api.example.test/y": redirect("https://elsewhere.test/y") });
  await expect(new ProviderHttp("gemini", moved.fetchImpl, ["k"]).request("https://api.example.test/y", {}, signal())).rejects.toBeInstanceOf(ProviderFailed);
  expect(moved.seen).toHaveLength(1);
});
