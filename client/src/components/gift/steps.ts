/* Moving between the steps of a gift: each new step starts at its own title, for the eye, the keyboard and a screen reader. */

import { useEffect, useRef, useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";
/** whether this visitor asked for less motion, now and if they change their mind */
export const useCalm = () =>
  useSyncExternalStore(
    (tell) => {
      const m = window.matchMedia(QUERY);
      m.addEventListener("change", tell);
      return () => m.removeEventListener("change", tell);
    },
    () => window.matchMedia(QUERY).matches,
    () => false, // drawn without a browser (the tests)
  );

/**
 * A ref for a step's title. When the step arrives because of a press, the page
 * goes to its top and the title takes the focus (the pressed button is gone).
 * On a first page load nothing moves.
 */
export function useArrive<T extends HTMLElement>(arriving: boolean) {
  const title = useRef<T>(null);
  const go = useRef(arriving);
  useEffect(() => {
    if (!go.current) return;
    // "instant": the site's smooth scrolling would glide past the thing it is going to
    window.scrollTo({ top: 0, behavior: "instant" });
    title.current?.focus({ preventScroll: true });
  }, []);
  return title;
}

/** put on a title that takes focus: it is a place to start reading, never a control, so it wears no ring */
export const stepTitle = { tabIndex: -1, "data-step-title": "" } as const;
