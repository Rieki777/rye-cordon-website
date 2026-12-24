/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The eve: the checklist for the evening before, saved as each row is
 * ticked. It also says how the planting window suits the wedding date, how
 * many plants the morning holds, and whether the stake numbers are locked.
 * For the couple only.
 */

import { useRef, useState } from "react";
import { Button, ButtonRow, Card, Check, Notice, Page, Progress } from "@/components/wedding/kit";
import LandMap, { MapFrame } from "@/components/wedding/map";
import { useStage } from "@/components/wedding/nav";
import { TROUBLE, useWedding } from "@/components/wedding/store";
import { STAGE_COPY } from "@shared/wedding/copy";
import { LOCK_FIRST } from "@shared/wedding/dayWords";
import { eveList, plantCounts, plantingWindow, spotNumbers } from "@shared/wedding/land";
import { unwed } from "@shared/wedding/terms";
import { seasonOn } from "@shared/wedding/year";
import { countSentence, dayWords } from "./helpers";

/**
 * The season the eve is painted in: by the month, the way gardeners count it
 * (March is spring in the north), so an early spring planting shows its first
 * green instead of bare winter limbs.
 */
export function eveSeason(ymd: string, hemisphere: "N" | "S"): "spring" | "summer" | "autumn" | "winter" {
  const m = Number(ymd.slice(5, 7));
  if (!(m >= 1 && m <= 12)) return seasonOn(ymd, hemisphere);
  const north = (["winter", "winter", "spring", "spring", "spring", "summer", "summer", "summer", "autumn", "autumn", "autumn", "winter"] as const)[m - 1];
  if (hemisphere === "N") return north;
  return ({ winter: "summer", spring: "autumn", summer: "winter", autumn: "spring" } as const)[north];
}

export default function EveStage() {
  const { view } = useWedding();
  if (view.role !== "partner") return <Page title="This page is for the couple" lead="The eve is planned by the two partners." />;
  return <Eve />;
}

const WINDOW_TITLE = { fine: "A good time to plant", soft: "Plant with extra care", strong: "A hard time for young trees" } as const;
const WINDOW_TONE = { fine: "good", soft: "ask", strong: "care" } as const;

function Eve() {
  const { view, act, busy, error } = useWedding();
  const { href } = useStage();
  const c = STAGE_COPY.eve;
  const list = eveList(view.plan);
  const done = list.filter((r) => view.day.eve[r.key]).length;
  const counts = plantCounts(view.plan);
  const fixed = !!view.day.spots && Object.keys(view.day.spots).length > 0;
  const numbered = fixed || Object.keys(spotNumbers(view.plan, view.day)).length > 0;
  const lockLine = useRef<HTMLParagraphElement>(null);
  const [failed, setFailed] = useState(false);
  const lock = async () => {
    if (busy) return;
    setFailed(false);
    if (!(await act({ step: "day.freeze", frozen: true }))) return setFailed(true);
    // the button is gone, so whoever pressed it with a key stays where they were
    lockLine.current?.focus({ preventScroll: true });
  };
  const win = view.day.date ? plantingWindow(view.plan.land, view.day.date) : null;

  return (
    <Page title={c.title} lead={c.lead} hand={c.hand}>
      <div className="flex flex-col gap-8">
        <section aria-labelledby="eve-land" className="flex flex-col gap-3">
          <h2 id="eve-land" className="m-0 text-2xl font-medium">
            The land this evening
          </h2>
          <MapFrame plan={view.plan}>
            <LandMap
              plan={view.plan}
              season={view.day.date ? eveSeason(view.day.date, view.plan.land.hemisphere) : "spring"}
              years={0}
              mood="dusk"
              label="The land from above on the evening before, with lanterns lit at the house and the mound and fireflies over the meadow."
            />
          </MapFrame>
        </section>
        <section aria-labelledby="eve-list">
          <h2 id="eve-list" className="m-0 mb-3 text-2xl font-medium">
            The evening's work
          </h2>
          <Progress label="Ready for the morning" value={done} max={list.length} valueText={`${done} of ${list.length}`} />
          <ul className="m-0 mt-3 list-none p-0">
            {list.map((row) => (
              <li key={row.key} className="border-b" style={{ borderColor: "var(--wr-line)" }}>
                <Check label={row.text} checked={!!view.day.eve[row.key]} disabled={busy} onChange={(e) => void act({ step: "eve.check", key: row.key, done: e.target.checked })} />
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="eve-morning" className="flex flex-col gap-3">
          <h2 id="eve-morning" className="m-0 text-2xl font-medium">
            The morning
          </h2>
          {win && view.day.date ? (
            <Notice tone={WINDOW_TONE[win.level]} title={`${WINDOW_TITLE[win.level]}: ${dayWords(view.day.date)}`}>
              <p>{win.reason}</p>
            </Notice>
          ) : (
            <Notice tone="ask" title="No date yet">
              <p>{unwed(view.plan, "Once the wedding has a date, this page can say how the season suits planting.")}</p>
              <ButtonRow>
                <Button variant="outline" href={href("day")}>
                  Set the date
                </Button>
              </ButtonRow>
            </Notice>
          )}
          <Card>
            <p className="m-0">{countSentence(counts)}</p>
          </Card>
          {/* nothing on the land yet, nothing to number */}
          {numbered ? (
            <Card tone={fixed ? "selected" : "plain"}>
              <p ref={lockLine} tabIndex={-1} role="status" className="m-0">
                {fixed
                  ? "The stake numbers are locked, so the cards, the stakes and the map agree."
                  : "The stake numbers can still change. Lock them once the design is settled, so the cards, the stakes and the map agree."}
              </p>
              {fixed ? null : (
                <>
                  <p role="alert" className="wr-error mt-2 empty:mt-0">
                    {failed && error ? TROUBLE[error] : ""}
                  </p>
                  <ButtonRow>
                    {/* resting, never disabled: a disabled button would drop the place of someone on a keyboard when the save fails */}
                    <Button variant="outline" aria-disabled={busy || undefined} onClick={() => void lock()} data-lock-numbers>
                      {LOCK_FIRST.button}
                    </Button>
                  </ButtonRow>
                </>
              )}
            </Card>
          ) : null}
        </section>

        <section aria-labelledby="eve-print">
          <h2 id="eve-print" className="m-0 mb-2 text-2xl font-medium">
            On paper
          </h2>
          <p className="m-0">The stake labels and the pack are printed from the print page.</p>
          <ButtonRow>
            <Button href={href("print")}>Open the print page</Button>
          </ButtonRow>
        </section>
      </div>
    </Page>
  );
}
