// The piece step WP 1.6b registers in the flow (stations/10-plan/flow.ts):
// `package`, after 1.8's `qc_variants` (PIECE_GROUPS puts it there by name;
// the order steps register in doesn't matter). Two jobs under it: `package`
// (worker: the copy run, lint, captions files, chapters, the posting
// suggestion; draft packages), then `cover` (render: the covers; ready).
// Done when every package of the piece's current EDL version is ready (or
// already settled). A piece with no EDL yet, or no finished render of its
// version in 1.5's renders table, passes with a log line.
import { desc, eq } from "drizzle-orm";
import { jobs } from "../../shared/db/schema.ts";
import type { NewJob } from "../../shared/jobs.ts";
import { packagesOf } from "../../shared/packages.ts";
import { getPiece } from "../../shared/pieces.ts";
import type { StepCtx, StepDef } from "../10-plan/flow.ts";
import { hasLintErrors } from "./lint.ts";
import { packageRendersOf } from "./sources.ts";

export const packageJobKey = (pieceId: string, version: number): string => `package:${pieceId}:e${version}`;
export const coverJobKey = (pieceId: string, version: number): string => `cover:${pieceId}:e${version}`;
/** stamp: what the package says now (its edits), so a zip after an edit is a new job. */
export const zipJobKey = (packageId: string, stamp: string): string => `package_zip:${packageId}:${stamp}`;

async function pieceOf(s: StepCtx) {
  const piece = s.pieceId ? await getPiece(s.ctx.deps.db, s.pieceId) : null;
  if (!piece) throw new Error(`step on a piece that is gone (${s.pieceId})`);
  return piece;
}

/**
 * Why the step passes without packaging, or null when it packages: no EDL
 * yet, or no finished render of this version (1.5 doesn't render an EDL that
 * failed Check, and a piece with nothing rendered has nothing to post).
 */
async function passing(s: StepCtx): Promise<string | null> {
  const piece = await pieceOf(s);
  if (piece.edlVersion < 1) return `piece ${piece.id} has no EDL yet`;
  // Packaging never adds a platform: a spec that names none has nothing to package.
  if (!((piece.spec as { platforms?: unknown[] }).platforms ?? []).length) return `piece ${piece.id} names no platform`;
  const rendered = await packageRendersOf(s.ctx).rendersOf(piece.id, piece.edlVersion);
  return rendered.length ? null : `piece ${piece.id} has no finished render of v${piece.edlVersion}`;
}

async function lastJob(s: StepCtx, key: string) {
  const [row] = await s.ctx.deps.db.select({ status: jobs.status, lastError: jobs.lastError }).from(jobs).where(eq(jobs.idempotencyKey, key)).orderBy(desc(jobs.id)).limit(1);
  return row ?? null;
}

export const packageStep: StepDef = {
  kind: "package",
  enqueue: async (s) => {
    if (await passing(s)) return [];
    const piece = await pieceOf(s);
    const rows = await packagesOf(s.ctx.deps.db, piece.id, piece.edlVersion);
    const out: NewJob[] = [];
    if (rows.length === 0) out.push({ kind: "package", subject: piece.id, idempotencyKey: packageJobKey(piece.id, piece.edlVersion), laneId: piece.lane, payload: { edl_version: piece.edlVersion } });
    else if (rows.some((r) => r.status === "draft")) out.push({ kind: "cover", subject: piece.id, idempotencyKey: coverJobKey(piece.id, piece.edlVersion), laneId: piece.lane, payload: { edl_version: piece.edlVersion } });
    return out;
  },
  done: async (s) => {
    const why = await passing(s);
    if (why) {
      console.log(`step package passes: ${why}`);
      return true;
    }
    const piece = await pieceOf(s);
    const rows = await packagesOf(s.ctx.deps.db, piece.id, piece.edlVersion);
    if (rows.length === 0) return false;
    if (rows.every((r) => r.status !== "draft")) return true;
    // A package still draft after its covers has an error code couldn't fix: the piece goes on to
    // review with it (not ready to post), where Rye's edit is its fix.
    const cover = await lastJob(s, coverJobKey(piece.id, piece.edlVersion));
    return cover?.status === "done" && rows.every((r) => r.status !== "draft" || hasLintErrors(r.lint));
  },
  failed: async (s) => {
    if (await passing(s)) return null;
    const piece = await pieceOf(s);
    for (const [what, key] of [
      ["packaging", packageJobKey(piece.id, piece.edlVersion)],
      ["the covers", coverJobKey(piece.id, piece.edlVersion)],
    ] as const) {
      const last = await lastJob(s, key);
      if (last?.status === "dead") return `${what} failed: ${last.lastError ?? "no reason given"}`;
    }
    return null;
  },
};

/** The package_zip job for one package (on demand: the room's zip route). */
export const zipJob = (packageId: string, laneId: string, stamp: string): NewJob => ({ kind: "package_zip", subject: packageId, idempotencyKey: zipJobKey(packageId, stamp), laneId });

/** This package's steps in the flow's shape, as 1.3's and 1.5's are. */
export function packageSteps(): ["package", StepDef][] {
  return [["package", packageStep]];
}
