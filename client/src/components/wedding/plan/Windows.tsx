/** @jsxRuntime automatic @jsxImportSource react */
/*
 * "Which sides have windows that open?" Eight compass sides as toggles around
 * a small drawing of the building. Each is a 44 px button. The drawing is
 * round unless the building was made long, and the sides are placed the way
 * the map is turned, so the toggle for the north side sits where north is on
 * the map. One change goes out each time: `item.update` with the sides.
 */

import { COMPASS, type Compass, type Item } from "@shared/wedding/types";
import { SIDE_WORD, isRound, sideCell, toggleSide } from "./nature";

export const WINDOWS_WHY = "I ask so I can work out which way the breeze comes into the house, and where a fragrant plant would send its scent in.";

function Drawing({ item }: { item: Pick<Item, "area"> }) {
  const w = item.area?.w ?? 6;
  const h = item.area?.h ?? 6;
  // round unless it was made long; a long one keeps its proportion inside the picture
  const long = !isRound(item);
  const k = long ? Math.min(40 / Math.max(w, h) * 2, 80 / Math.max(w, h)) : 0;
  const rx = long ? Math.max(14, Math.min(42, (w * k) / 2)) : 22;
  const ry = long ? Math.max(14, Math.min(26, (h * k) / 2)) : 22;
  return (
    <svg viewBox="0 0 96 64" className="h-16 w-24 max-w-full" aria-hidden>
      <ellipse cx={48} cy={32} rx={rx} ry={ry} fill="#F3E7CC" stroke="#8A6A3A" strokeWidth={2} />
      <path d={`M${48 - rx * 0.5} ${32 - ry * 0.15}Q48 ${32 - ry * 0.75} ${48 + rx * 0.5} ${32 - ry * 0.15}`} fill="none" stroke="#8A6A3A" strokeWidth={2} strokeLinecap="round" opacity={0.6} />
    </svg>
  );
}

export interface WindowsFieldProps {
  item: Item;
  /** the compass side at the top of the map */
  upIs: Compass;
  /** the sides that now have windows that open */
  onChange: (sides: Compass[]) => void;
}

export default function WindowsField({ item, upIs, onChange }: WindowsFieldProps) {
  const sides = item.windows ?? [];
  return (
    <fieldset className="m-0 mt-4 flex min-w-0 flex-col gap-2 border-0 p-0">
      <legend className="wr-eyebrow mb-1 p-0">Which sides have windows that open?</legend>
      <p className="m-0 text-[15px] text-[var(--wr-soft)]">{WINDOWS_WHY}</p>
      <div className="grid w-full max-w-[17rem] grid-cols-[48px_1fr_48px] grid-rows-[48px_72px_48px] items-center justify-items-center gap-1 self-center">
        {COMPASS.map((side) => {
          const { col, row } = sideCell(side, upIs);
          const on = sides.includes(side);
          return (
            <button
              key={side}
              type="button"
              aria-pressed={on}
              aria-label={`${SIDE_WORD[side]} side`}
              style={{ gridColumn: col + 1, gridRow: row + 1 }}
              className={"wr-seg-btn !min-h-11 !min-w-11 !px-0"}
              onClick={() => onChange(toggleSide(sides, side, !on))}
            >
              {side}
            </button>
          );
        })}
        <div style={{ gridColumn: 2, gridRow: 2 }} className="flex items-center justify-center">
          <Drawing item={item} />
        </div>
      </div>
      <p className="m-0 text-[15px] text-[var(--wr-soft)]" aria-live="polite">
        {sides.length ? `Windows open on the ${sides.map((s) => SIDE_WORD[s]).join(", ").replace(/, ([^,]*)$/, " and $1")} ${sides.length === 1 ? "side" : "sides"}.` : "No sides yet. Tap a side that has a window you open."}
        {upIs !== "N" ? ` The top of your map is the ${SIDE_WORD[upIs]} side.` : ""}
      </p>
    </fieldset>
  );
}
