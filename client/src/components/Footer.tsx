/*
 * The footer: the soil under the painting. On a painted page the roots above
 * melt into it, and the mycelium goes on glowing down here. Every page of the
 * site is one press away, once. Rye's voice. No em-dashes.
 */

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Link, useLocation } from "wouter";
import { ArrowUp, ArrowUpRight } from "lucide-react";
import BrandMark from "@/components/BrandMark";
import LetterForm from "@/components/LetterForm";
import { useAway } from "@/hooks/useAway";
import { games } from "@/components/games/gamesData";

const MAP: Array<{ title: string; links: Array<{ href: string; label: string }> }> = [
  {
    title: "Play",
    links: [
      { href: "/", label: "The trail" },
      { href: "/games", label: "Games" },
      { href: "/space", label: "Space of Love" },
      { href: "/roles", label: "Open roles" },
    ],
  },
  {
    title: "Read and watch",
    links: [
      { href: "/journey", label: "Story" },
      { href: "/blog", label: "Writings" },
      { href: "/reel", label: "Media" },
      { href: "/book", label: "The Book" },
      { href: "/resources", label: "Toolkit" },
      { href: "/anastasia", label: "Anastasia" },
    ],
  },
  {
    title: "With me",
    links: [
      { href: "/work-with-me", label: "Work with me" },
      { href: "/speaking", label: "Speaking" },
      { href: "/contact", label: "Write to me" },
      { href: "/sources", label: "Sources" },
    ],
  },
];

const ELSEWHERE = [
  { href: "https://www.linkedin.com/in/rieki-cordon777/", label: "LinkedIn" },
  { href: "https://www.youtube.com/@SEEDSRegenerativeEconomies", label: "YouTube" },
  { href: "mailto:rieki@pm.me", label: "Email" },
];

/**
 * The end of the way down, on a painted page: you have walked from the sky to
 * the roots. If you planted anything, it says your forest is waiting. The
 * count is only fetched when the roots come into view.
 */
function Roots() {
  const box = useRef<HTMLDivElement>(null);
  const [plants, setPlants] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (seen) => {
        if (!seen.some((e) => e.isIntersecting)) return;
        io.disconnect();
        import("./living/forestStore").then((m) => setPlants(m.forestTally().plants)).catch(() => {});
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={box} className="ft-roots">
      <BrandMark wordless />
      <p className="ft-end">you've reached the roots. everything above you grows from here.</p>
      {plants > 0 && (
        <p className="ft-kept">
          you left {plants === 1 ? "a plant" : `${plants} plants`} growing up there. {plants === 1 ? "it'll" : "they'll"} be here when you come back.
        </p>
      )}
      <button
        type="button"
        onClick={() => window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })}
      >
        Climb back to the sun
        <ArrowUp className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
}

/** `again`: what a link to the page you're already on does (it takes you back up to its sky) */
export default function Footer({ quiet = false, again }: { quiet?: boolean; again: (href: string) => (e: MouseEvent<HTMLAnchorElement>) => void }) {
  const [location] = useLocation();
  const net = useAway<HTMLSpanElement>();
  // inside someone's own Space of Love: one line, so nothing recruits while two people plan their wedding
  if (quiet) {
    return (
      <footer className="ft-quiet">
        <div className="container">
          <Link href="/space">Space of Love</Link>
          <Link href="/space/library">The shared library</Link>
          <Link href="/">multiplayer.earth</Link>
          {/* a lost link, a page that closed: there is always a person to ask */}
          <Link href="/contact">Write to me</Link>
        </div>
      </footer>
    );
  }
  return (
    <footer className="ft">
      <span ref={net} className="ft-net" aria-hidden="true">
        <i />
        <i />
      </span>
      <div className="container ft-in">
        <Roots key={location} />
        <div className="ft-top">
          <div className="ft-hello">
            <p className="ft-line">
              Earth is a <em>multiplayer game.</em>
            </p>
            <p className="ft-about">
              This is the field journal of Rye (Rieki) Cordon: game designer for real life, builder of regenerative village
              games, holistic health coach, and father.
            </p>
            <ul className="ft-else">
              {ELSEWHERE.map((l) => (
                <li key={l.href}>
                  <a href={l.href} {...(l.href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                    {l.label}
                    {l.href.startsWith("http") && <span className="sr-only"> (opens in a new tab)</span>}
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <div className="ft-letters">
            <h2 className="ft-h">Field notes, by email</h2>
            <p>
              Infrequent letters on game design for Earth: village economies, governance that works, health sovereignty. Only
              when I have something worth your time.
            </p>
            {/* the writings end with this form themselves: here it would be the second one in a row */}
            {/^\/blog(?:\/|$)/.test(location) ? (
              <p className="ft-letters-up">The form is just above, at the end of the page.</p>
            ) : (
              <LetterForm />
            )}
          </div>
        </div>

        <nav className="ft-map" aria-label="Every page">
          {MAP.map((group) => (
            <div key={group.title}>
              <h2 className="ft-h">{group.title}</h2>
              <ul>
                {group.links.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} aria-current={location === l.href ? "page" : undefined} onClick={again(l.href)}>
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div>
            <h2 className="ft-h">Games in play</h2>
            <ul>
              {games.map((g) => (
                <li key={g.id}>
                  <a href={g.home} target="_blank" rel="noopener noreferrer">
                    {g.name}
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </nav>

        <div className="ft-base">
          <p>
            &copy; {new Date().getFullYear()} Rye (Rieki) Cordon. Crafted with love for the ReGenerative Renaissance.
          </p>
          <p className="ft-motto">
            <span>Lead with Heart.</span> <span>Manage with Mind.</span> <span>Know with Gut.</span>
          </p>
        </div>
      </div>
    </footer>
  );
}
