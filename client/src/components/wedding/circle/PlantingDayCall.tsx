/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Calling a planting day. A land design is a person or a household designing
 * a homestead, and until it calls a planting day it has no circle to gather.
 * This card says what a planting day is, offers "Call a planting day", and
 * for a design that has one, "Call it off", which is refused kindly while
 * people are bringing plants. It renders nothing for a wedding, and nothing
 * for anyone but the people who made the design. Mount it in the land
 * design's design stage and in its settings (the shell never shows the
 * circle or the visiting to a design that has not called a day, so the switch
 * itself has to live where the design is).
 */

import { useState } from "react";
import { Button, Card, Notice } from "@/components/wedding/kit";
import { useStage } from "@/components/wedding/nav";
import { TROUBLE, useWedding } from "@/components/wedding/store";
import { asksWhoComes, comingCount } from "@shared/wedding/coming";
import { PLANTING_CALL, callOffBlocked } from "@shared/wedding/dayWords";
import { designingAlone } from "@shared/wedding/terms";
import { landToday } from "@shared/wedding/year";
import { AskFirst, useTry } from "./ui";
import { WhatTheyWillSee } from "./WhatTheyWillSee";

export default function PlantingDayCall({ className }: { className?: string }) {
  const { view } = useWedding();
  const { href } = useStage();
  const { run, busy, why } = useTry();
  const [refused, setRefused] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  if (view.role !== "partner" || view.plan.kind !== "land") return null;
  const called = !!view.plan.plantingDay;
  // anyone bringing a plant keeps the day in place: the step refuses, and we say so before it comes to that
  const held = callOffBlocked(view.circle.claims);
  // one person designing alone is never "we"
  const alone = designingAlone(view.plan);
  // somebody who said they are coming holds no plant and so does not hold the day, but they are to be told first. Once
  // the day has gone by there is nobody left to tell
  const people = asksWhoComes(view.plan, view.day, landToday(view.clock)) ? comingCount(view.circle.households, view.day.date).people : 0;

  return (
    <Card as="section" tone={called ? "selected" : "gold"} className={className} aria-labelledby="planting-call-h" data-planting-call={called ? "called" : "open"}>
      {/* a section of its own beside the other h2 panels of the design's Grow tab and of the settings page */}
      <h2 id="planting-call-h" className="wr-eyebrow !m-0">
        {PLANTING_CALL.title}
      </h2>
      {called ? (
        <>
          <p className="m-0 mt-2 text-lg font-semibold">{PLANTING_CALL.called}</p>
          <p className="m-0 mt-1">{PLANTING_CALL.calledLead}</p>
        </>
      ) : (
        <>
          <p className="m-0 mt-2">{PLANTING_CALL.what}</p>
          <p className="wr-hint" style={{ margin: "6px 0 0" }}>
            {PLANTING_CALL.source}
          </p>
          <p className="m-0 mt-2">{alone ? PLANTING_CALL.opensAlone : PLANTING_CALL.opens}</p>
        </>
      )}
      {called && held && !refused && !why ? (
        <p className="m-0 mt-3 text-[0.95rem]" style={{ color: "var(--wr-soft)" }} data-call-held>
          {PLANTING_CALL.holds}
        </p>
      ) : null}
      {called && !held && people ? (
        <p className="m-0 mt-3 text-[0.95rem]" style={{ color: "var(--wr-soft)" }} data-call-coming>
          {PLANTING_CALL.coming(people)}
        </p>
      ) : null}
      {refused || why ? (
        <div className="mt-3" data-call-held>
          <Notice tone="care" title={false}>
            {refused || why === TROUBLE["has-claims"] ? PLANTING_CALL.holds : why}
          </Notice>
        </div>
      ) : null}
      <div className="wr-btnrow">
        {called ? (
          <>
            <Button href={href("visiting")}>{alone ? PLANTING_CALL.goAlone : PLANTING_CALL.go}</Button>
            {/* while people are bringing plants the day cannot be called off: no yes that goes nowhere, but the way to the circle, where each choice can be let go */}
            {held ? (
              <Button variant="outline" href={href("circle")}>
                {PLANTING_CALL.toCircle}
              </Button>
            ) : (
            <AskFirst
              label={PLANTING_CALL.off}
              yes={PLANTING_CALL.offYes}
              question={PLANTING_CALL.offQuestion}
              disabled={busy}
              onYes={async () => {
                if (held) {
                  setRefused(true);
                  return;
                }
                setRefused(false);
                await run({ step: "plan.plantingDay", on: false });
              }}
            />
            )}
          </>
        ) : reviewing ? null : (
          // lane TRUST: before anyone is asked in, the step that lists what they will see
          <Button size="large" disabled={busy} onClick={() => setReviewing(true)}>
            {PLANTING_CALL.call}
          </Button>
        )}
      </div>
      {!called && reviewing ? (
        <WhatTheyWillSee
          goLabel={PLANTING_CALL.call}
          go={async () => {
            if (await run({ step: "plan.plantingDay", on: true })) setReviewing(false);
          }}
          back={() => setReviewing(false)}
        />
      ) : null}
    </Card>
  );
}
