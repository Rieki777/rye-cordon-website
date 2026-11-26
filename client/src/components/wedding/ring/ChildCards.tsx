/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Welcoming a child, and learning on the land: optional cards on the living
 * map for the two partners, told as the books tell them and never as advice.
 * The welcome cards show only while the teaching of a tree for each child, or
 * of welcoming a child, is on (a land design, which has no conditions page,
 * turns it on here). Every note a card keeps is a journal note sent with
 * `private: true`, so a household, a guest or an elder is never sent it. A
 * card finds its own notes again by the words each one begins with.
 * Nothing here counts, times or measures a child.
 */

import { useState, type FormEvent } from "react";
import { Button, ButtonRow, Card, Check, Chip, Field, Segmented, Select, TextArea } from "@/components/wedding/kit";
import { CanonPanel } from "@/components/wedding/kit";
import { useStage } from "@/components/wedding/nav";
import { TROUBLE, useWedding } from "@/components/wedding/store";
import { SCHOOL_PANEL } from "@shared/wedding/canon";
import { CHILD, LEARN } from "@shared/wedding/copy";
import { itemName } from "@shared/wedding/geometry";
import { designingAlone, namingKind } from "@shared/wedding/terms";
import { landToday, seasonOn } from "@shared/wedding/year";
import type { Item, Journal, Point } from "@shared/wedding/types";
import { GROVE } from "@shared/wedding/copy";
import { isChildTree } from "@shared/wedding/grove";
import { PinSheet, TreeFlowButton } from "./Grove";
import { Fold, From } from "./Fold";
import { afterPrefix, childCardsOn, dayYear, keepStep, keptNotes, noteTargets, showFirst, treeName } from "./helpers";

const WHOLE = "";

/** The cards' own words: "the two of us", or "me" for one person designing a land alone. */
function useWords() {
  const { view } = useWedding();
  const alone = designingAlone(view.plan);
  return {
    lead: alone ? CHILD.alone.lead : CHILD.lead,
    hint: alone ? CHILD.alone.hint : CHILD.turnOn.hint,
    keep: alone ? CHILD.alone.keep : CHILD.keep,
    kept: alone ? CHILD.alone.kept : CHILD.kept,
    skills: alone ? { ...LEARN.skills, ...LEARN.skills.alone } : LEARN.skills,
  };
}

/** keeping a note: sends it private, and says so once it is kept */
function useKeep() {
  const { act, busy, error } = useWedding();
  const [said, setSaid] = useState(false);
  async function keep(prefix: string, body: string, itemId?: string, at?: Point | null): Promise<boolean> {
    // lane GROVE: a welcome place or the place of birth may carry a private pin on the map
    const done = await act({ ...keepStep(prefix, body, itemId), ...(at ? { at } : {}) });
    setSaid(!!done);
    return !!done;
  }
  return { keep, busy, error, said, forget: () => setSaid(false) };
}

