// The Blender station (docs/plans/wp-blender.md): /blender, the preview card
// and its buttons, and the two jobs' work. A brief becomes a take; the
// blender_scene job writes its scene and renders a preview still; Render it
// queues blender_render, which renders the clip, keeps it in R2 under the
// lane's prefix and sends it back. Every paid call goes through the provider
// layer (the `blender` route) or runAgent, so the ledger has it.
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { ulid } from "ulid";
import { setState } from "../../shared/app-state.ts";
import type { AgentRunner } from "../../shared/agent.ts";
import { putFile, type BlobStore } from "../../shared/blob.ts";
import type { BrandKits } from "../../shared/brand.ts";
import type { Config } from "../../shared/config.ts";
import type { Db } from "../../shared/db/client.ts";
import { ensureJob, paidCallKey, type Job } from "../../shared/jobs.ts";
import { laneOf } from "../../shared/lanes.ts";
import type { Button, Messenger } from "../../shared/messenger.ts";
import { fillsOf } from "../../shared/piece-fills.ts";
import { ProviderError } from "../../shared/providers/errors.ts";
import type { ProviderLayer } from "../../shared/providers/layer.ts";
import type { CallContext, ProviderResult } from "../../shared/providers/types.ts";
import { codeOfPiece, findPiece, refText } from "../18-resolve/refs.ts";
import { parseBlenderArgs, blenderButton, parseBlenderButton, type BlenderArgs } from "./command.ts";
import { FPS, HARD_STOP_X, MIN_SECONDS, PREVIEW, SIZES, capRefusal, dollars, estimateClip, estimateStill, longestUnderCap } from "./cost.ts";
import { lookOf, writeScene, type LaneLook } from "./scene.ts";
import { MAX_VERSIONS, fillCandidateKey, getTake, saveTake, seedOf, takeSubject, type Scene, type Take } from "./take.ts";

