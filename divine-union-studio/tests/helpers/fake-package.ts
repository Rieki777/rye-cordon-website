// Fakes for WP 1.6b: a render source (what 1.5's renders table will give
// packaging), a cover renderer, a piece with a checked EDL, and the package
// run's answers.
import { eq } from "drizzle-orm";
import { putJson } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { edls, pieces } from "../../shared/db/schema.ts";
import { captionCues, edlKey, type Asset, type Cue, type Edl, type Version, type WordIndex } from "../../shared/edl.ts";
import type { LaneId } from "../../shared/lanes.ts";
import type { PlanPiece } from "../../shared/order-contract.ts";
import { PROFILES, type PlatformId } from "../../shared/platforms.ts";
import type { CoverFrame, CoverInput, CoverRenderer, PackageRender, PackageRenderSource } from "../../stations/16-package/render-source.ts";
import { edlFixture, seg, timedTranscript, wordsOf } from "./edl.ts";
import type { MemoryBlobStore } from "./fake-storage.ts";
import { P02A, SPOKEN_A, seedMakingOrder } from "./mining.ts";
import { ORDER_ID, SOURCE_A } from "./order-plans.ts";

export const PIECE = P02A;

/** The words of video 1 (s1), as the order's WordIndex numbers them. */
export const piecesWords = (): WordIndex => wordsOf(timedTranscript(SPOKEN_A));

const ending = (p: PlatformId): Version["ending"] => ({ kind: PROFILES[p].formats.includes("short") ? "loop" : "button", text: null });

/** A checked EDL for PIECE over video 1, one version per platform. */
export function pieceEdl(lane: LaneId, platforms: readonly PlatformId[], over: { assets?: Asset[]; chapters?: Edl["chapters"] } = {}): Edl {
  const words = piecesWords();
  const long = platforms.some((p) => PROFILES[p].aspect === "16:9");
  return edlFixture(words, {
    piece_id: PIECE,
    order_id: ORDER_ID,
    lane,
    sources: { s1: { source_id: SOURCE_A, sync_group: null, offset_sec: 0, drift_ppm: 0 } },
    segments: [seg("g1", "s1:w1", "s1:w13"), seg("g2", "s1:w14", "s1:w26")],
    variants: { hooks: [{ id: "h1", hook_card: null, open_segment: null }], lengths: [{ id: "full", drop_segments: [] }], aspects: long ? ["16:9", "9:16"] : ["9:16"] },
    versions: platforms.map((p) => ({ platform: p, hook: "h1", length: "full", aspect: PROFILES[p].aspect, onscreen_text: "Your aura has been assessed.", ending: ending(p), recaption_of: null })),
    chapters: over.chapters ?? [],
    ...(over.assets ? { assets: over.assets } : {}),
  });
}

/** PIECE (p02a) in the making with EDL v1 saved, the rest of seedMakingOrder's order around it. */
export async function seedPackagePiece(db: Db, blobs: MemoryBlobStore, lane: LaneId, platforms: PlatformId[], over: Partial<PlanPiece> & { assets?: Asset[]; chapters?: Edl["chapters"] } = {}): Promise<Edl> {
  const { assets, chapters, ...spec } = over;
  await seedMakingOrder(db, blobs, lane, { platforms, intent: "The aura tax, assessed this morning", ...spec });
  const edl = pieceEdl(lane, platforms, { ...(assets ? { assets } : {}), ...(chapters ? { chapters } : {}) });
  const key = edlKey(ORDER_ID, PIECE, 1);
  await putJson(blobs, key, edl);
  await db.insert(edls).values({ pieceId: PIECE, version: 1, r2Key: key, madeBy: "director", checkOk: true, errors: [], warnings: [] });
  await db.update(pieces).set({ edlVersion: 1 }).where(eq(pieces.id, PIECE));
  return edl;
}

