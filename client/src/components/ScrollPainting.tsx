/*
 * A full-length watercolor (sky, city of light, meadows, food forest, roots)
 * fixed behind the page. As the reader scrolls from top to bottom, the
 * painting travels from its sky to its roots, eased with a gentle lerp so it
 * glides instead of jumping. One transform per frame, only while moving.
 * Reduced motion: no parallax. The painting holds still at its sky, like a
 * fixed backdrop, while the page scrolls over it.
 * Phones get the small file through <picture>, and the painting never
 * competes with the page's own content for bandwidth (fetchPriority low).
 * Every painting carries its own living ground: the meadows on it are open to
 * plant and build on, and each painting keeps its own garden.
 */

import { useEffect, useRef } from "react";
import { PAINT_V, publishPaint } from "@/components/living/forest";
import { FieldGuide } from "@/components/living/LivingGround";
import { gardenFor } from "@shared/gardens";
import { useLocation } from "wouter";
import "@/styles/living.css";

export { PAINT_V };

export type PaintingId = "golden" | "coastal" | "cascadia";

const ALT: Record<PaintingId, string> = {
  golden: "",
  coastal: "",
  cascadia: "",
};

export default function ScrollPainting({
  painting,
  garden = true,
}: {
  painting: PaintingId;
  garden?: boolean;
}) {
  const imgRef = useRef<HTMLImageElement>(null);
  // every painted page is its own garden
  const [path] = useLocation();
  const gardenId = gardenFor(path);

  useEffect(() => {
    const img = imgRef.current;
    if (!img) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduce = mq.matches;
    let current = 0;
    let target = 0;
    let raf = 0;

    let ih = 0;
    let iw = 0;
    const measure = () => {
      ih = img.offsetHeight;
      iw = img.offsetWidth;
      const travel = Math.max(0, ih - window.innerHeight);
      // the painting reaches its roots as the footer arrives, so the soil
      // shows in the open strip above the footer instead of behind it
      const foot = document.querySelector<HTMLElement>("footer");
      const end = foot
        ? foot.getBoundingClientRect().top + window.scrollY - window.innerHeight
        : document.documentElement.scrollHeight - window.innerHeight;
      const scrollable = Math.max(1, end);
      const p = Math.min(1, Math.max(0, window.scrollY / scrollable));
      // on a short page the painting would rush from sky to soil in a few
      // hundred pixels and skip the meadows; it never moves more than three
      // times as fast as the page, and a short page stops before the roots
      // every page reaches at least the first meadow band, even a short one
      const meadow = Math.min(travel, Math.max(0, ih * 0.36 - window.innerHeight * 0.5));
      const reach = Math.max(meadow, Math.min(travel, scrollable * 3));
      target = p * reach;
      document.documentElement.classList.toggle("paint-short", reach + window.innerHeight * 0.7 < ih * 0.8);
    };

    const apply = (v: number) => {
      img.style.transform = `translate3d(0, ${-v.toFixed(1)}px, 0)`;
      publishPaint(v, ih, iw);
    };

    const frame = () => {
      current += (target - current) * 0.09;
      if (Math.abs(target - current) < 0.4) current = target;
      apply(current);
      raf = current === target ? 0 : requestAnimationFrame(frame);
    };

    // reduced motion: no parallax while you scroll. The painting holds still,
    // then cuts (no slide) to the depth that matches where you stopped, so the
    // meadows and the soil are still there to plant.
    let settleT = 0;
    const kick = () => {
      measure();
      if (reduce) {
        clearTimeout(settleT);
        settleT = window.setTimeout(() => {
          measure();
          current = target;
          apply(current);
        }, 220);
        return;
      }
      if (!raf) raf = requestAnimationFrame(frame);
    };

    const onLoad = () => {
      measure();
      current = target;
      apply(current);
    };

    const onMotionPref = () => {
      reduce = mq.matches;
      kick();
    };

    if (img.complete) onLoad();
    mq.addEventListener?.("change", onMotionPref);
    img.addEventListener("load", onLoad);
    window.addEventListener("scroll", kick, { passive: true });
    window.addEventListener("resize", kick);
    // content can grow (lazy sections, images); re-measure when it does
    const ro = new ResizeObserver(kick);
    ro.observe(document.body);

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(settleT);
      document.documentElement.classList.remove("paint-short");
      img.removeEventListener("load", onLoad);
      mq.removeEventListener?.("change", onMotionPref);
      window.removeEventListener("scroll", kick);
      window.removeEventListener("resize", kick);
      ro.disconnect();
    };
  }, [painting]);

  return (
    <>
      <div className="fj-painting" data-painting aria-hidden="true">
        <picture>
          {/* phones: same 720w pixels as the WebP, about 30% fewer bytes as AVIF */}
          <source
            media="(max-width: 767px)"
            type="image/avif"
            srcSet={`/images/paintings/${painting}-mobile.avif?v=${PAINT_V}`}
          />
          <source
            media="(max-width: 767px)"
            srcSet={`/images/paintings/${painting}-mobile.webp?v=${PAINT_V}`}
          />
          {/* wider screens: about 40% fewer bytes as AVIF, the same picture to the eye */}
          <source type="image/avif" srcSet={`/images/paintings/${painting}-full.avif?v=${PAINT_V}`} />
          <img
            ref={imgRef}
            src={`/images/paintings/${painting}-full.webp?v=${PAINT_V}`}
            alt={ALT[painting]}
            decoding="async"
            fetchPriority="low"
          />
        </picture>
      </div>
      {garden && <FieldGuide key={gardenId} painting={painting} garden={gardenId} />}
    </>
  );
}
