/** @jsxRuntime automatic @jsxImportSource react */
/*
 * "Around the home, as the books tell it": in the Grow tab, the plants of this
 * design that the books name for a ruling body, grouped by body, with the side
 * of the house each stands on as the design has it. The books say planting a
 * family's land with care is arranging these bodies around the home; they do
 * not say which side each belongs on, so the card says so and never invents a
 * direction. It stores nothing.
 */

import { useId } from "react";
import { ChevronDown } from "lucide-react";
import { Card } from "@/components/wedding/kit";
import { AROUND, aroundTheHome } from "@shared/wedding/ruling";
import type { Plan } from "@shared/wedding/types";
import { useFold } from "./hooks";
import { RulingChip } from "./ruling";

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
                  {g.entries.map((e) => (
                    <li key={`${e.name}-${e.side ?? ""}`}>
                      {e.name}
                      {e.qty > 1 ? ` (${e.qty})` : ""}
                      {e.side ? <span className="text-[var(--wr-soft)]">{`, ${e.side}`}</span> : null}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="m-0 text-[13px] text-[var(--wr-soft)]">From the books: {AROUND.source[0]}.</p>
      </div>
      ) : null}
    </Card>
  );
}
