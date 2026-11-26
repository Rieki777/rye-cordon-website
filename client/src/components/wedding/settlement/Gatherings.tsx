/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The settlement's gatherings (lane SETTLE): work parties for a neighbor's
 * land, open days after them, and plain common gatherings, in the same shape
 * as a design's gatherings and with the same form for a plain one. Every
 * joined domain can call one and answer one ("We are coming", or "I am
 * coming" for one person, with a count). The domain a work party is for can
 * tie it to the planting day in its own design; nothing is copied either way.
 */

import { useId, useState, type FormEvent } from "react";
import { Button, ButtonRow, Card, Chip, Field, Select, TextArea } from "@/components/wedding/kit";
import { GatheringForm } from "@/components/wedding/ring/GatheringForm";
import { dayYear, todayYmd } from "@/components/wedding/ring/helpers";
import { comingTotal, comingWords, gatheringTitle, SETTLE_LIMITS, type GatheringKind, type SettleGathering, type SettleStep, type SettleView } from "@shared/wedding/settlement";
import { SETTLE_COPY } from "@shared/wedding/settlementCopy";

type Act = (step: SettleStep) => Promise<boolean>;

const nextDay = (ymd: string) => {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/** The form for a work party or an open day: the day, whose land, what to bring. */
function CallForm({ kind, view, after, busy, onDone, act }: { kind: Exclude<GatheringKind, "common">; view: SettleView; after?: SettleGathering; busy: boolean; onDone: () => void; act: Act }) {
  const me = view.who.domainId!;
  const [date, setDate] = useState(after ? nextDay(after.date) : "");
  const [time, setTime] = useState("");
  const [forDomain, setFor] = useState(me);
  const [title, setTitle] = useState("");
  const [where, setWhere] = useState("");
  const [bring, setBring] = useState("");
  const [note, setNote] = useState("");
  const hint = useId();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!date) return;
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
    <form onSubmit={submit} className="mt-3">
      {kind === "work-party" ? (
        <Select label={SETTLE_COPY.workPartyFor} value={forDomain} onChange={(e) => setFor(e.target.value)} options={(view.domains ?? []).map((d) => ({ value: d.id, label: d.id === me ? `${d.goesBy} (${SETTLE_COPY.yours})` : d.goesBy }))} />
      ) : null}
      <div className="grid gap-x-4 sm:grid-cols-2">
        <Field label="Day" type="date" value={date} min={after?.date} onChange={(e) => setDate(e.target.value)} required />
        <Field label="Time, if there is one" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
      </div>
      <Field label="A name for it, if you like" hint={kind === "work-party" ? "Left empty, it is called a work party for that land." : "Left empty, it is called an open day."} value={title} maxLength={SETTLE_LIMITS.title} onChange={(e) => setTitle(e.target.value)} />
      <Field label="Where to meet" value={where} maxLength={SETTLE_LIMITS.where} onChange={(e) => setWhere(e.target.value)} />
      {kind === "work-party" ? <TextArea label={SETTLE_COPY.bring} hint={SETTLE_COPY.bringHint} rows={2} value={bring} maxLength={SETTLE_LIMITS.bring} onChange={(e) => setBring(e.target.value)} /> : null}
      <TextArea label="A note" rows={2} value={note} maxLength={SETTLE_LIMITS.note} onChange={(e) => setNote(e.target.value)} />
      <ButtonRow>
        <Button type="submit" disabled={busy || !date} aria-describedby={!date ? hint : undefined}>
          {kind === "work-party" ? SETTLE_COPY.callWorkParty : after ? SETTLE_COPY.callOpenDay : "Call an open day"}
        </Button>
        <Button variant="quiet" onClick={onDone}>
          Cancel
        </Button>
      </ButtonRow>
      {!date ? (
        <p id={hint} className="wr-hint" style={{ margin: "6px 0 0" }}>
          Choose the day first.
        </p>
      ) : null}
    </form>
  );
}

