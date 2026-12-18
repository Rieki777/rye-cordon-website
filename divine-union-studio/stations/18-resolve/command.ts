// /resolve 14-2 and the Open in Resolve button (stations/18-resolve): Rye
// asks for a piece's bundle; the link comes back short (the link, its size,
// when it stops working, one line on opening it). Rye forwards it to his
// partner, so it is a presigned R2 link that needs no Studio login.
//
// A bundle already made for the piece's current EDL version is linked again
// at once (a fresh 7-day link); otherwise one resolve_export job (render
// role: it moves the media) is queued, and its link comes when it's made.
// "/resolve 14-2 new" makes a new one anyway.
import { getState, setState } from "../../shared/app-state.ts";
import type { BlobStore } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { ensureJob } from "../../shared/jobs.ts";
import { getPiece } from "../../shared/pieces.ts";
import { expiryDaysOf } from "../../shared/storage-rules.ts";
import { BUNDLE_LINK_SECONDS, bundleFileName, type BundleResult } from "./bundle.ts";
import { codeOfPiece, findPiece, parsePieceRef, refText, type PieceRef } from "./refs.ts";

export const RESOLVE_USAGE = "Usage: /resolve 14-2. The piece's number is on its post today card and in the review room.";

export type ResolveArgs = { ref: PieceRef; fresh: boolean } | { error: string };

/** "/resolve 14-2", "/resolve 14 2", "/resolve #14-2a new". */
export function parseResolveArgs(args: string): ResolveArgs {
  const parsed = parsePieceRef(args);
  if (!parsed) return { error: RESOLVE_USAGE };
  const rest = parsed.rest.toLowerCase();
  if (rest !== "" && !/^(?:new|again|fresh)$/.test(rest)) return { error: RESOLVE_USAGE };
  return { ref: parsed.ref, fresh: rest !== "" };
}

/** An Open in Resolve button's data: rx:<pieceId> (a piece id is at most 40, inside Telegram's 64). */
export const RESOLVE_BUTTON = "rx:";
export const resolveButtonData = (pieceId: string): string => `${RESOLVE_BUTTON}${pieceId}`;
export const parseResolveButton = (data: string): string | null => (data.startsWith(RESOLVE_BUTTON) && data.length > RESOLVE_BUTTON.length ? data.slice(RESOLVE_BUTTON.length) : null);

/** "820 MB", "1.4 GB", "96 KB". */
export function sizeText(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}

const whenText = (at: Date, timeZone: string): string =>
  at.toLocaleString("en-US", { timeZone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** The reply with the link: what it is, its size and expiry, and how to open it. */
export function bundleMessage(b: Pick<BundleResult, "code" | "bytes" | "platforms">, url: string, expires: Date, timeZone: string): string {
  const first = b.platforms[0]!.replace(/_/g, "-");
  return [
    `Resolve bundle for piece ${b.code}: ${url}`,
    `${sizeText(b.bytes)}. The link works until ${whenText(expires, timeZone)}, no login needed.`,
    `Unzip it, then in Resolve: File > Import > Timeline, and pick timeline-${first}.fcpxml. The README inside has the rest.`,
  ].join("\n");
}

/** Where the last bundle of each piece is remembered (app_state). */
export const bundleStateKey = (pieceId: string): string => `resolve_bundle:${pieceId}`;

export async function saveBundle(db: Db, b: BundleResult): Promise<void> {
  await setState(db, bundleStateKey(b.pieceId), JSON.stringify(b));
}

/** The piece's last bundle, when it is of this EDL version and still in R2 (and not about to expire under review/'s rule). */
export async function currentBundle(deps: { db: Db; blobs: BlobStore }, pieceId: string, edlVersion: number, now = new Date()): Promise<BundleResult | null> {
  const raw = await getState(deps.db, bundleStateKey(pieceId));
  if (!raw) return null;
  let b: BundleResult;
  try {
    b = JSON.parse(raw) as BundleResult;
  } catch {
    return null;
  }
  if (b.edlVersion !== edlVersion) return null;
  // A link outlives its 7 days only if the object does: review/ is deleted at 60 days.
  const keep = (expiryDaysOf(b.key) ?? 365) * 24 * 3600_000 - BUNDLE_LINK_SECONDS * 1000 - 24 * 3600_000;
  if (now.getTime() - Date.parse(b.madeAt) > keep) return null;
  return (await deps.blobs.head(b.key)) ? b : null;
}

/** The presigned link to a bundle, and when it stops working. */
export async function bundleLink(blobs: BlobStore, b: Pick<BundleResult, "key" | "code" | "edlVersion">, now = new Date()): Promise<{ url: string; expires: Date }> {
  const url = await blobs.presignGet(b.key, BUNDLE_LINK_SECONDS, { downloadAs: bundleFileName(b.code, b.edlVersion) });
  return { url, expires: new Date(now.getTime() + BUNDLE_LINK_SECONDS * 1000) };
}

export const resolveSubject = (pieceId: string): string => `resolve:${pieceId}`;

export type ResolveDeps = { db: Db; blobs: BlobStore; send: (text: string) => Promise<unknown>; timeZone: string; now?: () => Date };

/**
 * A bundle for this piece: the link now when one is made for its current
 * cut, else a resolve_export job and a line that the link is coming.
 * Pieces with no edit, or killed or dropped ones, are refused here.
 */
export async function requestBundle(deps: ResolveDeps, pieceId: string, opts: { fresh?: boolean } = {}): Promise<"linked" | "queued" | "refused"> {
  const piece = await getPiece(deps.db, pieceId);
  if (!piece) {
    await deps.send("That piece is gone.");
    return "refused";
  }
  const code = await codeOfPiece(deps.db, piece);
  if (piece.status === "killed" || piece.status === "dropped") {
    await deps.send(`Piece ${code} was ${piece.status}, so there's no bundle to make.`);
    return "refused";
  }
  if (piece.edlVersion < 1) {
    await deps.send(`Piece ${code} has no edit yet. Its bundle can be made once it reaches review.`);
    return "refused";
  }
  const now = deps.now?.() ?? new Date();
  const have = opts.fresh ? null : await currentBundle(deps, piece.id, piece.edlVersion, now);
  if (have) {
    const { url, expires } = await bundleLink(deps.blobs, have, now);
    await deps.send(bundleMessage(have, url, expires, deps.timeZone));
    return "linked";
  }
  const { created } = await ensureJob(deps.db, { kind: "resolve_export", subject: resolveSubject(piece.id), laneId: piece.lane, payload: { pieceId: piece.id }, priority: 1, maxAttempts: 2 }, { reuse: ["queued", "running"] });
  await deps.send(created ? `Making the Resolve bundle for piece ${code}. The link comes here when it's ready, usually in a few minutes.` : `The Resolve bundle for piece ${code} is already being made. The link comes here when it's ready.`);
  return "queued";
}

/** /resolve 14-2 [new]. */
export async function resolveCommand(deps: ResolveDeps, args: string): Promise<void> {
  const parsed = parseResolveArgs(args);
  if ("error" in parsed) return void (await deps.send(parsed.error));
  const found = await findPiece(deps.db, parsed.ref);
  if (!found) return void (await deps.send(`No piece ${refText(parsed.ref)}.`));
  await requestBundle(deps, found.piece.id, { fresh: parsed.fresh });
}
