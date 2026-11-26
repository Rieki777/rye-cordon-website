/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The selected thing's sheet on a phone. It rises over the tabs, at half the
 * screen, and stops where the tabs begin, so the map above stays in view and
 * a thumb can still drag the thing it is reading about. A tap on the grip (or
 * a drag up) gives it the whole screen; a drag down gives the map back, and a
 * second drag down closes it.
 *
 * It is not modal: nothing behind it is locked, Escape closes it, and its
 * Close button sits in the same place every time. It is a labeled region,
 * placed in the page right after the map, so Tab reaches it next.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { Button } from "@/components/wedding/kit";

export type SheetHeight = "half" | "full";

export interface DetailSheetProps {
  open: boolean;
  title: string;
  height: SheetHeight;
  onHeight: (h: SheetHeight) => void;
  onClose: () => void;
  /** the element whose top the half sheet stops at (the tab bar) */
  anchor: React.RefObject<HTMLElement | null>;
  children?: ReactNode;
}

/** Where the half sheet's top edge sits: where the tabs begin, but never higher than a third of the screen nor lower than two thirds. */
export function halfTop(anchorTop: number, viewH: number): number {
  return Math.round(Math.min(viewH * 0.67, Math.max(viewH * 0.33, anchorTop)));
}

export default function DetailSheet({ open, title, height, onHeight, onClose, anchor, children }: DetailSheetProps) {
  const [top, setTop] = useState<number | null>(null);
  const drag = useRef<{ y: number; moved: boolean } | null>(null);
  const body = useRef<HTMLDivElement>(null);

  // follow the tabs as the page scrolls and the screen turns
  useEffect(() => {
    if (!open) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      const a = anchor.current?.getBoundingClientRect();
      if (a) setTop(halfTop(a.top, window.innerHeight));
    };
    const ask = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    read();
    window.addEventListener("scroll", ask, { passive: true });
    window.addEventListener("resize", ask);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", ask);
      window.removeEventListener("resize", ask);
    };
  }, [open, anchor]);

  // a new thing starts at the top of its sheet
  useEffect(() => {
    body.current?.scrollTo?.({ top: 0 });
  }, [title]);

  if (!open) return null;

  const style = height === "full" ? { top: "4rem" } : top !== null ? { top } : { top: "50dvh" };
  const grow = height === "half";

  return (
    <section
      role="region"
      aria-label={title}
      className="wr-noprint fixed inset-x-0 bottom-0 z-40 flex flex-col rounded-t-2xl border-t-[1.5px] border-[var(--wr-line-strong)] bg-[var(--wr-card)] shadow-[0_-10px_30px_rgba(43,36,25,0.22)]"
      style={style}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div
        className="flex flex-none items-center gap-2 border-b border-[var(--wr-line)] px-3 pb-1 pt-1"
        style={{ touchAction: "none" }}
        onPointerDown={(e) => {
          drag.current = { y: e.clientY, moved: false };
        }}
        onPointerMove={(e) => {
          if (drag.current && Math.abs(e.clientY - drag.current.y) > 8) drag.current.moved = true;
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (!d || !d.moved) return;
          const dy = e.clientY - d.y;
          if (dy < -40) onHeight("full");
          else if (dy > 40) {
            if (height === "full") onHeight("half");
            else onClose();
          }
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
      >
        <button
          type="button"
          className="wr-btn wr-btn-quiet !min-w-11 !px-2"
          aria-label={grow ? "Show more of the details" : "Show the map again"}
          aria-expanded={!grow}
          onClick={() => onHeight(grow ? "full" : "half")}
        >
          {grow ? <ChevronUp aria-hidden size={20} /> : <ChevronDown aria-hidden size={20} />}
        </button>
        <h2 className="m-0 line-clamp-2 min-w-0 flex-1 text-lg font-semibold leading-tight">{title}</h2>
        <Button variant="quiet" onClick={onClose}>
          <X aria-hidden size={16} />
          Close
        </Button>
      </div>
      <div ref={body} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-8 pt-2">
        {children}
      </div>
    </section>
  );
}
