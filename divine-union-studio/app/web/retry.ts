// The review room's Retry on a failed piece (QA M7), behind an interface.
// The work of a retry (which step to start again, its job, the ledger) is
// fix-flow's: it exports a piece retry function, and at merge one line in
// app/main.ts wires it here:
//
//   deps.pieceRetry = { retryPiece: (db, pieceId) => retryPiece(db, pieceId) };
//
// Until then the route answers 501 with what Rye can do instead.
import type { Db } from "../../shared/db/client.ts";

/** What a retry did: started (ok), or refused with words Rye reads. */
export type RetryResult = { ok: true } | { ok: false; why: string };

export interface PieceRetry {
  /** Starts a failed piece again from where it stopped. Called only for a piece whose status is failed. */
  retryPiece(db: Db, pieceId: string): Promise<RetryResult>;
}

/** What the room says while no retry is wired. */
export const RETRY_NOT_WIRED = "Retry isn't switched on yet. Kill the piece, or leave it and ask Claude Code to retry it.";
