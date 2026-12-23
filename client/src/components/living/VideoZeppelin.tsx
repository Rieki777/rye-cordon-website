/*
 * A video zeppelin: as you reach a section, a big airship flies in from the
 * side carrying a theater screen. Tap the screen and the film opens.
 * Reduced motion: it's simply there, no flight.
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
    return JSON.parse(localStorage.getItem("mpe-films") ?? "[]") as string[];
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

export default function VideoZeppelin({ z }: { z: Zeppelin }) {
  const wrap = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const openedAt = useRef(0);
  const [inView, setInView] = useState(false);
  const [open, setOpen] = useState(false);
  const sp = SPRITES[z.sprite];
  const [sx, sy, sw, sh] = sp.screen;
  // the art faces one way; flip it so it always flies nose first
  const flip = (z.from === "left" && sp.faces === "left") || (z.from === "right" && sp.faces === "right");

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setInView(true);
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -18% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!open) return;
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return setOpen(false);
      if (e.key !== "Tab") return;
      // keep focus inside the film while it's open
      const box = closeBtn.current?.closest(".zep-modal-box");
      const items = box ? Array.from(box.querySelectorAll<HTMLElement>("button, a[href], iframe")) : [];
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
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const app = document.getElementById("root");
    app?.setAttribute("inert", "");
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      app?.removeAttribute("inert");
      opener.current?.focus();
    };
  }, [open]);

  return (
    <div
      ref={wrap}
      className={`zep zep-from-${z.from} zep-dock-${z.dock ?? "right"} zep-at-${z.id} ${inView ? "is-in" : ""}`}
      style={{ ["--zep-w" as string]: `${z.width ?? 510}px` }}
    >
      <div className="zep-flight">
        <div className="zep-craft" style={{ aspectRatio: `${sp.w} / ${sp.h}` }}>
          <img src={sp.src} alt="" aria-hidden="true" className="zep-art" style={flip ? { transform: "scaleX(-1)" } : undefined} loading="lazy" decoding="async" />
          <button
            ref={opener}
            type="button"
            className={`zep-screen${sp.round ? " is-round" : ""}`}
            style={{ left: `${(flip ? 1 - sx - sw : sx) * 100}%`, top: `${sy * 100}%`, width: `${sw * 100}%`, height: `${sh * 100}%` }}
            onClick={() => {
              openedAt.current = Date.now();
              setOpen(true);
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
              <span className="zep-soon-tag mpe-mono" aria-hidden="true">
                landing soon
              </span>
            )}
          </button>
          <span className="zep-caption" aria-hidden="true">
            {z.youtubeId ? `now showing: ${z.caption}` : z.caption}
          </span>
        </div>
      </div>

      {open && createPortal(
        <div className="zep-modal" role="dialog" aria-modal="true" aria-label={z.title} onClick={() => Date.now() - openedAt.current > 400 && setOpen(false)}>
          <div className="zep-modal-box" onClick={(e) => e.stopPropagation()}>
            {/* focus guards: tabbing off either end of the film loops back inside */}
            <span
              tabIndex={0}
              aria-hidden="true"
              onFocus={(e) => {
                const items = e.currentTarget.parentElement!.querySelectorAll<HTMLElement>("button, a[href], iframe");
                items[items.length - 1]?.focus();
              }}
            />
            <button ref={closeBtn} type="button" className="zep-close" onClick={() => setOpen(false)} aria-label="Close the film">
              <X className="w-5 h-5" />
            </button>
            {z.youtubeId ? (
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${z.youtubeId}?autoplay=1&rel=0&modestbranding=1&playsinline=1`}
                title={z.title}
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              />
            ) : (
              <div className="zep-soon">
                <img src={z.poster} alt="" />
                <div>
                  <p className="mpe-hand text-3xl">this film is still in the hold.</p>
                  <p className="mpe-soft mt-2">The ship's film lands here soon. Until then, come aboard the real one.</p>
                  {z.link && (
                    <a href={z.link.href} target="_blank" rel="noopener noreferrer" className="mpe-btn mpe-btn-gold mt-4">
                      {z.link.label}
                      <ArrowUpRight className="w-4 h-4" />
                    </a>
                  )}
                </div>
              </div>
            )}
            <div className="zep-modal-foot">
              <p className="zep-modal-title mpe-mono">{z.title}</p>
              {z.youtubeId && z.link && (
                <a href={z.link.href} target="_blank" rel="noopener noreferrer" className="mpe-btn mpe-btn-ghost !py-2">
                  {z.link.label}
                  <ArrowUpRight className="w-4 h-4" />
                </a>
              )}
            </div>
            <span tabIndex={0} aria-hidden="true" onFocus={() => closeBtn.current?.focus()} />
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
