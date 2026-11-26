/** @jsxRuntime automatic @jsxImportSource react */
/*
 * A rail beside the wide map: it stays under the site's bar while the page
 * moves, scrolls on its own, and when there is more below than fits, a soft
 * fade at its foot says so, so a card is never cut off mid-line without a cue.
 */

import { useCallback, useEffect, useRef, useState, type ReactNode, type Ref } from "react";

/** True when a scroll box has more than a few pixels still hidden below. */
export function moreBelow(box: { scrollHeight: number; scrollTop: number; clientHeight: number }): boolean {
  return box.scrollHeight - box.scrollTop - box.clientHeight > 4;
}

export function ScrollFade({ children, className, bodyRef }: { children: ReactNode; className?: string; bodyRef?: Ref<HTMLDivElement> }) {
  const box = useRef<HTMLDivElement | null>(null);
  const [more, setMore] = useState(false);
  const read = useCallback(() => {
    const el = box.current;
    if (el) setMore(moreBelow(el));
  }, []);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    // what is inside grows and shrinks as cards open and close
    for (const c of Array.from(el.children)) ro.observe(c);
    const mo = typeof MutationObserver === "undefined" ? null : new MutationObserver(read);
    mo?.observe(el, { childList: true, subtree: true });
    return () => {
      ro.disconnect();
      mo?.disconnect();
    };
  }, [read]);
  const setRef = (el: HTMLDivElement | null) => {
    box.current = el;
    if (typeof bodyRef === "function") bodyRef(el);
    else if (bodyRef) (bodyRef as { current: HTMLDivElement | null }).current = el;
  };
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div ref={setRef} onScroll={read} className={`min-h-0 flex-1 overflow-y-auto overscroll-y-contain ${className ?? ""}`}>
        {children}
      </div>
      <div
        aria-hidden
        data-rail-fade={more ? "on" : "off"}
        className={`pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[var(--wr-paper)] to-transparent transition-opacity duration-200 ${more ? "opacity-100" : "opacity-0"}`}
      />
    </div>
  );
}
