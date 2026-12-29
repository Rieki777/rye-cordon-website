/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The ways of looking at the map: the season, the years, the names, the
 * layers and the map key. None of them changes the design. On a phone they
 * are the View tab. On a wide screen they are one slim bar above the map, and
 * the layers and the key open from it in a small popover.
 */

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Layers } from "lucide-react";
import { Button, Check } from "@/components/wedding/kit";
import { MapKey, PartnerHealingKey } from "@/components/wedding/map";
import { HEALING_PARTNERS } from "@shared/wedding/healingPartners";
import type { Layer, Plan, Season, Years } from "@shared/wedding/types";
import { RULING_TAG } from "@shared/wedding/ruling";
import LayerToggles, { type LayerToggleInfo } from "./LayerToggles";

export const SEASONS: { value: Season; label: string }[] = [
  { value: "spring", label: "Spring" },
  { value: "summer", label: "Summer" },
  { value: "autumn", label: "Fall" },
  { value: "winter", label: "Winter" },
];
/** "Now, 5, 20, 50, 150 years": the unit follows the row, and each button says its own in full to a screen reader. */
export const YEARS: { value: Years; label: string; ariaLabel: string }[] = [
  { value: 0, label: "Now", ariaLabel: "Now, the day it is planted" },
  { value: 5, label: "5", ariaLabel: "5 years" },
  { value: 20, label: "20", ariaLabel: "20 years" },
  { value: 50, label: "50", ariaLabel: "50 years" },
  { value: 150, label: "150", ariaLabel: "150 years" },
];

export interface ViewControlsProps {
  plan: Plan;
  ground?: string | null;
  season: Season;
  onSeason: (s: Season) => void;
  years: Years;
  onYears: (y: Years) => void;
  /** the legend of the years row: "Years from planting" */
  yearsLabel: string;
  labels: boolean;
  onLabels: (on: boolean) => void;
  /** the tag of its ruling body on each plant: shown or not, and the way to change it */
  ruling?: boolean;
  onRuling?: (on: boolean) => void;
  layers: LayerToggleInfo[];
  hidden: Layer[];
  onToggle: (layer: Layer, show: boolean) => void;
  onShowAll: () => void;
  /** lane 4: the reader is a partner, so the map key may use the partners' own words (R-18) */
  partner?: boolean;
  /** "panel": the phone's View tab; "bar": the slim bar above a wide map */
  look: "panel" | "bar";
}

/** A row of small choices, each a real button that says whether it is pressed. */
function Row<T extends string | number>({ label, options, value, onChange, unit, compact }: { label: string; options: { value: T; label: string; ariaLabel?: string }[]; value: T; onChange: (v: T) => void; unit?: string; compact?: boolean }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className={compact ? "flex items-center gap-2" : "flex flex-col gap-1"}>
      <span id={id} className={compact ? "sr-only" : "wr-label m-0"}>
        {label}
      </span>
      <div className="flex flex-wrap items-center gap-1">
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={o.value === value}
            aria-label={o.ariaLabel}
            onClick={() => onChange(o.value)}
            className={`wr-seg-btn whitespace-nowrap ${compact ? "!min-h-11 !px-2 !text-[15px]" : "!px-3"}`}
          >
            {o.label}
          </button>
        ))}
        {unit ? (
          <span aria-hidden className="ml-1 text-[15px] text-[var(--wr-soft)]">
            {unit}
          </span>
        ) : null}
      </div>
    </div>
  );
}

