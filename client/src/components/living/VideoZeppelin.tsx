/*
 * A film airship: as you reach a section, a big airship flies in from the side
 * carrying a theater screen. Press the screen and it grows into the theater.
 * Tap the land behind one and it lifts out of the way, so you see what you
 * planted. Reduced motion: it's simply there, no flight.
 */

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Play, X, ArrowUpRight } from "lucide-react";
import { SPRITES, ZEPPELINS, type Zeppelin } from "@/data/zeppelins";
import "@/styles/trail.css";

/* films seen, remembered on this device, for the field guide's counter */
export const FILM_COUNT = ZEPPELINS.filter((z) => z.youtubeId).length;
export function filmsSeen(): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem("mpe-films") ?? "[]");
    // only films that are still in the fleet, whatever an older visit saved
    return Array.isArray(raw) ? raw.filter((id): id is string => ZEPPELINS.some((z) => z.id === id && z.youtubeId)) : [];
  } catch {
    return [];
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
function Theater({ z, from, onClosed }: { z: Zeppelin; from: DOMRect; onClosed: () => void }) {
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
  // the screen waits for its airship: a film hanging alone in the sky looked broken on a slow phone
  const [built, setBuilt] = useState(false);
  const [lifting, setLifting] = useState(false);
  const [open, setOpen] = useState<DOMRect | null>(null);
  const sp = SPRITES[z.sprite];
  const [sx, sy, sw, sh] = sp.screen;
  // the art faces one way; flip it so it always flies nose first
  const flip = (z.from === "left" && sp.faces === "left") || (z.from === "right" && sp.faces === "right");

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const arrive = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        setInView(true);
        arrive.disconnect();
      },
      { rootMargin: "0px 0px -18% 0px" },
    );
    // it only bobs while someone can see it
    const near = new IntersectionObserver(([e]) => setAway(!e.isIntersecting), { rootMargin: "300px 0px" });
    arrive.observe(el);
    near.observe(craft.current ?? el);
    return () => {
      arrive.disconnect();
      near.disconnect();
    };
  }, []);

  // tap the land behind it and it makes room, so you see what you grew
  useEffect(() => {
    if (!inView || away) return;
    let t = 0;
    const onTap = (e: MouseEvent) => {
      const el = craft.current;
      if (!el || !(e.target instanceof Element) || e.target.closest("a, button, .ex-card, header, footer, [role='dialog']")) return;
      const r = el.getBoundingClientRect();
      if (e.clientX < r.left - 24 || e.clientX > r.right + 24 || e.clientY < r.top - 24 || e.clientY > r.bottom + 24) return;
      setLifting(true);
      window.clearTimeout(t);
      t = window.setTimeout(() => setLifting(false), 2600);
    };
    window.addEventListener("click", onTap);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("click", onTap);
    };
  }, [inView, away]);

  return (
    <div
      ref={wrap}
      className={`zep zep-from-${z.from} zep-dock-${z.dock ?? "right"} zep-at-${z.id}${inView && built ? " is-in" : ""}${away ? " is-away" : ""}${lifting ? " is-lifting" : ""}`}
      style={{ ["--zep-w" as string]: `${z.width ?? 510}px` }}
    >
      <div className="zep-flight">
        <div ref={craft} className="zep-craft" style={{ aspectRatio: `${sp.w} / ${sp.h}` }}>
          <picture>
            <source type="image/avif" srcSet={sp.src.replace(/\.webp$/, ".avif")} />
            <img
              ref={(img) => {
                if (img?.complete && img.naturalWidth > 0) setBuilt(true);
              }}
              src={sp.src}
              alt=""
              width={sp.w}
              height={sp.h}
              className="zep-art"
              style={flip ? { transform: "scaleX(-1)" } : undefined}
              loading="lazy"
              decoding="async"
              onLoad={() => setBuilt(true)}
            />
          </picture>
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
            <img src={z.poster} alt="" loading="lazy" decoding="async" />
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
      {open && (
        <Theater
          z={z}
          from={open}
          onClosed={() => {
            setOpen(null);
            // the button is still behind the closing theater for this frame
            requestAnimationFrame(() => opener.current?.focus({ preventScroll: true }));
          }}
        />
      )}
    </div>
  );
}
