// The review room's API (M1 1.7). Every route needs Rye's session, and every
// POST the CSRF header too (app/web/auth.ts, 1.1's guard). Decisions go
// through decideGate() and decideGates() with via "web"; every note, edit and
// pick is a feedback_events row. Media is never public: each answer carries
// presigned GETs on R2's S3 host, minted after the session check, good for 4
// hours. The server picks every R2 key; GETs change nothing.
import { SignJWT, jwtVerify } from "jose";
import type { IncomingMessage, ServerResponse } from "node:http";
import { ulid } from "ulid";
import { z } from "zod";
import type { BlobStore } from "../../shared/blob.ts";
import { DEFAULT_PRICE_FLOOR_USD } from "../../shared/absurdity.ts";
import type { Config } from "../../shared/config.ts";
import { PACKAGE_LINT_PREFIXES, lintPackageFields } from "../../shared/kayfabe.ts";
import { allowedLinksFor } from "../../shared/learning-docs.ts";
import type { PlatformName } from "../../shared/platforms.ts";
import type { Db } from "../../shared/db/client.ts";
import { gates, orders } from "../../shared/db/schema.ts";
import { recordFeedback, targetRef } from "../../shared/feedback-events.ts";
import { decideGate, decideGates, getGate, latestGate, openGate, type GateRow } from "../../shared/gates.ts";
import { RETRY_NOT_WIRED, type PieceRetry } from "./retry.ts";
import { plainNotice, plainQcFlag } from "../../shared/plain.ts";
import { laneOf, isLaneId, type LaneId } from "../../shared/lanes.ts";
import type { MultipartStore } from "../../shared/multipart.ts";
import { fillsOf } from "../../shared/piece-fills.ts";
import { PIECE_MAX_REDOS } from "../../shared/piece-gate.ts";
import { MAX_NOTE_CHARS, addFillNote, addFrameNote, fillStates, getNote, notesOf, voiceNoteOf, type ReviewNote } from "../../shared/review-notes.ts";
import {
  noMaterials,
  rendersOf,
  type Materials,
  type Media,
  type PackageLintUpdate,
  type PieceRow,
  type PlatformPackage,
  type ReviewSource,
} from "../../shared/review-source.ts";
import { blockedRefusal, contextOf, getPiece, orderReview, pingOrder, type PieceReview } from "../../stations/05-review/piece-review.ts";
import { queueNoteTranscript } from "../review-jobs.ts";
import { desc, eq, inArray } from "drizzle-orm";
import { HttpError, readJson, sendJson, type Route, type RouteCtx } from "../http.ts";
import { OWNER, guarded, type AuthDeps, type Session } from "./auth.ts";

/** Presigned GETs for the room's media live this long (M1 plan 1.7). */
export const MEDIA_TTL_SECONDS = 4 * 3600;
/** A voice note's presigned PUT. */
export const NOTE_PUT_TTL_SECONDS = 15 * 60;
/** A voice note's ticket: long enough to record, upload and send. */
const NOTE_TICKET_TTL_SECONDS = 3600;
export const MAX_VOICE_BYTES = 25 * 1000 * 1000;
const VOICE_TYPES: Record<string, string> = { "audio/mp4": "m4a", "audio/webm": "webm", "audio/ogg": "ogg" };
const TICKET_AUDIENCE = "studio-note-audio";

export type ReviewRoomDeps = {
  db: Db;
  blobs: BlobStore;
  multipart: MultipartStore;
  review?: ReviewSource;
  auth: AuthDeps;
  /** docsDir: where real-offers.md is read for the links a Divine Union package may carry (none without it). */
  config: Pick<Config, "defaultLane"> & { kayfabe?: Pick<Config["kayfabe"], "priceFloorUsd">; docsDir?: string };
  /** QA M7: Retry on a failed piece, read when tapped (app/web/retry.ts; fix-flow wires it). */
  retry?: () => PieceRetry | undefined;
};

type Handler = (req: IncomingMessage, res: ServerResponse, ctx: RouteCtx & { session: Session }) => Promise<void>;

const id = (ctx: RouteCtx): string => ctx.params.id ?? "";
const nowOf = (deps: ReviewRoomDeps): Date => (deps.auth.now ?? (() => new Date()))();
const sourceOf = (deps: ReviewRoomDeps): ReviewSource => deps.review ?? noMaterials;

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const r = schema.safeParse(body);
  if (!r.success) throw new HttpError(400, "bad_request", r.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
  return r.data;
}

