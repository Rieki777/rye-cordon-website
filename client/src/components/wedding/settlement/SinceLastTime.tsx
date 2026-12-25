/** @jsxRuntime automatic @jsxImportSource react */
/*
 * What has come to the settlement since this browser last looked (space-18):
 * who joined, and which gatherings were called, the reader's own left out.
 * Nothing on a first visit, and nothing when nothing is new. I send no
 * messages, so this is where a neighbor learns of it.
 */

import { Button, ButtonRow, Card } from "@/components/wedding/kit";
import { dayYear } from "@/components/wedding/ring/helpers";
import { gatheringTitle, hostOf, newsSince, type SettleView } from "@shared/wedding/settlement";
import { dateWords, SETTLE_COPY } from "@shared/wedding/settlementCopy";

/** more than this many lines of one kind, and the rest is a count */
const MOST = 4;
const more = (n: number) => (n > MOST ? <li>{`And ${n - MOST} more.`}</li> : null);

export function SinceLastTime({ view, since }: { view: SettleView; since: string }) {
  const { joined, called } = newsSince(view, since);
  if (!joined.length && !called.length) return null;
  const domains = view.domains ?? [];
  const all = view.gatherings ?? [];
  const caller = (id?: string) => domains.find((d) => d.id === id)?.goesBy;
  return (
    <Card as="section" aria-labelledby="st-since" tone="selected" className="mt-4">
      <h2 id="st-since" className="m-0 text-[1.3rem] font-medium">
        {SETTLE_COPY.sinceTitle}
      </h2>
      <ul className="mb-0 mt-2 list-disc space-y-1 pl-5">
        {joined.slice(0, MOST).map((d) => (
          <li key={d.id}>{`${d.goesBy}. ${SETTLE_COPY.joinedOn} ${dateWords(d.joinedAt)}.`}</li>
        ))}
        {more(joined.length)}
        {called.slice(0, MOST).map((g) => {
          const by = caller(g.by);
          const mine = !!view.who.domainId && hostOf(g, all) === view.who.domainId;
          return <li key={g.id}>{[`${gatheringTitle(g, domains)}, ${dayYear(g.date)}.`, by ? `${SETTLE_COPY.calledBy(by)}.` : "", mine ? SETTLE_COPY.sinceYourLand : ""].filter(Boolean).join(" ")}</li>;
        })}
        {more(called.length)}
      </ul>
      <ButtonRow className="!mt-2">
        {joined.length ? (
          <Button variant="quiet" href="#st-domains">
            {SETTLE_COPY.seeDomains}
          </Button>
        ) : null}
        {called.length ? (
          <Button variant="quiet" href="#st-gather">
            {SETTLE_COPY.seeGatherings}
          </Button>
        ) : null}
      </ButtonRow>
    </Card>
  );
}
