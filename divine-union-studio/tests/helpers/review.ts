// Fixture orders and pieces for the review room (M1 1.7), until 1.2, 1.4,
// 1.5, 1.6b and 1.8 make real ones. Also what `pnpm review:dev` shows.
import { eq } from "drizzle-orm";
import { ulid } from "ulid";
import type { Db } from "../../shared/db/client.ts";
import { orders, pieces } from "../../shared/db/schema.ts";
import type { LaneId, Format } from "../../shared/lanes.ts";
import type { Fill } from "../../shared/order-contract.ts";
import type { FixtureReviewSource, Materials, Media } from "../../shared/review-source.ts";
import { movePiece } from "../../shared/status.ts";
import { openPieceReview } from "../../stations/05-review/piece-review.ts";

export type FixturePiece = {
  lane?: LaneId;
  format?: Format;
  /** QC: passed (default), flagged, or not run. */
  qc?: "passed" | "flagged" | "none";
  /** The critic: passed (default when QC ran), flagged, or not run. */
  critic?: "passed" | "flagged" | "none";
  kayfabe?: string[];
  title?: string;
};

export const FPS = 30;

export function media(renderId: string, opts: Partial<Media> = {}): Media {
  return {
    renderId,
    proxyKey: `review/${renderId}/proxy.mp4`,
    posterKey: `review/${renderId}/poster.jpg`,
    spriteKey: `review/${renderId}/sprite.jpg`,
    spriteVttKey: `review/${renderId}/sprite.vtt`,
    captionsKey: null,
    fps: FPS,
    frames: 45 * FPS,
    startTime: 0,
    width: 1080,
    height: 1920,
    ...opts,
  };
}

/** A short with two hook variants, two platforms, a voice window and where its two planned fills fall. */
export function fixtureMaterials(pieceId: string, p: FixturePiece = {}): Omit<Materials, "edlVersion" | "versions"> {
  const r = (s: string) => `${pieceId}-${s}`;
  return {
    title: p.title ?? `Piece ${pieceId.split("-").at(-1)}`,
    master: media(r("master")),
    hooks: [
      { id: "h1", label: "Hook A: the question", media: media(r("h1")) },
      { id: "h2", label: "Hook B: the reveal first", media: media(r("h2")) },
    ],
    platforms: [
      {
        platform: "tiktok",
        label: "TikTok",
        packageId: r("pkg-tiktok"),
        fields: { title: "Planting day", description: "Seeds in, hands dirty.", hashtags: "#garden #seeds" },
        media: null,
        lint: [],
      },
      {
        platform: "youtube_shorts",
        label: "YouTube Shorts",
        packageId: r("pkg-yt"),
        fields: { title: "Planting day in the rain", description: "Seeds in.", hashtags: "#shorts" },
        media: media(r("yt")),
        lint: [],
      },
    ],
    qc: p.qc === "none" ? null : { passed: p.qc !== "flagged", flags: p.qc === "flagged" ? ["loudness -11.2 LUFS, over -13"] : [] },
    // M1 1.8: a piece through QC has a critic's verdict too; it passed unless the test says otherwise.
    critic: p.critic === "none" || (p.critic === undefined && p.qc === "none") ? null : { passed: (p.critic ?? "passed") === "passed", score: (p.critic ?? "passed") === "passed" ? 8 : 4, notes: p.critic === "flagged" ? ["the hook lands late"] : [] },
    kayfabe: p.kayfabe ?? [],
    taste: [],
    windows: [
      {
        id: r("win-voice"),
        kind: "voice",
        label: "Voice cleanup, 0:00 to 0:45",
        before: media(r("voice-before")),
        after: media(r("voice-after")),
        choice: null,
        tasteItem: true,
      },
    ],
    segments: [
      { id: "s1", startFrame: 0, endFrame: 90, beat: "hook" },
      { id: "s2", startFrame: 90, endFrame: 600, beat: "setup" },
      { id: "s3", startFrame: 600, endFrame: 45 * FPS, beat: "payoff" },
    ],
    // Where the spec's two fills (FIXTURE_FILLS) fall on the master.
    fillFrames: { f1: { startFrame: 120, endFrame: 210 }, f2: { startFrame: 640, endFrame: 700 } },
    spendUsd: 0.42,
  };
}

/** Two planned fills as order/1 gives them (1.2's Fill), kept on the piece's spec. */
export const FIXTURE_FILLS: Fill[] = [
  {
    anchor: { source_id: "01J8X00000000000000000SRC1", from: "s3:w12", to: "s3:w19" },
    kind: "broll",
    show: "hands pressing seeds into wet soil",
    why: "the words describe it",
    sources: ["library", "stock"],
    est_usd: 0,
  },
  {
    anchor: { source_id: "01J8X00000000000000000SRC1", from: "s9:w40", to: "s9:w44" },
    kind: "overlay",
    show: "a card: 3 weeks to sprout",
    why: "a number worth seeing",
    sources: ["graphic"],
    est_usd: 0,
  },
];

/** An order in producing with these pieces, each making, its fixture materials set, then opened for review. */
export async function seedReviewOrder(db: Db, source: FixtureReviewSource, list: FixturePiece[], lane: LaneId = "regen-civics") {
  const orderId = ulid();
  await db.insert(orders).values({
    id: orderId,
    lane,
    status: "producing",
    toggles: { shorts: true, longform: true, rush: false },
    briefText: "fixture order",
    createdBy: "rye",
  });
  const ids: string[] = [];
  for (const [i, p] of list.entries()) {
    const id = `${orderId}-p${String(i + 1).padStart(2, "0")}`;
    await db.insert(pieces).values({
      id,
      orderId,
      n: i + 1,
      lane: p.lane ?? lane,
      series: null,
      format: p.format ?? "short",
      status: "making",
      spec: { length_sec: p.format === "longform" ? 600 : 45, fills: FIXTURE_FILLS },
      planVersion: 1,
      edlVersion: 1,
      estUsd: 0.3,
    });
    source.set(id, fixtureMaterials(id, p));
    ids.push(id);
  }
  const gates = [];
  for (const id of ids) gates.push(await openPieceReview(db, id));
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId));
  return { orderId, seq: order!.seq, pieceIds: ids, gates };
}

/**
 * 1.4's direct_revise and the flow's steps up to review, faked: a piece in
 * redo with its note comes back as the next EDL version, with a fresh gate.
 */
export async function fakeRevise(db: Db, pieceId: string) {
  const [piece] = await db.select().from(pieces).where(eq(pieces.id, pieceId));
  if (piece?.status !== "redo") throw new Error(`piece ${pieceId} is ${piece?.status}, not redo`);
  if (!piece.redoNote) throw new Error(`piece ${pieceId} has no Redo note yet`);
  if (!(await movePiece(db, pieceId, "making", { edlVersion: piece.edlVersion + 1, redoNote: null }))) throw new Error("can't start the revise");
  return openPieceReview(db, pieceId);
}
