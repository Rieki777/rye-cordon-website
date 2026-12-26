/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The festivities: the rhyme wall where friends leave their chastushki, the
 * song list, games for the weeks before the day, and the schedule of gatherings and
 * work parties. Everyone in the circle can read all of it and add a rhyme.
 * Only the couple hides a rhyme or removes one for good, keeps the songs, plans a game as a
 * gathering and keeps the schedule. A land design that has called a planting
 * day has this stage too, as "Gatherings": the same rhymes, songs, games and
 * calendar, worded as gatherings the land can hold through the year.
 */

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, ButtonRow, Card, CanonPanel, Chip, Empty, Field, Hand, NewTab, Page, TextArea } from "@/components/wedding/kit";
import { TROUBLE, useWedding } from "@/components/wedding/store";
import { SOURCES, WELCOME_PANEL } from "@shared/wedding/canon";
import { GAMES, LAND_COPY, STAGE_COPY, WELCOME } from "@shared/wedding/copy";
import { dayWords as circleWords } from "@shared/wedding/dayWords";
import { who, unwed } from "@shared/wedding/terms";
import { LIMITS, type Gathering } from "@shared/wedding/types";
import { GatheringForm, type GatheringValues } from "./GatheringForm";
import { From } from "./Fold";
import { WelcomeGrows } from "./Grove";
import { addedLine, dayWords, readName, safeUrl, timeWords, writeName } from "./helpers";

/** The welcome of a child at forty days, the app's own offer, belongs with the teaching of a tree for each child. */
const WELCOME_GATE = "child-tree";

/** A form that starts filled in: `key` makes a fresh form each time a game or the welcome is picked. */
interface Prefill {
  key: number;
  values: Partial<GatheringValues>;
  /** what the person just picked, said back to them */
  said: string;
}

export default function FestivitiesStage() {
  const { view } = useWedding();
  const land = view.plan.kind === "land";
  const c = land ? LAND_COPY.festivities : STAGE_COPY.festivities;
  const partner = view.role === "partner";
  const [prefill, setPrefill] = useState<Prefill | null>(null);
  const plan = (values: Partial<GatheringValues>, said: string) => {
    setPrefill((p) => ({ key: (p?.key ?? 0) + 1, values, said }));
    // let the form fill in, then bring it to the middle of the screen and put the cursor on the day, the one thing it still needs
    setTimeout(() => {
      const card = document.getElementById("fest-add");
      const calm = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      card?.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
      card?.querySelector<HTMLElement>('input[type="date"]')?.focus({ preventScroll: true });
    }, 60);
  };
  return (
    <Page title={c.title} lead={partner ? unwed(view.plan, c.lead) : circleWords(view.plan).guest.festivities} hand={c.hand}>
      <div className="flex flex-col gap-12">
        <Rhymes partner={partner} land={land} />
        <Songs partner={partner} />
        <Games partner={partner} land={land} onPlan={plan} />
        <Gatherings partner={partner} land={land} prefill={prefill} onPlan={plan} onAdded={() => setPrefill((p) => (p ? { ...p, said: "" } : p))} welcome={partner && !!view.couple?.addons[WELCOME_GATE]} />
      </div>
    </Page>
  );
}

const sectionHead = "m-0 mb-3 text-2xl font-medium";

/** Removing a rhyme for good asks first, and says plainly it cannot be undone. */
export const RHYME_REMOVE = {
  ask: "Remove this rhyme for good? Once it is gone, I cannot bring it back.",
  yes: "Yes, remove it",
  no: "Keep it",
};

/* ---------------- the rhyme wall ---------------- */

