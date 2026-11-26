/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The tick boxes of the keepsake book: one for each section that has
 * something to show. Private notes, kin and optional teachings have no box,
 * because they never go in. "Our words" starts unticked.
 */

import { Check } from "@/components/wedding/kit";
import { keepsakeHouseholds, keepsakeSections, type KeepsakeId } from "./KeepsakeParts";
import type { View } from "@shared/wedding/types";

export default function KeepsakeOptions({
  view,
  on,
  onChange,
  leftOut = [],
  onLeaveOut,
}: {
  view: View;
  on: Record<KeepsakeId, boolean>;
  onChange: (id: KeepsakeId, on: boolean) => void;
  /** the households taken out of the book, and a way to take one out or put it back */
  leftOut?: string[];
  onLeaveOut?: (id: string, out: boolean) => void;
}) {
  const sections = keepsakeSections(view);
  const households = on.households && onLeaveOut ? keepsakeHouseholds(view) : [];
  return (
    <fieldset className="m-0 mt-3 min-w-0 border-0 p-0 pl-4" data-keepsake-options>
      <legend className="wr-label mb-1 p-0">What the book holds</legend>
      {sections.map((s) => (
        <Check
          key={s.id}
          label={s.count !== undefined ? `${s.title} (${s.count})` : s.title}
          hint={s.hint}
          checked={on[s.id]}
          onChange={(e) => onChange(s.id, e.target.checked)}
        />
      ))}
      {households.length ? (
        <fieldset className="m-0 mt-3 min-w-0 border-0 p-0" data-keepsake-households>
          <legend className="wr-label mb-1 p-0">Households in the book</legend>
          <p className="wr-hint m-0 mb-1">Untick a household to leave your words to them out of the book.</p>
          {households.map((h) => (
            <Check
              key={h.id}
              label={h.name}
              hint={h.opened ? undefined : "Has not opened their invitation yet"}
              checked={!leftOut.includes(h.id)}
              onChange={(e) => onLeaveOut?.(h.id, !e.target.checked)}
            />
          ))}
        </fieldset>
      ) : null}
      <p className="wr-hint mb-0 mt-2">Private notes, the family names and the optional teachings never go into the book, and no email address is ever printed.</p>
    </fieldset>
  );
}
