/*
 * Each page's code loads on demand. After a deploy the old files are gone,
 * and on a dropped connection they never arrive, so a tab that was open
 * before can fail when it moves to a new page. When that happens the fix is
 * a fresh load of the page, once: never in a loop.
 */

const KEY = "mpe-chunk-reload";
const WINDOW_MS = 30_000;

/**
 * Code and its stylesheets, asked for once and shared by everyone who asks. The build's own loader goes after a stylesheet
 * only the first time: asked again while the sheet is still on its way, or after it was lost, it hands over the page
 * without its styles. So whoever asks second waits with the first, and a lost stylesheet stays a failure, which opens the
 * page with a fresh load. Lost code is simply asked for again.
 */
export function askOnce<T>(load: () => Promise<T>): () => Promise<T> {
  let asked: Promise<T> | undefined;
  return () =>
    (asked ??= load().catch((err: unknown) => {
      if (!/preload CSS/i.test(String(err))) asked = undefined;
      throw err;
    }));
}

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
