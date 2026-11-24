// Finals come back (the Resolve room, part 2; docs/plans/wp-resolve-export.md):
// a video sent to the bot with the caption "#final 14-2" (optionally a
// platform: "#final 14-2 tiktok") is that piece's hand-finished master.
//
//   receiveFinal  the inbound handler: the caption read, the piece found and
//                 checked (approved, this lane, a platform it posts to), a
//                 renders row for the file (flag hand_finished), and the
//                 final_capture job. Refusals are one line, and change nothing
//   captureFinal  final_capture (api): Telegram to R2 under final/, then final_check
//   checkFinal    final_check (render): the file probed, its row done, the
//                 existing technical QC (stations/15-qc runQcJob) run on it,
//                 its packages pointed at it (ready again, the package lints
//                 run again, a note says it's hand-finished), and its card:
//                 Approve final or Keep Studio cut (a fine_cut gate,
//                 shared/final-gate.ts). Rye's tap decides through decideGate().
//
// Platforms: one named, or by default every approved package whose Studio
// render has the same shape as the piece's first (9:16 or 16:9): one
// vertical finish stands in for TikTok, Reels and Shorts.
//
// The renders row is the record that it was hand-finished: packages, the post
// today zip, posts and the numbers all reach it through packages.render_id.
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { ulid } from "ulid";
import type { BlobStore } from "../../shared/blob.ts";
import type { Config } from "../../shared/config.ts";
import type { Db } from "../../shared/db/client.ts";
import { packages, renders } from "../../shared/db/schema.ts";
import { HAND_FINISHED } from "../../shared/final-gate.ts";
import { latestGate, openGate, setGateMessage } from "../../shared/gates.ts";
import { ensureJob } from "../../shared/jobs.ts";
import { laneFromText, laneOf } from "../../shared/lanes.ts";
import { MAX_CAPTION, type Button, type Messenger, type TelegramFiles } from "../../shared/messenger.ts";
import { packagesOf, type PackageRow } from "../../shared/packages.ts";
import { getPiece, type PieceRow } from "../../shared/pieces.ts";
import { PROFILES, isPlatformId, resolvePlatform, type PlatformId } from "../../shared/platforms.ts";
import { BATCHABLE_FORMATS } from "../../shared/piece-gate.ts";
import type { MediaTools } from "../09-normalize/tools.ts";
import { relintRow } from "../16-package/station.ts";
import { codeOfPiece, findPiece, parsePieceRef, refText, type PieceRef } from "./refs.ts";

const FINAL_TAG = /(?:^|\s)#final\b/i;
export const isFinalCaption = (caption: string | null | undefined): boolean => FINAL_TAG.test(caption ?? "");

export const FINAL_USAGE = "Send the finished video with the caption #final 14-2, or #final 14-2 tiktok for one platform. The piece's number is on its post today card.";

const label = (p: string): string => PROFILES[p as PlatformId]?.label ?? p;
const list = (ps: readonly string[]): string => (ps.length <= 1 ? ps.map(label).join("") : `${ps.slice(0, -1).map(label).join(", ")} and ${label(ps.at(-1)!)}`);

export type FinalCaption = { ref: PieceRef; platform: string | null; lane: ReturnType<typeof laneFromText> } | { error: string };

/** "#final 14-2", "#final 14-2 tiktok", "Done! #final #14 2 reels #du". */
export function parseFinalCaption(caption: string): FinalCaption {
  const after = caption.slice(caption.search(FINAL_TAG)).replace(FINAL_TAG, " ");
  const parsed = parsePieceRef(after);
  if (!parsed) return { error: FINAL_USAGE };
  const words = parsed.rest.split(/\s+/).filter((w) => w && !w.startsWith("#"));
  return { ref: parsed.ref, platform: words[0]?.toLowerCase() ?? null, lane: laneFromText(caption) };
}

/** The everyday words for a platform. */
const WORDS: Record<string, PlatformId> = {
  tiktok: "tiktok",
  tt: "tiktok",
  shorts: "youtube_short",
  short: "youtube_short",
  reels: "instagram_reel",
  reel: "instagram_reel",
  ig: "instagram_reel",
  insta: "instagram_reel",
  fb: "facebook_reel",
  linkedin: "linkedin",
  x: "x",
  twitter: "x",
  threads: "threads",
};