function Rhymes({ partner, land }: { partner: boolean; land: boolean }) {
  const { view, act, busy, error } = useWedding();
  const planId = view.plan.id;
  const first = partner && view.seat ? (who(view.plan, view.seat).name ?? "") : "";
  const [name, setName] = useState(() => readName(planId) || first);
  const [text, setText] = useState("");
  /** the last rhyme went on the wall, which is above the form and often off the screen: say so under the button */
  const [said, setSaid] = useState(false);
  const thanks = useRef<HTMLParagraphElement>(null);
  // the box is empty now, so the button that was pressed is shut and lost the focus: the thank you takes it. Never the box,
  // which would open a phone's keyboard over the words; and never away from a field someone is typing in
  useEffect(() => {
    const on = document.activeElement;
    if (said && !(on instanceof HTMLInputElement || on instanceof HTMLTextAreaElement)) thanks.current?.focus({ preventScroll: true });
  }, [said]);
  const rhymes = [...view.circle.rhymes].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  /** the rhyme whose own button was refused last, so the words show beside it and not under the form far below */
  const [at, setAt] = useState<string | null>(null);
  /** the rhyme asking "remove for good?" */
  const [asking, setAsking] = useState<string | null>(null);
  /** true while a rhyme's own button is on its way, so its refusal stays beside it */
  const rhymeActing = useRef(false);
  // any other action (a song, a gathering, the form) starts clean: its refusal is not this rhyme's to show
  useEffect(() => {
    if (busy && !rhymeActing.current) setAt(null);
  }, [busy]);

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !text.trim()) return;
    writeName(planId, name.trim());
    setAt(null);
    setSaid(false);
    const done = await act({ step: "rhyme.add", name: name.trim(), text: text.trim() });
    if (done) {
      setText("");
      setSaid(true);
    }
  }

  async function onRhyme(id: string, step: Parameters<typeof act>[0]) {
    setAt(id);
    rhymeActing.current = true;
    try {
      const done = await act(step);
      if (done) setAt(null);
      return done;
    } finally {
      rhymeActing.current = false;
    }
  }

  function ask(id: string | null, focus: string) {
    setAsking(id);
    // after the change is drawn: the question when it opens, the button that opened it when it closes
    setTimeout(() => document.querySelector<HTMLElement>(focus)?.focus(), 0);
  }

  async function remove(id: string) {
    const i = rhymes.findIndex((r) => r.id === id);
    const next = rhymes[i + 1] ?? rhymes[i - 1];
    if (!(await onRhyme(id, { step: "rhyme.remove", id }))) return;
    setAsking(null);
    // the rhyme is gone, so the one that took its place, or the wall itself, takes the focus
    setTimeout(() => document.querySelector<HTMLElement>(next ? `[data-rhyme="${next.id}"]` : "#fest-rhymes")?.focus(), 0);
  }

  return (
    <section aria-labelledby="fest-rhymes">
      <h2 id="fest-rhymes" className={sectionHead} tabIndex={-1}>
        The rhyme wall
      </h2>
      {rhymes.length === 0 ? (
        <Empty>No rhymes yet. The first one is yours to write.</Empty>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {rhymes.map((r) => (
            <li key={r.id} data-rhyme={r.id} tabIndex={-1} aria-label={`Rhyme by ${r.name}: ${r.text}`} className="outline-offset-4">
              <Card tone={r.hidden ? "plain" : "gold"} className={r.hidden ? "opacity-80 border-dashed" : undefined}>
                <Hand as="div" className="!mt-0 whitespace-pre-line">
                  {r.text}
                </Hand>
                <p className="wr-hint m-0 mt-2">Written by {r.name}</p>
                {partner ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {r.hidden ? <Chip>{land ? LAND_COPY.hiddenChip : "Hidden from guests"}</Chip> : null}
                    <Button
                      variant="quiet"
                      disabled={busy}
                      aria-label={`${r.hidden ? "Show again" : "Hide"}: rhyme by ${r.name}`}
                      onClick={() => void onRhyme(r.id, { step: "rhyme.hide", id: r.id, hidden: !r.hidden })}
                    >
                      {r.hidden ? "Show again" : "Hide"}
                    </Button>
                    {asking === r.id ? null : (
                      <Button
                        variant="quiet"
                        disabled={busy}
                        data-rhyme-remove={r.id}
                        aria-label={`Remove for good: rhyme by ${r.name}`}
                        onClick={() => ask(r.id, `[data-rhyme-ask="${r.id}"]`)}
                      >
                        Remove for good
                      </Button>
                    )}
                  </div>
                ) : null}
                {partner && asking === r.id ? (
                  <div className="mt-3 flex flex-col gap-2" role="group" aria-labelledby={`rhyme-ask-${r.id}`}>
                    <p id={`rhyme-ask-${r.id}`} data-rhyme-ask={r.id} tabIndex={-1} className="m-0">
                      {RHYME_REMOVE.ask}
                    </p>
                    <ButtonRow>
                      <Button disabled={busy} onClick={() => void remove(r.id)}>
                        {RHYME_REMOVE.yes}
                      </Button>
                      <Button variant="quiet" onClick={() => ask(null, `[data-rhyme-remove="${r.id}"]`)}>
                        {RHYME_REMOVE.no}
                      </Button>
                    </ButtonRow>
                  </div>
                ) : null}
                {error && at === r.id ? (
                  <p className="wr-error mt-2" role="alert">
                    {TROUBLE[error]}
                  </p>
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="mt-5">
        <Field label="Your name" value={name} maxLength={LIMITS.name} autoComplete="name" onChange={(e) => setName(e.target.value)} required />
        <TextArea
          label="Your rhyme"
          hint={`${text.length} of ${LIMITS.rhyme} letters`}
          value={text}
          rows={4}
          maxLength={LIMITS.rhyme}
          onChange={(e) => {
            setText(e.target.value);
            setSaid(false);
          }}
          required
        />
        <ButtonRow>
          <Button type="submit" disabled={busy || !name.trim() || !text.trim()}>
            Add to the wall
          </Button>
        </ButtonRow>
        {/* always in the page, so a screen reader hears it change */}
        <p ref={thanks} tabIndex={-1} className="m-0 mt-2" style={{ outline: "none" }} role="status" data-rhyme-said>
          {said ? "It is on the wall. Thank you." : ""}
        </p>
        {text.trim() && !name.trim() ? <p className="m-0 mt-2 text-[15px] text-[var(--wr-soft)]">Add your name above, and the button opens.</p> : null}
        {error && !at ? <p className="wr-error mt-2">{TROUBLE[error]}</p> : null}
      </form>
    </section>
  );
}

/* ---------------- songs ---------------- */

function Songs({ partner }: { partner: boolean }) {
  const { view, act, busy } = useWedding();
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const songs = view.circle.songs;

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const done = await act({ step: "song.add", title: title.trim(), ...(url.trim() ? { url: url.trim() } : {}) });
    if (done) {
      setTitle("");
      setUrl("");
    }
  }

  return (
    <section aria-labelledby="fest-songs">
      <h2 id="fest-songs" className={sectionHead}>
        Songs
      </h2>
      {songs.length === 0 ? (
        <Empty>No songs yet.</Empty>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {songs.map((s) => {
            const href = safeUrl(s.url);
            return (
              <li key={s.id}>
                <Card className="flex flex-wrap items-center justify-between gap-2 !py-2">
                  <span className="min-w-0">
                    <span className="font-medium">{s.title}</span>
                    {href ? (
                      <>
                        {" "}
                        <a href={href} target="_blank" rel="noopener noreferrer nofollow ugc" className="break-all underline" style={{ color: "var(--wr-forest)" }}>
                          {s.url}
                          <NewTab />
                        </a>
                      </>
                    ) : null}
                  </span>
                  {partner ? (
                    <Button variant="quiet" disabled={busy} aria-label={`Remove ${s.title}`} onClick={() => void act({ step: "song.remove", id: s.id })}>
                      Remove
                    </Button>
                  ) : null}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      {partner ? (
        <form onSubmit={add} className="mt-5">
          <Field label="Song title" value={title} maxLength={LIMITS.name} onChange={(e) => setTitle(e.target.value)} required />
          <Field label="Link, if there is one" type="url" inputMode="url" value={url} maxLength={LIMITS.url} onChange={(e) => setUrl(e.target.value)} />
          <ButtonRow>
            <Button type="submit" disabled={busy || !title.trim()}>
              Add the song
            </Button>
          </ButtonRow>
        </form>
      ) : null}
    </section>
  );
}

/* ---------------- games by the fire ---------------- */

function Games({ partner, land, onPlan }: { partner: boolean; land: boolean; onPlan: (values: Partial<GatheringValues>, said: string) => void }) {
  const { view } = useWedding();
  const g0 = land ? LAND_COPY.games : GAMES;
  return (
    <section aria-labelledby="fest-games">
      <h2 id="fest-games" className={sectionHead}>
        {g0.title}
      </h2>
      <p className="m-0 mb-1">{unwed(view.plan, partner ? g0.lead : g0.lead.replace(/ (Plan|Hold) any of them as a gathering[^.]*\.$/, ""))}</p>
      <div className="mb-4">
        <From lines={[SOURCES.games]} />
      </div>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {GAMES.items.map((g) => (
          <li key={g.id}>
            <Card>
              <h3 className="m-0 text-lg font-medium">{g.name}</h3>
              <p className="m-0 mt-1">{g.how}</p>
              {partner ? (
                <ButtonRow className="!mt-2">
                  <Button variant="outline" aria-label={`${GAMES.plan}: ${g.name}`} onClick={() => onPlan({ title: g.title, note: g0.planNote }, g.title)}>
                    {GAMES.plan}
                  </Button>
                </ButtonRow>
              ) : null}
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------------- gatherings ---------------- */

const byDate = (a: Gathering, b: Gathering) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? "") || a.title.localeCompare(b.title);

function Gatherings({
  partner,
  land,
  prefill,
  onPlan,
  onAdded,
  welcome,
}: {
  partner: boolean;
  land: boolean;
  prefill: Prefill | null;
  onPlan: (values: Partial<GatheringValues>, said: string) => void;
  onAdded: () => void;
  welcome: boolean;
}) {
  const { view, act, busy } = useWedding();
  const [editing, setEditing] = useState<string | null>(null);
  const [added, setAdded] = useState<{ title: string; date: string } | null>(null);
  // a new "Plan this" fills the form again, so the old "added" line goes
  useEffect(() => {
    if (prefill?.said) setAdded(null);
  }, [prefill]);
  const list = [...view.circle.gatherings].sort(byDate);

  return (
    <section aria-labelledby="fest-gatherings">
      <h2 id="fest-gatherings" className={sectionHead}>
        {land ? LAND_COPY.calendar : "Gatherings"}
      </h2>
      {list.length === 0 ? (
        <Empty>Nothing is on the schedule yet.</Empty>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {list.map((g) => (
            <li key={g.id}>
              <Card>
                {editing === g.id ? (
                  <GatheringForm
                    initial={g}
                    busy={busy}
                    submitLabel="Save changes"
                    onCancel={() => setEditing(null)}
                    onSave={async (v) => {
                      const done = await act({ step: "gathering.update", id: g.id, date: v.date, time: v.time || null, title: v.title, where: v.where, note: v.note });
                      if (done) setEditing(null);
                    }}
                  />
                ) : (
                  <>
                    <p className="wr-label m-0">
                      {dayWords(g.date)}
                      {g.time ? `, ${timeWords(g.time)}` : ""}
                    </p>
                    <h3 className="m-0 mt-1 text-xl font-medium">{g.title}</h3>
                    {g.where ? <p className="m-0 mt-1">{g.where}</p> : null}
                    {g.note ? <p className="m-0 mt-1" style={{ color: "var(--wr-soft)" }}>{g.note}</p> : null}
                    {partner ? (
                      <ButtonRow className="!mt-2">
                        <Button variant="outline" aria-label={`Edit ${g.title}`} onClick={() => setEditing(g.id)}>
                          Edit
                        </Button>
                        <Button variant="quiet" disabled={busy} aria-label={`Remove ${g.title}`} onClick={() => void act({ step: "gathering.remove", id: g.id })}>
                          Remove
                        </Button>
                      </ButtonRow>
                    ) : null}
                  </>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
      {welcome ? (
        <Card className="mt-5" tone="river" as="section" aria-label={WELCOME.title}>
          <h3 className="m-0 text-lg font-medium">{WELCOME.title}</h3>
          <p className="m-0 mt-1">{WELCOME.lead}</p>
          <ButtonRow className="!mt-2">
            <Button variant="outline" onClick={() => onPlan({ title: WELCOME.title, note: WELCOME.note }, WELCOME.title)}>
              {WELCOME.button}
            </Button>
          </ButtonRow>
          {/* lane GROVE: saplings for the child's orchard, and a place for the child's name */}
          <div className="mt-4">
            <WelcomeGrows />
          </div>
          <div className="mt-3">
            <CanonPanel panel={WELCOME_PANEL} />
          </div>
        </Card>
      ) : null}
      {partner ? (
        <Card className="mt-5" id="fest-add">
          <h3 className="m-0 text-lg font-medium">Add a gathering</h3>
          <div role="status" aria-live="polite">
            {added ? (
              <p className="m-0 mt-1 text-[0.95rem]" data-gathering-added>
                {addedLine(added)}
              </p>
            ) : prefill?.said ? (
              <p className="m-0 mt-1 text-[0.95rem]" style={{ color: "var(--wr-soft)" }}>
                {prefill.said} is filled in below. Choose the day, and change anything you like.
              </p>
            ) : null}
          </div>
          <GatheringForm
            key={prefill?.key ?? 0}
            initial={prefill?.values}
            busy={busy}
            submitLabel="Add to the schedule"
            onChange={() => setAdded(null)}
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
                // the form starts clean, and says what was added in place of the old "filled in below"
                setAdded({ title: v.title, date: v.date });
                onAdded();
              }
              return !!done;
            }}
            clearOnSave
          />
        </Card>
      ) : null}
    </section>
  );
}
