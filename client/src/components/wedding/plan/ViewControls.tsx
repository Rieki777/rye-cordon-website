/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The ways of looking at the map: the season, the years, the names, the
 * layers and the map key. None of them changes the design. On a phone they
 * are the View tab. On a wide screen they are one slim bar above the map, and
 * the layers and the key open from it in a small popover.
 */

import { useEffect, useId, useRef, useState } from "react";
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
  /** the books' ruling tag on plants: shown or not, and the way to change it */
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
      <Check label="Names" checked={p.labels} onChange={(e) => p.onLabels(e.target.checked)} className="!min-h-11 !py-0" />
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

/** A small panel that opens under its button. Escape or a tap elsewhere closes it, and focus goes back to the button. */
export function Popover({ label, ariaLabel, children, align = "end", up = false, icon = true, className }: { label: string; ariaLabel?: string; children: React.ReactNode; align?: "start" | "end"; up?: boolean; icon?: boolean; className?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  return (
    <div
      ref={box}
      className={`relative ${align === "end" ? "ml-auto" : ""} ${className ?? ""}`}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          setOpen(false);
          btn.current?.focus();
        }
      }}
    >
      <Button ref={btn} variant="quiet" className="!min-h-11 whitespace-nowrap" aria-label={ariaLabel} aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
        {icon ? <Layers aria-hidden size={16} /> : null}
        {label}
        <ChevronDown aria-hidden size={16} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </Button>
      <div
        id={id}
        hidden={!open}
        className={`absolute z-30 w-[min(22rem,calc(100vw-2rem))] rounded-xl border-[1.5px] border-[var(--wr-line-strong)] bg-[var(--wr-card)] p-3 shadow-lg ${align === "end" ? "right-0" : "left-0"} ${up ? "bottom-full mb-1" : "top-full mt-1"}`}
      >
        {children}
      </div>
    </div>
  );
}
