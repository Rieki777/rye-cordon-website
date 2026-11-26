/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The quiet side of the design: notes from the land (never a pop-up, never a
 * blocker), the gentle count of plants, and the conversation the couple has
 * about the map: each note is a pin on the map and a thread here.
 */

import { useState } from "react";
import { CircleCheck, CircleHelp, TriangleAlert } from "lucide-react";
import { Button, Card, Select, TextArea } from "@/components/wedding/kit";
import { useStage } from "@/components/wedding/nav";
import { useWedding } from "@/components/wedding/store";
import { designingAlone } from "@shared/wedding/terms";
import type { LandNote } from "@shared/wedding/land";
import { who } from "@shared/wedding/terms";
import type { Item, Note, Plan, Point, Seat, Suggestion } from "@shared/wedding/types";
import { GROW_ANNUALS } from "./garden";
import { ago, cap, countsLine, type DesignKind } from "./helpers";
import { useNow } from "./hooks";

const MARK = {
  good: { icon: CircleCheck, color: "var(--wr-leaf)", word: "Good" },
  ask: { icon: CircleHelp, color: "var(--wr-gold)", word: "To decide" },
  care: { icon: TriangleAlert, color: "var(--wr-warm-red)", word: "Take care" },
} as const;

/* ---------------- quiet notes from the land ---------------- */