/** the notes already kept under a card's words, each with a way to take it out */
function Kept({ prefix, label, pins }: { prefix: string; label: string; pins?: boolean }) {
  const { view, act, busy } = useWedding();
  const notes = keptNotes(view.after.journal, prefix);
  const [pinning, setPinning] = useState<Journal | null>(null);
  if (!notes.length) return null;
  const onWhat = (id?: string) => {
    const it = id ? view.plan.items.find((i) => i.id === id) : undefined;
    return it ? ` ${CHILD.onWhat} ${it.label?.trim() || itemName(it, namingKind(view.plan))}.` : "";
  };
  return (
    <>
    <ul aria-label={label} className="m-0 flex list-none flex-col gap-2 p-0">
      {notes.map((n) => (
        <li key={n.id} className="flex flex-wrap items-start justify-between gap-2 rounded-lg border p-3" style={{ borderColor: "var(--wr-line-strong)", background: "var(--wr-card)" }}>
          <span className="min-w-0 flex-1 whitespace-pre-wrap">
            {afterPrefix(n, prefix)}
            <span className="wr-hint">{onWhat(n.itemId)}</span>
          </span>
          <Button variant="quiet" disabled={busy} aria-label={`${CHILD.remove}: ${afterPrefix(n, prefix).slice(0, 40)}`} onClick={() => void act({ step: "journal.remove", id: n.id })}>
            {CHILD.remove}
          </Button>
          {pins ? (
            <span className="flex w-full flex-wrap items-center gap-2" data-pin-of={n.id}>
              {n.at ? <span className="wr-hint">{GROVE.pins.pinned}</span> : null}
              <Button variant="quiet" disabled={busy} aria-label={`${n.at ? GROVE.pins.move : GROVE.pins.mark}: ${afterPrefix(n, prefix).slice(0, 40)}`} onClick={() => setPinning(n)}>
                {n.at ? GROVE.pins.move : GROVE.pins.mark}
              </Button>
              {n.at ? (
                <Button variant="quiet" disabled={busy} aria-label={`${GROVE.pins.clear}: ${afterPrefix(n, prefix).slice(0, 40)}`} onClick={() => void act({ step: "journal.pin", id: n.id, at: null })}>
                  {GROVE.pins.clear}
                </Button>
              ) : null}
            </span>
          ) : null}
        </li>
      ))}
    </ul>
      {pins ? (
        <PinSheet
          open={pinning !== null}
          title={label}
          at={pinning ? (notes.find((x) => x.id === pinning.id)?.at ?? null) : null}
          onPick={(p) => pinning && void act({ step: "journal.pin", id: pinning.id, at: p })}
          onClose={() => setPinning(null)}
        />
      ) : null}
    </>
  );
}

/** lane GROVE: which child's tree a place belongs to, or the whole land */
function ChildTreeSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { view } = useWedding();
  const trees = view.plan.items.filter((i) => isChildTree(i) && i.at);
  return (
    <Select
      label={GROVE.pins.tree}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      options={[{ value: WHOLE, label: trees.length ? CHILD.wholeLand : GROVE.pins.noTree }, ...trees.map((t) => ({ value: t.id, label: treeName(t, namingKind(view.plan)) }))]}
    />
  );
}

/** lane GROVE: a spot on the map for a new note, picked in a sheet */
function PinField({ at, onChange, title }: { at: Point | null; onChange: (p: Point | null) => void; title: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2" data-pin-field>
      {at ? <span className="wr-hint">{GROVE.pins.pinned}</span> : null}
      <Button variant="quiet" onClick={() => setOpen(true)}>
        {at ? GROVE.pins.move : GROVE.pins.mark}
      </Button>
      {at ? (
        <Button variant="quiet" onClick={() => onChange(null)}>
          {GROVE.pins.clear}
        </Button>
      ) : null}
      <PinSheet open={open} title={title} at={at} onPick={(p) => onChange(p)} onClose={() => setOpen(false)} />
    </div>
  );
}

/** the line under a form: kept, or what went wrong */
function Said({ said, error }: { said: boolean; error: ReturnType<typeof useWedding>["error"] }) {
  const cw = useWords();
  if (error) return <p className="wr-error m-0">{TROUBLE[error]}</p>;
  return said ? (
    <p className="m-0" role="status">
      {cw.kept}
    </p>
  ) : null;
}

/** where on the land: the whole land, or one of this design's plants and places */
function WhereSelect({ label, value, onChange, items }: { label: string; value: string; onChange: (v: string) => void; items: { id: string; name: string }[] }) {
  return (
    <Select
      label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      options={[{ value: WHOLE, label: CHILD.wholeLand }, ...items.map((i) => ({ value: i.id, label: i.name }))]}
    />
  );
}

const lines = (list: string[]) => <From lines={list} />;

/* ---------------- the four welcome cards ---------------- */

