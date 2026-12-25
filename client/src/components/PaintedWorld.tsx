/*
 * The painted world behind the site: a full-length watercolor (sky, city of
 * light, meadows, food forest, roots) fixed behind the page. As the reader
 * scrolls from top to bottom the painting travels from its sky to its roots,
 * eased so it glides instead of jumping. One transform per frame, only while
 * moving. It lives in the layout and stays when the page changes: the next
 * page's painting fades in over this one, and the land glides back up to the sky.
 * Reduced motion: no parallax. The painting holds still while the page scrolls
 * over it, then cuts to the depth that matches where you stopped.
 * Phones get the small file through <picture>, and the painting never competes
 * with the page's own content for bandwidth (fetchPriority low).
 * Every painted page is its own garden: the meadows on it are open to plant and
 * build on. That code (the living ground) loads on its own, after the page.
 */

import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { gardenFor } from "@shared/gardens";
import { PAINT_V, publishPaint } from "./living/paint";
import type { PaintingId, World } from "./living/world";

// decoration: if its code doesn't arrive, the page stays as it is, without its garden for this visit
const FieldGuide = lazy(() =>
  import("./living/LivingGround").then((m) => ({ default: m.FieldGuide })).catch(() => ({ default: (() => null) as unknown as typeof import("./living/LivingGround").FieldGuide })),
);

/** one watercolor. It fades in once its picture has arrived, and says so when the fade is over. */
function Watercolor({ painting, onShown }: { painting: PaintingId; onShown: () => void }) {
  const [ready, setReady] = useState(false);
  const shown = useRef(onShown);
  shown.current = onShown;
  useEffect(() => {
    if (!ready) return;
    const t = window.setTimeout(() => shown.current(), 700);
    return () => window.clearTimeout(t);
  }, [ready]);
  const file = (size: "mobile" | "phone" | "full" | "xl", type: "avif" | "webp") => `/images/paintings/${painting}-${size}.${type}?v=${PAINT_V}`;
  return (
    <picture>
      {/* phones see the middle of a painting 1.4 screens wide (styles/frame.css): 1080 pixels for a sharp screen, 720 for the rest */}
      <source media="(max-width: 767px) and (min-resolution: 2dppx)" type="image/avif" srcSet={file("phone", "avif")} />
      <source media="(max-width: 767px)" type="image/avif" srcSet={file("mobile", "avif")} />
      <source media="(max-width: 767px)" srcSet={file("mobile", "webp")} />
      {/* a wide or very sharp screen: the same painting at 2400 wide (scripts/enlarge-painting.py) */}
      <source media="(min-width: 1600px), (min-width: 1024px) and (min-resolution: 1.5dppx)" type="image/avif" srcSet={file("xl", "avif")} />
      {/* wider screens: about 40% fewer bytes as AVIF, the same picture to the eye */}
      <source type="image/avif" srcSet={file("full", "avif")} />
      <img
        ref={(img) => {
          if (img?.complete && img.naturalWidth > 0) setReady(true);
        }}
        className={ready ? "is-in" : undefined}
        src={file("full", "webp")}
        alt=""
        width={1440}
        height={5494}
        decoding="async"
        fetchPriority="low"
        onLoad={() => setReady(true)}
      />
    </picture>
  );
}

