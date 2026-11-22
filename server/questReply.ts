/*
 * What /api/quest answers with. Kept pure so the messaging gating is testable:
 * Rye's WhatsApp and Signal links only go out once a real person has passed
 * the checks and their message is saved. They never ship in the client bundle.
 */

export const DEFAULT_WHATSAPP_URL = "https://wa.me/13853703537";
export const DEFAULT_SIGNAL_URL = "https://signal.me/#p/+13853703537";
export const MIN_FILL_MS = 4000;

/** Set WHATSAPP_URL to override, or to an empty string to turn the button off. */
export function whatsappUrl(env: NodeJS.ProcessEnv = process.env): string {
  return env.WHATSAPP_URL ?? DEFAULT_WHATSAPP_URL;
}

/** Set SIGNAL_URL to override, or to an empty string to turn the button off. */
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
