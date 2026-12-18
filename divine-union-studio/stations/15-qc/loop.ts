// The QC loop (WP 1.8, studio design 8): technical QC on the master, then
// the critic; on a fail, code applies the fix ops through 1.4's
// applyCriticFix (applyEdlOps, then Check), which makes EDL v(n+1). The
// piece driver then finds render_master not done for the new version, so the
// master re-renders and qc_master and critic run again. At most
// MAX_FIX_ROUNDS fix rounds; the critic judges once more without fixing, and
// that verdict is what Rye sees. Then the variants render and get technical
// QC only.
//
// QC reads a render only through QcRenderSource (the narrow interface the
// 1.5 merge wires to its renders table), and qc_results is the only table it
// writes. qcClean() is what 1.7's batch approve reads.
import { and, asc, desc, eq } from "drizzle-orm";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { ulid } from "ulid";
import { getJson, type BlobStore } from "../../shared/blob.ts";
import { FileBrandKits, safeZoneFor, type BrandKit, type BrandKits } from "../../shared/brand.ts";
import type { Config } from "../../shared/config.ts";
import type { Conn, Db } from "../../shared/db/client.ts";
import { edls, jobs, qcResults } from "../../shared/db/schema.ts";
import { edlKey, outputTime, parseEdl, segmentHas, timeline, type Edl, type EdlOp, type VersionPick, type WordIndex } from "../../shared/edl.ts";
import type { NewJob } from "../../shared/jobs.ts";
import { laneOf, type LaneId } from "../../shared/lanes.ts";
import { getPiece, type PieceRow } from "../../shared/pieces.ts";
import { SAFE_ZONES, type Aspect, type PlatformId } from "../../shared/platforms.ts";
import type { AgentRunner } from "../../shared/agent.ts";
import type { Messenger } from "../../shared/messenger.ts";
import { audioKeyOf } from "../09-normalize/normalize.ts";
import { buildOrderSheet } from "../10-plan/plan.ts";
import type { StepCtx, StepDef, StepRegistry } from "../10-plan/flow.ts";
import { registerStep } from "../10-plan/flow.ts";
import { wordsOfOrder } from "../11-mine/mine.ts";
import { applyCriticFix, type DirectDeps } from "../12-direct/director.ts";
import { CriticFailed, criticPasses, derivedScores, runCritic, type CriticVerdict } from "./critic.ts";
import { QcLayout, passes, type QcIssue, type Range, type Rect } from "./detectors.ts";
import { compileFixes, describeFix, fixesForIssues, type Compiled, type CriticFix, type Rejected } from "./fixes.ts";
import { profileFor, type AudioReference, type TechnicalInput, type TechnicalResult } from "./technical.ts";
import { masterOf, newestMaster, newestVariants, variantsOf } from "./view.ts";

/** Fix rounds before Rye sees the piece: the critic judges MAX_FIX_ROUNDS + 1 times at most. */
export const MAX_FIX_ROUNDS = 2;

// ---- What QC reads of a render (the 1.5 merge wires this) -------------------------------

/** One rendered variant as QC reads it. Keys are R2 keys (1.5's renders row). */
export type QcRender = {
  id: string;
  pieceId: string;
  orderId: string;
  edlVersion: number;
  role: "master" | "variant";
  variantKey: string;
  aspect: Aspect;
  hookId: string;
  lengthId: string;
  /** The platform versions it serves. */
  platforms: PlatformId[];
  status: "queued" | "running" | "done" | "failed";
  /** The r{n}: a re-render of the same variant and EDL version is a new attempt (and a new render id). */
  attempt: number;
  finalKey: string | null;
  contactKey: string | null;
  hookSheetKey: string | null;
  layoutKey: string | null;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  /** The contact sheet's frame times, when the renderer recorded them; else QC works them out as 1.5 does. */
  contactTimes?: number[];
};

export interface QcRenderSource {
  /** The piece's renders of one EDL version. */
  rendersOf(pieceId: string, edlVersion: number): Promise<QcRender[]>;
  get(renderId: string): Promise<QcRender | null>;
  /**
   * Optional (1.5): fix what code can fix without the Director: re-master the
   * loudness by gainDb, or re-render with the measured A/V offset. True when
   * a new attempt of the render was started (QC runs again on it).
   */
  remaster?(render: QcRender, fix: { gainDb: number | null; avOffsetMs: number | null }): Promise<boolean>;
}

// The newest attempt of each render is the one QC reads (view.ts).
export { masterOf, newestMaster, newestVariants, qcClean, variantsOf } from "./view.ts";

// ---- Rows ---------------------------------------------------------------------------------

