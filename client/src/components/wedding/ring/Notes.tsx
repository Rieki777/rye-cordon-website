/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The notes of a journal and the form that adds one. Used by a tree's own
 * page and by the whole land's journal. A note can carry one photo. A partner
 * may remove any note; a household or guest writes only on a plant they
 * brought (the server holds that rule, the screen only offers what is allowed).
 */

import { useState, type FormEvent } from "react";
import { Button, ButtonRow, Field, TextArea } from "@/components/wedding/kit";
import { TROUBLE, useWedding } from "@/components/wedding/store";
import { noteBy } from "@shared/wedding/terms";
import { LIMITS, type Journal } from "@shared/wedding/types";
import { NotePhoto, PhotoPicker } from "./Photo";
import { readName, writeName } from "./helpers";
import { stampLong as stampWords } from "./photos";

/** one note, with its photo when it has one */
export function NoteEntry({ note, tree }: { note: Journal; tree?: string }) {
  const { view, act, busy } = useWedding();
  const partner = view.role === "partner";
  const alone = view.plan.kind === "land" && !view.plan.couple.seats.b.joined;
  const what = tree ? ` of ${tree}` : "";
  // a land design never signs a note with a seat word: a name, "me", or nothing
  const by = noteBy(view.plan, note, partner ? view.seat : undefined);
  const from = by ? ` from ${by}` : "";
  return (
    <li data-note={note.id}>
      <p className="m-0 font-medium">
        {stampWords(note.createdAt)}
        {by ? `, ${by}` : ""}
        {note.private ? (alone ? ", kept private" : ", just for the two of you") : ""}
      </p>
      {note.text ? <p className="m-0 whitespace-pre-wrap">{note.text}</p> : null}
      {note.photo ? (
        <div className="mt-2">
          <NotePhoto photo={note.photo} alt={`A photo${what}${from}, ${stampWords(note.createdAt)}`} />
        </div>
      ) : null}
      {partner ? (
        <Button variant="quiet" disabled={busy} aria-label={`Remove the note${from}, ${stampWords(note.createdAt)}`} onClick={() => void act({ step: "journal.remove", id: note.id })}>
          Remove
        </Button>
      ) : null}
    </li>
  );
}

/** the notes in time order, or a kind line when there are none */
export function NoteList({ notes, tree, empty = "No notes yet." }: { notes: Journal[]; tree?: string; empty?: string }) {
  if (!notes.length) return <p className="m-0">{empty}</p>;
  return (
    <ul className="m-0 flex list-none flex-col gap-4 p-0" aria-label="Notes">
      {notes.map((j) => (
        <NoteEntry key={j.id} note={j} tree={tree} />
      ))}
    </ul>
  );
}

/** add a note, with a photo if the person likes. A guest or household names themselves. */
/** Who reads a journal note: said where a designer writes one, so nothing written alone is a surprise once people are asked in. */
export const READERS_NOTE = {
  land: "The people you ask to the land can read these notes and photos.",
  wedding: "Everyone in your circle can read these notes and photos.",
};

export function NoteForm({ itemId, guest, id }: { itemId?: string; guest: boolean; id?: string }) {
  const { view, act, busy, error } = useWedding();
  const planId = view.plan.id;
  const land = view.plan.kind === "land";
  const [name, setName] = useState(() => (guest ? readName(planId) : ""));
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<{ id: string; w: number; h: number } | null>(null);
  // changing this key clears the picker once a note has gone in
  const [round, setRound] = useState(0);

  const ready = !!text.trim() && (!guest || !!name.trim());

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    if (guest) writeName(planId, name.trim());
    const done = await act({
      step: "journal.add",
      text: text.trim(),
      ...(itemId ? { itemId } : {}),
      ...(guest ? { name: name.trim() } : {}),
      ...(photo ? { photo } : {}),
    });
    if (done) {
      setText("");
      setPhoto(null);
      setRound((n) => n + 1);
    }
  }

  return (
    <form onSubmit={add} id={id} className="flex flex-col gap-3">
      {guest ? <Field label="Your name" value={name} maxLength={LIMITS.name} autoComplete="name" onChange={(e) => setName(e.target.value)} required /> : null}
      <TextArea label="Add a note" rows={3} maxLength={LIMITS.note} value={text} onChange={(e) => setText(e.target.value)} required />
      <PhotoPicker key={round} value={photo} onChange={setPhoto} land={land} />
      {guest ? null : <p className="wr-hint m-0">{READERS_NOTE[land ? "land" : "wedding"]}</p>}
      <ButtonRow>
        <Button type="submit" disabled={busy || !ready}>
          Add the note
        </Button>
      </ButtonRow>
      {error ? <p className="wr-error m-0">{TROUBLE[error]}</p> : null}
    </form>
  );
}
