/** @jsxRuntime automatic @jsxImportSource react */
/*
 * "Who I hope to meet": a gentle page for one person designing a land alone.
 * It retells the books' first condition for love to stay (years, many
 * gatherings, long talk, and a match of what two souls hope for) and keeps
 * one free text. The design has one story field, `couple.story`'s howWeMet,
 * and a land design never shows it on a page, so this page uses it, worded for
 * this case. It is never matchmaking, and nothing here goes to anyone.
 */

import { useState, type FormEvent } from "react";
import { Button, ButtonRow, TextArea } from "@/components/wedding/kit";
import { TROUBLE, useWedding } from "@/components/wedding/store";
import { WHO_MEET } from "@shared/wedding/copy";
import { LIMITS } from "@shared/wedding/types";
import { LazyCharts } from "@/components/wedding/love/LazyCharts";
import { designingAlone } from "@shared/wedding/terms";
import { Fold, From } from "./Fold";

/** the teaching, the one text, and its two buttons */
export function WhoIHopeToMeetBody() {
  const { view, act, busy, error } = useWedding();
  const saved = view.plan.couple.howWeMet ?? "";
  const [text, setText] = useState(saved);
  const [said, setSaid] = useState(false);
  if (view.role !== "partner") return null;

  async function save(e: FormEvent) {
    e.preventDefault();
    const done = await act({ step: "couple.story", howWeMet: text.trim() ? text.trim() : null });
    setSaid(!!done);
  }

  return (
    <div className="flex flex-col gap-3" data-who-meet>
      <p className="m-0">{WHO_MEET.lead}</p>
      <p className="m-0">{WHO_MEET.text}</p>
      <p className="m-0">{WHO_MEET.text2}</p>
      <From lines={WHO_MEET.source} />
      <form onSubmit={save} onChange={() => setSaid(false)} className="flex flex-col gap-1">
        <TextArea label={WHO_MEET.label} hint={WHO_MEET.hint} rows={5} maxLength={LIMITS.story} value={text} onChange={(e) => setText(e.target.value)} />
        <p className="wr-hint m-0">{WHO_MEET.privacy}</p>
        <ButtonRow>
          <Button type="submit" variant="outline" disabled={busy || text.trim() === saved.trim()}>
            {WHO_MEET.save}
          </Button>
          {saved ? (
            <Button
              variant="quiet"
              disabled={busy}
              onClick={() => {
                setText("");
                void act({ step: "couple.story", howWeMet: null });
              }}
            >
              {WHO_MEET.clear}
            </Button>
          ) : null}
        </ButtonRow>
        {error ? (
          <p className="wr-error m-0">{TROUBLE[error]}</p>
        ) : said ? (
          <p className="m-0" role="status">
            {WHO_MEET.kept}
          </p>
        ) : null}
      </form>
      {/* lane LOVE: one's own Human Design and Gene Keys, for a person designing alone */}
      {designingAlone(view.plan) ? <LazyCharts solo /> : null}
    </div>
  );
}

/** the same page as a closed card, for the settings and for anyone who wants it */
export function WhoIHopeToMeet({ open }: { open?: boolean } = {}) {
  const { view } = useWedding();
  if (view.role !== "partner") return null;
  return (
    <Fold title={WHO_MEET.title} chip={WHO_MEET.chip} startOpen={open}>
      <WhoIHopeToMeetBody />
    </Fold>
  );
}
