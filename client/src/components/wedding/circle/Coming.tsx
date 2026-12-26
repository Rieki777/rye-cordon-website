/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Who is coming, on both sides of the door.
 * On a household's invitation it is one quiet question, a reply slip right
 * under the day and before any gift: will you be there, and how many of you.
 * A press is kept at once and says so, and the couple answers in their own
 * hand. On the couple's visiting page it is the answer beside each household,
 * one line that adds them all up, and on a household's own page the same slip,
 * for what was said at the door. The rules are in shared/wedding/coming.ts.
 */

import { useId, useRef, useState, type ReactNode } from "react";
import { Button, Card, Eyebrow, Notice, Segmented, Stat } from "@/components/wedding/kit";
import { useKept } from "@/components/wedding/kit/Kept";
import { useStage } from "@/components/wedding/nav";
import { useWedding } from "@/components/wedding/store";
import { COMING, asksWhoComes, comingCount, comingSum, comingWords, saidOf, saidOfAnother } from "@shared/wedding/coming";
import { dayWords } from "@shared/wedding/dayWords";
import { LIMITS, type Household } from "@shared/wedding/types";
import { landToday } from "@shared/wedding/year";
import { Stepper } from "./ui";
import "@/styles/wedding-coming.css";

/** The day, and whether anyone is asked about it now. The sample's wedding is always still to come. */
function useTheDay() {
  const { view, sample } = useWedding();
  return { date: view.day.date, asking: asksWhoComes(view.plan, view.day, sample ? "" : landToday(view.clock)) };
}

/** A tap on the stepper waits this long for the next one, so going from one to six is kept once. A yes or a no is kept at once. */
const STEP_REST_MS = 500;

interface SlipWords {
  ask: string;
  yes: string;
  no: string;
  howMany: string;
  counted: string;
  most: string;
}

/**
 * The slip itself: yes or no, and with a yes how many. `heard` is said back in the couple's hand, `foot` stands under it
 * all. A slip is of one day: its key is the date, so a day that moves while the page is open is asked about afresh.
 */
function Slip({ household, words, lead, heard, foot, className }: { household: Household; words: SlipWords; lead?: ReactNode; heard?: (people: number) => string; foot: string; className?: string }) {
  const { view, act } = useWedding();
  const id = useId();
  const said = saidOf(household, view.day.date);
  // the keeper Our words has: one save at a time, the newest wins, and a page put away takes what was pressed with it
  const kept = useKept(said === undefined ? "" : String(said), (n) => act({ step: "household.coming", id: household.id, people: Number(n), day: view.day.date }), { rest: STEP_REST_MS });
  const people = kept.value === "" ? undefined : Number(kept.value);
  const [pressed, setPressed] = useState(false);
  // a first yes counts one, whoever is holding the phone, and the number beside it asks for the others. A no that turns
  // back into a yes, or a day that moved, finds the number they said last
  const many = useRef(household.coming?.people || 1);
  if (people) many.current = people;

  const say = (n: number, now: boolean) => {
    if (n === people && kept.state !== "trouble") return;
    setPressed(true);
    kept.onChange({ target: { value: String(n) } });
    if (now) kept.keepNow();
  };
  const trouble = kept.state === "trouble";
  const row = useRef<HTMLDivElement>(null);
  const again = () => {
    // this button goes as soon as the save begins, so whoever pressed it by keyboard stands on their answer again
    row.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
    kept.keepNow();
  };

  return (
    <Card as="section" className={`wr-reply print:hidden ${className ?? ""}`} aria-labelledby={`${id}-h`} data-coming={people ?? "unsaid"}>
      <h2 id={`${id}-h`} className="m-0 text-xl font-semibold">
        {words.ask}
      </h2>
      {lead}
      <div className="wr-reply-says" ref={row}>
        <Segmented
          label={words.ask}
          hideLabel
          options={[
            { value: "yes", label: words.yes },
            { value: "no", label: words.no },
          ]}
          value={people === undefined ? undefined : people > 0 ? "yes" : "no"}
          onChange={(v) => say(v === "yes" ? many.current : 0, true)}
        />
        {people ? (
          <div className="wr-reply-many">
            <p className="m-0">
              {words.howMany} <span className="wr-hint">{words.counted}</span>
            </p>
            <Stepper label={`${words.howMany} ${words.counted}`} value={people} max={LIMITS.coming} onChange={(n) => say(n, false)} />
          </div>
        ) : null}
      </div>
      {/* a line of its own, so the last press moves neither button */}
      {people === LIMITS.coming ? <p className="wr-hint mt-2">{words.most}</p> : null}
      {people !== undefined && heard && !trouble ? <p className="wr-hand">{heard(people)}</p> : null}
      {trouble ? (
        <Notice tone="care" title={false} className="mt-3">
          <p className="m-0" role="alert">
            That did not save. The answer is still here.
          </p>
          <Button variant="quiet" className="-ml-[10px]" onClick={again}>
            Try again
          </Button>
        </Notice>
      ) : null}
      <p className="wr-hint wr-reply-foot">
        <span role="status">{!pressed || trouble || people === undefined ? "" : kept.state === "saved" ? "Saved." : "Saving."}</span> {foot}
      </p>
    </Card>
  );
}

