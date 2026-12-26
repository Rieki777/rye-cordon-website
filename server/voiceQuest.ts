/*
 * The voice quest: character-select inquiries with spoken answers.
 *
 * POST /api/quest            a visitor's path, details and answers (typed and/or
 *                             recorded audio as base64, plus the browser's live
 *                             transcript). Stored privately in R2 under inbox/
 *                             (never under multiplayer/, so the public /storage
 *                             proxy can't serve it), mirrored to the contact
 *                             table, and emailed to Rye with the audio attached.
 * POST /api/inbox/link         the locked page's button: a sign-in link to Rye's own address (inboxKey.ts)
 * POST /api/inbox/enter        that link's key, handed in by the page: once, within a day; sets the cookie
 * GET  /api/inbox            the messages, newest first (inbox cookie only).
 * GET  /api/inbox/clip/:id/:n one recording (inbox cookie only).
 * POST /api/inbox/:id/heard  marks a message as listened to.
 * DELETE /api/inbox/:id      a message for good, with its recordings: the contact page promises it to whoever asks.
 */

import { INBOX_DAYS, isInboxToken, makeInboxToken, makeSignInKey, signInLimit, useSignInKey } from "./inboxKey";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { createHash } from "crypto";
import type { Express, Request, Response } from "express";
import { nanoid } from "nanoid";
import { pipeline, type Readable } from "stream";
import { z } from "zod";
import { ENV } from "./_core/env";
import { createContactSubmission, deleteContactSubmission } from "./db";
import { looksAutomatic, questErrorBody, questSuccessBody, quietDropBody } from "./questReply";

const SITE = "https://multiplayer.earth";
const INBOX_COOKIE = "mpe_inbox";
const MAX_CLIP_BYTES = 12 * 1024 * 1024;
const MAX_TOTAL_BYTES = 30 * 1024 * 1024;
/** more sound than this and the email goes without it, so a long message is never the one that fails to arrive */
const MAX_ATTACHED_BYTES = 15 * 1024 * 1024;