/** A face a cover likes: readable, near the middle, inside the grid crop. */
export const GOOD_FACE = { x: 0.38, y: 0.3, w: 0.24, h: 0.2 };

/** 1.5's renders as packaging reads them: a master and one variant per aspect, all done. */
export class FakePackageRenders implements PackageRenderSource {
  readonly renders: PackageRender[] = [];
  readonly frameCalls: { renderId: string; times: number[] }[] = [];
  /** Sharpness by time: the moments near 2 s are the sharpest. */
  sharpness: (t: number) => number = (t) => Math.max(0.1, 1 - Math.abs(t - 2) / 6);

  private readonly blobs: MemoryBlobStore;
  private readonly edl: Edl;
  private readonly words: WordIndex;

  constructor(blobs: MemoryBlobStore, edl: Edl, words: WordIndex) {
    this.blobs = blobs;
    this.edl = edl;
    this.words = words;
  }

  /** Renders for the EDL's versions: one per aspect; the first is the master. */
  static forEdl(blobs: MemoryBlobStore, edl: Edl, words: WordIndex): FakePackageRenders {
    const r = new FakePackageRenders(blobs, edl, words);
    const aspects = [...new Set(edl.versions.map((v) => v.aspect))];
    aspects.forEach((aspect, i) => {
      const size = aspect === "16:9" ? { width: 1920, height: 1080 } : { width: 1080, height: 1920 };
      r.renders.push({
        id: `R${String(i + 1).padStart(25, "0")}`,
        role: i === 0 ? "master" : "variant",
        edlVersion: edl.version,
        platforms: edl.versions.filter((v) => v.aspect === aspect).map((v) => v.platform),
        hookId: "h1",
        lengthId: "full",
        finalKey: `final/${edl.order_id}/${edl.piece_id}/${aspect.replace(":", "x")}-full-h1-e${edl.version}-r1.mp4`,
        cuesKey: `review/${edl.order_id}/${edl.piece_id}/${aspect.replace(":", "x")}/cues.json`,
        ...size,
        fps: 30,
        durationSec: 12,
      });
    });
    for (const x of r.renders) void blobs.put(x.finalKey, Buffer.from(`mp4:${x.id}`), "video/mp4");
    return r;
  }

  async rendersOf(pieceId: string, edlVersion: number): Promise<PackageRender[]> {
    return this.renders.filter((r) => pieceId === this.edl.piece_id && r.edlVersion === edlVersion);
  }

  async cuesOf(render: PackageRender): Promise<Cue[]> {
    return captionCues(this.edl, this.words, { hook: render.hookId, length: render.lengthId });
  }

  async framesAt(render: PackageRender, times: readonly number[]): Promise<CoverFrame[]> {
    this.frameCalls.push({ renderId: render.id, times: [...times] });
    const out: CoverFrame[] = [];
    for (const t of times) {
      const key = `review/test/${render.id}/still-${t.toFixed(3)}.jpg`;
      await this.blobs.put(key, Buffer.from(`still:${render.id}@${t.toFixed(3)}`), "image/jpeg");
      out.push({ timeSec: t, key, sharpness: this.sharpness(t), face: GOOD_FACE });
    }
    return out;
  }
}

/**
 * A render source for any piece the flow made: as if 1.5 had rendered each
 * EDL version, one render per aspect, the first the master, with two cues.
 * What the 1.5 merge replaces with its renders table.
 */
export class FlowFakeRenders implements PackageRenderSource {
  readonly asked: string[] = [];
  private readonly blobs: MemoryBlobStore;

  constructor(blobs: MemoryBlobStore) {
    this.blobs = blobs;
  }

