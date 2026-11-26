/** @jsxRuntime automatic @jsxImportSource react */
/*
 * "On your calendar": the design's own gatherings, on Living on it, for a
 * design that has no Gatherings stage yet (a land design before it calls a
 * planting day). A rest-day gathering, a tree's planting or a holiday called
 * from here is then always somewhere to be seen, changed or taken away.
 * Partners only: before a planting day nobody else holds a link to see them.
 */

import { useState } from "react";
import { Button, ButtonRow, Card } from "@/components/wedding/kit";
import { useWedding } from "@/components/wedding/store";
import { designingAlone } from "@shared/wedding/terms";
import { stagesFor } from "@shared/wedding/stages";
import { GatheringForm } from "./GatheringForm";
import { dayWords, timeWords } from "./helpers";

export const ON_CALENDAR = {
  title: "On your calendar",
  lead: "Gatherings you have called. Only the people designing this land see them here.",
  change: "Change",
  remove: "Remove",
  save: "Save changes",
} as const;

/** Is there a Gatherings stage for this person on this design? Then the gatherings live there, not here. */
export function hasGatheringsStage(view: ReturnType<typeof useWedding>["view"]): boolean {
  const p = view.plan;
  return stagesFor(view.role, p.kind, !!p.plantingDay, designingAlone(p), !!p.couple.together).some((s) => s.id === "festivities");
}

export function OnCalendar() {
  const { view, act, busy } = useWedding();
  const [editing, setEditing] = useState<string | null>(null);
  if (view.role !== "partner" || hasGatheringsStage(view)) return null;
  const list = [...view.circle.gatherings].sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? ""));
  if (!list.length) return null;
  return (
    <section aria-labelledby="on-calendar" data-on-calendar>
      <h2 id="on-calendar" tabIndex={-1} className="m-0 mb-1 text-2xl font-medium outline-offset-4">
        {ON_CALENDAR.title}
      </h2>
      <p className="m-0 mb-3" style={{ color: "var(--wr-soft)" }}>
        {ON_CALENDAR.lead}
      </p>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {list.map((g) => (
          <li key={g.id}>
            <Card>
              {editing === g.id ? (
                <GatheringForm
                  initial={g}
                  busy={busy}
                  submitLabel={ON_CALENDAR.save}
                  onCancel={() => setEditing(null)}
                  onSave={async (v) => {
                    const done = await act({ step: "gathering.update", id: g.id, date: v.date, time: v.time || null, title: v.title, where: v.where, note: v.note });
                    if (done) setEditing(null);
                    return !!done;
                  }}
                />
              ) : (
                <>
                  <p className="wr-label m-0">
                    {dayWords(g.date)}
                    {g.time ? `, ${timeWords(g.time)}` : ""}
                  </p>
                  <h3 className="m-0 mt-1 text-xl font-medium">{g.title}</h3>
                  {g.where ? <p className="m-0 mt-1">{g.where}</p> : null}
                  {g.note ? (
                    <p className="m-0 mt-1" style={{ color: "var(--wr-soft)" }}>
                      {g.note}
                    </p>
                  ) : null}
                  <ButtonRow className="!mt-2">
                    <Button variant="outline" aria-label={`${ON_CALENDAR.change} ${g.title}`} onClick={() => setEditing(g.id)}>
                      {ON_CALENDAR.change}
                    </Button>
                    <Button variant="quiet" disabled={busy} aria-label={`${ON_CALENDAR.remove} ${g.title}`} onClick={() => void act({ step: "gathering.remove", id: g.id })}>
                      {ON_CALENDAR.remove}
                    </Button>
                  </ButtonRow>
                </>
              )}
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}
