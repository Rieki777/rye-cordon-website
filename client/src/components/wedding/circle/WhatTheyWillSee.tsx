/** @jsxRuntime automatic @jsxImportSource react */
/*
 * "What your people will see": the step before a circle is asked in. It comes
 * when a land design calls a planting day, and when a wedding adds its first
 * household. It lists what every household and guest will be able to read
 * once they open their link: the map, what is open to bring, and Living on
 * it with each note and photo the partners wrote, every one with its own
 * "just for me" switch. Nothing reaches the circle that was not listed here,
 * and anything can be changed later from the note itself.
 */

import { Button, ButtonRow, Card, Check } from "@/components/wedding/kit";
import { useTitleOver } from "@/components/wedding/kit/useTitle";
import { TROUBLE, useWedding } from "@/components/wedding/store";
import { stampLong } from "@/components/wedding/ring/photos";
import { designingAlone } from "@shared/wedding/terms";
import { keepLabel, partnerNotes, seeWords } from "@shared/wedding/seeFirst";
import { ROLE_KIND } from "@shared/wedding/types";

export const SEE_OPEN = {
  none: "Nothing is open to bring yet.",
  button: "Open every plant of the first planting",
  close: "Each thing can be closed again in its own details in the design.",
} as const;

export function WhatTheyWillSee({ go, goLabel, back, backLabel = "Not yet" }: { go: () => void | Promise<unknown>; goLabel: string; back: () => void; backLabel?: string }) {
  const { view, act, busy, error } = useWedding();
  const plan = view.plan;
  const alone = designingAlone(plan);
  const notes = partnerNotes(view.after.journal);
  const open = plan.items.filter((i) => i.gift.open).length;
  const firstClosed = plan.items.filter((i) => ROLE_KIND[i.role] === "plant" && i.when === "day" && !i.gift.open).length;
  const w = seeWords({ land: plan.kind === "land", alone, open, notes, clock: !!view.clock });
  useTitleOver(`${w.title} · Space of Love`);

  return (
    <Card as="section" tone="river" className="mt-4" aria-labelledby="see-first-h" data-see-first>
      <h2 id="see-first-h" className="m-0 text-[1.3rem] font-medium">
        {w.title}
      </h2>
      <p className="m-0 mt-1">{w.lead}</p>
      <ul className="mb-0 mt-3 list-disc space-y-2 pl-5">
        <li>{w.map}</li>
        <li>{w.open}</li>
        <li data-see-living>{w.living}</li>
      </ul>
      {/* nothing is open to bring: the one step that opens every plant of the first planting, right here */}
      {!open && firstClosed > 0 ? (
        <div className="mt-3 rounded-2xl border border-[var(--wr-line)] bg-[var(--wr-card)] p-3" data-see-open-first>
          <p className="m-0 font-medium">{SEE_OPEN.none}</p>
          <ButtonRow className="!mt-2">
            <Button variant="outline" disabled={busy} onClick={() => void act({ step: "gifts.openFirst" })}>
              {SEE_OPEN.button}
            </Button>
          </ButtonRow>
          <p className="wr-hint m-0 mt-2">{SEE_OPEN.close}</p>
        </div>
      ) : null}
      {notes.length ? (
        <ul className="m-0 mt-3 flex list-none flex-col gap-3 p-0" aria-label={w.listLabel}>
          {notes.map((n) => (
            <li key={n.id} className="rounded-2xl border border-[var(--wr-line)] bg-[var(--wr-card)] p-3" data-see-note={n.id}>
              <p className="m-0 text-[0.95rem] text-[var(--wr-soft)]">
                {stampLong(n.createdAt)}
                {n.photo ? `, ${w.withPhoto}` : ""}
              </p>
              <p className="m-0 mt-1 whitespace-pre-wrap">{n.text.length > 160 ? `${n.text.slice(0, 157).trimEnd()}...` : n.text}</p>
              <Check
                className="mt-1"
                label={keepLabel(alone)}
                checked={!!n.private}
                disabled={busy}
                onChange={(e) => void act({ step: "journal.private", id: n.id, private: e.target.checked })}
              />
            </li>
          ))}
        </ul>
      ) : null}
      <p className="m-0 mt-3">{w.never}</p>
      <p className="wr-hint mt-2">{w.later}</p>
      {error ? <p className="wr-error mt-2">{TROUBLE[error]}</p> : null}
      <ButtonRow className="mt-3">
        <Button size="large" disabled={busy} onClick={() => void go()}>
          {goLabel}
        </Button>
        <Button variant="quiet" onClick={back}>
          {backLabel}
        </Button>
      </ButtonRow>
    </Card>
  );
}
