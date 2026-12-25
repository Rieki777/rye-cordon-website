/*
 * A film airship: as you reach a section, a big airship flies in from the side
 * carrying a theater screen. Press the screen and it grows into the theater.
 * Tap the land behind one and it lifts out of the way, so you see what you
 * planted. Reduced motion: it's simply there, no flight.
 */

import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Play, X, ArrowUpRight } from "lucide-react";
import { SPRITES, ZEPPELINS, filmsFrom, type Zeppelin } from "@/data/zeppelins";
import "@/styles/trail.css";

/* films seen, remembered on this device, for the field guide's counter */
export const FILM_COUNT = ZEPPELINS.filter((z) => z.youtubeId).length;
export function filmsSeen(): string[] {
  try {
    return filmsFrom(localStorage.getItem("mpe-films"));
  } catch {
    return []; // storage blocked
  }
}
function markSeen(id: string) {
  const seen = filmsSeen();
  if (seen.includes(id)) return;
  seen.push(id);
  try {
    localStorage.setItem("mpe-films", JSON.stringify(seen));
  } catch {
    /* storage blocked */
  }
  window.dispatchEvent(new CustomEvent("films:change", { detail: seen }));
}

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The theater. It grows out of the screen that was pressed and folds back into it. The phone's Back button closes it. */
function Theater({ z, from, opener, onClosed }: { z: Zeppelin; from: DOMRect; opener: RefObject<HTMLButtonElement | null>; onClosed: () => void }) {
  const back = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const [playing, setPlaying] = useState(false);
  const leaving = useRef(false);

  /** the box as it would look laid over the airship's screen */
  const folded = () => {
    const r = box.current!.getBoundingClientRect();
    const s = Math.max(0.05, from.width / r.width);
    return { transform: `translate(${from.left + from.width / 2 - (r.left + r.width / 2)}px, ${from.top + from.height / 2 - (r.top + r.height / 2)}px) scale(${s})`, opacity: 0.2 };
  };

  const leave = () => {
    if (leaving.current) return;
    leaving.current = true;
    if (calm() || !box.current?.animate) return onClosed();
    back.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: "forwards", easing: "ease-in" });
    box.current.animate([{ transform: "none", opacity: 1 }, folded()], { duration: 260, fill: "forwards", easing: "cubic-bezier(.5,0,.8,.3)" }).onfinish = onClosed;
  };
  /** every way of closing goes through the history step the theater added, so Back never has a dead stop in it */
  const close = () => {
    if (history.state?.film === z.id) history.back();
    else leave();
  };

  useEffect(() => {
    if (!calm() && box.current?.animate) {
      back.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: "ease-out" });
      box.current.animate([folded(), { transform: "none", opacity: 1 }], { duration: 440, easing: "cubic-bezier(.2,.9,.25,1)" });
    }
    history.pushState({ ...history.state, film: z.id }, "");
    closeBtn.current?.focus();
    const onPop = () => leave();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return close();
      if (e.key !== "Tab") return;
      // keep focus inside the film while it's open
      const items = Array.from(box.current?.querySelectorAll<HTMLElement>("button, a[href], iframe") ?? []);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("popstate", onPop);
    document.addEventListener("keydown", onKey);
    const root = document.documentElement;
    const app = document.getElementById("root");
    root.classList.add("film-open");
    app?.setAttribute("inert", "");
    return () => {
      window.removeEventListener("popstate", onPop);
      document.removeEventListener("keydown", onKey);
      root.classList.remove("film-open");
      app?.removeAttribute("inert");
      // back to the screen it was opened from, now that the page can take focus again
      opener.current?.focus({ preventScroll: true });
    };
    // opened once per film: the handlers only touch refs and this film
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return createPortal(
    <div ref={back} className="zep-modal" role="dialog" aria-modal="true" aria-label={z.title} onClick={(e) => e.target === e.currentTarget && close()}>
      <div ref={box} className="zep-modal-box">
        {/* focus guards: tabbing off either end of the film loops back inside */}
        <span
          tabIndex={0}
          aria-hidden="true"
          onFocus={(e) => {
            const items = e.currentTarget.parentElement!.querySelectorAll<HTMLElement>("button, a[href], iframe");
            items[items.length - 1]?.focus();
          }}
        />
        <button ref={closeBtn} type="button" className="zep-close" onClick={close} aria-label="Close the film">
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
        {z.youtubeId ? (
          <div className="zep-film" style={{ backgroundImage: `url(${z.poster})` }}>
            <iframe
              className={playing ? "is-in" : undefined}
              onLoad={() => setPlaying(true)}
              src={`https://www.youtube-nocookie.com/embed/${z.youtubeId}?autoplay=1&rel=0&playsinline=1`}
              title={z.title}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
            />
          </div>
        ) : (
          <div className="zep-soon">
            <img src={z.poster} alt="" />
            <div>
              <p className="mpe-hand text-3xl">this film is still in the hold.</p>
              <p className="mpe-soft mt-2">It lands here soon. Until then, come aboard the real one.</p>
            </div>
          </div>
        )}
        <div className="zep-modal-foot">
          <p className="zep-modal-title">{z.title}</p>
          {z.link && (
            <a href={z.link.href} target="_blank" rel="noopener noreferrer" className="mpe-btn mpe-btn-ghost">
              {z.link.label}
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          )}
        </div>
        <span tabIndex={0} aria-hidden="true" onFocus={() => closeBtn.current?.focus()} />
      </div>
    </div>,
    document.body,
  );
}