export function LandNotes({ notes, counts, kind, onSelect, onGrowAnnuals }: { notes: LandNote[]; counts: { day: number; later: number }; kind?: DesignKind; onSelect: (id: string) => void; onGrowAnnuals?: () => void }) {
  return (
    <Card as="section" aria-labelledby="quiet-notes" className="flex flex-col gap-2">
      <h2 id="quiet-notes" className="wr-eyebrow m-0">
        Quiet notes from the land
      </h2>
      {notes.length ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {notes.map((n) => {
            const m = MARK[n.tone];
            const Icon = m.icon;
            return (
              <li key={n.id} className="flex items-start gap-2 text-[15px] leading-snug">
                <Icon aria-hidden size={18} className="mt-0.5 flex-none" style={{ color: m.color }} />
                <span>
                  <span className="sr-only">{m.word}: </span>
                  {n.itemId ? (
                    <button type="button" className="min-h-9 text-left underline decoration-[var(--wr-line-strong)] underline-offset-4 [@media(pointer:coarse)]:min-h-11" onClick={() => onSelect(n.itemId!)}>
                      {n.text}
                    </button>
                  ) : (
                    n.text
                  )}
                  {n.id === "sun-window" && onGrowAnnuals ? (
                    <span className="mt-1 block">
                      <Button variant="outline" onClick={onGrowAnnuals}>
                        {GROW_ANNUALS}
                      </Button>
                    </span>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="m-0 text-[15px] text-[var(--wr-soft)]">Nothing to mention just now.</p>
      )}
      <p className="m-0 border-t border-[var(--wr-line)] pt-2 text-[15px] text-[var(--wr-soft)]">{countsLine(counts, kind)}</p>
    </Card>
  );
}

/* ---------------- talking it over ---------------- */

function Thread({ note, plan, seat, items, now, onShow }: { note: Note; plan: Plan; seat: Seat; items: Item[]; now: number; onShow: (note: Note) => void }) {
  const { act } = useWedding();
  const [text, setText] = useState("");
  const item = note.itemId ? items.find((i) => i.id === note.itemId) : undefined;
  // a land design never names a partner by a seat word
  const name = (s: Seat) => (s === seat ? "You" : plan.kind === "land" ? (who(plan, s).name ?? "Your co-designer") : cap(who(plan, s).call));
  const reply = async () => {
    const t = text.trim();
    if (!t) return;
    const r = await act({ step: "note.reply", id: note.id, text: t });
    if (r) setText("");
  };
  return (
    <Card as="article" tone="gold" aria-label={`Note about ${item ? item.label : "the land"}`} className="flex flex-col gap-2">
      <div className="flex items-start justify-between gap-2">
        <h3 className="wr-eyebrow m-0">{designingAlone(plan) ? "A note" : "Talking it over"}{item ? `, ${item.label}` : ""}</h3>
        <button type="button" className="min-h-9 flex-none text-sm underline underline-offset-4 [@media(pointer:coarse)]:min-h-11" onClick={() => onShow(note)}>
          Show on the map
        </button>
      </div>
      <p className="m-0 text-[15px]">
        <b>{name(note.by)}:</b> {note.text}
      </p>
      {note.replies.map((r, i) => (
        <p key={i} className="m-0 text-[15px]">
          <b>{name(r.by)}:</b> {r.text}
        </p>
      ))}
      <p className="m-0 text-xs text-[var(--wr-soft)]">{ago(note.createdAt, now)}</p>
      <TextArea label="Add a reply" rows={2} maxLength={600} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="wr-btnrow">
        <Button variant="outline" disabled={!text.trim()} onClick={() => void reply()}>
          Reply
        </Button>
        <Button variant={note.agreedAt ? "solid" : "outline"} aria-pressed={!!note.agreedAt} onClick={() => void act({ step: "note.agree", id: note.id, agreed: !note.agreedAt })}>
          {designingAlone(plan) ? "Settled" : "We agreed"}
        </Button>
        <Button variant="quiet" onClick={() => void act({ step: "note.remove", id: note.id })}>
          Remove
        </Button>
      </div>
    </Card>
  );
}

export function Talking({
  plan,
  seat,
  onStart,
  onShow,
}: {
  plan: Plan;
  seat: Seat;
  /** open the composer for a note about the land in general */
  onStart: () => void;
  onShow: (note: Note) => void;
}) {
  const now = useNow(30000);
  const { href } = useStage();
  const waiting = plan.elders.suggestions.filter((s) => !s.decided);
  return (
    <Card as="section" aria-labelledby="talking" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 id="talking" className="wr-eyebrow m-0">
          {designingAlone(plan) ? "Notes on the design" : "Talking it over"}
        </h2>
        <Button variant="outline" onClick={onStart}>
          Start a note
        </Button>
      </div>
      {plan.notes.length === 0 ? <p className="m-0 text-[15px] text-[var(--wr-soft)]">Pin a note to the map, or to a tree, and talk it over here.</p> : null}
      {plan.notes.map((n) => (
        <Thread key={n.id} note={n} plan={plan} seat={seat} items={plan.items} now={now} onShow={onShow} />
      ))}
      {waiting.length ? (
        <Card as="section" tone="river" aria-label="Thoughts from the elders" className="flex flex-col gap-2">
          <h3 className="wr-eyebrow m-0">From the elders, waiting for you</h3>
          {waiting.map((s: Suggestion) => (
            <p key={s.id} className="m-0 text-[15px]">
              <b>{s.name}:</b> {s.text}
            </p>
          ))}
          <Button variant="outline" href={href("elders")}>
            Look at them with the elders
          </Button>
        </Card>
      ) : null}
    </Card>
  );
}

/* ---------------- a new note ---------------- */

export function NoteComposer({ plan, at, itemId, onDone }: { plan: Plan; at: Point; itemId?: string; onDone: () => void }) {
  const { act } = useWedding();
  const [text, setText] = useState("");
  const [about, setAbout] = useState(itemId ?? "");
  const target = about ? plan.items.find((i) => i.id === about) : undefined;
  const send = async () => {
    const t = text.trim();
    if (!t) return;
    const r = await act({ step: "note.add", at: target?.at ?? at, text: t, ...(target ? { itemId: target.id } : {}) });
    if (r) onDone();
  };
  return (
    <form
      className="flex flex-col gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <Select label="About" value={about} onChange={(e) => setAbout(e.target.value)}>
        <option value="">This spot on the land</option>
        {plan.items.map((i) => (
          <option key={i.id} value={i.id}>
            {cap(i.label)}
          </option>
        ))}
      </Select>
      <TextArea label="Your note" rows={3} maxLength={600} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="wr-btnrow mt-3">
        <Button type="submit" disabled={!text.trim()}>
          Pin it
        </Button>
        <Button variant="quiet" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
