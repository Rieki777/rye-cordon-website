/*
 * What /api/quest answers with. Kept pure so the messaging gating is testable:
 * Rye's WhatsApp and Signal links only go out once a real person has passed
 * the checks and their message is saved. They never ship in the client bundle.
 */

export const DEFAULT_WHATSAPP_URL = "";
export const DEFAULT_SIGNAL_URL = "";
export const MIN_FILL_MS = 4000;

/** Rye's WhatsApp link lives only in the WHATSAPP_URL setting on the server, never in this code. Unset or empty: no button. */
export function whatsappUrl(env: NodeJS.ProcessEnv = process.env): string {
  return env.WHATSAPP_URL ?? DEFAULT_WHATSAPP_URL;
}

/** Rye's Signal link lives only in the SIGNAL_URL setting on the server, never in this code. Unset or empty: no button. */
export function signalUrl(env: NodeJS.ProcessEnv = process.env): string {
  return env.SIGNAL_URL ?? DEFAULT_SIGNAL_URL;
}

/** Sent faster than a person could fill it in, by the server's clock and the time the form says it opened. */
export function isTooFast(startedAt: number | undefined, now = Date.now()): boolean {
  // a start in the future is a visitor's clock that runs ahead of ours
  return startedAt !== undefined && now >= startedAt && now - startedAt < MIN_FILL_MS;
}

/** Does it look like a robot's? The form says how long it was open; an older copy of it only says when it opened. */
export function looksAutomatic(form: { openMs?: number; startedAt?: number }, now = Date.now()): boolean {
  return form.openMs !== undefined ? form.openMs < MIN_FILL_MS : isTooFast(form.startedAt, now);
}

/** The reply to a submission that was stored: the only one that carries the messaging links. */
export function questSuccessBody(id: string, env: NodeJS.ProcessEnv = process.env) {
  const whatsapp = whatsappUrl(env);
  const signal = signalUrl(env);
  return {
    ok: true as const,
    id,
    ...(whatsapp ? { whatsapp } : {}),
    ...(signal ? { signal } : {}),
  };
}

/** The reply to a message held as a possible robot's. It looks like success and carries no messaging links. */
export function quietDropBody() {
  return { ok: true as const, id: "x" };
}

/** Every error reply: a message for the visitor and nothing else. */
export function questErrorBody(error: string) {
  return { error };
}