/** The deployed Modal app (modal/blender_render.py) and the route its calls are priced on. */
export const BLENDER_APP = "blender-render";
export const BLENDER_ROUTE = "blender";
/** The most a preview still may run up on Modal (a still is about 3 cents). */
export const STILL_MAX_USD = 0.5;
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
  // Refused before anything is paid for when the length asked for (or the shortest) can't fit under the cap.
  const cap = deps.config.blender.jobCapUsd;
  const asked = args.seconds ?? MIN_SECONDS;
  const over = capRefusal(estimateClip(args.size, asked).usd, cap, `${asked} s at ${SIZES[args.size].label}`);
  if (over) {
    const fits = longestUnderCap(args.size, cap);
    const hint = fits ? ` Try ${fits}s.` : args.size === "4k" && longestUnderCap("1080", cap) ? " Try it without 4k." : "";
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
  body: string;
  texts: string[];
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

/** The job modal/blender_render.py runs: the body and its linted words, the lane's look, and the size. */
export function modalJob(take: Pick<Take, "id" | "size">, scene: Scene, look: LaneLook, mode: "preview" | "clip"): ModalJob {
  const size = SIZES[mode === "preview" ? PREVIEW.size : take.size];
  return {
    body: scene.body,
    texts: scene.strings,
    palette: look.palette,
    font: look.font,
    width: size.width,
    height: size.height,
    scale: mode === "preview" ? PREVIEW.scale : 100,
    samples: mode === "preview" ? PREVIEW.samples : 96,
    fps: FPS,
    frames: Math.round(scene.seconds * FPS),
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
  subject: takeSubject(take),
  jobId: job.id,
});

/** "scene error: NameError ..." or "scene refused: ..." from Modal, for one redraft; null for anything else. */
export function sceneErrorOf(err: unknown): string | null {
  const m = /scene (?:error|refused): (.+)$/s.exec(err instanceof Error ? err.message : String(err));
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

/** The preview card's caption: what it is, its length and size, what rendering it costs, the words it draws. */
export function cardText(take: Take, scene: Scene, capUsd: number): string {
  const est = estimateClip(take.size, scene.seconds);
  const lines = [
    `${laneOf(take.lane).label}, ${ago(take)}: ${scene.title}`,
    `${scene.seconds} s at ${SIZES[take.size].label}, about ${dollars(est.usd)} to render (cap ${dollars(capUsd)}).${take.stillUsd !== null ? ` This still: ${dollars(take.stillUsd)}.` : ""}`,
    scene.texts.length ? `Draws: ${scene.texts.map((t) => `"${t}"`).join(", ")}.` : "Draws no words.",
  ];
  if (take.fill) lines.push(`For piece ${take.fill.code}'s FILL ${take.fill.fillId} (${take.fill.kind.replace(/_/g, " ")}): ${take.fill.show}`);
  const over = capRefusal(est.usd, capUsd);
  if (over) lines.push(`That's over the cap, so Render it will refuse. Redo, or ask again shorter${take.size === "4k" ? " or without 4k" : ""}.`);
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

/**
 * The scene for this version, checked, and its preview still on the card.
 * A scene Blender refuses is written again once with the error. A paid call
 * that fails or is refused ends the take with one line; a budget stop throws
 * (the job waits it out).
 */
export async function previewTake(deps: BlenderDeps, job: Job, signal: AbortSignal): Promise<StepOutcome> {
  const take = await getTake(deps.db, String(job.payload.takeId ?? ""));
  const version = Number(job.payload.version ?? 0);
  if (!take || take.version !== version || take.status !== "writing") return "stale";
  const look = lookOf(await deps.kits.kitFor(take.lane, null));
  const previous = version > 1 ? (take.scene?.title ?? null) : null;
  let sentBack: string | null = null;
  let scene: Scene | null = null;
  let still: ProviderResult | null = null;
  for (let round = 0; round < 2 && !still; round++) {
    const written = await writeScene(deps, take, look, { key: paidCallKey(job, `scene-v${version}-r${round}`), signal, sentBack, previous });
    if (!written.ok) return failTake(deps, take, `No scene for ${laneOf(take.lane).label} ${ago(take)}: ${written.reason}. Tap Redo, or send /blender again with a different brief.`);
    scene = written.scene;
    const est = estimateStill();
    try {
      still = await deps.providers.gpu.run(
        { app: BLENDER_APP, fn: "still", input: { job: modalJob(take, scene, look, "preview"), frame: stillFrame(Math.round(scene.seconds * FPS)), max_usd: STILL_MAX_USD }, estimateSec: est.gpuSeconds },
        callFor(take, job, `still-v${version}-r${round}`, "blender still", signal),
        BLENDER_ROUTE,
      );
    } catch (err) {
      const why = sceneErrorOf(err);
      if (why && round === 0) {
        sentBack = `Blender refused the last body: ${why}`;
        continue;
      }
      if (err instanceof ProviderError && err.kind !== "rate_limited") {
        return failTake(deps, take, `No preview for ${laneOf(take.lane).label} ${ago(take)}: ${why ?? err.message}. Tap Redo to try a new scene.`);
      }
      throw err;
    }
  }
  if (!still || !scene) return "failed";
  const key = still.assets.find((a) => a.r2Key)?.r2Key ?? null;
  if (!key) return failTake(deps, take, `No preview for ${ago(take)}: Modal sent back no image.`);
  const shown: Take = { ...take, status: "previewed", scene, previewKey: key, stillUsd: still.costUsd, note: null };
  await withTemp(async (dir) => {
    const file = path.join(dir, `preview-${take.id}-v${version}.png`);
    await deps.blobs.download(key, file);
    await deps.messenger.sendPhoto({ path: file, filename: path.basename(file) }, { caption: cardText(shown, scene, deps.config.blender.jobCapUsd), buttons: cardButtons(take) });
  });
  await saveTake(deps.db, shown);
  return "done";
}

// ---- blender_render: the clip -------------------------------------------------------------

/** Where a finished clip lives: under the lane's prefix, kept (no lifecycle rule). */
export const clipKey = (take: Pick<Take, "lane" | "id" | "version" | "size">): string => `blender/${take.lane}/${take.id}/clip-v${take.version}-${take.size}.mp4`;

/** The clip, rendered on Modal under the cap, copied into blender/<lane>/, and sent to Rye (or linked when too big). */
export async function renderTake(deps: BlenderDeps, job: Job, signal: AbortSignal): Promise<StepOutcome> {
  const take = await getTake(deps.db, String(job.payload.takeId ?? ""));
  const version = Number(job.payload.version ?? 0);
  if (!take || take.version !== version || take.status !== "rendering" || !take.scene) return "stale";
  const scene = take.scene;
  const cap = deps.config.blender.jobCapUsd;
  const est = estimateClip(take.size, scene.seconds);
  const over = capRefusal(est.usd, cap);
  if (over) {
    await saveTake(deps.db, { ...take, status: "previewed" });
    await deps.messenger.send(over);
    return "failed";
  }
  const look = lookOf(await deps.kits.kitFor(take.lane, null));
  let res: ProviderResult;
  try {
    res = await deps.providers.gpu.run(
      { app: BLENDER_APP, fn: "clip", input: { job: modalJob(take, scene, look, "clip"), max_usd: Math.round(cap * HARD_STOP_X * 100) / 100 }, estimateSec: est.gpuSeconds },
      callFor(take, job, `clip-v${version}`, "blender clip", signal),
      BLENDER_ROUTE,
    );
  } catch (err) {
    if (err instanceof ProviderError && err.kind !== "rate_limited") {
      return failTake(deps, take, `${laneOf(take.lane).label} ${ago(take)} didn't render: ${sceneErrorOf(err) ?? err.message}. Tap Redo for a new scene.`);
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
      `${laneOf(take.lane).label}, ${ago(take)}: ${scene.title}`,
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
  const label = `${laneOf(take.lane).label} ${ago(take)}`;
  if (parsed.version !== take.version) {
    await messenger.answerButton(callbackId, `That's take ${parsed.version}; take ${take.version} is the newest. Use its card.`);
    return true;
  }
  if (parsed.action === "go") {
    if (take.status !== "previewed" || !take.scene) {
      const why: Record<Take["status"], string> = {
        writing: "Still writing it.",
        previewed: "",
        rendering: "Already rendering.",
        done: "Already rendered.",
        dropped: "That take is dropped.",
        failed: "That take failed. Tap Redo.",
      };
      await messenger.answerButton(callbackId, why[take.status] || "That take changed.");
      return true;
    }
    const est = estimateClip(take.size, take.scene.seconds);
    const over = capRefusal(est.usd, config.blender.jobCapUsd);
    if (over) {
      await messenger.answerButton(callbackId, "Over the cap.");
      await messenger.send(over);
      return true;
    }
    await saveTake(db, { ...take, status: "rendering" });
    await queueRender(db, take);
    await messenger.answerButton(callbackId, "Rendering.");
    await messenger.send(`Rendering ${label}: ${take.scene.seconds} s at ${SIZES[take.size].label}, about ${dollars(est.usd)}. It comes here in a few minutes.`);
    return true;
  }
  if (parsed.action === "redo") {
    if (take.status === "writing" || take.status === "rendering") {
      await messenger.answerButton(callbackId, `Still ${take.status}.`);
      return true;
    }
    if (take.version >= MAX_VERSIONS) {
      await messenger.answerButton(callbackId, "No more Redos.");
      await messenger.send(`${label} is the last of ${MAX_VERSIONS} takes of that brief. Send /blender again to start fresh.`);
      return true;
    }
    const next: Take = { ...take, version: take.version + 1, status: "writing", previewKey: null, clipKey: null, stillUsd: null, clipUsd: null, note: null };
    await saveTake(db, next);
    await queueScene(db, next);
    await messenger.answerButton(callbackId, "Writing another.");
    await messenger.send(`Writing ${laneOf(take.lane).label} ${ago(next)}. Its preview comes here in a minute or two.`);
    return true;
  }
  if (take.status === "rendering" || take.status === "done") {
    await messenger.answerButton(callbackId, take.status === "done" ? "Already rendered." : "Already rendering.");
    return true;
  }
  await saveTake(db, { ...take, status: "dropped" });
  await messenger.answerButton(callbackId, "Dropped.");
  await messenger.send(`Dropped ${label}.`);
  return true;
}
