/*
 * Sending the letter to /api/quest, and what I say when it doesn't get there.
 * The browser's own error words never reach the page.
 */

import type { PathId } from "./questData";
import type { AnswerValue, Draft } from "./draft";
import { quickAnswers } from "./quickBooking";

export const EMAIL_ME = "rieki@pm.me";

// the line was lost: the letter may have arrived and only its answer not (server/voiceQuest.ts keeps the same letter once)
const NO_SIGNAL = `I can't tell if that reached me. Every word is still here, so try again when you have signal, or email me at ${EMAIL_ME}.`;
const MY_SIDE = `Something broke on my side. Every word is still here. Try again, or email me at ${EMAIL_ME}.`;

const blobToBase64 = (b: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });

const clean = (s: string | undefined) => s?.trim() || undefined;

/**
 * How long the letter has been open, on this one clock: the server holds back what was sent within seconds of opening the
 * page, and a visitor's clock can be minutes off from its own. Nothing when the clock was set back meanwhile.
 */
export const openFor = (startedAt: number, now = Date.now()) => (now >= startedAt ? now - startedAt : undefined);

export type SendResult = { ok: true; whatsapp: string | null; signal: string | null } | { ok: false; error: string };

export async function sendLetter({
  path,
  prompts,
  answers: written,
  draft,
  quick,
  company,
}: {
  path: PathId;
  prompts: string[];
  /** the answers under those prompts */
  answers: AnswerValue[];
  draft: Draft;
  /** the booking form instead of the questions */
  quick: boolean;
  /** the honeypot: a person never sees it */
  company: string;
}): Promise<SendResult> {
  let res: Response;
  try {
    const answers = quick
      ? quickAnswers(draft.quick)
      : await Promise.all(
          prompts.map(async (prompt, i) => {
            const a = written[i] ?? {};
            return {
              prompt,
              text: clean(a.text),
              transcript: clean(a.transcript),
              audio: a.audio ? { mime: a.audio.mime, base64: await blobToBase64(a.audio.blob), seconds: a.audio.seconds } : undefined,
            };
          }),
        );
    res = await fetch("/api/quest", {
      method: "POST",
      // long enough for half an hour of voice on a slow line, and never forever
      signal: AbortSignal.timeout?.(10 * 60_000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        path,
        name: draft.who.name.trim(),
        email: draft.who.email.trim(),
        place: quick ? undefined : clean(draft.who.place),
        link: clean(draft.who.link),
        company,
        openMs: openFor(draft.startedAt),
        answers,
      }),
    });
  } catch {
    return { ok: false, error: NO_SIGNAL };
  }
  const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok || body?.ok !== true) {
    return { ok: false, error: typeof body?.error === "string" ? body.error : MY_SIDE };
  }
  const safe = (u: unknown) => (typeof u === "string" && u.startsWith("https://") ? u : null);
  return { ok: true, whatsapp: safe(body.whatsapp), signal: safe(body.signal) };
}
