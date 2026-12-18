// Plain words for what Rye reads (QA and the steelman, 2026-11-19): a piece's
// problems as he would say them, never a Check code ("C06 h1/full: on screen
// 0.94 s"), LUFS, dBTP or "EDL v2". The technical text is kept as the detail
// the room shows behind its Details toggle; Telegram gets the plain line only.
import { platformLabel } from "./platforms.ts";

export type Plain = { text: string; detail: string };

/** What each Check rule (stations/12-direct/check.ts) means, as a sentence fragment. */
const CHECK: Record<string, string | ((where: string) => string)> = {
  "01": "a cut lands in the middle of a word",
  "02": "a cut leaves too much or too little room around the words",
  "03": "a sound fade is the wrong length",
  "04": "the cuts come too fast",
  "05": "a pause that makes the moment got shortened",
  "06": "a caption isn't on screen long enough to read",
  "07": "captions show up before the words are said",
  "08": "text runs outside the safe part of the screen",
  "09": "two graphics move at the same time",
  "10": "a sound or picture isn't cleared to use",
  "11": "the edit points at words that aren't in the footage",
  "12": (where) => `it's the wrong length${where ? ` for ${where}` : ""}`,
  "13": "a graphic doesn't fit the lane's style",
  "14": "the on-screen words name the joke",
  "15": "on-screen text has a long dash",
  "16": "a shot change lands badly",
  "17": "there's no hook in the first seconds",
  "18": "a part has no cleaned-up sound yet",
  "19": "a planned fill covers something it shouldn't",
  "20": "a platform's version is missing or doubled",
  "21": "two versions are nearly the same",
  "22": "a part isn't from the moments picked for this piece",
  "23": "the sound comes from the wrong take",
  "24": "the disclosure line is missing or changed",
  "25": "the end card is missing",
  "26": "a graphic covers a punchline",
};

const sentence = (s: string): string => {
  const t = s.trim().replace(/[.;:,\s]+$/, "");
  return t ? `${t.charAt(0).toUpperCase()}${t.slice(1)}.` : "";
};
const fragment = (s: string): string => {
  const t = s.trim().replace(/[.;:,\s]+$/, "");
  return t && /^[A-Z][a-z]/.test(t) && !/^(TikTok|YouTube|Instagram|Facebook|LinkedIn|Threads|Pinterest|Bluesky|Shorts|Reels)\b/.test(t) ? `${t.charAt(0).toLowerCase()}${t.slice(1)}` : t;
};

/** A platform name inside a Check error ("C12 tiktok: ..."), as Rye knows it. */
function whereOf(rest: string): string {
  const head = /^\s*([a-z_]+)\b/.exec(rest)?.[1] ?? "";
  return head && platformLabel(head) !== head ? platformLabel(head) : "";
}

/** "a caption isn't on screen long enough to read", or null when it isn't a Check error. */
function checkFragment(error: string): string | null {
  const m = /^\s*C(\d\d)\b:?\s*(.*)$/s.exec(error);
  if (!m) return null;
  const rule = CHECK[m[1]!];
  if (rule === undefined) return fragment(m[2]!.replace(/^[^:]*:\s*/, "") || m[2]!);
  return typeof rule === "function" ? rule(whereOf(m[2]!)) : rule;
}

/** One Check error as a sentence: "A caption isn't on screen long enough to read." */
export function plainCheckError(error: string): string {
  return sentence(checkFragment(error) ?? error);
}

/** "0:04" for 4 seconds, "1:02" for 62.1. */
const clock = (sec: number): string => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
const secs = (s: string): string => {
  const n = Number(s);
  return `${Number.isFinite(n) ? Math.round(n * 10) / 10 : s} seconds`;
};

