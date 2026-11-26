/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The Today card above the stage, for a partner who comes back to a design
 * after a day or more away (or, with "Remind me here each day", on the first
 * visit of each new day). It sits above whatever stage they land on, never as
 * a wall in front of it: the stage they were last on still opens as before,
 * and the card can be closed. It goes away by itself once they move to
 * another stage. Living on it already has the card at its top, and the day
 * and print pages need the whole room, so it never shows there.
 * Everything it remembers is in this browser only (./memory.ts).
 */

import { useEffect, useRef, useState } from "react";
import { useStage } from "@/components/wedding/nav";
import { useWedding } from "@/components/wedding/store";
import { landToday } from "@shared/wedding/year";
import { greetsOnArrival, lastVisit, markVisit, remindOn, restingOn } from "./memory";
import { TodayCard } from "./TodayCard";

const NEVER = new Set(["living", "day", "print"]);

export function TodayReturn() {
  const { view, sample } = useWedding();
  const { stage } = useStage();
  const seat = view.seat;
  const partner = view.role === "partner" && !!seat && !sample;
  const [shown, setShown] = useState<string | null>(null);
  const first = useRef<string | null>(null);

  // once per design, on arrival: was this partner away long enough to be greeted? Then remember this visit.
  useEffect(() => {
    if (!partner || !seat || first.current === view.plan.id) return;
    first.current = view.plan.id;
    const today = landToday(view.clock);
    const now = Date.now();
    const greet = greetsOnArrival({ last: lastVisit(view.plan.id, seat), now, today, remind: remindOn(view.plan.id, seat), resting: restingOn(view.plan.id, seat, today) });
    markVisit(view.plan.id, seat, now, today);
    if (greet) setShown(stage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partner, seat, view.plan.id]);

  if (!partner || shown === null || shown !== stage || NEVER.has(stage)) return null;
  return (
    <div className="wr-noprint mx-auto w-full max-w-[44rem] px-4 pt-2 lg:max-w-[72rem]" data-today-return>
      <TodayCard onClose={() => setShown(null)} />
    </div>
  );
}
