/*
 * Where each page was left. A new page opens at its top (or at its #section);
 * Back, Forward and a reload land where you were. The browser's own memory
 * can't do this here: it scrolls before the page's code has arrived, while
 * the page is still short.
 */

import { useEffect, useRef } from "react";

const KEY = "mpe-scroll";
const HANDS = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
const jump = (top: number) => window.scrollTo({ top, left: 0, behavior: "instant" as ScrollBehavior });

function readSpots(): Record<string, number> {
  try {
    const raw = JSON.parse(sessionStorage.getItem(KEY) ?? "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

/** true on a reload, or when the browser brings a closed tab back */
function returning() {
  const nav = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
  return nav?.type === "reload" || nav?.type === "back_forward";
}

/**
 * Run `go` once the page is ready for it, and once more after its pictures
 * have settled. A reader who moves first wins. Returns a cancel.
 */
function whenReady(ready: () => boolean, go: () => void) {
  const start = performance.now();
  let timer = 0;
  const stop = () => {
    window.clearTimeout(timer);
    for (const e of HANDS) window.removeEventListener(e, stop);
  };
  for (const e of HANDS) window.addEventListener(e, stop, { passive: true });
  const look = () => {
    if (ready()) {
      go();
      timer = window.setTimeout(() => {
        go();
        stop();
      }, 350);
    } else if (performance.now() - start < 4000) {
      timer = window.setTimeout(look, 40);
    } else stop();
  };
  look();
  return stop;
}

export function useScrollMemory(location: string) {
  const at = useRef(location);
  const spots = useRef<Record<string, number>>({});
  // when the last Back or Forward was pressed: one that stayed on this page (it closed a film, or went back a step) says nothing about the next page
  const byHistory = useRef(-Infinity);
  const first = useRef(true);

  // note where the reader is, and whether the next page comes from the Back button
  useEffect(() => {
    history.scrollRestoration = "manual";
    let save = 0;
    const onScroll = () => {
      spots.current[at.current] = Math.round(window.scrollY);
      if (save) return;
      save = window.setTimeout(() => {
        save = 0;
        try {
          sessionStorage.setItem(KEY, JSON.stringify(spots.current));
        } catch {
          /* storage blocked: remembered for this visit only */
        }
      }, 250);
    };
    // a link to a place on the same page notes where it was pressed, so Back returns there
    let lastHash = window.location.hash;
    const onAnchor = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href^="#"]');
      if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.hash === window.location.hash) return;
      history.replaceState({ ...history.state, mpeY: Math.round(window.scrollY) }, "");
      lastHash = a.hash;
    };
    const onPop = (e: PopStateEvent) => {
      byHistory.current = performance.now();
      const hash = window.location.hash;
      // another page, or a film or a step that closed: only a step between two places on this page moves it here
      const jumped = window.location.pathname === at.current && hash !== lastHash;
      lastHash = hash;
      if (!jumped) return;
      const y = (e.state as { mpeY?: unknown } | null)?.mpeY;
      if (typeof y === "number") jump(y);
      else if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "instant" as ScrollBehavior, block: "start" });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    // capture, so it is known before the router re-renders for the same event
    window.addEventListener("popstate", onPop, true);
    document.addEventListener("click", onAnchor);
    return () => {
      window.clearTimeout(save);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("popstate", onPop, true);
      document.removeEventListener("click", onAnchor);
    };
  }, []);

  useEffect(() => {
    let back = performance.now() - byHistory.current < 700;
    byHistory.current = -Infinity;
    if (first.current) {
      first.current = false;
      spots.current = readSpots();
      back = returning();
    }
    at.current = location;
    const arrived = () => !document.querySelector(".page-wait");
    const y = back ? (spots.current[location] ?? 0) : 0;
    if (y > 0) {
      return whenReady(
        () => arrived() && document.documentElement.scrollHeight >= y + window.innerHeight * 0.6,
        () => jump(y),
      );
    }
    const hash = window.location.hash.slice(1);
    if (hash) {
      // a deep link like /#amora lands on its section once the page has rendered
      return whenReady(
        () => arrived() && !!document.getElementById(hash),
        () => document.getElementById(hash)?.scrollIntoView({ behavior: "instant" as ScrollBehavior, block: "start" }),
      );
    }
    // "instant" so html { scroll-behavior: smooth } can't animate (or get cancelled) on a route change
    jump(0);
  }, [location]);
}
