/** @jsxRuntime automatic @jsxImportSource react */
/*
 * What the couple's registry offers beyond the plants: the first shelter and
 * table (the books' first night on the land), gifts of care for after a
 * birth, and the later planting rounds, each its own list with a day that
 * can be called. The first two are optional teachings, off until the
 * partners turn them on, and only the partners see these offers. Nothing
 * reaches a guest until the partners open the gifts, because a gift that
 * does not exist cannot be seen. Everything from the books is a close
 * paraphrase with book and chapter, never our own claim.
 */

import { useState } from "react";
import { Button, Card, Check, Eyebrow, Field, Notice } from "@/components/wedding/kit";
import { useStage } from "@/components/wedding/nav";
import { CARE, FIRST_NIGHT, ROUNDS, careItems, firstNightFor, firstNightItem, isFirstNight, laterRounds, roundGatheringTitle } from "@shared/wedding/dayWords";
import { LIMITS } from "@shared/wedding/types";
import { useCircleData } from "./data";
import { roundGathering, roundWhen } from "./helpers";
import { useTry } from "./ui";

/** "Planting day: Saturday, April 10" under a later round's heading, when its day has been called. */
export function RoundDate({ round }: { round: string }) {
  const { view } = useCircleData();
  const when = roundWhen(roundGathering(view.circle.gatherings, round));
  if (!when) return null;
  return (
    <p className="m-0 mb-2 text-[0.95rem]" style={{ color: "var(--wr-soft)" }} data-round-date>
      The planting day for this round: {when}
    </p>
  );
}

/** The books' line for the first shelter and table, wherever that gift is shown. */
export function FirstNightLine({ className }: { className?: string }) {
  const { view } = useCircleData();
  const night = firstNightFor(view.plan);
  return (
    <div className={className} data-first-night-line>
      <p className="wr-eyebrow" style={{ margin: "0 0 4px" }}>
        {FIRST_NIGHT.fromBooks}
      </p>
      <p className="m-0">{night.line}</p>
      <p className="wr-hint" style={{ margin: "4px 0 0" }}>
        {night.source}
      </p>
    </div>
  );
}

/** The partners' two optional offers and the rounds card, in the order the registry shows them. */
export default function BooksGifts() {
  return (
    <>
      <FirstNightOffer />
      <CareOffer />
      <RoundsAfterTheDay />
    </>
  );
}

/** The later rounds, once the day itself is done. Before that the lists below are enough. */
function RoundsAfterTheDay() {
  const { view } = useCircleData();
  return view.day.phase === "done" ? <RoundsCard /> : null;
}

/* ---------------- the first shelter and table ---------------- */

function FirstNightOffer() {
  const { view, items } = useCircleData();
  const { run, busy, why } = useTry();
  if (!view.couple?.addons["first-night"]) return null;
  const made = items.find(isFirstNight);
  return (
    <Card as="section" tone="gold" className="mt-8" aria-labelledby="first-night-h" data-first-night>
      <Eyebrow className="!m-0">
        <span id="first-night-h">{FIRST_NIGHT.title}</span>
      </Eyebrow>
      <p className="m-0 mt-2">{FIRST_NIGHT.lead}</p>
      <FirstNightLine className="mt-3" />
      {why ? (
        <div className="mt-2">
          <Notice tone="care" title={false}>
            {why}
          </Notice>
        </div>
      ) : null}
      {made ? (
        <p className="m-0 mt-3" role="status" style={{ color: "var(--wr-forest)" }}>
          {FIRST_NIGHT.done}
        </p>
      ) : (
        <div className="wr-btnrow">
          <Button
            disabled={busy}
            onClick={() => void run({ step: "item.add", item: firstNightItem() })}
          >
            {FIRST_NIGHT.open}
          </Button>
        </div>
      )}
    </Card>
  );
}

/* ---------------- gifts of care for after a birth ---------------- */