/**
 * The platform a word means, among the piece's: an id ("youtube_short"), an
 * everyday word ("reels"), or an account ("youtube") when the piece has one
 * surface there. The error finishes "Piece 14-2 ..." (a platform that is real
 * but not the piece's says so: Divine Union never goes to LinkedIn).
 */
export function platformFor(word: string, have: readonly string[]): { platform: PlatformId } | { error: string } {
  const w = word.toLowerCase().replace(/-/g, "_");
  const known = resolvePlatform(w) ?? WORDS[w] ?? null;
  if (known && have.includes(known)) return { platform: known };
  const byAccount = have.filter((p) => isPlatformId(p) && PROFILES[p].account === w) as PlatformId[];
  if (!known && byAccount.length === 1) return { platform: byAccount[0]! };
  if (byAccount.length > 1) return { error: `goes to ${list(byAccount)}. Name one` };
  const account = Object.values(PROFILES).find((p) => p.account === w);
  if (known || account) return { error: `doesn't go to ${known ? label(known) : account!.label}. It goes to ${list(have)}` };
  return { error: `has no platform called "${word}". It goes to ${list(have)}` };
}

export type FinalFile = { fileId: string; fileUniqueId: string; mime: string; fileSize: number | null; fileName: string | null; caption: string | null };
export type ReceiveFinalResult = { ok: boolean; reply: string; renderId?: string; code?: string };

/** Approved packages of the piece's current cut, in the order they were made. */
async function approvedOf(db: Db, piece: PieceRow): Promise<PackageRow[]> {
  return (await packagesOf(db, piece.id, piece.edlVersion)).filter((p) => p.status === "approved");
}

/**
 * The platforms a final serves: the one named, or every approved package
 * whose Studio render has the first one's shape (9:16 or 16:9): one vertical
 * finish stands in for the vertical cuts, whatever each drew on top.
 */
export function finalPlatforms(approved: readonly { platform: string; aspect: string | null }[], named: PlatformId | null): string[] {
  if (named) return [named];
  const first = approved[0];
  if (!first) return [];
  return approved.filter((p) => p.aspect === first.aspect).map((p) => p.platform);
}

const sanitize = (s: string): string => s.replace(/[^A-Za-z0-9 ._-]+/g, "").trim().slice(0, 40) || "someone";

/** The R2 key a final lives under: final/, kept with no lifecycle rule, next to the Studio's renders. */
export const finalFileKey = (orderId: string, pieceId: string, platform: string, edlVersion: number, attempt: number): string => `final/${orderId}/${pieceId}/final-${platform}-e${edlVersion}-h${attempt}.mp4`;

/**
 * A #final video: the piece and platforms checked, its renders row made, and
 * final_capture queued. Every refusal names why, and changes nothing.
 * from: who sent it (Rye, or his partner by name).
 */
