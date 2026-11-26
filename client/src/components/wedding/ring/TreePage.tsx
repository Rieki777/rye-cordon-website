/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The page for one tree or place on the living map: what it is and who
 * brought it, when it went into the ground, a photo for each year since, how
 * big its crown is at its age and how big it will be, and every note written
 * about it with its photos. A partner can add to any; a household or guest to
 * the plants they brought. The address is <base>/living/<itemId>.
 */

import { Link } from "wouter";
import { Card, Button, ButtonRow, Empty } from "@/components/wedding/kit";
import { useStage } from "@/components/wedding/nav";
import { useWedding } from "@/components/wedding/store";
import { itemName } from "@shared/wedding/geometry";
import { dayWords as wordsFor } from "@shared/wedding/dayWords";
import { ROLE_KIND, type Item } from "@shared/wedding/types";
import { joinNames, longDate, scrub } from "../day/logic";
import { NamesHere } from "./NamesHere";
import { NotePhoto } from "./Photo";
import { NoteForm, NoteList } from "./Notes";
import { ageYears, bringersOf, growth, meters, notesOf, plantedYear, rowStart, stampLong, stopFor, yearRow, yearsWords } from "./photos";

const heading = "m-0 mb-3 text-2xl font-medium";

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
  const notes = notesOf(view.after.journal, item.id);
  const name = scrub(item.label) || itemName(item, plan.kind);
  const kindName = itemName(item, plan.kind);
  const isPlant = ROLE_KIND[item.role] === "plant";

  const inGround = view.day.planted.includes(item.id);
  const year = plantedYear(inGround, view.day.date);
  const age = ageYears(year, nowYear);
  const tiles = yearRow(notes, rowStart(year, notes, nowYear), nowYear);
  const grew = growth(item);
  const now = age !== undefined ? grew.find((g) => g.years === stopFor(age)) : undefined;
  const full = grew.length ? grew[grew.length - 1] : undefined;

  const who = names.length ? `Brought by ${joinNames(names)}.` : count > 0 ? "A friend is bringing this one." : isPlant ? "Brought by us." : "This is ours.";
  const when = inGround
    ? view.day.date
      ? `In the ground since ${longDate(view.day.date)}${age !== undefined && age > 0 ? `, ${yearsWords(age)} ago` : ""}.`
      : "In the ground."
    : item.when === "later"
      ? `Planned for ${item.round?.trim() || "a later season"}.`
      : `Planned for the ${w.land ? "planting day" : "wedding day"}.`;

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
            Back to the living map
          </Link>
        </p>
        <h1 className="wr-title">{name}</h1>
        <p className="wr-lead">
          {kindName}
          {item.variety ? `, ${scrub(item.variety)}` : ""}
          {item.qty > 1 ? `, ${item.qty} of them` : ""}
        </p>
        {item.childName ? <p className="wr-hand">A tree for {scrub(item.childName)}.</p> : null}
      </header>

      <div className="flex flex-col gap-10">
        <section aria-labelledby="tree-about">
          <h2 id="tree-about" className={heading}>
            Who brought it
          </h2>
          <Card>
            <p className="m-0 text-lg">{who}</p>
            <p className="m-0 mt-1">{when}</p>
          </Card>
        </section>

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
            <ul className="m-0 flex list-none flex-wrap items-end gap-4 p-0" aria-label="Crown width by age">
              {grew.map((g) => {
                const top = full?.crownM || 1;
                const px = Math.max(10, Math.round((g.crownM / top) * 72));
                const here = now?.years === g.years;
                return (
                  <li key={g.years} className="flex w-[64px] flex-col items-center gap-1 text-center" data-crown={g.years}>
                    <span aria-hidden="true" style={{ width: px, height: px, borderRadius: "50%", background: here ? "#2F5236" : "#4F7A3A", opacity: here ? 1 : 0.55 }} />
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
            Back to the living map
          </Button>
        </ButtonRow>
      </div>
    </div>
  );
}