export default function PaintedWorld({ painting, ground, path }: World & { path: string }) {
  const track = useRef<HTMLDivElement>(null);
  // the last one is this page's; while it arrives, the page before's is still under it
  const [layers, setLayers] = useState<PaintingId[]>([painting]);
  useEffect(() => {
    setLayers((l) => (l[l.length - 1] === painting ? l : [...l.filter((x) => x !== painting).slice(-1), painting]));
  }, [painting]);
  const garden = gardenFor(path);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduce = mq.matches;
    let current = 0;
    let target = 0;
    let raf = 0;
    let then = 0;
    let ih = 0;
    let iw = 0;
    let il = 0;
    const measure = () => {
      ih = el.offsetHeight;
      iw = el.offsetWidth;
      il = -el.offsetLeft;
      const travel = Math.max(0, ih - window.innerHeight);
      // the painting reaches its roots as the footer arrives, so the soil
      // shows in the open strip above the footer instead of behind it
      const foot = document.querySelector<HTMLElement>("footer");
      const end = foot
        ? foot.getBoundingClientRect().top + window.scrollY - window.innerHeight
        : document.documentElement.scrollHeight - window.innerHeight;
      const scrollable = Math.max(1, end);
      const down = Math.min(1, Math.max(0, window.scrollY / scrollable));
      // Media scrolls inside its own frame: there the painting follows the pieces, and the last of the way is the page's
      const inner = document.querySelector<HTMLElement>("[data-journey]");
      const run = inner ? inner.scrollHeight - inner.clientHeight : 0;
      const p = inner && run > 0 ? 0.8 * (inner.scrollTop / run) + 0.2 * down : down;
      // on a short page the painting would rush from sky to soil in a few
      // hundred pixels and skip the meadows; it never moves more than three
      // times as fast as the page, and a short page stops before the roots
      // every page reaches at least the first meadow band, even a short one
      const meadow = Math.min(travel, Math.max(0, ih * 0.36 - window.innerHeight * 0.5));
      const reach = run > 0 ? travel : Math.max(meadow, Math.min(travel, scrollable * 3));
      target = p * reach;
      document.documentElement.classList.toggle("paint-short", reach + window.innerHeight * 0.7 < ih * 0.8);
    };
    const apply = (v: number) => {
      el.style.transform = `translate3d(0, ${-v.toFixed(1)}px, 0)`;
      publishPaint(v, ih, iw, il);
    };
    const frame = (now: number) => {
      // the same glide on a 60 Hz and a 120 Hz screen
      const dt = then ? Math.min(50, now - then) : 16.67;
      then = now;
      current += (target - current) * (1 - Math.pow(0.91, dt / 16.67));
      if (Math.abs(target - current) < 0.4) current = target;
      apply(current);
      if (current === target) {
        raf = 0;
        then = 0;
      } else raf = requestAnimationFrame(frame);
    };
    // reduced motion: cut (no slide) to where you stopped, so the meadows and the soil are still there to plant
    let settle = 0;
    const kick = () => {
      measure();
      if (reduce) {
        window.clearTimeout(settle);
        settle = window.setTimeout(() => {
          measure();
          current = target;
          apply(current);
        }, 220);
      } else if (!raf) raf = requestAnimationFrame(frame);
    };
    const onMotionPref = () => {
      reduce = mq.matches;
      kick();
    };
    measure();
    current = target;
    apply(current);
    mq.addEventListener?.("change", onMotionPref);
    // capture: a scroll inside a frame doesn't bubble
    window.addEventListener("scroll", kick, { passive: true, capture: true });
    window.addEventListener("resize", kick);
    // content can grow (lazy sections, images) or change with the page; re-measure when it does, in a frame of its own:
    // measuring can change the footer's height, and a watcher must not change what it is watching
    let own = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(own);
      own = requestAnimationFrame(kick);
    });
    ro.observe(document.body);
    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(own);
      window.clearTimeout(settle);
      document.documentElement.classList.remove("paint-short");
      mq.removeEventListener?.("change", onMotionPref);
      window.removeEventListener("scroll", kick, true);
      window.removeEventListener("resize", kick);
      ro.disconnect();
    };
  }, []);

  return (
    <>
      <div className={`fj-painting${ground ? "" : " no-ground"}`} data-painting={painting} aria-hidden="true">
        <div ref={track} className={`fj-track is-${layers[0]}`}>
          {layers.map((id, i) => (
            <Watercolor
              key={id}
              painting={id}
              onShown={() => {
                if (i > 0) setLayers((l) => (l[l.length - 1] === id ? [id] : l));
              }}
            />
          ))}
        </div>
      </div>
      {ground && (
        <Suspense fallback={null}>
          <FieldGuide key={garden} painting={painting} garden={garden} />
        </Suspense>
      )}
    </>
  );
}
