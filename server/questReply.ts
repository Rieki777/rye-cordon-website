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

/** A form sent faster than a person could fill it in. */
export function isTooFast(startedAt: number | undefined, now = Date.now()): boolean {
  return startedAt !== undefined && now - startedAt < MIN_FILL_MS;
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

/** The reply to a bot we quietly drop. It looks like success and carries nothing. */
export function quietDropBody() {
  return { ok: true as const, id: "x" };
}

/** Every error reply: a message for the visitor and nothing else. */
export function questErrorBody(error: string) {
  return { error };
}