function FirstDay({ open }: { open?: boolean }) {
  const c = CHILD.first;
  const { keep, busy, error, said, forget } = useKeep();
  const cw = useWords();
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");
  const ready = !!date || !!note.trim();
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    const when = date ? dayYear(date) : "";
    const ok = await keep(c.prefix, [when, note.trim()].filter(Boolean).join(". "));
    if (ok) {
      setDate("");
      setNote("");
    }
  }
  return (
    <Fold title={c.title} startOpen={open}>
      <p className="m-0">{c.text}</p>
      {lines(c.source)}
      <Kept prefix={c.prefix} label={c.title} />
      <form onSubmit={submit} onChange={forget} className="flex flex-col gap-1" data-card="first-day">
        <Field label={c.dateLabel} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <TextArea label={c.noteLabel} rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        <ButtonRow>
          <Button type="submit" variant="outline" disabled={busy || !ready}>
            {cw.keep}
          </Button>
        </ButtonRow>
        <Said said={said} error={error} />
      </form>
    </Fold>
  );
}

function WelcomePlaces({ open }: { open?: boolean }) {
  const { view } = useWedding();
  const c = CHILD.places;
  const { keep, busy, error, said, forget } = useKeep();
  const cw = useWords();
  const targets = noteTargets(view.plan.items, namingKind(view.plan));
  const [which, setWhich] = useState<"cot" | "play">("cot");
  const [where, setWhere] = useState(WHOLE);
  const [note, setNote] = useState("");
  const [at, setAt] = useState<Point | null>(null);
  const hasTrees = view.plan.items.some((i) => isChildTree(i) && i.at);
  const prefix = which === "cot" ? c.cotPrefix : c.playPrefix;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!note.trim()) return;
    if (await keep(prefix, note.trim(), where || undefined, at)) {
      setNote("");
      setAt(null);
    }
  }
  return (
    <Fold title={c.title} startOpen={open}>
      <p className="m-0">{c.text}</p>
      {lines(c.source)}
      <Kept prefix={c.cotPrefix} label={c.cot} pins />
      <Kept prefix={c.playPrefix} label={c.play} pins />
      <form onSubmit={submit} onChange={forget} className="flex flex-col gap-1" data-card="welcome-places">
        <Segmented
          label={c.which}
          options={[
            { value: "cot", label: c.cot },
            { value: "play", label: c.play },
          ]}
          value={which}
          onChange={(v) => {
            setWhich(v);
            forget();
          }}
        />
        {hasTrees ? <ChildTreeSelect value={where} onChange={setWhere} /> : <WhereSelect label={c.where} value={where} onChange={setWhere} items={targets} />}
        <PinField at={at} onChange={(p) => (setAt(p), forget())} title={which === "cot" ? c.cot : c.play} />
        <TextArea label={c.noteLabel} rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        <ButtonRow>
          <Button type="submit" variant="outline" disabled={busy || !note.trim()}>
            {cw.keep}
          </Button>
        </ButtonRow>
        <Said said={said} error={error} />
      </form>
    </Fold>
  );
}

function BirthPlace({ open }: { open?: boolean }) {
  const { view } = useWedding();
  const c = CHILD.birth;
  const { keep, busy, error, said, forget } = useKeep();
  const cw = useWords();
  const targets = noteTargets(view.plan.items, namingKind(view.plan));
  const [where, setWhere] = useState(WHOLE);
  const [who, setWho] = useState("");
  const [at, setAt] = useState<Point | null>(null);
  const hasTrees = view.plan.items.some((i) => isChildTree(i) && i.at);
  const ready = !!where || !!who.trim() || !!at;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    // with child trees the choice is the child's tree, and the pin says where; without, the old "where on the land"
    const place = hasTrees ? undefined : targets.find((t) => t.id === where);
    const body = [place ? `At ${place.name}` : "", who.trim() ? `${c.with} ${who.trim()}` : ""].filter(Boolean).join(". ");
    if (await keep(c.prefix, body, where || undefined, at)) {
      setWho("");
      setWhere(WHOLE);
      setAt(null);
    }
  }
  return (
    <Fold title={c.title} startOpen={open}>
      <p className="m-0">{c.text}</p>
      <p className="m-0 font-medium">{c.care}</p>
      {lines(c.source)}
      <Kept prefix={c.prefix} label={c.title} pins />
      <form onSubmit={submit} onChange={forget} className="flex flex-col gap-1" data-card="birth-place">
        {hasTrees ? <ChildTreeSelect value={where} onChange={setWhere} /> : <WhereSelect label={c.where} value={where} onChange={setWhere} items={targets} />}
        <PinField at={at} onChange={(p) => (setAt(p), forget())} title={c.title} />
        <Field label={c.whoLabel} maxLength={200} value={who} onChange={(e) => setWho(e.target.value)} />
        <ButtonRow>
          <Button type="submit" variant="outline" disabled={busy || !ready}>
            {cw.keep}
          </Button>
        </ButtonRow>
        <Said said={said} error={error} />
      </form>
    </Fold>
  );
}