export default function ViewControls(p: ViewControlsProps) {
  // R-18: the partners' own words for the healing whole reach the key from here, never from the key itself
  const key = (
    <PartnerHealingKey.Provider value={p.partner ? HEALING_PARTNERS.key : null}>
      <MapKey plan={p.plan} ground={p.ground} forPartners={!!p.partner} />
    </PartnerHealingKey.Provider>
  );
  const rulingCheck = p.onRuling ? <Check label={RULING_TAG.toggle} hint={RULING_TAG.toggleHint} checked={!!p.ruling} onChange={(e) => p.onRuling?.(e.target.checked)} /> : null;
  if (p.look === "panel") {
    return (
      <section aria-labelledby="view-head" className="flex flex-col gap-4">
        <h2 id="view-head" className="sr-only">
          How the map looks
        </h2>
        <Row label="Season" options={SEASONS} value={p.season} onChange={p.onSeason} />
        <Row label={p.yearsLabel} options={YEARS} value={p.years} onChange={p.onYears} unit="years" />
        <Check label="Names" hint="Write each plant's name beside it on the map." checked={p.labels} onChange={(e) => p.onLabels(e.target.checked)} />
        {rulingCheck}
        <LayerToggles layers={p.layers} hidden={p.hidden} onToggle={p.onToggle} onShowAll={p.onShowAll} />
        <section aria-labelledby="key-head" className="flex flex-col gap-2">
          <h3 id="key-head" className="wr-label m-0">
            The map key
          </h3>
          {key}
        </section>
      </section>
    );
  }
  return (
    // one row above the map: the season, the years, the names, and the layers and key at its right end
    <div role="group" aria-label="How the map looks" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border-[1.5px] border-[var(--wr-line)] bg-[var(--wr-card)] px-2 py-1">
      <Row label="Season" options={SEASONS} value={p.season} onChange={p.onSeason} compact />
      <Row label={p.yearsLabel} options={YEARS} value={p.years} onChange={p.onYears} unit="years" compact />
      {/* centred on its row like the buttons beside it; the box's own small lift is for a label of two lines (ME-13) */}
      <Check label="Names" checked={p.labels} onChange={(e) => p.onLabels(e.target.checked)} className="!min-h-11 !items-center !py-0 [&>input]:!mt-0" />
      {/* a short word on the button keeps the bar to one row; its name for a screen reader stays whole */}
      <Popover label={p.hidden.length ? `Key, ${p.hidden.length} hidden` : "Key"} ariaLabel={p.hidden.length ? `Layers and key, ${p.hidden.length} hidden` : "Layers and key"}>
        <div className="flex flex-col gap-3">
          {rulingCheck}
          <LayerToggles layers={p.layers} hidden={p.hidden} onToggle={p.onToggle} onShowAll={p.onShowAll} />
          <div className="flex flex-col gap-2">
            <p className="wr-label m-0">The map key</p>
            {key}
          </div>
        </div>
      </Popover>
    </div>
  );
}

/**
 * A small panel that opens under its button. Escape or a tap elsewhere closes it, and focus goes back to the button.
 * `float`: the panel is drawn over everything on the page, at its button, instead of inside the box the button is in (lane 4:
 * in the map's full screen on a phone the layer's own box would cut it off, and a thing's details sheet lies over that box).
 * Floating, it takes focus when it opens (on its first choice that can be taken), and Tab past either end of it closes it
 * and gives focus back to the button. It opens under its button, or above it when the screen has more room there, and is
 * never taller than that room.
 * Any panel closes once focus arrives on something outside it and its button (a thing on the map, a sheet that opens),
 * whether or not focus was ever in it, so no panel is left open behind what a person is now in. Escape closes it while
 * focus is in it, on its button or nowhere (a tap may leave focus nowhere), before anything under it (a sheet, the map's
 * full screen) closes on the same press.
 */
