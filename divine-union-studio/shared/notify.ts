import type { Db } from "./db/client.ts";
import type { Messenger } from "./messenger.ts";
import { keep, sendOrKeep } from "./outbox.ts";
import { getUpload } from "./repo.ts";
import { failUpload, type Stage } from "./status.ts";

/** How each stage reads in a message. */
export const STAGE_LABEL: Record<Stage, string> = {
  capture: "download",
  transcribe: "transcription",
  story_brain: "story brain",
  cut: "cut",
};

export function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Marks the upload failed and tells Rye. Returns false, and sends nothing,
 * when the upload had already moved on (briefed) or been killed; the caller
 * decides what that deserves. M10: the status moves first, so the line must
 * not be lost: a send Telegram refuses is kept in the outbox and sent again.
 */
export async function failLoudly(
  deps: { db: Db; messenger: Messenger },
  sourceId: string,
  stage: Stage,
  err: unknown,
): Promise<boolean> {
  const message = errorText(err);
  const moved = await failUpload(deps.db, sourceId, stage, message);
  if (!moved) return false;
  const { seq } = await getUpload(deps.db, sourceId);
  await sendOrKeep(deps, `Failed: #${seq} at ${STAGE_LABEL[stage]} (${sourceId}).\n${message.slice(0, 300)}\n/retry ${seq}`);
  return true;
}

/**
 * For failures with no upload attached. A repeat of the same key stays quiet
 * for muteMs. M10: a key is muted only once its message is safe: sent, or
 * (with a database) kept in the outbox to send again. Without a database a
 * failed send throws and leaves the key unmuted, so the next alert tries again.
 */
export class Alerter {
  private readonly messenger: Messenger;
  private readonly db: Db | null;
  private readonly last = new Map<string, number>();

  constructor(messenger: Messenger, db: Db | null = null) {
    this.messenger = messenger;
    this.db = db;
  }

  async alert(key: string, text: string, muteMs = 3_600_000, now = Date.now()): Promise<void> {
    const prev = this.last.get(key);
    if (prev !== undefined && now - prev < muteMs) return;
    try {
      await this.messenger.send(text);
    } catch (err) {
      if (!this.db) throw err;
      await keep(this.db, text, err, new Date(now));
    }
    this.last.set(key, now);
  }
}
