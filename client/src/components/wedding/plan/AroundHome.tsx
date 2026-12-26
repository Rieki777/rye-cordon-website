/** @jsxRuntime automatic @jsxImportSource react */
/*
 * "The sky around the home": in the Grow tab, the plants of this design that
 * a story of the books or an old English herbal gives to the Sun, the Moon or
 * a planet, grouped by body, with the side of the house each stands on as the
 * design has it. Neither gives them a side of a home, so the card says so and
 * never invents a direction. It stores nothing.
 */

import { useId } from "react";
import { ChevronDown } from "lucide-react";
import { Card } from "@/components/wedding/kit";
import { AROUND, aroundTheHome, type AroundEntry } from "@shared/wedding/ruling";
import type { Plan } from "@shared/wedding/types";
import { useFold } from "./hooks";
import { RulingChip } from "./ruling";

/** One line for each kind of plant, with every side of the house it stands on. */
function byKind(entries: AroundEntry[]): [string, AroundEntry[]][] {
  const kinds = new Map<string, AroundEntry[]>();
  for (const e of entries) kinds.set(e.name, [...(kinds.get(e.name) ?? []), e]);
  return Array.from(kinds);
}

/** ", north (15)", or only the number while the design has no house to stand beside */
const placeWords = (e: AroundEntry) => `${e.side ? `, ${e.side}` : ""}${e.qty > 1 ? ` (${e.qty.toLocaleString("en-US")})` : ""}`;

/** The same fold head as its siblings on the Grow tab ("How whole is it?", "Sun, wind and water"): closed until opened. */
export default function AroundHome({ plan, defaultOpen = false }: { plan: Plan; defaultOpen?: boolean }) {
  const { groups, house } = aroundTheHome(plan.items, plan.land.upIs);
  const [open, setOpen] = useFold("around", plan.id, defaultOpen);
  const id = useId();
  return (
    <Card as="section" aria-label={AROUND.title} className="flex flex-col gap-2">
      <h2 className="m-0 font-normal">
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="flex min-h-11 w-full items-center justify-between gap-3 bg-transparent p-0 text-left text-[var(--wr-ink)]">
          <span className="min-w-0">
            <span className="wr-eyebrow block">{AROUND.title}</span>
            <span className="block text-[15px] font-normal text-[var(--wr-soft)] [font-family:var(--wr-serif)]">
              <span className="sr-only">: </span>
              {AROUND.line}
            </span>
          </span>
          <ChevronDown aria-hidden size={20} className={`mr-1.5 flex-none transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
        </button>
      </h2>
      {open ? (
      <div id={id} className="flex flex-col gap-2 border-t border-[var(--wr-line)] pt-3">
      <p className="m-0 text-[15px] text-[var(--wr-soft)]">{AROUND.lead}</p>
      {groups.length === 0 ? (
        <p className="m-0 text-[15px]">{AROUND.none}</p>
      ) : (
        <>
          {house ? <p className="m-0 text-[15px] font-medium">{AROUND.sideHead}</p> : <p className="m-0 text-[15px]">{AROUND.noHouse}</p>}
          <ul aria-label={AROUND.title} className="m-0 flex list-none flex-col gap-2 p-0">
            {groups.map((g) => (
              <li key={g.id} data-body={g.id} className="rounded-lg border p-2.5" style={{ borderColor: "var(--wr-line)" }}>
                <p className="m-0 flex flex-wrap items-center gap-2 text-[15px] font-medium">
                  <RulingChip id={g.id} />
                </p>
                <ul className="m-0 mt-1 list-none p-0 text-[15px]">
                  {byKind(g.entries).map(([name, places]) => (
                    <li key={name}>
                      {name}
                      <span className="text-[var(--wr-soft)]">{places.map(placeWords).join("")}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="m-0 text-[13px] text-[var(--wr-soft)]">From {AROUND.source.join(", and ")}.</p>
      </div>
      ) : null}
    </Card>
  );
}
