/*
 * Layout: the painted world behind the page, the site bar (only light over the
 * sky at the very top, solid paper once the page moves), the menu, the page,
 * the soil under it, and the footer. One look on every page.
 * Rye's voice. No em-dashes.
 */

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { ArrowUp, Menu, X } from "lucide-react";
import { isAppRoute, metaFor } from "@shared/pageMeta";
import { useScrollMemory } from "@/hooks/useScrollMemory";
import BrandMark from "./BrandMark";
import Footer from "./Footer";
import PaintedWorld from "./PaintedWorld";
import { climb } from "@/lib/climb";
import { openGuide } from "./living/openGuide";
import { worldFor } from "./living/world";
import "@/styles/frame.css";

const NAV = [
  { href: "/", label: "The trail", note: "home, from the sky to the roots" },
  { href: "/games", label: "Games", note: "the villages and ships I'm playing" },
  { href: "/space", label: "Space of Love", note: "wedding & land designer" },
  { href: "/speaking", label: "Speaking", note: "bring me to your stage" },
  { href: "/journey", label: "Story", note: "how the Game found me" },
  { href: "/reel", label: "Media", note: "talks, courses, latest videos" },
  { href: "/book", label: "The Book", note: "a day in a village that works" },
];
/** the menu has room for the shelves the bar leaves to the footer */
const MENU = [
  ...NAV.slice(0, 6),
  { href: "/blog", label: "Writings", note: "a decade of thinking in public" },
  ...NAV.slice(6),
  { href: "/resources", label: "Toolkit", note: "guides and blueprints to take" },
];

