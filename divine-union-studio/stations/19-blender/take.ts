// A Blender take: one brief, its versions (Redo makes the next), and where
// each stands. Kept in app_state (blender:<id>), so the station needs no
// migration; the paid calls themselves are in provider_calls and the ledger.
import { getState, setState } from "../../shared/app-state.ts";
import type { Db } from "../../shared/db/client.ts";
import type { LaneId } from "../../shared/lanes.ts";
import type { Size } from "./cost.ts";
import type { SceneSpec } from "./spec.ts";

/** At most this many versions of one take (the first and four Redos). */
export const MAX_VERSIONS = 5;

export const TAKE_STATUSES = ["writing", "previewed", "rendering", "done", "dropped", "failed"] as const;
export type TakeStatus = (typeof TAKE_STATUSES)[number];

export type Scene = {
  /** The checked scene/1 spec, its seconds already Rye's when he set them. */
  spec: SceneSpec;
  title: string;
  seconds: number;
  /** Every word the spec draws (text, labels, counters), for the card. */
  texts: string[];
};

export type Take = {
  id: string;
  lane: LaneId;
  brief: string;
  size: Size;
  /** Rye's length, or null: the writer picks. */
  seconds: number | null;
  /** A piece's planned fill this take is aimed at. */
  fill: { pieceId: string; code: string; fillId: string; kind: string; show: string } | null;
  version: number;
  status: TakeStatus;
  scene: Scene | null;
  /** The preview still in R2 (the provider layer's copy). */
  previewKey: string | null;
  /** The finished clip in R2: blender/<lane>/<take>/clip-v<n>-<size>.mp4. */
  clipKey: string | null;
  /** What the still and the clip cost, as settled in the ledger. */
  stillUsd: number | null;
  clipUsd: number | null;
  /** Why it failed or was refused, for Rye. */
  note: string | null;
  createdAt: string;
};

export const takeKey = (id: string): string => `blender:${id}`;
/** A fill's latest candidate clip (a follow-up step reads it): blender_fill:<pieceId>:<fillId>. */
export const fillCandidateKey = (pieceId: string, fillId: string): string => `blender_fill:${pieceId}:${fillId}`;

export async function getTake(db: Db, id: string): Promise<Take | null> {
  const raw = await getState(db, takeKey(id));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Take;
  } catch {
    return null;
  }
}

export async function saveTake(db: Db, take: Take): Promise<void> {
  await setState(db, takeKey(take.id), JSON.stringify(take));
}

/** The job subject for one version: blender:<id>:v<n>, so a double tap or a retry finds the same job. */
export const takeSubject = (take: Pick<Take, "id" | "version">): string => `blender:${take.id}:v${take.version}`;
/**
 * The ledger subject every paid call of the take carries, across versions:
 * the take's own id (a ulid, so it fits agent_runs.source_id's 26). The cap
 * is held to its total.
 */
export const spendSubject = (take: Pick<Take, "id">): string => take.id;

/** A seed for Blender from the take's id: the same take renders the same motes. */
export function seedOf(id: string): number {
  let h = 11111;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 99991;
  return h;
}
