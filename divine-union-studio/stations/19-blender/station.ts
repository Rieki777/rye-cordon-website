// The Blender station (docs/plans/wp-blender.md): /blender, the preview card
// and its buttons, and the two jobs' work. A brief becomes a take; the
// blender_scene job writes its scene spec and renders a preview still; Render
// it queues blender_render, which renders the clip, keeps it in R2 under the
// lane's prefix and sends it back. Every paid call goes through the provider
// layer (the `blender` route) or runAgent, on the take's own ledger subject,
// so BLENDER_JOB_CAP_USD holds the whole take: every draft, still and clip.
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, eq, inArray } from "drizzle-orm";
import { ulid } from "ulid";
import { setState } from "../../shared/app-state.ts";
import type { AgentRunner } from "../../shared/agent.ts";
import { putFile, type BlobStore } from "../../shared/blob.ts";
import type { BrandKits } from "../../shared/brand.ts";
import type { Config } from "../../shared/config.ts";
import type { Db } from "../../shared/db/client.ts";
import { jobs } from "../../shared/db/schema.ts";
import { ensureJob, paidCallKey, type Job } from "../../shared/jobs.ts";
import { laneOf } from "../../shared/lanes.ts";
import { subjectSpendUsd } from "../../shared/ledger.ts";
import type { Button, Messenger } from "../../shared/messenger.ts";
import { fillsOf } from "../../shared/piece-fills.ts";
import { ProviderError } from "../../shared/providers/errors.ts";
import type { ProviderLayer } from "../../shared/providers/layer.ts";
import type { CallContext, ProviderResult } from "../../shared/providers/types.ts";
import { codeOfPiece, findPiece, refText } from "../18-resolve/refs.ts";
import { blenderButton, parseBlenderArgs, parseBlenderButton, type BlenderArgs } from "./command.ts";
import { FPS, MIN_SECONDS, PREVIEW, SIZES, callBudget, capRefusal, dollars, estimateClip, estimateStill, longestUnderCap, previewStepUsd } from "./cost.ts";
import { lookOf, writeScene, type LaneLook } from "./scene.ts";
import type { SceneSpec } from "./spec.ts";
import { MAX_VERSIONS, fillCandidateKey, getTake, saveTake, seedOf, spendSubject, takeSubject, type Scene, type Take } from "./take.ts";

/** The deployed Modal app (modal/blender_render.py) and the route its calls are priced on. */
export const BLENDER_APP = "blender-render";
export const BLENDER_ROUTE = "blender";
/** A finished clip's link lasts this long when it's too big to send (the most SigV4 allows). */
export const CLIP_LINK_SECONDS = 7 * 24 * 3600;

export type BlenderDeps = {
  db: Db;
  blobs: BlobStore;
  messenger: Messenger;
  config: Config;
  agent: AgentRunner;
  providers: Pick<ProviderLayer, "gpu">;
  kits: BrandKits;
};

/** The endpoint's three settings are set (MODAL_WORKSPACE, MODAL_PROXY_TOKEN_ID, MODAL_PROXY_TOKEN_SECRET), so calls can go. */
export function modalReady(config: Pick<Config, "providers">): boolean {
  const m = config.providers.keys.modal;
  return !!(m?.workspace && m.proxyTokenId && m.proxyTokenSecret);
}

export const NOT_READY =
  "The Blender station needs Modal: MODAL_WORKSPACE, MODAL_PROXY_TOKEN_ID and MODAL_PROXY_TOKEN_SECRET set, and pnpm modal:deploy:blender run once (docs/setup/blender-station.md).";

const ago = (take: Pick<Take, "version">) => `take ${take.version}`;
const named = (take: Pick<Take, "lane" | "version">) => `${laneOf(take.lane).label} ${ago(take)}`;

/** What the take has spent so far, every version: settled calls at their actuals, open ones at their reservation. */
export const takeSpent = (db: Db, take: Pick<Take, "id">): Promise<number> => subjectSpendUsd(db, spendSubject(take));

