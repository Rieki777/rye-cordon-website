/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The wedding day as the couple sees it: setting up the speech before the
 * day, reading it from the mound, the words and the crowning, the planting
 * and the quiet end. One phase at a time, following day.phase.
 */

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Check as CheckIcon } from "lucide-react";
import { Button, Card, Field, Notice, Page, Progress } from "@/components/wedding/kit";
import { useStage } from "@/components/wedding/nav";
import { TROUBLE, useWedding } from "@/components/wedding/store";
import { DAY } from "@shared/wedding/copy";
import { plantingWindow, speechLines, speechMinutes } from "@shared/wedding/land";
import { crownLine, other, togetherWords } from "@shared/wedding/terms";
import { VOW_PARTS, type DayPhase, type Seat } from "@shared/wedding/types";
import { PART_COPY } from "@shared/wedding/wordsCopy";
import { Big, Label, OfflineLine, Quiet } from "./bits";
import { useOnline, useWakeLock } from "./hooks";
import { bringersText, clockTime, joinNames, longDate, minutesLeft, moveLine, plantingItems, scrub, speakerFor, speakerName, whenText } from "./logic";

/** The quiet "go back a step" at the foot of a phase. */
function StepBack({ to, children }: { to: DayPhase; children: string }) {
  const { act } = useWedding();
  return (
    <div className="mt-6 text-center">
      <Quiet onClick={() => void act({ step: "day.phase", phase: to })}>{children}</Quiet>
    </div>
  );
}

function useOfflineLine() {
  const { error } = useWedding();
  const online = useOnline();
  return error === "offline" || !online ? <OfflineLine /> : null;
}

/* ---------------- before ---------------- */

