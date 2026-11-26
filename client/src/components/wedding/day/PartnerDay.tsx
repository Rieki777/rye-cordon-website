/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The wedding day as the couple sees it: setting up the speech before the
 * day, reading it from the mound, the words and the crowning, the planting
 * and the quiet end. One phase at a time, following day.phase.
 * A planting day (a land design) goes from the gathering, to the naming from
 * the mound or the gate, to everyone planting at once, to thanks: it has no
 * words step and no crowning. A later round can be read on its own from
 * <base>/day/r1; that reading is local to the phone, because the model has
 * no field for which round the day is on.
 */

import { useMemo, useState } from "react";
import { Check as CheckIcon } from "lucide-react";
import { Button, Card, Field, Notice, Page, Progress } from "@/components/wedding/kit";
import { KeptField } from "@/components/wedding/kit/Kept";
import { num } from "@/components/wedding/kit/num";
import { RoundsCard } from "@/components/wedding/circle/BooksGifts";
import { useStage } from "@/components/wedding/nav";
import { TROUBLE, useWedding } from "@/components/wedding/store";
import { DAY } from "@shared/wedding/copy";
import { ROUNDS, dayWords, laterRounds, type DayWords } from "@shared/wedding/dayWords";
import { plantingWindow, speechMinutes, type SpeechLine } from "@shared/wedding/land";
import { crownLine, openingWords, other, togetherWords } from "@shared/wedding/terms";
import { VOW_PARTS, type DayPhase, type Item, type Seat } from "@shared/wedding/types";
import { PART_COPY } from "@shared/wedding/wordsCopy";
import { Big, Label, OfflineLine, Quiet } from "./bits";
import { useOnline, useWakeLock } from "./hooks";
import SortableOrder from "./SortableOrder";
import { inGroundIds } from "@/components/wedding/ring/helpers";
import { bringersText, clockTime, countWords, dayLines, isPlace, joinNames, lineCounts, longDate, minutesLeft, plantingSplit, roundFromId, roundLines, scrub, speakerFor, speakerName, whenText } from "./logic";

