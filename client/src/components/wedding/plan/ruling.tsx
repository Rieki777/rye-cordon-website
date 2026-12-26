/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The ruling tag: a small quiet chip with a body's name and a tiny drawn
 * glyph, on the plants given to it: by a story of the books, or else by an old
 * English herbal (Culpeper, 1653). Its name for a screen reader says whose word
 * it is ("Ruled by the Sun, a story in Book 1 says", "Ruled by Venus, an old
 * English herbal says"). Whether the tags show is a choice in the View
 * controls, remembered for this browser: on for a wedding design, off for a
 * land design, until a person says otherwise. The filter ("By ruling body") is
 * one chip per body.
 */

import { useCallback, useSyncExternalStore } from "react";
import { plantById, type RulingFrom, type RulingId } from "@shared/wedding/plants";
import { RULING_ORDER, RULING_SHORT, RULING_TAG, rulingGroup, rulingLabel } from "@shared/wedding/ruling";

/**
 * A tiny glyph for each body, in the chip's own ink, drawn as a hand draws it:
 * each round is one loop that does not quite close on itself, each stroke
 * bends a little, and every end is round, so it sits with the handwriting.
 */
export function RulingGlyph({ id, size = 14 }: { id: RulingId; size?: number }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden focusable="false" className="flex-none">
      {id === "sun" ? (
        <g {...common}>
          <path d="M5.3 7.7C5.2 6.1 6.6 5.1 8.1 5.2C9.7 5.3 10.9 6.5 10.8 8.1C10.7 9.7 9.4 10.9 7.8 10.8C6.3 10.7 5.4 9.4 5.3 7.7Z" fill="currentColor" strokeWidth={0.6} />
          <path d="M8 1.4q.2.9 0 1.9M8.1 12.8q-.2.9 0 1.8M1.4 8.1q.9-.2 1.9 0M12.8 7.9q.9.2 1.8 0M3.3 3.5q.8.4 1.3 1.3M11.4 11.3q.4.8 1.3 1.2M12.7 3.3q-.8.5-1.3 1.4M4.7 11.4q-.5.8-1.4 1.2" />
        </g>
      ) : id === "moon" ? (
        <path d="M11.9 10.4C9.2 10.9 6.3 9.3 5.6 6.6C5.3 5.4 5.4 4.2 5.9 3.2C3.9 3.9 2.6 6 2.9 8.3C3.3 11.3 6 13.4 9 13C10.3 12.8 11.3 12 12.1 10.9C12.2 10.6 12.1 10.4 11.9 10.4Z" fill="currentColor" stroke="currentColor" strokeWidth={0.9} strokeLinejoin="round" />
      ) : id === "venus" ? (
        <g {...common}>
          <path d="M8.3 2.5C6.5 2.3 5 3.6 5 5.3C5 7.1 6.3 8.4 8 8.4C9.8 8.4 11.1 7 11 5.3C10.9 3.8 9.9 2.8 8.6 2.4" />
          <path d="M8 8.5Q8.25 11.2 8 14M5.7 11.5Q8 11.95 10.4 11.6" />
        </g>
      ) : id === "mars" ? (
        <g {...common}>
          <path d="M6.7 6.4C4.8 6.2 3.2 7.7 3.2 9.6C3.2 11.5 4.7 12.9 6.5 12.8C8.4 12.7 9.7 11.2 9.6 9.4C9.5 7.9 8.5 6.8 7.1 6.3" />
          <path d="M8.9 7.2Q10.9 4.8 13.1 2.9M9.5 2.9Q11.4 2.6 13.2 2.8Q13.5 4.7 13.2 6.5" />
        </g>
      ) : id === "jupiter" ? (
        <g {...common}>
          <path d="M3.6 4.6C4.1 2.9 6 2.2 7.3 3.2C8.8 4.4 8 6.7 6.4 8.1C5.5 8.9 4.5 9.5 3.4 9.8Q8 10.1 12.8 9.7" />
          <path d="M10.4 3Q10.7 8.4 10.4 13.6" />
        </g>
      ) : id === "saturn" ? (
        <g {...common}>
          <path d="M3.9 4.1Q6.2 3.7 8.6 4M6.1 1.9Q6.4 6.6 6.1 11.4" />
          <path d="M6.2 8C7.3 6.4 9.5 5.9 10.7 7.1C11.9 8.4 11 10 10.1 11.2C9.4 12.2 9.8 13.7 11.7 13.5" />
        </g>
      ) : (
        <g {...common}>
          <path d="M8.3 5.2C6.8 5 5.6 6.2 5.6 7.6C5.6 9 6.7 10.1 8.1 10C9.5 9.9 10.5 8.8 10.4 7.4C10.3 6.2 9.5 5.4 8.6 5.1" />
          <path d="M5.5 1.7C5.6 3.2 6.7 4.1 8 4.1C9.4 4.1 10.4 3.1 10.5 1.6M8 10.1Q8.25 12.2 8 14.4M6 12.5Q8 12.1 10 12.4" />
        </g>
      )}
    </svg>
  );
}

/**
 * The chip. Quiet on purpose: no fill louder than the paper, small type, the glyph and one word. `compact` (a
 * palette tile on a phone) is the glyph alone in a small ring, with its words in its name and title. `from` is whose
 * word a plant's tag is; over a group of plants, which may come from both, there is none.
 */
export function RulingChip({ id, from, className = "", compact = false }: { id: RulingId; from?: RulingFrom; className?: string; compact?: boolean }) {
  const name = from ? rulingLabel(id, from) : rulingGroup(id);
  return (
    <span
      role="img"
      aria-label={name}
      title={name}
      data-ruling={id}
      className={`inline-flex max-w-full items-center rounded-full border border-[var(--wr-line)] bg-transparent align-middle text-[12.5px] leading-tight text-[var(--wr-soft)] ${compact ? "p-[3px]" : "gap-1 px-2 py-0.5"} ${className}`}
    >
      <RulingGlyph id={id} />
      {compact ? null : <span aria-hidden>{RULING_SHORT[id]}</span>}
    </span>
  );
}

/** The chip of a plant in the library, or nothing when it has no body or the tags are off. */
export function PlantRulingChip({ plantId, on, className, compact }: { plantId: string | undefined; on: boolean; className?: string; compact?: boolean }) {
  const p = on ? plantById(plantId) : undefined;
  return p?.ruling ? <RulingChip id={p.ruling} from={p.ruledIn} className={className} compact={compact} /> : null;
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

/** The default: on for a wedding design (and a couple already together), off for a land design. */
export const rulingDefault = (kind: string | undefined) => kind !== "land";

/**
 * Whether the tags show for this kind of design, and the way to change it. Callers pass `plan.kind`, which only a
 * land design has ("land"): a wedding has none, so no kind is a wedding's.
 */
export function useRulingTags(kind: string | undefined): [boolean, (on: boolean) => void] {
  const k = kind ?? "wedding";
  const snap = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    // a wedding's choice was kept under "land" until it had a key of its own: honoured until the wedding key is written
    () => read(k) ?? memory[k] ?? (k === "wedding" ? (read("land") ?? memory.land) : undefined) ?? "default",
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
          aria-label={rulingGroup(id)}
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
