/*
 * Marks an element `is-away` while it is off screen, so an animation that
 * never ends can rest there. One small breathing dot out of sight kept the
 * whole page drawing, sixty times a second, for as long as it was open.
 */

import { useEffect, useRef } from "react";

export function useAway<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => el.classList.toggle("is-away", !e.isIntersecting), { rootMargin: "120px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return ref;
}
