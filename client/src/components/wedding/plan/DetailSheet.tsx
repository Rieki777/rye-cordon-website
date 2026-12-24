/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The selected thing's sheet on a phone. It rises under the tabs, at about half
 * the screen, so the map and the tabs above stay in view and
 * a thumb can still drag the thing it is reading about. A tap on the grip (or
 * a drag up) gives it the whole screen; a drag down gives the map back, and a
 * second drag down closes it.
 *
 * It is not modal: nothing behind it is locked, Escape closes it, and its
 * Close button sits in the same place every time. It is a labeled region,
 * placed in the page right after the map, so Tab reaches it next.
 * Escape closes it from inside it, and from the map spot or the button that
 * opened it. Once it closes, focus goes back to that spot or button, so a
 * keyboard never lands on the bare page.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { Button } from "@/components/wedding/kit";
import { holdInert, releaseInert } from "@/components/wedding/inert";

export type SheetHeight = "half" | "full";

export interface DetailSheetProps {
  open: boolean;
  title: string;
  height: SheetHeight;
  onHeight: (h: SheetHeight) => void;
  onClose: () => void;
  /** the element under which the half sheet starts (the tab bar) */
  anchor: React.RefObject<HTMLElement | null>;
  /** the map above: the half sheet never rises over its foot, where its zoom buttons are */
  floor?: React.RefObject<HTMLElement | null>;
  children?: ReactNode;
}

type Focusable = Element & { focus: (o?: FocusOptions) => void };

/** The element to give focus back to: the one that opened the sheet, or the same map spot drawn again since. */
export function openerNow(el: Focusable | null, hit: string | null, doc: Document = document): Focusable | null {
  if (el && el.isConnected) return el;
  if (hit) return doc.querySelector<SVGGElement>(`[data-hit="${hit.replace(/["\\]/g, "\\$&")}"]`);
  return null;
}

/**
 * Where the half sheet's top edge sits: under the tabs, so a tab can always be
 * tapped, and never higher than a third of the screen. On a short screen the
 * tabs can sit lower than two thirds down, and the sheet still starts under
 * them; it only stops 180 px above the foot, so it keeps room for itself.
 */
export function halfTop(anchorTop: number, viewH: number): number {
  return Math.round(Math.min(viewH - SHEET_ROOM, Math.max(viewH * 0.33, anchorTop)));
}
/** The least the half sheet keeps for itself at the foot of the screen. */
export const SHEET_ROOM = 180;

/** The half sheet's top, kept below the map's foot (its zoom buttons) when there is one. */
export function sheetTop(anchorTop: number, viewH: number, floorBottom?: number): number {
  const t = halfTop(anchorTop, viewH);
  return floorBottom === undefined ? t : Math.round(Math.max(t, Math.min(floorBottom, viewH - 120)));
}
/** The least the sheet keeps at the foot of the screen while the map is full screen: its title and Close. */
export const FULL_SHEET_ROOM = 72;
/**
 * lane 4: the half sheet's top while the map is full screen. The page behind does not scroll then, so tabs that sit low
 * (the line with Done grown to three lines while placing) cannot be brought up above the sheet as on the page: the sheet
 * starts under them instead, so More and the tabs can always be tapped, and keeps only room for its title and Close.
 */
export function fullSheetTop(anchorBottom: number, viewH: number, floorBottom?: number): number {
  return Math.round(Math.min(viewH - FULL_SHEET_ROOM, Math.max(anchorBottom, floorBottom ?? 0)));
}