export function Popover({ label, ariaLabel, children, align = "end", up = false, icon = true, className, float = false }: { label: string; ariaLabel?: string; children: React.ReactNode; align?: "start" | "end"; up?: boolean; icon?: boolean; className?: string; float?: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const [at, setAt] = useState<{ top?: number; bottom?: number; left: number; right: number; room: number } | null>(null);
  const shutRef = useRef(() => {});
  // focus in the panel, on its button, or nowhere (the page itself): the places a panel's Escape and its focus belong to
  const ours = () => {
    const a = document.activeElement;
    return !a || a === document.body || !!box.current?.contains(a) || !!panel.current?.contains(a);
  };
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (box.current?.contains(t) || panel.current?.contains(t)) return;
      setOpen(false);
    };
    // Escape closes the open panel first while focus is in it, on its button or nowhere, and nothing under it (a sheet, the
    // map's full screen) closes on the same press; focus anywhere else keeps its own Escape (a dialog, a name card)
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || !ours()) return;
      // a dialog open over the page that the panel is not in takes its own Escape
      if (Array.from(document.querySelectorAll("dialog[open], [role=dialog]")).some((d) => d.getClientRects().length > 0 && !d.contains(panel.current))) return;
      e.preventDefault();
      e.stopPropagation();
      shutRef.current();
    };
    // focus arriving anywhere outside the panel and its button closes it, whether or not focus was ever in it (a button
    // clicked in Safari never takes focus, so a menu opened by a pointer and left by the keyboard has none to lose)
    const moved = (e: FocusEvent) => {
      const t = e.target as Node | null;
      if (!t || t === document.body || box.current?.contains(t) || panel.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", moved);
    window.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("focusin", moved);
      window.removeEventListener("keydown", esc, true);
    };
  }, [open]);
  // floating: at its button wherever the button is now (under it, or above it when there is more room above), and kept
  // there while anything scrolls or the window changes; never taller than the room it has, so its last choice is on screen
  useLayoutEffect(() => {
    if (!open || !float) return;
    const place = () => {
      const r = btn.current?.getBoundingClientRect();
      if (!r) return;
      const below = window.innerHeight - r.bottom - 12;
      const above = r.top - 12;
      const need = panel.current?.scrollHeight ?? 0;
      const side = { left: r.left, right: window.innerWidth - r.right };
      if (need > below && above > below) setAt({ ...side, bottom: window.innerHeight - r.top + 4, room: above });
      else setAt({ ...side, top: r.bottom + 4, room: below });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    const first = Array.from(panel.current?.querySelectorAll<HTMLElement>("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])") ?? []).find((el) => !el.hasAttribute("disabled"));
    first?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, float]);
  const shut = () => {
    const back = ours();
    setOpen(false);
    if (back) btn.current?.focus();
  };
  shutRef.current = shut;
  const panelEl = (
    <div
      ref={panel}
      id={id}
      hidden={!open}
      data-wr-over-map={float ? "" : undefined}
      className={`${float ? "fixed z-[70] overflow-y-auto" : `absolute z-30 ${up ? "bottom-full mb-1" : "top-full mt-1"} ${align === "end" ? "right-0" : "left-0"}`} w-[min(22rem,calc(100vw-2rem))] rounded-xl border-[1.5px] border-[var(--wr-line-strong)] bg-[var(--wr-card)] p-3 shadow-lg`}
      style={float && at ? { top: at.top, bottom: at.bottom, maxHeight: at.room, ...(align === "end" ? { right: at.right } : { left: at.left }) } : undefined}
      /* floating over everything, a choice made in it closes it, so what the choice brings (a question, a sheet) is not under it;
         focus then goes where the choice took it (a question takes it), or back to the button, never to the page itself */
      onClick={
        float
          ? (e) => {
              if (!(e.target as Element).closest("button, a")) return;
              setOpen(false);
              window.requestAnimationFrame(() => {
                const a = document.activeElement;
                if ((!a || a === document.body || panel.current?.contains(a)) && btn.current?.isConnected) btn.current.focus({ preventScroll: true });
              });
            }
          : undefined
      }
      onKeyDown={
        float
          ? (e) => {
              if (e.key !== "Tab") return;
              const all = Array.from(panel.current?.querySelectorAll<HTMLElement>("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])") ?? []).filter((el) => !el.hasAttribute("disabled"));
              const edge = e.shiftKey ? all[0] : all[all.length - 1];
              if (!edge || document.activeElement === edge) {
                e.preventDefault();
                shut();
              }
            }
          : undefined
      }
    >
      {children}
    </div>
  );
  return (
    <div
      ref={box}
      className={`relative ${align === "end" ? "ml-auto" : ""} ${className ?? ""}`}
    >
      <Button ref={btn} variant="quiet" className="!min-h-11 whitespace-nowrap" aria-label={ariaLabel} aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
        {icon ? <Layers aria-hidden size={16} /> : null}
        {label}
        <ChevronDown aria-hidden size={16} className={`transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
      </Button>
      {float && typeof document !== "undefined" ? createPortal(panelEl, document.body) : panelEl}
    </div>
  );
}
