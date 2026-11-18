// Fakes for WP 1.8's QC tests: a render source that "renders" a piece's EDL
// into blobs (a file, a contact sheet, a hook sheet and a layout.json whose
// caption box follows the EDL's caption band), a technical QC that measures
// only the layout (no ffmpeg), and a critic that answers from a script.
import { ulid } from "ulid";
import type { AgentRequest, AgentResult } from "../../shared/agent.ts";
import { putJson } from "../../shared/blob.ts";
import type { Edl } from "../../shared/edl.ts";
import { SAFE_ZONES, type PlatformId } from "../../shared/platforms.ts";
import { passes, textIssues, type QcLayout } from "../../stations/15-qc/detectors.ts";
import type { QcRender, QcRenderSource } from "../../stations/15-qc/loop.ts";
import type { TechnicalInput, TechnicalResult } from "../../stations/15-qc/technical.ts";
import { CRITIC_CHECKS, CRITIC_DIMENSIONS } from "../../stations/15-qc/critic.ts";
import { success } from "./fake-agent.ts";
import type { MemoryBlobStore } from "./fake-storage.ts";

const W = 1080;
const H = 1920;
const zone = SAFE_ZONES["9:16"].zone;
export const FAKE_SAFE = { x: zone.left, y: zone.top, w: W - zone.left - zone.right, h: H - zone.top - zone.bottom };

/**
 * The layout a render of this EDL would have. The kit's band ("kit", or no
 * band) is set below the safe zone, as a bad kit box would be; the lower and
 * upper bands sit inside it. outside: false puts the kit's band inside too.
 */
export function fakeLayout(edl: Edl, o: { outside?: boolean } = {}): QcLayout {
  const band = edl.captions.band ?? "kit";
  const floor = FAKE_SAFE.y + FAKE_SAFE.h;
  const y = band === "upper" ? FAKE_SAFE.y + 120 : band === "lower" || o.outside === false ? floor - 170 : floor - 60;
  return {
    width: W,
    height: H,
    safe: FAKE_SAFE,
    items: [
      { id: "c1", kind: "caption", text: "There is a tax on your aura.", start: 0.2, end: 2, box: { x: 140, y, w: 800, h: 160 } },
      ...edl.beats.map((b, i) => ({ id: b.id, kind: b.kind, text: b.text ?? "", start: i, end: i + 2, box: { x: 140, y: FAKE_SAFE.y + 300, w: 800, h: 200 } })),
    ],
  };
}

export class FakeQcRenders implements QcRenderSource {
  readonly rows = new Map<string, QcRender>();
  readonly remastered: { render: string; gainDb: number | null; avOffsetMs: number | null }[] = [];
  /** Set to make remaster() start a new attempt. */
  remasterWorks = false;
  readonly blobs: MemoryBlobStore;
  layoutOptions: { outside?: boolean } = {};

  constructor(blobs: MemoryBlobStore) {
    this.blobs = blobs;
  }

  async rendersOf(pieceId: string, edlVersion: number): Promise<QcRender[]> {
    return [...this.rows.values()].filter((r) => r.pieceId === pieceId && r.edlVersion === edlVersion);
  }

  async get(id: string): Promise<QcRender | null> {
    return this.rows.get(id) ?? null;
  }

  /** One done render of an EDL version, with its blobs. */
  async render(edl: Edl, role: "master" | "variant", over: Partial<QcRender> = {}): Promise<QcRender> {
    const id = ulid();
    const dir = `review/${edl.order_id}/${edl.piece_id}/${role}-e${edl.version}-${id}`;
    const r: QcRender = {
      id,
      pieceId: edl.piece_id,
      orderId: edl.order_id,
      edlVersion: edl.version,
      role,
      variantKey: role === "master" ? "master" : `v-${id.slice(-4)}`,
      aspect: "9:16",
      hookId: edl.variants.hooks[0]!.id,
      lengthId: edl.variants.lengths[0]!.id,
      platforms: edl.versions.map((v) => v.platform as PlatformId),
      status: "done",
      attempt: 1,
      finalKey: `final/${edl.order_id}/${edl.piece_id}/${role}-e${edl.version}-${id}.mp4`,
      contactKey: role === "master" ? `${dir}/contact.jpg` : null,
      hookSheetKey: role === "master" ? `${dir}/hooks.jpg` : null,
      layoutKey: `${dir}/layout.json`,
      width: W,
      height: H,
      fps: 30,
      durationSec: 12,
      ...over,
    };
    await this.blobs.put(r.finalKey!, Buffer.from(`mp4 of ${id}`), "video/mp4");
    if (r.contactKey) await this.blobs.put(r.contactKey, Buffer.from("contact jpeg"), "image/jpeg");
    if (r.hookSheetKey) await this.blobs.put(r.hookSheetKey, Buffer.from("hooks jpeg"), "image/jpeg");
    await putJson(this.blobs, r.layoutKey!, { schema: "layout/1", graphics: "none", fps: 30, durationSec: 12, notes: [], ...fakeLayout(edl, this.layoutOptions) });
    this.rows.set(id, r);
    return r;
  }

  async remaster(render: QcRender, fix: { gainDb: number | null; avOffsetMs: number | null }): Promise<boolean> {
    this.remastered.push({ render: render.id, ...fix });
    return this.remasterWorks;
  }
}

/** Technical QC that measures the layout alone: the safe zone and nothing else. Extra issues can be added. */
export function fakeTechnical(extra: (input: TechnicalInput) => TechnicalResult["issues"] = () => []): { run: (input: TechnicalInput) => Promise<TechnicalResult>; inputs: TechnicalInput[] } {
  const inputs: TechnicalInput[] = [];
  return {
    inputs,
    run: async (input) => {
      inputs.push(input);
      const issues = [...(input.layout ? textIssues(input.layout, null) : []), ...extra(input)];
      return { pass: passes(issues), issues, metrics: { fake: true } };
    },
  };
}

export type Answer = {
  dimensions: { name: string; score: number; at_sec: number | null; problem: string; fix: string }[];
  checks: { name: string; pass: boolean; at_sec: number | null; note: string }[];
  worst: { at_sec: number; problem: string; fix: unknown }[];
  note: string;
};

/** A critic answer: every dimension 2 and every check passing, unless over says otherwise. */
export function criticAnswer(over: { scores?: Record<string, number>; failed?: string[]; worst?: Answer["worst"]; note?: string } = {}): Answer {
  return {
    dimensions: CRITIC_DIMENSIONS.map((name) => {
      const score = over.scores?.[name] ?? 2;
      return score === 2 ? { name, score, at_sec: null, problem: "", fix: "" } : { name, score, at_sec: 1.2, problem: `the ${name.replace(/_/g, " ")} is weak at 1.2 s`, fix: "move the card up" };
    }),
    checks: CRITIC_CHECKS.map((name) => (over.failed?.includes(name) ? { name, pass: false, at_sec: 1.5, note: `${name.replace(/_/g, " ")} at 1.5 s` } : { name, pass: true, at_sec: null, note: "" })),
    worst: over.worst ?? [],
    note: over.note ?? "Reads well at phone size.",
  };
}

/** Answers every critic run with the next answer (the last one repeats). */
export function criticResponder(...answers: Answer[]): (req: AgentRequest) => AgentResult | null {
  let i = 0;
  return (req) => {
    if (req.purpose !== "critic") return null;
    const a = answers[Math.min(i, answers.length - 1)]!;
    i++;
    return success(a, 0.04, 1);
  };
}
