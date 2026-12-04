/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The tabs of the design stage. On a phone four tabs sit in one bar under
 * the map: Plant, View, Land and Grow. Beside the map on a wide screen the
 * right rail has three: Details, Land and Grow. They are real tabs: arrow
 * keys move between them, and each panel stays in the page (hidden while
 * another is open), so what was typed or opened in one is still there when
 * you come back.
 *
 * Which tab was open is remembered for as long as the browser tab lives.
 */

import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { oneOf, useRemembered } from "./hooks";

export const PHONE_TABS = ["plant", "view", "land", "grow"] as const;
export type PhoneTab = (typeof PHONE_TABS)[number];
export const SIDE_TABS = ["details", "land", "grow"] as const;
export type SideTab = (typeof SIDE_TABS)[number];

export const TAB_NAMES: Record<PhoneTab | SideTab, string> = { plant: "Plant", view: "View", land: "Land", grow: "Grow", details: "Details" };

const phoneKey = (planId: string) => `wr-design-tab:${planId}`;
const sideKey = (planId: string) => `wr-design-side:${planId}`;

/** The phone's tab, remembered for this browser tab. Plant is open the first time. */
export function usePhoneTab(planId: string, initial: PhoneTab = "plant") {
  return useRemembered<PhoneTab>(phoneKey(planId), initial, oneOf(PHONE_TABS));
}
/** The right rail's tab, remembered for this browser tab. Details is open the first time. */
export function useSideTab(planId: string, initial: SideTab = "details") {
  return useRemembered<SideTab>(sideKey(planId), initial, oneOf(SIDE_TABS));
}
export const rememberKeys = { phone: phoneKey, side: sideKey };

export interface TabsProps<T extends string> {
  tabs: readonly T[];
  value: T;
  onChange: (t: T) => void;
  /** names the tab list for a screen reader */
  label: string;
  /** a panel for each tab; every panel stays in the page */
  panels: Record<T, ReactNode>;
  /** "bar": the phone's bar of equal tabs; "rail": the wide screen's tabs above the right rail */
  look: "bar" | "rail";
  /** something that sits at the end of the bar, outside the tab list (the phone's More) */
  end?: ReactNode;
  /** where the bar goes: the panels can be drawn elsewhere by `TabPanels` */
  barOnly?: boolean;
  className?: string;
  barRef?: React.Ref<HTMLDivElement>;
  /** the same id prefix the matching TabPanels uses */
  idBase?: string;
  /** what each tab is called, when it is not one of the stage's own tabs (an item's Design details and its registry) */
  names?: Partial<Record<T, string>>;
}

export function tabIds(base: string, t: string) {
  return { tab: `${base}-tab-${t}`, panel: `${base}-panel-${t}` };
}

/** The bar of tabs. */
export function TabBar<T extends string>({ tabs, value, onChange, label, look, end, className, barRef, idBase, names }: Omit<TabsProps<T>, "panels" | "barOnly">) {
  const auto = useId().replace(/:/g, "");
  const base = idBase ?? auto;
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const n = tabs.length;
    const to = e.key === "ArrowRight" ? (i + 1) % n : e.key === "ArrowLeft" ? (i - 1 + n) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    onChange(tabs[to]);
    refs.current[tabs[to]]?.focus();
  };
  const bar = look === "bar";
  return (
    <div ref={barRef} className={`flex items-stretch gap-1 ${bar ? "rounded-xl border-[1.5px] border-[var(--wr-line-strong)] bg-[var(--wr-card)] p-1" : "border-b-[1.5px] border-[var(--wr-line)]"} ${className ?? ""}`}>
      <div role="tablist" aria-label={label} className="flex min-w-0 flex-1 items-stretch gap-1">
        {tabs.map((t, i) => {
          const on = t === value;
          const ids = tabIds(base, t);
          return (
            <button
              key={t}
              ref={(el) => {
                refs.current[t] = el;
              }}
              type="button"
              role="tab"
              id={ids.tab}
              aria-selected={on}
              aria-controls={ids.panel}
              tabIndex={on ? 0 : -1}
              onKeyDown={(e) => onKey(e, i)}
              onClick={() => onChange(t)}
              className={
                bar
                  ? `min-h-11 min-w-0 flex-1 rounded-lg px-1 text-[16px] ${on ? "bg-[var(--wr-forest)] font-semibold text-white" : "text-[var(--wr-ink)] hover:bg-[var(--wr-sage)]"}`
                  : `-mb-[1.5px] min-h-11 flex-1 border-b-[3px] px-2 text-[16px] ${on ? "border-[var(--wr-forest)] font-semibold text-[var(--wr-ink)]" : "border-transparent text-[var(--wr-soft)] hover:text-[var(--wr-ink)]"}`
              }
            >
              {names?.[t] ?? TAB_NAMES[t as PhoneTab | SideTab] ?? t}
            </button>
          );
        })}
      </div>
      {end}
    </div>
  );
}

/** Every panel, each in the page, only the chosen one shown. */
export function TabPanels<T extends string>({ tabs, value, panels, idBase, className }: { tabs: readonly T[]; value: T; panels: Record<T, ReactNode>; idBase: string; className?: string }) {
  return (
    <>
      {tabs.map((t) => {
        const ids = tabIds(idBase, t);
        return (
          <div key={t} role="tabpanel" id={ids.panel} aria-labelledby={ids.tab} hidden={t !== value} tabIndex={-1} className={`outline-none ${className ?? ""}`}>
            {panels[t]}
          </div>
        );
      })}
    </>
  );
}
