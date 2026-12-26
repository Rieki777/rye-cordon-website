/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The day as the people putting it on see it: a calm page. Nobody holds a
 * phone through the day (Rye, 2026-11-26): the speech, or a planting day's
 * naming, is read from paper, and each person finds their spots from their
 * own page or their printed card. This page holds the date and the place,
 * what the day holds in order (in words), "Share locations", "Print the
 * pack", the stake numbers and the order of the speech, and after the day a
 * plain way to close it. Marking what went in the ground is on the living map.
 *
 * Designs made before this change may be stored mid-speech ("speech",
 * "words" or "planting"): they simply show this page.
 */

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ChevronDown } from "lucide-react";
import { Button, Card, Field, Notice, Page } from "@/components/wedding/kit";
import { RoundsCard } from "@/components/wedding/circle/BooksGifts";
import { IfTheDayMoves } from "@/components/wedding/circle/Coming";
import { useStage } from "@/components/wedding/nav";
import { useWedding } from "@/components/wedding/store";
import { DAY_PAGE, SHARE_LOC, dayHolds, dayWords, laterRounds } from "@shared/wedding/dayWords";
import { plantingWindow, speechMinutes } from "@shared/wedding/land";
import { OfflineLine } from "./bits";
import { useOnline } from "./hooks";
import ShareSheet, { peopleWhoChose } from "./ShareSheet";
import SortableOrder from "./SortableOrder";
import { countWords, dayChanges, dayLines, draftWith, lineCounts, whenText, type DayDraft } from "./logic";

/** A day typed and not kept yet, by design, for as long as this tab is open: someone who looks at another page finds it again. */
const waiting = new Map<string, DayDraft>();

/**
 * The day, the time and the place, in words. Everyone who is invited reads
 * them, so they change only when someone means to: "Change the day" opens the
 * fields, and nothing is sent before "Keep this day". Only the fields a person
 * touched are sent, so a change the other partner makes meanwhile stands.
 * From the press until the answer comes, the form holds still: it cannot be
 * left, sent twice or typed in, so what it shows is what everyone gets.
 */
function WhenAndWhere() {
  const { view, act, base } = useWedding();
  const { day } = view;
  const [editing, setEditing] = useState(() => !day.date || waiting.has(base));
  const [draft, setDraft] = useState<DayDraft>(() => waiting.get(base) ?? {});
  const [saving, setSaving] = useState(false);
  const [said, setSaid] = useState<"" | "notKept" | "keptNoDate" | "keptDateGone" | "nothingNew">("");
  const changed = dayChanges(day, draft);
  const fresh = Object.keys(changed).length > 0;
  const open = editing || !day.date;
  const form = useRef<HTMLFormElement>(null);
  const change = useRef<HTMLButtonElement>(null);
  // opening goes to the first field, and closing goes back to the button that opened it
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    if (open) form.current?.querySelector("input")?.focus();
    else change.current?.focus();
  }, [open]);
  const turn = (to: boolean) => {
    moved.current = to !== open;
    waiting.delete(base);
    setDraft({});
    setSaid("");
    setEditing(to);
  };
  const write = (part: DayDraft) => {
    if (saving) return;
    const next = draftWith(day, draft, part);
    if (Object.keys(next).length) waiting.set(base, next);
    else waiting.delete(base);
    setDraft(next);
    setSaid("");
  };
  const keep = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (fresh) {
      setSaid("");
      setSaving(true);
      const kept = await act({ step: "day.set", ...changed });
      setSaving(false);
      if (!kept) return setSaid("notKept");
    }
    // (someone who left the page meanwhile and typed again keeps what they typed)
    if (waiting.get(base) === draft) waiting.delete(base);
    setDraft({});
    if (changed.date === undefined ? day.date : changed.date) {
      moved.current = true;
      setSaid("");
      return setEditing(false);
    }
    // with no date the form stays open, so it says what became of the press
    setSaid(changed.date === null ? "keptDateGone" : fresh ? "keptNoDate" : "nothingNew");
  };

  if (!open) {
    return (
      <>
        <p id="wd-when-words" className="m-0 mt-2 text-[1.08rem]">
          {whenText(day)}
          {day.placeName ? (
            <>
              <br />
              {day.placeName}
            </>
          ) : null}
        </p>
        <div className="wr-btnrow wr-noprint">
          <Button ref={change} variant="outline" aria-describedby="wd-when-words" onClick={() => turn(true)}>
            {DAY_PAGE.change}
          </Button>
        </div>
      </>
    );
  }
  return (
    <form ref={form} className="wr-noprint" onSubmit={(e) => void keep(e)}>
      <div className="grid gap-x-4 sm:grid-cols-2">
        <Field label="The day" type="date" min="1900-01-01" max="2999-12-31" readOnly={saving} value={draft.date ?? day.date ?? ""} onChange={(e) => write({ date: e.target.value })} />
        <Field label="The time" hint="Dawn is usual." type="time" readOnly={saving} value={draft.time ?? day.time ?? ""} onChange={(e) => write({ time: e.target.value })} />
      </div>
      <IfTheDayMoves />
      <Field label="The name of the place" value={draft.placeName ?? day.placeName ?? ""} maxLength={80} readOnly={saving} onChange={(e) => write({ placeName: e.target.value })} />
      <p role="alert" className="wr-error mt-2 empty:mt-0">
        {said === "notKept" ? DAY_PAGE.notKept : ""}
      </p>
      <p role="status" className="m-0 mt-2 empty:mt-0" data-day-said>
        {saving ? DAY_PAGE.keeping : said === "notKept" ? "" : said ? DAY_PAGE[said] : fresh ? DAY_PAGE.notYet : ""}
      </p>
      <div className="wr-btnrow">
        {/* resting while it saves, never disabled: a disabled button would drop the place of someone on a keyboard */}
        <Button type="submit" aria-disabled={saving || undefined}>
          {DAY_PAGE.keep}
        </Button>
        {day.date ? (
          <Button variant="quiet" disabled={saving} onClick={() => turn(false)}>
            {DAY_PAGE.leave}
          </Button>
        ) : null}
      </div>
    </form>
  );
}

