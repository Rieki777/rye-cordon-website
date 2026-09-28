// Big-file mode: Telegram's own Bot API server, run next to the app in
// --local mode, lets the bot fetch files up to 2 GB instead of 20 MB.
import { GrammyError } from "grammy";
import { deleteState, getState, setState } from "./app-state.ts";
import type { Db } from "./db/client.ts";
import { errorText } from "./notify.ts";

/** The bot's numeric id: the part of its token before the colon. */
export function botIdOf(token: string): string {
  return token.split(":")[0] ?? "";
}

const cloudLogoutKey = (botId: string) => `telegram_cloud_logout:${botId}`;

/**
 * Big-file mode starts here. It first proves the local server accepts these
 * keys (getMe), and only then logs the bot out of api.telegram.org, because
 * Telegram only promises every update to one server at a time. The logout
 * happens once per bot and is recorded: any later call to the cloud server
 * would log the bot back in there and could swallow messages.
 */
export async function moveToLocalServer(
  db: Db,
  botId: string,
  getMe: () => Promise<unknown>,
  logOutOfCloud: () => Promise<true>,
): Promise<void> {
  try {
    await getMe();
  } catch (err) {
    const why = err instanceof GrammyError ? err.description : errorText(err);
    throw new Error(
      `Telegram's Bot API server won't run the bot: ${why}. Check DU_TELEGRAM_API_ID and DU_TELEGRAM_API_HASH against my.telegram.org, and DU_TELEGRAM_BOT_TOKEN.`,
    );
  }
  const key = cloudLogoutKey(botId);
  if (await getState(db, key)) return;
  try {
    await logOutOfCloud();
  } catch (err) {
    // An answer from Telegram (say, "already logged out") settles it. A network error doesn't.
    if (!(err instanceof GrammyError)) {
      console.warn(`Couldn't reach Telegram's cloud server to log the bot out; trying again next start. ${errorText(err)}`);
      return;
    }
    console.warn(`Telegram's cloud server answered the logout with: ${err.description}`);
  }
  await setState(db, key, new Date().toISOString());
}

/** Back on the cloud server: if big-file mode returns later, it must log out of the cloud again. */
export async function forgetCloudLogout(db: Db, botId: string): Promise<void> {
  await deleteState(db, cloudLogoutKey(botId));
}
