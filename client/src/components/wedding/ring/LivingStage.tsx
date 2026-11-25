/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The living map: the land after the wedding. It says how many plantings
 * there are and how many are in the ground, shows the map as it grows, and
 * keeps a journal for each tree. A partner can write on any tree. A
 * household or guest writes only on a gift they brought. Below the map come
 * the watering rhythm, the days after (partners), the yearly round with its
 * real dates, kin and who the land is for, the plantings still to come, and
 * (for the couple, if they kept them) the first night and the two nights
 * apart, and remembrance. A land design reads the same, worded for its
 * planting day.
 */

import { useMemo, useState, type FormEvent } from "react";
import { Button, ButtonRow, Card, CanonPanel, Empty, Field, Notice, Page, Segmented, Sheet, TextArea } from "@/components/wedding/kit";
import { LandMap, MapFrame } from "@/components/wedding/map";
import { useStage } from "@/components/wedding/nav";
import { TROUBLE, useWedding } from "@/components/wedding/store";
import { SOURCES } from "@shared/wedding/canon";
import { ADDONS, KINFOLK, LAND_COPY, LIVING, STAGE_COPY } from "@shared/wedding/copy";
import { LIMITS, type Item, type Journal, type Season, type Years } from "@shared/wedding/types";
import { DaysAfter } from "./DaysAfter";
import { Tellings } from "./FirstNight";
import { From } from "./Fold";
import { ForWhom, KinCard, KinNames, Remembrance } from "./KinSection";
import { YearSection } from "./YearSection";
import { dayPlantings, groupLater, monthDay, readName, stampWords, writeName } from "./helpers";

const SEASONS: { value: Season; label: string }[] = [
  { value: "spring", label: "Spring" },
  { value: "summer", label: "Summer" },
  { value: "autumn", label: "Autumn" },
  { value: "winter", label: "Winter" },
];
const YEAR_OPTIONS: { value: string; label: string }[] = [
  { value: "0", label: "Now" },
  { value: "5", label: "5 years" },
  { value: "20", label: "20 years" },
  { value: "50", label: "50 years" },
  { value: "150", label: "150 years" },
];

const plantings = (n: number) => `${n} ${n === 1 ? "planting" : "plantings"}`;
const sectionHead = "m-0 mb-3 text-2xl font-medium";

