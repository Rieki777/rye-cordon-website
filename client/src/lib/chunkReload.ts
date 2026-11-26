/*
 * Each page's code loads on demand. After a deploy the old files are gone,
 * and on a dropped connection they never arrive, so a tab that was open
 * before can fail when it moves to a new page. When that happens the fix is
 * a fresh load of the page, once: never in a loop.
 */

const KEY = "mpe-chunk-reload";
const WINDOW_MS = 30_000;

/** An error from a page's code failing to load (Chrome, Safari, Firefox and Vite word it differently). */
export function isChunkLoadError(err: unknown): boolean {
  const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err ?? "");
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS|ChunkLoadError|Loading chunk \S+ failed/i.test(msg);
}

/**
 * Whether to reload now: only if the last automatic reload was more than
 * 30 seconds ago (or never). Records this one. Storage that throws means no
 * automatic reload, so a blocked store can never loop.
 */
export function shouldAutoReload(store: Pick<Storage, "getItem" | "setItem"> | undefined, now = Date.now()): boolean {
  if (!store) return false;
  try {
    const last = Number(store.getItem(KEY) || 0);
    if (now - last < WINDOW_MS) return false;
    store.setItem(KEY, String(now));
    return true;
  } catch {
    return false;
  }
}

/** sessionStorage if the browser lets us have it. */
export function sessionStore(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.sessionStorage;
  } catch {
    return undefined;
  }
}