// ---- Views: what the page gets. Keys never leave the server; signed URLs do.

export type MediaView = Omit<Media, "proxyKey" | "posterKey" | "spriteKey" | "spriteVttKey" | "captionsKey"> & {
  url: string;
  poster: string | null;
  sprite: string | null;
  spriteVtt: string | null;
  captions: string | null;
};

async function sign(blobs: BlobStore, key: string | null): Promise<string | null> {
  return key ? blobs.presignGet(key, MEDIA_TTL_SECONDS) : null;
}

async function mediaView(blobs: BlobStore, m: Media | null): Promise<MediaView | null> {
  if (!m) return null;
  const { proxyKey, posterKey, spriteKey, spriteVttKey, captionsKey, ...rest } = m;
  return {
    ...rest,
    url: (await sign(blobs, proxyKey))!,
    poster: await sign(blobs, posterKey),
    sprite: await sign(blobs, spriteKey),
    spriteVtt: await sign(blobs, spriteVttKey),
    captions: await sign(blobs, captionsKey),
  };
}

export type NoteView = {
  id: number;
  renderId: string | null;
  edlVersion: number;
  frameIn: number | null;
  frameOut: number | null;
  fps: number | null;
  shape: ReviewNote["shape"];
  text: string | null;
  voice: boolean;
  parentId: number | null;
  fillId: string | null;
  fillAction: ReviewNote["fillAction"];
  createdAt: string;
};

const noteView = (n: ReviewNote): NoteView => ({
  id: n.id,
  renderId: n.renderId,
  edlVersion: n.edlVersion,
  frameIn: n.frameIn,
  frameOut: n.frameOut,
  fps: n.fps,
  shape: n.shape,
  text: n.text,
  voice: n.voiceKey !== null,
  parentId: n.parentId,
  fillId: n.fillId,
  fillAction: n.fillAction,
  createdAt: n.createdAt.toISOString(),
});

const gateView = (g: GateRow | null) => (g ? { id: g.id, version: g.version, status: g.status, choice: g.choice } : null);

async function pieceView(deps: ReviewRoomDeps, p: PieceReview) {
  const { blobs, db } = deps;
  const m = p.materials;
  const fills = await fillStates(db, p.piece.id, p.piece.edlVersion);
  return {
    id: p.piece.id,
    n: p.piece.n,
    lane: p.piece.lane,
    laneLabel: laneOf(p.piece.lane).label,
    format: p.piece.format,
    status: p.piece.status,
    edlVersion: p.piece.edlVersion,
    versions: m.versions,
    redoCount: p.piece.redoCount,
    maxRedos: PIECE_MAX_REDOS,
    gate: gateView(p.gate),
    waiting: p.waiting,
    clean: p.clean,
    batchable: p.batchable,
    reopened: p.reopened,
    // QA M3: no finished master render, no Approve; the room says why.
    approvable: p.approvable,
    blocked: p.blocked,
    // QA M7: why it isn't in the batch; a failed piece's what and next step.
    holdBack: p.holdBack,
    failure: p.failure,
    canRetry: p.piece.status === "failed",
    title: m.title,
    master: await mediaView(blobs, m.master),
    hooks: await Promise.all(m.hooks.map(async (h) => ({ id: h.id, label: h.label, media: await mediaView(blobs, h.media) }))),
    platforms: await Promise.all(
      m.platforms.map(async (pl) => ({ platform: pl.platform, label: pl.label, packageId: pl.packageId, fields: pl.fields, lint: pl.lint, media: await mediaView(blobs, pl.media) })),
    ),
    qc: m.qc,
    // QA copy: what Rye reads in place of QC's flags and the room's notices (the originals behind Details).
    qcPlain: (m.qc?.flags ?? []).map(plainQcFlag),
    problems: (m.notices ?? []).map(plainNotice),
    critic: m.critic,
    kayfabe: m.kayfabe,
    taste: m.taste,
    windows: await Promise.all(
      m.windows.map(async (w) => ({
        id: w.id,
        kind: w.kind,
        label: w.label,
        choice: w.choice,
        tasteItem: w.tasteItem,
        before: await mediaView(blobs, w.before),
        after: await mediaView(blobs, w.after),
      })),
    ),
    segments: m.segments,
    // The master's contact and hook sheets (what the critic saw), signed like the rest; and what the room says in place of media.
    sheets: m.sheets ? { contact: await sign(blobs, m.sheets.contactKey), hooks: await sign(blobs, m.sheets.hookSheetKey) } : null,
    notices: m.notices ?? [],
    fills: fillsOf(p.piece).map((f) => ({ ...f, startFrame: m.fillFrames[f.id]?.startFrame ?? null, endFrame: m.fillFrames[f.id]?.endFrame ?? null, state: fills[f.id] ?? null })),
    spendUsd: m.spendUsd || p.piece.estUsd,
    notes: (await notesOf(db, p.piece.id)).map(noteView),
  };
}
export type PieceView = Awaited<ReturnType<typeof pieceView>>;

