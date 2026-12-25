/*
 * A new page opens out of the emblem. The mark in the bar is a portal, so when
 * a link leads to another page, that page opens as a circle of light from it,
 * over the one you were on, while the painted world stays where it is.
 *
 * It is only a way of arriving, and it never makes anyone wait: the page's code
 * has half a second to be there (it starts downloading when a pointer or a
 * finger reaches the link), and a slower one opens the plain way. So does
 * everything for someone who asked for less motion, in a browser without view
 * transitions, inside someone's own Space of Love, and on Back and Forward,
 * which should simply put you where you were.
 */

import { flushSync } from "react-dom";
import { useBrowserLocation } from "wouter/use-browser-location";
import { openPage } from "../routes";
import { LITE } from "./lite";

const WAIT = 450;
/** the app pages: two people at work on their land don't want a flourish at every step */
const PLAIN = /^\/(?:w|games\/wedding\/sample)(?:\/|$)/;

type Navigate = ReturnType<typeof useBrowserLocation>[1];
let step = 0;
// Back or Forward pressed while a link's page is still on its way: that link is let go
if (typeof window !== "undefined") window.addEventListener("popstate", () => void step++);

const opensPlainly = (to: URL) =>
  LITE ||
  typeof document.startViewTransition !== "function" ||
  to.pathname === window.location.pathname ||
  PLAIN.test(to.pathname) ||
  PLAIN.test(window.location.pathname) ||
  document.visibilityState !== "visible" ||
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function through(navigate: Navigate): Navigate {
  return ((to: string | URL, options?: { replace?: boolean; state?: unknown }) => {
    const url = new URL(to, window.location.href);
    if (options?.replace) return navigate(to, options as never);
    const mine = ++step;
    if (opensPlainly(url)) return navigate(to, options as never);
    const soon = new Promise<false>((done) => window.setTimeout(() => done(false), WAIT));
    void Promise.race([openPage(url.pathname), soon]).then((ready) => {
      if (mine !== step) return; // another link was pressed meanwhile, or Back
      if (!ready) return navigate(to, options as never);
      const mark = document.querySelector("header .brand-mark")?.getBoundingClientRect();
      const x = Math.round((mark?.left ?? 32) + (mark?.width ?? 0) / 2);
      const y = Math.round((mark?.top ?? 32) + (mark?.height ?? 0) / 2);
      // it opens as far as the farthest corner and its light just past it, so nothing lies over the page any longer than that
      const far = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y)) * 1.12;
      const root = document.documentElement;
      root.style.setProperty("--px", `${x}px`);
      root.style.setProperty("--py", `${y}px`);
      root.style.setProperty("--pe", `${Math.round(far)}px`);
      // the light on the portal's edge is a ring 1000px wide that grows along with it
      root.style.setProperty("--pr", (far / 500).toFixed(3));
      const light = document.createElement("i");
      light.className = "portal-light";
      root.classList.add("through-portal");
      const opening = document.startViewTransition(() => {
        flushSync(() => navigate(to, options as never));
        document.body.append(light);
      });
      // while it opens the browser draws pictures of both pages over everything, so a press on the bar would fall on nothing:
      // it ends the opening and is handed on. (Only the bar's: the second press of a double click belongs to the old page. And
      // not the phone's one button, which says something else on the next page, in the same spot.)
      const handOn = (e: MouseEvent) => {
        if (e.target !== root) return;
        opening.skipTransition();
        requestAnimationFrame(() => document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("header a:not(.bar-door), header button")?.click());
      };
      root.addEventListener("click", handOn);
      const over = () => {
        root.removeEventListener("click", handOn);
        light.remove();
        root.classList.remove("through-portal");
      };
      opening.finished.then(over, over);
      opening.ready.catch(() => {}); // skipped (a hidden tab, a second press): the page is there all the same
    });
  }) as Navigate;
}

/** where the router reads the address and changes it (wouter's own hook, with the portal in between) */
export const usePortalLocation: typeof useBrowserLocation = (options) => {
  const [path, navigate] = useBrowserLocation(options);
  return [path, through(navigate)] as ReturnType<typeof useBrowserLocation>;
};
