/*
 * What /api/quest answers with. Kept pure so the WhatsApp gating is testable:
 * Rye's WhatsApp link only goes out once a real person has passed the checks
 * and their message is saved. It never ships in the client bundle.
 */

export const DEFAULT_WHATSAPP_URL = "https://wa.me/13853703537";
export const MIN_FILL_MS = 4000;

/** Set WHATSAPP_URL to override, or to an empty string to turn the button off. */
export function whatsappUrl(env: NodeJS.ProcessEnv = process.env): string {
  return env.WHATSAPP_URL ?? DEFAULT_WHATSAPP_URL;
}

/** A form sent faster than a person could fill it in. */
export function isTooFast(startedAt: number | undefined, now = Date.now()): boolean {
  return startedAt !== undefined && now - startedAt < MIN_FILL_MS;
}

/** The reply to a submission that was stored: the only one that carries WhatsApp. */
export function questSuccessBody(id: string, env: NodeJS.ProcessEnv = process.env) {
  const whatsapp = whatsappUrl(env);
  return whatsapp ? { ok: true as const, id, whatsapp } : { ok: true as const, id };
}

/** The reply to a bot we quietly drop. It looks like success and carries nothing. */
export function quietDropBody() {
  return { ok: true as const, id: "x" };
}