function FirstWalk({ open }: { open?: boolean }) {
  const { view } = useWedding();
  const c = CHILD.walk;
  const { keep, busy, error, said, forget } = useKeep();
  const cw = useWords();
  const trees = view.plan.items.filter((i) => i.role === "child-tree" || !!i.childName);
  const [tree, setTree] = useState(WHOLE);
  const [note, setNote] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!note.trim()) return;
    if (await keep(c.prefix, note.trim(), tree || undefined)) setNote("");
  }
  return (
    <Fold title={c.title} startOpen={open}>
      <p className="m-0">{c.text}</p>
      {lines(c.source)}
      <Kept prefix={c.prefix} label={c.title} />
      <form onSubmit={submit} onChange={forget} className="flex flex-col gap-1" data-card="first-walk">
        {trees.length ? (
          <WhereSelect label={c.which} value={tree} onChange={setTree} items={trees.map((t) => ({ id: t.id, name: treeName(t, namingKind(view.plan)) }))} />
        ) : (
          <p className="wr-hint m-0">{c.noTree}</p>
        )}
        <TextArea label={c.noteLabel} rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        <ButtonRow>
          <Button type="submit" variant="outline" disabled={busy || !note.trim()}>
            {cw.keep}
          </Button>
        </ButtonRow>
        <Said said={said} error={error} />
      </form>
    </Fold>
  );
}

/* ---------------- the two learning cards ---------------- */

/** one free list the partners keep: a line to add, and the lines already kept */
function FreeList({ prefix, label, head }: { prefix: string; label: string; head: string }) {
  const { keep, busy, error, said, forget } = useKeep();
  const cw = useWords();
  const [text, setText] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    if (await keep(prefix, text.trim())) setText("");
  }
  return (
    <div className="flex flex-col gap-2">
      <h4 className="wr-label m-0">{head}</h4>
      <Kept prefix={prefix} label={head} />
      <form onSubmit={submit} onChange={forget} className="flex flex-col gap-1" data-card="free-list">
        <Field label={label} maxLength={160} value={text} onChange={(e) => setText(e.target.value)} />
        <ButtonRow>
          <Button type="submit" variant="outline" disabled={busy || !text.trim()}>
            {cw.skills.add}
          </Button>
        </ButtonRow>
        <Said said={said} error={error} />
      </form>
    </div>
  );
}

function Skills({ open }: { open?: boolean }) {
  const c = useWords().skills;
  return (
    <Fold title={c.title} chip={LEARN.chip} startOpen={open}>
      <p className="m-0">{c.text}</p>
      {lines(c.source)}
      <p className="wr-hint m-0">{c.list}</p>
      <FreeList prefix={c.skillPrefix} label={c.skillLabel} head={c.skillsHead} />
      <FreeList prefix={c.teacherPrefix} label={c.teacherLabel} head={c.teachersHead} />
      <CanonPanel panel={SCHOOL_PANEL} />
    </Fold>
  );
}

