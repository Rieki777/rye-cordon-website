/*
 * Each page's code loads on demand. After a deploy the old files are gone,
 * and on a dropped connection they never arrive, so a tab that was open
 * before can fail when it moves to a new page. When that happens the fix is
 * a fresh load of the page, once: never in a loop, and never on a dead line.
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

// the browser keeps a note of 250 arrived files, and siteAnswers reads those notes: a long visit has more
if (typeof performance !== "undefined") performance.setResourceTimingBufferSize?.(2000);

/**
 * Whether the site answers. A phone in a dead spot often still says that it is online, and a reload there would put the
 * browser's own error page in place of everything that is open. The scripts that were lost are asked for anew on the way:
 * Safari remembers a script whose preload failed, reload or not, until it is fetched like this.
 */
async function siteAnswers(): Promise<boolean> {
  const ask = (url: string) =>
    fetch(url, { cache: "reload", signal: AbortSignal.timeout?.(15_000) })
      .then(async (r) => (await r.arrayBuffer(), r.ok))
      .catch(() => false);
  // a lost file has a note with the status 0 (Chrome, Firefox) or none at all (Safari, whose note of a file from its own cache
  // says neither a status nor a size)
  const came = (url: string) => (performance.getEntriesByName(url) as PerformanceResourceTiming[]).some((e) => e.responseStatus !== 0 || e.encodedBodySize > 0);
  const lost = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="modulepreload"]'), (l) => l.href).filter((url) => !came(url));
  const [answers] = await Promise.all([ask("/robots.txt"), ...lost.map(ask)]);
  return answers;
}

/**
 * A page whose files did not arrive is loaded fresh as soon as the site answers. By itself that happens once in a while
 * (shouldAutoReload), or when the line was dead and is back; somebody who asks for it (`byHand`) always gets it.
 * `still`: the visitor is still looking at the gap. Once they have gone elsewhere, nothing may load again under them.
 * `onDead`: nobody answers, so the page can say that it waits.
 */
export async function loadFresh({ still, onDead, byHand = false }: { still: () => boolean; onDead: () => void; byHand?: boolean }): Promise<void> {
  let may = byHand;
  for (;;) {
    const answers = await siteAnswers();
    if (!still()) return;
    if (answers) {
      // (asked first, because it also notes this load: a wait on a dead line has not used it up)
      if (shouldAutoReload(sessionStore()) || may) window.location.reload();
      return;
    }
    may = true;
    onDead();
    await new Promise((done) => window.setTimeout(done, 4000));
    if (!still()) return;
  }
}

/** What an error screen can say of the line: nobody answers, it is asking again, still nobody answers. */
export type Line = "dead" | "asking" | "still";

/**
 * The wait of one error screen for files that did not arrive: one at a time, and over once the visitor goes elsewhere
 * (`end`). Somebody who tries again is told at once that it was heard, and an impatient second press doesn't start over: on
 * a slow line the answer takes a while.
 */
export function waiting(say: (line: Line) => void) {
  let turn = 0;
  let asking = false;
  return {
    begin(byHand = false) {
      if (byHand && asking) return;
      asking = byHand;
      if (byHand) say("asking");
      const mine = ++turn;
      const still = () => mine === turn;
      const onDead = () => {
        asking = false;
        say(byHand ? "still" : "dead");
      };
      // (the page can stay where it is even then: somebody stopped the load. The next press asks again)
      void loadFresh({ still, onDead, byHand }).then(() => still() && (asking = false));
    },
    end() {
      turn++;
      asking = false;
    },
  };
}

/** sessionStorage if the browser lets us have it. */
export function sessionStore(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.sessionStorage;
  } catch {
    return undefined;
  }
}