export default function LivingStage() {
  const { view } = useWedding();
  const { href } = useStage();
  const plan = view.plan;
  const land = plan.kind === "land";
  const c = land ? LAND_COPY.living : STAGE_COPY.living;
  const partner = view.role === "partner";
  const dayWord = land ? "planting day" : "wedding day";

  const [season, setSeason] = useState<Season>("spring");
  const [years, setYears] = useState<Years>(0);
  // "land" is the journal of the whole land, any other value is an item id
  const [sel, setSel] = useState<string | null>(null);

  const total = useMemo(() => dayPlantings(plan.items), [plan.items]);
  const inGround = useMemo(() => {
    const ids = new Set(view.day.planted);
    return total.filter((i) => ids.has(i.id)).length;
  }, [total, view.day.planted]);
  const later = useMemo(() => groupLater(plan.items), [plan.items]);
  const itemById = useMemo(() => new Map(plan.items.map((i) => [i.id, i])), [plan.items]);

  const notesFor = (id: string | null) =>
    view.after.journal.filter((j) => (id === "land" || id === null ? !j.itemId : j.itemId === id)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const noteCounts = new Map<string, number>();
  for (const j of view.after.journal) if (j.itemId) noteCounts.set(j.itemId, (noteCounts.get(j.itemId) ?? 0) + 1);
  const withNotes = plan.items.filter((i) => noteCounts.has(i.id));
  const mineClaims = view.circle.claims.filter((cl) => cl.mine && !cl.pending);
  const myItems = Array.from(new Set(mineClaims.map((cl) => cl.itemId)))
    .map((id) => itemById.get(id))
    .filter((i): i is Item => !!i);
  const generalNotes = notesFor("land");

  const before = view.day.phase === "before";
  const headline = before && inGround === 0 ? `${plantings(total.length)} are planned for the ${dayWord}.` : `${plantings(total.length)} on the ${dayWord}. ${inGround} ${inGround === 1 ? "is" : "are"} in the ground.`;

  // the first night and the two nights apart are the books' wedding rite, so a land design never shows them
  const twoNights = partner && !land && view.couple?.addons["two-nights"] ? ADDONS["two-nights"] : undefined;
  const firstNight = partner && !land && view.couple?.addons["first-night"] ? ADDONS["first-night"] : undefined;
  const keepLabel = land ? "Keep this with our design" : "Keep this with our wedding";

  return (
    <Page wide title={c.title} lead={c.lead} hand={c.hand}>
      <div className="flex flex-col gap-10">
        <section aria-labelledby="live-map">
          <h2 id="live-map" className="sr-only">
            The map
          </h2>
          <p className="m-0 text-[1.7rem] font-medium leading-tight">{headline}</p>
          {before ? (
            <p className="m-0 mt-2" style={{ color: "var(--wr-soft)" }}>
              This map comes alive after the planting. Until then it shows the land as it is planned.
            </p>
          ) : null}
          <div className="mt-4 flex flex-col gap-3">
            <Segmented label="Season" options={SEASONS} value={season} onChange={setSeason} />
            <Segmented label="Years from now" options={YEAR_OPTIONS} value={String(years)} onChange={(v) => setYears(Number(v) as Years)} />
          </div>
          <div className="mt-4">
            <MapFrame plan={plan}>
              <LandMap
                plan={plan}
                season={season}
                years={years}
                planted={view.day.planted}
                onItem={(id) => setSel(id)}
                label={`The land from above. ${inGround} of ${plantings(total.length)} are in the ground. Tap a tree to read its journal.`}
              />
            </MapFrame>
          </div>
        </section>

        <section aria-labelledby="live-journal">
          <h2 id="live-journal" className={sectionHead}>
            The trees and their journals
          </h2>
          {withNotes.length === 0 ? <Empty>No tree has a note yet.</Empty> : <ItemButtons items={withNotes} counts={noteCounts} onPick={setSel} label="Trees with notes" />}
          {!partner && myItems.length > 0 ? (
            <div className="mt-5">
              <h3 className="m-0 mb-2 text-lg font-medium">What you brought</h3>
              <ItemButtons items={myItems} counts={noteCounts} onPick={setSel} label="Your gifts" />
            </div>
          ) : null}
          {partner ? (
            <details className="mt-5">
              <summary className="min-h-[44px] cursor-pointer py-2 font-medium">Every planting, to write a first note</summary>
              <ItemButtons items={total} counts={noteCounts} onPick={setSel} label="Every planting" />
            </details>
          ) : null}
          {partner || generalNotes.length > 0 ? (
            <ButtonRow>
              <Button variant="outline" onClick={() => setSel("land")}>
                Notes for the whole land{generalNotes.length ? ` (${generalNotes.length})` : ""}
              </Button>
            </ButtonRow>
          ) : null}
        </section>

        <section aria-labelledby="live-water">
          <h2 id="live-water" className={sectionHead}>
            The first two summers
          </h2>
          <Notice tone="good" title={false}>
            <p>{LIVING.watering}</p>
          </Notice>
        </section>

        {partner ? <DaysAfter /> : null}

        <section aria-labelledby="live-round">
          <h2 id="live-round" className={sectionHead}>
            Coming around again
          </h2>
          <div className="flex flex-col gap-3">
            <Card tone="gold">
              <h3 className="m-0 text-lg font-medium">My Family Day: {monthDay(plan.settings.familyDay)}</h3>
              <KinNames />
              <p className="m-0 mt-2">{land ? LIVING.familyDayLand : LIVING.familyDay}</p>
            </Card>
            <YearSection />
            {partner ? <KinCard /> : null}
            <ForWhom />
            <Card>
              <h3 className="m-0 mb-2 text-lg font-medium">Plantings still to come</h3>
              {later.length === 0 ? (
                <p className="m-0">Nothing is waiting for a later season.</p>
              ) : (
                <ul className="m-0 flex list-none flex-col gap-3 p-0">
                  {later.map((g) => (
                    <li key={g.round}>
                      <p className="m-0 font-medium">
                        {g.round}
                        <span className="wr-hint">
                          {" "}
                          {plantings(g.items.length)}
                          {g.plants > 0 ? `, ${g.plants} ${g.plants === 1 ? "plant" : "plants"}` : ""}
                        </span>
                      </p>
                      <ul className="m-0 list-disc pl-5">
                        {g.items.map((i) => (
                          <li key={i.id}>
                            {i.label}
                            {i.qty > 1 ? ` (${i.qty})` : ""}
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              )}
              {partner ? (
                <ButtonRow>
                  <Button variant="outline" href={href("design")}>
                    Open the design
                  </Button>
                </ButtonRow>
              ) : null}
            </Card>
          </div>
        </section>

        {twoNights ? (
          <details className="wr-card">
            <summary className="min-h-[44px] cursor-pointer py-2 text-lg font-medium">{twoNights.title}</summary>
            <div className="flex flex-col gap-3 pt-2">
              <p className="m-0">{twoNights.ours}</p>
              <div>
                <p className="wr-label m-0">A way to try it</p>
                <p className="m-0 mt-1">{twoNights.practice}</p>
              </div>
              <CanonPanel panel={twoNights.canon} />
            </div>
          </details>
        ) : null}

        {firstNight ? (
          <details className="wr-card">
            <summary className="min-h-[44px] cursor-pointer py-2 text-lg font-medium">{firstNight.title}</summary>
            <div className="flex flex-col gap-3 pt-2">
              <p className="m-0">{firstNight.ours}</p>
              <Tellings />
              <CanonPanel panel={firstNight.canon} />
            </div>
          </details>
        ) : null}

        {partner ? <Remembrance keepLabel={keepLabel} /> : null}
      </div>

      <JournalSheet sel={sel} onClose={() => setSel(null)} item={sel && sel !== "land" ? itemById.get(sel) : undefined} notes={notesFor(sel)} />
    </Page>
  );
}

/* ---------------- a list of trees you can tap ---------------- */

function ItemButtons({ items, counts, onPick, label }: { items: Item[]; counts: Map<string, number>; onPick: (id: string) => void; label: string }) {
  return (
    <ul aria-label={label} className="m-0 flex list-none flex-col gap-2 p-0">
      {items.map((i) => {
        const n = counts.get(i.id) ?? 0;
        return (
          <li key={i.id}>
            <button type="button" className="wr-card flex min-h-[48px] w-full items-center justify-between gap-3 text-left" style={{ cursor: "pointer", font: "inherit" }} onClick={() => onPick(i.id)}>
              <span>{i.label}</span>
              {n > 0 ? <span className="wr-hint">{n === 1 ? "1 note" : `${n} notes`}</span> : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------------- one tree's journal ---------------- */

function JournalSheet({ sel, onClose, item, notes }: { sel: string | null; onClose: () => void; item?: Item; notes: Journal[] }) {
  const { view, act, busy, error } = useWedding();
  const partner = view.role === "partner";
  const whole = sel === "land";
  const claims = sel && !whole ? view.circle.claims.filter((c) => c.itemId === sel) : [];
  const names = Array.from(new Set(claims.map((c) => c.name).filter((n): n is string => !!n)));
  const held = !!sel && !whole && claims.some((c) => c.mine && !c.pending);
  const canWrite = partner || held;
  const title = whole ? "The whole land" : (item?.label ?? "");

  return (
    <Sheet open={sel !== null && (whole || !!item)} onClose={onClose} title={title}>
      {sel !== null ? (
        <div className="flex flex-col gap-4">
          {!whole && names.length > 0 ? <p className="wr-label m-0">Brought by {names.join(", ")}</p> : null}
          {partner && item?.role === "family-tree" ? <NamesHere itemId={item.id} notes={notes} /> : null}
          {notes.length === 0 ? (
            <p className="m-0">No notes yet.</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {notes.map((j) => (
                <li key={j.id}>
                  <p className="m-0 font-medium">
                    {stampWords(j.createdAt)}, {j.name}
                    {j.private ? ", just for the two of you" : ""}
                  </p>
                  <p className="m-0 whitespace-pre-wrap">{j.text}</p>
                  {partner ? (
                    <Button variant="quiet" disabled={busy} aria-label={`Remove the note from ${j.name}, ${stampWords(j.createdAt)}`} onClick={() => void act({ step: "journal.remove", id: j.id })}>
                      Remove
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {canWrite ? <NoteForm key={sel} itemId={whole ? undefined : sel} guest={!partner} /> : null}
          {error ? <p className="wr-error m-0">{TROUBLE[error]}</p> : null}
        </div>
      ) : null}
    </Sheet>
  );
}

/** At the family tree, the books ask you to speak your name to the soil. This notes that you did, as a journal entry on the tree. */
function NamesHere({ itemId, notes }: { itemId: string; notes: Journal[] }) {
  const { view, act, busy } = useWedding();
  const alone = view.plan.kind === "land" && !view.plan.couple.seats.b.joined;
  const said = alone ? KINFOLK.names.doneAlone : KINFOLK.names.done;
  const done = notes.some((n) => n.text === said);
  return (
    <Card tone="gold" as="section" aria-label="Speaking our names here">
      <p className="m-0">{KINFOLK.names.text}</p>
      <div className="mt-2">
        <From lines={[SOURCES.names]} />
      </div>
      <ButtonRow className="!mt-2">
        <Button variant="outline" disabled={busy || done} onClick={() => void act({ step: "journal.add", itemId, text: said })}>
          {done ? "Noted in the journal" : alone ? KINFOLK.names.buttonAlone : KINFOLK.names.button}
        </Button>
      </ButtonRow>
    </Card>
  );
}

function NoteForm({ itemId, guest }: { itemId?: string; guest: boolean }) {
  const { view, act, busy } = useWedding();
  const planId = view.plan.id;
  const [name, setName] = useState(() => (guest ? readName(planId) : ""));
  const [text, setText] = useState("");

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!text.trim() || (guest && !name.trim())) return;
    if (guest) writeName(planId, name.trim());
    const done = await act({ step: "journal.add", text: text.trim(), ...(itemId ? { itemId } : {}), ...(guest ? { name: name.trim() } : {}) });
    if (done) setText("");
  }

  return (
    <form onSubmit={add}>
      {guest ? <Field label="Your name" value={name} maxLength={LIMITS.name} autoComplete="name" onChange={(e) => setName(e.target.value)} required /> : null}
      <TextArea label="Add a note" rows={3} maxLength={LIMITS.note} value={text} onChange={(e) => setText(e.target.value)} required />
      <ButtonRow>
        <Button type="submit" disabled={busy || !text.trim() || (guest && !name.trim())}>
          Add the note
        </Button>
      </ButtonRow>
    </form>
  );
}