async function reviewOf(deps: ReviewRoomDeps, orderId: string) {
  const r = await orderReview(deps.db, sourceOf(deps), orderId);
  if (!r) throw new HttpError(404, "no_order", `No order ${orderId}`);
  return r;
}

/** One piece as the room sees it, from its order's review (so its gate and flags match the board). */
async function pieceReviewOf(deps: ReviewRoomDeps, pieceId: string): Promise<PieceReview> {
  const piece = await getPiece(deps.db, pieceId);
  if (!piece) throw new HttpError(404, "no_piece", `No piece ${pieceId}`);
  const r = await reviewOf(deps, piece.orderId);
  const p = r.pieces.find((x) => x.piece.id === pieceId);
  if (!p) throw new HttpError(404, "no_piece", `No piece ${pieceId}`);
  return p;
}

// ---- Voice notes: a presigned PUT to a key the server picks, and a signed ticket naming it.

const key = (secret: string): Uint8Array => new TextEncoder().encode(secret);

async function voiceTicket(deps: ReviewRoomDeps, claim: { key: string; pieceId: string; bytes: number }): Promise<string> {
  const now = Math.floor(nowOf(deps).getTime() / 1000);
  return new SignJWT(claim)
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(TICKET_AUDIENCE)
    .setIssuedAt(now)
    .setExpirationTime(now + NOTE_TICKET_TTL_SECONDS)
    .sign(key(deps.auth.secret));
}

/** The voice note a ticket names, checked: our signature, this piece, a notes/ key, and the object there at its size. */
async function voiceKeyOf(deps: ReviewRoomDeps, ticket: string, pieceId: string): Promise<string> {
  let claim: Record<string, unknown>;
  try {
    ({ payload: claim } = await jwtVerify(ticket, key(deps.auth.secret), { algorithms: ["HS256"], audience: TICKET_AUDIENCE, currentDate: nowOf(deps) }));
  } catch {
    throw new HttpError(400, "bad_voice", "The voice note's ticket doesn't work. Record it again.");
  }
  const k = typeof claim.key === "string" ? claim.key : "";
  if (claim.pieceId !== pieceId || !k.startsWith(`notes/${pieceId}/`)) throw new HttpError(400, "bad_voice", "That voice note is for another piece.");
  const head = await deps.blobs.head(k);
  if (!head || head.bytes !== claim.bytes) throw new HttpError(409, "voice_missing", "The voice note hasn't finished uploading.");
  if (await voiceNoteOf(deps.db, k)) throw voiceUsed();
  return k;
}

const voiceUsed = (): HttpError => new HttpError(409, "voice_used", "That voice note is already saved. Record a new one.");

/** A ticket spent at the same moment twice: the unique key on voice_key stops the second. */
function isDuplicateKey(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code === "ER_DUP_ENTRY" || e?.cause?.code === "ER_DUP_ENTRY";
}

async function saveNote<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (isDuplicateKey(err)) throw voiceUsed();
    throw err;
  }
}

// ---- Bodies.

const Decide = z
  .object({
    decision: z.enum(["approve", "redo", "kill"]),
    version: z.number().int().min(0),
    note: z.string().max(MAX_NOTE_CHARS).nullish(),
    choice: z.unknown().optional(),
    pins: z.array(z.number().int().positive()).max(50).optional(),
    voice: z.string().max(4000).optional(),
  })
  .strict();