export default function DetailSheet({ open, title, height, onHeight, onClose, anchor, floor, children }: DetailSheetProps) {
  const [top, setTop] = useState<number | null>(null);
  const drag = useRef<{ y: number; moved: boolean } | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const self = useRef<HTMLElement>(null);
  const opener = useRef<Focusable | null>(null);
  const openerHit = useRef<string | null>(null);
  const close = useRef(onClose);
  close.current = onClose;
  // the height now, for what runs a moment later (a sheet grown just after it opens is not lifted as a half one)
  const heightNow = useRef(height);
  heightNow.current = height;

  // whether the map is full screen now: the sheet's own rules change when it closes (lane 4, the re-read of PR 84)
  const [full, setFull] = useState(() => typeof document !== "undefined" && document.documentElement.hasAttribute("data-wr-map-full"));
  useEffect(() => {
    const html = document.documentElement;
    const mo = new MutationObserver(() => setFull(html.hasAttribute("data-wr-map-full")));
    mo.observe(html, { attributes: true, attributeFilter: ["data-wr-map-full"] });
    setFull(html.hasAttribute("data-wr-map-full"));
    return () => mo.disconnect();
  }, []);

  // remember what opened the sheet (a map spot, or a list row's Edit button), and what it moves to while open
  useEffect(() => {
    if (!open) return;
    const a = document.activeElement;
    // a sheet over this one (a dialog such as "What is it?") is never what opened it
    if (a && a !== document.body && !self.current?.contains(a) && !a.closest("dialog[open], [role=dialog]") && "focus" in a) {
      opener.current = a as Focusable;
      openerHit.current = a.getAttribute("data-hit");
    }
  }, [open, title]);

  // once it closes, focus goes back to what opened it, unless it already moved somewhere on purpose
  useEffect(() => {
    if (open) return;
    const back = openerNow(opener.current, openerHit.current);
    opener.current = null;
    openerHit.current = null;
    const a = document.activeElement;
    if (back && (!a || a === document.body)) back.focus({ preventScroll: true });
  }, [open]);

  // Escape on the map spot or the button that opened it closes the sheet too; a map that closed its own name card first keeps the sheet
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const t = e.target instanceof Element ? e.target : null;
      if (!t || self.current?.contains(t)) return;
      // a dialog open over the page takes its own Escape (lane 4: with this sheet open on a phone, "What is it?" needed two)
      if (t.closest("dialog[open], [role=dialog]")) return;
      // in the map's full screen the sheet lies over the layer: Escape there closes the sheet before full screen (lane 4)
      // anywhere in the layer: its tools, the map's own buttons (Zoom in, Close full screen), what is drawn over it
      // (focus on the page itself counts too: a tap can leave it there, and full screen must not close over the sheet)
      const inLayer = document.documentElement.hasAttribute("data-wr-map-full") && (t === document.body || !!t.closest(".wr-frame-full, aside[data-wr-full-slot], [data-wr-over-map]"));
      if (t === opener.current || t.closest("[data-hit]") || inLayer) {
        e.preventDefault();
        close.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // follow the tabs as the page scrolls and the screen turns
  useEffect(() => {
    if (!open) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      const a = anchor.current?.getBoundingClientRect();
      const f = floor?.current?.getBoundingClientRect();
      // the half sheet starts under the tabs, so a tab can still be tapped (and the map's zoom buttons stay clear)
      const floorAt = f && f.height > 0 ? f.bottom : undefined;
      if (a) setTop(document.documentElement.hasAttribute("data-wr-map-full") ? fullSheetTop(a.bottom, window.innerHeight, floorAt) : sheetTop(a.bottom, window.innerHeight, floorAt));
    };
    const ask = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    // tabs that sit lower than the sheet can start (a short screen, or a page not yet scrolled) are brought up just
    // enough to sit above it, so the sheet never covers them and the thing chosen on the map stays in view
    // (never while a map is full screen: the page behind it stays where it was)
    // The lift glides as the page's own scrolls do ("auto" follows the site's smooth scrolling, and a person who asked
    // for less motion gets none), to one place on the page: asked again while it glides (the settling passes below), it
    // goes to the same place, never a second lift on top of the first (lane 4, CP-F1 and the read of PR 101: an instant
    // lift jumped the page 300 px in a frame). What brings a focused stop out from under the sheet stays instant.
    const lift = () => {
      const a0 = anchor.current?.getBoundingClientRect();
      if (a0 && a0.height > 0 && heightNow.current === "half" && a0.bottom > window.innerHeight - SHEET_ROOM + 1 && !document.documentElement.hasAttribute("data-wr-map-full"))
        window.scrollTo({ top: Math.round(window.scrollY + a0.bottom - (window.innerHeight - SHEET_ROOM)), behavior: "auto" });
    };
    lift();
    // and again while the page settles: full screen closing puts the tabs and the page's scroll back over the next moments
    // (lane 4, the re-read of PR 84: the half sheet then lay over the tabs). Only in these first 600 ms after it opens or
    // full screen ends, and never once the person has moved the page or pressed a key themselves (the third read: a
    // scroll of their own was undone)
    let theirs = false;
    const mine = () => {
      theirs = true;
    };
    for (const t of ["wheel", "touchmove", "keydown"] as const) window.addEventListener(t, mine, { capture: true, passive: true });
    const settles = [50, 150, 300, 600].map((ms) =>
      window.setTimeout(() => {
        if (!theirs) lift();
        ask();
      }, ms),
    );
    read();
    // capture: the full screen layer's own box scrolls too, and its tabs with it
    window.addEventListener("scroll", ask, { passive: true, capture: true });
    window.addEventListener("resize", ask);
    // the pinned block above can grow (a question under the map, a tool's line): follow it
    const box = anchor.current?.parentElement;
    const ro = box && typeof ResizeObserver !== "undefined" ? new ResizeObserver(ask) : null;
    if (box) ro?.observe(box);
    return () => {
      ro?.disconnect();
      if (frame) cancelAnimationFrame(frame);
      for (const t of settles) window.clearTimeout(t);
      for (const t of ["wheel", "touchmove", "keydown"] as const) window.removeEventListener(t, mine, { capture: true });
      window.removeEventListener("scroll", ask, { capture: true });
      window.removeEventListener("resize", ask);
    };
    // (again when full screen opens or closes: the tabs move between the layer and the page, so their box is another's)
  }, [open, anchor, floor, full]);

  // lane 4 (QA3-01): the sheet covers what is under it, so the keyboard and a screen reader go into it and not behind it.
  // When it opens, focus moves to its title, unless it came from a spot on the map (the map stays above a half sheet, and
  // the arrow keys there move the thing); growing or lowering it leaves focus where it is.
  useEffect(() => {
    if (!open) return;
    const a = document.activeElement;
    if (!(a instanceof Element && a.closest("[data-hit]"))) self.current?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  }, [open]);

  // While it is open, what it covers is inert, both ways from it: everything around it, but never the site's own bar, a
  // dialog, or a live region where the page says what happened (taken apart down to them, so a panel that holds a dialog
  // is inert all around it), and above a half sheet, never the map and the tabs. Not while the map is full screen, whose
  // layer keeps the page out of reach; when full screen closes with the sheet still open, it takes over. What the page
  // adds later (Undo on the line after Duplicate, a question) is taken in as it comes. Each part holds its own inert, so
  // neither this nor full screen frees what the other holds. (Chromium gives an SVG element no `inert`: the walk never has
  // to hold one whole, as the map sits inside an HTML frame that is held or spared whole.) A rebuild holds and frees only
  // what changed.
  useEffect(() => {
    if (!open || full) return;
    const sheet = self.current;
    if (!sheet) return;
    const SPARE = "[data-site-bar], dialog, [role=dialog], [role=status], [role=alert], [aria-live]";
    const me = {};
    let held = new Set<Element>();
    const whole = (el: Element) => {
      if (el.matches(SPARE) || /^(STYLE|SCRIPT|LINK|TEMPLATE)$/.test(el.tagName)) return true;
      const tabs = anchor.current;
      const map = floor?.current;
      return heightNow.current === "half" && ((!!tabs && el.contains(tabs)) || (!!map && el.contains(map)));
    };
    const want = (el: Element, into: Set<Element>) => {
      if (whole(el)) return;
      if (el.querySelector(SPARE)) {
        for (const child of Array.from(el.children)) want(child, into);
        return;
      }
      into.add(el);
    };
    const build = () => {
      const next = new Set<Element>();
      for (let el: Element | null = sheet; el && el !== document.body; el = el.parentElement) {
        for (const sib of Array.from(el.parentElement?.children ?? [])) if (sib !== el) want(sib, next);
      }
      for (const el of Array.from(held)) if (!next.has(el)) releaseInert(el, me);
      const kept = new Set<Element>();
      for (const el of Array.from(next)) if (held.has(el) || holdInert(el, me)) kept.add(el);
      held = kept;
    };
    const release = () => {
      for (const el of Array.from(held)) releaseInert(el, me);
      held = new Set();
    };
    build();
    // focus that comes to something the sheet lies over (the tabs pushed down as the keyboard goes up the page into the
    // map) brings it up above the sheet, so focus is never hidden under it
    // Only for what moves with the page: never for something fixed over it (the site's menu, a dialog), which a scroll
    // does not move (the third read: the page ran away by 2,000 px over 8 Tabs through the site's menu), and a scroll
    // that did not move the thing is taken back
    const fixedOver = (t: Element) => {
      if (t.closest("dialog, [role=dialog], [data-site-bar]")) return true;
      for (let a: Element | null = t; a && a !== document.body; a = a.parentElement) if (getComputedStyle(a).position === "fixed") return true;
      return false;
    };
    // where a half sheet's top will be once the page has moved up by `by`: it follows the tabs and the map's foot, so a
    // scroll that clears its top now can find it risen over the same stop a frame later (lane 4, CP-F1: Plant)
    const topAfter = (by: number, now: number) => {
      const a = anchor.current?.getBoundingClientRect();
      const f = floor?.current?.getBoundingClientRect();
      if (heightNow.current !== "half" || !a || !(a.height > 0)) return now;
      return sheetTop(a.bottom - by, window.innerHeight, f && f.height > 0 ? f.bottom - by : undefined);
    };
    const bringUp = (t: Element) => {
      const r = t.getBoundingClientRect();
      const top = sheet.getBoundingClientRect().top;
      if (!(r.height > 0 && r.bottom > top - 4 && r.top < window.innerHeight)) return;
      let by = r.bottom - top + 8;
      for (let i = 0; i < 3; i++) {
        const more = r.bottom - topAfter(by, top) + 8;
        if (more <= by) break;
        by = more;
      }
      window.scrollBy({ top: by, behavior: "instant" });
      if (Math.abs(t.getBoundingClientRect().top - r.top) < 1) window.scrollBy({ top: -by, behavior: "instant" });
    };
    // the browser's own scroll to what took focus can glide too (WebKit, with the site's smooth scrolling, for more than
    // half a second): what was in sight as focus came can end under the sheet, so the sheet looks again once the page has
    // stood still for three frames (1.5 s at most), while focus is still there (lane 4, CP-F1 on the iPhone 13)
    let settle = 0;
    // a finger or a mouse gives focus as it presses, a moment before its click. Moving the page then slid the thing from
    // under the finger, and the click landed beside it: a tab half under the sheet took the tap and did nothing. What is
    // pressed was in sight to be pressed, so only the focus a key or the page itself moves is brought up.
    let press = 0;
    const pressed = () => {
      window.clearTimeout(press);
      press = window.setTimeout(() => (press = 0), 1000);
    };
    const clicked = () => {
      window.clearTimeout(press);
      press = 0;
    };
    const reveal = (e: FocusEvent) => {
      const t = e.target instanceof Element ? e.target : null;
      if (press || !t || sheet.contains(t) || t === document.body || fixedOver(t)) return;
      bringUp(t);
      if (settle) cancelAnimationFrame(settle);
      let was = window.scrollY;
      let still = 0;
      const end = performance.now() + 1500;
      const look = () => {
        settle = 0;
        if (document.activeElement !== t) return;
        still = window.scrollY === was ? still + 1 : 0;
        was = window.scrollY;
        if (still >= 3) bringUp(t);
        else if (performance.now() < end) settle = requestAnimationFrame(look);
      };
      settle = requestAnimationFrame(look);
    };
    document.addEventListener("focusin", reveal);
    document.addEventListener("pointerdown", pressed, true);
    document.addEventListener("click", clicked, true);
    let frame = 0;
    const mo = new MutationObserver((records) => {
      if (records.every((r) => sheet.contains(r.target))) return;
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0;
        build();
      });
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      document.removeEventListener("focusin", reveal);
      document.removeEventListener("pointerdown", pressed, true);
      document.removeEventListener("click", clicked, true);
      window.clearTimeout(press);
      if (settle) cancelAnimationFrame(settle);
      if (frame) cancelAnimationFrame(frame);
      release();
    };
  }, [open, full, height, anchor, floor]);

  // a new thing starts at the top of its sheet
  useEffect(() => {
    body.current?.scrollTo?.({ top: 0 });
  }, [title]);

  if (!open) return null;

  const style = height === "full" ? { top: "4rem" } : top !== null ? { top } : { top: "50dvh" };
  const grow = height === "half";

  return (
    <section
      ref={self}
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
        <h2 tabIndex={-1} className="m-0 line-clamp-2 min-w-0 flex-1 text-lg font-semibold leading-tight outline-none focus-visible:underline">{title}</h2>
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
