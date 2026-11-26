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

import { useMemo, useState } from "react";
import { Button, Card, Field, Notice, Page } from "@/components/wedding/kit";
import { KeptField } from "@/components/wedding/kit/Kept";
import { RoundsCard } from "@/components/wedding/circle/BooksGifts";
import { useStage } from "@/components/wedding/nav";
import { useWedding } from "@/components/wedding/store";
import { DAY_PAGE, SHARE_LOC, dayHolds, dayWords, laterRounds } from "@shared/wedding/dayWords";
import { plantingWindow, speechMinutes } from "@shared/wedding/land";
import { OfflineLine } from "./bits";
import { useOnline } from "./hooks";
import ShareSheet, { peopleWhoChose } from "./ShareSheet";
import SortableOrder from "./SortableOrder";
import { countWords, dayLines, lineCounts, whenText } from "./logic";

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

  return (
    <Page title={w.dayName} lead={whenText(day) ? `${whenText(day)}${day.placeName ? `, ${day.placeName}` : ""}.` : w.reader.lead} hand={w.land ? DAY_PAGE.paperLineLand : DAY_PAGE.paperLine}>
      {error === "offline" || !online ? <OfflineLine /> : null}

      <section className="mt-6" aria-labelledby="wd-when">
        <h2 id="wd-when" className="m-0 text-[1.5rem] font-medium">
          When and where
        </h2>
        <div className="wr-noprint grid gap-x-4 sm:grid-cols-2">
          <Field label="The day" type="date" defaultValue={day.date ?? ""} onChange={(e) => void act({ step: "day.set", date: e.target.value || null })} />
          <Field label="The time" hint="Dawn is usual." type="time" defaultValue={day.time ?? ""} onChange={(e) => void act({ step: "day.set", time: e.target.value || null })} />
        </div>
        <KeptField
          className="wr-noprint"
          label="The name of the place"
          saved={day.placeName ?? ""}
          maxLength={80}
          onKeep={(text) => text.trim() === (day.placeName ?? "") || act({ step: "day.set", placeName: text.trim() || null })}
        />
        {win ? (
          <Notice tone={tone} title={winTitle} className="mt-4">
            <p>{win.reason}</p>
          </Notice>
        ) : null}
      </section>

      <section className="mt-8" aria-labelledby="wd-holds" data-day-holds>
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
        <h2 className="m-0 text-[1.25rem] font-medium">Fix the stake numbers</h2>
        <p className="mt-1">Once fixed, the cards, the stakes, the map and each person's page keep these numbers, even if the design changes later.</p>
        <Button variant={frozen ? "outline" : "solid"} onClick={() => void act({ step: "day.freeze", frozen: !frozen })} disabled={busy}>
          {frozen ? "The numbers are fixed. Let them move again" : "Fix the stake numbers"}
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
        <details className="wr-noprint mt-4 rounded-xl border-[1.5px] border-[#B9A77F] bg-[#FFFDF6] px-3 py-1">
          <summary className="flex min-h-[44px] cursor-pointer items-center text-[1.05rem] font-medium">{w.land ? DAY_PAGE.orderTitleLand : DAY_PAGE.orderTitle}</summary>
          <div className="pb-3">
            <p className="m-0 mt-1 text-[0.95rem] text-[#4A3F30]">Drag a row by its handle to move it. With a keyboard, focus a handle and press the up or down arrow. The printed speech and the stake numbers follow this order.</p>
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