export type QcRow = typeof qcResults.$inferSelect;
export type FixStatus = "none" | "applied" | "revise" | "remaster" | "handoff";

export async function qcRowOf(db: Conn, renderId: string, layer: "technical" | "critic"): Promise<QcRow | null> {
  const [row] = await db.select().from(qcResults).where(and(eq(qcResults.renderId, renderId), eq(qcResults.layer, layer)));
  return row ?? null;
}

/** Writes a row once: a retry that finds its row keeps it. */
async function saveRow(db: Conn, row: Omit<QcRow, "id" | "createdAt">): Promise<QcRow> {
  await db
    .insert(qcResults)
    .values({ id: ulid(), ...row })
    .onDuplicateKeyUpdate({ set: { renderId: row.renderId } });
  return (await qcRowOf(db, row.renderId, row.layer))!;
}

const statusOf = (row: QcRow | null): FixStatus | null => ((row?.fixes as { status?: FixStatus } | null)?.status ?? null);

/**
 * The critic round a version's master is on: one more than the critic fixes
 * that led to this version (edls.made_by critic_fix, back to the first
 * version that isn't one) and the rounds this version already had (a
 * re-master is judged again). Rye's own Redo starts the count again.
 */
export async function roundOf(db: Conn, pieceId: string, edlVersion: number): Promise<number> {
  const versions = await db.select({ version: edls.version, madeBy: edls.madeBy }).from(edls).where(eq(edls.pieceId, pieceId)).orderBy(desc(edls.version));
  let chain = 0;
  for (const v of versions) {
    if (v.version > edlVersion) continue;
    if (v.madeBy !== "critic_fix") break;
    chain++;
  }
  const own = await db.select({ id: qcResults.id }).from(qcResults).where(and(eq(qcResults.pieceId, pieceId), eq(qcResults.edlVersion, edlVersion), eq(qcResults.layer, "critic")));
  return chain + own.length + 1;
}

// ---- Deps ----------------------------------------------------------------------------------

export type QcDeps = {
  db: Db;
  blobs: BlobStore;
  config: Config;
  agent: AgentRunner;
  renders: QcRenderSource;
  /** Technical QC on a local file (technical.ts with ffmpeg in the app; a fake in unit tests). */
  technical: (input: TechnicalInput) => Promise<TechnicalResult>;
  /** Where ffmpeg reads a reference source's audio from: a presigned link by default. */
  resolve?: (key: string, dir: string) => Promise<string>;
  kits?: BrandKits;
  messenger?: Messenger;
  /** Enqueues a job (the direct_revise fallback). The app passes shared/jobs.ts enqueue. */
  enqueue?: (job: NewJob) => Promise<unknown>;
  /** The Director's revise job for a note (app/direct-jobs.ts reviseJob). */
  reviseJob?: (pieceId: string, fromVersion: number, note: string, laneId: string) => NewJob;
};

const kitsOf = (d: Pick<QcDeps, "kits" | "config">): BrandKits => d.kits ?? new FileBrandKits(d.config.docsDir);

async function loadEdl(blobs: BlobStore, orderId: string, pieceId: string, version: number): Promise<Edl> {
  const parsed = parseEdl(await getJson(blobs, edlKey(orderId, pieceId, version)));
  if (!parsed.ok) throw new Error(`EDL v${version} of ${pieceId} doesn't parse: ${parsed.errors.slice(0, 3).join("; ")}`);
  return parsed.edl;
}

async function wordsFor(d: Pick<QcDeps, "db" | "blobs">, edl: Edl): Promise<WordIndex> {
  const order = await buildOrderSheet(d.db, d.blobs, edl.order_id);
  return wordsOfOrder(d.blobs, order, new Set(Object.values(edl.sources).map((s) => s.source_id)));
}

// ---- The edit on the output timeline (pure) ----------------------------------------------------

const pickOf = (r: Pick<QcRender, "hookId" | "lengthId">): VersionPick => ({ hook: r.hookId, length: r.lengthId });

/** The profile's safe zone, narrowed by the kit, in the render's pixels. */
export function profileSafeRect(kit: BrandKit, aspect: Aspect, width: number, height: number): Rect {
  const base = SAFE_ZONES[aspect];
  const z = safeZoneFor(kit, aspect);
  const sx = width / base.width;
  const sy = height / base.height;
  return { x: z.left * sx, y: z.top * sy, w: width - (z.left + z.right) * sx, h: height - (z.top + z.bottom) * sy };
}

