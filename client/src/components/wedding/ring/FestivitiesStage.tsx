/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The festivities: the rhyme wall where friends leave their chastushki, the
 * song list, and the schedule of gatherings and work parties. Everyone in
 * the circle can read all of it and add a rhyme. Only the couple hides a
 * rhyme, keeps the songs and keeps the schedule.
 */

import { useState, type FormEvent } from "react";
import { Button, ButtonRow, Card, Chip, Empty, Field, Hand, Page, TextArea } from "@/components/wedding/kit";
import { TROUBLE, useWedding } from "@/components/wedding/store";
import { STAGE_COPY } from "@shared/wedding/copy";
import { who } from "@shared/wedding/terms";
import { LIMITS, type Gathering } from "@shared/wedding/types";
import { dayWords, readName, safeUrl, timeWords, writeName } from "./helpers";

export default function FestivitiesStage() {
  const { view } = useWedding();
  const c = STAGE_COPY.festivities;
  const partner = view.role === "partner";
  return (
    <Page title={c.title} lead={c.lead} hand={c.hand}>
      <div className="flex flex-col gap-12">
        <Rhymes partner={partner} />
        <Songs partner={partner} />
        <Gatherings partner={partner} />
      </div>
    </Page>
  );
}

const sectionHead = "m-0 mb-3 text-2xl font-medium";

/* ---------------- the rhyme wall ---------------- */

function Rhymes({ partner }: { partner: boolean }) {
  const { view, act, busy, error } = useWedding();
  const planId = view.plan.id;
  const first = partner && view.seat ? (who(view.plan, view.seat).name ?? "") : "";
  const [name, setName] = useState(() => readName(planId) || first);
  const [text, setText] = useState("");
  const rhymes = [...view.circle.rhymes].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !text.trim()) return;
    writeName(planId, name.trim());
    const done = await act({ step: "rhyme.add", name: name.trim(), text: text.trim() });
    if (done) setText("");
  }

  return (
    <section aria-labelledby="fest-rhymes">
      <h2 id="fest-rhymes" className={sectionHead}>
        The rhyme wall
      </h2>
      {rhymes.length === 0 ? (
        <Empty>No rhymes yet. The first one is yours to write.</Empty>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {rhymes.map((r) => (
            <li key={r.id}>
              <Card tone={r.hidden ? "plain" : "gold"} className={r.hidden ? "opacity-80 border-dashed" : undefined}>
                <Hand as="div" className="!mt-0 whitespace-pre-line">
                  {r.text}
                </Hand>
                <p className="wr-hint m-0 mt-2">Written by {r.name}</p>
                {partner ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {r.hidden ? <Chip>Hidden from guests</Chip> : null}
                    <Button
                      variant="quiet"
                      disabled={busy}
                      aria-label={`${r.hidden ? "Show again" : "Hide"}: rhyme by ${r.name}`}
                      onClick={() => void act({ step: "rhyme.hide", id: r.id, hidden: !r.hidden })}
                    >
                      {r.hidden ? "Show again" : "Hide"}
                    </Button>
                  </div>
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
          onChange={(e) => setText(e.target.value)}
          required
        />
        <ButtonRow>
          <Button type="submit" disabled={busy || !name.trim() || !text.trim()}>
            Add to the wall
          </Button>
        </ButtonRow>
        {error ? <p className="wr-error mt-2">{TROUBLE[error]}</p> : null}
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

/* ---------------- gatherings ---------------- */

const byDate = (a: Gathering, b: Gathering) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? "") || a.title.localeCompare(b.title);

function Gatherings({ partner }: { partner: boolean }) {
  const { view, act, busy } = useWedding();
  const [editing, setEditing] = useState<string | null>(null);
  const list = [...view.circle.gatherings].sort(byDate);

  return (
    <section aria-labelledby="fest-gatherings">
      <h2 id="fest-gatherings" className={sectionHead}>
        Gatherings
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
      {partner ? (
        <Card className="mt-5">
          <h3 className="m-0 text-lg font-medium">Add a gathering</h3>
          <GatheringForm
            busy={busy}
            submitLabel="Add to the schedule"
            onSave={async (v) => {
              const done = await act({
                step: "gathering.add",
                date: v.date,
                title: v.title,
                ...(v.time ? { time: v.time } : {}),
                ...(v.where ? { where: v.where } : {}),
                ...(v.note ? { note: v.note } : {}),
              });
              return !!done;
            }}
            clearOnSave
          />
        </Card>
      ) : null}
    </section>
  );
}

interface GatheringValues {
  date: string;
  time: string;
  title: string;
  where: string;
  note: string;
}

function GatheringForm({
  initial,
  busy,
  submitLabel,
  onSave,
  onCancel,
  clearOnSave,
}: {
  initial?: Gathering;
  busy: boolean;
  submitLabel: string;
  onSave: (v: GatheringValues) => Promise<boolean | void>;
  onCancel?: () => void;
  clearOnSave?: boolean;
}) {
  const blank: GatheringValues = { date: initial?.date ?? "", time: initial?.time ?? "", title: initial?.title ?? "", where: initial?.where ?? "", note: initial?.note ?? "" };
  const [v, setV] = useState<GatheringValues>(blank);
  const set = (k: keyof GatheringValues) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!v.date || !v.title.trim()) return;
    const ok = await onSave({ ...v, title: v.title.trim(), where: v.where.trim(), note: v.note.trim() });
    if (ok && clearOnSave) setV({ date: "", time: "", title: "", where: "", note: "" });
  }

  return (
    <form onSubmit={submit}>
      <div className="grid gap-x-4 sm:grid-cols-2">
        <Field label="Day" type="date" value={v.date} onChange={set("date")} required />
        <Field label="Time, if there is one" type="time" value={v.time} onChange={set("time")} />
      </div>
      <Field label="What is happening" value={v.title} maxLength={LIMITS.name} onChange={set("title")} required />
      <Field label="Where" value={v.where} maxLength={LIMITS.name} onChange={set("where")} />
      <TextArea label="A note" rows={2} value={v.note} maxLength={LIMITS.note} onChange={set("note")} />
      <ButtonRow>
        <Button type="submit" disabled={busy || !v.date || !v.title.trim()}>
          {submitLabel}
        </Button>
        {onCancel ? (
          <Button variant="quiet" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </ButtonRow>
    </form>
  );
}

