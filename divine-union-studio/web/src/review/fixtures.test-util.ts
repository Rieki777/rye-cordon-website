// A piece as the API answers it, and a fetch that records the page's calls,
// for the room's component tests.
import { vi } from "vitest";
import type { MediaView, PieceView } from "./types.ts";

export const media = (renderId: string, over: Partial<MediaView> = {}): MediaView => ({
  renderId,
  url: `https://r2.test/review/${renderId}/proxy.mp4?ttl=14400`,
  poster: null,
  sprite: null,
  spriteVtt: null,
  captions: null,
  fps: 30,
  frames: 1350,
  startTime: 0,
  width: 1080,
  height: 1920,
  ...over,
});

export function piece(over: Partial<PieceView> = {}): PieceView {
  return {
    id: "01J8X00000000000000000ABCD-p01",
    n: 1,
    lane: "regen-civics",
    laneLabel: "Regen Civics",
    format: "short",
    status: "in_review",
    edlVersion: 1,
    versions: [1],
    redoCount: 0,
    maxRedos: 3,
    gate: { id: "01J8X0000000000000000GATE1", version: 0, status: "open", choice: null },
    waiting: true,
    clean: true,
    batchable: true,
    reopened: null,
    approvable: true,
    blocked: null,
    holdBack: null,
    failure: null,
    canRetry: false,
    title: "Planting day",
    master: media("p01-master"),
    hooks: [
      { id: "h1", label: "Hook A", media: media("p01-h1") },
      { id: "h2", label: "Hook B", media: media("p01-h2") },
    ],
    platforms: [{ platform: "tiktok", label: "TikTok", packageId: "pkg-1", fields: { title: "Planting day" }, lint: [], media: null }],
    qc: { passed: true, flags: [] },
    critic: null,
    kayfabe: [],
    taste: [],
    windows: [],
    segments: [{ id: "s1", startFrame: 0, endFrame: 1350, beat: "hook" }],
    fills: [{ id: "f1", kind: "broll", anchor: { source_id: "src1", from: "s1:w1", to: "s1:w4" }, show: "hands in soil", why: "the words say it", sources: ["library", "stock"], est_usd: 0, startFrame: 120, endFrame: 210, state: null }],
    spendUsd: 0.4,
    notes: [],
    ...over,
  };
}

export type Call = { url: string; method: string; body: unknown };

/** Replaces fetch: every call is recorded and answered with ok. */
export function recordFetch(answer: (c: Call) => unknown = () => ({ ok: true })) {
  const calls: Call[] = [];
  const fn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const c: Call = { url: String(url), method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : null };
    calls.push(c);
    return new Response(JSON.stringify(answer(c)), { status: 200, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", fn);
  return calls;
}

/** jsdom plays no media: play and pause do nothing, and currentTime is a plain value. */
export function quietMedia(): { times: number[] } {
  const times: number[] = [];
  const proto = HTMLMediaElement.prototype as unknown as Record<string, unknown>;
  proto.play = () => Promise.resolve();
  proto.pause = () => undefined;
  Object.defineProperty(HTMLMediaElement.prototype, "currentTime", {
    configurable: true,
    get() {
      return (this as { _t?: number })._t ?? 0;
    },
    set(v: number) {
      (this as { _t?: number })._t = v;
      times.push(v);
    },
  });
  return { times };
}
