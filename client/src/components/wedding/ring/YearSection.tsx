/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The year on the living map, by the sun: the next of the app's eight days and how far
 * away it is, the year as a wheel and a list with real dates for this land's
 * hemisphere, and on each holiday a way to call a gathering that starts with
 * its day and name filled in. When the holidays are switched off, a partner
 * is offered a button to show them. The weekly gathering the books tell
 * of is a note and never put on the calendar. A land design that has called
 * no one yet has no circle to gather, so it is offered no gathering to call.
 */

import { useState } from "react";
import { Button, ButtonRow, Card, CanonPanel, Notice, Sheet } from "@/components/wedding/kit";
import { TROUBLE, useWedding } from "@/components/wedding/store";
import { HOLIDAYS_PANEL } from "@shared/wedding/canon";
import { YEAR_COPY } from "@shared/wedding/copy";
import { awayWords, daysBetween, landToday, nextHoliday, roundFrom, type RoundEntry } from "@shared/wedding/year";
import { GatheringForm } from "./GatheringForm";
import { dayWords, dayYear, gatheringFromHoliday } from "./helpers";

const plain = { color: "var(--wr-soft)" } as const;

export function YearSection({ today: given }: { today?: string }) {
  const { view, act, busy, error } = useWedding();
  // lane TRUST: everyone in the circle counts the year on the land's own clock, wherever their phone is
  const today = given ?? landToday(view.clock);
  const plan = view.plan;
  const partner = view.role === "partner";
  // a gathering is for a circle: a land design has one only once it has called a planting day
  const canCall = partner && !(plan.kind === "land" && !plan.plantingDay);
  const [calling, setCalling] = useState<RoundEntry | null>(null);
  const [added, setAdded] = useState<string | null>(null);

  if (!plan.settings.holidays) {
    if (!partner) return null;
    return (
      <Card>
        <h3 className="m-0 text-lg font-medium">{YEAR_COPY.title}</h3>
        <p className="m-0 mt-1" style={plain}>
          {YEAR_COPY.holidaysOff}
        </p>
        <ButtonRow className="!mt-2">
          <Button variant="outline" disabled={busy} onClick={() => void act({ step: "settings.set", holidays: true })}>
            {YEAR_COPY.showThem}
          </Button>
        </ButtonRow>
      </Card>
    );
  }

  const hemisphere = plan.land.hemisphere;
  const lon = view.clock ?? plan.land.facts?.lon;
  const next = nextHoliday(today, hemisphere, lon);
  const round = roundFrom(today, hemisphere, { familyDay: plan.settings.familyDay, lon });
  const gatherings = [...view.circle.gatherings].filter((g) => g.date >= today).sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className="flex flex-col gap-3">
      <Card>
        <h3 className="m-0 text-lg font-medium">{YEAR_COPY.title}</h3>
        <p className="m-0 mt-1">{YEAR_COPY.lead}</p>
      </Card>

      <Card tone="gold" as="section" aria-label={YEAR_COPY.next}>
        <p className="wr-label m-0">{YEAR_COPY.next}</p>
        <h4 className="m-0 mt-1 text-xl font-medium">{next.holiday.name}</h4>
        <p className="m-0 mt-1 font-medium">
          {dayYear(next.holiday.date)}, {awayWords(next.daysAway)}
        </p>
        <p className="wr-hint m-0">{next.holiday.when}</p>
        <p className="m-0 mt-2">{next.holiday.text}</p>
        {canCall ? (
          <ButtonRow className="!mt-2">
            <Button variant="outline" aria-label={`${YEAR_COPY.callIt}: ${next.holiday.name}`} onClick={() => setCalling({ id: next.holiday.id, name: next.holiday.name, date: next.holiday.date, holiday: next.holiday })}>
              {YEAR_COPY.callIt}
            </Button>
          </ButtonRow>
        ) : null}
      </Card>

      <Card>
        <h4 className="m-0 mb-2 text-lg font-medium">{YEAR_COPY.wheel}</h4>
        <Wheel round={round} today={today} />
        <ol className="m-0 mt-3 flex list-none flex-col gap-1 p-0">
          {round.map((e, i) => (
            <li key={e.id}>
              <details className="rounded-lg">
                <summary className="flex min-h-[44px] cursor-pointer items-center gap-3 py-1">
                  <span aria-hidden="true" className="flex h-[26px] w-[26px] flex-none items-center justify-center rounded-full border-[1.5px] text-[0.8rem]" style={{ fontFamily: "var(--wr-mono)", borderColor: "var(--wr-forest)", color: "var(--wr-forest)" }}>
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{e.name}</span>
                    <span className="wr-hint block">
                      {dayWords(e.date)}, {awayWords(daysBetween(today, e.date))}
                    </span>
                  </span>
                </summary>
                <div className="pb-3 pl-[38px]">
                  {e.holiday ? (
                    <>
                      <p className="wr-hint m-0">{e.holiday.when}</p>
                      <p className="m-0 mt-1">{e.holiday.text}</p>
                    </>
                  ) : (
                    <p className="m-0">{`${YEAR_COPY.familyDayName}: the day your family comes back to the land.`}</p>
                  )}
                  {canCall ? (
                    <ButtonRow className="!mt-2">
                      <Button variant="outline" aria-label={`${YEAR_COPY.callIt}: ${e.name}`} onClick={() => setCalling(e)}>
                        {YEAR_COPY.callIt}
                      </Button>
                    </ButtonRow>
                  ) : null}
                </div>
              </details>
            </li>
          ))}
        </ol>
        {hemisphere === "S" ? <p className="mt-3 text-[0.95rem]" style={plain}>{YEAR_COPY.southern}</p> : null}
        <p className="mt-3 text-[0.95rem]" style={plain}>{YEAR_COPY.dates}</p>
      </Card>

      {gatherings.length > 0 ? (
        <Card>
          <h4 className="m-0 mb-2 text-lg font-medium">Gatherings on the calendar</h4>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {gatherings.map((g) => (
              <li key={g.id}>
                <span className="font-medium">{g.title}</span>
                <span className="wr-hint">{`, ${dayWords(g.date)}`}</span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {added ? (
        <p className="m-0" role="status">
          {added} is on the calendar.
        </p>
      ) : null}

      <Notice tone="good" title={false}>
        <p>{YEAR_COPY.weekly}</p>
      </Notice>
      <CanonPanel panel={HOLIDAYS_PANEL} />

      <Sheet open={calling !== null} onClose={() => setCalling(null)} title={calling ? `${YEAR_COPY.callIt}: ${calling.name}` : YEAR_COPY.callIt}>
        {calling ? (
          <div className="flex flex-col gap-3">
            <p className="m-0">{YEAR_COPY.sheetLead}</p>
            <GatheringForm
              key={calling.id}
              initial={gatheringFromHoliday({ name: calling.name, date: calling.date, text: calling.holiday?.text ?? "" })}
              busy={busy}
              submitLabel="Add to the calendar"
              onSave={async (v) => {
                const done = await act({
                  step: "gathering.add",
                  date: v.date,
                  title: v.title,
                  ...(v.time ? { time: v.time } : {}),
                  ...(v.where ? { where: v.where } : {}),
                  ...(v.note ? { note: v.note } : {}),
                });
                if (done) {
                  setAdded(v.title);
                  setCalling(null);
                }
                return !!done;
              }}
              onCancel={() => setCalling(null)}
            />
            {error ? <p className="wr-error m-0">{TROUBLE[error]}</p> : null}
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}

/** The year as a ring, from today round to today again. It is a picture; the list beside it says everything. */
function Wheel({ round, today }: { round: RoundEntry[]; today: string }) {
  const size = 240;
  const c = size / 2;
  const r = 92;
  const at = (days: number, rr = r) => {
    const a = (days / 365) * Math.PI * 2 - Math.PI / 2;
    return [c + rr * Math.cos(a), c + rr * Math.sin(a)] as const;
  };
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label="The year as a ring, with the holidays in order from today" className="mx-auto block h-auto w-full max-w-[260px]">
      <circle cx={c} cy={c} r={r} fill="none" stroke="var(--wr-line-strong)" strokeWidth="2" />
      <text x={c} y={c - 4} textAnchor="middle" fontSize="13" fill="var(--wr-soft)" style={{ fontFamily: "var(--wr-mono)" }}>
        today
      </text>
      <circle cx={c} cy={c - r} r="5" fill="var(--wr-gold)" />
      {round.map((e, i) => {
        const [x, y] = at(Math.min(364, daysBetween(today, e.date)));
        return (
          <g key={e.id}>
            <circle cx={x} cy={y} r="13" fill={i === 0 ? "var(--wr-forest)" : "var(--wr-card)"} stroke="var(--wr-forest)" strokeWidth="1.5" />
            <text x={x} y={y + 4} textAnchor="middle" fontSize="12" fill={i === 0 ? "#fff" : "var(--wr-forest)"} style={{ fontFamily: "var(--wr-mono)" }}>
              {i + 1}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
