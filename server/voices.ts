/*
 * Character narrations: Rye's own voice on each "choose the character" card.
 *
 * GET    /api/voices      public. Which characters have a narration, and where it lives.
 * POST   /api/voices/:id  Rye only (inbox cookie). Body { mime, base64, seconds }:
 *                         a 3 to 60 second recording for that character. It's stored
 *                         under multiplayer/voices/ (served by the /storage proxy,
 *                         each file under a fresh name so it can cache forever) and
 *                         replaces that character's narration.
 * DELETE /api/voices/:id  Rye only. Takes the narration down.
 *
 * The list itself lives at voices/manifest.json, outside multiplayer/, so the
 * forever-cached /storage proxy never serves a stale copy.
 */

import type { Express, NextFunction, Request, Response } from "express";
import { nanoid } from "nanoid";
import { z } from "zod";
import { readSaved } from "./savedState";
import { AUDIO_TYPES, QUEST_PATHS, extFor, getText, put, requireInbox } from "./voiceQuest";

const MANIFEST = "voices/manifest.json";
const MAX_BYTES = 4 * 1024 * 1024;

export type Voice = { url: string; mime: string; seconds: number; at: string };
export type Voices = Record<string, Voice>;

const isCharacter = (id: string): id is keyof typeof QUEST_PATHS => Object.prototype.hasOwnProperty.call(QUEST_PATHS, id);

const bodySchema = z.object({
  mime: z.string().max(80),
  base64: z.string().max(Math.ceil((MAX_BYTES * 4) / 3) + 8),
  seconds: z.number().min(3).max(60),
});

/* keep only well formed entries for real characters */
export function cleanVoices(raw: unknown): Voices {
  const out: Voices = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!isCharacter(id) || !v || typeof v !== "object") continue;
    const { url, mime, seconds, at } = v as Record<string, unknown>;
    if (typeof url !== "string" || !url.startsWith("/storage/multiplayer/voices/")) continue;
    if (typeof mime !== "string" || typeof seconds !== "number" || typeof at !== "string") continue;
    out[id] = { url, mime, seconds, at };
  }
  return out;
}

let cache: { at: number; voices: Voices } | null = null;
/** The saved list. Throws when it can't be read: a change must never be written over a list nobody has seen. */
async function readVoices(): Promise<Voices> {
  if (cache && Date.now() - cache.at < 30_000) return cache.voices;
  const voices = await readSaved(() => getText(MANIFEST), cleanVoices, {});
  cache = { at: Date.now(), voices };
  return voices;
}
async function writeVoices(voices: Voices) {
  await put(MANIFEST, JSON.stringify(voices, null, 2), "application/json");
  cache = { at: Date.now(), voices };
}

/* runs before the body parser, so only Rye can send a large body here */
export async function voicesGate(req: Request, res: Response, next: NextFunction) {
  if (req.method === "GET") return next();
  if (await requireInbox(req, res)) next();
}

export function registerVoiceRoutes(app: Express) {
  app.get("/api/voices", async (_req: Request, res: Response) => {
    if (!process.env.AWS_BUCKET_NAME) {
      res.json({ voices: {} });
      return;
    }
    try {
      const voices = await readVoices();
      res.set("Cache-Control", "public, max-age=60").json({ voices });
    } catch (e) {
      // the last list we saw, or none: the cards simply have no play button for now
      console.warn("[Voices] couldn't read the list:", e);
      res.set("Cache-Control", "no-store").json({ voices: cache?.voices ?? {} });
    }
  });

  app.post("/api/voices/:id", async (req: Request, res: Response) => {
    const id = String(req.params.id);
    if (!isCharacter(id)) {
      res.status(404).json({ error: "No such character." });
      return;
    }
    const parsed = bodySchema.safeParse(req.body);
    const mime = parsed.success ? parsed.data.mime.split(";")[0].trim() : "";
    if (!parsed.success || !AUDIO_TYPES.includes(mime)) {
      res.status(400).json({ error: "That recording didn't come through. Try again." });
      return;
    }
    const buf = Buffer.from(parsed.data.base64, "base64");
    if (!buf.length || buf.length > MAX_BYTES) {
      res.status(400).json({ error: "That recording is too long. Keep it under a minute." });
      return;
    }
    try {
      const key = `multiplayer/voices/${id}-${nanoid(10)}.${extFor(mime)}`;
      await put(key, buf, mime);
      const voices = { ...(await readVoices()) };
      voices[id] = { url: `/storage/${key}`, mime, seconds: Math.round(parsed.data.seconds), at: new Date().toISOString() };
      await writeVoices(voices);
      res.json({ ok: true, voice: voices[id] });
    } catch (e) {
      console.error("[Voices] save failed:", e);
      res.status(500).json({ error: "Couldn't save it. Try again in a minute." });
    }
  });

  app.delete("/api/voices/:id", async (req: Request, res: Response) => {
    const id = String(req.params.id);
    try {
      const voices = { ...(await readVoices()) };
      delete voices[id];
      await writeVoices(voices);
      res.json({ ok: true });
    } catch (e) {
      console.error("[Voices] delete failed:", e);
      res.status(500).json({ error: "Couldn't take it down. Try again." });
    }
  });
}