function CareOffer() {
  const { view, items } = useCircleData();
  const { run, busy, why } = useTry();
  const [first, setFirst] = useState("");
  const [kinds, setKinds] = useState<Record<string, boolean>>({ meals: true, chores: true, company: true });
  const [empty, setEmpty] = useState<"date" | "kind" | null>(null);
  if (!view.couple?.addons["child-tree"]) return null;
  const opened = items.some((i) => i.round === CARE.round);
  const chosen = CARE.kinds.filter((k) => kinds[k.key]);

  const open = async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(first)) return setEmpty("date");
    if (!chosen.length) return setEmpty("kind");
    setEmpty(null);
    await run({ step: "item.addMany", items: careItems(first, chosen.map((k) => k.key)) });
  };

  return (
    <Card as="section" className="mt-8" aria-labelledby="care-h" data-care-offer>
      <Eyebrow className="!m-0">
        <span id="care-h">{CARE.title}</span>
      </Eyebrow>
      <p className="m-0 mt-2">{CARE.lead}</p>
      <p className="wr-hint" style={{ margin: "6px 0 0" }}>
        {CARE.source}
      </p>
      {opened ? (
        <p className="m-0 mt-3" role="status" style={{ color: "var(--wr-forest)" }}>
          {CARE.opened}
        </p>
      ) : (
        <form
          className="mt-3 flex flex-col gap-3"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void open();
          }}
        >
          <Field label={CARE.firstDay} type="date" value={first} hint={CARE.firstHint} onChange={(e) => setFirst(e.target.value)} error={empty === "date" ? CARE.noDate : undefined} />
          <fieldset className="m-0 min-w-0 border-0 p-0">
            <legend className="wr-label mb-1 p-0">Which kinds of care</legend>
            {CARE.kinds.map((k) => (
              <Check key={k.key} label={k.choice} hint={k.label} checked={!!kinds[k.key]} onChange={(e) => setKinds((s) => ({ ...s, [k.key]: e.target.checked }))} />
            ))}
            {empty === "kind" ? (
              <p role="alert" className="m-0" style={{ color: "var(--wr-warm-red)" }}>
                {CARE.none}
              </p>
            ) : null}
          </fieldset>
          {why ? (
            <Notice tone="care" title={false}>
              {why}
            </Notice>
          ) : null}
          <div className="wr-btnrow" style={{ marginTop: 0 }}>
            <Button type="submit" disabled={busy}>
              {CARE.open}
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}

/* ---------------- the next planting days ---------------- */

export function RoundsCard() {
  const { view, items } = useCircleData();
  const { href } = useStage();
  const rounds = laterRounds(items);
  if (!rounds.length) return null;
  return (
    <Card as="section" className="mt-8" aria-labelledby="rounds-h" data-rounds>
      <h2 id="rounds-h" className="m-0 text-2xl font-medium">
        {ROUNDS.title}
      </h2>
      <p className="m-0 mt-1" style={{ color: "var(--wr-soft)" }}>
        {ROUNDS.lead}
      </p>
      <ul className="m-0 mt-3 flex list-none flex-col gap-4 p-0">
        {rounds.map((r, k) => (
          <li key={r.name} className="border-t pt-3" style={{ borderColor: "var(--wr-line)" }}>
            <RoundCall name={r.name} count={r.items.reduce((n, i) => n + i.qty, 0)} gatherings={view.circle.gatherings} readHref={href("day", `r${k + 1}`)} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

function RoundCall({ name, count, gatherings, readHref }: { name: string; count: number; gatherings: ReturnType<typeof useCircleData>["view"]["circle"]["gatherings"]; readHref: string }) {
  const { view } = useCircleData();
  const { run, busy, why } = useTry();
  const g = roundGathering(gatherings, name);
  const [date, setDate] = useState(g?.date ?? "");
  const [empty, setEmpty] = useState(false);
  const when = roundWhen(g);
  const save = async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || roundGatheringTitle(name).length > LIMITS.name) return setEmpty(true);
    setEmpty(false);
    if (g) await run({ step: "gathering.update", id: g.id, date });
    else await run({ step: "gathering.add", date, title: roundGatheringTitle(name), ...(view.day.placeName ? { where: view.day.placeName } : {}) });
  };
  return (
    <div>
      <h3 className="m-0 text-lg font-semibold">
        {name}
        <span style={{ color: "var(--wr-soft)", fontWeight: 400 }}>{` · ${count} ${count === 1 ? "plant" : "plants"}`}</span>
      </h3>
      <p className="m-0 mt-1" style={{ color: "var(--wr-soft)" }}>
        {when || ROUNDS.noDate}
      </p>
      <form
        className="mt-2 flex flex-col gap-2"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label={ROUNDS.dateLabel} type="date" value={date} onChange={(e) => setDate(e.target.value)} error={empty ? "Choose a date. A round with a very long name cannot be called, so shorten its name in the design." : undefined} />
        {why ? (
          <Notice tone="care" title={false}>
            {why}
          </Notice>
        ) : null}
        <div className="wr-btnrow" style={{ marginTop: 0 }}>
          <Button type="submit" disabled={busy}>
            {g ? ROUNDS.change : ROUNDS.call}
          </Button>
          {g ? (
            <Button variant="quiet" disabled={busy} onClick={() => void run({ step: "gathering.remove", id: g.id })}>
              {ROUNDS.clear}
            </Button>
          ) : null}
          <Button variant="outline" href={readHref}>
            {ROUNDS.read}
          </Button>
        </div>
      </form>
    </div>
  );
}
