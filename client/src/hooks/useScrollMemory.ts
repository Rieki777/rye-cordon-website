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

/**
 * The page Back or Forward last led to. Listened for as soon as this file loads, ahead of the router: listeners on the
 * window run in the order they were added, and React has already drawn the next page before a later one hears of it.
 */
let traversedTo = "";
if (typeof window !== "undefined") window.addEventListener("popstate", () => (traversedTo = window.location.pathname), true);

/**
 * A page that opens somewhere of its own (one film on Media, laid out down the page) says so as it goes there. The page is
 * drawn before the frame around it takes its turn, which would send it back to its top.
 */
let placed = "";
export const openedHere = () => void (placed = window.location.pathname);

function readSpots(): Record<string, number> {
  try {
    const raw = JSON.parse(sessionStorage.getItem(KEY) ?? "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

function keepSpots(spots: Record<string, number>) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(spots));
  } catch {
    /* storage blocked: remembered for this visit only */
  }
}

/** true on a reload, or when the browser brings a closed tab back */
function returning() {
  const nav = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
  return nav?.type === "reload" || nav?.type === "back_forward";
}

/**
 * Run `go` once the page is ready for it, and once more after its pictures
 * have settled. On a slow line that can take a while; a reader who moves first
 * wins. Returns a cancel.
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
    } else if (performance.now() - start < 15000) {
      timer = window.setTimeout(look, 40);
    } else stop();
  };
  look();
  return stop;
}

/** Go to a section of the page, and let the next Tab start there: the browser does both only for a link within one page. */
function landOn(id: string) {
  const section = document.getElementById(id);
  if (!section) return;
  section.scrollIntoView({ behavior: "instant" as ScrollBehavior, block: "start" });
  if (section.contains(document.activeElement)) return;
  if (!section.hasAttribute("tabindex")) {
    section.tabIndex = -1;
    section.style.outline = "none"; // it takes the focus only to pass it on
  }
  section.focus({ preventScroll: true });
}

export function useScrollMemory(location: string) {
  const at = useRef(location);
  const spots = useRef<Record<string, number>>({});
  const first = useRef(true);

  // note where the reader is
  useEffect(() => {
    history.scrollRestoration = "manual";
    let save = 0;
    const onScroll = () => {
      spots.current[at.current] = Math.round(window.scrollY);
      if (save) return;
      save = window.setTimeout(() => {
        save = 0;
        keepSpots(spots.current);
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
    // a link to a section of another page, or a step a film or a picture adds: the router says when a new address is written.
    // Without it the first Back that only closes something looks like a jump to that section
    const onWritten = () => void (lastHash = window.location.hash);
    const onPop = (e: PopStateEvent) => {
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
    window.addEventListener("popstate", onPop);
    window.addEventListener("pushState", onWritten);
    window.addEventListener("replaceState", onWritten);
    document.addEventListener("click", onAnchor);
    return () => {
      window.clearTimeout(save);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("pushState", onWritten);
      window.removeEventListener("replaceState", onWritten);
      document.removeEventListener("click", onAnchor);
    };
  }, []);

  useEffect(() => {
    // by its address, not by the clock (a slow phone draws a page for a second or more): a Back that stayed on its page, to
    // close a film or go back a step, says nothing about the next one
    let back = traversedTo === location;
    traversedTo = "";
    if (first.current) {
      first.current = false;
      spots.current = readSpots();
      back = returning();
    }
    at.current = location;
    const itself = placed === location;
    placed = "";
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
        () => landOn(hash),
      );
    }
    if (itself) return;
    // opened at its top: that is where it is left, until somebody scrolls (an older visit may have ended far down)
    spots.current[location] = 0;
    keepSpots(spots.current);
    // "instant" so html { scroll-behavior: smooth } can't animate (or get cancelled) on a route change
    jump(0);
  }, [location]);
}
