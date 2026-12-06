/*
 * The voice quest: character-select inquiries with spoken answers.
 *
 * POST /api/quest            a visitor's path, details and answers (typed and/or
 *                             recorded audio as base64, plus the browser's live
 *                             transcript). Stored privately in R2 under inbox/
 *                             (never under multiplayer/, so the public /storage
 *                             proxy can't serve it), mirrored to the contact
 *                             table, and emailed to Rye with the audio attached.
 * GET  /inbox/enter?t=...     a signed link from those emails; sets Rye's inbox
 *                             cookie and opens /inbox.
 * GET  /api/inbox            the messages, newest first (inbox cookie only).
 * GET  /api/inbox/clip/:id/:n one recording (inbox cookie only).
 * POST /api/inbox/:id/heard  marks a message as listened to.
 */

import { ryeSecretBytes } from "./wedding/secret";
import {
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import type { Express, Request, Response } from "express";
import { jwtVerify, SignJWT } from "jose";
import { nanoid } from "nanoid";
import type { Readable } from "stream";
import { z } from "zod";
import { ENV } from "./_core/env";
import { createContactSubmission } from "./db";
import { isTooFast, questErrorBody, questSuccessBody, quietDropBody } from "./questReply";

const SITE = "https://multiplayer.earth";
const INBOX_COOKIE = "mpe_inbox";
const INBOX_DAYS = 60;
const MAX_CLIP_BYTES = 12 * 1024 * 1024;
const MAX_TOTAL_BYTES = 30 * 1024 * 1024;

export const QUEST_PATHS = {
  stage: { label: "The Storyteller: bring Rye to your stage", inquiryType: "speaking" },
  village: { label: "The Village Game Designer: design your village's infinite game", inquiryType: "village-consulting" },
  seeker: { label: "The Guide: a full life reset", inquiryType: "one-on-one-coaching" },
  crew: { label: "The Crewmate: join Amora or the ReGen Ship", inquiryType: "other" },
  wildcard: { label: "The Wildcard: something else", inquiryType: "other" },
} as const;

type PathId = keyof typeof QUEST_PATHS;

export const AUDIO_TYPES = ["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav", "audio/x-m4a", "audio/aac"];

const answerSchema = z.object({
  prompt: z.string().min(1).max(400),
  text: z.string().max(8000).optional(),
  transcript: z.string().max(20000).optional(),
  audio: z
    .object({
      mime: z.string().max(80),
      base64: z.string().max(Math.ceil((MAX_CLIP_BYTES * 4) / 3) + 8),
      seconds: z.number().min(0).max(60 * 10),
    })
    .optional(),
});

/**
 * Fix-S (QA2-09): the link becomes an href in Rye's email and in his inbox, so
 * only http and https are kept. A bare address ("mysite.org") gets https://; any
 * other scheme (javascript:, data:) is refused (null); text that is no address
 * at all is left out.
 */
export function questLink(raw: string | undefined): string | undefined | null {
  const t = raw?.trim();
  if (!t) return undefined;
  const full = /^[a-z][a-z0-9+-]*:/i.test(t) ? t : `https://${t}`;
  let u: URL;
  try {
    u = new URL(full);
  } catch {
    return undefined;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (!u.hostname.includes(".")) return undefined;
  return u.href;
}

export const questSchema = z.object({
  path: z.enum(Object.keys(QUEST_PATHS) as [PathId, ...PathId[]]),
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(320),
  place: z.string().trim().max(200).optional(),
  link: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v, ctx) => {
      const link = questLink(v);
      if (link === null) {
        ctx.addIssue({ code: "custom", message: "a link is an http or https address" });
        return z.NEVER;
      }
      return link;
    }),
  answers: z.array(answerSchema).min(1).max(4),
  company: z.string().max(0).optional(), // honeypot: must stay empty
  startedAt: z.number().optional(),
});

export type QuestInput = z.infer<typeof questSchema>;

interface StoredClip {
  n: number;
  key: string;
  mime: string;
  seconds: number;
  bytes: number;
}

export interface StoredMessage {
  id: string;
  createdAt: string;
  path: PathId;
  pathLabel: string;
  name: string;
  email: string;
  place?: string;
  link?: string;
  answers: Array<{ prompt: string; text?: string; transcript?: string; clip?: number }>;
  clips: StoredClip[];
  heard?: boolean;
  emailed?: boolean;
}

/* ---------------- storage ---------------- */

let _s3: S3Client | null = null;
export function s3() {
  if (!_s3) {
    _s3 = new S3Client({
      region: process.env.AWS_REGION ?? "auto",
      endpoint: process.env.AWS_ENDPOINT_URL,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? "",
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "",
      },
    });
  }
  return _s3;
}
export const bucket = () => process.env.AWS_BUCKET_NAME ?? "";

