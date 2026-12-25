/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The settlement's gatherings (lane SETTLE): work parties for a neighbor's
 * land, open days after them, and plain common gatherings, in the same shape
 * as a design's gatherings. Every joined domain can call one and answer one,
 * with how many are coming ("I am coming" for one person, "We are coming" for
 * more). Each says who called it, and, when it is on somebody else's land,
 * that their yes is still awaited. The people of that land can call it off,
 * and tie a work party to the planting day in their own design; nothing is
 * copied either way.
 */

import { useId, useState, type FormEvent } from "react";
import { Button, ButtonRow, Card, Chip, Field, Select, TextArea } from "@/components/wedding/kit";
import { dayYear, timeWords, todayYmd } from "@/components/wedding/ring/helpers";
import { cleanForMembers } from "@shared/wedding/commons";
import { clean, cleanWhere, comingTotal, comingWords, gatheringTitle, hostNotYet, mayTakeAway, othersComing, SETTLE_LIMITS, type GatheringKind, type SettleGathering, type SettleStep, type SettleView } from "@shared/wedding/settlement";
import { SETTLE_COPY } from "@shared/wedding/settlementCopy";
import { backTo, Question } from "./Question";
import { TakenOut, type Words } from "./TakenOut";
import { TroubleLine, useClear } from "./trouble";

type Act = (step: SettleStep) => Promise<boolean>;