export default function PartnerDay() {
  const { view, act, busy, error } = useWedding();
  const { href } = useStage();
  const online = useOnline();
  const { plan, day } = view;
  const w = dayWords(plan);
  const lines = useMemo(() => dayLines(plan, day, view.circle.claims), [plan, day, view.circle.claims]);
  const minutes = speechMinutes(lines);
  const counts = lineCounts(lines, plan);
  const holds = dayHolds(plan, countWords(counts), minutes);
  const win = day.date ? plantingWindow(plan.land, day.date) : null;
  const tone = win ? ({ fine: "good", soft: "ask", strong: "care" } as const)[win.level] : "good";
  const winTitle = win ? ({ fine: "A good time to plant", soft: "Plant with a little care", strong: "A hard time to plant" } as const)[win.level] : "";
  const frozen = !!day.spots;
  const closed = day.phase === "done";
  const [sharing, setSharing] = useState(false);
  const chose = useMemo(() => peopleWhoChose(view.circle.households, view.circle.claims).length, [view.circle.households, view.circle.claims]);

  const whenPart = (
    <section key="when" className="mt-8" aria-labelledby="wd-when">
      <h2 id="wd-when" className="m-0 text-[1.5rem] font-medium">
        When and where
      </h2>
      <WhenAndWhere />
      {win ? (
        <Notice tone={tone} title={winTitle} className="mt-4">
          <p>{win.reason}</p>
        </Notice>
      ) : null}
    </section>
  );
  const holdsPart = (
    <section key="holds" className="mt-8" aria-labelledby="wd-holds" data-day-holds>
      <h2 id="wd-holds" className="m-0 text-[1.5rem] font-medium">
        {DAY_PAGE.holdsTitle}
      </h2>
      <ol className="m-0 mt-3 flex list-decimal flex-col gap-2 pl-6 text-[1.08rem] leading-snug">
        {holds.map((h) => (
          <li key={h}>{h}</li>
        ))}
      </ol>
      {!lines.length ? <p className="mt-3 text-[#4A3F30]">Nothing has a place on the land yet. Place your plants in the design first.</p> : null}
    </section>
  );

  return (
    <Page title={w.dayName} lead={whenText(day) ? `${whenText(day)}${day.placeName ? `, ${day.placeName}` : ""}.` : w.reader.lead} hand={w.land ? DAY_PAGE.paperLineLand : DAY_PAGE.paperLine}>
      {error === "offline" || !online ? <OfflineLine /> : null}

      {/* once there is a date, what the day holds comes first: it is what someone opens this page for */}
      {day.date ? [holdsPart, whenPart] : [whenPart, holdsPart]}

      <Card className="mt-8" tone="gold" as="section" aria-labelledby="wd-share">
        <h2 id="wd-share" className="m-0 text-[1.3rem] font-medium">
          {SHARE_LOC.title}
        </h2>
        <p className="m-0 mt-1">{DAY_PAGE.shareLead}</p>
        <div className="wr-btnrow">
          <Button size="large" onClick={() => setSharing(true)} data-share-open>
            {DAY_PAGE.share}
          </Button>
          <Button size="large" variant="outline" href={href("print")}>
            {DAY_PAGE.print}
          </Button>
        </div>
        <p className="wr-hint m-0 mt-2">{chose ? `${chose} ${chose === 1 ? "person has" : "people have"} chosen something.` : SHARE_LOC.none}</p>
      </Card>
      <ShareSheet open={sharing} onClose={() => setSharing(false)} />

      <Card className="wr-noprint mt-6">
        <h2 className="m-0 text-[1.25rem] font-medium">{DAY_PAGE.lockTitle}</h2>
        <p className="mt-1">{DAY_PAGE.lockLead}</p>
        <p className="m-0 mt-2 font-medium empty:mt-0" role="status">
          {frozen ? DAY_PAGE.locked : ""}
        </p>
        <Button className="mt-2" variant={frozen ? "outline" : "solid"} aria-disabled={busy || undefined} onClick={() => void (busy || act({ step: "day.freeze", frozen: !frozen }))}>
          {frozen ? DAY_PAGE.unlock : DAY_PAGE.lockTitle}
        </Button>
      </Card>

      <Card className="mt-4">
        <h2 className="m-0 text-[1.25rem] font-medium">{w.reader.whoTitle}</h2>
        <p className="mt-1">{w.reader.whoLine(plan.settings.speakers)}</p>
        <Button className="wr-noprint" variant="quiet" href={href("settings")}>
          {w.reader.whoHint}
        </Button>
      </Card>

      {lines.length ? (
        <details className="wr-fold wr-noprint">
          <summary>
            {w.land ? DAY_PAGE.orderTitleLand : DAY_PAGE.orderTitle}
            <ChevronDown aria-hidden="true" />
          </summary>
          <div className="pb-3">
            <p className="m-0 mt-1 text-[0.95rem] text-[#4A3F30]">
              {DAY_PAGE.orderHow} {DAY_PAGE.orderFollows(w.land, frozen)}
            </p>
            {day.order.length ? (
              <div className="mt-2">
                <Button variant="outline" onClick={() => void act({ step: "day.set", order: [] })}>
                  Back to the walking order
                </Button>
              </div>
            ) : null}
            <SortableOrder lines={lines} onOrder={(order) => act({ step: "day.set", order })} />
          </div>
        </details>
      ) : null}

      <Card className="mt-8" as="section" aria-labelledby="wd-after" data-day-after>
        <h2 id="wd-after" className="m-0 text-[1.3rem] font-medium">
          {DAY_PAGE.afterTitle}
        </h2>
        {closed ? (
          <>
            <p className="m-0 mt-1" role="status">
              {DAY_PAGE.closed} {w.day.afterPlanting}
            </p>
            <div className="wr-btnrow">
              <Button href={href("living")}>{DAY_PAGE.living}</Button>
              <Button variant="quiet" disabled={busy} onClick={() => void act({ step: "day.phase", phase: "before" })}>
                {DAY_PAGE.open}
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="m-0 mt-1">{DAY_PAGE.afterLead}</p>
            <div className="wr-btnrow">
              <Button variant="outline" disabled={busy} onClick={() => void act({ step: "day.phase", phase: "done" })}>
                {DAY_PAGE.close}
              </Button>
              <Button variant="quiet" href={href("living")}>
                {DAY_PAGE.living}
              </Button>
            </div>
          </>
        )}
      </Card>

      {laterRounds(plan.items).length ? <RoundsCard /> : null}
    </Page>
  );
}
