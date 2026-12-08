/** @jsxRuntime automatic @jsxImportSource react */
/*
 * "Wild neighbors": the animals who already belong to this place and can do
 * much of the work of a homestead, each with the work it does, the home it
 * needs, and one button that starts placing that home on the map. Closed, it
 * is one line on a phone ("3 homes for wild neighbors, 9 more who could
 * come"). Only neighbors that suit the land's climate, realm and size are
 * shown. When the design knows its place it also asks which of them have
 * been recorded near it (GBIF); when it does not, the list is for the climate
 * in general. The words suit a wedding and a land design alike.
 */

import { useEffect, useId, useMemo, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { useFold } from "./hooks";
import { Button, Card } from "@/components/wedding/kit";
import { useWedding } from "@/components/wedding/store";
import { REALM_WORDS, homesIn, neighborsFor, realmOfLand, type Neighbor } from "@shared/wedding/neighbors";
import { STRENGTH_NOTE } from "@shared/wedding/guilds";
import type { Plan } from "@shared/wedding/types";
import { kindOf, wordsFor } from "./helpers";

/** what the route answers */
export interface SeenAnswer {
  seen: Record<string, number>;
  credit: string;
  offline?: true;
}

const FIRST = 8;
const NUM = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const num = (n: number) => NUM[n] ?? String(n);

/** "a", "a and b", "a, b and c" */
const list = (words: string[]) => (words.length <= 1 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`);

/** The closed line: "3 homes for wild neighbors, 9 more who could come". */
export function neighborsLine(homes: number, more: number): string {
  const h = homes === 0 ? "No homes for wild neighbors yet" : `${homes} ${homes === 1 ? "home" : "homes"} for wild neighbors`;
  if (!more) return homes === 0 ? "No wild neighbors fit this land yet" : `${h}, every neighbor on the list is here`;
  return `${h}, ${more} ${homes === 0 ? "" : "more "}who could come`;
}

export interface NeighborsPanelProps {
  plan: Plan;
  /** start placing this neighbor's home (or point to the pond or the living fence) */
  onPlace: (n: Neighbor) => void;
  /** start open (a test, or a sheet that wants it showing) */
  defaultOpen?: boolean;
  /** start with every neighbor listed, not the first few */
  defaultAll?: boolean;
}

export default function NeighborsPanel({ plan, onPlace, defaultOpen = false, defaultAll = false }: NeighborsPanelProps) {
  const [open, setOpen] = useFold("neighbors", plan.id, defaultOpen);
  const [all, setAll] = useState(defaultAll);
  const [answer, setAnswer] = useState<SeenAnswer | null>(null);
  const bodyId = useId();
  const store = useWedding() as { neighbors?: () => Promise<SeenAnswer> };
  const words = wordsFor(kindOf(plan));
  const mine = words.land ? "your" : "our";
  const facts = plan.land.facts;
  const pin = facts ? `${facts.lat},${facts.lon}` : "";
  const realm = realmOfLand(plan.land);

  // ask who has been recorded near the pin, once it is opened and again if the pin moves
  useEffect(() => {
    if (!open || !pin) return;
    const ask = store.neighbors;
    if (typeof ask !== "function") {
      setAnswer({ seen: {}, credit: "", offline: true });
      return;
    }
    let live = true;
    ask()
      .then((a) => live && setAnswer(a))
      .catch(() => live && setAnswer({ seen: {}, credit: "", offline: true }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pin]);

  const seen = pin && answer && !answer.offline ? answer.seen : undefined;
  const fit = useMemo(() => neighborsFor(plan.land, { seen }), [plan.land, seen]);
  const housed = useMemo(() => homesIn(plan), [plan]);
  const homes = fit.filter((n) => housed.has(n.id)).length;
  const shown = all ? fit : fit.slice(0, FIRST);
  const recorded = seen ? fit.filter((n) => (seen[n.id] ?? 0) > 0).length : 0;

  return (
    <Card as="section" aria-label="Wild neighbors" className="flex flex-col gap-2">
      <h2 className="m-0 font-normal">
        <button type="button" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)} className="flex min-h-11 w-full items-center justify-between gap-3 bg-transparent p-0 text-left text-[var(--wr-ink)]">
          <span className="min-w-0">
            <span className="wr-eyebrow block">Wild neighbors</span>
            <span className="block text-[15px] font-normal text-[var(--wr-soft)] [font-family:var(--wr-serif)]"><span className="sr-only">: </span>{neighborsLine(homes, fit.length - homes)}</span>
          </span>
          <ChevronDown aria-hidden size={20} className={`mr-1.5 flex-none transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
        </button>
      </h2>
      {open ? (
        <div id={bodyId} className="flex flex-col gap-3 border-t border-[var(--wr-line)] pt-3">
          <p className="m-0 text-[15px]">
            The animals who already belong to this place have their own lives here. Owls hunt mice, bats hunt moths, frogs hunt slugs, and bees visit flowers. A home only makes room for them. Nothing here is kept, bred or fed by hand. These are wild neighbors, and they choose.
          </p>
          {pin ? (
            <p className="m-0 text-[15px] text-[var(--wr-soft)]">
              {realm ? `This list is for ${REALM_WORDS[realm]}, and for ${mine} climate. ` : `This list is for ${mine} climate. `}
              {answer == null
                ? "Looking up who has been recorded near you."
                : answer.offline
                  ? "Who has been recorded near you is not available just now."
                  : recorded
                    ? `${recorded} of these ${recorded === 1 ? "has" : "have"} been recorded within 25 kilometers of the place.`
                    : "No records came back for the place, so the list is for the region."}
            </p>
          ) : (
            <p className="m-0 text-[15px] text-[var(--wr-soft)]">This list is for {mine} climate in general. Telling the place on the Place stage sharpens it to the animals that live near you.</p>
          )}
          {fit.length === 0 ? (
            <p className="m-0 text-[15px]">None of the wild neighbors on my list fit this much land yet. A bigger piece of land, or a pond, a bee hotel and some long grass, would bring the first ones.</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {shown.map((n) => (
                <NeighborCard key={n.id} n={n} has={housed.has(n.id)} near={(seen?.[n.id] ?? 0) > 0} onPlace={onPlace} />
              ))}
            </ul>
          )}
          {fit.length > FIRST ? (
            <div>
              <Button variant="outline" aria-expanded={all} onClick={() => setAll(!all)}>
                {all ? "Show fewer" : `Show all ${num(fit.length)}`}
              </Button>
            </div>
          ) : null}
          {recorded ? <p className="m-0 text-sm text-[var(--wr-soft)]">{answer?.credit}</p> : null}
          <p className="m-0 text-sm text-[var(--wr-soft)]">Animal homes and their sizes are my own notes, shared under CC BY-SA 4.0. Local rules differ, so check them before putting up a box for a protected animal.</p>
        </div>
      ) : null}
    </Card>
  );
}

