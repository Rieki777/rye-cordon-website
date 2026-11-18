/*
 * A full-length watercolor (sky, village, food forest, roots and mycelium)
 * fixed behind the page. As the reader scrolls from top to bottom, the
 * painting travels from its sky to its roots, eased with a gentle lerp so it
 * glides instead of jumping. One transform per frame, only while moving.
 * Reduced motion: it still follows the scroll, without easing.
 */

import { useEffect, useRef } from "react";
import { publishPaint } from "@/components/living/forest";

export type PaintingId = "golden" | "coastal" | "cascadia";

const ALT: Record<PaintingId, string> = {
  golden: "",
  coastal: "",
  cascadia: "",
};

export default function ScrollPainting({ painting }: { painting: PaintingId }) {
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const img = imgRef.current;
    if (!img) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let current = 0;
    let target = 0;
    let raf = 0;

    let ih = 0;
    let iw = 0;
    const measure = () => {
      ih = img.offsetHeight;
      iw = img.offsetWidth;
      const travel = Math.max(0, ih - window.innerHeight);
      const scrollable = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const p = Math.min(1, Math.max(0, window.scrollY / scrollable));
      target = p * travel;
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

    const kick = () => {
      measure();
      if (reduce) {
        current = target;
        apply(current);
        return;
      }
      if (!raf) raf = requestAnimationFrame(frame);
    };

    const onLoad = () => {
      measure();
      current = target;
      apply(current);
    };

    if (img.complete) onLoad();
    img.addEventListener("load", onLoad);
    window.addEventListener("scroll", kick, { passive: true });
    window.addEventListener("resize", kick);
    // content can grow (lazy sections, images); re-measure when it does
    const ro = new ResizeObserver(kick);
    ro.observe(document.body);

    return () => {
      cancelAnimationFrame(raf);
      img.removeEventListener("load", onLoad);
      window.removeEventListener("scroll", kick);
      window.removeEventListener("resize", kick);
      ro.disconnect();
    };
  }, [painting]);

  return (
    <div className="fj-painting" aria-hidden="true">
      <img
        ref={imgRef}
        src={`/images/paintings/${painting}-full.webp`}
        srcSet={`/images/paintings/${painting}-mobile.webp 720w, /images/paintings/${painting}-full.webp 1440w`}
        sizes="100vw"
        alt={ALT[painting]}
        decoding="async"
        fetchPriority="high"
      />
    </div>
  );
}