const Batch = z
  .object({
    orderId: z.string().min(1).max(26),
    items: z
      .array(z.object({ gateId: z.string().min(1).max(26), version: z.number().int().min(0) }).strict())
      .min(1)
      .max(200)
      .refine((items) => new Set(items.map((i) => i.gateId)).size === items.length, "a piece is in the batch twice"),
    count: z.number().int().min(1),
  })
  .strict();

const Shape = z.object({ kind: z.enum(["box", "arrow"]), x: z.number().min(0).max(1), y: z.number().min(0).max(1), w: z.number().min(-1).max(1), h: z.number().min(-1).max(1) }).strict();

const Note = z
  .object({
    edlVersion: z.number().int().min(1),
    renderId: z.string().min(1).max(64).nullish(),
    frameIn: z.number().int().min(0).nullish(),
    frameOut: z.number().int().min(0).nullish(),
    fps: z.number().positive().max(240).nullish(),
    shape: Shape.nullish(),
    text: z.string().max(MAX_NOTE_CHARS).nullish(),
    voice: z.string().max(4000).optional(),
    parentId: z.number().int().positive().nullish(),
    fill: z.object({ id: z.string().min(1).max(32), action: z.enum(["keep", "drop", "note"]) }).strict().optional(),
  })
  .strict();

const KillFailed = z.object({ note: z.string().max(MAX_NOTE_CHARS).nullish() }).strict();

const Audio = z.object({ pieceId: z.string().min(1).max(40), type: z.string().max(64), size: z.number().int().positive() }).strict();
const PackageEdit = z
  .object({ pieceId: z.string().min(1).max(40), fields: z.record(z.string().regex(/^[a-z][a-z0-9_]{0,31}$/), z.string().max(5000)) })
  .strict();
const WindowPick = z.object({ pieceId: z.string().min(1).max(40), choice: z.enum(["enhanced", "original"]) }).strict();
const Door = z.object({ text: z.string().min(1).max(MAX_NOTE_CHARS), lane: z.string().max(32).optional(), page: z.string().max(128).optional() }).strict();

/** The Approve's choice, checked against what the piece actually has: its hooks, platforms and packages. */
function checkChoice(m: Materials, choice: unknown): void {
  if (choice === undefined || choice === null || typeof choice !== "object" || Array.isArray(choice)) return;
  const c = choice as { hook?: unknown; platforms?: Record<string, unknown>; edits?: Record<string, Record<string, unknown>> };
  if (typeof c.hook === "string" && m.hooks.length && !m.hooks.some((h) => h.id === c.hook)) throw new HttpError(400, "bad_choice", `This piece has no hook ${c.hook}`);
  for (const p of Object.keys(c.platforms ?? {})) {
    if (!m.platforms.some((x) => x.platform === p)) throw new HttpError(400, "bad_choice", `This piece isn't made for ${p}`);
  }
  for (const [pkg, fields] of Object.entries(c.edits ?? {})) {
    const p = m.platforms.find((x) => x.packageId === pkg);
    if (!p) throw new HttpError(400, "bad_choice", `No package ${pkg} on this piece`);
    for (const f of Object.keys(fields ?? {})) if (!(f in p.fields)) throw new HttpError(400, "bad_choice", `The ${p.label} package has no ${f}`);
  }
}

/** The flags the room's own package lint writes; a re-lint replaces them. */
const ROOM_LINT_PREFIXES = PACKAGE_LINT_PREFIXES;

/**
 * A package edit, checked before it is saved (CLAUDE.md rule 2, Divine Union
 * only): an edit that adds "comedy" or #satire to what viewers read is
 * refused; a price under the floor is a price_too_plausible flag on the
 * package, which blocks nothing (rule 1). Null: the lane isn't held to it.
 */
async function lintEdit(deps: ReviewRoomDeps, piece: PieceRow, pkg: PlatformPackage, fields: Record<string, string>): Promise<PackageLintUpdate | null> {
  if (!laneOf(piece.lane).kayfabe) return null;
  const opts = { priceFloorUsd: deps.config.kayfabe?.priceFloorUsd ?? DEFAULT_PRICE_FLOOR_USD, allowedLinks: deps.config.docsDir ? await allowedLinksFor(deps.config.docsDir, piece.lane as LaneId) : [] };
  const before = lintPackageFields(pkg.fields, opts);
  const after = lintPackageFields({ ...pkg.fields, ...fields }, opts);
  const added = after.refused.filter((r) => !before.refused.includes(r));
  if (added.length) {
    throw new HttpError(422, "kayfabe_tell", `The ${pkg.label} package can't say that: ${added.join("; ")}. The absurdity is the tell, and Divine Union sells nothing: nothing viewers read names the joke, names Rye, books, takes payment or links.`);
  }
  return { prefixes: ROOM_LINT_PREFIXES, entries: after.flags };
}

