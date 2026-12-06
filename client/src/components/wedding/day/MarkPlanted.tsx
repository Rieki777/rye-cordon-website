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
import { num } from "@/components/wedding/kit/num";
import { plantingSplit, scrub } from "./logic";

export const MARK = {
  title: "What went in the ground",
  lead: "Mark everything from the day at once, then untick the few that are still waiting.",
  all: "Mark everything from the day as planted",
  /** the same button on a phone, where the long label would run to the pill's ends */
  allShort: "Mark the day's plants as planted",
  allDone: "Everything from the day is marked as planted.",
  places: "Places to raise or build",
  untick: "Untick what is still waiting",
  /** the same words as the headline over the living map: plantings are what grows, a place is done, never planted */
  count: (n: number, of: number, placesDone = 0, places = 0) =>
    `${num(n)} of ${num(of)} ${of === 1 ? "planting is" : "plantings are"} marked as in the ground${places ? `, and ${num(placesDone)} of ${num(places)} ${places === 1 ? "place is" : "places are"} marked as done` : ""}.`,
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
  const placesDone = places.filter((r) => day.planted.includes(r.item.id)).length;
  const whole = done >= plants.length && placesDone >= places.length;
  return (
    <section aria-labelledby="mark-planted-h" data-mark-planted>
      <h2 id="mark-planted-h" className="m-0 text-[1.5rem] font-medium">
        {MARK.title}
      </h2>
      <p className="m-0 mt-1" style={{ color: "var(--wr-soft)" }}>
        {MARK.lead}
      </p>
      <p className="m-0 mt-2 font-medium" role="status">
        {whole ? MARK.allDone : MARK.count(done, plants.length, placesDone, places.length)}
      </p>
      {!whole ? (
        <div className="wr-btnrow">
          <Button disabled={busy} onClick={() => void act({ step: "day.plantAll" })}>
            <span className="sm:hidden">
              {MARK.allShort}
            </span>
            <span className="hidden sm:inline">
              {MARK.all}
            </span>
          </Button>
        </div>
      ) : null}
      <details className="group mt-4" open={done > 0 && !whole}>
        {/* the one outlined secondary pill: it opens the list under it */}
        <summary className="wr-btn wr-btn-outline list-none [&::-webkit-details-marker]:hidden">{MARK.untick}</summary>
        <ul className="m-0 mt-3 list-none rounded-xl border-[1.5px] border-[#B9A77F] bg-[#FFFDF6] px-3 py-1">
          {plants.map(({ item, spot }) => (
            <Tick key={item.id} item={item} spot={spot} on={ground.has(item.id)} inDay={day.planted.includes(item.id)} yes="Planted" />
          ))}
        </ul>
        {places.length ? (
          <>
            <h3 className="m-0 mt-4 text-[1.1rem] font-medium">{MARK.places}</h3>
            <ul className="m-0 mt-2 list-none rounded-xl border-[1.5px] border-[#B9A77F] bg-[#FFFDF6] px-3 py-1">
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
