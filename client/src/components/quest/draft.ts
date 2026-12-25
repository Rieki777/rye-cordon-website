/*
 * The letter someone is writing to me, kept safe until it is sent. It lives
 * outside the page, so the phone's Back, another character or a look around
 * the site never costs a word. The words are also kept in this tab's session
 * storage, so a reload brings them back. A recording can't be stored there:
 * it stays in memory, and the browser asks before the tab closes on it.
 */

import { useSyncExternalStore } from "react";
import { characters, isPathId, type PathId } from "./questData";
import { EMPTY_QUICK, quickNote, type QuickBooking } from "./quickBooking";

export interface Recording {
  blob: Blob;
  url: string;
  mime: string;
  seconds: number;
}

export interface AnswerValue {
  audio?: Recording;
  transcript?: string;
  text?: string;
  /** there was a recording here before the page was reloaded */
  lost?: boolean;
}

export interface Who {
  name: string;
  email: string;
  place: string;
  link: string;
}

export interface Draft {
  who: Who;
  /** each character keeps its own answers */
  answers: Partial<Record<PathId, AnswerValue[]>>;
  /** my first question to a Crewmate names the role they came from, so its answer is kept by role and never lands under another */
  asked: Record<string, AnswerValue>;
  quick: QuickBooking;
  /** the short booking form's words, as they were last copied into the Storyteller's first answer */
  carried: string;
  /** the browser may write the words down as they talk (some browsers send the sound to their maker for it) */
  along: boolean;
  startedAt: number;
}

/** what the thank-you remembers after a reload. Never the messaging links: those come once, in the server's answer. */
export interface Sent {
  path: PathId;
  email: string;
  quick: boolean;
}

export const DRAFT_KEY = "mpe-letter";
const SENT_KEY = "mpe-letter-sent";

/* the same limits as server/voiceQuest.ts, so nothing is refused at the last step */
export const LIMITS = { name: 200, email: 320, place: 200, link: 500, text: 8000, transcript: 20000 } as const;

