/*
 * Small browser helpers for the wedding day: keep the screen awake, buzz a
 * phone, notice a lost signal. Each one is guarded and stays quiet when the
 * browser does not offer the feature. No em dashes.
 */

import { useEffect, useRef, useState } from "react";

interface Sentinel {
  release: () => Promise<void>;
}

/** While `active`, ask the browser to keep the screen on. Asks again when the page comes back into view. */
export function useWakeLock(active: boolean) {
  const lock = useRef<Sentinel | null>(null);
  useEffect(() => {
    if (!active) return;
    let gone = false;
    const ask = async () => {
      try {
        const wl = (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<Sentinel> } }).wakeLock;
        if (!wl || document.visibilityState !== "visible" || lock.current) return;
        const s = await wl.request("screen");
        if (gone) {
          void s.release().catch(() => {});
          return;
        }
        lock.current = s;
        // the browser lets go when the page is hidden; forget it so we can ask again
        (s as unknown as EventTarget).addEventListener?.("release", () => {
          if (lock.current === s) lock.current = null;
        });
      } catch {
        /* a refusal is fine: the printed pack is the plan */
      }
    };
    const onShow = () => {
      if (document.visibilityState === "visible") void ask();
    };
    void ask();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", onShow);
      const s = lock.current;
      lock.current = null;
      try {
        void s?.release().catch(() => {});
      } catch {
        /* nothing to do */
      }
    };
  }, [active]);
}

/** True when the person asked their device for less motion. */
export function prefersReducedMotion(): boolean {
  try {
    return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** One short buzz, unless the person asked for less motion or the phone cannot. */
export function buzzOnce() {
  try {
    if (prefersReducedMotion() || typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
    navigator.vibrate(220);
  } catch {
    /* quiet */
  }
}

/** Buzz once each time `turn` changes from false to true. */
export function useBuzzOnTurn(turn: boolean, key: string) {
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (turn && last.current !== key) buzzOnce();
    last.current = turn ? key : null;
  }, [turn, key]);
}

/** False when the browser says there is no network. */
export function useOnline(): boolean {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const sync = () => setOn(typeof navigator === "undefined" || navigator.onLine !== false);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);
  return on;
}
