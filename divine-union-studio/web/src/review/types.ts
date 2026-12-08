// The review room's API shapes, as app/web/review.ts answers them.

export type MediaView = {
  renderId: string;
  url: string;
  poster: string | null;
  sprite: string | null;
  spriteVtt: string | null;
  captions: string | null;
  fps: number;
  frames: number;
  startTime: number;
  width: number;
  height: number;
};

export type Shape = { kind: "box" | "arrow"; x: number; y: number; w: number; h: number };

export type NoteView = {
  id: number;
  renderId: string | null;
  edlVersion: number;
  frameIn: number | null;
  frameOut: number | null;
  fps: number | null;
  shape: Shape | null;
  text: string | null;
  voice: boolean;
  parentId: number | null;
  fillId: string | null;
  fillAction: "keep" | "drop" | "note" | null;
  createdAt: string;
};

/** A planned fill: order/1's piece.fills entry (1.2's Fill), named f1, f2, ... in its piece, placed on the master when it can be. */
export type FillView = {
  id: string;
  kind: string;
  /** The spine's words it sits on; null in director mode. */
  anchor: { source_id: string; from: string; to: string } | null;
  show: string;
  why: string;
  /** The sources it would accept, cheapest and most real first. */
  sources: string[];
  est_usd: number;
  startFrame: number | null;
  endFrame: number | null;
  state: "keep" | "drop" | null;
};

export type GateView = { id: string; version: number; status: string; choice: Record<string, unknown> | null };

export type PlatformView = { platform: string; label: string; packageId: string | null; fields: Record<string, string>; lint: string[]; media: MediaView | null };

export type WindowView = { id: string; kind: "voice" | "picture"; label: string; choice: "enhanced" | "original" | null; tasteItem: boolean; before: MediaView; after: MediaView };

export type Segment = { id: string; startFrame: number; endFrame: number; beat: string | null };

export type PieceView = {
  id: string;
  n: number;
  lane: string;
  laneLabel: string;
  format: string;
  status: string;
  edlVersion: number;
  versions: number[];
  redoCount: number;
  maxRedos: number;
  gate: GateView | null;
  waiting: boolean;
  clean: boolean;
  batchable: boolean;
  /** Back in review after a Redo's re-edit made no new version: why, and what Rye can do. */
  reopened: string | null;
  /** A finished master render to approve (QA M3). Without one: Redo or Kill only. */
  approvable: boolean;
  /** Waiting with no video: what the room says, and the technical line behind Details. */
  blocked: { title: string; text: string; detail: string } | null;
  /** Waiting but not in the batch: why, in plain words (QA M7). */
  holdBack: string | null;
  /** Stopped on an error: what happened and what to do; the error behind Details. */
  failure: { text: string; detail: string } | null;
  canRetry: boolean;
  title: string;
  master: MediaView | null;
  hooks: { id: string; label: string; media: MediaView }[];
  platforms: PlatformView[];
  qc: { passed: boolean; flags: string[] } | null;
  /** QC's flags in plain words, one per flag (the originals are qc.flags). */
  qcPlain?: string[];
  /** The notices in plain words, each with its original as the detail. */
  problems?: { text: string; detail: string }[];
  critic: { passed: boolean; score: number | null; notes: string[] } | null;
  kayfabe: string[];
  taste: string[];
  windows: WindowView[];
  segments: Segment[] | null;
  /** The master's contact and hook sheets (what the critic saw), signed; null before the master renders. */
  sheets?: { contact: string | null; hooks: string | null } | null;
  /** What the room says in place of media: Check's errors on a fallback edit, a render still running or failed. */
  notices?: string[];
  fills: FillView[];
  spendUsd: number;
  notes: NoteView[];
};

export type Counts = { ready: number; passedQc: number; flagged: number; making: number; failed: number; needsRedo: number; approved: number; redo: number; killed: number };

export type OrderReviewView = {
  order: { id: string; seq: number; lane: string; laneLabel: string; status: string };
  counts: Counts;
  batch: { items: { gateId: string; version: number; pieceId: string }[]; count: number; spendUsd: number };
  pieces: PieceView[];
  mediaExpiresAt: string;
};

export type OrderListView = { orders: { id: string; seq: number; lane: string; status: string; counts: Counts; batch: { count: number } }[] };

/** What Rye has chosen on a piece so far, sent with its Approve. */
export type Choice = { hook?: string; platforms: Record<string, boolean> };

export const isLongForm = (p: Pick<PieceView, "format">): boolean => p.format !== "short";