function Before() {
  const { view, act, busy } = useWedding();
  const { href } = useStage();
  const { plan, day } = view;
  const [place, setPlace] = useState(day.placeName ?? "");
  const lines = useMemo(() => speechLines(plan, day, view.circle.claims), [plan, day, view.circle.claims]);
  const minutes = speechMinutes(lines);
  const win = day.date ? plantingWindow(plan.land, day.date) : null;
  const tone = win ? ({ fine: "good", soft: "ask", strong: "care" } as const)[win.level] : "good";
  const title = win ? ({ fine: "A good time to plant", soft: "Plant with a little care", strong: "A hard time to plant" } as const)[win.level] : "";
  const speakers = plan.settings.speakers;
  const order = lines.map((l) => l.itemId);
  const frozen = !!day.spots;

  const move = (i: number, by: -1 | 1) => void act({ step: "day.set", order: moveLine(order, i, by) });

  return (
    <Page title="The wedding day" lead="Set the day, then read through the speech. When the light comes, begin it from the mound." hand="Phones are a help. The paper is the plan.">
      {useOfflineLine()}
      <section className="mt-6" aria-labelledby="wd-when">
        <h2 id="wd-when" className="m-0 text-[1.5rem] font-medium">
          When and where
        </h2>
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Field label="The day" type="date" defaultValue={day.date ?? ""} onChange={(e) => void act({ step: "day.set", date: e.target.value || null })} />
          <Field label="The time" hint="Dawn is usual." type="time" defaultValue={day.time ?? ""} onChange={(e) => void act({ step: "day.set", time: e.target.value || null })} />
        </div>
        <Field
          label="The name of the place"
          value={place}
          maxLength={80}
          onChange={(e) => setPlace(e.target.value)}
          onBlur={() => {
            if (place.trim() !== (day.placeName ?? "")) void act({ step: "day.set", placeName: place.trim() || null });
          }}
        />
        {win ? (
          <Notice tone={tone} title={title} className="mt-4">
            <p>{win.reason}</p>
          </Notice>
        ) : null}
        {day.date ? (
          <p className="mt-3 text-[1rem] text-[#4A3F30]">
            {whenText(day)}
            {day.placeName ? `, ${day.placeName}` : ""}
          </p>
        ) : null}
      </section>

      <section className="mt-8" aria-labelledby="wd-speech">
        <h2 id="wd-speech" className="m-0 text-[1.5rem] font-medium">
          The speech
        </h2>
        <p className="mt-1 text-[#4A3F30]">
          {lines.length} {lines.length === 1 ? "plant" : "plants"} to name, about {minutes} {minutes === 1 ? "minute" : "minutes"}. Each one is read in this order, and its bringer walks to the numbered spot.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={!day.order.length} onClick={() => void act({ step: "day.set", order: [] })}>
            Back to the walking order
          </Button>
        </div>
        <ol className="m-0 mt-4 list-none p-0">
          {lines.map((l, i) => (
            <li key={l.itemId} className="flex items-center gap-3 border-b border-[#E2D6BC] py-2">
              <span className="flex h-11 min-w-11 flex-none items-center justify-center rounded-full border-2 border-[#2B2419] px-1 text-[1.1rem] font-semibold" aria-label={`Spot ${l.spot}`}>
                {l.spot}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[1.05rem] leading-snug">{l.text}</span>
                <span className="block text-[0.95rem] text-[#4A3F30]">{l.bringers.length ? joinNames(l.bringers) : "No one yet"}</span>
              </span>
              <span className="flex flex-none gap-1">
                <button
                  type="button"
                  className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-md border-[1.5px] border-[#B9A77F] bg-[#FFFDF6] hover:bg-[#E4EDD6] disabled:opacity-40 focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#1F4A4A]"
                  aria-label={`Move spot ${l.spot} earlier`}
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                >
                  <ArrowUp aria-hidden size={18} />
                </button>
                <button
                  type="button"
                  className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-md border-[1.5px] border-[#B9A77F] bg-[#FFFDF6] hover:bg-[#E4EDD6] disabled:opacity-40 focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#1F4A4A]"
                  aria-label={`Move spot ${l.spot} later`}
                  disabled={i === lines.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown aria-hidden size={18} />
                </button>
              </span>
            </li>
          ))}
        </ol>
        {!lines.length ? <p className="text-[#4A3F30]">Nothing has a place on the land yet. Place your plants in the design first.</p> : null}
      </section>

      <Card className="mt-8">
        <h2 className="m-0 text-[1.25rem] font-medium">Fix the stake numbers</h2>
        <p className="mt-1">Once fixed, the cards, the stakes and the map keep these numbers, even if the plan changes after.</p>
        <Button variant={frozen ? "outline" : "solid"} onClick={() => void act({ step: "day.freeze", frozen: !frozen })} disabled={busy}>
          {frozen ? "The numbers are fixed. Let them move again" : "Fix the stake numbers"}
        </Button>
      </Card>

      <Card className="mt-4">
        <h2 className="m-0 text-[1.25rem] font-medium">Who speaks and who crowns</h2>
        <p className="mt-1">
          {speakers.length === 2 ? `${speakerName(plan, speakers[0])} and ${speakerName(plan, speakers[1])} take turns reading the speech.` : `${speakerName(plan, speakers[0] ?? "a")} reads the speech.`} {crownLine(plan)}
        </p>
        <Button variant="quiet" href={href("settings")}>
          Change this in settings
        </Button>
      </Card>

      <Notice tone="ask" title="Paper first" className="mt-4">
        <p>{DAY.paperFirst}</p>
        <Button variant="outline" href={href("print")}>
          Open the print pack
        </Button>
      </Notice>

      <div className="mt-8">
        <Big onClick={() => void act({ step: "day.phase", phase: "speech" })}>Begin the speech</Big>
      </div>
    </Page>
  );
}

/* ---------------- the speech ---------------- */

function Reader() {
  const { view, act } = useWedding();
  const { plan, day } = view;
  const claims = view.circle.claims;
  const [shift, setShift] = useState(0);
  const offline = useOfflineLine();
  useWakeLock(true);

  const lines = useMemo(() => speechLines(plan, day, claims), [plan, day, claims]);
  const n = lines.length;
  const at = Math.min(Math.max(0, day.at), Math.max(0, n - 1));
  const line = lines[at];
  const last = at >= n - 1;
  const speakers = plan.settings.speakers;
  const speaker = speakerFor(speakers, at, shift);
  const mins = minutesLeft(lines, at);
  const nameOf = new Map(claims.map((c) => [c.id, c.name ?? "Someone"]));

  const next = () => {
    if (last) void act({ step: "day.phase", phase: "words" });
    else void act({ step: "day.at", at: at + 1 });
  };

  return (
    <div className="wr fixed inset-0 z-[3000] overflow-y-auto" role="region" aria-label="The speech">
    <div className="mx-auto flex min-h-full w-full max-w-4xl flex-col gap-4 px-4 pb-6 pt-4 sm:px-8">
      <h1 className="sr-only">The speech</h1>
      <div className="flex items-start justify-between gap-3">
        <div>
          <Label>
            {speakerName(plan, speaker)} speaks{n ? ` · ${at + 1} of ${n}` : ""}
          </Label>
          <p className="m-0 mt-1 text-[0.95rem] text-[#4A3F30]">{n ? `About ${mins} ${mins === 1 ? "minute" : "minutes"} to go` : "No plants to name"}</p>
        </div>
        {speakers.length === 2 ? (
          <button
            type="button"
            className="min-h-[48px] flex-none cursor-pointer rounded-xl border-[1.5px] border-[#2F5236] bg-[#FFFDF6] px-4 text-[1rem] font-semibold text-[#234029] hover:bg-[#E4EDD6] focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#1F4A4A]"
            onClick={() => setShift((s) => s + 1)}
          >
            Pass to {speakerName(plan, other(speaker))}
          </button>
        ) : null}
      </div>
      {n ? <Progress label="Plants named" value={at + 1} max={n} valueText={`${at + 1} of ${n}`} /> : null}
      {offline}

      {line ? (
        <>
          <p className="m-0 mt-2 min-h-[1.5em] text-[1.4rem] leading-tight text-[#5F513C]">{at > 0 ? lines[at - 1].text : ""}</p>
          <p className="m-0 text-[clamp(3rem,8vw,5.75rem)] font-semibold leading-[1.04] tracking-[-0.015em]" aria-live="polite">
            <span className="sr-only">Spot {line.spot}. </span>
            {line.text}
          </p>
          <div className="flex flex-col gap-2 rounded-2xl bg-[#E4EDD6] px-4 py-3" role="status" aria-live="polite">
            <p className="m-0 text-[1.2rem] font-medium">
              <span className="mb-1 block w-fit rounded-full border-2 border-[#2B2419] px-3 py-[1px] text-[1.1rem] font-semibold">Spot {line.spot}</span>
              {bringersText(line.bringers)}
            </p>
            {line.claimIds.map((id) => {
              const here = day.arrived.includes(id);
              return (
                <p key={id} className="m-0 flex items-center gap-3 text-[1.2rem]">
                  <span aria-hidden className={`inline-block h-4 w-4 flex-none rounded-full border-2 border-[#2F5236] ${here ? "bg-[#2F5236]" : "bg-transparent"}`} />
                  <span>{here ? `${nameOf.get(id)} is standing on the spot.` : `${nameOf.get(id)} is walking to spot ${line.spot}.`}</span>
                </p>
              );
            })}
          </div>
          <p className="m-0 text-[1.4rem] leading-tight text-[#5F513C]">{last ? "That is the last plant. Your words come next." : `Next: ${lines[at + 1].text}`}</p>
        </>
      ) : (
        <p className="text-[1.4rem]">Nothing has a place on the land yet, so there is no speech to read. Go on to your words when you are ready.</p>
      )}

      <div className="mt-auto grid grid-cols-[6.5rem_1fr] gap-3 pt-4">
        <Big tone="cream" size="huge" className="!text-[1.25rem]" disabled={at === 0} onClick={() => void act({ step: "day.at", at: Math.max(0, at - 1) })}>
          Back
        </Big>
        <Big onClick={next}>{last ? "Now our words" : "Next plant"}</Big>
      </div>
      <p className="m-0 text-center text-[0.95rem] text-[#4A3F30]">The screen stays awake. The printed pack is in your pocket.</p>
      <div className="-mt-4 text-center">
        <Quiet onClick={() => void act({ step: "day.phase", phase: "before" })}>Go back to the setup</Quiet>
      </div>
    </div>
    </div>
  );
}

/* ---------------- the words and the crowning ---------------- */

function Words() {
  const { view, act } = useWedding();
  const { plan } = view;
  const first: Seat = plan.settings.speakers[0] ?? "a";
  const seats: Seat[] = [first, other(first)];
  return (
    <div className="wr mx-auto w-full max-w-4xl px-4 pb-10 pt-4 sm:px-8">
      <h1 className="sr-only">Your words and the crowning</h1>
      {useOfflineLine()}
      {seats.map((s, i) => (
        <section key={s} className="mb-8" aria-label={`${speakerName(plan, s)} speaks`}>
          <Label>
            {i + 1}. {speakerName(plan, s)} says
          </Label>
          <p className="m-0 mt-2 text-[clamp(2rem,6vw,3.5rem)] font-semibold leading-[1.1] tracking-[-0.01em]">{togetherWords(plan, s)}</p>
        </section>
      ))}
      {seats.map((s) => {
        const vows = plan.couple.seats[s].vows;
        const written = VOW_PARTS.filter((p) => vows?.[p]?.trim());
        if (!written.length) return null;
        return (
          <section key={`own-${s}`} className="mb-8" aria-label={`${speakerName(plan, s)}'s own words`} data-own-words={s}>
            <Label>{speakerName(plan, s)}, in your own words</Label>
            {written.map((p) => (
              <div key={p} className="mt-4">
                <Label className="!text-[0.85rem]">{PART_COPY[p].short}</Label>
                <p className="m-0 mt-1 whitespace-pre-wrap text-[clamp(1.75rem,6vw,2.75rem)] font-semibold leading-[1.2] tracking-[-0.01em]">{vows?.[p]}</p>
              </div>
            ))}
          </section>
        );
      })}
      <section className="mb-8 rounded-2xl border-2 border-[#B8741A] bg-[#FFF9E3] px-5 py-4" aria-label="The crowning">
        <Label>The crowning</Label>
        <p className="m-0 mt-2 text-[clamp(2rem,6vw,3.5rem)] font-semibold leading-[1.1]">{crownLine(plan)}</p>
      </section>
      <Big onClick={() => void act({ step: "day.phase", phase: "planting" })}>Everyone plants now</Big>
      <StepBack to="speech">Go back to the speech</StepBack>
    </div>
  );
}

/* ---------------- planting ---------------- */

function Planting() {
  const { view, act, error } = useWedding();
  const { plan, day } = view;
  const rows = useMemo(() => plantingItems(plan, day), [plan, day]);
  const lines = useMemo(() => speechLines(plan, day, view.circle.claims), [plan, day, view.circle.claims]);
  const byItem = new Map(lines.map((l) => [l.itemId, l]));
  const done = rows.filter((r) => day.planted.includes(r.item.id)).length;
  return (
    <div className="wr mx-auto w-full max-w-4xl px-4 pb-10 pt-4 sm:px-8">
      <h1 className="m-0 text-[clamp(2.75rem,8vw,5rem)] font-semibold leading-[1.04] tracking-[-0.015em]">{DAY.plantNow}</h1>
      {useOfflineLine()}
      <div className="mt-4">
        <Progress label="In the ground" value={done} max={Math.max(1, rows.length)} valueText={`${done} of ${rows.length}`} />
      </div>
      <p className="mt-2 text-[1.05rem] text-[#4A3F30]">People tap "planted" on their own phones. You can also tick one here, or mark the whole land at once.</p>
      <ul className="m-0 mt-3 list-none p-0">
        {rows.map(({ item, spot }) => {
          const on = day.planted.includes(item.id);
          const l = byItem.get(item.id);
          return (
            <li key={item.id} className="border-b border-[#E2D6BC]">
              <button
                type="button"
                aria-pressed={on}
                className="flex min-h-[56px] w-full cursor-pointer items-center gap-3 bg-transparent py-2 text-left hover:bg-[#E4EDD6] focus-visible:outline-[3px] focus-visible:outline-offset-[-3px] focus-visible:outline-[#1F4A4A]"
                onClick={() => void act({ step: "item.planted", itemId: item.id, planted: !on })}
              >
                <span aria-hidden className={`flex h-8 w-8 flex-none items-center justify-center rounded-md border-2 border-[#2F5236] ${on ? "bg-[#2F5236] text-white" : "bg-[#FFFDF6]"}`}>
                  {on ? <CheckIcon size={20} /> : null}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[1.1rem] leading-snug">
                    {spot !== undefined ? <b>{spot}. </b> : null}
                    {scrub(item.label)}
                  </span>
                  {l?.bringers.length ? <span className="block text-[0.95rem] text-[#4A3F30]">{joinNames(l.bringers)}</span> : null}
                </span>
                <span className="flex-none text-[0.95rem] text-[#4A3F30]">{on ? "Planted" : "Not yet"}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {error && error !== "offline" ? <p className="mt-3 text-[#8A2E12]">{TROUBLE[error]}</p> : null}
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <Big tone="cream" size="large" onClick={() => void act({ step: "day.plantAll" })}>
          Mark everything planted
        </Big>
        <Big size="large" onClick={() => void act({ step: "day.phase", phase: "done" })}>
          The land is planted
        </Big>
      </div>
      <StepBack to="words">Go back to the words</StepBack>
    </div>
  );
}

/* ---------------- done ---------------- */

function Done() {
  const { view } = useWedding();
  const { href } = useStage();
  const rows = plantingItems(view.plan, view.day);
  const done = rows.filter((r) => view.day.planted.includes(r.item.id)).length;
  return (
    <Page title="The land is planted" lead={DAY.afterPlanting}>
      {useOfflineLine()}
      <p className="mt-4 text-[1.5rem] font-medium">
        {done} of {rows.length} are in the ground.
      </p>
      <p className="text-[#4A3F30]">
        {longDate(view.day.date)}
        {view.day.time ? `, ${clockTime(view.day.time)}` : ""}
      </p>
      <Button size="large" href={href("living")}>
        Open the living map
      </Button>
      <StepBack to="planting">Go back to the planting</StepBack>
    </Page>
  );
}

export default function PartnerDay() {
  const { view } = useWedding();
  switch (view.day.phase) {
    case "speech":
      return <Reader />;
    case "words":
      return <Words />;
    case "planting":
      return <Planting />;
    case "done":
      return <Done />;
    default:
      return <Before />;
  }
}
