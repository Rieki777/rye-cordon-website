/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The written reading (lane 6b): a tab of the charts. Before anything is sent
 * it says, in plain words, what would be sent, to whom and what is kept, and
 * shows the whole message, built here by the same pure function the server
 * sends (shared/wedding/love/reading.ts). Each partner says yes on their own
 * phone; a reading of the two is written only when both have. The reading is
 * shown as plain text, never as HTML.
 */

import { useEffect, useMemo, useState } from "react";
import { Button, ButtonRow, NewTab } from "@/components/wedding/kit";
import { useWedding } from "@/components/wedding/store";
import { READING } from "@shared/wedding/love/copy";
import { messageMark, nameOf, readingInput, readingMessage } from "@shared/wedding/love/reading";
import type { Chart } from "@shared/wedding/love/geneKeys";
import { readingYeses, wordsKey } from "@shared/wedding/love/story";
import type { Seat } from "@shared/wedding/types";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const dayOf = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
};

export function ReadingView({ solo, me, charts }: { solo: boolean; me: Seat; charts: { a: Chart | null; b: Chart | null } }) {
  const { view, act, reading: api } = useWedding();
  const plan = view.plan;
  const love = plan.couple.love;
  const them: Seat = me === "a" ? "b" : "a";
  const theirName = nameOf(plan, them);
  const ready = !!charts.a && (solo || !!charts.b);
  const kept = love?.reading;
  // exactly what the server would send, built from the same charts, names and story; a yes covers this and nothing else
  const msg = useMemo(() => (ready ? readingMessage(readingInput(plan, { a: charts.a!, b: charts.b }, solo)) : null), [ready, plan, charts.a, charts.b, solo]);
  // SHA-256 through this browser's own Web Crypto; until it is ready, no yes is offered
  const [mark, setMark] = useState<string | undefined>(undefined);
  useEffect(() => {
    let live = true;
    setMark(undefined);
    if (msg) messageMark(msg).then((m) => live && setMark(m));
    return () => {
      live = false;
    };
  }, [msg]);
  const yeses = readingYeses(love, solo, mark, wordsKey(plan.couple));
  const mineYes = me === "a" ? yeses.a : yeses.b;
  const theirYes = me === "a" ? yeses.b : yeses.a;
  const mineStale = me === "a" ? yeses.stale.a : yeses.stale.b;
  const theirStale = me === "a" ? yeses.stale.b : yeses.stale.a;
  const theirOtherPhone = me === "a" ? yeses.otherPhone.b : yeses.otherPhone.a;
  const mineOtherPhone = me === "a" ? yeses.otherPhone.a : yeses.otherPhone.b;

  const [status, setStatus] = useState<{ setUp: boolean; asked: number; today: number; ever: number; perDay: number } | null>(null);
  const [writing, setWriting] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api.status().then((s) => live && setStatus(s));
    return () => {
      live = false;
    };
  }, [api, kept?.at]);

  const yes = async (v: boolean) => {
    setSaid(null);
    if (v && !mark) return;
    await act(v ? { step: "love.reading", yes: true, mark: mark! } : { step: "love.reading", yes: false });
  };
  const remove = async () => {
    setSaid(null);
    if (await act({ step: "love.reading", remove: true })) setSaid(READING.removed);
  };
  const write = async () => {
    if (!charts.a) return;
    setSaid(null);
    setWriting(true);
    const r = await api.write(solo ? { a: charts.a } : { a: charts.a, b: charts.b! });
    setWriting(false);
    if (!r.ok) setSaid(refusal(r.refused));
  };
  // a refusal in words that fit one person or two, with the limits' live numbers when the page has them
  const refusal = (code: string) => {
    if (solo && code === "needs-yes") return READING.needsYesSolo;
    if (solo && code === "needs-births") return READING.needsBirthsSolo;
    if (status && code === "day-limit") return READING.dayLimit(status.perDay);
    if (status && code === "total-limit") return READING.totalLimit(status.ever);
    return READING.refused[code] ?? READING.refused.unavailable;
  };

  const canWrite = !!status?.setUp && yeses.enough && status.asked < status.ever;

  return (
    <div className="lv-reading" data-love-reading>
      <h3 className="lv-h">{READING.title(solo)}</h3>
      <p className="lv-lead">{READING.lead(solo)}</p>

      {kept ? (
        <article className="lv-card lv-reading-text" data-reading-text aria-label={READING.title(solo)}>
          {kept.text.split(/\n\s*\n/).map((para, i) => (
            <p key={i}>{para.trim()}</p>
          ))}
          <p className="lv-hint m-0">{READING.keptOn(dayOf(kept.at), kept.by === me ? "you" : theirName)}</p>
        </article>
      ) : null}

      {!ready ? (
        <p className="lv-hint" data-reading-waiting>
          {READING.needsBirths(solo)}
        </p>
      ) : (
        <>
          <section className="lv-card lv-consent" aria-label={READING.sentTitle} data-reading-consent>
            <h4 className="lv-h">{READING.sentTitle}</h4>
            {READING.sent(solo).map((p, i) => (
              <p key={i} className="m-0">
                {p}
              </p>
            ))}
            <p className="m-0">
              {READING.terms}{" "}
              {READING.termsLinks.map((l, i) => (
                <span key={l.url}>
                  {i ? " and " : ""}
                  <a href={l.url} target="_blank" rel="noopener noreferrer">
                    {l.label}
                    <NewTab />
                  </a>
                </span>
              ))}
              .
            </p>
            {msg ? (
              <details className="lv-details" data-reading-sent>
                <summary>{READING.showSent}</summary>
                <p className="lv-hint">{READING.showSentLead}</p>
                <pre className="lv-sent" data-sent="system" tabIndex={0} aria-label={READING.sentSystem}>
                  {msg.system}
                </pre>
                <pre className="lv-sent" data-sent="user" tabIndex={0} aria-label={READING.sentUser}>
                  {msg.user}
                </pre>
              </details>
            ) : null}
            <div className="lv-yes" data-reading-yes={mineYes ? "given" : "not-yet"}>
              {mineYes ? (
                <>
                  <p className="m-0">{READING.yesGiven}</p>
                  <ButtonRow>
                    <Button variant="quiet" onClick={() => yes(false)}>
                      {READING.takeBack}
                    </Button>
                  </ButtonRow>
                </>
              ) : (
                <>
                  {mineStale ? (
                    <p className="m-0" data-reading-stale>
                      {mineOtherPhone ? READING.yesOtherPhone : READING.yesStale}
                    </p>
                  ) : null}
                  <ButtonRow>
                    <Button onClick={() => yes(true)} disabled={!mark}>
                      {READING.yes}
                    </Button>
                  </ButtonRow>
                </>
              )}
              {solo ? null : (
                <p className="lv-hint m-0" data-reading-their-yes={theirYes ? "given" : theirOtherPhone ? "other-phone" : theirStale ? "stale" : "not-yet"}>
                  {theirYes
                    ? READING.theirYes(theirName)
                    : theirOtherPhone
                      ? READING.theirYesOtherPhone(theirName)
                      : theirStale
                        ? READING.theirYesStale(theirName)
                        : READING.theirNotYet(theirName)}
                </p>
              )}
            </div>
          </section>

          {status && !status.setUp ? (
            <p className="lv-hint" data-reading-not-set-up>
              {READING.notSetUp}
            </p>
          ) : null}
          {canWrite ? (
            <ButtonRow>
              <Button onClick={write} disabled={writing} data-reading-write>
                {kept ? READING.again : READING.write(solo)}
              </Button>
              {kept ? (
                <Button variant="quiet" onClick={remove} disabled={writing}>
                  {READING.remove}
                </Button>
              ) : null}
            </ButtonRow>
          ) : kept ? (
            <ButtonRow>
              <Button variant="quiet" onClick={remove}>
                {READING.remove}
              </Button>
            </ButtonRow>
          ) : null}
          {status ? <p className="lv-hint">{READING.limits(status.asked, status.ever, status.perDay)}</p> : null}
        </>
      )}
      <p className="lv-hint" aria-live="polite" data-reading-said>
        {writing ? READING.writing : said}
      </p>
    </div>
  );
}
