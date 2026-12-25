/*
 * The full-screen picture viewer: one picture at a time on a paper mat, over
 * dark soil. It is drawn into the body, over the site bar, and the page behind
 * it is asleep (inert) until it closes, so a screen reader and the Tab key stay
 * inside. Arrow keys, the two big buttons or a swipe turn the pictures; Escape,
 * the cross, a press on the soil or Back closes. Styles: styles/story.css (lb-).
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import "@/styles/story.css";

export interface LightboxImage {
  src: string;
  alt: string;
  /** a few words under the picture */
  caption?: string;
  /** the picture's own size: the mat takes its shape before the picture arrives */
  width?: number;
  height?: number;
  /** shown if the full picture can't be loaded */
  thumb?: string;
}

interface LightboxProps {
  images: readonly LightboxImage[];
  initialIndex: number;
  onClose: () => void;
  /** what the pictures are, for the dialog's name */
  label?: string;
}

/** how far a finger has to travel sideways before it turns the picture */
const SWIPE = 48;
const FADE_MS = 170;

export default function Lightbox({ images, initialIndex, onClose, label = "Pictures" }: LightboxProps) {
  const [index, setIndex] = useState(initialIndex);
  // which way the pictures are turning, so the next one arrives from that side (0 = just opened)
  const [turn, setTurn] = useState<-1 | 0 | 1>(0);
  const [leaving, setLeaving] = useState(false);
  const [broken, setBroken] = useState<Record<number, boolean>>({});
  const box = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const mat = useRef<HTMLElement>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const many = images.length > 1;

  const go = useCallback(
    (by: -1 | 1) => {
      if (images.length < 2) return;
      setTurn(by);
      setIndex((i) => (i + by + images.length) % images.length);
    },
    [images.length],
  );
  const fade = useCallback(() => setLeaving(true), []);
  // Back closes the picture and stays on the page, as it does for a film (living/VideoZeppelin.tsx): the viewer is a step in
  // the history, and every way of closing goes back over it
  const going = useRef(false);
  const leave = useCallback(() => {
    if (going.current) return; // a second press of the cross must not go back a page
    going.current = true;
    if (history.state?.viewer) history.back();
    else fade();
  }, [fade]);
  useEffect(() => {
    history.pushState({ ...history.state, viewer: true }, "");
    window.addEventListener("popstate", fade);
    return () => window.removeEventListener("popstate", fade);
  }, [fade]);

  // the latest onClose, so a parent that re-renders doesn't restart the fade
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useEffect(() => {
    if (!leaving) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(() => close.current(), still ? 0 : FADE_MS);
    return () => window.clearTimeout(t);
  }, [leaving]);

  // put the page to sleep, take focus, and give both back on the way out
  useLayoutEffect(() => {
    const me = box.current;
    const before = document.activeElement as HTMLElement | null;
    const others = Array.from(document.body.children).filter(
      (el): el is HTMLElement => el instanceof HTMLElement && el !== me && !el.inert && !/^(SCRIPT|STYLE)$/.test(el.tagName),
    );
    const html = document.documentElement;
    const { overflow, scrollbarGutter } = html.style;
    const { paddingRight } = document.body.style;
    // the scrollbar goes with the scrolling, and so does the room the site keeps for it (a pale strip beside
    // the dark). The body takes that room over, so the page behind doesn't shift
    const bar = Math.round(window.innerWidth - html.getBoundingClientRect().width);
    closeButton.current?.focus({ preventScroll: true });
    for (const el of others) el.inert = true;
    html.style.overflow = "hidden";
    html.style.scrollbarGutter = "auto";
    if (bar > 0) document.body.style.paddingRight = `${bar}px`;
    return () => {
      for (const el of others) el.inert = false;
      html.style.overflow = overflow;
      html.style.scrollbarGutter = scrollbarGutter;
      document.body.style.paddingRight = paddingRight;
      before?.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        leave();
      } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        go(e.key === "ArrowRight" ? 1 : -1);
      } else if (e.key === "Tab") {
        const stops = Array.from(box.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
        const first = stops[0];
        const last = stops[stops.length - 1];
        const at = document.activeElement;
        if (!first || !last) return;
        const outside = !box.current?.contains(at);
        if (e.shiftKey ? at === first || outside : at === last || outside) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, leave]);

  // fetch the neighbours, so the next picture is already there
  useEffect(() => {
    if (images.length < 2) return;
    for (const by of [1, -1]) {
      const near = images[(index + by + images.length) % images.length];
      if (near) new Image().src = near.src;
    }
  }, [index, images]);

  // a finger carries the picture with it. A plain tap never travels, so it never turns the page.
  const shift = (x: number) => {
    if (mat.current) mat.current.style.translate = x ? `${x}px 0` : "";
  };
  const onDown = (e: PointerEvent) => {
    if (drag.current) {
      // a second finger is a pinch
      drag.current = null;
      shift(0);
      return;
    }
    if (!many || e.pointerType === "mouse" || !e.isPrimary) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const onMove = (e: PointerEvent) => {
    if (drag.current?.id === e.pointerId) shift((e.clientX - drag.current.x) * 0.6);
  };
  const onUp = (e: PointerEvent) => {
    const from = drag.current;
    if (from?.id !== e.pointerId) return;
    drag.current = null;
    shift(0);
    const dx = e.clientX - from.x;
    if (e.type === "pointerup" && Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(e.clientY - from.y) * 1.2) go(dx < 0 ? 1 : -1);
  };

  const pic = images[index];
  if (!pic) return null;
  const w = pic.width ?? 1280;
  const h = pic.height ?? 720;
  const fallback = broken[index] && pic.thumb;
  // a small old picture may grow a little, never into a blur
  const shape = { "--r": w / h, "--w": `${Math.max(w, 760)}px`, aspectRatio: `${w} / ${h}` } as CSSProperties;

  return createPortal(
    <div
      ref={box}
      className={`lb${leaving ? " is-leaving" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      data-no-sprout=""
    >
      {many && (
        <p className="lb-count">
          <span aria-hidden="true">
            {index + 1} / {images.length}
          </span>
        </p>
      )}
      <button ref={closeButton} type="button" className="lb-btn lb-close" onClick={leave} aria-label="Close the pictures">
        <X aria-hidden="true" />
      </button>

      <div
        className="lb-stage"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onClick={(e) => {
          if (e.target === e.currentTarget) leave();
        }}
      >
        {/* a new key per picture, so each one fades in as itself */}
        <figure key={index} ref={mat} className="lb-mat" data-turn={turn}>
          <img
            src={fallback || pic.src}
            alt={pic.alt}
            width={w}
            height={h}
            style={shape}
            draggable={false}
            onError={() => pic.thumb && !broken[index] && setBroken((b) => ({ ...b, [index]: true }))}
          />
          {pic.caption && <figcaption>{pic.caption}</figcaption>}
        </figure>
      </div>

      {many && (
        <>
          <button type="button" className="lb-btn lb-prev" onClick={() => go(-1)} aria-label="Previous picture">
            <ChevronLeft aria-hidden="true" />
          </button>
          <button type="button" className="lb-btn lb-next" onClick={() => go(1)} aria-label="Next picture">
            <ChevronRight aria-hidden="true" />
          </button>
        </>
      )}
      {/* turning a picture says which one it is */}
      <p className="sr-only" aria-live="polite">
        {`Picture ${index + 1} of ${images.length}. ${pic.alt}`}
      </p>
    </div>,
    document.body,
  );
}