export default function VideoZeppelin({ z }: { z: Zeppelin }) {
  const wrap = useRef<HTMLDivElement>(null);
  const craft = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [inView, setInView] = useState(false);
  const [away, setAway] = useState(true);
  // its pictures are asked for as you come near. The browser's own lazy loading can't do it: an airship waiting off
  // the side of the page is never in view, so it was never loaded, and it never flew.
  const [near, setNear] = useState(false);
  // the screen waits for its airship: a film hanging alone in the sky looked broken on a slow phone
  const [built, setBuilt] = useState(false);
  // arrived, and decoded too, so it can be drawn the moment it flies
  const ready = (img: HTMLImageElement) => {
    const go = () => setBuilt(true);
    if (img.decode) img.decode().then(go, go);
    else go();
  };
  // making room for what grows behind it: each tap there (counted here) holds it up a little longer. On its way back down
  // its screen isn't for tapping yet, or it would slide under a finger that is still planting.
  const [lift, setLift] = useState(0);
  const [landing, setLanding] = useState(false);
  useEffect(() => {
    if (!lift) return;
    const t = window.setTimeout(() => setLift(0), 2600);
    return () => window.clearTimeout(t);
  }, [lift]);
  useEffect(() => {
    if (lift || !landing) return;
    const t = window.setTimeout(() => setLanding(false), 900);
    return () => window.clearTimeout(t);
  }, [lift, landing]);
  const [open, setOpen] = useState<DOMRect | null>(null);
  const sp = SPRITES[z.sprite];
  const [sx, sy, sw, sh] = sp.screen;
  // the art faces one way; flip it so it always flies nose first
  const flip = (z.from === "left" && sp.faces === "left") || (z.from === "right" && sp.faces === "right");

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    if (calm()) setInView(true); // no flight: it is there as soon as it is drawn
    const arrive = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        setInView(true);
        arrive.disconnect();
      },
      { rootMargin: "0px 0px -18% 0px" },
    );
    // it only bobs while someone can see it (its place in the page is watched, not the airship: that waits off to the side)
    const around = new IntersectionObserver(
      ([e]) => {
        setAway(!e.isIntersecting);
        if (e.isIntersecting) setNear(true);
      },
      { rootMargin: "900px 0px" },
    );
    arrive.observe(el);
    around.observe(el);
    return () => {
      arrive.disconnect();
      around.disconnect();
    };
  }, []);

  // tap the land behind it and it makes room, so you see what you grew
  useEffect(() => {
    if (!inView || away) return;
    const onTap = (e: MouseEvent) => {
      const el = craft.current;
      if (!el || !(e.target instanceof Element) || e.target.closest("a, button, .ex-card, header, footer, [role='dialog']")) return;
      const r = el.getBoundingClientRect();
      if (e.clientX < r.left - 24 || e.clientX > r.right + 24 || e.clientY < r.top - 24 || e.clientY > r.bottom + 24) return;
      setLift((n) => n + 1);
      setLanding(true);
    };
    window.addEventListener("click", onTap);
    return () => window.removeEventListener("click", onTap);
  }, [inView, away]);

  return (
    <div
      ref={wrap}
      className={`zep zep-from-${z.from} zep-dock-${z.dock ?? "right"} zep-at-${z.id}${inView && built ? " is-in" : ""}${away ? " is-away" : ""}${lift ? " is-lifting" : ""}${landing ? " is-landing" : ""}`}
      style={{ ["--zep-w" as string]: `${z.width ?? 510}px`, ["--zep-card" as string]: `${(z.card ?? 700) / 16}rem` }}
    >
      <div className="zep-flight">
        <div ref={craft} className="zep-craft" style={{ aspectRatio: `${sp.w} / ${sp.h}` }}>
          {near && (
            <picture>
              <source type="image/avif" srcSet={sp.src.replace(/\.webp$/, ".avif")} />
              <img
                ref={(img) => {
                  if (!built && img?.complete && img.naturalWidth > 0) ready(img);
                }}
                src={sp.src}
                alt=""
                width={sp.w}
                height={sp.h}
                className="zep-art"
                style={flip ? { transform: "scaleX(-1)" } : undefined}
                decoding="async"
                onLoad={(e) => ready(e.currentTarget)}
                onError={() => setBuilt(true)} // its picture was dropped on the way: the film still comes
              />
            </picture>
          )}
          <button
            ref={opener}
            type="button"
            className={`zep-screen${sp.round ? " is-round" : ""}`}
            style={{ left: `${(flip ? 1 - sx - sw : sx) * 100}%`, top: `${sy * 100}%`, width: `${sw * 100}%`, height: `${sh * 100}%` }}
            onClick={(e) => {
              setOpen(e.currentTarget.getBoundingClientRect());
              if (z.youtubeId) markSeen(z.id);
            }}
            aria-label={z.youtubeId ? `Play the film: ${z.title}` : `${z.title}: the film is landing soon`}
          >
            {near && <img src={z.poster} alt="" decoding="async" />}
            {z.youtubeId ? (
              <span className="zep-play" aria-hidden="true">
                <Play className="w-5 h-5" fill="currentColor" />
              </span>
            ) : (
              <span className="zep-soon-tag" aria-hidden="true">
                landing soon
              </span>
            )}
          </button>
          <span className="zep-caption" aria-hidden="true">
            {z.caption}
          </span>
        </div>
      </div>
      {open && <Theater z={z} from={open} opener={opener} onClosed={() => setOpen(null)} />}
    </div>
  );
}