export async function receiveFinal(deps: { db: Db }, f: FinalFile, from: string): Promise<ReceiveFinalResult> {
  const refuse = (reply: string): ReceiveFinalResult => ({ ok: false, reply });
  if (!f.mime.startsWith("video/")) return refuse("A final is a video. Export it from Resolve as H.264 or H.265 and send it with #final 14-2.");
  const cap = parseFinalCaption(f.caption ?? "");
  if ("error" in cap) return refuse(cap.error);
  const found = await findPiece(deps.db, cap.ref);
  if (!found) return refuse(`No piece ${refText(cap.ref)}. Nothing was changed.`);
  const { piece } = found;
  const code = await codeOfPiece(deps.db, piece);
  const lane = laneOf(piece.lane);
  if (cap.lane && cap.lane.lane !== lane.id) return refuse(`Piece ${code} is ${lane.label}, not ${laneOf(cap.lane.lane).label}. Nothing was changed.`);
  if (piece.status !== "approved") {
    const where = piece.status === "in_review" ? "it's waiting in review" : `it's ${piece.status.replace(/_/g, " ")}`;
    return refuse(`Piece ${code} isn't approved yet (${where}). Approve its Studio cut first, then send the final again.`);
  }
  const approved = await approvedOf(deps.db, piece);
  if (approved.length === 0) return refuse(`Piece ${code} has no approved package to finish. Nothing was changed.`);
  let named: PlatformId | null = null;
  if (cap.platform) {
    const p = platformFor(cap.platform, approved.map((a) => a.platform));
    if ("error" in p) return refuse(`Piece ${code} ${p.error}. Nothing was changed.`);
    named = p.platform;
  }
  const studioRows = await deps.db.select().from(renders).where(and(eq(renders.pieceId, piece.id), eq(renders.edlVersion, piece.edlVersion)));
  const aspectOf = (renderId: string | null) => studioRows.find((r) => r.id === renderId)?.aspect ?? null;
  const platforms = finalPlatforms(
    approved.map((a) => ({ platform: a.platform, aspect: aspectOf(a.renderId) })),
    named,
  );
  const hash = createHash("sha256").update(`${HAND_FINISHED}:${piece.id}:tg:${f.fileUniqueId}`).digest("hex");
  if (studioRows.some((r) => r.recipeHash === hash)) return refuse(`Already have that final for piece ${code}.`);
  // The Studio render it replaces gives the row its shape until the file is probed.
  const base = approved.find((a) => a.platform === platforms[0])!;
  const studio = studioRows.find((r) => r.id === base.renderId);
  if (!studio) return refuse(`Piece ${code}'s ${label(platforms[0]!)} package has no Studio render to compare with. Nothing was changed.`);
  const variantKey = `final-${platforms[0]}`.slice(0, 64);
  const id = ulid();
  await deps.db.transaction(async (tx) => {
    const [{ n }] = await tx
      .select({ n: sql<number>`coalesce(max(${renders.attempt}), 0)` })
      .from(renders)
      .where(and(eq(renders.pieceId, piece.id), eq(renders.variantKey, variantKey), eq(renders.edlVersion, piece.edlVersion)));
    const attempt = Number(n) + 1;
    await tx.insert(renders).values({
      id,
      pieceId: piece.id,
      orderId: piece.orderId,
      edlVersion: piece.edlVersion,
      variantKey,
      aspect: studio.aspect,
      lengthId: studio.lengthId,
      hookId: studio.hookId,
      role: "variant",
      recipeHash: hash,
      attempt,
      status: "queued",
      platforms,
      finalKey: finalFileKey(piece.orderId, piece.id, platforms[0]!, piece.edlVersion, attempt),
      width: studio.width,
      height: studio.height,
      fps: studio.fps,
      durationSec: studio.durationSec,
      graphics: "none",
      enhanced: studio.enhanced,
      flags: [HAND_FINISHED, `final_from:${sanitize(from)}`],
    });
  });
  await ensureJob(deps.db, { kind: "final_capture", subject: `final:${id}`, laneId: piece.lane, payload: { renderId: id, fileId: f.fileId }, maxAttempts: 4, priority: 1 });
  return { ok: true, renderId: id, code, reply: `Got the final for piece ${code} (${list(platforms)}). Checking it now; its card comes here.` };
}

/** final_capture: the file from Telegram to R2, then final_check. Returns false when there's nothing to do. */
export async function captureFinal(deps: { db: Db; blobs: BlobStore; telegramFiles: TelegramFiles }, renderId: string, fileId: string, opts: { signal?: AbortSignal } = {}): Promise<boolean> {
  const [row] = await deps.db.select().from(renders).where(eq(renders.id, renderId));
  if (!row || row.status !== "queued" || !row.finalKey) return false;
  if (!(await deps.blobs.head(row.finalKey))) {
    const body = await deps.telegramFiles.download(fileId);
    const stop = () => body.destroy(new Error("The copy to R2 was aborted"));
    opts.signal?.addEventListener("abort", stop, { once: true });
    try {
      await deps.blobs.putStream(row.finalKey, body, "video/mp4");
    } finally {
      opts.signal?.removeEventListener("abort", stop);
    }
    opts.signal?.throwIfAborted();
    await deps.telegramFiles.release?.(fileId);
  }
  await ensureJob(deps.db, { kind: "final_check", subject: `final:${renderId}`, laneId: (await getPiece(deps.db, row.pieceId))?.lane ?? null, payload: { renderId }, maxAttempts: 3, priority: 1 });
  return true;
}

