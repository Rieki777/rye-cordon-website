// Dead-job alerts in Rye's words (QA M8, 2026-11-19). A job out of attempts
// used to arrive as "Dead job: graphics on 01M7... after 2 tries: <error>",
// one per variant. Now each says where (order and piece number, or the
// upload's #), what stopped in plain words, what it means for him, and the
// next step; repeats of the same failure in one order arrive as one line.
// The technical line (kind, ids, the raw error) goes to the log, and Sentry
// keeps the record (report.deadJob).
import { eq, inArray } from "drizzle-orm";
import type { Db } from "../shared/db/client.ts";
import { enhanceWindows, orders, pieces, renders, uploads } from "../shared/db/schema.ts";
import { LEASE_EXPIRED, type Job, type JobKind } from "../shared/jobs.ts";
import { mentionsNoSuchKey } from "../shared/storage-rules.ts";

type Words = { what: string; means?: string };

/** What each kind does, as Rye would say it, and what its failure means for him (when that is always the same). */
export const KIND_WORDS: Record<JobKind, Words> = {
  capture: { what: "downloading the file" },
  transcribe: { what: "transcription" },
  story_brain: { what: "the story brain" },
  cut: { what: "cutting the clips" },
  redo: { what: "the Redo" },
  lessons: { what: "learning from your reviews", means: "Your reviews are kept for the next run." },
  sort: { what: "sorting your notes", means: "Your notes are kept for the next run." },
  provider_poll: { what: "waiting on a paid AI call", means: "The call is settled at its estimate." },
  trial: { what: "a shadow trial", means: "Your real output isn't touched." },
  multipart_sweep: { what: "cleaning up unfinished uploads" },
  order_advance: { what: "moving the order along" },
  piece_advance: { what: "moving the piece along" },
  order_plan: { what: "planning the order" },
  order_replan: { what: "replanning the order" },
  normalize: { what: "preparing a video" },
  analyze: { what: "reading the picture and faces" },
  sync: { what: "syncing the cameras" },
  color_fit: { what: "matching color between cameras" },
  enhance_picture: { what: "cleaning up the picture", means: "Those moments use the original picture." },
  enhance_voice: { what: "cleaning up the sound", means: "Those moments use the original sound." },
  mezz: { what: "making the library copy", means: "Nothing waits on it." },
  enhance_voice_remote: { what: "the paid sound cleanup", means: "Those moments use the original sound." },
  enhance_order: { what: "the cleanup pass" },
  mine: { what: "finding the best moments" },
  direct: { what: "editing the piece" },
  direct_revise: { what: "revising the edit" },
  review_ping: { what: "sending the review card" },
  note_transcribe: { what: "transcribing your voice note", means: "The note is saved as audio." },
  render_piece: { what: "rendering", means: "It isn't in the review room until it renders." },
  render_variant: { what: "rendering a version", means: "That version isn't in the review room until it renders." },
  graphics: { what: "drawing the on-screen text", means: "Those versions render with plain captions instead." },
  qc: { what: "checking the render" },
  critic: { what: "the critic's review" },
  package: { what: "writing the titles and captions" },
  cover: { what: "making the cover" },
  package_zip: { what: "making the download zip", means: "Tap Download again to try once more." },
  db_backup: { what: "the database backup", means: "The older backups are untouched." },
  bed_capture: { what: "downloading a music bed", means: "Send the file again with #bed." },
  bed_analyze: { what: "measuring a music bed", means: "Send the file again with #bed." },
  bed_compose: { what: "making Eleven Music beds", means: "The beds made before it stopped are kept." },
  numbers_digest: { what: "the weekly numbers", means: "/numbers tries again." },
  resolve_export: { what: "making a Resolve bundle", means: "/resolve tries again." },
  final_capture: { what: "downloading a #final video", means: "Send the file again with #final." },
  final_check: { what: "checking a #final video", means: "Send the file again with #final." },
  blender_scene: { what: "writing a Blender scene and its preview", means: "Tap Redo on its card, or send /blender again." },
  blender_render: { what: "rendering a Blender clip", means: "Tap Redo on its card, or send /blender again." },
};

