// The R2 lifecycle rules as the code knows them (H6). scripts/setup-r2.ps1 sets
// them on the bucket; docs/plans/m1-drop-and-uplevel.md section 2.9 has the
// table. Anything the database points at for longer than its prefix lives
// belongs under a prefix with no delete: mezz/, audio/, final/, packages/,
// orders/, backups/.
//
// What deletes, and after how long:
//   review/    60 days   proxies, posters, sprites, contact sheets (the room's media)
//   enhanced/  90 days   enhanced picture and voice windows (render treats one
//                        older than ENHANCED_STALE_DAYS as gone and makes it again)
//   raw/ inbox/ proxy/  180 days
//   checkpoints/ 60 days  finished Claude runs kept for reuse (checkpoints/claude/<key>.json,
//                        shared/agent.ts): losing one only means a rare second payment
// Kept with no rule: transcripts/ (transcripts/calls/<key>.json, Deepgram's raw
// answers, are kept as long as audio/), orders/, mezz/, audio/, backups/.
export const EXPIRE_DAYS: Readonly<Record<string, number>> = {
  "review/": 60,
  "checkpoints/": 60,
  "enhanced/": 90,
  "raw/": 180,
  "inbox/": 180,
  "proxy/": 180,
};

/** An enhanced window this old is treated as expired and made again: 5 days inside enhanced/'s 90. */
export const ENHANCED_STALE_DAYS = 85;

/** How long R2 keeps an object under this key, or null when no rule deletes it. */
export function expiryDaysOf(key: string): number | null {
  for (const [prefix, days] of Object.entries(EXPIRE_DAYS)) if (key.startsWith(prefix)) return days;
  return null;
}

/** What Rye reads where a deleted object's player or file would be. */
export function expiredText(key: string): string {
  const days = expiryDaysOf(key);
  return days === null
    ? "This media is missing from storage. Redo re-renders it."
    : `This media expired under the storage rules (${days} days). Redo re-renders it.`;
}

/** A stored file a station needed is gone (deleted under the storage rules, or never written). */
export class MediaExpired extends Error {
  readonly key: string;
  constructor(key: string) {
    super(expiredText(key));
    this.name = "MediaExpired";
    this.key = key;
  }
}

/** R2 (S3) says the object isn't there: NoSuchKey on a GET, NotFound or 404 on a HEAD. */
export function isNoSuchKey(err: unknown): boolean {
  const e = err as { name?: string; Code?: string; $metadata?: { httpStatusCode?: number }; message?: string } | null;
  if (!e) return false;
  if (e.name === "NoSuchKey" || e.Code === "NoSuchKey" || e.name === "NotFound" || e.$metadata?.httpStatusCode === 404) return true;
  return typeof e.message === "string" && mentionsNoSuchKey(e.message);
}

/** An error's text says a stored file wasn't there. */
export const mentionsNoSuchKey = (text: string): boolean =>
  /NoSuchKey|The specified key does not exist|MemoryBlobStore: no object/i.test(text);

/** The dead-job alert's plain words for a missing stored file. */
export const NO_SUCH_KEY_PLAIN =
  "a file it needs is gone from storage (R2 deletes review/ after 60 days, enhanced/ after 90, raw/ after 180); Redo or /retry makes it again";
