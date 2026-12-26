/*
 * The painted world behind the site: a full-length watercolor fixed behind the
 * page, another place for every part of the site (living/world.ts). As the
 * reader scrolls from top to bottom the painting travels from its first scene
 * to its last, eased so it glides instead of jumping. One transform per frame,
 * only while moving. It lives in the layout and stays when the page changes:
 * the next page's painting fades in over this one while the land glides back up.
 * Paintings differ in height, so each one hangs in a frame of its own shape and
 * travels its own way: neither is stretched, and neither jumps.
 * A visit to the front door begins in the sky, among the planets, and comes down
 * to the land. Every other page opens on its own land at once: the three tall
 * paintings share that sky, and with it in front they all looked like one place.
 * Reduced motion: no parallax. The painting holds still while the page scrolls
 * over it, then cuts to the depth that matches where you stopped.
 * Phones get the small file through <picture>, and the painting never competes
 * with the page's own content for bandwidth (fetchPriority low).
 * Every painted page is its own garden: the meadows on it are open to plant and
 * build on. That code (the living ground) loads on its own, after the page.
 */

import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { gardenFor } from "@shared/gardens";
import { LITE } from "@/lib/lite";
import { PAINT_V, publishPaint } from "./living/paint";
import { SHAPES, hangOver, type PaintingId, type Shape, type World } from "./living/world";

// decoration: if its code doesn't arrive, the page stays as it is, without its garden for this visit
const FieldGuide = lazy(() =>
  import("./living/LivingGround").then((m) => ({ default: m.FieldGuide })).catch(() => ({ default: (() => null) as unknown as typeof import("./living/LivingGround").FieldGuide })),
);

/** one watercolor. It fades in once its picture has arrived, and says when that begins and when the fade is over. */
function Watercolor({ painting, onSeen, onShown }: { painting: PaintingId; onSeen: () => void; onShown: () => void }) {
  const [ready, setReady] = useState(false);
  const tell = useRef({ onSeen, onShown });
  tell.current = { onSeen, onShown };
  useEffect(() => {
    if (!ready) return;
    tell.current.onSeen();
    const t = window.setTimeout(() => tell.current.onShown(), 700);
    return () => window.clearTimeout(t);
  }, [ready]);
  const file = (size: "mobile" | "phone" | "full" | "xl", type: "avif" | "webp") => `/images/paintings/${painting}-${size}.${type}?v=${PAINT_V}`;
  return (
    <picture>
      {/* phones see a part of a painting wider than the screen (styles/frame.css): the first file is for a sharp screen, the second for the rest */}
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
        width={SHAPES[painting].w}
        height={SHAPES[painting].h}
        decoding="async"
        fetchPriority="low"
        onLoad={() => setReady(true)}
      />
    </picture>
  );
}

/** how long the way down from the sky takes, when a visit begins on the home page */
const ARRIVE_MS = 2400;