export const QUEST_PATHS = {
  stage: { label: "The Storyteller: bring Rye to your stage", inquiryType: "speaking" },
  village: { label: "The Village Game Designer: design your village's infinite game", inquiryType: "village-consulting" },
  seeker: { label: "The Guide: a full life reset", inquiryType: "one-on-one-coaching" },
  couple: { label: "The Wedding Gardeners: a couple's land and wedding, for Rye and Maggie", inquiryType: "other" },
  crew: { label: "The Crewmate: join Rye's crew", inquiryType: "other" },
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
 * Fix-S (QA2-09, S4): the link becomes an href in Rye's email and in his inbox,
 * so only http and https are kept. A bare address ("mysite.org") gets https://.
 * Anything else ("IG: @name", javascript:, data:) is never a link (linkWords
 * keeps it as words) and the message still goes: a recording is never refused
 * for its link.
 */
export function questLink(raw: string | undefined): string | undefined {
  const t = raw?.trim();
  if (!t) return undefined;
  const full = /^[a-z][a-z0-9+-]*:/i.test(t) ? t : `https://${t}`;
  let u: URL;
  try {
    u = new URL(full);
  } catch {
    return undefined;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return undefined;
  if (!u.hostname.includes(".")) return undefined;
  return u.href;
}

/** what stands in the link field when it isn't a web address ("@ada on Instagram"): plain words for me to read, nothing to press */
export const linkWords = (raw: unknown): string | undefined => (typeof raw === "string" && raw.trim() && !questLink(raw) ? raw.trim().slice(0, 500) : undefined);

export const questSchema = z.object({
  path: z.enum(Object.keys(QUEST_PATHS) as [PathId, ...PathId[]]),
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(320),
  place: z.string().trim().max(200).optional(),
  link: z.string().trim().max(500).optional().transform(questLink),
  answers: z.array(answerSchema).min(1).max(4),
  company: z.string().max(0).optional(), // honeypot: must stay empty
  /** how long the form was open, in milliseconds */
  openMs: z.number().min(0).optional(),
  /** an older copy of the form: when it opened, by the visitor's clock */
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
  /** the link field's words, when they aren't a web address */
  linkWords?: string;
  answers: Array<{ prompt: string; text?: string; transcript?: string; clip?: number }>;
  clips: StoredClip[];
  heard?: boolean;
  emailed?: boolean;
  /** kept apart for thirty days because it looks like a robot's */
  held?: boolean;
  /** an email has said that it is waiting there */
  told?: boolean;
}

/* ---------------- storage ---------------- */

let _s3: S3Client | null = null;
export function s3() {
  if (!_s3) {
    _s3 = new S3Client({
      region: process.env.AWS_REGION ?? "auto",
      endpoint: process.env.AWS_ENDPOINT_URL,
      // a bucket that takes a request and never answers is given up on (this counts to its first word, with time for a long recording to go up)
      requestHandler: { connectionTimeout: 5_000, requestTimeout: 90_000, throwOnRequestTimeout: true },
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

/** a message lives in the inbox, or for thirty days in the held folder when it looks like a robot's */
type Folder = "inbox" | "held";
const metaKey = (id: string, folder: Folder = "inbox") => `${folder}/${id}/meta.json`;
const HELD_DAYS = 30;

/** a message as the contact table keeps it: written with these words, and found by them when it is deleted */
const inTable = (m: StoredMessage) =>
  [
    `[Voice quest · ${m.pathLabel}]`,
    ...(m.linkWords ? [`Link: ${m.linkWords}`] : []),
    ...m.answers.map((a) => `${a.prompt}\n${a.transcript ?? ""}${a.text ? `\n${a.text}` : ""}${a.clip ? "\n(voice note)" : ""}`),
  ]
    .join("\n\n")
    .slice(0, 5000);

/** every key under a prefix, in order (ids begin with their day, so that is oldest first) */
export async function keysUnder(prefix: string): Promise<string[]> {
  const keys: string[] = [];
  let next: string | undefined;
  do {
    const out = await s3().send(new ListObjectsV2Command({ Bucket: bucket(), Prefix: prefix, ContinuationToken: next }));
    for (const o of out.Contents ?? []) if (o.Key) keys.push(o.Key);
    next = out.IsTruncated ? out.NextContinuationToken : undefined;
  } while (next && keys.length < 50_000);
  return keys;
}

/** a folder's messages, newest first; one that can't be read is left out */
async function readFolder(folder: Folder): Promise<StoredMessage[]> {
  const keys = (await keysUnder(`${folder}/`)).filter((k) => k.endsWith("/meta.json")).slice(-1000);
  const msgs = await Promise.all(
    keys.map((k) =>
      getText(k)
        .then((x) => JSON.parse(x) as StoredMessage)
        .catch(() => null),
    ),
  );
  return (msgs.filter(Boolean) as StoredMessage[]).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Is a key in the held folder past its thirty days? Its day is in its name; a key anywhere else never is. */
export function heldTooLong(key: string, now = Date.now()): boolean {
  const day = key.match(/^held\/(\d{4}-\d{2}-\d{2})-/)?.[1];
  return !!day && now - Date.parse(day) > (HELD_DAYS + 1) * 86_400_000;
}

/* ---------------- auth for Rye's inbox ---------------- */

export { makeInboxToken };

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

type Mail = {
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  attachments?: Array<{ filename: string; base64: string }>;
  /** the same email asked for twice (its answer was lost, or two servers look at once) is sent once */
  once?: string;
};

/** One email to Rye's own address. True once the mail service has taken it. */
async function mailRye(mail: Mail): Promise<boolean> {
  if (!ENV.resendApiKey) return false;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${ENV.resendApiKey}`, "Content-Type": "application/json", ...(mail.once ? { "Idempotency-Key": mail.once } : {}) },
    signal: AbortSignal.timeout(60_000),
    body: JSON.stringify({
      from: ENV.emailFrom,
      to: [ENV.ownerEmail],
      ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      ...(mail.attachments?.length ? { attachments: mail.attachments.map((a) => ({ filename: a.filename, content: a.base64 })) } : {}),
    }),
  });
  if (res.ok) return true;
  const said = await res.text().catch(() => "");
  // an email under this name has gone out already (the other 409 means that a first try is still on its way: not sent yet)
  if (mail.once && res.status === 409 && said.includes("invalid_idempotent_request")) return true;
  console.warn("[Quest] Resend rejected the email:", res.status, said);
  return false;
}

/**
 * The email about one message. It holds no key to the inbox (see inboxKey.ts): the button opens the inbox on a
 * device that is already signed in, and a new device asks for its own link there. Exported for its test.
 */
export function questMail(msg: StoredMessage, attached: boolean, held = 0): Mail {
  const listen = `${SITE}/inbox#${encodeURIComponent(msg.id)}`;
  const totalSecs = msg.clips.reduce((a, c) => a + c.seconds, 0);
  const alsoHeld = held ? `${held === 1 ? "One message is" : `${held} messages are`} held at the end of the inbox because ${held === 1 ? "it looks" : "they look"} like a robot's. Held messages are kept for ${HELD_DAYS} days.` : "";

  const blocks = msg.answers
    .map((a, i) => {
      const clip = a.clip !== undefined ? msg.clips.find((c) => c.n === a.clip) : undefined;
      return `
      <div style="margin:0 0 22px">
        <p style="margin:0 0 6px;font:600 13px/1.4 Arial,sans-serif;color:#7a5a1a;letter-spacing:.06em;text-transform:uppercase">Quest ${i + 1}</p>
        <p style="margin:0 0 8px;font:italic 17px/1.5 Georgia,serif;color:#2f3f24">${esc(a.prompt)}</p>
        ${clip ? `<p style="margin:0 0 6px;font:13px Arial,sans-serif;color:#555">Voice note ${attached ? "attached" : "waiting in your inbox"} (${fmtSecs(clip.seconds)})</p>` : ""}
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
      ${msg.link ? ` · <a href="${esc(msg.link)}">${esc(msg.link)}</a>` : msg.linkWords ? ` · ${esc(msg.linkWords)}` : ""}
      ${msg.clips.length ? ` · ${msg.clips.length} voice note${msg.clips.length === 1 ? "" : "s"}, ${fmtSecs(totalSecs)}` : ""}
    </p>
    <p style="margin:0 0 22px"><a href="${listen}" style="display:inline-block;background:#3e5c33;color:#fbf6ea;text-decoration:none;font:700 15px Arial,sans-serif;padding:12px 20px;border-radius:999px">Listen in your inbox</a></p>
    ${blocks}
    <p style="margin:18px 0 0;font:12px/1.5 Arial,sans-serif;color:#777">Reply to this email to answer ${esc(msg.name)} directly. On a new device the inbox asks you to sign in first.${alsoHeld ? `<br>${alsoHeld}` : ""}</p>
  </div>`;

  const text = [
    `${msg.name} chose: ${msg.pathLabel}`,
    `Email: ${msg.email}`,
    msg.place ? `From: ${msg.place}` : null,
    msg.link || msg.linkWords ? `Link: ${msg.link ?? msg.linkWords}` : null,
    `Listen: ${listen}`,
    "",
    ...msg.answers.map(
      (a, i) =>
        `Quest ${i + 1}: ${a.prompt}\n${a.transcript ? `Transcript: ${a.transcript}\n` : ""}${a.text ? `Typed: ${a.text}\n` : ""}`,
    ),
    alsoHeld || null,
  ]
    .filter((x) => x !== null)
    .join("\n");

  return {
    subject: `${msg.clips.length ? "[Voice] " : ""}${msg.name} chose ${msg.pathLabel.split(":")[0]}`,
    html,
    text,
    replyTo: msg.email,
    once: `${msg.id}-${attached ? "with" : "without"}-recordings`,
  };
}

/** The email with a sign-in link. Exported for its test. */
export function signInMail(key: string): Mail {
  const link = `${SITE}/inbox#key=${encodeURIComponent(key)}`;
  const note = "It works once, within a day. If you didn't ask for it, leave it be: nobody else has it.";
  return {
    subject: "Your sign-in link for the voice inbox",
    text: `Open your voice inbox: ${link}\n\n${note}`,
    html: `<div style="max-width:560px;margin:0 auto;padding:24px;background:#f8f2e3"><h1 style="margin:0 0 14px;font:500 26px/1.2 Georgia,serif;color:#24261d">Your voice inbox</h1><p style="margin:0 0 20px"><a href="${esc(link)}" style="display:inline-block;background:#2f5236;color:#f8f2e3;text-decoration:none;font:700 15px Arial,sans-serif;padding:13px 20px;border-radius:6px">Open my inbox</a></p><p style="margin:0;font:14px/1.6 Arial,sans-serif;color:#4a4a3c">${note}</p></div>`,
  };
}

/** The email that says somebody may be waiting in the held folder. It repeats nothing they wrote. Exported for its test. */
export function heldMail(count: number): Mail {
  const what = count === 1 ? "One message looks" : `${count} messages look`;
  const text = `${what} like a robot's, so ${count === 1 ? "it was" : "they were"} kept apart at the end of your inbox. If ${count === 1 ? "it's" : "one is"} from a person, that's where to find it. Held messages are kept for ${HELD_DAYS} days.`;
  return {
    subject: count === 1 ? "A message is held in the voice inbox" : `${count} messages are held in the voice inbox`,
    text: `${text}\n\n${SITE}/inbox`,
    html: `<div style="max-width:560px;margin:0 auto;padding:24px;background:#f8f2e3"><p style="margin:0 0 20px;font:16px/1.6 Arial,sans-serif;color:#24261d">${text}</p><p style="margin:0"><a href="${SITE}/inbox" style="display:inline-block;background:#2f5236;color:#f8f2e3;text-decoration:none;font:700 15px Arial,sans-serif;padding:13px 20px;border-radius:6px">Open the inbox</a></p></div>`,
  };
}

/**
 * How many of a day's emails may be about messages. The mail service takes a set number a day, and the link that opens the
 * inbox goes out through it too, so a flood of messages has to leave room. A stored message over the number waits for the
 * hourly round, which mails it once there is room again.
 */
const MESSAGE_MAILS_A_DAY = 60;
let mailed: number[] = [];
const roomToMail = () => (mailed = mailed.filter((at) => Date.now() - at < 86_400_000)).length < MESSAGE_MAILS_A_DAY;

/** Tell Rye about a message, with its recordings when they are small enough, and once more without them if that fails. */
async function emailRye(msg: StoredMessage, audio: Array<{ filename: string; base64: string }>): Promise<{ sent: boolean; withAudio: boolean }> {
  const bytes = msg.clips.reduce((n, c) => n + c.bytes, 0);
  const held = await heldCount();
  if (audio.length && bytes <= MAX_ATTACHED_BYTES) {
    const sent = await mailRye({ ...questMail(msg, true, held), attachments: audio }).catch((e) => {
      console.warn("[Quest] email with the recordings failed, trying without:", e);
      return false;
    });
    if (sent) {
      mailed.push(Date.now());
      return { sent, withAudio: true };
    }
  }
  const sent = await mailRye(questMail(msg, false, held));
  if (sent) mailed.push(Date.now());
  return { sent, withAudio: !audio.length };
}

/** how many messages wait in the held folder; none when the bucket won't say */
async function heldCount(): Promise<number> {
  if (!bucket()) return 0;
  return (await keysUnder("held/").catch(() => [])).filter((k) => k.endsWith("/meta.json")).length;
}

const RESEND_DAYS = 7;
/** Every hour: send the email of any message of the last week that hasn't had one, and clear what was held for more than thirty days. */
export async function tidyInbox(now = Date.now()) {
  if (!bucket()) return;
  for (let d = 0; d < RESEND_DAYS && ENV.resendApiKey; d++) {
    const day = new Date(Date.now() - d * 86_400_000).toISOString().slice(0, 10);
    for (const key of await keysUnder(`inbox/${day}-`)) {
      if (!key.endsWith("/meta.json")) continue;
      if (!roomToMail()) break;
      // one message that can't be read or sent never holds up the others
      try {
        const msg = JSON.parse(await getText(key)) as StoredMessage;
        // one just written may still be on its way through the first try
        if (msg.emailed || msg.heard || Date.now() - Date.parse(msg.createdAt) < 10 * 60_000) continue;
        if (!(await mailRye(questMail(msg, false)))) continue;
        mailed.push(Date.now());
        // read again: it may have been marked as heard meanwhile
        await put(key, JSON.stringify({ ...(JSON.parse(await getText(key)) as StoredMessage), emailed: true }, null, 2), "application/json");
      } catch (e) {
        console.warn(`[Inbox] ${key} skipped this hour:`, e);
      }
    }
  }
  const heldKeys = await keysUnder("held/");
  for (const key of heldKeys) if (heldTooLong(key)) await s3().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }));
  await tellOfHeld(heldKeys.filter((k) => k.endsWith("/meta.json") && !heldTooLong(k)), now);
}

/** Once a day at most, one email for the held messages no email has mentioned yet: a person's words never wait out their thirty days unseen. */
let toldAt = 0;
async function tellOfHeld(keys: string[], now: number) {
  if (!ENV.resendApiKey || now - toldAt < 20 * 3_600_000) return;
  const waiting: Array<{ key: string; msg: StoredMessage }> = [];
  for (const key of keys) {
    try {
      const msg = JSON.parse(await getText(key)) as StoredMessage;
      if (!msg.told) waiting.push({ key, msg });
    } catch (e) {
      console.warn(`[Inbox] ${key} skipped this hour:`, e);
    }
  }
  if (!waiting.length || !(await mailRye(heldMail(waiting.length)))) return;
  toldAt = now;
  for (const { key, msg } of waiting) await put(key, JSON.stringify({ ...msg, told: true }, null, 2), "application/json").catch(() => {});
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
    res.status(429).json({ error: "That's a lot of messages from one place in an hour. Every word is still here. Email me at rieki@pm.me and I'll read it there." });
    return;
  }
  next();
}

/**
 * The same letter twice: a phone lost its line before my answer came back, so the page could only say "I can't tell if that
 * reached me", and they sent it again. What came in the last day is known by a fingerprint of the whole letter (in memory,
 * never its words), and the second one gets the first one's answer. One changed word makes it a new letter.
 */
const LETTERS_KNOWN = 500;
const known = new Map<string, { at: number; id: Promise<string | null> }>();
const fingerprint = (i: QuestInput, words: string | undefined) => createHash("sha256").update(JSON.stringify([i.path, i.name, i.email, i.place, i.link, words, i.answers])).digest("base64");

/** a letter that was deleted is a new one when it comes again */
const forget = (id: string) => known.forEach((letter, print) => void letter.id.then((x) => x === id && known.delete(print)));

/* ---------------- routes ---------------- */

export function registerVoiceQuestRoutes(app: Express) {
  app.post("/api/quest", async (req: Request, res: Response) => {
    const parsed = questSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json(questErrorBody("Something in there didn't come through. Every word is still here. Check your email address and try again, or write to me at rieki@pm.me."));
      return;
    }
    const input = parsed.data;
    const hasContent = input.answers.some((a) => a.audio || a.text?.trim() || a.transcript?.trim());
    if (!hasContent) {
      res.status(400).json(questErrorBody("Answer at least one question, out loud or in writing."));
      return;
    }
    const words = linkWords(req.body?.link);

    const print = fingerprint(input, words);
    const first = known.get(print);
    const same = first && Date.now() - first.at < 86_400_000 ? await first.id : null;
    if (same) {
      res.json(questSuccessBody(same));
      return;
    }
    let settle: (id: string | null) => void = () => {};
    known.set(print, { at: Date.now(), id: new Promise((done) => (settle = done)) });
    if (known.size > LETTERS_KNOWN) known.delete(known.keys().next().value as string);
    let arrived: string | null = null;

    const now = new Date();
    const id = `${now.toISOString().slice(0, 10)}-${nanoid(10)}`;
    const path = input.path;
    const held = looksAutomatic(input);
    const folder: Folder = held ? "held" : "inbox";
    const clips: StoredClip[] = [];
    const attach: Array<{ filename: string; base64: string }> = [];
    let total = 0;
    // it has arrived once the bucket or the email holds all of it
    let stored = !!bucket();

    try {
      const answers: StoredMessage["answers"] = [];
      for (let i = 0; i < input.answers.length; i++) {
        const a = input.answers[i];
        let clipN: number | undefined;
        if (a.audio) {
          const mime = a.audio.mime.split(";")[0].trim().toLowerCase();
          if (!AUDIO_TYPES.includes(mime)) {
            res.status(400).json(questErrorBody("I can't open the kind of recording this browser makes. Write it to me instead, or send the recording to rieki@pm.me."));
            return;
          }
          const buf = Buffer.from(a.audio.base64, "base64");
          total += buf.length;
          if (buf.length > MAX_CLIP_BYTES || total > MAX_TOTAL_BYTES) {
            res.status(413).json(questErrorBody("The recordings are too big to send together. Make one of them shorter, or email it to me at rieki@pm.me."));
            return;
          }
          const ext = extFor(mime);
          const key = `${folder}/${id}/clip-${i + 1}.${ext}`;
          await put(key, buf, mime).catch((e) => {
            stored = false;
            console.error("[Quest] recording not stored:", e);
          });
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
        linkWords: words,
        answers,
        clips,
        ...(held ? { held } : {}),
      };
      if (stored)
        await put(metaKey(id, folder), JSON.stringify(msg, null, 2), "application/json").catch((e) => {
          stored = false;
          console.error("[Quest] message not stored:", e);
        });
      if (held) {
        if (!stored) throw new Error("a held message could not be stored");
        res.json(quietDropBody()); // kept apart: no email, no messaging links, and Rye finds it at the end of the inbox
        return;
      }

      const [mail] = await Promise.all([
        // (a message the bucket doesn't hold is always mailed: the email is then its only copy)
        stored && !roomToMail()
          ? { sent: false, withAudio: false }
          : emailRye(msg, attach).catch((e) => {
              console.error("[Quest] email failed:", e);
              return { sent: false, withAudio: false };
            }),
        createContactSubmission({
          name: msg.name,
          email: msg.email,
          inquiryType: QUEST_PATHS[path].inquiryType,
          website: msg.link ?? null,
          budget: null,
          message: inTable(msg),
          goals: msg.place ?? null,
        }).catch((e: { code?: string; name?: string; cause?: { code?: string } }) => console.error("[Quest] db mirror failed:", e.cause?.code ?? e.code ?? e.name)), // its code alone: the error itself repeats what the visitor wrote
      ]);
      if (!stored && !(mail.sent && mail.withAudio)) throw new Error("neither the bucket nor the email holds the whole message");
      if (stored && mail.sent) {
        msg.emailed = true;
        await put(metaKey(id), JSON.stringify(msg, null, 2), "application/json").catch(() => {});
      }
      arrived = id;
      res.json(questSuccessBody(id)); // a real, stored message: the only reply that carries WhatsApp and Signal
    } catch (e) {
      console.error("[Quest] store failed:", e);
      res.status(500).json(questErrorBody("Something broke on my side and I couldn't save your message. Every word is still here. Try again, or email me at rieki@pm.me."));
    } finally {
      settle(arrived);
      if (!arrived) known.delete(print); // what didn't arrive may be sent again
    }
  });

  const maySend = signInLimit();
  /** The locked page's button: a sign-in link to Rye's own address. The answer is the same for everyone. */
  app.post("/api/inbox/link", async (req: Request, res: Response) => {
    res.set("Cache-Control", "no-store").json({ ok: true });
    // only the inbox page itself may ask: another site's page can't have a visitor's browser press the button
    const from = req.headers["sec-fetch-site"];
    if (from && from !== "same-origin") return;
    const asker = req.ip || "?";
    if (!maySend(asker)) return void console.warn("[Inbox] a sign-in link was asked for again: enough have gone out, and the last ones still work");
    const sent = await mailRye(signInMail(await makeSignInKey())).catch((e) => void console.error("[Inbox] sign-in link not sent:", e));
    // a try that sent nothing doesn't count: while the mail service is down nobody uses up their tries
    if (!sent) maySend.giveBack(asker);
  });

  /** The page hands in the key from a sign-in link, once, and gets the cookie. */
  app.post("/api/inbox/enter", async (req: Request, res: Response) => {
    res.set("Cache-Control", "no-store");
    const cookie = await useSignInKey(req.body?.key);
    if (!cookie) {
      res.status(401).json({ error: "That link has run out, or it was used before." });
      return;
    }
    const secure = req.protocol === "https" || String(req.headers["x-forwarded-proto"] ?? "").includes("https");
    res.cookie(INBOX_COOKIE, cookie, {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: INBOX_DAYS * 24 * 60 * 60 * 1000,
    });
    res.json({ ok: true });
  });

  // the address earlier emails used: it opens the message it was about
  app.get("/inbox/enter", (req: Request, res: Response) => {
    const m = typeof req.query.m === "string" ? req.query.m.replace(/[^\w-]/g, "") : "";
    res.redirect(m ? `/inbox#${m}` : "/inbox");
  });

  app.get("/api/inbox", async (req: Request, res: Response) => {
    if (!(await requireInbox(req, res))) return;
    try {
      const [messages, held] = await Promise.all([readFolder("inbox"), readFolder("held")]);
      res.set("Cache-Control", "no-store");
      res.json({ messages, held });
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
      const msg = JSON.parse(await getText(metaKey(id)).catch(() => getText(metaKey(id, "held")))) as StoredMessage;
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
      if (res.destroyed) return void (out.Body as Readable).destroy(); // the listener left before it came
      pipeline(out.Body as Readable, res, () => {}); // closes the bucket's side too when the listener leaves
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

  /** For good: the recordings, the words, and the copy in the contact table. (The email about it is in Rye's own mail.) */
  app.delete("/api/inbox/:id", async (req: Request, res: Response) => {
    if (!(await requireInbox(req, res))) return;
    res.set("Cache-Control", "no-store");
    // a message's id begins with its day: no other folder that lives beside the messages can be named here
    const id = String(req.params.id).match(/^\d{4}-\d{2}-\d{2}-[\w-]+$/)?.[0];
    if (!id) return void res.status(404).json({ error: "not found" });
    try {
      let msg: StoredMessage | undefined;
      const gone: string[] = [];
      for (const folder of ["inbox", "held"] as const) {
        const keys = await keysUnder(`${folder}/${id}/`);
        if (!keys.length) continue;
        gone.push(...keys);
        msg ??= await getText(metaKey(id, folder)).then((x) => JSON.parse(x) as StoredMessage, () => undefined);
      }
      if (!gone.length) {
        res.status(404).json({ error: "not found" });
        return;
      }
      if (msg) await deleteContactSubmission(msg.email, inTable(msg));
      // the file the list is made from goes last: if something fails on the way, the message still stands there to be deleted again
      const last = (key: string) => Number(key.endsWith("/meta.json"));
      for (const key of gone.sort((a, b) => last(a) - last(b))) await s3().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }));
      forget(id);
      res.json({ ok: true });
    } catch (e) {
      console.error("[Inbox] delete failed:", (e as { name?: string }).name);
      res.status(500).json({ error: "Couldn't delete it." });
    }
  });

  setInterval(() => void tidyInbox().catch((e) => console.warn("[Inbox] the hourly tidying failed:", e)), 60 * 60_000).unref();
}
