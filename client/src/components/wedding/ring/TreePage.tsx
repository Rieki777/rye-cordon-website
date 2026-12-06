/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The page for one tree or place on the living map: what it is and who
 * brought it, when it went into the ground, a photo for each year since, how
 * big its crown is at its age and how big it will be, and every note written
 * about it with its photos. A partner can add to any; a household or guest to
 * the plants they brought. The address is <base>/living/<itemId>.
 * On a land design a partner can mark a plant in the ground (`growing`), and
 * before any planting day is called the page says nothing of who brought it.
 * A remembrance tree shows its partners a quiet card where they keep a name
 * and a few words, as a private journal note nobody else is ever sent.
 */

import { useEffect, useRef, useState, type FormEvent, type Ref } from "react";
import { Link } from "wouter";
import { Card, Button, ButtonRow, Empty, Field, TextArea, cap } from "@/components/wedding/kit";
import { useStage } from "@/components/wedding/nav";
import LandMap, { CrownIcon } from "@/components/wedding/map";
import { TROUBLE, useWedding } from "@/components/wedding/store";
import { CHILD, REMEMBRANCE } from "@shared/wedding/copy";
import { isChildTree, isNamesNote } from "@shared/wedding/grove";
import { ChildPins, InTheGrove, NamesWritten } from "./Grove";
import { isRemembrance, readRemembrance, remembranceText } from "@shared/wedding/remembrance";
import { itemName } from "@shared/wedding/geometry";
import { dayWords as wordsFor } from "@shared/wedding/dayWords";
import { coupleTitle, designingAlone, namingKind, who } from "@shared/wedding/terms";
import { LIMITS, ROLE_KIND, type Item, type Journal, type Plan } from "@shared/wedding/types";
import { joinNames, longDate, scrub } from "../day/logic";
import { NamesHere } from "./NamesHere";
import { NotePhoto } from "./Photo";
import { NoteForm, NoteList } from "./Notes";
import { isInGround } from "./helpers";
import { ageYears, bringersOf, growth, meters, notesOf, plantedYear, rowStart, stampLong, stopFor, yearOfDay, yearRow, yearsWords } from "./photos";

const heading = "m-0 mb-3 text-2xl font-medium";

/** Who tends this land, as a household or a guest reads it: "me" and "us" on their phone would mean themselves. */
export function hostNames(plan: Pick<Plan, "couple" | "kind">): string {
  const named = (["a", "b"] as const).map((seat) => who(plan, seat).name).filter(Boolean);
  if (named.length) return named.join(" and ");
  return plan.kind === "land" ? "the people who tend this land" : coupleTitle(plan);
}