export async function put(key: string, body: Buffer | string, contentType: string) {
  await s3().send(new PutObjectCommand({ Bucket: bucket(), Key: key, Body: body, ContentType: contentType }));
}

export async function getText(key: string): Promise<string> {
  const out = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: key }));
  return (await out.Body?.transformToString("utf-8")) ?? "";
}

const metaKey = (id: string) => `inbox/${id}/meta.json`;

/* ---------------- auth for Rye's inbox ---------------- */

// the one signing secret of the site: it refuses to run in production without a real one
// Fix-S (QA2-08): Rye's own secret when it is set, JWT_SECRET until then
const secret = () => ryeSecretBytes();

export async function makeInboxToken(days = INBOX_DAYS) {
  return new SignJWT({ scope: "inbox" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${days}d`)
    .sign(secret());
}

async function isInboxToken(token: string | undefined) {
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, secret());
    return payload.scope === "inbox";
  } catch {
    return false;
  }
}

/** A cookie's value, or undefined. A malformed escape reads as no cookie, never a throw. */
export function readCookie(req: Pick<Request, "headers">, name: string) {
  const raw = req.headers.cookie ?? "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k !== name) continue;
    try {
      return decodeURIComponent(v.join("="));
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export async function requireInbox(req: Request, res: Response) {
  if (await isInboxToken(readCookie(req, INBOX_COOKIE))) return true;
  res.status(401).json({ error: "locked" });
  return false;
}

/* ---------------- email ---------------- */

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const extFor = (mime: string) =>
  mime.includes("webm") ? "webm" : mime.includes("ogg") ? "ogg" : mime.includes("mpeg") ? "mp3" : mime.includes("wav") ? "wav" : "m4a";

const fmtSecs = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

async function emailRye(msg: StoredMessage, audio: Array<{ filename: string; base64: string }>) {
  if (!ENV.resendApiKey) return false;
  const token = await makeInboxToken();
  const listen = `${SITE}/inbox/enter?t=${encodeURIComponent(token)}&m=${encodeURIComponent(msg.id)}`;
  const totalSecs = msg.clips.reduce((a, c) => a + c.seconds, 0);

  const blocks = msg.answers
    .map((a, i) => {
      const clip = a.clip !== undefined ? msg.clips.find((c) => c.n === a.clip) : undefined;
      return `
      <div style="margin:0 0 22px">
        <p style="margin:0 0 6px;font:600 13px/1.4 Arial,sans-serif;color:#7a5a1a;letter-spacing:.06em;text-transform:uppercase">Quest ${i + 1}</p>
        <p style="margin:0 0 8px;font:italic 17px/1.5 Georgia,serif;color:#2f3f24">${esc(a.prompt)}</p>
        ${clip ? `<p style="margin:0 0 6px;font:13px Arial,sans-serif;color:#555">Voice note attached (${fmtSecs(clip.seconds)})</p>` : ""}
        ${a.transcript ? `<p style="margin:0 0 6px;font:15px/1.6 Arial,sans-serif;color:#222;white-space:pre-wrap"><b>Transcript:</b> ${esc(a.transcript)}</p>` : ""}
        ${a.text ? `<p style="margin:0;font:15px/1.6 Arial,sans-serif;color:#222;white-space:pre-wrap"><b>Typed:</b> ${esc(a.text)}</p>` : ""}
      </div>`;
    })
    .join("");

  const html = `
  <div style="max-width:620px;margin:0 auto;padding:24px;background:#fbf6ea;border-radius:16px">
    <p style="margin:0 0 4px;font:600 12px Arial,sans-serif;letter-spacing:.14em;color:#a24d2a;text-transform:uppercase">A new player chose a path</p>
    <h1 style="margin:0 0 6px;font:500 26px/1.2 Georgia,serif;color:#2f3f24">${esc(msg.name)}: ${esc(msg.pathLabel)}</h1>
    <p style="margin:0 0 18px;font:15px/1.6 Arial,sans-serif;color:#444">
      <a href="mailto:${esc(msg.email)}">${esc(msg.email)}</a>
      ${msg.place ? ` · ${esc(msg.place)}` : ""}
      ${msg.link ? ` · <a href="${esc(msg.link)}">${esc(msg.link)}</a>` : ""}
      ${msg.clips.length ? ` · ${msg.clips.length} voice note${msg.clips.length === 1 ? "" : "s"}, ${fmtSecs(totalSecs)}` : ""}
    </p>
    <p style="margin:0 0 22px"><a href="${listen}" style="display:inline-block;background:#3e5c33;color:#fbf6ea;text-decoration:none;font:700 15px Arial,sans-serif;padding:12px 20px;border-radius:999px">Listen in your inbox</a></p>
    ${blocks}
    <p style="margin:18px 0 0;font:12px/1.5 Arial,sans-serif;color:#777">Reply to this email to answer ${esc(msg.name)} directly. The inbox link keeps you signed in on that device for ${INBOX_DAYS} days.</p>
  </div>`;

  const text = [
    `${msg.name} chose: ${msg.pathLabel}`,
    `Email: ${msg.email}`,
    msg.place ? `From: ${msg.place}` : null,
    msg.link ? `Link: ${msg.link}` : null,
    `Listen: ${listen}`,
    "",
    ...msg.answers.map(
      (a, i) =>
        `Quest ${i + 1}: ${a.prompt}\n${a.transcript ? `Transcript: ${a.transcript}\n` : ""}${a.text ? `Typed: ${a.text}\n` : ""}`,
    ),
  ]
    .filter((x) => x !== null)
    .join("\n");

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${ENV.resendApiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: ENV.emailFrom,
      to: [ENV.ownerEmail],
      reply_to: msg.email,
      subject: `${msg.clips.length ? "[Voice] " : ""}${msg.name} chose ${msg.pathLabel.split(":")[0]}`,
      html,
      text,
      attachments: audio.map((a) => ({ filename: a.filename, content: a.base64 })),
    }),
  });
  if (!res.ok) {
    console.warn("[Quest] Resend rejected the email:", res.status, await res.text().catch(() => ""));
    return false;
  }
  return true;
}

/* ---------------- abuse limits ---------------- */

const hits = new Map<string, number[]>();
function rateLimited(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60 * 60 * 1000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 6;
}

/* Runs before the large JSON parser, so a flood is turned away before
   45 MB bodies get read. */
export function questGate(req: Request, res: Response, next: () => void) {
  if (req.method !== "POST") return next();
  // the address the one trusted proxy saw: a header a visitor sends is never believed
  const ip = req.ip || "?";
  if (rateLimited(ip)) {
    res.status(429).json({ error: "Too many messages from here in the last hour. Please email rieki@pm.me." });
    return;
  }
  next();
}

/* ---------------- routes ---------------- */

export function registerVoiceQuestRoutes(app: Express) {
  app.post("/api/quest", async (req: Request, res: Response) => {
    const parsed = questSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json(questErrorBody("Something in the form didn't come through. Please check and try again."));
      return;
    }
    const input = parsed.data;
    if (isTooFast(input.startedAt)) {
      res.json(quietDropBody()); // too fast to be a person; quietly drop, no messaging links
      return;
    }
    const hasContent = input.answers.some((a) => a.audio || a.text?.trim() || a.transcript?.trim());
    if (!hasContent) {
      res.status(400).json(questErrorBody("Answer at least one quest, by voice or in writing."));
      return;
    }

    const now = new Date();
    const id = `${now.toISOString().slice(0, 10)}-${nanoid(10)}`;
    const path = input.path;
    const clips: StoredClip[] = [];
    const attach: Array<{ filename: string; base64: string }> = [];
    let total = 0;

    try {
      const answers: StoredMessage["answers"] = [];
      for (let i = 0; i < input.answers.length; i++) {
        const a = input.answers[i];
        let clipN: number | undefined;
        if (a.audio) {
          const mime = a.audio.mime.split(";")[0].trim().toLowerCase();
          if (!AUDIO_TYPES.includes(mime)) {
            res.status(400).json(questErrorBody("That recording format isn't supported. Please try typing instead."));
            return;
          }
          const buf = Buffer.from(a.audio.base64, "base64");
          total += buf.length;
          if (buf.length > MAX_CLIP_BYTES || total > MAX_TOTAL_BYTES) {
            res.status(413).json(questErrorBody("The recordings are too long. Keep each one under about ten minutes."));
            return;
          }
          const ext = extFor(mime);
          const key = `inbox/${id}/clip-${i + 1}.${ext}`;
          await put(key, buf, mime);
          clips.push({ n: i + 1, key, mime, seconds: Math.round(a.audio.seconds), bytes: buf.length });
          attach.push({ filename: `${input.name.replace(/[^\w-]+/g, "-").slice(0, 40)}-quest-${i + 1}.${ext}`, base64: a.audio.base64 });
          clipN = i + 1;
        }
        answers.push({ prompt: a.prompt, text: a.text?.trim() || undefined, transcript: a.transcript?.trim() || undefined, clip: clipN });
      }

      const msg: StoredMessage = {
        id,
        createdAt: now.toISOString(),
        path,
        pathLabel: QUEST_PATHS[path].label,
        name: input.name,
        email: input.email,
        place: input.place || undefined,
        link: input.link || undefined,
        answers,
        clips,
      };
      await put(metaKey(id), JSON.stringify(msg, null, 2), "application/json");

      const [emailed] = await Promise.all([
        emailRye(msg, attach).catch((e) => {
          console.error("[Quest] email failed:", e);
          return false;
        }),
        createContactSubmission({
          name: msg.name,
          email: msg.email,
          inquiryType: QUEST_PATHS[path].inquiryType,
          website: msg.link ?? null,
          budget: null,
          message: [
            `[Voice quest · ${msg.pathLabel}]`,
            ...answers.map((a) => `${a.prompt}\n${a.transcript ?? ""}${a.text ? `\n${a.text}` : ""}${a.clip ? "\n(voice note)" : ""}`),
          ]
            .join("\n\n")
            .slice(0, 5000),
          goals: msg.place ?? null,
        }).catch((e) => console.error("[Quest] db mirror failed:", e)),
      ]);
      if (emailed) {
        msg.emailed = true;
        await put(metaKey(id), JSON.stringify(msg, null, 2), "application/json").catch(() => {});
      }
      res.json(questSuccessBody(id)); // a real, stored message: the only reply that carries WhatsApp and Signal
    } catch (e) {
      console.error("[Quest] store failed:", e);
      res.status(500).json(questErrorBody("Something went wrong saving your message. Please email rieki@pm.me directly."));
    }
  });

  app.get("/inbox/enter", async (req: Request, res: Response) => {
    const t = typeof req.query.t === "string" ? req.query.t : undefined;
    const m = typeof req.query.m === "string" ? req.query.m.replace(/[^\w-]/g, "") : "";
    if (!(await isInboxToken(t))) {
      res.redirect("/inbox?locked=1");
      return;
    }
    const secure = req.protocol === "https" || String(req.headers["x-forwarded-proto"] ?? "").includes("https");
    res.cookie(INBOX_COOKIE, t, {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: INBOX_DAYS * 24 * 60 * 60 * 1000,
    });
    res.redirect(m ? `/inbox#${m}` : "/inbox");
  });

  app.get("/api/inbox", async (req: Request, res: Response) => {
    if (!(await requireInbox(req, res))) return;
    try {
      const keys: string[] = [];
      let token: string | undefined;
      do {
        const out = await s3().send(
          new ListObjectsV2Command({ Bucket: bucket(), Prefix: "inbox/", ContinuationToken: token }),
        );
        for (const o of out.Contents ?? []) if (o.Key?.endsWith("/meta.json")) keys.push(o.Key);
        token = out.IsTruncated ? out.NextContinuationToken : undefined;
      } while (token && keys.length < 1000);
      const msgs = await Promise.all(
        keys.map((k) =>
          getText(k)
            .then((t) => JSON.parse(t) as StoredMessage)
            .catch(() => null),
        ),
      );
      const list = msgs.filter(Boolean) as StoredMessage[];
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      res.set("Cache-Control", "no-store");
      res.json({ messages: list });
    } catch (e) {
      console.error("[Inbox] list failed:", e);
      res.status(500).json({ error: "Couldn't read the inbox." });
    }
  });

  app.get("/api/inbox/clip/:id/:n", async (req: Request, res: Response) => {
    if (!(await requireInbox(req, res))) return;
    const id = String(req.params.id).replace(/[^\w-]/g, "");
    const n = Number(req.params.n);
    try {
      const msg = JSON.parse(await getText(metaKey(id))) as StoredMessage;
      const clip = msg.clips.find((c) => c.n === n);
      if (!clip) {
        res.status(404).end();
        return;
      }
      const out = await s3().send(
        new GetObjectCommand({ Bucket: bucket(), Key: clip.key, Range: req.headers.range }),
      );
      res.status(out.ContentRange ? 206 : 200);
      res.set("Content-Type", clip.mime);
      res.set("Cache-Control", "private, max-age=3600");
      res.set("Accept-Ranges", "bytes");
      if (out.ContentLength !== undefined) res.set("Content-Length", String(out.ContentLength));
      if (out.ContentRange) res.set("Content-Range", out.ContentRange);
      (out.Body as Readable).pipe(res);
    } catch (e) {
      console.error("[Inbox] clip failed:", e);
      res.status(404).end();
    }
  });

  app.post("/api/inbox/:id/heard", async (req: Request, res: Response) => {
    if (!(await requireInbox(req, res))) return;
    const id = String(req.params.id).replace(/[^\w-]/g, "");
    try {
      const msg = JSON.parse(await getText(metaKey(id))) as StoredMessage;
      msg.heard = req.body?.heard !== false;
      await put(metaKey(id), JSON.stringify(msg, null, 2), "application/json");
      res.json({ ok: true });
    } catch {
      res.status(404).json({ error: "not found" });
    }
  });
}