/** What technical QC needs from the edit, on one render's timeline: segments, protected ranges, speech, fills, shot changes, reference windows. */
export function editOnTimeline(
  edl: Edl,
  words: WordIndex,
  pick: VersionPick,
  /** The longest stretch a protected pause or hold may excuse (config.qc.protectedMaxSec for the lane). */
  maxProtectedSec = Infinity,
): Omit<TechnicalInput, "file" | "lane" | "profile" | "layout" | "references"> & { references: Omit<AudioReference, "file">[]; sourceOf: Record<string, string> } {
  const tl = timeline(edl, pick);
  const at = (id: string, edge: "start" | "end") => outputTime(tl, words, id, edge);
  const segments = tl.map((t) => ({ id: t.segment.id, start: t.start, end: t.end }));
  const prot: Range[] = [];
  const speech: Range[] = [];
  const references: Omit<AudioReference, "file">[] = [];
  const sourceOf: Record<string, string> = {};
  for (const t of tl) {
    const s = t.segment;
    // A pause is the silence after its word: it ends at the next word played (or the segment's end),
    // never runs past the lane's maximum, and never covers speech.
    const nextStart = (id: string): number => {
      const n = words.next(id);
      const nt = n && segmentHas(s, n.id) ? at(n.id, "start") : null;
      return nt ?? t.end;
    };
    const excuse = (from: number | null, ms: number, until: number) => {
      if (from === null || ms <= 0) return;
      const end = Math.min(from + ms / 1000, until, from + maxProtectedSec);
      if (end > from) prot.push({ start: from, end });
    };
    for (const p of s.protected_pauses) excuse(at(p.after_word, "end"), p.ms, nextStart(p.after_word));
    excuse(at(s.out_word, "end"), s.hold_after_ms, t.end);
    for (const w of words.range(s.in_word, s.out_word)) {
      const a = at(w.id, "start");
      const b = at(w.id, "end");
      if (a === null || b === null) continue;
      const last = speech.at(-1);
      if (last && a - last.end < 0.3) last.end = b;
      else speech.push({ start: a, end: b });
    }
    // A segment's own sound only: a synced angle's would need its offset.
    if (s.audio_from === s.src && edl.sources[s.src]) {
      sourceOf[t.segment.id] = edl.sources[s.src]!.source_id;
      references.push({ segment: s.id, outAt: t.start, at: s.in, span: Math.min(6, t.end - t.start) });
    }
  }
  const protectedRanges = withoutSpeech(prot, speech);
  // The edit's own fades at each join (fade_ms), so a fade to black there is intended.
  const fades = tl.flatMap((t) => (t.segment.fade_ms > 0 ? [{ start: t.start, end: t.start + t.segment.fade_ms / 1000 }, { start: t.end - t.segment.fade_ms / 1000, end: t.end }] : []));
  const shotChanges = edl.framing.shots.filter((x) => x.after_word).flatMap((x) => {
    const t = at(x.after_word!, "end");
    return t === null ? [] : [t];
  });
  const fills = edl.fills.flatMap((f) => {
    const a = at(f.from_word, "start");
    const b = at(f.to_word, "end");
    return a === null || b === null ? [] : [{ id: f.id, kind: f.kind, start: a, end: b }];
  });
  return { segments, protected: protectedRanges, fades, speech, fills, shotChanges, references, sourceOf, expectedDurationSec: tl.at(-1)?.end ?? null };
}

/** Ranges with every spoken stretch cut out of them. */
export function withoutSpeech(ranges: readonly Range[], speech: readonly Range[]): Range[] {
  let out = ranges.map((r) => ({ ...r }));
  for (const sp of speech) {
    out = out.flatMap((r) => {
      if (sp.end <= r.start || sp.start >= r.end) return [r];
      return [{ start: r.start, end: sp.start }, { start: sp.end, end: r.end }].filter((x) => x.end - x.start > 1e-3);
    });
  }
  return out;
}

/** The contact sheet's times as 1.5 makes them: each beat's start and every 3 s. */
export function contactTimesOf(layout: QcLayout | null, durationSec: number, fps: number): number[] {
  const starts = (layout?.items ?? []).filter((i) => i.kind !== "caption").map((i) => i.start);
  const all = [...starts, ...Array.from({ length: Math.floor(durationSec / 3) + 1 }, (_, i) => i * 3)];
  const last = Math.max(0, Math.round(durationSec * fps) - 1);
  return [...new Set(all.map((t) => Math.min(last, Math.max(0, Math.round(t * fps)))))].sort((a, b) => a - b).map((n) => Math.round((n / fps) * 100) / 100);
}

export const hookTimesOf = (fps: number, durationSec: number): number[] => {
  const last = Math.max(0, Math.round(durationSec * fps) - 1);
  return Array.from({ length: 6 }, (_, i) => Math.round((Math.min(last, Math.round((i * 2 * fps) / 6)) / fps) * 100) / 100);
};