/** the same check as the server's (zod's), so an address that passes here passes there */
const EMAIL = /^(?:[A-Za-z0-9_'+-]+\.)*[A-Za-z0-9_'+-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/;

/** what to say about an address, or null when it's fine */
export function emailTrouble(raw: string): string | null {
  const email = raw.trim();
  if (EMAIL.test(email) && email.length <= LIMITS.email) return null;
  if (/[^\x20-\x7e]/.test(email)) return "Check the address: it has a letter in it that email can't carry";
  return "Add the full email, like name@gmail.com";
}

export const whoIsFine = (w: Who) => w.name.trim().length > 0 && emailTrouble(w.email) === null;
export const hasWords = (a: AnswerValue | undefined) => Boolean(a?.text?.trim() || a?.transcript?.trim());
export const isAnswered = (a: AnswerValue | undefined) => Boolean(a?.audio) || hasWords(a);

const fresh = (): Draft => ({ who: { name: "", email: "", place: "", link: "" }, answers: {}, asked: {}, quick: { ...EMPTY_QUICK }, carried: "", along: true, startedAt: Date.now() });

/** the answers under the questions on the page. role: the one they're asking about, on the Crewmate's page. */
export function answersOf(d: Draft, path: PathId, role: string | null): AnswerValue[] {
  const list = d.answers[path] ?? [];
  return path === "crew" && role ? [d.asked[role] ?? {}, ...list.slice(1)] : list;
}
const everyAnswer = (d: Draft) => [...Object.values(d.answers).flat(), ...Object.values(d.asked)];

const str = (v: unknown) => (typeof v === "string" ? v : "");

const readAnswer = (x: unknown): AnswerValue => {
  const a = (x ?? {}) as Record<string, unknown>;
  return { text: str(a.text) || undefined, transcript: str(a.transcript) || undefined, lost: a.lost === true || undefined };
};
const storeAnswer = (a: AnswerValue): AnswerValue => ({ text: a.text, transcript: a.transcript, lost: Boolean(a.audio) || a.lost || undefined });

/** a stored letter back into a draft. Junk, or an older shape, reads as empty. */
export function parseDraft(raw: string | null): Draft {
  const out = fresh();
  let v: unknown;
  try {
    v = JSON.parse(raw ?? "null");
  } catch {
    return out;
  }
  if (!v || typeof v !== "object") return out;
  const d = v as Partial<Record<keyof Draft, unknown>>;
  const who = (d.who ?? {}) as Record<string, unknown>;
  for (const k of Object.keys(out.who) as Array<keyof Who>) out.who[k] = str(who[k]);
  const quick = (d.quick ?? {}) as Record<string, unknown>;
  for (const k of Object.keys(out.quick) as Array<keyof QuickBooking>) out.quick[k] = str(quick[k]);
  if (typeof d.startedAt === "number" && d.startedAt < out.startedAt) out.startedAt = d.startedAt;
  for (const [path, list] of Object.entries((d.answers ?? {}) as Record<string, unknown>)) {
    if (!isPathId(path) || !Array.isArray(list)) continue;
    out.answers[path] = list.slice(0, 4).map(readAnswer);
  }
  for (const [role, a] of Object.entries((d.asked ?? {}) as Record<string, unknown>)) out.asked[role] = readAnswer(a);
  out.carried = str(d.carried);
  out.along = d.along !== false; // a "no" holds for as long as the letter does
  return out;
}

/** the part of a draft that can be stored: every word, and a note where a recording was */
export function storeDraft(d: Draft): string {
  const answers: Draft["answers"] = {};
  for (const c of characters) {
    const list = d.answers[c.id];
    if (list) answers[c.id] = list.map(storeAnswer);
  }
  const asked = Object.fromEntries(Object.entries(d.asked).map(([role, a]) => [role, storeAnswer(a)]));
  return JSON.stringify({ ...d, answers, asked });
}

const storage = () => {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null; // storage blocked: the letter is kept for as long as the page is open
  }
};

let draft: Draft | null = null;
const readers = new Set<() => void>();

export function getDraft(): Draft {
  return (draft ??= parseDraft(storage()?.getItem(DRAFT_KEY) ?? null));
}

/* closing the tab on a recording that hasn't been sent: the browser asks first. My email address opens the mail app and the
   page stays, but a browser calls that leaving too, so it is let through. */
let recording = false;
let guarded = false;
let toMail = 0;
if (typeof window !== "undefined") window.addEventListener("click", (e) => e.target instanceof Element && e.target.closest('a[href^="mailto:"]') && (toMail = Date.now()), true);
const ask = (e: BeforeUnloadEvent) => {
  if (Date.now() - toMail < 1000) return;
  e.preventDefault();
  e.returnValue = "";
};
function guard() {
  const unsent = recording || everyAnswer(getDraft()).some((a) => a.audio);
  if (typeof window === "undefined" || unsent === guarded) return;
  guarded = unsent;
  if (unsent) window.addEventListener("beforeunload", ask);
  else window.removeEventListener("beforeunload", ask);
}
/** the microphone is on, so there is something to lose already */
export function setRecordingNow(on: boolean) {
  recording = on;
  guard();
}

function put(next: Draft, store = true) {
  draft = next;
  try {
    if (store) storage()?.setItem(DRAFT_KEY, storeDraft(next));
    else storage()?.removeItem(DRAFT_KEY);
  } catch {
    /* full or blocked: kept in memory */
  }
  guard();
  readers.forEach((fn) => fn());
}

export const setWho = (part: Partial<Who>) => put({ ...getDraft(), who: { ...getDraft().who, ...part } });
export const setAlong = (along: boolean) => put({ ...getDraft(), along });
export const setQuick = (part: Partial<QuickBooking>) => put({ ...getDraft(), quick: { ...getDraft().quick, ...part } });

const release = (a: AnswerValue | undefined) => a?.audio && URL.revokeObjectURL(a.audio.url);

export function setAnswer(path: PathId, i: number, change: (a: AnswerValue) => AnswerValue, role: string | null = null) {
  const d = getDraft();
  const changed = (was: AnswerValue) => {
    const now = change(was);
    if (was.audio?.url !== now.audio?.url) release(was);
    return now;
  };
  if (path === "crew" && role && i === 0) return put({ ...d, asked: { ...d.asked, [role]: changed(d.asked[role] ?? {}) } });
  const list = [...(d.answers[path] ?? [])];
  while (list.length <= i) list.push({});
  list[i] = changed(list[i]);
  put({ ...d, answers: { ...d.answers, [path]: list } });
}

/** a line that came with the link (a talk, a score from the trail) goes on top of what is already written, once */
export function withNote(text: string | undefined, note: string): string {
  const old = text?.trim() ?? "";
  if (!old) return note;
  return old.includes(note.trim()) ? (text as string) : `${note.trimEnd()}\n\n${old}`;
}

/** from the short booking form to talking: what is filled in comes along, into the first answer. A second time it is brought up to date. */
export function carryQuick() {
  const said = quickNote(getDraft().quick);
  const was = getDraft().carried;
  if (said === was) return;
  setAnswer("stage", 0, (a) => ({ ...a, text: was && a.text?.includes(was) ? a.text.replace(was, () => said) : withNote(a.text, said) }));
  put({ ...getDraft(), carried: said });
}

/** something was said or written on the Storyteller's other page that isn't in the short booking form: sending the form alone would leave it behind */
export const besideTheForm = (d: Draft) =>
  answersOf(d, "stage", null).some((a, i) => Boolean(a.audio) || hasWords({ transcript: a.transcript, text: i === 0 && d.carried ? a.text?.replace(d.carried, "") : a.text }));

/** it has been sent: that part of the letter is empty again. What was written to another character, or about another role, stays. */
export function clearSent(path: PathId, quick: boolean, role: string | null = null) {
  const d = getDraft();
  const next: Draft = { ...d, answers: { ...d.answers }, asked: { ...d.asked } };
  const list = next.answers[path] ?? [];
  if (quick) {
    // a copy of the form's words may be waiting in the voice version: they have been sent too
    if (d.carried && list[0]?.text) next.answers[path] = [{ ...list[0], text: list[0].text.replace(d.carried, "").trim() }, ...list.slice(1)];
  } else {
    delete next.answers[path];
    if (path === "crew" && role) {
      release(next.asked[role]);
      delete next.asked[role];
      list.slice(1).forEach(release);
      if (isAnswered(list[0])) next.answers.crew = [list[0]];
    } else list.forEach(release);
  }
  if (path === "stage") {
    next.quick = { ...EMPTY_QUICK };
    next.carried = "";
    next.who = { ...d.who, link: "" }; // it was the event's link
  }
  put(next, everyAnswer(next).some(isAnswered) || Object.values(next.quick).some((v) => v.trim()) || !next.along);
}

export function useDraft(): Draft {
  return useSyncExternalStore((fn) => {
    readers.add(fn);
    return () => readers.delete(fn);
  }, getDraft);
}

let sentNow: Sent | null = null; // where the browser keeps nothing for a site, the thank-you still has to know
export function rememberSent(s: Sent) {
  sentNow = s;
  try {
    storage()?.setItem(SENT_KEY, JSON.stringify(s));
  } catch {
    /* blocked: it is remembered until the page closes */
  }
}

/** WhatsApp and Signal, from the server's answer to a stored message. In memory only: never in storage, never in the code. */
export interface ChatLinks {
  whatsapp: string | null;
  signal: string | null;
}
let chat: ChatLinks = { whatsapp: null, signal: null };
export const rememberChat = (links: ChatLinks) => {
  chat = links;
};
export const chatLinks = () => chat;

export function lastSent(): Sent | null {
  if (sentNow) return sentNow;
  try {
    const s = JSON.parse(storage()?.getItem(SENT_KEY) ?? "null") as Partial<Sent> | null;
    return s && isPathId(s.path) ? { path: s.path, email: str(s.email), quick: s.quick === true } : null;
  } catch {
    return null;
  }
}