/** A job still working on this version of the take (queued, running, or waiting to retry). */
async function liveJob(db: Db, take: Pick<Take, "id" | "version">): Promise<boolean> {
  const [row] = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(and(eq(jobs.subject, takeSubject(take)), inArray(jobs.status, ["queued", "running", "failed"])))
    .limit(1);
  return !!row;
}

// ---- /blender -------------------------------------------------------------------------

/** /blender du 4k 8s for 14-2 f1 <brief>: a take and its blender_scene job, or one line saying why not. */
export async function blenderCommand(deps: Pick<BlenderDeps, "db" | "messenger" | "config">, argText: string, now = new Date()): Promise<Take | null> {
  const refuse = async (line: string): Promise<null> => {
    await deps.messenger.send(line);
    return null;
  };
  const args = parseBlenderArgs(argText);
  if ("error" in args) return refuse(args.error);
  if (!modalReady(deps.config)) return refuse(NOT_READY);
  // Refused before anything is paid for when a preview and the clip asked for (or the shortest) can't fit under the cap.
  const cap = deps.config.blender.jobCapUsd;
  const asked = args.seconds ?? MIN_SECONDS;
  const step = previewStepUsd();
  const over = capRefusal(step + estimateClip(args.size, asked).usd, cap, 0, `starting ${asked} s at ${SIZES[args.size].label}`);
  if (over) {
    const fits = longestUnderCap(args.size, cap, step);
    const hint = fits ? ` Try ${fits}s.` : args.size === "4k" && longestUnderCap("1080", cap, step) ? " Try it without 4k." : "";
    return refuse(`${over}${hint}`);
  }
  const fill = args.fill ? await fillFor(deps.db, args) : null;
  if (fill && "error" in fill) return refuse(fill.error);
  const take: Take = {
    id: ulid(),
    lane: args.lane,
    brief: args.brief || fill?.show || "",
    size: args.size,
    seconds: args.seconds,
    fill,
    version: 1,
    status: "writing",
    scene: null,
    previewKey: null,
    clipKey: null,
    stillUsd: null,
    clipUsd: null,
    note: null,
    createdAt: now.toISOString(),
  };
  await saveTake(deps.db, take);
  await queueScene(deps.db, take);
  await deps.messenger.send(`Writing a ${laneOf(take.lane).label} scene${take.fill ? ` for piece ${take.fill.code}'s ${take.fill.fillId}` : ""}. The preview still comes here in a minute or two, about ${dollars(estimateStill().usd)}.`);
  return take;
}

async function fillFor(db: Db, args: BlenderArgs): Promise<NonNullable<Take["fill"]> | { error: string }> {
  const { ref, fillId } = args.fill!;
  const found = await findPiece(db, ref);
  if (!found) return { error: `No piece ${refText(ref)}.` };
  const code = await codeOfPiece(db, found.piece);
  if (found.piece.lane !== args.lane) return { error: `Piece ${code} is ${laneOf(found.piece.lane).label}, not ${laneOf(args.lane).label}.` };
  const fill = fillsOf(found.piece).find((f) => f.id === fillId);
  if (!fill) return { error: `Piece ${code} has no fill ${fillId}.` };
  return { pieceId: found.piece.id, code, fillId, kind: fill.kind, show: fill.show };
}

const queueScene = (db: Db, take: Take) =>
  ensureJob(db, { kind: "blender_scene", subject: takeSubject(take), laneId: take.lane, payload: { takeId: take.id, version: take.version }, priority: 1, maxAttempts: 3 });
const queueRender = (db: Db, take: Take) =>
  ensureJob(db, { kind: "blender_render", subject: takeSubject(take), laneId: take.lane, payload: { takeId: take.id, version: take.version }, priority: 1, maxAttempts: 2 });

// ---- What goes to Modal ---------------------------------------------------------------

export type ModalJob = {
  spec: SceneSpec;
  palette: Record<string, string>;
  font: string | null;
  width: number;
  height: number;
  scale: number;
  samples: number;
  fps: number;
  frames: number;
  seed: number;
};

/** The job modal/blender_render.py runs: the spec, the lane's look, the size (job_problems there checks the same). */
export function modalJob(take: Pick<Take, "id" | "size">, scene: Scene, look: LaneLook, mode: "preview" | "clip"): ModalJob {
  const size = SIZES[mode === "preview" ? PREVIEW.size : take.size];
  return {
    spec: scene.spec,
    palette: look.palette,
    font: look.font,
    width: size.width,
    height: size.height,
    scale: mode === "preview" ? PREVIEW.scale : 100,
    samples: mode === "preview" ? PREVIEW.samples : 96,
    fps: FPS,
    frames: scene.spec.seconds * FPS,
    seed: seedOf(take.id),
  };
}

/** The frame the still shows: most of the way through, where the push has landed and a counter has counted. */
export const stillFrame = (frames: number): number => Math.max(1, Math.round(frames * 0.6));

const callFor = (take: Take, job: Job, step: string, purpose: string, signal: AbortSignal): CallContext => ({
  lane: take.lane,
  purpose,
  key: paidCallKey(job, step),
  signal,
  subject: spendSubject(take),
  jobId: job.id,
});

/**
 * Blender's own refusal of a built scene ("scene error: ..."), for one
 * redraft; null for anything else. A spec Modal refuses at submit ("spec
 * refused") means the two checks disagree: never redrafted, never paid for.
 */
export function sceneErrorOf(err: unknown): string | null {
  const m = /scene error: (.+)$/s.exec(err instanceof Error ? err.message : String(err));
  return m ? m[1]!.trim().slice(0, 400) : null;
}

// ---- The card ---------------------------------------------------------------------------

export function cardButtons(take: Pick<Take, "id" | "version">): Button[][] {
  return [[
    { text: "Render it", data: blenderButton("go", take.id, take.version) },
    { text: "Redo", data: blenderButton("redo", take.id, take.version) },
    { text: "Drop", data: blenderButton("drop", take.id, take.version) },
  ]];
}

/** The preview card's caption: what it is, its length and size, what rendering it costs, what the take has spent, the words it draws. */
export function cardText(take: Take, scene: Scene, capUsd: number, spentUsd: number): string {
  const est = estimateClip(take.size, scene.seconds);
  const lines = [
    `${named(take)}: ${scene.title}`,
    `${scene.seconds} s at ${SIZES[take.size].label}, about ${dollars(est.usd)} to render. This take so far: ${dollars(spentUsd)} of its ${dollars(capUsd)} cap.`,
    scene.texts.length ? `Draws: ${scene.texts.map((t) => `"${t}"`).join(", ")}.` : "Draws no words.",
  ];
  if (take.fill) lines.push(`For piece ${take.fill.code}'s FILL ${take.fill.fillId} (${take.fill.kind.replace(/_/g, " ")}): ${take.fill.show}`);
  if (capRefusal(est.usd, capUsd, spentUsd)) lines.push(`That's over the cap, so Render it will refuse.${take.size === "4k" ? " Ask again without 4k, or shorter." : " Ask again shorter."}`);
  return lines.join("\n");
}

// ---- blender_scene: the scene and its preview still ------------------------------------------

export type StepOutcome = "done" | "stale" | "failed";

async function withTemp<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(tmpdir(), "blender-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function failTake(deps: Pick<BlenderDeps, "db" | "messenger">, take: Take, line: string): Promise<"failed"> {
  await saveTake(deps.db, { ...take, status: "failed", note: line });
  await deps.messenger.send(line);
  return "failed";
}

/** The take as it stands now, if it's still this version and in this status; null when Rye dropped or redid it meanwhile. */
async function stillCurrent(db: Db, id: string, version: number, status: Take["status"]): Promise<Take | null> {
  const now = await getTake(db, id);
  return now && now.version === version && now.status === status ? now : null;
}

/**
 * The scene for this version, checked, and its preview still on the card.
 * A scene Blender refuses is written again once with the error. Each step is
 * held to what's left of the take's cap. A paid call that fails or is refused
 * ends the take with one line; a budget stop throws (the job waits it out).
 * Rye can drop the take at any point: it's read again before each paid step
 * and before the card goes out.
 */
export async function previewTake(deps: BlenderDeps, job: Job, signal: AbortSignal): Promise<StepOutcome> {
  const id = String(job.payload.takeId ?? "");
  const version = Number(job.payload.version ?? 0);
  let take = await stillCurrent(deps.db, id, version, "writing");
  if (!take) return "stale";
  const cap = deps.config.blender.jobCapUsd;
  const over = capRefusal(previewStepUsd(), cap, await takeSpent(deps.db, take), `making ${ago(take)}`);
  if (over) return failTake(deps, take, over);
  const look = lookOf(await deps.kits.kitFor(take.lane, null));
  const previous = version > 1 ? (take.scene?.title ?? null) : null;
  let sentBack: string | null = null;
  let scene: Scene | null = null;
  let still: ProviderResult | null = null;
  for (let round = 0; round < 2 && !still; round++) {
    if (round > 0) {
      // A redraft after Blender refused the scene: two more runs and a still, held to what's left.
      const again = capRefusal(previewStepUsd(), cap, await takeSpent(deps.db, take), `redrafting ${ago(take)}`);
      if (again) return failTake(deps, take, again);
    }
    const written = await writeScene(deps, take, look, { key: paidCallKey(job, `scene-v${version}-r${round}`), signal, sentBack, previous });
    take = await stillCurrent(deps.db, id, version, "writing");
    if (!take) return "stale";
    if (!written.ok) return failTake(deps, take, `No scene for ${named(take)}: ${written.reason}. Tap Redo, or send /blender again with a different brief.`);
    scene = written.scene;
    const est = estimateStill();
    // The still may run up its hard stop, but never past what's left of the cap; refused when that's under its estimate.
    const spentNow = await takeSpent(deps.db, take);
    const budget = callBudget(est, cap, spentNow);
    if (!budget) return failTake(deps, take, capRefusal(est.usd, cap, spentNow, `making ${ago(take)}'s preview`) ?? `No preview for ${named(take)}: the cap is spent.`);
    try {
      still = await deps.providers.gpu.run(
        { app: BLENDER_APP, fn: "still", input: { job: modalJob(take, scene, look, "preview"), frame: stillFrame(scene.spec.seconds * FPS), max_usd: budget.usd }, estimateSec: budget.seconds },
        callFor(take, job, `still-v${version}-r${round}`, "blender still", signal),
        BLENDER_ROUTE,
      );
    } catch (err) {
      const why = sceneErrorOf(err);
      if (why && round === 0) {
        sentBack = `Blender refused the last spec: ${why}`;
        continue;
      }
      if (err instanceof ProviderError && err.kind !== "rate_limited") {
        return failTake(deps, take, `No preview for ${named(take)}: ${why ?? err.message}. Tap Redo to try a new scene.`);
      }
      throw err;
    }
  }
  if (!still || !scene) return "failed";
  // Dropped or redone while the still rendered: it's paid for (and in the ledger), but no card goes out.
  take = await stillCurrent(deps.db, id, version, "writing");
  if (!take) return "stale";
  const key = still.assets.find((a) => a.r2Key)?.r2Key ?? null;
  if (!key) return failTake(deps, take, `No preview for ${ago(take)}: Modal sent back no image.`);
  const shown: Take = { ...take, status: "previewed", scene, previewKey: key, stillUsd: still.costUsd, note: null };
  const spent = await takeSpent(deps.db, take);
  await withTemp(async (dir) => {
    const file = path.join(dir, `preview-${take!.id}-v${version}.png`);
    await deps.blobs.download(key, file);
    await deps.messenger.sendPhoto({ path: file, filename: path.basename(file) }, { caption: cardText(shown, scene!, cap, spent), buttons: cardButtons(shown) });
  });
  // Dropped or redone while the card went out: that stands.
  if (!(await stillCurrent(deps.db, id, version, "writing"))) return "stale";
  await saveTake(deps.db, shown);
  return "done";
}

// ---- blender_render: the clip -------------------------------------------------------------

/** Where a finished clip lives: under the lane's prefix, kept (no lifecycle rule). */
export const clipKey = (take: Pick<Take, "lane" | "id" | "version" | "size">): string => `blender/${take.lane}/${take.id}/clip-v${take.version}-${take.size}.mp4`;

/** The clip, rendered on Modal under what's left of the cap, copied into blender/<lane>/, and sent to Rye (or linked when too big). */
export async function renderTake(deps: BlenderDeps, job: Job, signal: AbortSignal): Promise<StepOutcome> {
  const take = await stillCurrent(deps.db, String(job.payload.takeId ?? ""), Number(job.payload.version ?? 0), "rendering");
  if (!take || !take.scene) return "stale";
  const scene = take.scene;
  const version = take.version;
  const cap = deps.config.blender.jobCapUsd;
  const est = estimateClip(take.size, scene.seconds);
  const spent = await takeSpent(deps.db, take);
  // The clip may run up its hard stop, but never past what's left of the cap; refused when that's under its estimate.
  const budget = callBudget(est, cap, spent);
  if (!budget) {
    await saveTake(deps.db, { ...take, status: "previewed" });
    await deps.messenger.send(capRefusal(est.usd, cap, spent) ?? `Not rendering ${named(take)}: the cap is spent.`);
    return "failed";
  }
  const look = lookOf(await deps.kits.kitFor(take.lane, null));
  let res: ProviderResult;
  try {
    res = await deps.providers.gpu.run(
      { app: BLENDER_APP, fn: "clip", input: { job: modalJob(take, scene, look, "clip"), max_usd: budget.usd }, estimateSec: budget.seconds },
      callFor(take, job, `clip-v${version}`, "blender clip", signal),
      BLENDER_ROUTE,
    );
  } catch (err) {
    if (err instanceof ProviderError && err.kind !== "rate_limited") {
      return failTake(deps, take, `${named(take)} didn't render: ${sceneErrorOf(err) ?? err.message}. Tap Redo for a new scene.`);
    }
    throw err;
  }
  const src = res.assets.find((a) => a.r2Key)?.r2Key ?? null;
  if (!src) return failTake(deps, take, `${ago(take)} didn't render: Modal sent back no video.`);
  const key = clipKey(take);
  const done: Take = { ...take, status: "done", clipKey: key, clipUsd: res.costUsd, note: null };
  await withTemp(async (dir) => {
    const file = path.join(dir, path.basename(key));
    await deps.blobs.download(src, file);
    await putFile(deps.blobs, key, file, "video/mp4");
    const bytes = (await stat(file)).size;
    const lines = [
      `${named(take)}: ${scene.title}`,
      `${scene.seconds} s at ${SIZES[take.size].label}, ${dollars(res.costUsd)} (estimated ${dollars(est.usd)}). In R2: ${key}`,
      ...(take.fill ? [`Saved as the candidate for piece ${take.fill.code}'s FILL ${take.fill.fillId}.`] : []),
    ];
    if (bytes <= deps.messenger.maxUploadBytes) {
      const { width, height } = SIZES[take.size];
      await deps.messenger.sendVideo({ path: file, filename: path.basename(key) }, { caption: lines.join("\n"), width, height, durationSec: scene.seconds });
    } else {
      const url = await deps.blobs.presignGet(key, CLIP_LINK_SECONDS, { downloadAs: path.basename(key) });
      await deps.messenger.send([...lines, `Too big to send here (${Math.round(bytes / 1e6)} MB): ${url}`, "The link works for 7 days."].join("\n"));
    }
  });
  await saveTake(deps.db, done);
  if (take.fill) {
    await setState(deps.db, fillCandidateKey(take.fill.pieceId, take.fill.fillId), JSON.stringify({ takeId: take.id, version, key, at: new Date().toISOString() }));
  }
  return "done";
}

// ---- The buttons ----------------------------------------------------------------------------

const BUSY: Record<Take["status"], string> = {
  writing: "Still writing it.",
  previewed: "",
  rendering: "Already rendering.",
  done: "Already rendered.",
  dropped: "That take is dropped.",
  failed: "That take failed. Tap Redo.",
};

/** Render it, Redo or Drop on a preview card. False when the button isn't the station's. */
export async function onBlenderButton(deps: Pick<BlenderDeps, "db" | "messenger" | "config">, callbackId: string, data: string): Promise<boolean> {
  const parsed = parseBlenderButton(data);
  if (!parsed) return false;
  const { db, messenger, config } = deps;
  const take = await getTake(db, parsed.takeId);
  if (!take) {
    await messenger.answerButton(callbackId, "That take is gone.");
    return true;
  }
  if (parsed.version !== take.version) {
    await messenger.answerButton(callbackId, `That's take ${parsed.version}; take ${take.version} is the newest. Use its card.`);
    return true;
  }
  const cap = config.blender.jobCapUsd;
  // Writing or rendering with no job left to finish it (a crash between saving and queueing): Redo and Drop still work.
  const stuck = (take.status === "writing" || take.status === "rendering") && !(await liveJob(db, take));
  if (parsed.action === "go") {
    if (take.status !== "previewed" || !take.scene) {
      await messenger.answerButton(callbackId, BUSY[take.status] || "That take changed.");
      return true;
    }
    const est = estimateClip(take.size, take.scene.seconds);
    const over = capRefusal(est.usd, cap, await takeSpent(db, take));
    if (over) {
      await messenger.answerButton(callbackId, "Over the cap.");
      await messenger.send(over);
      return true;
    }
    await saveTake(db, { ...take, status: "rendering" });
    await queueRender(db, take);
    await messenger.answerButton(callbackId, "Rendering.");
    await messenger.send(`Rendering ${named(take)}: ${take.scene.seconds} s at ${SIZES[take.size].label}, about ${dollars(est.usd)}. It comes here in a few minutes.`);
    return true;
  }
  if (parsed.action === "redo") {
    if ((take.status === "writing" || take.status === "rendering") && !stuck) {
      await messenger.answerButton(callbackId, take.status === "writing" ? "Still writing it." : "Still rendering.");
      return true;
    }
    if (take.version >= MAX_VERSIONS) {
      await messenger.answerButton(callbackId, "No more Redos.");
      await messenger.send(`${named(take)} is the last of ${MAX_VERSIONS} takes of that brief. Send /blender again to start fresh.`);
      return true;
    }
    const over = capRefusal(previewStepUsd(), cap, await takeSpent(db, take), "making another take");
    if (over) {
      await messenger.answerButton(callbackId, "Over the cap.");
      await messenger.send(over);
      return true;
    }
    const next: Take = { ...take, version: take.version + 1, status: "writing", previewKey: null, clipKey: null, stillUsd: null, clipUsd: null, note: null };
    await saveTake(db, next);
    await queueScene(db, next);
    await messenger.answerButton(callbackId, "Writing another.");
    await messenger.send(`Writing ${named(next)}. Its preview comes here in a minute or two.`);
    return true;
  }
  // Drop: any time but while a clip is rendering or done. A preview in flight sees it and sends no card.
  if ((take.status === "rendering" && !stuck) || take.status === "done" || take.status === "dropped") {
    await messenger.answerButton(callbackId, BUSY[take.status]);
    return true;
  }
  await saveTake(db, { ...take, status: "dropped" });
  await messenger.answerButton(callbackId, "Dropped.");
  await messenger.send(`Dropped ${named(take)}.`);
  return true;
}