export default function PaintedWorld({ painting, ground, path }: World & { path: string }) {
  const wall = useRef<HTMLDivElement>(null);
  const hang = useRef<() => void>(() => {});
  // the last one is this page's; while it arrives, what could be seen before is still under it (living/world.ts)
  const [layers, setLayers] = useState([{ id: painting, n: 0 }]);
  const seen = useRef(new Set<number>());
  useEffect(() => {
    setLayers((l) => hangOver(l, painting, seen.current));
  }, [painting]);
  const garden = gardenFor(path);

  useEffect(() => {
    const box = wall.current;
    if (!box) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduce = mq.matches;
    let raf = 0;
    let then = 0;
    /** a painting on the wall: where it is and where it is going, where it starts, how far it goes on this page and how far it could */
    type Hung = { el: HTMLElement; shape: Shape; at: number; to: number; start: number; reach: number; travel: number };
    let hung: Hung[] = [];
    // a visit to the home page begins up in the sky, and waits there until the painting can be seen
    let arriving: "waits" | "comes" | "" = "";
    let left = 0;
    const measure = () => {
      // the painting reaches its end as the footer arrives, so its last scene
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
      const phone = window.matchMedia("(max-width: 767.98px)").matches;
      hung = Array.from(box.children as HTMLCollectionOf<HTMLElement>, (el) => {
        const shape = SHAPES[el.dataset.id as PaintingId];
        const ih = el.offsetHeight;
        const travel = Math.max(0, ih - window.innerHeight);
        // (where the garden rests, on the gift pages, the painting keeps its whole sky)
        const start = box.classList.contains("no-ground") ? 0 : Math.min(travel, ih * shape.start[phone ? 1 : 0]);
        // on a short page the painting would rush from sky to soil in a few
        // hundred pixels and skip the meadows; it never moves more than three
        // times as fast as the page, and a short page stops before the end
        // every page reaches at least the first open land, even a short one
        const meadow = Math.min(travel, Math.max(start, ih * shape.meadow - window.innerHeight * 0.5));
        const reach = run > 0 ? travel : Math.max(meadow, Math.min(travel, start + scrollable * 3));
        const was = hung.find((h) => h.el === el);
        return { el, shape, start, reach, travel, to: start + p * (reach - start), at: was ? was.at : NaN };
      });
      for (const [i, h] of hung.entries()) {
        if (!Number.isNaN(h.at)) continue;
        // a new one joins at the same share of its way as the one under it, and they glide up together
        const under = hung[i - 1];
        h.at = under && !reduce ? h.travel * (under.travel ? under.at / under.travel : 0) : h.to;
      }
      const mine = hung[hung.length - 1];
      const root = document.documentElement.classList;
      root.toggle("paint-short", mine.reach + window.innerHeight * 0.7 < mine.el.offsetHeight * 0.8);
      // grass, a lake or a stream at its foot: nothing there for the mycelium
      root.toggle("paint-bare", !mine.shape.soil);
    };
    /** how much of the way from the sky down to its place the land still has to come */
    const above = (now: number) => {
      if (arriving !== "comes") return arriving ? 1 : 0;
      const t = Math.min(1, Math.max(0, (now - left) / ARRIVE_MS));
      if (t === 1) arriving = "";
      return 1 - t * t * (3 - 2 * t);
    };
    const apply = () => {
      const lift = above(performance.now());
      hung.forEach((h, i) => {
        const v = h.at - lift * h.start;
        h.el.style.transform = `translate3d(0, ${-v.toFixed(1)}px, 0)`;
        // the garden stands on this page's painting
        if (i === hung.length - 1) publishPaint(v, h.el.offsetHeight, h.el.offsetWidth, -h.el.offsetLeft);
      });
    };
    const frame = (now: number) => {
      // the same glide on a 60 Hz and a 120 Hz screen
      const dt = then ? Math.min(50, now - then) : 16.67;
      then = now;
      let still = true;
      for (const h of hung) {
        h.at += (h.to - h.at) * (1 - Math.pow(0.91, dt / 16.67));
        if (Math.abs(h.to - h.at) < 0.4) h.at = h.to;
        else still = false;
      }
      apply();
      if (still && arriving !== "comes") {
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
          for (const h of hung) h.at = h.to;
          apply();
        }, 220);
      } else if (!raf) raf = requestAnimationFrame(frame);
    };
    const onMotionPref = () => {
      reduce = mq.matches;
      kick();
    };
    measure();
    apply();
    const come = () => {
      if (arriving !== "waits") return;
      arriving = "comes";
      left = performance.now() + 400; // its picture is still fading in
      kick();
    };
    // a painting was hung or taken down: it gets its place before anyone sees it
    hang.current = () => {
      if (arriving === "waits") come();
      measure();
      apply();
      kick();
    };
    // Someone who comes back halfway down the page is already there
    const first = garden === "home" ? box.querySelector("img") : null;
    if (first && !reduce && !LITE && hung[0].start && window.scrollY < 8) {
      arriving = "waits";
      apply();
      if (first.complete && first.naturalWidth) come();
      else first.addEventListener("load", come, { once: true });
    }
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
      hang.current = () => {};
      document.documentElement.classList.remove("paint-short", "paint-bare");
      mq.removeEventListener?.("change", onMotionPref);
      window.removeEventListener("scroll", kick, true);
      window.removeEventListener("resize", kick);
      ro.disconnect();
    };
  }, []);
  useLayoutEffect(() => hang.current(), [layers]);

  return (
    <>
      <div ref={wall} className={`fj-painting${ground ? "" : " no-ground"}`} data-painting={painting} aria-hidden="true">
        {layers.map(({ id, n }) => (
          <div key={n} data-id={id} className={`fj-track is-${id}`}>
            {/* once it covers everything, what lay under it is taken down */}
            <Watercolor painting={id} onSeen={() => seen.current.add(n)} onShown={() => setLayers((l) => (l[0].n < n ? l.filter((x) => x.n >= n) : l))} />
          </div>
        ))}
      </div>
      {ground && (
        <Suspense fallback={null}>
          <FieldGuide key={garden} painting={painting} garden={garden} />
        </Suspense>
      )}
    </>
  );
}