  async rendersOf(pieceId: string, edlVersion: number): Promise<PackageRender[]> {
    this.asked.push(`${pieceId}@${edlVersion}`);
    const orderId = pieceId.split("-")[0]!;
    if (!(await this.blobs.head(edlKey(orderId, pieceId, edlVersion)))) return [];
    const edl = (await import("../../shared/edl.ts")).Edl.parse(JSON.parse((await this.blobs.get(edlKey(orderId, pieceId, edlVersion))).toString()));
    return [...new Set(edl.versions.map((v) => v.aspect))].map((aspect, i) => ({
      id: `R${pieceId.slice(-4)}${i}`.padEnd(26, "0"),
      role: i === 0 ? "master" : "variant",
      edlVersion,
      platforms: edl.versions.filter((v) => v.aspect === aspect).map((v) => v.platform),
      hookId: edl.versions[0]!.hook,
      lengthId: edl.versions[0]!.length,
      finalKey: `final/${orderId}/${pieceId}/${aspect.replace(":", "x")}.mp4`,
      cuesKey: `review/${orderId}/${pieceId}/cues.json`,
      ...(aspect === "16:9" ? { width: 1920, height: 1080 } : { width: 1080, height: 1920 }),
      fps: 30,
      durationSec: 20,
    }));
  }

  async cuesOf(): Promise<Cue[]> {
    return [
      { words: [], text: "There is a tax", emphasis: [], start: 0, end: 1.2, segment: "g1" },
      { words: [], text: "on your aura.", emphasis: [], start: 1.2, end: 2.4, segment: "g1" },
    ];
  }

  async framesAt(render: PackageRender, times: readonly number[]): Promise<CoverFrame[]> {
    return Promise.all(
      times.map(async (t) => {
        const key = `review/test/${render.id}/${t.toFixed(3)}.jpg`;
        await this.blobs.put(key, Buffer.from("jpeg"), "image/jpeg");
        return { timeSec: t, key, sharpness: 0.8, face: GOOD_FACE };
      }),
    );
  }
}

/** The package run's answer for whatever platforms its prompt lists: clean copy for each. */
export function packageResponder(searchPhrase: string | null = null) {
  return (prompt: string) => {
    const block = prompt.split("# The platforms to write for")[1] ?? "";
    const platforms = [...block.matchAll(/^- ([a-z_]+) \(/gm)].map((m) => m[1] as PlatformId);
    return cleanCopy(platforms, {}, searchPhrase);
  };
}

/** Covers as bytes that say what was drawn. */
export class FakeCovers implements CoverRenderer {
  readonly drawn: Omit<CoverInput, "still">[] = [];
  fail = false;

  async renderCover(input: CoverInput): Promise<Buffer> {
    if (this.fail) throw new Error("chrome went away");
    const { still: _still, ...rest } = input;
    this.drawn.push(rest);
    return Buffer.from(`png:${input.lane}:${input.width}x${input.height}:${input.title}`);
  }
}

/** One platform's copy as the package run returns it. */
export type FakeCopy = { platform: PlatformId; title: string | null; description: string; hashtags: string[]; first_comment: string | null; alt_text: string | null };

/** A clean answer for these platforms in this lane: inside every limit, the search phrase where one is needed. */
export function cleanCopy(platforms: readonly PlatformId[], over: Partial<FakeCopy> = {}, searchPhrase: string | null = null): { search_phrase: string | null; platforms: FakeCopy[] } {
  return {
    search_phrase: searchPhrase,
    platforms: platforms.map((p) => {
      const t = PROFILES[p].text;
      const lead = searchPhrase ? `${searchPhrase}: ` : "";
      const limit = t.hashtags.shown ?? t.hashtags.max ?? 3;
      return {
        platform: p,
        title: t.titleMax === null ? null : `${lead}Your aura, assessed`,
        description: t.descriptionMax === 0 ? "" : `${t.titleMax === null ? lead : ""}The Ministry assessed your aura this morning.`,
        hashtags: ["#aura", "#ministry", "#notice"].slice(0, Math.min(limit, 3)),
        first_comment: t.firstComment.supported ? "The Ministry has noted your attendance." : null,
        alt_text: "Two people in white sit very still on a couch.",
        ...over,
      };
    }),
  };
}