/** One QC flag (stations/15-qc), as a fragment: what Rye would hear or see. */
function qcFragment(flag: string): string {
  const f = flag.trim();
  let m: RegExpExecArray | null;
  if ((m = /loudness (-?[\d.]+|-inf) LUFS, (?:the target is|over) (-?[\d.]+)/.exec(f))) {
    return m[1] === "-inf" || Number(m[1]) < Number(m[2]) ? "it's too quiet" : "it's too loud";
  }
  if (/^no loudness measurement/.test(f)) return "there's no sound";
  if (/^true peak/.test(f)) return "the sound clips at its loudest moments";
  if ((m = /^black for ([\d.]+) s at ([\d.]+) s/.exec(f))) return `the screen goes black for ${secs(m[1]!)} at ${clock(Number(m[2]))}`;
  if ((m = /^the picture is frozen for ([\d.]+) s at ([\d.]+) s/.exec(f))) return `the picture freezes for ${secs(m[1]!)} at ${clock(Number(m[2]))}`;
  if ((m = /^([\d.]+) s of dead air at ([\d.]+) s/.exec(f))) return `${secs(m[1]!)} of silence at ${clock(Number(m[2]))}`;
  if (/opens on a frozen frame/.test(f)) return "a clip opens on a frozen frame";
  if (/flicker/.test(f)) return "the picture flickers";
  if (/cuts measured/.test(f)) return "the cuts in the video don't match the edit";
  if (/^face brightness/.test(f)) return "the face's brightness jumps between cuts";
  if (/sits outside the safe zone/.test(f)) return "text runs outside the safe part of the screen";
  if (/covers a face/.test(f)) return "a graphic covers a face";
  if (/^the end card shows/.test(f)) return "the end card is too short to read";
  if (/would cover on-screen talking/.test(f)) return "a planned fill would cover someone talking";
  if (/^the sound is \d+ ms (late|early)/.test(f)) return "the sound is out of sync with the picture";
  if (/sounds worse than its source/.test(f)) return "the cleaned-up voice sounds worse than the original";
  if (/failed to render/.test(f)) return "failed to render";
  if (/is still rendering/.test(f)) return "is still rendering";
  if (/not through QC yet/.test(f)) return "hasn't been checked yet";
  if (/LUFS/.test(f)) return "the loudness is off";
  if (/dBTP/.test(f)) return "the sound clips at its loudest moments";
  return fragment(f.replace(/\bEDL v(\d+)\b/g, "version $1 of the edit"));
}

/** One QC flag as a sentence: "It's too loud." A variant's flag says it is one platform's version. */
export function plainQcFlag(flag: string): string {
  const variant = /^Variant(?::|\s+\S+)\s*/.exec(flag);
  const master = /^The master\s+/.exec(flag);
  const rest = variant ? flag.slice(variant[0].length) : master ? flag.slice(master[0].length) : flag;
  const what = qcFragment(variant && !/^Variant:/.test(flag) ? flag.replace(/^Variant\s+\S+\s*/, "") : rest);
  if (/^(failed to render|is still rendering|hasn't been checked yet)$/.test(what)) {
    return sentence(`${variant ? "one platform's version" : "the video"} ${what}`);
  }
  return sentence(variant ? `one platform's version: ${what}` : what);
}

/** Errors joined by "; ": a list of Check errors splits only before each code, since one error can hold a "; " of its own. */
const splitErrors = (s: string): string[] => s.split(/C\d\d\b/.test(s) ? /;\s+(?=C\d\d\b)/ : /;\s+/);

/** Free text with any Check codes, LUFS, dBTP and "EDL vN" put in plain words. Parts split on "; ". */
export function plainText(text: string): string {
  const head = /^([^:;]*?(?:failed|didn't pass)[^:;]*):\s*(.*)$/s.exec(text);
  const [lead, body] = head && /C\d\d\b/.test(head[2]!) ? [head[1]!, head[2]!] : ["", text];
  const parts = splitErrors(body)
    .map((p) => checkFragment(p) ?? p)
    .map((p) => p.replace(/\bEDL v(\d+)\b/g, "version $1 of the edit").replace(/\bEDL\b/g, "edit"))
    .map((p) => (/LUFS|dBTP/.test(p) ? qcFragment(p) : p));
  const joined = parts.map((p, i) => (i === 0 && !lead ? p : fragment(p))).join("; ");
  return sentence(lead ? `${lead}: ${joined}` : joined);
}

/** A notice the room shows in place of media (stations/14-render/review-source.ts), in plain words, with its own text as the detail. */
export function plainNotice(notice: string): Plain {
  let m: RegExpExecArray | null;
  let text: string;
  if ((m = /^This edit failed Check, so it wasn't rendered:\s*(.*)$/s.exec(notice))) {
    const why = splitErrors(m[1]!)
      .map((e) => checkFragment(e) ?? fragment(e))
      .filter(Boolean);
    text = `The edit didn't pass its checks${why.length ? `: ${[...new Set(why)].join("; ")}` : ""}.`;
  } else if ((m = /^EDL v(\d+) can't be read/.exec(notice))) text = `The edit for version ${m[1]} can't be read.`;
  else if (/^Not rendered yet/.test(notice)) text = "There's no video yet.";
  else if (/^The master failed to render/.test(notice)) text = "The video failed to render.";
  else if (/^The master is still rendering/.test(notice)) text = "The video is still rendering.";
  else if ((m = /^(.+?) failed to render/.exec(notice))) text = `The ${m[1]} version failed to render.`;
  else text = plainText(notice);
  return { text, detail: notice };
}

/** True when a notice says the edit never passed Check (so a Redo, not a retry, is what fixes it). */
export const isCheckFailure = (notice: string): boolean => /^This edit failed Check/.test(notice);