const nextDay = (ymd: string) => {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/** The three fields only the settlement's own people read, with what the cleaner leaves of them: a pasted map link goes, an address in words stays. */
export const memberWords = (t: { where: string; bring: string; note: string }): Words[] => [
  { what: "Where to meet", typed: t.where, cleaned: cleanWhere(t.where, SETTLE_LIMITS.where) },
  { what: "What to bring", typed: t.bring, cleaned: cleanForMembers(t.bring, SETTLE_LIMITS.bring) },
  { what: "The note", typed: t.note, cleaned: cleanForMembers(t.note, SETTLE_LIMITS.note) },
];

/** The form for a gathering: the day, whose land a work party is for, what to bring to it. Words the cleaner changes are shown as the neighbors will read them. */
function CallForm({ kind, view, after, busy, onDone, act }: { kind: GatheringKind; view: SettleView; after?: SettleGathering; busy: boolean; onDone: () => void; act: Act }) {
  const me = view.who.domainId!;
  const [date, setDate] = useState(after ? nextDay(after.date) : "");
  const [time, setTime] = useState("");
  const [forDomain, setFor] = useState(me);
  const [title, setTitle] = useState("");
  const [where, setWhere] = useState("");
  const [bring, setBring] = useState("");
  const [note, setNote] = useState("");
  const hint = useId();
  const spot = after ? `add:${after.id}` : `add:${kind}`;
  const clear = useClear(spot);
  const common = kind === "common";
  // a plain gathering has no land to be named for, so it needs a title of its own
  const missing = !date ? "Choose the day first." : common && !title.trim() ? "Say what is happening." : "";
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (missing) return;
    const ok = await act({
      step: "gathering.add",
      kind,
      date,
      ...(time ? { time } : {}),
      ...(title.trim() ? { title: title.trim() } : {}),
      ...(where.trim() ? { where: where.trim() } : {}),
      ...(bring.trim() ? { bring: bring.trim() } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(kind === "work-party" ? { forDomain } : {}),
      ...(after ? { after: after.id } : {}),
    });
    if (ok) onDone();
  };
  return (
    <form onSubmit={submit} onChange={clear} className={after ? "mt-3" : undefined}>
      {kind === "work-party" ? (
        <Select label={SETTLE_COPY.workPartyFor} value={forDomain} onChange={(e) => setFor(e.target.value)} options={(view.domains ?? []).map((d) => ({ value: d.id, label: d.id === me ? `${d.goesBy} (${SETTLE_COPY.yours})` : d.goesBy }))} />
      ) : null}
      <div className="grid gap-x-4 sm:grid-cols-2">
        <Field label="Day" type="date" value={date} min={after?.date} onChange={(e) => setDate(e.target.value)} required />
        <Field label="Time, if there is one" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
      </div>
      {common ? (
        <Field label="What is happening" value={title} maxLength={SETTLE_LIMITS.title} onChange={(e) => setTitle(e.target.value)} required />
      ) : (
        <Field label="A name for it, if you like" hint={kind === "work-party" ? "Left empty, it is called a work party for that land." : "Left empty, it is called an open day."} value={title} maxLength={SETTLE_LIMITS.title} onChange={(e) => setTitle(e.target.value)} />
      )}
      <Field label="Where to meet" hint={SETTLE_COPY.whereHint} value={where} maxLength={SETTLE_LIMITS.where} onChange={(e) => setWhere(e.target.value)} />
      {kind === "work-party" ? <TextArea label={SETTLE_COPY.bring} hint={SETTLE_COPY.bringHint} rows={2} value={bring} maxLength={SETTLE_LIMITS.bring} onChange={(e) => setBring(e.target.value)} /> : null}
      <TextArea label="A note" rows={2} value={note} maxLength={SETTLE_LIMITS.note} onChange={(e) => setNote(e.target.value)} />
      <TakenOut words={[{ what: "Its name", typed: title, cleaned: clean(title, SETTLE_LIMITS.title) }]} />
      <TakenOut lead={SETTLE_COPY.membersTakenOut} words={memberWords({ where, bring, note })} />
      <ButtonRow>
        <Button type="submit" disabled={busy || !!missing} aria-describedby={missing ? hint : undefined}>
          {common ? SETTLE_COPY.callCommon : kind === "work-party" ? SETTLE_COPY.callWorkParty : after ? SETTLE_COPY.callOpenDay : "Call an open day"}
        </Button>
        <Button
          variant="quiet"
          onClick={() => {
            clear();
            onDone();
          }}
        >
          Cancel
        </Button>
      </ButtonRow>
      {missing ? (
        <p id={hint} className="wr-hint" style={{ margin: "6px 0 0" }}>
          {missing}
        </p>
      ) : null}
      <TroubleLine at={spot} />
    </form>
  );
}

/** How many are coming, and "I am coming" or "We are coming" by that number. A design begun by one person may still bring a family. */
function Answer({ g, view, busy, act }: { g: SettleGathering; view: SettleView; busy: boolean; act: Act }) {
  const me = view.who.domainId;
  const mine = (view.domains ?? []).find((d) => d.id === me);
  const said = me ? g.coming[me] ?? 0 : 0;
  const [count, setCount] = useState(String(said || (mine?.alone ? 1 : 2)));
  const clear = useClear(`gathering:${g.id}`);
  if (!me || !mine) return null;
  const n = Math.max(1, Math.min(SETTLE_LIMITS.coming, Math.round(Number(count) || 1)));
  return (
    <div className="mt-3 flex flex-wrap items-end gap-3">
      <Field label={SETTLE_COPY.howMany} type="number" inputMode="numeric" min={1} max={SETTLE_LIMITS.coming} value={count} onChange={(e) => (setCount(e.target.value), clear())} className="!mb-0 w-36" />
      <ButtonRow className="!mt-0">
        <Button variant={said ? "outline" : "solid"} disabled={busy} onClick={() => void act({ step: "gathering.answer", id: g.id, count: n })}>
          {/* the number is on the button only once it is an answer: before that it would read as one already given */}
          {n === 1 || !said ? comingWords(n === 1) : `${comingWords(false)}: ${n}`}
        </Button>
        {said ? (
          <Button variant="quiet" disabled={busy} onClick={() => void act({ step: "gathering.answer", id: g.id, count: 0 })}>
            {SETTLE_COPY.notComing}
          </Button>
        ) : null}
      </ButtonRow>
    </div>
  );
}

/** The question before a gathering goes: one still to come is called off, a past one is only tidied away. */
function TakeAway({ g, view, busy, act, past, onKeep }: { g: SettleGathering; view: SettleView; busy: boolean; act: Act; past?: boolean; onKeep: () => void }) {
  // the ones to tell: never the reader, and the people coming only to the open day that goes with it too
  const people = othersComing(g, view.gatherings ?? [], view.who.domainId);
  const parts = past
    ? []
    : [
        ...(people ? [SETTLE_COPY.callOffComing(people)] : []),
        ...((view.gatherings ?? []).some((x) => x.after === g.id) ? [SETTLE_COPY.callOffOpenDay] : []),
        ...(people ? [SETTLE_COPY.callOffTell] : []),
      ];
  return (
    <div className="mt-3">
      <Question>{[past ? SETTLE_COPY.removeAsk : SETTLE_COPY.callOffAsk, ...parts].join(" ")}</Question>
      <ButtonRow className="mt-2">
        <Button
          variant="outline"
          disabled={busy}
          onClick={async () => {
            // the card goes with it: the section's heading takes the focus
            if (await act({ step: "gathering.remove", id: g.id })) document.getElementById("st-gather")?.focus();
          }}
        >
          {past ? SETTLE_COPY.removeYes : SETTLE_COPY.callOffYes}
        </Button>
        <Button variant="quiet" onClick={onKeep}>
          {SETTLE_COPY.keepIt}
        </Button>
      </ButtonRow>
    </div>
  );
}

function GatheringCard({ g, view, busy, act, designBase, past }: { g: SettleGathering; view: SettleView; busy: boolean; act: Act; designBase?: string; past?: boolean }) {
  const [openDay, setOpenDay] = useState(false);
  const domains = view.domains ?? [];
  const me = view.who.domainId;
  const name = (id: string) => domains.find((d) => d.id === id)?.goesBy ?? "a neighbor";
  const coming = Object.entries(g.coming);
  const follows = (view.gatherings ?? []).filter((x) => x.after === g.id);
  const forMe = g.kind === "work-party" && !!me && g.forDomain === me;
  const canRemove = mayTakeAway(g, view.gatherings ?? [], view.who);
  const [asking, setAsking] = useState(false);
  const askButton = useId();
  const clear = useClear(`gathering:${g.id}`);
  const clearOpenDay = useClear(`add:${g.id}`);
  const awaited = past ? undefined : hostNotYet(g, view.gatherings ?? []);
  const kindWord = g.kind === "work-party" ? "Work party" : g.kind === "open-day" ? "Open day" : "Common gathering";
  return (
    <Card as="li" tone={g.kind === "work-party" ? "gold" : g.kind === "open-day" ? "river" : "plain"} className="list-none">
      <p className="wr-label m-0">{kindWord}</p>
      <h3 className="m-0 mt-1 text-[1.2rem] font-medium">{gatheringTitle(g, domains)}</h3>
      <p className="m-0 mt-1 font-medium">
        {dayYear(g.date)}
        {g.time ? `, ${timeWords(g.time)}` : ""}
      </p>
      <p className="wr-hint m-0 mt-1">{!g.by ? SETTLE_COPY.calledByGone : g.by === me ? SETTLE_COPY.calledByYou : SETTLE_COPY.calledBy(name(g.by))}</p>
      {awaited ? <p className="m-0 mt-1 font-medium">{awaited === me ? SETTLE_COPY.youNotYet : SETTLE_COPY.hostNotYet(name(awaited))}</p> : null}
      {g.where ? <p className="m-0 mt-1">Where: {g.where}</p> : null}
      {g.bring ? (
        <p className="m-0 mt-1">
          <span className="font-semibold">{SETTLE_COPY.bring}:</span> {g.bring}
        </p>
      ) : null}
      {g.note ? <p className="m-0 mt-1 whitespace-pre-line">{g.note}</p> : null}
      {g.after ? <p className="wr-hint m-0 mt-1">After {gatheringTitle((view.gatherings ?? []).find((x) => x.id === g.after) ?? { kind: "work-party", title: "", forDomain: "" }, domains).replace(/^A /, "the ")}.</p> : null}
      {g.linked ? <p className="wr-hint m-0 mt-1">{forMe ? SETTLE_COPY.linkedHint : SETTLE_COPY.linkedOthers}</p> : null}
      <div className="mt-2">
        <p className="wr-label m-0">{SETTLE_COPY.comingFrom}</p>
        {coming.length ? (
          <ul className="m-0 mt-1 flex list-none flex-wrap gap-2 p-0">
            {coming.map(([id, c]) => (
              <li key={id}>
                <Chip tone="forest">{`${name(id)}: ${c}`}</Chip>
              </li>
            ))}
            <li className="self-center text-[0.98rem]">{`${comingTotal(g)} in all`}</li>
          </ul>
        ) : (
          <p className="wr-hint m-0">{SETTLE_COPY.noOneYet}</p>
        )}
      </div>
      <Answer g={g} view={view} busy={busy} act={act} />
      <ButtonRow className="mt-2">
        {g.kind === "work-party" && me && !follows.length ? (
          <Button variant="outline" sentence onClick={() => (clearOpenDay(), setOpenDay((v) => !v))} aria-expanded={openDay}>
            {SETTLE_COPY.callOpenDay}
          </Button>
        ) : null}
        {forMe ? (
          <Button variant="quiet" disabled={busy} aria-pressed={!!g.linked} onClick={() => void act({ step: "gathering.link", id: g.id, on: !g.linked })}>
            {g.linked ? "Untie it from your planting day" : SETTLE_COPY.linkToDay}
          </Button>
        ) : null}
        {forMe && g.linked && designBase ? (
          <Button variant="quiet" href={`${designBase}/day`}>
            {SETTLE_COPY.openMyDay}
          </Button>
        ) : null}
        {canRemove && !asking ? (
          <Button id={askButton} variant="quiet" disabled={busy} onClick={() => (clear(), setAsking(true))} aria-label={`${past ? SETTLE_COPY.remove : SETTLE_COPY.callOff}: ${gatheringTitle(g, domains)}`}>
            {past ? SETTLE_COPY.remove : SETTLE_COPY.callOff}
          </Button>
        ) : null}
      </ButtonRow>
      {canRemove && asking ? (
        <TakeAway
          g={g}
          view={view}
          busy={busy}
          act={act}
          past={past}
          onKeep={() => {
            clear();
            setAsking(false);
            backTo(askButton);
          }}
        />
      ) : null}
      <TroubleLine at={`gathering:${g.id}`} />
      {openDay ? <CallForm kind="open-day" view={view} after={g} busy={busy} act={act} onDone={() => setOpenDay(false)} /> : null}
    </Card>
  );
}

export function Gatherings({ view, busy, act, designBase, today = todayYmd() }: { view: SettleView; busy: boolean; act: Act; designBase?: string; today?: string }) {
  const [calling, setCalling] = useState<"" | "work-party" | "common">("");
  const all = [...(view.gatherings ?? [])].sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? ""));
  const coming = all.filter((g) => g.date >= today);
  const past = all.filter((g) => g.date < today).reverse();
  const member = !!view.who.domainId;
  // lane SEC3: one domain keeps at most so many gatherings, so it can never fill the settlement for the others
  const mineCount = all.filter((g) => g.by === view.who.domainId).length;
  const atCap = member && mineCount >= SETTLE_LIMITS.gatheringsPerDomain;
  const clearParty = useClear("add:work-party");
  const clearCommon = useClear("add:common");
  // each button opens its own form and shuts it again; either way the form starts afresh
  const toggle = (kind: "work-party" | "common") => {
    clearParty();
    clearCommon();
    setCalling((c) => (c === kind ? "" : kind));
  };
  return (
    <section aria-labelledby="st-gather" className="mt-10">
      <h2 id="st-gather" tabIndex={-1} className="m-0 outline-offset-4 text-[1.4rem] font-medium">
        {SETTLE_COPY.gatherTitle}
      </h2>
      <p className="wr-hint mt-1">{SETTLE_COPY.gatherLead}</p>
      <p className="wr-hint mt-1">{SETTLE_COPY.noMessages}</p>
      {atCap ? (
        <p className="wr-hint mt-3" data-gather-cap>
          {SETTLE_COPY.gatherCap}
        </p>
      ) : null}
      {member && !atCap ? (
        <ButtonRow className="mt-3">
          <Button variant="outline" aria-expanded={calling === "work-party"} onClick={() => toggle("work-party")}>
            {SETTLE_COPY.callWorkParty}
          </Button>
          <Button variant="outline" aria-expanded={calling === "common"} onClick={() => toggle("common")}>
            {SETTLE_COPY.callCommon}
          </Button>
        </ButtonRow>
      ) : null}
      {calling && !atCap ? (
        <Card className="mt-3">
          <CallForm key={calling} kind={calling} view={view} busy={busy} act={act} onDone={() => setCalling("")} />
        </Card>
      ) : null}
      {coming.length ? (
        <ul className="m-0 mt-4 flex list-none flex-col gap-3 p-0">
          {coming.map((g) => (
            <GatheringCard key={g.id} g={g} view={view} busy={busy} act={act} designBase={designBase} />
          ))}
        </ul>
      ) : (
        <p className="mt-3">{SETTLE_COPY.gatherNone}</p>
      )}
      {past.length ? (
        <details className="mt-4">
          <summary className="min-h-[44px] cursor-pointer py-2 font-medium">{SETTLE_COPY.past}</summary>
          <ul className="m-0 mt-2 flex list-none flex-col gap-3 p-0">
            {past.map((g) => (
              <GatheringCard key={g.id} past g={g} view={view} busy={busy} act={act} designBase={designBase} />
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