/** "We are coming" with a count, or how many already said so. */
function Answer({ g, view, busy, act }: { g: SettleGathering; view: SettleView; busy: boolean; act: Act }) {
  const me = view.who.domainId;
  const mine = (view.domains ?? []).find((d) => d.id === me);
  const said = me ? g.coming[me] ?? 0 : 0;
  const [count, setCount] = useState(String(said || (mine?.alone ? 1 : 2)));
  if (!me || !mine) return null;
  const n = Math.max(1, Math.min(SETTLE_LIMITS.coming, Math.round(Number(count) || 1)));
  return (
    <div className="mt-3 flex flex-wrap items-end gap-3">
      {mine.alone ? null : (
        <Field label={SETTLE_COPY.howMany} type="number" inputMode="numeric" min={1} max={SETTLE_LIMITS.coming} value={count} onChange={(e) => setCount(e.target.value)} className="!mb-0 w-36" />
      )}
      <ButtonRow className="!mt-0">
        <Button variant={said ? "outline" : "solid"} disabled={busy} onClick={() => void act({ step: "gathering.answer", id: g.id, count: mine.alone ? 1 : n })}>
          {said && !mine.alone ? `${comingWords(false)}: ${n}` : comingWords(mine.alone)}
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

function GatheringCard({ g, view, busy, act, designBase }: { g: SettleGathering; view: SettleView; busy: boolean; act: Act; designBase?: string }) {
  const [openDay, setOpenDay] = useState(false);
  const domains = view.domains ?? [];
  const me = view.who.domainId;
  const name = (id: string) => domains.find((d) => d.id === id)?.goesBy ?? "a neighbor";
  const coming = Object.entries(g.coming);
  const follows = (view.gatherings ?? []).filter((x) => x.after === g.id);
  const forMe = g.kind === "work-party" && !!me && g.forDomain === me;
  const canRemove = view.who.keeper || (!!me && g.by === me);
  const kindWord = g.kind === "work-party" ? "Work party" : g.kind === "open-day" ? "Open day" : "Common gathering";
  return (
    <Card as="li" tone={g.kind === "work-party" ? "gold" : g.kind === "open-day" ? "river" : "plain"} className="list-none">
      <p className="wr-label m-0">{kindWord}</p>
      <h3 className="m-0 mt-1 text-[1.2rem] font-medium">{gatheringTitle(g, domains)}</h3>
      <p className="m-0 mt-1 font-medium">
        {dayYear(g.date)}
        {g.time ? `, ${g.time}` : ""}
      </p>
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
          <Button variant="outline" sentence onClick={() => setOpenDay((v) => !v)} aria-expanded={openDay}>
            {SETTLE_COPY.callOpenDay}
          </Button>
        ) : null}
        {forMe ? (
          <Button variant="quiet" disabled={busy} aria-pressed={!!g.linked} onClick={() => void act({ step: "gathering.link", id: g.id, on: !g.linked })}>
            {g.linked ? "Untie it from my planting day" : SETTLE_COPY.linkToDay}
          </Button>
        ) : null}
        {forMe && g.linked && designBase ? (
          <Button variant="quiet" href={`${designBase}/day`}>
            {SETTLE_COPY.openMyDay}
          </Button>
        ) : null}
        {canRemove ? (
          <Button variant="quiet" disabled={busy} onClick={() => void act({ step: "gathering.remove", id: g.id })} aria-label={`${SETTLE_COPY.remove}: ${gatheringTitle(g, domains)}`}>
            {SETTLE_COPY.remove}
          </Button>
        ) : null}
      </ButtonRow>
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
  return (
    <section aria-labelledby="st-gather" className="mt-10">
      <h2 id="st-gather" className="m-0 text-[1.4rem] font-medium">
        {SETTLE_COPY.gatherTitle}
      </h2>
      <p className="wr-hint mt-1">{SETTLE_COPY.gatherLead}</p>
      {atCap ? (
        <p className="wr-hint mt-3" data-gather-cap>
          {SETTLE_COPY.gatherCap}
        </p>
      ) : null}
      {member && !atCap ? (
        <ButtonRow className="mt-3">
          <Button variant={calling === "work-party" ? "solid" : "outline"} aria-expanded={calling === "work-party"} onClick={() => setCalling((c) => (c === "work-party" ? "" : "work-party"))}>
            {SETTLE_COPY.callWorkParty}
          </Button>
          <Button variant={calling === "common" ? "solid" : "outline"} sentence aria-expanded={calling === "common"} onClick={() => setCalling((c) => (c === "common" ? "" : "common"))}>
            {SETTLE_COPY.callCommon}
          </Button>
        </ButtonRow>
      ) : null}
      {calling === "work-party" && !atCap ? (
        <Card className="mt-3">
          <CallForm kind="work-party" view={view} busy={busy} act={act} onDone={() => setCalling("")} />
        </Card>
      ) : null}
      {calling === "common" && !atCap ? (
        <Card className="mt-3">
          <GatheringForm
            busy={busy}
            submitLabel={SETTLE_COPY.callCommon}
            onCancel={() => setCalling("")}
            onSave={async (v) => {
              const ok = await act({ step: "gathering.add", kind: "common", date: v.date, title: v.title, ...(v.time ? { time: v.time } : {}), ...(v.where ? { where: v.where } : {}), ...(v.note ? { note: v.note } : {}) });
              if (ok) setCalling("");
              return ok;
            }}
          />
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
              <GatheringCard key={g.id} g={g} view={view} busy={busy} act={act} designBase={designBase} />
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