/** On the invitation: will you be there? Nothing before the day has a date, and nothing once it has gone by. */
export function InvitationReply({ household }: { household: Household }) {
  const { view } = useWedding();
  const { date, asking } = useTheDay();
  if (!asking) return null;
  const w = dayWords(view.plan).coming;
  return <Slip key={date} household={household} words={w} heard={w.heard} foot={w.sees} lead={saidOfAnother(household, date) ? <p className="m-0 mt-1">{w.moved}</p> : null} />;
}

/** On the couple's page of one household: the same slip, for an answer given at the door. */
export function HouseholdReply({ household }: { household: Household }) {
  const { date, asking } = useTheDay();
  if (!asking) return null;
  return <Slip key={date} household={household} words={COMING} foot={COMING.tell} className="mt-6" />;
}

/** In the form that moves the day, once somebody has answered: whoever moves it knows what becomes of the answers. */
export function IfTheDayMoves() {
  const { view } = useWedding();
  if (!view.circle.households.some((h) => saidOf(h, view.day.date) !== undefined)) return null;
  return (
    <p className="wr-hint mt-2" data-if-moved>
      {COMING.ifMoved}
    </p>
  );
}

/** Beside each household on the couple's list: "5 people are coming". */
export function ComingBeside({ household }: { household: Household }) {
  const { date, asking } = useTheDay();
  const words = comingWords(household, date, asking);
  if (!words) return null;
  return (
    <p className="wr-coming-beside" data-coming-beside={saidOf(household, date) ?? "unsaid"}>
      {words}
    </p>
  );
}

/** Under the numbers at the top of the visiting: everyone who is coming, in one line. */
export function ComingSum({ className }: { className?: string }) {
  const { view } = useWedding();
  const { href } = useStage();
  const { date, asking } = useTheDay();
  const c = comingCount(view.circle.households, date);
  if (!view.circle.households.length) return null;
  if (!date) {
    return (
      <Card className={className} data-coming-sum="no-date">
        <Eyebrow className="!m-0">{COMING.label}</Eyebrow>
        <p className="m-0">{COMING.noDate}</p>
        <Button variant="quiet" href={href("day")} className="-mb-2 -ml-[10px]">
          {COMING.setDate}
        </Button>
      </Card>
    );
  }
  // a day that has gone by with nobody's answer (one from before the question was asked) has nothing to add up
  if (!asking && !c.yes && !c.no) return null;
  const sum = comingSum(c, asking);
  return (
    <Card className={`wr-coming-sum ${className ?? ""}`} data-coming-sum={c.people}>
      <Stat
        label={COMING.label}
        value={
          <>
            {c.people} <span className="wr-coming-from">{sum.from}</span>
          </>
        }
        hint={sum.rest}
      />
      {asking && view.couple?.hasGuestLink ? <p className="wr-hint mt-2">{COMING.openLink}</p> : null}
    </Card>
  );
}