/** the part of the site a page belongs to, for pages that have no link of their own in the bar */
const PART: Array<[RegExp, string]> = [
  [/^\/(?:space|w|games\/wedding)(?:\/|$)/, "/space"],
  [/^\/speaking\//, "/speaking"],
  [/^\/anastasia$/, "/journey"],
  [/^\/couples$/, "/space"],
  [/^\/blog(?:\/|$)/, "/reel"],
  [/^\/book\//, "/book"],
];
/** back up to the sky: a glide, or a cut for someone who asked for less motion */

/** "page" on the page itself, "true" on a page that belongs to it. The menu lists Writings, so there a piece belongs to them. */
function current(href: string, location: string, inMenu = false) {
  if (href === location) return "page" as const;
  const part = inMenu && /^\/blog(?:\/|$)/.test(location) ? "/blog" : PART.find(([re]) => re.test(location))?.[1];
  return part === href ? ("true" as const) : undefined;
}

/** the one button beside the phone's menu: the next step that fits the page you're on (Rye's pick, 2026-12-25: ways to work with him) */
function pocketDoor(location: string) {
  if (location === "/contact") return null;
  if (/^\/(?:speaking|reel)(?:\/|$)/.test(location)) return { href: "/contact?path=stage", label: "Book a talk" };
  if (location === "/couples") return { href: "/contact?path=couple", label: "Write to us" };
  if (/^\/(?:roles|work-with-me)$/.test(location)) return { href: "/contact", label: "Write to me" };
  return { href: "/work-with-me", label: "Work with me" };
}

/** inside someone's own Space of Love, its sample and a settlement between neighbors the site steps back: no buttons, a one-line footer */
const isQuiet = (location: string) => /^\/(?:w|games\/wedding\/sample|space\/s|space\/settlement\/new)\/?$|^\/(?:w|games\/wedding\/sample)\//.test(location);

/**
 * Each page gets a fresh <main> so its entrance plays. A wedding is one page
 * with many stages: moving between its stages must not start it over.
 */
function pageKey(location: string): string {
  const wedding = location.match(/^\/w\/[^/]+/);
  if (wedding && wedding[0] !== "/w/new") return wedding[0];
  if (location.startsWith("/games/wedding/sample")) return "/games/wedding/sample";
  return location;
}

/** the design an address belongs to (someone's own, or the sample), whichever step of it is open */
const designOf = (path: string) => /^\/(?:w\/(?!new(?:\/|$))[^/]+|games\/wedding\/sample)(?=\/|$)/.exec(path)?.[0];

export default function Layout({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const [menu, setMenu] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [up, setUp] = useState(false);
  const [said, setSaid] = useState("");
  const world = worldFor(location);
  const door = isQuiet(location) ? null : pocketDoor(location);
  useScrollMemory(location);

  // Blog posts and book editions set their own titles (BlogPost, BookReader); everything else follows the shared table.
  useEffect(() => {
    if (/^\/(blog|book)\/./.test(location)) return;
    document.title = metaFor(location === "/404" ? "/__not-found__" : location).title;
  }, [location]);

  useEffect(() => {
    setMenu(false);
    delete document.documentElement.dataset.guide; // a wish for the field guide belongs to the page it was made on
  }, [location]);

  // a new page: keyboard and screen reader start at its top, not on the link that led here, and the page says its name
  // (between the steps of one design the app moves the focus itself)
  const from = useRef<string | null>(null);
  // the phone's one button becomes another one in the same spot ("Work with me", then "Write to me"): when it last did
  const swapped = useRef(-Infinity);
  useEffect(() => {
    const last = from.current;
    from.current = location;
    if (last === null || last === location) return;
    if (pocketDoor(last)?.href !== pocketDoor(location)?.href) swapped.current = performance.now();
    const design = designOf(location);
    if (design && design === designOf(last)) return;
    const main = document.getElementById("main-content");
    // (a page of the app may already have put the focus where its work begins)
    if (!isAppRoute(location) || !main?.contains(document.activeElement)) main?.focus({ preventScroll: true });
    // a writing sets its own title once its code has arrived, so on a slow line the name waits for the page
    let t = 0;
    const say = (after: number) => {
      t = window.setTimeout(() => (document.querySelector(".page-wait") ? say(250) : setSaid(document.title.replace(/\s*[|·]\s*multiplayer\.earth$/, ""))), after);
    };
    say(400);
    return () => window.clearTimeout(t);
  }, [location]);

  // the page you're already on: its link takes you back up to its sky
  const again = (href: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    setMenu(false);
    // (a step of the contact letter lives in its query, so "Write to me" there does go back to its first page)
    if (href !== location || (href === "/contact" && window.location.search) || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    // a #section left in the address would send a reload back down to it
    if (window.location.hash) window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    climb();
  };

  useEffect(() => {
    document.documentElement.classList.toggle("menu-open", menu);
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMenu(false);
      document.querySelector<HTMLElement>("header button[aria-expanded]")?.focus();
    };
    // tabbing out of the open menu closes it, so focus never hides behind it
    const onFocus = (e: FocusEvent) => {
      if (!document.querySelector("header")?.contains(e.target as Node)) setMenu(false);
    };
    // a wide window has the links in the bar: the menu has nothing left to do
    const wide = window.matchMedia("(min-width: 64em)");
    const onWide = () => wide.matches && setMenu(false);
    window.addEventListener("keydown", onKey);
    document.addEventListener("focusin", onFocus);
    wide.addEventListener("change", onWide);
    return () => {
      document.documentElement.classList.remove("menu-open");
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("focusin", onFocus);
      wide.removeEventListener("change", onWide);
    };
  }, [menu]);

  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      // the bar turns solid as soon as the page moves, so no words ever show through it
      setScrolled(y > 8);
      // the way back up shows itself when you turn around, or reach the end, and stays out of the reading otherwise
      const end = y + window.innerHeight > document.documentElement.scrollHeight - 260;
      if (y < 700) setUp(false);
      else if (end || y < last - 6) setUp(true);
      else if (y > last + 6) setUp(false);
      last = y;
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="min-h-screen flex flex-col">
      <a href="#main-content" className="skip-to-content">
        Skip to content
      </a>

      {world && <PaintedWorld {...world} path={location} />}

      <header data-site-bar="" className={`bar${scrolled || menu ? " is-solid" : ""}`}>
        <nav className="container bar-in" aria-label="Site">
          <Link href="/" className="bar-home" aria-label="multiplayer.earth, home" onClick={again("/")}>
            <BrandMark />
          </Link>

          <div className="bar-wide">
            {NAV.map((l) => (
              <Link key={l.href} href={l.href} className="bar-link" aria-current={current(l.href, location)} onClick={again(l.href)}>
                {l.label}
                {/* the menu's own handwriting, for a mouse or a keyboard that rests on a link */}
                <span className="bar-note" aria-hidden="true">
                  {l.note}
                </span>
              </Link>
            ))}
            {!isQuiet(location) && (
              <span className="bar-doors">
                <Link href="/work-with-me" className="nav-btn nav-btn-ghost bar-second" aria-current={current("/work-with-me", location)} onClick={again("/work-with-me")}>
                  Work with me
                </Link>
                <Link href="/roles" className="nav-btn nav-btn-solid" aria-current={current("/roles", location)} onClick={again("/roles")}>
                  <span className="bar-long">Explore&nbsp;</span>open roles
                </Link>
              </span>
            )}
          </div>

          {/* with very large text the button gives way first, so the menu always stays on screen */}
          <div className="bar-narrow">
            {door && (
              // a finger that came down before that, or right after it, meant the button that stood there before
              <Link href={door.href} className="nav-btn nav-btn-solid bar-door" onClick={(e) => e.timeStamp - swapped.current < 700 && e.preventDefault()}>
                {door.label}
              </Link>
            )}
            <button
              type="button"
              onClick={() => setMenu(!menu)}
              className="bar-menu"
              aria-label="Toggle menu"
              aria-expanded={menu}
              aria-controls="mobile-menu"
            >
              {menu ? <X className="w-6 h-6" aria-hidden="true" /> : <Menu className="w-6 h-6" aria-hidden="true" />}
            </button>
          </div>
        </nav>

        {menu && (
          <div id="mobile-menu" className="menu">
            <ul className="container menu-list">
              {MENU.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} onClick={again(l.href)} aria-current={current(l.href, location, true)}>
                    <span className="menu-name">{l.label}</span>
                    <span className="menu-note">{l.note}</span>
                  </Link>
                </li>
              ))}
              {/* the way to the field guide without hunting for its small button (Media keeps its floor for the films) */}
              {world?.ground && !location.startsWith("/reel") && (
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      setMenu(false);
                      openGuide();
                    }}
                  >
                    <span className="menu-name">Your food forest</span>
                    <span className="menu-note">what you've grown so far</span>
                  </button>
                </li>
              )}
            </ul>
            <div className="menu-doors">
              <Link href="/roles" onClick={again("/roles")} className="nav-btn nav-btn-solid">
                Explore open roles
              </Link>
              <Link href="/work-with-me" onClick={again("/work-with-me")} className="nav-btn nav-btn-ghost">
                Work with me
              </Link>
              <Link href="/contact" onClick={again("/contact")} className="nav-btn nav-btn-ghost">
                Write to me
              </Link>
            </div>
          </div>
        )}
      </header>

      <main id="main-content" tabIndex={-1} className="flex-1 page-enter" key={pageKey(location)}>
        {children}
      </main>

      <p className="sr-only" role="status">
        {said}
      </p>

      {/* the underground: on painted pages, open soil above the footer for growing mycelium */}
      <div className="lg-underground" aria-hidden="true">
        <p className="lg-soil-hint">
          <i />
          tap the soil twice to grow mycelium
        </p>
      </div>

      <Footer quiet={isQuiet(location)} again={again} />

      {/* back to the sky, but not in the app, where it would cover a phone's item sheet and tab bar */}
      {!isAppRoute(location) && (
        <button
          type="button"
          onClick={climb}
          className={`to-top${up ? " is-up" : ""}`}
          aria-label="Back to top"
          aria-hidden={!up || undefined}
          tabIndex={up ? undefined : -1}
        >
          <ArrowUp className="w-5 h-5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