/** A package edit's before and after, into the memory: taste at the package stage, per platform. */
async function recordEdit(deps: ReviewRoomDeps, piece: PieceRow, packageId: string, platform: string, before: Record<string, string>, after: Record<string, string>) {
  for (const field of Object.keys(after)) {
    await recordFeedback(
      deps.db,
      {
        lane: laneOf(piece.lane).id,
        kind: "taste",
        stage: "package",
        platform: platform as PlatformName,
        target: targetRef("package", packageId),
        text: `Changed the ${field.replace(/_/g, " ")} from "${before[field] ?? ""}" to "${after[field]}"`,
        summary: `Package edit: ${field}`,
        via: "web",
      },
      nowOf(deps),
    );
  }
}

function decisionError(res: Exclude<Awaited<ReturnType<typeof decideGate>>, { ok: true }>): HttpError {
  if (res.reason === "not_found") return new HttpError(404, "no_gate", "No such gate");
  if (res.reason === "already_decided") return new HttpError(409, "already_decided", "Someone decided this piece first. Reload to see it.", { gate: gateView(res.gate) });
  return new HttpError(422, "not_allowed", res.why, { gate: gateView(res.gate) });
}

export function reviewRoutes(deps: ReviewRoomDeps): Route[] {
  const route = (method: Route["method"], path: string, fn: Handler): Route => guarded(deps.auth, method, path, fn);
  const { db } = deps;

  return [
    route("GET", "/api/review", async (_req, res) => {
      const rows = await db
        .select()
        .from(orders)
        .where(inArray(orders.status, ["producing", "in_review", "done"]))
        .orderBy(desc(orders.seq))
        .limit(30);
      const list = [];
      for (const o of rows) {
        const r = await orderReview(db, sourceOf(deps), o.id);
        if (r && r.pieces.length) list.push({ id: o.id, seq: o.seq, lane: o.lane, status: o.status, counts: r.counts, batch: { count: r.batch.count } });
      }
      sendJson(res, 200, { ok: true, orders: list });
    }),

    route("GET", "/api/orders/:id/review", async (_req, res, ctx) => {
      const r = await reviewOf(deps, id(ctx));
      const now = nowOf(deps);
      sendJson(res, 200, {
        ok: true,
        order: { id: r.order.id, seq: r.order.seq, lane: r.order.lane, laneLabel: laneOf(r.order.lane).label, status: r.order.status },
        counts: r.counts,
        batch: r.batch,
        pieces: await Promise.all(r.pieces.map((p) => pieceView(deps, p))),
        mediaExpiresAt: new Date(now.getTime() + MEDIA_TTL_SECONDS * 1000).toISOString(),
      });
    }),

    route("GET", "/api/pieces/:id", async (_req, res, ctx) => {
      const p = await pieceReviewOf(deps, id(ctx));
      const history = await db.select().from(gates).where(eq(gates.subjectRef, p.piece.id)).orderBy(gates.openedAt);
      sendJson(res, 200, {
        ok: true,
        piece: await pieceView(deps, p),
        history: history.map((g) => ({ ...gateView(g), note: g.decisionNote, decidedAt: g.decidedAt?.toISOString() ?? null })),
      });
    }),

    route("POST", "/api/gates/:id/decide", async (req, res, ctx) => {
      const body = parse(Decide, await readJson(req));
      const gate = await getGate(db, id(ctx));
      if (!gate || gate.kind !== "piece_review") throw new HttpError(404, "no_gate", "No piece review with that id");
      const p = await pieceReviewOf(deps, gate.subjectRef);
      if (p.gate?.id !== gate.id) throw new HttpError(409, "old_gate", "That review is an older one. Reload to see the piece's current version.");
      if (body.decision === "approve" && !p.approvable) throw new HttpError(409, "needs_redo", blockedRefusal(p.materials));
      if (body.decision === "approve") checkChoice(p.materials, body.choice);
      const voiceKey = body.voice ? await voiceKeyOf(deps, body.voice, p.piece.id) : null;
      // Edits made with the Approve are linted first (a refusal changes nothing), then saved with
      // their before and after and the package's new lint, all before the decision.
      const edits = body.decision === "approve" ? ((body.choice as { edits?: Record<string, Record<string, string>> } | undefined)?.edits ?? {}) : {};
      const linted: { pkg: string; fields: Record<string, string>; lint: PackageLintUpdate | null }[] = [];
      for (const [pkg, fields] of Object.entries(edits)) {
        const at = p.materials.platforms.find((x) => x.packageId === pkg)!;
        linted.push({ pkg, fields, lint: await lintEdit(deps, p.piece, at, fields) });
      }
      const flags: string[] = [];
      if (gate.status === "open" && gate.version === body.version) {
        for (const { pkg, fields, lint } of linted) {
          const done = await sourceOf(deps).editPackage(db, pkg, fields, lint ? { lint } : {});
          if (done) await recordEdit(deps, p.piece, pkg, done.platform, done.before, done.after);
          flags.push(...(lint?.entries ?? []));
        }
      }
      const result = await decideGate(db, gate.id, body.decision, body.note ?? null, OWNER, "web", body.version, {
        now: nowOf(deps),
        choice: body.choice,
        pins: body.pins ?? [],
        voicePending: voiceKey !== null,
        review: contextOf(p.materials),
      });
      if (!result.ok) throw decisionError(result);
      if (voiceKey) {
        const note = await saveNote(() =>
          addFrameNote(
            db,
            { pieceId: p.piece.id, renderId: null, edlVersion: p.piece.edlVersion, frameIn: null, fps: null, text: null, voiceKey },
            { lane: laneOf(p.piece.lane).id, via: "web", now: nowOf(deps) },
          ),
        );
        await queueNoteTranscript(db, note.id, p.piece.lane, { gateId: gate.id, decision: body.decision });
      }
      await pingOrder(db, p.piece.orderId, p.piece.lane);
      sendJson(res, 200, { ok: true, gate: gateView(result.gate), piece: { id: p.piece.id, status: (await getPiece(db, p.piece.id))?.status }, flags });
    }),

    route("POST", "/api/gates/batch", async (req, res) => {
      const body = parse(Batch, await readJson(req));
      if (body.count !== body.items.length) throw new HttpError(400, "bad_count", `The confirmation said ${body.count}, but ${body.items.length} pieces came with it. Reload and try again.`);
      const r = await reviewOf(deps, body.orderId);
      const byGate = new Map(r.pieces.flatMap((p) => (p.gate ? [[p.gate.id, p] as const] : [])));
      for (const item of body.items) {
        const p = byGate.get(item.gateId);
        if (!p) throw new HttpError(400, "bad_item", `Gate ${item.gateId} isn't a piece of order ${r.order.seq}`);
        // Checked now, not when the board loaded: a flag that landed since keeps the piece out.
        if (!p.batchable) {
          const why = p.holdBack ?? "it's no longer waiting for you.";
          throw new HttpError(400, "not_batchable", `Piece ${p.piece.n} can't go in the batch: ${why.charAt(0).toLowerCase()}${why.slice(1)} Reload and try again.`);
        }
      }
      const result = await decideGates(
        db,
        body.items.map((i) => ({ gateId: i.gateId, decision: "approve" as const, version: i.version, opts: { review: contextOf(byGate.get(i.gateId)!.materials) } })),
        OWNER,
        "web",
        { now: nowOf(deps) },
      );
      await pingOrder(db, r.order.id, r.order.lane);
      sendJson(res, 200, { ok: true, decided: result.decided.map((g) => g.subjectRef), skipped: result.skipped });
    }),

    // QA M7: a failed piece's Retry, through the seam fix-flow wires (app/web/retry.ts).
    route("POST", "/api/pieces/:id/retry", async (_req, res, ctx) => {
      const piece = await getPiece(db, id(ctx));
      if (!piece) throw new HttpError(404, "no_piece", "That piece is gone. Reload the room.");
      if (piece.status !== "failed") throw new HttpError(409, "not_failed", `Piece ${piece.n} is ${piece.status.replace(/_/g, " ")}, so there's nothing to retry. Reload the room.`);
      const retry = deps.retry?.();
      if (!retry) throw new HttpError(501, "retry_off", RETRY_NOT_WIRED);
      const done = await retry.retryPiece(db, piece.id);
      if (!done.ok) throw new HttpError(409, "retry_refused", done.why);
      await pingOrder(db, piece.orderId, piece.lane);
      sendJson(res, 200, { ok: true, piece: { id: piece.id, status: (await getPiece(db, piece.id))?.status } });
    }),

    // QA M7: Kill on a failed piece, through decideGate on its newest review gate (one is opened if it has none to decide).
    route("POST", "/api/pieces/:id/kill", async (req, res, ctx) => {
      const body = parse(KillFailed, await readJson(req));
      const piece = await getPiece(db, id(ctx));
      if (!piece) throw new HttpError(404, "no_piece", "That piece is gone. Reload the room.");
      if (piece.status !== "failed") throw new HttpError(409, "not_failed", `Piece ${piece.n} is ${piece.status.replace(/_/g, " ")}. Kill it from its own buttons.`);
      const newest = await latestGate(db, piece.id);
      const gate =
        newest && (newest.status === "open" || newest.status === "redo")
          ? newest
          : await openGate(db, { laneId: piece.lane, kind: "piece_review", subjectRef: piece.id, subjectVersion: piece.edlVersion }, nowOf(deps));
      const result = await decideGate(db, gate.id, "kill", body.note?.trim() || null, OWNER, "web", gate.version, { now: nowOf(deps) });
      if (!result.ok) throw decisionError(result);
      await pingOrder(db, piece.orderId, piece.lane);
      sendJson(res, 200, { ok: true, gate: gateView(result.gate), piece: { id: piece.id, status: (await getPiece(db, piece.id))?.status } });
    }),

    route("POST", "/api/pieces/:id/notes", async (req, res, ctx) => {
      const body = parse(Note, await readJson(req));
      const p = await pieceReviewOf(deps, id(ctx));
      const piece = p.piece;
      if (body.edlVersion !== piece.edlVersion) throw new HttpError(409, "old_version", `Notes go on the current version, v${piece.edlVersion}.`);
      const nctx = { lane: laneOf(piece.lane).id, via: "web" as const, now: nowOf(deps), segments: p.materials.segments };
      if (body.fill) {
        const fill = fillsOf(piece).find((f) => f.id === body.fill!.id);
        if (!fill) throw new HttpError(400, "no_fill", `This piece has no planned fill ${body.fill.id}`);
        if (body.fill.action === "note" && !body.text?.trim()) throw new HttpError(400, "no_text", "A note on a fill needs words");
        const note = await addFillNote(db, { pieceId: piece.id, edlVersion: piece.edlVersion, fill, action: body.fill.action, text: body.text ?? null }, nctx);
        return sendJson(res, 200, { ok: true, note: noteView(note) });
      }
      if (body.parentId) {
        const parent = await getNote(db, body.parentId);
        if (!parent || parent.pieceId !== piece.id) throw new HttpError(400, "bad_parent", "That note isn't on this piece");
      }
      let platform: string | null = null;
      if (body.renderId) {
        const render = rendersOf(p.materials).get(body.renderId);
        if (!render) throw new HttpError(400, "bad_render", "That render isn't part of this piece's current version");
        platform = render.platform;
        const { fps, frames } = render.media;
        if (body.fps !== fps) throw new HttpError(400, "bad_fps", `That render runs at ${fps} fps`);
        if (body.frameIn === null || body.frameIn === undefined || body.frameIn >= frames) throw new HttpError(400, "bad_frame", `Frames run 0 to ${frames - 1}`);
        if (body.frameOut !== null && body.frameOut !== undefined && (body.frameOut < body.frameIn || body.frameOut >= frames)) throw new HttpError(400, "bad_frame", "The range ends before it starts, or past the end");
      } else if (body.frameIn !== null && body.frameIn !== undefined) {
        throw new HttpError(400, "bad_render", "A note on a frame names its render");
      }
      const voiceKey = body.voice ? await voiceKeyOf(deps, body.voice, piece.id) : null;
      if (!voiceKey && !body.text?.trim()) throw new HttpError(400, "no_text", "A note needs words or a voice note");
      const note = await saveNote(() => addFrameNote(
        db,
        {
          pieceId: piece.id,
          renderId: body.renderId ?? null,
          edlVersion: piece.edlVersion,
          frameIn: body.renderId ? (body.frameIn ?? null) : null,
          frameOut: body.renderId ? (body.frameOut ?? null) : null,
          fps: body.renderId ? (body.fps ?? null) : null,
          shape: body.shape ?? null,
          text: voiceKey ? null : (body.text ?? null),
          voiceKey,
          parentId: body.parentId ?? null,
        },
        { ...nctx, platform },
      ));
      if (voiceKey) await queueNoteTranscript(db, note.id, piece.lane);
      sendJson(res, 200, { ok: true, note: noteView(note) });
    }),

    route("POST", "/api/notes/audio", async (req, res) => {
      const body = parse(Audio, await readJson(req));
      const base = body.type.split(";")[0]!.trim().toLowerCase();
      const ext = VOICE_TYPES[base];
      if (!ext) throw new HttpError(400, "bad_type", "Voice notes are audio/mp4, audio/webm or audio/ogg");
      if (body.size > MAX_VOICE_BYTES) throw new HttpError(413, "too_big", "A voice note is at most 25 MB (about 10 minutes)");
      const piece = await getPiece(db, body.pieceId);
      if (!piece) throw new HttpError(404, "no_piece", `No piece ${body.pieceId}`);
      const k = `notes/${piece.id}/${ulid(nowOf(deps).getTime())}.${ext}`;
      const putUrl = await deps.multipart.signPut(k, base, NOTE_PUT_TTL_SECONDS, body.size);
      sendJson(res, 200, { ok: true, putUrl, contentType: base, ticket: await voiceTicket(deps, { key: k, pieceId: piece.id, bytes: body.size }) });
    }),

    route("POST", "/api/packages/:id/edit", async (req, res, ctx) => {
      const body = parse(PackageEdit, await readJson(req));
      const p = await pieceReviewOf(deps, body.pieceId);
      const pkg = p.materials.platforms.find((x) => x.packageId === id(ctx));
      if (!pkg) throw new HttpError(404, "no_package", "That package isn't on this piece");
      if (p.piece.status !== "in_review") throw new HttpError(409, "not_in_review", `This piece is ${p.piece.status}; its packages are settled.`);
      for (const f of Object.keys(body.fields)) if (!(f in pkg.fields)) throw new HttpError(400, "bad_field", `The ${pkg.label} package has no ${f}`);
      const lint = await lintEdit(deps, p.piece, pkg, body.fields);
      const done = await sourceOf(deps).editPackage(db, id(ctx), body.fields, lint ? { lint } : {});
      if (!done) throw new HttpError(404, "no_package", "That package is gone");
      await recordEdit(deps, p.piece, id(ctx), done.platform, done.before, done.after);
      sendJson(res, 200, { ok: true, before: done.before, after: done.after, flags: lint?.entries ?? [] });
    }),

    route("POST", "/api/windows/:id/choice", async (req, res, ctx) => {
      const body = parse(WindowPick, await readJson(req));
      const p = await pieceReviewOf(deps, body.pieceId);
      const w = p.materials.windows.find((x) => x.id === id(ctx));
      if (!w) throw new HttpError(404, "no_window", "That window isn't on this piece");
      const done = await sourceOf(deps).chooseWindow(db, w.id, body.choice);
      if (!done) throw new HttpError(404, "no_window", "That window is gone");
      const kind = w.kind === "voice" ? "voice" : "picture";
      await recordFeedback(
        db,
        {
          lane: laneOf(p.piece.lane).id,
          kind: "taste",
          stage: "enhance",
          target: targetRef("window", w.id),
          text: body.choice === "original" ? `Picked the original ${kind} over the enhanced one` : `Kept the enhanced ${kind} over the original`,
          summary: `Enhance choice: ${w.label}`,
          via: "web",
        },
        nowOf(deps),
      );
      sendJson(res, 200, { ok: true, choice: body.choice });
    }),

    route("POST", "/api/feedback", async (req, res) => {
      const body = parse(Door, await readJson(req));
      const lane: LaneId = body.lane && isLaneId(body.lane) ? body.lane : deps.config.defaultLane;
      const event = await recordFeedback(db, { lane, text: body.text, via: "web", target: body.page ? targetRef("page", body.page) : null }, nowOf(deps));
      sendJson(res, 200, { ok: true, id: event.id });
    }),
  ];
}