/** A file that isn't a video the Studio can post: the final fails with this, and Rye hears it. Not retried. */
export class NotAFinal extends Error {}

/** What QC said, as the card shows it. */
export type FinalQc = { pass: boolean; issues: { message: string; fail: boolean }[] } | null;

export type CheckDeps = {
  db: Db;
  blobs: BlobStore;
  tools: Pick<MediaTools, "probe">;
  messenger: Messenger;
  config: Pick<Config, "docsDir" | "kayfabe">;
  /** Technical QC on the final's render (stations/15-qc runQcJob); null when QC isn't wired here. */
  qc: (renderId: string) => Promise<FinalQc>;
};

/** A final card's button data: fc:<gateId>:a (Approve final) or :k (Keep Studio cut). */
export const finalButtonData = (gateId: string, choice: "a" | "k"): string => `fc:${gateId}:${choice}`;
export function parseFinalButton(data: string): { gateId: string; decision: "approve" | "kill" } | null {
  const m = /^fc:([0-9A-Z]{26}):([ak])$/.exec(data);
  return m ? { gateId: m[1]!, decision: m[2] === "a" ? "approve" : "kill" } : null;
}

const clock = (sec: number): string => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;
const mb = (bytes: number): string => `${Math.max(1, Math.round(bytes / 1e6))} MB`;

/** The card: what came back, QC's verdict, the lints, and what the two buttons do. */
export function finalCardText(o: {
  code: string;
  platforms: readonly string[];
  from: string;
  probe: { durationSec: number; width: number; height: number; fps: number };
  bytes: number;
  expected: { width: number; height: number; durationSec: number };
  qc: FinalQc;
  lint: readonly string[];
  longForm: boolean;
}): string {
  const lines = [
    `Hand-finished final for piece ${o.code}: ${list(o.platforms)}. From ${o.from}.`,
    `${clock(o.probe.durationSec)}, ${o.probe.width}x${o.probe.height}, ${Math.round(o.probe.fps * 100) / 100} fps, ${mb(o.bytes)}. The Studio's cut: ${clock(o.expected.durationSec)}, ${o.expected.width}x${o.expected.height}.`,
  ];
  if (o.qc === null) lines.push("QC: not run here. Watch it before you approve.");
  else if (o.qc.issues.length === 0) lines.push("QC: passed.");
  else {
    const shown = o.qc.issues.slice(0, 4).map((i) => `${i.fail ? "Problem" : "Note"}: ${i.message}`);
    lines.push(`QC: ${o.qc.pass ? "passed, with notes" : "failed"}.`, ...shown, ...(o.qc.issues.length > 4 ? [`And ${o.qc.issues.length - 4} more.`] : []));
  }
  const lint = o.lint.filter((l) => !l.startsWith("final:"));
  if (lint.length) lines.push(`Package checks: ${lint.slice(0, 3).join("; ")}`);
  if (o.longForm) lines.push("Long-form: it posts only with your Approve on this cut.");
  lines.push("Approve final puts it in place of the Studio's cut. Keep Studio cut leaves the Studio's.");
  return lines.join("\n").slice(0, MAX_CAPTION);
}

/** The note a package carries while it plays a hand-finished final. */
export const FINAL_NOTE = "final: hand-finished in DaVinci Resolve; Rye approves it on its card";

/**
 * final_check: probe, QC, the packages swapped onto the final (ready, waiting
 * for Rye), and its card. A file that isn't a video fails the row (NotAFinal).
 */