/** The last error as a short plain reason, never a link or an id. */
export function plainReason(lastError: string | null, clean: (s: string) => string = (s) => s): string {
  const raw = lastError ?? "";
  if (!raw.trim()) return "no reason was recorded";
  if (raw.startsWith(LEASE_EXPIRED)) return "the service stopped under it each time (a restart, or it ran out of memory)";
  if (mentionsNoSuchKey(raw)) return "a file it needs is gone from storage (R2 deletes review/ after 60 days, enhanced/ after 90, raw/ after 180)";
  if (/ran past the .* limit|timed out/i.test(raw)) return "it ran past its time limit";
  if (/budget|ceiling/i.test(raw)) return "it hit a spending cap";
  const first = clean(raw.split("\n")[0] ?? raw)
    .replace(/\b[0-9A-HJKMNP-TV-Z]{26}\b/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.:]$/, "");
  return first.length > 140 ? `${first.slice(0, 140)}...` : first || "no reason was recorded";
}

export type Place = { orderId: string | null; orderSeq: number | null; pieceN: number | null; uploadSeq: number | null };

const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

/** Where a job worked: its order and piece, or its upload, from its subject and payload. */
export async function placeOf(db: Db, job: Pick<Job, "subject" | "payload">): Promise<Place> {
  const p = (job.payload ?? {}) as Record<string, unknown>;
  let orderId = str(p.orderId);
  let pieceId = str(p.pieceId);
  let uploadSeq: number | null = null;
  if (!pieceId) {
    const [piece] = await db.select({ id: pieces.id }).from(pieces).where(eq(pieces.id, job.subject));
    if (piece) pieceId = piece.id;
  }
  if (!pieceId) {
    const [r] = await db.select({ pieceId: renders.pieceId, orderId: renders.orderId }).from(renders).where(eq(renders.id, job.subject));
    if (r) ({ pieceId, orderId } = { pieceId: r.pieceId, orderId: orderId ?? r.orderId });
  }
  if (!orderId && !pieceId) {
    const [w] = await db.select({ orderId: enhanceWindows.orderId }).from(enhanceWindows).where(eq(enhanceWindows.id, job.subject));
    if (w) orderId = w.orderId;
  }
  if (!orderId && !pieceId) {
    const [u] = await db.select({ seq: uploads.seq, orderId: uploads.orderId }).from(uploads).where(eq(uploads.sourceId, job.subject));
    if (u) ({ uploadSeq, orderId } = { uploadSeq: u.seq, orderId: u.orderId });
  }
  let pieceN: number | null = null;
  if (pieceId) {
    const [piece] = await db.select({ n: pieces.n, orderId: pieces.orderId }).from(pieces).where(eq(pieces.id, pieceId));
    if (piece) ({ pieceN, orderId } = { pieceN: piece.n, orderId: orderId ?? piece.orderId });
  }
  orderId ??= job.subject;
  const [o] = await db.select({ seq: orders.seq }).from(orders).where(inArray(orders.id, [orderId]));
  if (!o) orderId = null;
  return { orderId, orderSeq: o?.seq ?? null, pieceN, uploadSeq };
}

const list = (ns: number[]): string => (ns.length <= 1 ? String(ns[0] ?? "") : `${ns.slice(0, -1).join(", ")} and ${ns.at(-1)}`);

/**
 * One line for one or more dead jobs of the same kind and reason in one
 * place. note: what the job's consequences said (onDead), kept when it names
 * a command (" /retry 42"), else the kind's own meaning is used.
 */
export function deadAlertLine(group: { kind: JobKind; reason: string; places: Place[]; note: string; count: number }): string {
  const words = KIND_WORDS[group.kind] ?? { what: group.kind.replace(/_/g, " ") };
  const first = group.places[0]!;
  const pieceNs = [...new Set(group.places.map((p) => p.pieceN).filter((n): n is number => n !== null))].sort((a, b) => a - b);
  const where =
    first.orderSeq !== null
      ? `Order ${first.orderSeq}${pieceNs.length ? `, ${pieceNs.length > 1 ? "pieces" : "piece"} ${list(pieceNs)}` : ""}`
      : first.uploadSeq !== null
        ? `#${first.uploadSeq}`
        : "The Studio";
  const times = group.count > 1 ? ` (${group.count} times)` : "";
  const note = group.note.trim();
  const command = /(^|\s)\/[a-z]+/.test(note) ? note : "";
  const means = words.means ?? (command ? "" : note);
  const next = command
    ? command
    : pieceNs.length
      ? "Redo on the piece in the review room tries again."
      : first.orderSeq !== null
        ? `/order ${first.orderSeq} shows where it stopped.`
        : "";
  return [`${where}: ${words.what} stopped working${times}: ${group.reason}.`, means, next].filter(Boolean).join(" ");
}
