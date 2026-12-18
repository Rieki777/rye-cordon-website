// Rye's verdicts on finished pieces as reviews the lessons run reads (Ask and
// Learn G2 and G7, Rye's answer 3: a plain Approve counts as a vote for what
// that piece did).
//
//   recordPieceReview  one `feedback` row per Approve, Redo or Kill on a piece,
//                      with the piece as Rye saw it (PieceSnapshot), whether he
//                      wrote a word or not. Its clip_id is the piece id, its
//                      source_id the order id; the note that came with it is
//                      a feedback_events row pointing at it (review_id).
//   pieceTally         per kind of piece (format, and series when it has one),
//                      how many Rye approved, sent back and killed lately in a
//                      lane: what the planner reads (G7).
//   tallySection       that tally as the planner's prompt section, fenced as data.
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import type { Conn } from "./db/client.ts";
import { edls, feedback, orders, pieces, renders } from "./db/schema.ts";
import type { PieceSnapshot, Verdict } from "./feedback.ts";
import { fence } from "./fence.ts";
import type { LaneId } from "./lanes.ts";

type PieceRow = typeof pieces.$inferSelect;

/** How far back the planner's tally looks. */
export const TALLY_DAYS = 30;

/** A piece's kind, as the planner plans it: its format, and its series when it has one ("short", "short ship"). */
export const pieceKind = (p: Pick<PieceRow, "format" | "series">): string => (p.series ? `${p.format} ${p.series}` : p.format);

/** "14-2a": how Rye names a piece of an order. */
const codeOf = (seq: number, piece: Pick<PieceRow, "id" | "n">): string => {
  const m = /-p(\d+)([a-z]?)$/.exec(piece.id);
  return `${seq}-${m ? `${Number(m[1])}${m[2]}` : piece.n}`;
};

const str = (x: unknown): string | null => (typeof x === "string" && x.trim() ? x.trim() : null);

/** What an Approve kept: the hook, and the platforms left on. */
export type KeptChoice = { hook?: string; platforms?: Record<string, boolean> };

/** The piece as Rye saw it when he decided, from the database alone (the decision's transaction). */
export async function pieceSnapshot(conn: Conn, piece: PieceRow, kept: KeptChoice = {}): Promise<PieceSnapshot> {
  const spec = piece.spec as { intent?: unknown; platforms?: unknown; length_sec?: { min?: unknown; max?: unknown } };
  const [order] = await conn.select({ seq: orders.seq }).from(orders).where(eq(orders.id, piece.orderId));
  const [edl] = piece.edlVersion
    ? await conn
        .select({ approveOdds: edls.approveOdds })
        .from(edls)
        .where(and(eq(edls.pieceId, piece.id), eq(edls.version, piece.edlVersion)))
    : [];
  const [master] = piece.edlVersion
    ? await conn
        .select({ durationSec: renders.durationSec })
        .from(renders)
        .where(and(eq(renders.pieceId, piece.id), eq(renders.edlVersion, piece.edlVersion), eq(renders.role, "master"), eq(renders.status, "done")))
        .orderBy(desc(renders.attempt))
        .limit(1)
    : [];
  const planned = Array.isArray(spec.platforms) ? spec.platforms.filter((p): p is string => typeof p === "string") : [];
  const off = kept.platforms ?? {};
  const min = Number(spec.length_sec?.min);
  const max = Number(spec.length_sec?.max);
  return {
    kind: "piece",
    code: codeOf(order?.seq ?? 0, piece),
    piece_id: piece.id,
    lane: piece.lane,
    series: piece.series,
    format: piece.format,
    piece_kind: pieceKind(piece),
    intent: str(spec.intent),
    platforms: planned.filter((p) => off[p] !== false),
    length_sec: master ? Math.round(master.durationSec * 10) / 10 : null,
    target_sec: Number.isFinite(min) && Number.isFinite(max) ? { min, max } : null,
    hook: kept.hook ?? null,
    approve_odds: edl?.approveOdds ?? null,
    edl_version: piece.edlVersion,
    redos: piece.redoCount,
  };
}

/**
 * G2: saves one review of a piece (Approve, Redo or Kill), with or without
 * words, so a lessons run sees what Rye keeps and what he kills. Returns its id.
 * Run it before the piece moves, so the snapshot is the piece he decided on.
 */
export async function recordPieceReview(
  conn: Conn,
  gateId: string,
  piece: PieceRow,
  verdict: Exclude<Verdict, "note">,
  text: string | null,
  kept: KeptChoice = {},
): Promise<number> {
  const clip = await pieceSnapshot(conn, piece, kept);
  const [saved] = await conn
    .insert(feedback)
    .values({
      clipId: piece.id,
      sourceId: piece.orderId,
      lane: piece.lane,
      verdict,
      text,
      clip,
      approveOdds: clip.approve_odds,
      firstPass: piece.redoCount === 0,
      gateId,
    })
    .$returningId();
  return saved.id;
}

export type KindTally = { kind: string; approved: number; redone: number; killed: number };

/**
 * G7: per kind of piece, how many verdicts of each Rye gave in the lane in the
 * last TALLY_DAYS days, most decided first. A piece sent back twice counts
 * twice under redone; its last word counts too.
 */
export async function pieceTally(conn: Conn, lane: LaneId, now = new Date(), days = TALLY_DAYS): Promise<KindTally[]> {
  const since = new Date(now.getTime() - days * 24 * 3_600_000);
  const rows = await conn
    .select({ verdict: feedback.verdict, clip: feedback.clip })
    .from(feedback)
    .where(
      and(
        eq(feedback.lane, lane),
        gte(feedback.createdAt, since),
        inArray(feedback.verdict, ["approve", "redo", "kill"]),
        sql`JSON_UNQUOTE(JSON_EXTRACT(${feedback.clip}, '$.kind')) = 'piece'`,
      ),
    );
  const by = new Map<string, KindTally>();
  for (const r of rows) {
    const snap = r.clip as Partial<PieceSnapshot>;
    const kind = str(snap.piece_kind) ?? str(snap.format) ?? "piece";
    const t = by.get(kind) ?? { kind, approved: 0, redone: 0, killed: 0 };
    if (r.verdict === "approve") t.approved++;
    else if (r.verdict === "redo") t.redone++;
    else t.killed++;
    by.set(kind, t);
  }
  const total = (t: KindTally) => t.approved + t.redone + t.killed;
  return [...by.values()].sort((a, b) => total(b) - total(a) || a.kind.localeCompare(b.kind));
}

/** One kind's line: "- short: 4 approved, 1 redone, 3 killed". */
export const tallyLine = (t: KindTally): string => `- ${t.kind}: ${t.approved} approved, ${t.redone} redone, ${t.killed} killed`;

/** The planner's section for pieceTally(): a heading, then the tally fenced as data. */
export function tallySection(tally: readonly KindTally[], days = TALLY_DAYS): string[] {
  return [`# What Rye kept and killed, by kind of piece (last ${days} days)`, fence("piece verdicts", tally.length ? tally.map(tallyLine).join("\n") : "(no pieces decided yet)")];
}