export async function checkFinal(deps: CheckDeps, renderId: string, opts: { signal?: AbortSignal } = {}): Promise<{ gateId: string } | null> {
  const [row] = await deps.db.select().from(renders).where(eq(renders.id, renderId));
  // queued: just captured. done: a retry after the probe (its card is the open gate, if one went out).
  if (!row || (row.status !== "queued" && row.status !== "done") || !row.finalKey) return null;
  if (row.status === "done" && (await latestGate(deps.db, row.id))?.tgMessageId) return null;
  const piece = await getPiece(deps.db, row.pieceId);
  if (!piece) return null;
  const code = await codeOfPiece(deps.db, piece);
  // The packages it serves: approved ones of this cut (or ready: a retry, or an earlier final's), never a draft or an excluded one.
  const targets = (await packagesOf(deps.db, piece.id, row.edlVersion)).filter((p) => (row.platforms ?? []).includes(p.platform) && (p.status === "approved" || p.status === "ready"));
  if (targets.length === 0) throw new NotAFinal(`piece ${code} has no approved package for ${list(row.platforms ?? [])} anymore`);
  const dir = await mkdtemp(path.join(tmpdir(), "final-"));
  try {
    const file = path.join(dir, "final.mp4");
    const bytes = await deps.blobs.download(row.finalKey, file);
    const probe = await deps.tools.probe(file, opts.signal).catch((err: unknown) => {
      throw new NotAFinal(`it didn't read as a video (${err instanceof Error ? err.message.slice(0, 120) : String(err)})`);
    });
    if (!(probe.durationSec > 0) || !probe.width || !probe.height) throw new NotAFinal("it has no picture to post");
    // What the Studio's render it stands in for was: the row was made in its shape at intake.
    const studio = { width: row.width, height: row.height, durationSec: row.durationSec };
    const fps = probe.fps > 0 ? probe.fps : row.fps;
    await deps.db
      .update(renders)
      .set({ status: "done", width: probe.width, height: probe.height, fps, durationSec: probe.durationSec, frames: Math.round(probe.durationSec * fps), bytes, error: null })
      .where(eq(renders.id, row.id));
    // The existing technical QC, on the final as it would on a Studio render.
    const qc = await deps.qc(row.id);
    let lintShown: string[] = [];
    for (const p of targets) {
      const lint = [...(await relintRow({ config: deps.config }, p)).filter((l) => !l.startsWith("final:")), FINAL_NOTE];
      lintShown = [...new Set([...lintShown, ...lint])];
      await deps.db.update(packages).set({ renderId: row.id, status: "ready", zipKey: null, lint }).where(eq(packages.id, p.id));
    }
    const gate = await openGate(deps.db, { laneId: piece.lane, kind: "fine_cut", subjectRef: row.id, subjectVersion: row.edlVersion });
    const from = (row.flags ?? []).find((f) => f.startsWith("final_from:"))?.slice("final_from:".length) ?? "Rye";
    const caption = finalCardText({
      code,
      platforms: targets.map((t) => t.platform),
      from,
      probe: { durationSec: probe.durationSec, width: probe.width, height: probe.height, fps },
      bytes,
      expected: studio,
      qc,
      lint: lintShown,
      longForm: !BATCHABLE_FORMATS.includes(piece.format),
    });
    const buttons: Button[][] = [[{ text: "Approve final", data: finalButtonData(gate.id, "a") }, { text: "Keep Studio cut", data: finalButtonData(gate.id, "k") }]];
    let messageId: number;
    if (bytes <= deps.messenger.maxUploadBytes) {
      messageId = await deps.messenger.sendVideo({ path: file, filename: `final-${code}.mp4` }, { caption, buttons, width: probe.width, height: probe.height, durationSec: probe.durationSec });
    } else {
      const url = await deps.blobs.presignGet(row.finalKey, 7 * 24 * 3600, { downloadAs: `final-${code}.mp4` });
      messageId = await deps.messenger.send(`${caption}\nToo big to play here: ${url}`, { buttons });
    }
    await setGateMessage(deps.db, gate.id, messageId);
    return { gateId: gate.id };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** A final that didn't take: its row fails with why, and Rye hears it. */
export async function failFinal(deps: { db: Db; messenger: Messenger }, renderId: string, why: string): Promise<void> {
  const [row] = await deps.db.select().from(renders).where(eq(renders.id, renderId));
  if (!row) return;
  await deps.db.update(renders).set({ status: "failed", error: why.slice(0, 4000) }).where(eq(renders.id, renderId));
  const piece = await getPiece(deps.db, row.pieceId);
  const code = piece ? await codeOfPiece(deps.db, piece) : row.pieceId;
  await deps.messenger.send(`The final for piece ${code} didn't take: ${why}. Nothing was changed. Send it again with #final ${code}.`);
}