function useWords(): DayWords {
  const { view } = useWedding();
  return dayWords(view.plan);
}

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
  const w = useWords();
  const lines = useMemo(() => dayLines(plan, day, view.circle.claims), [plan, day, view.circle.claims]);
  const minutes = speechMinutes(lines);
  const win = day.date ? plantingWindow(plan.land, day.date) : null;
  const tone = win ? ({ fine: "good", soft: "ask", strong: "care" } as const)[win.level] : "good";
  const title = win ? ({ fine: "A good time to plant", soft: "Plant with a little care", strong: "A hard time to plant" } as const)[win.level] : "";
  const speakers = plan.settings.speakers;
  const counts = lineCounts(lines, plan);
  const frozen = !!day.spots;

  return (
    <Page title={w.dayName} lead={w.reader.lead} hand="Read slowly. There is time.">
      {useOfflineLine()}
      <section className="mt-6" aria-labelledby="wd-when">
        <h2 id="wd-when" className="m-0 text-[1.5rem] font-medium">
          When and where
        </h2>
        <div className="wr-noprint grid gap-x-4 sm:grid-cols-2">
          <Field label="The day" type="date" defaultValue={day.date ?? ""} onChange={(e) => void act({ step: "day.set", date: e.target.value || null })} />
          <Field label="The time" hint="Dawn is usual." type="time" defaultValue={day.time ?? ""} onChange={(e) => void act({ step: "day.set", time: e.target.value || null })} />
        </div>
        <KeptField
          className="wr-noprint"
          label="The name of the place"
          saved={day.placeName ?? ""}
          maxLength={80}
          onKeep={(text) => text.trim() === (day.placeName ?? "") || act({ step: "day.set", placeName: text.trim() || null })}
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
          {w.reader.name}
        </h2>
        {w.reader.intro ? <p className="mt-1 text-[#4A3F30]">{w.reader.intro}</p> : null}
        <p className="mt-1 text-[#4A3F30]">
          {countWords(counts)} to name, about {minutes} {minutes === 1 ? "minute" : "minutes"}. Each one is read in the walking order, and its bringer goes to the numbered spot.
        </p>
        {plan.kind === "land" ? null : (
          <div className="mt-3 rounded-xl border-[1.5px] border-[#B9A77F] bg-[#FFFDF6] px-4 py-3" data-opening-words>
            <h3 className="m-0 font-mono text-[0.8rem] font-medium uppercase tracking-[0.1em] text-[#4A3F30]">Before the first plant</h3>
            {([plan.settings.speakers[0] ?? "a", other(plan.settings.speakers[0] ?? "a")] as Seat[]).map((s) => (
              <p key={s} className="m-0 mt-2 text-[1.15rem] leading-snug">
                <span className="block text-[0.95rem] text-[#4A3F30]">{speakerName(plan, s)} says</span>
                {openingWords(plan, s)}
              </p>
            ))}
          </div>
        )}
        {!lines.length ? <p className="text-[#4A3F30]">Nothing has a place on the land yet. Place your plants in the design first.</p> : null}
        {lines.length ? (
          <details className="wr-noprint mt-3 rounded-xl border-[1.5px] border-[#B9A77F] bg-[#FFFDF6] px-3 py-1">
            <summary className="flex min-h-[44px] cursor-pointer items-center text-[1.05rem] font-medium">Change the order</summary>
            <div className="pb-3">
              <p className="m-0 mt-1 text-[0.95rem] text-[#4A3F30]">Drag a row by its handle to move it. With a keyboard, focus a handle and press the up or down arrow.</p>
              {day.order.length ? (
                <div className="mt-2">
                  <Button variant="outline" onClick={() => void act({ step: "day.set", order: [] })}>
                    Back to the walking order
                  </Button>
                </div>
              ) : null}
              <SortableOrder lines={lines} onOrder={(order) => act({ step: "day.set", order })} />
            </div>
          </details>
        ) : null}
      </section>

      <Card className="wr-noprint mt-8">
        <h2 className="m-0 text-[1.25rem] font-medium">Fix the stake numbers</h2>
        <p className="mt-1">Once fixed, the cards, the stakes and the map keep these numbers, even if the design changes later.</p>
        <Button variant={frozen ? "outline" : "solid"} onClick={() => void act({ step: "day.freeze", frozen: !frozen })} disabled={busy}>
          {frozen ? "The numbers are fixed. Let them move again" : "Fix the stake numbers"}
        </Button>
      </Card>

      <Card className="mt-4">
        <h2 className="m-0 text-[1.25rem] font-medium">{w.reader.whoTitle}</h2>
        <p className="mt-1">
          {w.reader.whoLine(speakers)}
        </p>
        <Button className="wr-noprint" variant="quiet" href={href("settings")}>
          {w.reader.whoHint}
        </Button>
      </Card>

      <Notice tone="ask" title="Paper first" className="mt-4">
        <p>{w.day.paperFirst}</p>
        <Button className="wr-noprint" variant="outline" href={href("print")}>
          Open the print pack
        </Button>
      </Notice>

      <div className="wr-noprint sticky bottom-0 z-20 -mx-4 mt-8 border-t-[1.5px] border-[#B9A77F] bg-[#FBF6EA] px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 sm:mx-0 sm:rounded-2xl sm:border-[1.5px]" data-day-next>
        <Big onClick={() => void act({ step: "day.phase", phase: "speech" })}>
          {w.reader.begin}
        </Big>
      </div>
    </Page>
  );
}

/* ---------------- the speech ---------------- */

/** The reader for the day itself: where it is, and what comes after the last plant, is saved so every phone follows. */
function Reader() {
  const { view, act } = useWedding();
  const { plan, day } = view;
  const w = useWords();
  const lines = useMemo(() => dayLines(plan, day, view.circle.claims), [plan, day, view.circle.claims]);
  return (
    <ReaderScreen
      lines={lines}
      at={day.at}
      onAt={(n) => void act({ step: "day.at", at: n })}
      onFinish={() => void act({ step: "day.phase", phase: w.land ? "planting" : "words" })}
      onExit={() => void act({ step: "day.phase", phase: "before" })}
      exitLabel="Go back to the setup"
    />
  );
}