function ShowFirst({ open }: { open?: boolean }) {
  const { view } = useWedding();
  const { href } = useStage();
  const c = LEARN.show;
  const plan = view.plan;
  // lane TRUST: today on the land's own clock
  const season = seasonOn(landToday(view.clock), plan.land.hemisphere, view.clock ?? plan.land.facts?.lon);
  const pick = showFirst(plan, season);
  const rows: { key: string; label: string; item?: Item }[] = [
    { key: "family", label: c.familyTree, item: pick.familyTree },
    ...(pick.childTrees.length ? pick.childTrees.map((t) => ({ key: `child-${t.id}`, label: c.childTree, item: t })) : [{ key: "child", label: c.childTree, item: undefined }]),
    { key: "fruit", label: c.nearestFruit, item: pick.nearestFruit },
    { key: "bloom", label: `${c.inBloom} (${season})`, item: pick.inBloom },
  ];
  return (
    <Fold title={c.title} chip={LEARN.chip} startOpen={open}>
      <p className="m-0">{c.text}</p>
      {lines(c.source)}
      <ul aria-label={c.title} className="m-0 flex list-none flex-col gap-2 p-0">
        {rows.map((r) => (
          <li key={r.key} className="rounded-lg border p-3" style={{ borderColor: "var(--wr-line-strong)", background: "var(--wr-card)" }}>
            <p className="wr-label m-0">{r.label}</p>
            {r.item ? (
              <p className="m-0 mt-1 flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{treeName(r.item, namingKind(plan))}</span>
                <Button variant="quiet" href={href("living", r.item.id)} aria-label={`${c.open}: ${treeName(r.item, namingKind(plan))}`}>
                  {c.open}
                </Button>
              </p>
            ) : (
              <p className="wr-hint m-0 mt-1">{c.none}</p>
            )}
          </li>
        ))}
      </ul>
      <p className="wr-hint m-0">{c.footer}</p>
    </Fold>
  );
}

/* ---------------- the section ---------------- */

/**
 * The child cards for the living map. Nothing for anyone but a partner, and
 * nothing for a wedding until the teaching is on. A land design, which has no
 * conditions page to turn it on, gets one quiet switch.
 */
/** `open` starts every card open: a test reads the cards' own words that way, and nothing else needs it */
export function ChildCards({ open }: { open?: boolean } = {}) {
  const { view, act, busy } = useWedding();
  const cw = useWords();
  if (view.role !== "partner") return null;
  const land = view.plan.kind === "land";
  const on = childCardsOn(view.couple?.addons);
  if (!on && !land) return null;

  const toggle = (
    <Check
      label={CHILD.turnOn.label}
      hint={cw.hint}
      checked={on}
      disabled={busy}
      onChange={(e) => void act({ step: "addon.set", id: "child-tree", on: e.target.checked })}
    />
  );
  if (!on) {
    return (
      <Card as="section" aria-label={CHILD.title}>
        {toggle}
      </Card>
    );
  }
  return (
    <section aria-labelledby="child-h" data-child-cards>
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="child-h" className="m-0 text-2xl font-medium">
          {CHILD.title}
        </h2>
        <Chip tone="river">{CHILD.chip}</Chip>
      </div>
      <p className="m-0 mb-3 mt-1">{cw.lead}</p>
      {/* lane GROVE: a tree for a birth, in the family grove, with a gathering */}
      <ButtonRow className="!mt-0 mb-3">
        <TreeFlowButton kind="birth" />
      </ButtonRow>
      <div className="flex flex-col gap-2.5">
        <FirstDay open={open} />
        <WelcomePlaces open={open} />
        <BirthPlace open={open} />
        <FirstWalk open={open} />
      </div>
      <h3 className="m-0 mb-2 mt-6 text-lg font-medium">{LEARN.title}</h3>
      <div className="flex flex-col gap-2.5">
        <Skills open={open} />
        <ShowFirst open={open} />
      </div>
      {land ? <div className="mt-4">{toggle}</div> : null}
    </section>
  );
}