export default function TreePage({ item, nowYear = new Date().getFullYear() }: { item: Item; nowYear?: number }) {
  const { view } = useWedding();
  const { href } = useStage();
  const plan = view.plan;
  const w = wordsFor(plan);
  const partner = view.role === "partner";
  const claims = view.circle.claims;
  const { names, count } = bringersOf(claims, item.id);
  const held = claims.some((c) => c.itemId === item.id && c.mine && !c.pending);
  const canWrite = partner || held;
  const all = notesOf(view.after.journal, item.id);
  // the words kept for a remembrance tree have their own card, so they are not listed twice
  const remembered = item.remembrance && partner ? all.filter(isRemembrance) : [];
  // lane GROVE: the names written at the family tree and a child's pins have their own cards, so they are not listed twice
  const notes = all.filter((n) => !(remembered.length && isRemembrance(n)) && !isNamesNote(n) && !(n.private && n.at));
  const name = scrub(item.label) || itemName(item, namingKind(plan));
  const kindName = itemName(item, namingKind(plan));
  const isPlant = ROLE_KIND[item.role] === "plant";
  // a land design that has called no one: no bringers, no day
  const alone = w.land && !plan.plantingDay;
  const back = w.land ? "Back to Living on it" : "Back to the living map";

  const inGround = isInGround(plan, item, view.day.planted);
  // a partner of a land design marks a plant in the ground themselves; one the day planted stays planted
  const canMark = partner && w.land && isPlant && !view.day.planted.includes(item.id);
  const year = plantedYear(inGround, view.day.date);
  const age = ageYears(year, nowYear);
  const tiles = yearRow(notes, rowStart(year, notes, nowYear, yearOfDay(view.day.date)), nowYear);
  const grew = growth(item);
  const now = age !== undefined ? grew.find((g) => g.years === stopFor(age)) : undefined;
  const full = grew.length ? grew[grew.length - 1] : undefined;

  const who = names.length ? `Brought by ${joinNames(names)}.` : count > 0 ? "A friend is bringing this one." : isPlant ? (!partner ? `Brought by ${hostNames(plan)}.` : designingAlone(plan) ? "Brought by you." : "Brought by the two of you.") : !partner ? "This one belongs to the land." : "This is yours.";
  // a pond or a house is built, not planted: its page says nothing about the ground
  const when = !isPlant
    ? inGround || alone
      ? null
      : item.when === "later"
        ? `Planned for ${item.round?.trim() || "a later season"}.`
        : `Planned for the ${w.land ? "planting day" : plan.couple.together ? "day" : "wedding day"}.`
    : inGround
    ? view.day.date
      ? `In the ground since ${longDate(view.day.date)}${age !== undefined && age > 0 ? `, ${yearsWords(age)} ago` : ""}.`
      : "In the ground."
    : item.when === "later"
      ? `To be planted in ${item.round?.trim() || "a later season"}.`
      : alone
        ? "In the design, and not in the ground yet."
        : `To be planted on the ${w.land ? "planting day" : plan.couple.together ? "day" : "wedding day"}.`;

  const toForm = () => {
    const f = document.getElementById("tree-add");
    f?.scrollIntoView({ block: "center", behavior: "smooth" });
    f?.querySelector<HTMLElement>("textarea")?.focus();
  };

  return (
    <div className="wr wr-page wr-page-wide" data-tree={item.id}>
      <header className="wr-page-head">
        <p className="wr-eyebrow">
          <Link href={href("living")} className="inline-flex min-h-[44px] items-center underline">
            {back}
          </Link>
        </p>
        <h1 className="wr-title">{cap(name)}</h1>
        <p className="wr-lead">
          {kindName}
          {item.variety ? `, ${scrub(item.variety)}` : ""}
          {item.qty > 1 ? `, ${item.qty} of them` : ""}
        </p>
        {item.childName ? <p className="wr-hand">A tree for {scrub(item.childName)}.</p> : null}
        <InTheGrove item={item} />
        {/* the picture: where it stands on the land, painted by the map itself */}
        {item.at ? (
          <div className="mt-4 w-[200px] max-w-full overflow-hidden rounded-2xl border-[1.5px] border-[var(--wr-line-strong)]" data-tree-map>
            <LandMap
              plan={plan}
              season="summer"
              years={now?.years ?? 5}
              highlight={[item.id]}
              focus={{ at: item.at, radiusM: Math.max(9, (full?.crownM ?? 4) * 1.6, Math.max(plan.land.widthM, plan.land.depthM) * 0.14) }}
              callout={false}
              label={`The land around ${name}, seen from above.`}
            />
          </div>
        ) : null}
      </header>

      <div className="flex flex-col gap-10">
        {alone && !when && !canMark ? null : (
        <section aria-labelledby="tree-about">
          <h2 id="tree-about" className={heading}>
            {alone ? "Where it is" : "Who brought it"}
          </h2>
          <Card>
            {alone ? null : <p className="m-0 text-lg">{who}</p>}
            {when ? <p className={alone ? "m-0 text-lg" : "m-0 mt-1"}>{when}</p> : null}
            {canMark ? <GroundMark item={item} inGround={inGround} /> : null}
            {/* never offered beside a tree planted for a child, or on the family tree itself */}
            {partner && isPlant && !item.remembrance && !isChildTree(item) && item.role !== "family-tree" ? <MarkRemembrance item={item} /> : null}
          </Card>
        </section>
        )}

        {item.remembrance && partner ? <RemembranceCard item={item} notes={remembered} /> : null}

        {partner && isChildTree(item) ? <ChildPins item={item} prefixes={{ cot: CHILD.places.cotPrefix, play: CHILD.places.playPrefix, birth: CHILD.birth.prefix }} /> : null}

        <section aria-labelledby="tree-years">
          <h2 id="tree-years" className={heading}>
            A photo each year
          </h2>
          <p className="m-0 mb-3" style={{ color: "var(--wr-soft)" }}>
            {inGround ? "One photo a year is enough to watch it grow. Each photo stands under the year it was added, and the newest of each year is shown." : "Before anything is planted is a fine time for the first photo. One a year after that is enough."}
          </p>
          <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3 md:grid-cols-4" aria-label="Photos by year">
            {tiles.map((t) => (
              <li key={t.year} data-year={t.year} className="flex flex-col gap-1">
                <p className="wr-label m-0">
                  {t.year}
                  {t.year === year ? " · planted" : ""}
                </p>
                {t.note?.photo ? (
                  <NotePhoto tile photo={t.note.photo} alt={`${name}, photo added ${stampLong(t.note.createdAt)}. ${t.note.text.slice(0, 80)}`} />
                ) : canWrite ? (
                  <button
                    type="button"
                    onClick={toForm}
                    className="wr-card flex min-h-[44px] w-full flex-col items-center justify-center gap-1 text-center"
                    style={{ aspectRatio: "4 / 3", cursor: "pointer", font: "inherit", borderStyle: "dashed" }}
                    aria-label={`Add a photo for ${t.year}`}
                  >
                    <span>No photo yet</span>
                    <span className="wr-hint">Add one</span>
                  </button>
                ) : (
                  <div className="wr-card flex w-full items-center justify-center text-center" style={{ aspectRatio: "4 / 3", borderStyle: "dashed" }}>
                    <span className="wr-hint">No photo yet</span>
                  </div>
                )}
                {t.note?.photo ? <p className="wr-hint m-0">Photo added {stampLong(t.note.createdAt)}</p> : null}
              </li>
            ))}
          </ul>
        </section>

        {grew.length ? (
          <section aria-labelledby="tree-grown">
            <h2 id="tree-grown" className={heading}>
              How it has grown
            </h2>
            {now && age !== undefined ? (
              <p className="m-0 mb-3">
                {now.years === 0 ? "Newly planted, its crown spreads" : `At about ${yearsWords(now.years)} its crown spreads`} about {meters(now.crownM)} wide.
                {full && full.crownM > now.crownM ? ` Fully grown it will reach about ${meters(full.crownM)}.` : ""}
              </p>
            ) : (
              <p className="m-0 mb-3">{full ? `Fully grown it will reach about ${meters(full.crownM)} wide. Here is the way it widens.` : ""}</p>
            )}
            {/* one row: on a narrow phone it scrolls sideways rather than leave the last age alone on a line */}
            <ul className="-mx-4 my-0 flex list-none flex-nowrap items-end gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:gap-4 sm:overflow-visible sm:px-0" aria-label="Crown width by age">
              {grew.map((g) => {
                const top = full?.crownM || 1;
                const px = Math.max(10, Math.round((g.crownM / top) * 72));
                const here = now?.years === g.years;
                return (
                  <li key={g.years} className="flex min-w-[64px] flex-none flex-col items-center gap-1 text-center sm:min-w-[72px]" data-crown={g.years}>
                    {/* the tree's own crown at this age, painted as the map paints it; the age it is now stands in a soft gold ring */}
                    <span aria-hidden="true" className="flex items-center justify-center rounded-full" style={{ width: 64, height: 64, boxShadow: here ? "0 0 0 2px #c99a3b" : undefined, background: here ? "#fbf3dc" : undefined, opacity: here ? 1 : 0.86 }}>
                      <CrownIcon plantId={item.plantId} layer={item.layer} size={60} fill={px / 72} seed={`tree:${item.id}`} />
                    </span>
                    <span className="wr-hint">{g.years === 0 ? "Planted" : yearsWords(g.years)}</span>
                    <span className="text-sm">{meters(g.crownM)}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        <section aria-labelledby="tree-notes">
          <h2 id="tree-notes" className={heading}>
            Its notes
          </h2>
          {partner && item.role === "family-tree" ? (
            <div className="mb-4">
              <NamesHere itemId={item.id} notes={notes} />
              <div className="mt-3">
                <NamesWritten itemId={item.id} />
              </div>
            </div>
          ) : null}
          {notes.length === 0 ? <Empty>No notes yet. {canWrite ? "The first one can be as short as a line." : ""}</Empty> : <NoteList notes={notes} tree={name} />}
          {notes.length ? (
            <p className="wr-hint m-0 mt-3">
              Newest note: {stampLong(notes[notes.length - 1].createdAt)}.
            </p>
          ) : null}
        </section>

        {canWrite ? (
          <section aria-labelledby="tree-add-h">
            <h2 id="tree-add-h" className={heading}>
              Add to its page
            </h2>
            <NoteForm itemId={item.id} guest={!partner} id="tree-add" />
          </section>
        ) : null}

        <ButtonRow>
          <Button variant="outline" href={href("living")}>
            {back}
          </Button>
        </ButtonRow>
      </div>
    </div>
  );
}

/* ---------------- in the ground ---------------- */

/** The way back once a plant is marked in the ground, worded as something to do, not as how it stands. */
export const GROUND_UNDO = "Marked too soon? Take it back out of the ground";

/**
 * Where the keyboard goes after a press that replaces the button it was on: the
 * new heading or the new button, never the page itself. Set by the press, read
 * once by what it made appear, so a page that simply loads takes no focus.
 */
let focusNext: "ground-undo" | "ground-mark" | "remember" | null = null;
function useFocusWhen(key: NonNullable<typeof focusNext>, on: boolean) {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!on || focusNext !== key) return;
    focusNext = null;
    ref.current?.focus();
  }, [key, on]);
  return ref;
}

/** A land design's partner says a plant is in the ground, or takes it back to ready to go in. */
function GroundMark({ item, inGround }: { item: Item; inGround: boolean }) {
  const { act, busy } = useWedding();
  const undo = useFocusWhen("ground-undo", inGround);
  const mark = useFocusWhen("ground-mark", !inGround);
  return (
    <ButtonRow className="!mt-2">
      {inGround ? (
        <Button
          ref={undo as Ref<HTMLButtonElement>}
          variant="quiet"
          disabled={busy}
          onClick={() => {
            focusNext = "ground-mark";
            void act({ step: "item.update", id: item.id, patch: { growing: "ready" } });
          }}
        >
          {GROUND_UNDO}
        </Button>
      ) : (
        <Button
          ref={mark as Ref<HTMLButtonElement>}
          variant="outline"
          disabled={busy}
          onClick={() => {
            focusNext = "ground-undo";
            void act({ step: "item.update", id: item.id, patch: { growing: "ground" } });
          }}
        >
          It is in the ground
        </Button>
      )}
    </ButtonRow>
  );
}

/* ---------------- a remembrance tree ---------------- */

// the note's shape lives in shared code, so the share guard reads the name the same way
export { isRemembrance, readRemembrance, remembranceText };

/** Marks this plant as a remembrance tree from its own page, so it never needs a tap on the map. Partners only. */
function MarkRemembrance({ item }: { item: Item }) {
  const { act, busy } = useWedding();
  return (
    <div className="mt-3">
      <p className="wr-hint m-0">{REMEMBRANCE.markHint}</p>
      <ButtonRow className="!mt-2">
        <Button
          variant="quiet"
          disabled={busy}
          onClick={() => {
            focusNext = "remember";
            void act({ step: "item.update", id: item.id, patch: { remembrance: true } });
          }}
        >
          {REMEMBRANCE.mark}
        </Button>
      </ButtonRow>
    </div>
  );
}

function RemembranceCard({ item, notes }: { item: Item; notes: Journal[] }) {
  const { act, busy, error } = useWedding();
  const [name, setName] = useState("");
  const [words, setWords] = useState("");
  const [kept, setKept] = useState(false);
  // once a name is kept the card shows it, with a quiet Change: the form comes back only when asked for
  const [changing, setChanging] = useState<string | null>(null);
  const heading = useFocusWhen("remember", true);
  const form = !notes.length || changing !== null;

  async function keep(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const done = await act({ step: "journal.add", itemId: item.id, private: true, text: remembranceText(name, words) });
    if (done) {
      // a change replaces what was kept, so the tree keeps one telling of it
      if (changing) await act({ step: "journal.remove", id: changing });
      setName("");
      setWords("");
      setKept(true);
      setChanging(null);
    }
  }
  const change = (n: Journal) => {
    const r = readRemembrance(n.text);
    setName(r.name);
    setWords(r.words ?? "");
    setKept(false);
    setChanging(n.id);
  };

  return (
    <Card tone="gold" as="section" aria-labelledby="tree-remember">
      <h2 id="tree-remember" ref={heading as Ref<HTMLHeadingElement>} tabIndex={-1} className="m-0 text-2xl font-medium">
        {REMEMBRANCE.treeTitle}
      </h2>
      <p className="m-0 mt-2">{REMEMBRANCE.treeLine}</p>
      <p className="m-0 mt-2">{REMEMBRANCE.treeBooks}</p>
      <p className="m-0 mt-2 font-medium">{REMEMBRANCE.law}</p>
      {notes.length ? (
        <ul className="m-0 mt-3 flex list-none flex-col gap-3 p-0" aria-label="Remembered here">
          {notes.map((n) => {
            const r = readRemembrance(n.text);
            return (
              <li key={n.id} data-remember={n.id}>
                <p className="m-0 text-lg font-medium">{r.name}</p>
                {r.words ? <p className="m-0 whitespace-pre-wrap">{r.words}</p> : null}
                <ButtonRow className="!mt-1">
                  <Button variant="quiet" disabled={busy || changing === n.id} aria-label={`${REMEMBRANCE.change}: ${r.name}`} onClick={() => change(n)}>
                    {REMEMBRANCE.change}
                  </Button>
                  <Button variant="quiet" disabled={busy} aria-label={`${REMEMBRANCE.remove}: ${r.name}`} onClick={() => void act({ step: "journal.remove", id: n.id })}>
                    {REMEMBRANCE.remove}
                  </Button>
                </ButtonRow>
              </li>
            );
          })}
        </ul>
      ) : null}
      {kept && !form ? (
        <p className="m-0 mt-2" role="status">
          {REMEMBRANCE.kept}
        </p>
      ) : null}
      {form ? (
        <form onSubmit={keep} className="mt-3">
          <Field label={REMEMBRANCE.nameLabel} value={name} maxLength={LIMITS.name} onChange={(e) => (setName(e.target.value), setKept(false))} required />
          <TextArea label={REMEMBRANCE.wordsLabel} rows={3} maxLength={LIMITS.note - LIMITS.name - 24} value={words} onChange={(e) => (setWords(e.target.value), setKept(false))} />
          <ButtonRow>
            <Button type="submit" variant="outline" disabled={busy || !name.trim()}>
              {REMEMBRANCE.keep}
            </Button>
            {changing !== null ? (
              <Button variant="quiet" onClick={() => (setChanging(null), setName(""), setWords(""))}>
                {REMEMBRANCE.keepAsIs}
              </Button>
            ) : null}
          </ButtonRow>
          {error ? <p className="wr-error m-0">{TROUBLE[error]}</p> : null}
        </form>
      ) : null}
      <ButtonRow className="!mt-3">
        <Button variant="quiet" disabled={busy} onClick={() => void act({ step: "item.update", id: item.id, patch: { remembrance: false } })}>
          {REMEMBRANCE.unmark}
        </Button>
      </ButtonRow>
    </Card>
  );
}
