/** @jsxRuntime automatic @jsxImportSource react */
/*
 * lane LOC. Marking what went in the ground, after the day, on the living
 * map: nobody ticks plants on a phone during the day any more. One button
 * marks everything from the day as planted, and then each one can be
 * unticked when it is still waiting. Places that are raised or built are
 * listed apart from the plants. For the people putting the day on.
 */

import { useMemo } from "react";
import { Check as CheckIcon } from "lucide-react";
import { Button } from "@/components/wedding/kit";
import { useWedding } from "@/components/wedding/store";
import { inGroundIds } from "@/components/wedding/ring/helpers";
import type { Item } from "@shared/wedding/types";
import { plantingSplit, scrub } from "./logic";

export const MARK = {
  title: "What went in the ground",
  lead: "Mark everything from the day at once, then untick the few that are still waiting.",
  all: "Mark everything from the day as planted",
  allDone: "Everything from the day is marked as planted.",
  places: "Places to raise or build",
  count: (n: number, of: number) => `${n} of ${of} plants are marked as planted.`,
} as const;

function Tick({ item, spot, on, inDay, yes }: { item: Item; spot?: number; on: boolean; inDay: boolean; yes: string }) {
  const { act, busy } = useWedding();
  return (
    <li className="border-b border-[#E2D6BC]">
      <button
        type="button"
        aria-pressed={on}
        disabled={busy}
        data-mark={item.id}
        className="flex min-h-[52px] w-full cursor-pointer items-center gap-3 border-0 bg-transparent py-2 text-left hover:bg-[#E4EDD6] focus-visible:outline-[3px] focus-visible:outline-offset-[-3px] focus-visible:outline-[#1F4A4A]"
        onClick={() => void act({ step: "item.planted", itemId: item.id, planted: !inDay })}
      >
        <span aria-hidden className={`flex h-8 w-8 flex-none items-center justify-center rounded-md border-2 border-[#2F5236] ${on ? "bg-[#2F5236] text-white" : "bg-[#FFFDF6]"}`}>
          {on ? <CheckIcon size={20} /> : null}
        </span>
        <span className="min-w-0 flex-1 text-[1.05rem] leading-snug">
          {spot !== undefined ? <b>{spot}. </b> : null}
          {scrub(item.label)}
        </span>
        <span className="flex-none text-[0.95rem] text-[#4A3F30]">{on ? yes : "Not yet"}</span>
      </button>
    </li>
  );
}

export default function MarkPlanted() {
  const { view, act, busy } = useWedding();
  const { plan, day } = view;
  const { plants, places } = useMemo(() => plantingSplit(plan, day), [plan, day]);
  const ground = useMemo(() => new Set(inGroundIds(plan, day.planted)), [plan, day.planted]);
  if (view.role !== "partner" || (!plants.length && !places.length)) return null;
  const done = plants.filter((r) => ground.has(r.item.id)).length;
  const whole = done >= plants.length && places.every((r) => day.planted.includes(r.item.id));
  return (
    <section aria-labelledby="mark-planted-h" data-mark-planted>
      <h2 id="mark-planted-h" className="m-0 text-[1.5rem] font-medium">
        {MARK.title}
      </h2>
      <p className="m-0 mt-1" style={{ color: "var(--wr-soft)" }}>
        {MARK.lead}
      </p>
      <p className="m-0 mt-2 font-medium" role="status">
        {whole ? MARK.allDone : MARK.count(done, plants.length)}
      </p>
      {!whole ? (
        <div className="wr-btnrow">
          <Button disabled={busy} onClick={() => void act({ step: "day.plantAll" })}>
            {MARK.all}
          </Button>
        </div>
      ) : null}
      <details className="mt-3 rounded-xl border-[1.5px] border-[#B9A77F] bg-[#FFFDF6] px-3 py-1" open={done > 0 && !whole}>
        <summary className="flex min-h-[44px] cursor-pointer items-center font-medium">Untick what is still waiting</summary>
        <ul className="m-0 list-none p-0">
          {plants.map(({ item, spot }) => (
            <Tick key={item.id} item={item} spot={spot} on={ground.has(item.id)} inDay={day.planted.includes(item.id)} yes="Planted" />
          ))}
        </ul>
        {places.length ? (
          <>
            <h3 className="m-0 mt-4 text-[1.1rem] font-medium">{MARK.places}</h3>
            <ul className="m-0 list-none p-0">
              {places.map(({ item, spot }) => (
                <Tick key={item.id} item={item} spot={spot} on={day.planted.includes(item.id)} inDay={day.planted.includes(item.id)} yes="Done" />
              ))}
            </ul>
          </>
        ) : null}
      </details>
    </section>
  );
}
