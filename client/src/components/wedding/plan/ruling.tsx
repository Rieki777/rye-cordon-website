/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The ruling tag: a small quiet chip with a body's name and a tiny drawn
 * glyph, on the plants the books name. It is the books' teaching, so its
 * name for a screen reader says so in words ("Ruled by Venus, the books
 * say"). Whether the tags show is a choice in the View controls, remembered
 * for this browser: on for a wedding design, off for a land design, until a
 * person says otherwise. The filter ("By ruling body") is one chip per body.
 */

import { useCallback, useSyncExternalStore } from "react";
import { plantById, type RulingId } from "@shared/wedding/plants";
import { RULING_ORDER, RULING_SHORT, RULING_TAG, rulingLabel } from "@shared/wedding/ruling";

/** A tiny drawn glyph for each body, in the chip's own ink. */
export function RulingGlyph({ id, size = 14 }: { id: RulingId; size?: number }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden focusable="false" className="flex-none">
      {id === "sun" ? (
        <g {...common}>
          <circle cx={8} cy={8} r={2.8} fill="currentColor" />
          <path d="M8 1.5v1.8M8 12.7v1.8M1.5 8h1.8M12.7 8h1.8M3.4 3.4l1.3 1.3M11.3 11.3l1.3 1.3M12.6 3.4l-1.3 1.3M4.7 11.3l-1.3 1.3" />
        </g>
      ) : id === "moon" ? (
        <path d="M11.8 10.6A5.2 5.2 0 0 1 5.4 3.3a5.4 5.4 0 1 0 6.4 7.3z" fill="currentColor" stroke="currentColor" strokeWidth={1} strokeLinejoin="round" />
      ) : id === "venus" ? (
        <g {...common}>
          <circle cx={8} cy={5.4} r={3} />
          <path d="M8 8.4v5.6M5.7 11.6h4.6" />
        </g>
      ) : id === "mars" ? (
        <g {...common}>
          <circle cx={6.4} cy={9.6} r={3.2} />
          <path d="M8.8 7.2l4.4-4.4M9.4 2.8h3.8v3.8" />
        </g>
      ) : (
        <g {...common}>
          <circle cx={8} cy={7.6} r={2.4} />
          <path d="M5.6 1.6a2.4 2.4 0 0 0 4.8 0M8 10v4.4M6 12.4h4" />
        </g>
      )}
    </svg>
  );
}

/** The chip. Quiet on purpose: no fill louder than the paper, small type, the glyph and one word. */
export function RulingChip({ id, className = "" }: { id: RulingId; className?: string }) {
  return (
    <span
      role="img"
      aria-label={rulingLabel(id)}
      title={rulingLabel(id)}
      data-ruling={id}
      className={`inline-flex items-center gap-1 rounded-full border border-[var(--wr-line)] bg-transparent px-2 py-0.5 align-middle text-[12.5px] leading-tight text-[var(--wr-soft)] ${className}`}
    >
      <RulingGlyph id={id} />
      <span aria-hidden>{RULING_SHORT[id]}</span>
    </span>
  );
}

/** The chip of a plant in the library, or nothing when the books do not name it or the tags are off. */
export function PlantRulingChip({ plantId, on, className }: { plantId: string | undefined; on: boolean; className?: string }) {
  const id = on ? plantById(plantId)?.ruling : undefined;
  return id ? <RulingChip id={id} className={className} /> : null;
}

/* ---------------- whether the tags show: one choice, kept for this browser ---------------- */

const KEY = (kind: string) => `sol:ruling-tags:${kind}`;
const listeners = new Set<() => void>();

function read(kind: string): "on" | "off" | null {
  try {
    const v = window.localStorage.getItem(KEY(kind));
    return v === "on" || v === "off" ? v : null;
  } catch {
    return null;
  }
}
function write(kind: string, on: boolean) {
  try {
    window.localStorage.setItem(KEY(kind), on ? "on" : "off");
  } catch {
    /* a private window: the choice lasts until the page is closed */
    memory[kind] = on ? "on" : "off";
  }
  listeners.forEach((l) => l());
}
const memory: Record<string, "on" | "off"> = {};

/** The default: on for a wedding design, off for a land design. */
export const rulingDefault = (kind: string | undefined) => kind === "wedding";

/** Whether the tags show for this kind of design, and the way to change it. */
export function useRulingTags(kind: string | undefined): [boolean, (on: boolean) => void] {
  const k = kind ?? "land";
  const snap = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => read(k) ?? memory[k] ?? "default",
    () => "default",
  );
  const on = snap === "default" ? rulingDefault(k) : snap === "on";
  const set = useCallback((v: boolean) => write(k, v), [k]);
  return [on, set];
}

/** In the library, which has no design: the tags show unless a person turned them off in a design of theirs. */
export function useRulingTagsInLibrary(): boolean {
  const stored = (k: string) => read(k) ?? memory[k];
  return stored("wedding") !== "off" && stored("land") !== "off";
}

/* ---------------- the filter ---------------- */

/** "By ruling body": one chip per body, pressed when chosen, pressed again to clear. */
export function RulingFilter({ value, onChange, className = "" }: { value: RulingId | null; onChange: (v: RulingId | null) => void; className?: string }) {
  return (
    <div role="group" aria-label={RULING_TAG.filter} className={`flex flex-wrap items-center gap-2 ${className}`}>
      {RULING_ORDER.map((id) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          aria-label={`${RULING_SHORT[id]}, the books' plants for it`}
          onClick={() => onChange(value === id ? null : id)}
          className="wr-seg-btn inline-flex items-center gap-1.5 !px-3"
        >
          <RulingGlyph id={id} />
          {RULING_SHORT[id]}
        </button>
      ))}
    </div>
  );
}