async function layoutOf(blobs: BlobStore, key: string | null): Promise<QcLayout | null> {
  if (!key) return null;
  const parsed = QcLayout.safeParse(await getJson(blobs, key));
  if (!parsed.success) throw new Error(`layout ${key} doesn't read as layout/1: ${parsed.error.issues[0]?.message ?? ""}`);
  return parsed.data;
}

// ---- The qc job: technical QC on one render ------------------------------------------------------

/** Technical QC on one render, once: its row (an existing one is returned as is). */
export async function runQcJob(d: QcDeps, renderId: string, opts: { signal?: AbortSignal } = {}): Promise<QcRow> {
  const existing = await qcRowOf(d.db, renderId, "technical");
  if (existing) return existing;
  const render = await d.renders.get(renderId);
  if (!render) throw new Error(`render ${renderId} is gone`);
  if (render.status !== "done" || !render.finalKey) throw new Error(`render ${renderId} is ${render.status}, not done`);
  const piece = await getPiece(d.db, render.pieceId);
  if (!piece) throw new Error(`piece ${render.pieceId} is gone`);
  const lane = piece.lane as LaneId;
  const edl = await loadEdl(d.blobs, render.orderId, render.pieceId, render.edlVersion);
  const words = await wordsFor(d, edl);
  const kit = await kitsOf(d).kitFor(lane, piece.series);
  const layout = await layoutOf(d.blobs, render.layoutKey);
  const onTl = editOnTimeline(edl, words, pickOf(render), laneOf(lane).kayfabe ? d.config.qc.protectedMaxSec.kayfabe : d.config.qc.protectedMaxSec.other);
  const dir = await mkdtemp(path.join(tmpdir(), "qc-"));
  try {
    const file = path.join(dir, "final.mp4");
    await d.blobs.download(render.finalKey, file);
    const resolve = d.resolve ?? ((key: string) => d.blobs.presignGet(key, 6 * 3600));
    const references: AudioReference[] = [];
    for (const r of onTl.references) references.push({ ...r, file: await resolve(audioKeyOf(onTl.sourceOf[r.segment]!), dir) });
    const result = await d.technical({
      file,
      lane,
      profile: profileFor(render.platforms),
      profileSafe: profileSafeRect(kit, render.aspect, render.width, render.height),
      segments: onTl.segments,
      shotChanges: onTl.shotChanges,
      protected: onTl.protected,
      fades: onTl.fades,
      layout,
      speech: onTl.speech,
      fills: onTl.fills,
      references,
      expectedDurationSec: onTl.expectedDurationSec,
    });
    const round = render.role === "master" ? await roundOf(d.db, render.pieceId, render.edlVersion) : 0;
    return saveRow(d.db, {
      renderId,
      pieceId: render.pieceId,
      edlVersion: render.edlVersion,
      role: render.role,
      layer: "technical",
      round,
      pass: result.pass,
      metrics: result.metrics,
      issues: result.issues as unknown as Record<string, unknown>[],
      scores: null,
      fixes: null,
      agentRunId: null,
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// ---- The critic job: the critic, then the fixes ---------------------------------------------------

export type CriticOutcome = { status: FixStatus; row: QcRow; edlVersion?: number };

const directDepsOf = (d: QcDeps): DirectDeps => ({ db: d.db, blobs: d.blobs, agent: d.agent, config: d.config, ...(d.messenger ? { messenger: d.messenger } : {}), ...(d.kits ? { kits: d.kits } : {}) });

/** The ops that pass Check together: all of them, or else each that passes alone, kept together if they still pass. */
async function applyBest(d: QcDeps, pieceId: string, fromVersion: number, compiled: readonly Compiled[], note: string): Promise<{ edl: Edl; applied: Compiled[]; failed: string[] } | { edl: null; failed: string[] }> {
  const all = await applyCriticFix(directDepsOf(d), pieceId, compiled.map((c) => c.op), note, undefined, { fromVersion });
  if (all.ok) return { edl: all.edl, applied: [...compiled], failed: [] };
  if (all.taken) return { edl: null, failed: all.errors };
  const failed: string[] = [`together: ${all.errors.slice(0, 2).join("; ")}`];
  // Each alone, through applyEdlOps and Check without saving: the version is saved only for the set that passes.
  const alone: Compiled[] = [];
  for (const c of compiled) {
    const probe = await applyCriticFix(directDepsOf(d), pieceId, [c.op], note, undefined, { dryRun: true, fromVersion });
    if (probe.ok) alone.push(c);
    else failed.push(`${describeFix(c.fix)}: ${probe.errors.slice(0, 2).join("; ")}`);
  }
  for (const set of [alone, alone.slice(0, 1)]) {
    if (set.length === 0 || set.length === compiled.length) continue;
    const res = await applyCriticFix(directDepsOf(d), pieceId, set.map((c) => c.op), note, undefined, { fromVersion });
    if (res.ok) return { edl: res.edl, applied: set, failed };
    if (res.taken) return { edl: null, failed: [...failed, ...res.errors] };
  }
  return { edl: null, failed };
}

/** The critic's failures as issues on its row: a dimension at 0 and each failed check. Weak ones (a 1) stay in its scores. */
function criticIssues(v: CriticVerdict): Record<string, unknown>[] {
  return [
    ...v.answer.dimensions.filter((x) => x.score === 0).map((x) => ({ code: "critic", dimension: x.name, class: "director", fail: true, at: x.at_sec, message: `${x.name.replace(/_/g, " ")} 0/2: ${x.problem}`, fix: x.fix })),
    ...v.answer.checks.filter((c) => !c.pass).map((c) => ({ code: "critic", check: c.name, class: "director", fail: true, at: c.at_sec, message: `${c.name.replace(/_/g, " ")}: ${c.note}` })),
  ];
}

/** The note a fix version carries, and what Rye reads: the critic's own note, then what it changed. */
const fixNote = (verdict: CriticVerdict | null, applied: readonly Compiled[]): string =>
  [verdict?.answer.note ?? "QC found problems the Director can fix.", applied.length ? `Fixed: ${applied.map((c) => describeFix(c.fix)).join("; ")}.` : ""].filter(Boolean).join(" ");

/**
 * One critic round on a piece's current master: the critic run, then pass,
 * fix (a new EDL version), fall back to the Director's revise, or hand to
 * Rye. Writes the master's critic row once.
 */
export async function runCriticJob(d: QcDeps, pieceId: string, opts: { jobKey?: string; signal?: AbortSignal; /** The master the job was made for: a job for another render does nothing. */ renderId?: string } = {}): Promise<CriticOutcome | null> {
  const piece = await getPiece(d.db, pieceId);
  if (!piece || piece.edlVersion === 0) return null;
  const master = masterOf(await d.renders.rendersOf(pieceId, piece.edlVersion));
  if (!master) return null;
  // A job made for an older master (a re-render since) is stale: its checkpoint belongs to that render.
  if (opts.renderId && opts.renderId !== master.id) return null;
  const done = await qcRowOf(d.db, master.id, "critic");
  if (done) return { status: statusOf(done) ?? "none", row: done };
  const technical = await qcRowOf(d.db, master.id, "technical");
  if (!technical) throw new Error(`the master ${master.id} has no technical QC yet`);
  const lane = piece.lane as LaneId;
  const techIssues = technical.issues as unknown as QcIssue[];
  const edl = await loadEdl(d.blobs, piece.orderId, pieceId, piece.edlVersion);
  const words = await wordsFor(d, edl);
  const kit = await kitsOf(d).kitFor(lane, piece.series);
  const layout = await layoutOf(d.blobs, master.layoutKey);
  const round = await roundOf(d.db, pieceId, piece.edlVersion);

  let verdict: CriticVerdict | null = null;
  let criticError: string | null = null;
  // A re-mastered attempt changed only the sound (gain, offset): its pictures are the ones already judged.
  const before = await remasteredVerdict(d.db, pieceId, piece.edlVersion);
  if (before) verdict = before;
  else if (master.contactKey) {
    try {
      verdict = await runCritic(
        { db: d.db, blobs: d.blobs, agent: d.agent, config: d.config },
        {
          lane,
          orderId: piece.orderId,
          pieceId,
          round,
          edl,
          words,
          kit,
          pick: pickOf(master),
          platforms: master.platforms,
          durationSec: master.durationSec,
          contact: { key: master.contactKey, times: master.contactTimes ?? contactTimesOf(layout, master.durationSec, master.fps) },
          hooks: master.hookSheetKey ? { key: master.hookSheetKey, times: hookTimesOf(master.fps, master.durationSec) } : null,
          technical: techIssues,
        },
        opts,
      );
    } catch (err) {
      // A stopped run (a deploy) is never a judgment: the job is handed back and runs again.
      if (!(err instanceof CriticFailed) || opts.signal?.aborted) throw err;
      criticError = err.message;
    }
  } else criticError = "the master has no contact sheet";

  const pass = technical.pass && (verdict?.pass ?? false);
  const base = {
    renderId: master.id,
    pieceId,
    edlVersion: piece.edlVersion,
    role: "master" as const,
    layer: "critic" as const,
    round,
    pass,
    metrics: {
      technical_pass: technical.pass,
      critic_pass: verdict?.pass ?? null,
      cost_usd: before ? 0 : (verdict?.costUsd ?? 0),
      reused: before ? "remaster" : (verdict?.reused ?? false),
      ...(criticError ? { critic_error: criticError } : {}),
    },
    issues: verdict ? criticIssues(verdict) : [],
    scores: verdict
      ? { dimensions: verdict.answer.dimensions, checks: verdict.answer.checks, worst: verdict.answer.worst, of10: verdict.scores.per, overall: verdict.scores.overall, total: verdict.scores.total, note: verdict.answer.note }
      : { note: criticError ? `The critic didn't judge this one: ${criticError}.` : null },
    agentRunId: before ? null : (verdict?.agentRunId ?? null),
  };
  const save = async (status: FixStatus, fixes: Record<string, unknown> = {}, extra: Partial<CriticOutcome> = {}): Promise<CriticOutcome> => ({
    status,
    row: await saveRow(d.db, { ...base, fixes: { status, ...fixes } }),
    ...extra,
  });

  if (pass) return save("none");
  if (round > MAX_FIX_ROUNDS) return save("handoff", { why: `${MAX_FIX_ROUNDS} fix rounds done` });

  // Code's own fixes first: a re-master or a re-render with the measured offset (1.5), when it offers them.
  const auto = techIssues.filter((i) => i.class === "auto" && i.fail);
  if (auto.length && d.renders.remaster) {
    const gain = auto.find((i) => i.code === "loudness")?.data?.gain_db;
    const offset = auto.find((i) => i.code === "av_offset")?.data?.offset_ms;
    if (await d.renders.remaster(master, { gainDb: typeof gain === "number" ? gain : null, avOffsetMs: typeof offset === "number" ? offset : null })) return save("remaster", { auto: auto.map((i) => i.code) });
  }

  // The Director's fixes: technical QC's Director-class ones (the caption band) always; the critic's
  // worst three only when the critic failed it. A critic pass with a Rye-class or unmastered failure
  // goes to Rye as it is: no new version, no paid revise.
  const criticFailed = verdict !== null && !verdict.pass;
  const proposed: unknown[] = [...fixesForIssues(techIssues, edl), ...(criticFailed ? verdict!.answer.worst.map((w) => w.fix) : [])];
  const { compiled, rejected } = compileFixes(edl, words, kit, proposed, pickOf(master));
  const record = (r: readonly Rejected[]) => r.map((x) => ({ fix: x.fix, why: x.why }));
  if (compiled.length) {
    const res = await applyBest(d, pieceId, piece.edlVersion, compiled, fixNote(verdict, compiled));
    if (res.edl) {
      return save("applied", { ops: res.applied.map((c) => c.op) as EdlOp[], fixes: res.applied.map((c) => c.fix) as CriticFix[], edl_version: res.edl.version, rejected: [...record(rejected), ...res.failed.map((why) => ({ why }))] }, { edlVersion: res.edl.version });
    }
    rejected.push(...res.failed.map((why) => ({ fix: null, why })));
  }
  // Nothing code could apply: the critic's problems go to the Director as a note (an op that needs
  // words), except in a kayfabe lane, where a revise could move the timing (code and Rye judge that).
  const notes = criticFailed ? verdict!.answer.worst.map((w) => `at ${w.at_sec.toFixed(1)} s, ${w.problem}`) : [];
  if (criticFailed && notes.length && !laneOf(lane).kayfabe && d.enqueue && d.reviseJob) {
    const note = `The critic (round ${round}): ${notes.join("; ")}.`;
    const job = d.reviseJob(pieceId, piece.edlVersion, note, piece.lane);
    await d.enqueue(job);
    return save("revise", { note, job: job.idempotencyKey, rejected: record(rejected) });
  }
  const why = criticError ?? (criticFailed && laneOf(lane).kayfabe && notes.length ? `kayfabe lane: the critic's notes go to Rye, never to a revise (${notes.join("; ")})` : "no fix the Director could apply");
  return save("handoff", { why, rejected: record(rejected) });
}

/** The verdict on this version's last master when that round asked for a re-master: the pictures haven't changed. */
async function remasteredVerdict(db: Conn, pieceId: string, edlVersion: number): Promise<CriticVerdict | null> {
  const [last] = await db
    .select()
    .from(qcResults)
    .where(and(eq(qcResults.pieceId, pieceId), eq(qcResults.edlVersion, edlVersion), eq(qcResults.layer, "critic")))
    .orderBy(desc(qcResults.createdAt))
    .limit(1);
  const s = last?.scores as { dimensions?: CriticVerdict["answer"]["dimensions"]; checks?: CriticVerdict["answer"]["checks"]; worst?: CriticVerdict["answer"]["worst"]; note?: string } | null;
  if (!last || statusOf(last) !== "remaster" || !s?.dimensions || !s.checks) return null;
  const answer = { dimensions: s.dimensions, checks: s.checks, worst: s.worst ?? [], note: s.note ?? "" };
  return { pass: criticPasses(answer), answer, scores: derivedScores(answer), costUsd: 0, agentRunId: null, reused: true };
}

/** A master the critic never judged (its job died): a critic row that hands the piece to Rye and says why. */
export async function handOffUnjudged(db: Conn, master: QcRender, piece: Pick<PieceRow, "id" | "edlVersion">, why: string): Promise<QcRow> {
  const technical = await qcRowOf(db, master.id, "technical");
  const reason = why.split("\n")[0]!.replace(/[.\s]+$/, "").slice(0, 300);
  return saveRow(db, {
    renderId: master.id,
    pieceId: piece.id,
    edlVersion: piece.edlVersion,
    role: "master",
    layer: "critic",
    round: await roundOf(db, piece.id, piece.edlVersion),
    pass: false,
    metrics: { technical_pass: technical?.pass ?? null, critic_pass: null, critic_error: reason },
    issues: [],
    scores: { note: `The critic didn't run: ${reason}.` },
    fixes: { status: "handoff", why: "the critic job died" },
    agentRunId: null,
  });
}

// ---- Steps -------------------------------------------------------------------------------------

const LIVE = new Set(["queued", "running", "failed"]);

async function pieceOf(s: StepCtx): Promise<PieceRow | null> {
  return s.pieceId ? getPiece(s.ctx.deps.db, s.pieceId) : null;
}

/** The renders source and the piece, or why the step passes through. */
async function scope(s: StepCtx, step: string): Promise<{ src: QcRenderSource; piece: PieceRow; renders: QcRender[] } | null> {
  const src = s.ctx.deps.qcRenders;
  const piece = await pieceOf(s);
  if (!src || !piece || piece.edlVersion === 0) {
    if (!src) console.log(`step ${step}: no render source yet (1.5), skipped`);
    return null;
  }
  return { src, piece, renders: await src.rendersOf(piece.id, piece.edlVersion) };
}

async function jobStatus(db: Db, key: string): Promise<{ status: string; lastError: string | null } | null> {
  const [j] = await db.select({ status: jobs.status, lastError: jobs.lastError }).from(jobs).where(eq(jobs.idempotencyKey, key));
  return j ?? null;
}

export const qcJobKey = (renderId: string): string => `qc:${renderId}`;
export const criticJobKey = (pieceId: string, edlVersion: number, renderId: string): string => `critic:${pieceId}:e${edlVersion}:${renderId}`;
const qcJob = (r: QcRender, laneId: string): NewJob => ({ kind: "qc", subject: r.id, idempotencyKey: qcJobKey(r.id), laneId, payload: { pieceId: r.pieceId } });

/** qc_master: technical QC on the newest master of the piece's EDL version. No master (render not built): passes. */
export const qcMasterStep: StepDef = {
  kind: "qc",
  enqueue: async (s) => {
    const sc = await scope(s, "qc_master");
    const master = sc && masterOf(sc.renders);
    if (!sc || !master || (await qcRowOf(s.ctx.deps.db, master.id, "technical"))) return [];
    return [qcJob(master, sc.piece.lane)];
  },
  done: async (s) => {
    const sc = await scope(s, "qc_master");
    const newest = sc && newestMaster(sc.renders);
    // No master (render isn't built): passes. A newer attempt still rendering: wait for it. A failed one: the room flags it.
    if (!newest || newest.status === "failed") return true;
    if (newest.status !== "done") return false;
    return (await qcRowOf(s.ctx.deps.db, newest.id, "technical")) !== null;
  },
  failed: async (s) => {
    const sc = await scope(s, "qc_master");
    const master = sc && masterOf(sc.renders);
    const j = master ? await jobStatus(s.ctx.deps.db, qcJobKey(master.id)) : null;
    return j?.status === "dead" ? `QC on the master stopped: ${(j.lastError ?? "no reason given").slice(0, 300)}` : null;
  },
};

/** critic: one critic round on the master. Done once the round is written and nothing it started is still running. */
export const criticStep: StepDef = {
  kind: "critic",
  enqueue: async (s) => {
    const sc = await scope(s, "critic");
    const master = sc && masterOf(sc.renders);
    if (!sc || !master || (await qcRowOf(s.ctx.deps.db, master.id, "critic"))) return [];
    return [{ kind: "critic", subject: sc.piece.id, idempotencyKey: criticJobKey(sc.piece.id, sc.piece.edlVersion, master.id), laneId: sc.piece.lane, payload: { renderId: master.id } }];
  },
  done: async (s) => {
    const sc = await scope(s, "critic");
    const newest = sc && newestMaster(sc.renders);
    if (newest && (newest.status === "queued" || newest.status === "running")) return false;
    const master = sc && masterOf(sc.renders);
    if (!sc || !master) return true;
    const row = await qcRowOf(s.ctx.deps.db, master.id, "critic");
    if (!row) {
      // A critic job that died hands the piece to Rye, unjudged and saying so, rather than stopping it.
      const j = await jobStatus(s.ctx.deps.db, criticJobKey(sc.piece.id, sc.piece.edlVersion, master.id));
      if (j?.status !== "dead") return false;
      await handOffUnjudged(s.ctx.deps.db, master, sc.piece, j.lastError ?? "the job died");
      return true;
    }
    const status = statusOf(row);
    if (status === "revise") {
      const key = (row.fixes as { job?: string } | null)?.job;
      const j = key ? await jobStatus(s.ctx.deps.db, key) : null;
      return !j || !LIVE.has(j.status);
    }
    // remaster: a new attempt of the master is coming, and qc_master runs on it first.
    return status !== "remaster";
  },
};

/** qc_variants: technical QC on every variant of the piece's EDL version, one job each. */
export const qcVariantsStep: StepDef = {
  kind: "qc",
  enqueue: async (s) => {
    const sc = await scope(s, "qc_variants");
    if (!sc) return [];
    const out: NewJob[] = [];
    for (const v of variantsOf(sc.renders)) if (!(await qcRowOf(s.ctx.deps.db, v.id, "technical"))) out.push(qcJob(v, sc.piece.lane));
    return out;
  },
  done: async (s) => {
    const sc = await scope(s, "qc_variants");
    if (!sc) return true;
    // Every newest variant: still rendering, wait; failed, the room flags it; done, it needs its row.
    for (const v of newestVariants(sc.renders)) {
      if (v.status === "queued" || v.status === "running") return false;
      if (v.status === "done" && !(await qcRowOf(s.ctx.deps.db, v.id, "technical"))) return false;
    }
    return true;
  },
  failed: async (s) => {
    const sc = await scope(s, "qc_variants");
    for (const v of sc ? variantsOf(sc.renders) : []) {
      const j = await jobStatus(s.ctx.deps.db, qcJobKey(v.id));
      if (j?.status === "dead") return `QC on ${v.variantKey} stopped: ${(j.lastError ?? "no reason given").slice(0, 300)}`;
    }
    return null;
  },
};

/** Registers 1.8's steps (after 1.5's render steps, by 1.5's names): the app's FLOW once at load, or a test's own. */
export function registerQcSteps(registry?: StepRegistry): void {
  const add = registry ? (step: Parameters<typeof registerStep>[0], def: StepDef) => registry.register(step, def) : registerStep;
  // M1 1.8: QC and the vision critic
  add("qc_master", qcMasterStep);
  add("critic", criticStep);
  add("qc_variants", qcVariantsStep);
}

// ---- What the review room reads (1.7) -----------------------------------------------------------

export type QcSummary = {
  edlVersion: number;
  round: number | null;
  /** Technical QC on the master and every variant, and the critic, all passed. */
  pass: boolean;
  /** Every flag and failure, in words, for the card. */
  flags: string[];
  overall: number | null;
  note: string | null;
  status: FixStatus | null;
};

/** The piece's QC on its current EDL version, for the review card. Null before any QC. */
export async function qcSummary(db: Conn, pieceId: string): Promise<QcSummary | null> {
  const piece = await getPiece(db, pieceId);
  if (!piece) return null;
  const rows = await db.select().from(qcResults).where(and(eq(qcResults.pieceId, pieceId), eq(qcResults.edlVersion, piece.edlVersion))).orderBy(asc(qcResults.createdAt));
  if (rows.length === 0) return null;
  const critic = rows.filter((r) => r.layer === "critic").at(-1) ?? null;
  const flags = rows.flatMap((r) => (r.issues as unknown as QcIssue[]).map((i) => `${r.role === "variant" ? "variant: " : ""}${i.message}`));
  const scores = critic?.scores as { overall?: number; note?: string | null } | null;
  return {
    edlVersion: piece.edlVersion,
    round: critic?.round ?? null,
    pass: rows.every((r) => r.pass),
    flags,
    overall: scores?.overall ?? null,
    note: scores?.note ?? null,
    status: statusOf(critic),
  };
}
