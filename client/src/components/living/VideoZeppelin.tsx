/*
 * A video zeppelin: as you reach a section, a big airship flies in from the
 * side carrying a theater screen. Tap the screen and the film opens.
 * Reduced motion: it's simply there, no flight.
 */

import { useEffect, useRef, useState } from "react";
import { Play, X, ArrowUpRight } from "lucide-react";
import { SPRITES, type Zeppelin } from "@/data/zeppelins";

export default function VideoZeppelin({ z }: { z: Zeppelin }) {
  const wrap = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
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
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      opener.current?.focus();
    };
  }, [open]);

  return (
    <div ref={wrap} className={`zep zep-from-${z.from} zep-at-${z.section} ${inView ? "is-in" : ""}`}>
      <div className="zep-flight">
        <div className="zep-craft" style={{ aspectRatio: `${sp.w} / ${sp.h}` }}>
          <img src={sp.src} alt="" aria-hidden="true" className="zep-art" style={flip ? { transform: "scaleX(-1)" } : undefined} loading="lazy" decoding="async" />
          <button
            ref={opener}
            type="button"
            className="zep-screen"
            style={{ left: `${(flip ? 1 - sx - sw : sx) * 100}%`, top: `${sy * 100}%`, width: `${sw * 100}%`, height: `${sh * 100}%` }}
            onClick={() => setOpen(true)}
            aria-label={z.youtubeId ? `Play the film: ${z.title}` : `${z.title}: the film is landing soon`}
          >
            <img src={z.poster} alt="" loading="lazy" decoding="async" />
            <span className="zep-play" aria-hidden="true">
              <Play className="w-5 h-5" fill="currentColor" />
            </span>
          </button>
          <span className="zep-caption" aria-hidden="true">
            {z.youtubeId ? `now showing: ${z.caption}` : `${z.caption}, landing soon`}
          </span>
        </div>
      </div>

      {open && (
        <div className="zep-modal" role="dialog" aria-modal="true" aria-label={z.title} onClick={() => setOpen(false)}>
          <div className="zep-modal-box" onClick={(e) => e.stopPropagation()}>
            <button ref={closeBtn} type="button" className="zep-close" onClick={() => setOpen(false)} aria-label="Close the film">
              <X className="w-5 h-5" />
            </button>
            {z.youtubeId ? (
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${z.youtubeId}?autoplay=1&rel=0&modestbranding=1&playsinline=1`}
                title={z.title}
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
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
            <p className="zep-modal-title mpe-mono">{z.title}</p>
          </div>
        </div>
      )}
    </div>
  );
}