function NeighborCard({ n, has, near, onPlace }: { n: Neighbor; has: boolean; near: boolean; onPlace: (n: Neighbor) => void }) {
  const point = n.via === "pond" ? "Show me the pond" : n.via === "hedgerow" ? "Show me the living fence" : "Place its home";
  return (
    <li className="flex flex-col gap-1 rounded-xl border-[1.5px] border-[var(--wr-line)] bg-[var(--wr-paper)] p-3">
      <h3 className="m-0 text-base font-semibold">{n.name}</h3>
      <div className="flex flex-wrap gap-1">
        <span className="wr-chip wr-chip-gold" title={STRENGTH_NOTE[n.strength]}>
          {n.strength}
        </span>
        {near ? <span className="wr-chip">recorded near you</span> : null}
      </div>
      <p className="m-0 text-[15px]">
        <span className="font-semibold">How it lives: </span>
        {n.job}
      </p>
      <p className="m-0 text-sm text-[var(--wr-soft)]">{STRENGTH_NOTE[n.strength]}</p>
      <p className="m-0 text-[15px]">
        <span className="font-semibold">Its home: </span>
        {n.home}
      </p>
      <p className="m-0 text-[15px] text-[var(--wr-soft)]">
        <span className="font-semibold">It also needs: </span>
        {list(n.needs)}.
      </p>
      <p className="m-0 text-[15px] text-[var(--wr-river-deep)]">
        <span className="font-semibold">Take care: </span>
        {n.care}
      </p>
      <div className="mt-1">
        {has ? (
          <p className="m-0 inline-flex min-h-11 items-center gap-2 text-[15px] font-semibold text-[var(--wr-forest)]">
            <Check aria-hidden size={18} />
            Has a home here
          </p>
        ) : (
          <Button variant="outline" aria-label={`${point}: ${n.name}`} onClick={() => onPlace(n)}>
            {point}
          </Button>
        )}
      </div>
    </li>
  );
}