/** The reader for a later round. It runs on this phone only: the model has no field for which round the day is on. */
function RoundReader({ round }: { round: string }) {
  const { view } = useWedding();
  const { go } = useStage();
  const [at, setAt] = useState(0);
  const { lines } = useMemo(() => roundLines(view.plan, view.day, view.circle.claims, round), [view.plan, view.day, view.circle.claims, round]);
  return <ReaderScreen lines={lines} at={at} onAt={setAt} onFinish={() => go("day")} onExit={() => go("day")} exitLabel={ROUNDS.back} round={round} />;
}

interface ReaderProps {
  lines: SpeechLine[];
  at: number;
  onAt: (n: number) => void;
  /** pressed on the last plant */
  onFinish: () => void;
  onExit: () => void;
  exitLabel: string;
  /** the name of the round being read, when it is not the day itself */
  round?: string;
}

function ReaderScreen({ lines, at: rawAt, onAt, onFinish, onExit, exitLabel, round }: ReaderProps) {
  const { view } = useWedding();
  const { plan, day } = view;
  const claims = view.circle.claims;
  const w = useWords();
  const [shift, setShift] = useState(0);
  const offline = useOfflineLine();
  useWakeLock(true);

  const n = lines.length;
  const at = Math.min(Math.max(0, rawAt), Math.max(0, n - 1));
  const line = lines[at];
  const last = at >= n - 1;
  const speakers = plan.settings.speakers;
  const speaker = speakerFor(speakers, at, shift);
  const mins = minutesLeft(lines, at);
  const nameOf = new Map(claims.map((c) => [c.id, c.name ?? "Someone"]));
  const name = round ? `${w.reader.name}: ${round}` : w.reader.name;

  const nextIsPlace = !last && isPlace(plan.items.find((i) => i.id === lines[at + 1]?.itemId));
  const next = () => {
    if (last) onFinish();
    else onAt(at + 1);
  };

  return (
    <div className="wr fixed inset-0 z-[3000] overflow-y-auto" role="region" aria-label={name}>
    <div className="mx-auto flex min-h-full w-full max-w-4xl flex-col gap-4 px-4 pb-6 pt-4 sm:px-8">
      <h1 className="sr-only">{name}</h1>
      <div className="flex items-start justify-between gap-3">
        <div>
          <Label>
            {w.solo ? "You read" : w.reader.speaks(w.reader.speaker(speaker))}{n ? ` · ${at + 1} of ${n}` : ""}
          </Label>
          <p className="m-0 mt-1 text-[0.95rem] text-[#4A3F30]">{n ? `About ${mins} ${mins === 1 ? "minute" : "minutes"} to go` : "No plants to name"}</p>
        </div>
        {speakers.length === 2 ? (
          <Button variant="outline" className="flex-none" onClick={() => setShift((s) => s + 1)}>
            Pass to {w.reader.speaker(other(speaker))}
          </Button>
        ) : null}
      </div>
      {n ? <Progress label="Named so far" value={at + 1} max={n} valueText={`${at + 1} of ${n}`} /> : null}
      {offline}

      {line ? (
        <>
          <p className="m-0 mt-2 min-h-[1.5em] text-[1.4rem] leading-tight text-[#5F513C]">{at > 0 ? lines[at - 1].text : ""}</p>
          <p className="m-0 text-[clamp(3rem,8vw,5.75rem)] font-semibold lg:text-[clamp(40px,6vw,76px)] leading-[1.04] tracking-[-0.015em]" aria-live="polite">
            <span className="sr-only">Spot {line.spot}. </span>
            {line.text}
          </p>
          <div className="flex flex-col gap-2 rounded-2xl bg-[#E4EDD6] px-4 py-3" role="status" aria-live="polite">
            <p className="m-0 text-[1.2rem] font-medium">
              <span className="mb-1 block w-fit rounded-full border-2 border-[#2B2419] px-3 py-[1px] text-[1.1rem] font-semibold">Spot {line.spot}</span>
              {/* a place such as the mound is never brought by anyone, so it has no line about who brings it */}
              {isPlace(plan.items.find((i) => i.id === line.itemId)) && !line.bringers.length ? null : bringersText(line.bringers)}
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
          <p className="m-0 text-[1.4rem] leading-tight text-[#5F513C]">{last ? (round ? "That is the last plant of this round." : w.reader.last) : `Next: ${lines[at + 1].text}`}</p>
        </>
      ) : (
        <p className="text-[1.4rem]">{round ? "Nothing in this round has a place on the land yet, so there is nothing to read." : w.reader.empty}</p>
      )}

      <div className="sticky bottom-0 z-10 -mx-4 mt-auto grid grid-cols-[6.5rem_1fr] gap-3 border-t-[1.5px] border-[#E2D6BC] bg-[#FBF6EA] px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 sm:-mx-8 sm:px-8">
        <Big tone="cream" size="huge" disabled={at === 0} onClick={() => onAt(Math.max(0, at - 1))}>
          Back
        </Big>
        <Big onClick={next}>{last ? (round ? ROUNDS.finish : w.reader.lastButton) : nextIsPlace ? "Next" : "Next plant"}</Big>
      </div>
      <p className="m-0 text-center text-[0.95rem] text-[#4A3F30]">The screen stays awake. The printed pack is in your pocket.</p>
      <div className="-mt-4 text-center">
        <Quiet onClick={onExit}>{exitLabel}</Quiet>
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

/** One tick row: a plant that goes in the ground, or a place that is raised or built. */
function TickRow({ item, spot, on, inDay = on, bringers, yes, no }: { item: Item; spot?: number; on: boolean; inDay?: boolean; bringers: string[]; yes: string; no: string }) {
  const { act } = useWedding();
  return (
    <li className="border-b border-[#E2D6BC]">
      <button
        type="button"
        aria-pressed={on}
        className="flex min-h-[56px] w-full cursor-pointer items-center gap-3 bg-transparent py-2 text-left hover:bg-[#E4EDD6] focus-visible:outline-[3px] focus-visible:outline-offset-[-3px] focus-visible:outline-[#1F4A4A]"
        onClick={() => void act({ step: "item.planted", itemId: item.id, planted: !inDay })}
      >
        <span aria-hidden className={`flex h-8 w-8 flex-none items-center justify-center rounded-md border-2 border-[#2F5236] ${on ? "bg-[#2F5236] text-white" : "bg-[#FFFDF6]"}`}>
          {on ? <CheckIcon size={20} /> : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[1.1rem] leading-snug">
            {spot !== undefined ? <b>{spot}. </b> : null}
            {scrub(item.label)}
          </span>
          {bringers.length ? <span className="block text-[0.95rem] text-[#4A3F30]">{joinNames(bringers)}</span> : null}
        </span>
        <span className="flex-none text-[0.95rem] text-[#4A3F30]">{on ? yes : no}</span>
      </button>
    </li>
  );
}

function Planting() {
  const { view, act, error, busy } = useWedding();
  const { plan, day } = view;
  const w = useWords();
  const { plants, places } = useMemo(() => plantingSplit(plan, day), [plan, day]);
  const lines = useMemo(() => dayLines(plan, day, view.circle.claims), [plan, day, view.circle.claims]);
  const byItem = new Map(lines.map((l) => [l.itemId, l]));
  // a plant already marked in the ground in Living on it counts here too
  const ground = useMemo(() => new Set(inGroundIds(plan, day.planted)), [plan, day.planted]);
  const done = plants.filter((r) => ground.has(r.item.id)).length;
  const builtDone = places.filter((r) => day.planted.includes(r.item.id)).length;
  const [asking, setAsking] = useState(false);
  const all = done >= plants.length;
  const close = () => (all ? void act({ step: "day.phase", phase: "done" }) : setAsking(true));
  return (
    <div className="wr mx-auto w-full max-w-4xl px-4 pb-10 pt-4 sm:px-8">
      <h1 className="m-0 text-[clamp(2.75rem,8vw,5rem)] font-semibold leading-[1.04] tracking-[-0.015em]">{DAY.plantNow}</h1>
      {useOfflineLine()}
      <div className="mt-4">
        <Progress label="In the ground" value={done} max={Math.max(1, plants.length)} valueText={`${num(done)} of ${num(plants.length)} plants`} />
      </div>
      <p className="mt-2 text-[1.05rem] text-[#4A3F30]">People tap "planted" on their own phones. You can also tick one here, or mark the whole land at once.</p>
      <ul className="m-0 mt-3 list-none p-0">
        {plants.map(({ item, spot }) => (
          <TickRow key={item.id} item={item} spot={spot} on={ground.has(item.id)} inDay={day.planted.includes(item.id)} bringers={byItem.get(item.id)?.bringers ?? []} yes="Planted" no="Not yet" />
        ))}
      </ul>
      {places.length ? (
        <section className="mt-8" aria-labelledby="pl-built">
          <h2 id="pl-built" className="m-0 text-[1.5rem] font-medium">
            Places to raise or build
          </h2>
          <p className="mt-1 text-[#4A3F30]">
            {builtDone} of {places.length} are done. These are not planted. They are raised or built.
          </p>
          <ul className="m-0 mt-2 list-none p-0">
            {places.map(({ item, spot }) => (
              <TickRow key={item.id} item={item} spot={spot} on={day.planted.includes(item.id)} bringers={byItem.get(item.id)?.bringers ?? []} yes="Done" no="Not yet" />
            ))}
          </ul>
        </section>
      ) : null}
      {error && error !== "offline" ? <p className="mt-3 text-[var(--wr-warm-red)]">{TROUBLE[error]}</p> : null}
      {asking && !all ? (
        <Notice tone="ask" title={done === 0 ? "Nothing is marked as planted yet" : "Not every plant is marked"} className="mt-6">
          <p>
            {done === 0 ? "Nothing is marked as planted yet. " : `Only ${num(done)} of ${num(plants.length)} are marked as planted. `}Mark the rest, or close the day as it is?
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Big
              size="large"
              disabled={busy}
              onClick={async () => {
                await act({ step: "day.plantAll" });
                await act({ step: "day.phase", phase: "done" });
              }}
            >
              Mark the rest as planted
            </Big>
            <Big tone="cream" size="large" disabled={busy} onClick={() => void act({ step: "day.phase", phase: "done" })}>
              Close the day as it is
            </Big>
          </div>
          <div className="mt-2 text-center">
            <Quiet onClick={() => setAsking(false)}>Keep planting</Quiet>
          </div>
        </Notice>
      ) : (
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <Big tone="cream" size="large" onClick={() => void act({ step: "day.plantAll" })}>
            Mark everything planted
          </Big>
          <Big size="large" onClick={close}>
            The land is planted
          </Big>
        </div>
      )}
      <StepBack to={w.reader.backTo}>{w.reader.back}</StepBack>
    </div>
  );
}

/* ---------------- done ---------------- */

function Done() {
  const { view } = useWedding();
  const { href } = useStage();
  const w = useWords();
  const { plants } = plantingSplit(view.plan, view.day);
  const ground = new Set(inGroundIds(view.plan, view.day.planted));
  const done = plants.filter((r) => ground.has(r.item.id)).length;
  const whole = done >= plants.length;
  return (
    <Page title={whole ? "The land is planted" : `${w.dayName} is closed`} lead={whole ? w.day.afterPlanting : `${num(done)} of ${num(plants.length)} plants are marked as planted. The rest are still to go in.`}>
      {useOfflineLine()}
      <p className="mt-4 text-[1.5rem] font-medium">
        {num(done)} of {num(plants.length)} plants are in the ground.
      </p>
      <p className="text-[#4A3F30]">
        {longDate(view.day.date)}
        {view.day.time ? `, ${clockTime(view.day.time)}` : ""}
      </p>
      <Button size="large" href={href("living")}>
        Open the living map
      </Button>
      {laterRounds(view.plan.items).length ? <RoundsCard /> : null}
      <StepBack to="planting">{whole ? "Go back to the planting" : "Go back and mark more"}</StepBack>
    </Page>
  );
}

export default function PartnerDay() {
  const { view } = useWedding();
  const { id } = useStage();
  // a later round, read on its own from <base>/day/r1
  const round = roundFromId(view.plan.items, id);
  if (round) return <RoundReader round={round} />;
  switch (view.day.phase) {
    case "speech":
      return <Reader />;
    case "words":
      // a planting day has no words step: it goes straight to planting
      return view.plan.kind === "land" ? <Planting /> : <Words />;
    case "planting":
      return <Planting />;
    case "done":
      return <Done />;
    default:
      return <Before />;
  }
}
