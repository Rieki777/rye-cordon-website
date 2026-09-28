import type { Db } from "./db/client.ts";
import type { Messenger } from "./messenger.ts";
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
 * decides what that deserves.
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
  await deps.messenger.send(`Failed: #${seq} at ${STAGE_LABEL[stage]} (${sourceId}).\n${message.slice(0, 300)}\n/retry ${seq}`);
  return true;
}

/** For failures with no upload attached. A repeat of the same key stays quiet for muteMs. */
export class Alerter {
  private readonly messenger: Messenger;
  private readonly last = new Map<string, number>();

  constructor(messenger: Messenger) {
    this.messenger = messenger;
  }

  async alert(key: string, text: string, muteMs = 3_600_000, now = Date.now()): Promise<void> {
    const prev = this.last.get(key);
    if (prev !== undefined && now - prev < muteMs) return;
    this.last.set(key, now);
    await this.messenger.send(text);
  }
}
