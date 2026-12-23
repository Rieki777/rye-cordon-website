/** @jsxRuntime automatic @jsxImportSource react */
/*
 * /space/settlement/new: begin a settlement (lane SETTLE). It is begun from
 * one of your designs: from a design's Settings (?from=<its page's short
 * name>), or here, choosing a design this phone knows or opening one with its
 * private link. Someone with no design yet is told kindly to begin one
 * first, and the form waits until a design is chosen. A name and a few words
 * (and what they will read like once the addresses are out, while they can
 * still be changed), and then the two links, each said plainly and looking its
 * part: the invitation link to send, the keepers' link to keep.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, KeyRound, Mail } from "lucide-react";
import { Link, useSearch } from "wouter";
import { Button, ButtonRow, CanonPanel, Card, Field, Notice, TextArea, useTitle } from "@/components/wedding/kit";
import { LinkBox } from "@/components/wedding/journey/parts";
import { settleApi, type Links } from "@/components/wedding/settlement/api";
import { DesignPicker } from "@/components/wedding/settlement/DesignPicker";
import { settleLink } from "@/components/wedding/settlement/KeeperTools";
import { designsHere, rememberSettlement } from "@/components/wedding/settlement/memory";
import { SETTLEMENT_PANEL } from "@shared/wedding/canon";
import { clean, cleanLong, SETTLE_LIMITS, type SettleView } from "@shared/wedding/settlement";
import { SETTLE_COPY } from "@shared/wedding/settlementCopy";
import { stripHidden } from "@shared/wedding/text";
import "@/styles/wedding.css";

const SID = /^[A-Za-z0-9_-]{10}$/;
/** how long the form rests after it appears: longer than the server's own wait for a person */
export const SETTLE_REST_MS = 4000;

const TAKEN_OUT = "I take out emails, web addresses, street addresses and map coordinates before anyone else sees this.";
const unspaced = (s: string) => s.replace(/\s+/g, "");
/** `cleaned` when the server's cleaner takes a word out of `typed`, else null: it tidies the spaces too, and that is nothing to tell anyone. */
const whatStays = (typed: string, cleaned: string) => (unspaced(cleaned) === unspaced(stripHidden(typed)) ? null : cleaned);

export default function SettlementNew() {
  useTitle("Begin a settlement · Space of Love");
  const search = useSearch();
  const from = useMemo(() => {
    const f = new URLSearchParams(search).get("from") ?? "";
    return SID.test(f) ? f : "";
  }, [search]);
  const [sid, setSid] = useState(from);
  // a browser that knows no design of yours, and was sent here from none: you probably have none yet
  const [none] = useState(() => !from && designsHere().length === 0);
  // a design opened from its link takes that whole card away: the form's heading keeps the reader's place, once
  const form = useRef<HTMLHeadingElement>(null);
  const waiting = useRef(none);
  useEffect(() => {
    if (!waiting.current || !sid) return;
    waiting.current = false;
    form.current?.focus();
  }, [sid]);
  const [name, setName] = useState("");
  const [words, setWords] = useState("");
  const [company, setCompany] = useState("");
  const [startedAt] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState("");
  const [made, setMade] = useState<{ ssid: string; view: SettleView; links: Links } | null>(null);
  useEffect(() => setSid((s) => s || from), [from]);
  // the form rests a moment after it appears, as the design form does, so a real person is never taken for a robot
  // (a begin that comes too quickly is not kept, and its links would open nothing)
  const [rested, setRested] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setRested(true), Math.max(0, startedAt + SETTLE_REST_MS - Date.now()));
    return () => window.clearTimeout(t);
  }, [startedAt]);

  const ready = rested && !!sid && name.trim().length >= SETTLE_LIMITS.nameMin && !busy;
  // an address in the words is taken out before a neighbor reads them: the person who wrote it hears so here, not from the neighbor
  const nameStays = whatStays(name, clean(name, SETTLE_LIMITS.name));
  const wordsStay = whatStays(words, cleanLong(words, SETTLE_LIMITS.words));
  const takenOut = nameStays !== null || wordsStay !== null;

  async function begin() {
    setBusy(true);
    setTrouble("");
    const r = await settleApi.begin(sid, { name: name.trim(), ...(words.trim() ? { words: words.trim() } : {}), ...(company ? { company } : {}), startedAt });
    setBusy(false);
    if (r.ok) {
      rememberSettlement({ ssid: r.data.ssid, id: r.data.view.id, name: r.data.view.name, kind: "keeper", from: sid });
      setMade(r.data);
      window.scrollTo({ top: 0 });
      return;
    }
    setTrouble(
      r.error === "not-allowed"
        ? "That design did not open as yours in this browser. Open it again with its private link."
        : r.error === "slow-down"
          ? "That is a lot of settlements for one hour. Try again a little later."
          : r.error === "offline"
            ? "I could not reach Space of Love. Check your connection."
            : "That did not go through. Check the name and try again.",
    );
  }

  const picker = <DesignPicker value={sid} onChange={setSid} legend={SETTLE_COPY.fromDesign} prefer={from || null} />;

  return (
    <div className="wr-desk">
      <div className="wr wr-page">
        <header className="wr-page-head">
          <p className="wr-eyebrow">
            <Link href="/space" className="wr-up">
              Part of Space of Love
            </Link>
          </p>
          <h1 className="wr-title">{made ? SETTLE_COPY.begun : SETTLE_COPY.newTitle}</h1>
          <p className="wr-lead">{made ? SETTLE_COPY.linksLead : SETTLE_COPY.newLead}</p>
        </header>

        {made ? (
          <section aria-labelledby="sn-made">
            <h2 id="sn-made" className="m-0 text-[1.7rem] font-medium">
              {made.view.name}
            </h2>
            <Card className="wr-slip is-letter">
              <Mail aria-hidden="true" />
              <LinkBox title={SETTLE_COPY.inviteLink} note={SETTLE_COPY.inviteNote} url={settleLink(made.links.invite)} shareText={SETTLE_COPY.inviteShare} />
            </Card>
            <Card className="wr-slip is-care">
              <KeyRound aria-hidden="true" />
              <LinkBox title={SETTLE_COPY.keeperLink} note={SETTLE_COPY.keeperNote} url={settleLink(made.links.keeper)} />
            </Card>
            <p className="wr-hint mt-6">Your own land is not on the map yet. Open the settlement, and join with your design there.</p>
            <ButtonRow className="mt-3">
              <Button href={`/space/s?id=${encodeURIComponent(made.view.id)}&s=${encodeURIComponent(made.ssid)}`} size="large">
                {SETTLE_COPY.openSettlement}
              </Button>
            </ButtonRow>
          </section>
        ) : (
          <>
            <CanonPanel panel={SETTLEMENT_PANEL} className="mt-4" />
            {none && !sid ? (
              <Card tone="selected" className="mt-6" as="section" aria-labelledby="sn-first">
                <h2 id="sn-first" className="m-0 text-[1.5rem] font-medium">
                  First, a design of your own
                </h2>
                <p className="mb-0 mt-2">A settlement begins from a design, and I do not know one of yours in this browser yet. Draw your land first, even a small corner of it, then come back here with it.</p>
                <ButtonRow>
                  <Button href="/w/new?way=land" size="large">
                    Design a piece of land
                  </Button>
                </ButtonRow>
                <details className="wr-fold mt-5">
                  <summary>
                    I already have a design
                    <ChevronDown aria-hidden="true" />
                  </summary>
                  <div className="pb-4">{picker}</div>
                </details>
              </Card>
            ) : (
              <section className="mt-8" aria-labelledby="sn-form">
                <h2 id="sn-form" ref={form} tabIndex={-1} className="m-0 text-[1.5rem] font-medium outline-none">
                  Your design, and a name
                </h2>
                <p className="wr-hint mt-1">{SETTLE_COPY.fromDesignHint}</p>
                {picker}
                <form
                  className="mt-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (ready) void begin();
                  }}
                >
                  <Field label={SETTLE_COPY.name} hint={SETTLE_COPY.nameHint} value={name} maxLength={SETTLE_LIMITS.name} onChange={(e) => setName(e.target.value)} required />
                  <TextArea label={SETTLE_COPY.words} hint={SETTLE_COPY.wordsHint} rows={3} value={words} maxLength={SETTLE_LIMITS.words} onChange={(e) => setWords(e.target.value)} />
                  {/* left empty by people; a form filler that fills everything fills this too */}
                  <div aria-hidden="true" style={{ position: "absolute", left: -9999, width: 1, height: 1, overflow: "hidden" }}>
                    <label>
                      Company
                      <input tabIndex={-1} autoComplete="off" value={company} onChange={(e) => setCompany(e.target.value)} />
                    </label>
                  </div>
                  <p role="status" className="sr-only">
                    {takenOut ? TAKEN_OUT : ""}
                  </p>
                  {takenOut ? (
                    <Notice tone="ask" title={false} className="mt-4">
                      <p className="m-0">{TAKEN_OUT}</p>
                      {nameStays !== null ? <p className="mb-0 mt-2">{nameStays ? <>The name will read: <strong>{nameStays}</strong></> : "Nothing of the name would be left."}</p> : null}
                      {wordsStay !== null ? <p className="mb-0 mt-2 whitespace-pre-line">{wordsStay ? <>The few words will read: <em>{wordsStay}</em></> : "Nothing of the few words would be left."}</p> : null}
                    </Notice>
                  ) : null}
                  <ButtonRow className="mt-6">
                    <Button type="submit" size="large" disabled={!ready}>
                      {!rested ? "Getting ready" : busy ? "Beginning" : SETTLE_COPY.begin}
                    </Button>
                  </ButtonRow>
                  {!sid ? <p className="wr-hint mt-1">Choose a design first.</p> : name.trim().length < SETTLE_LIMITS.nameMin ? <p className="wr-hint mt-1">Give it a name first.</p> : null}
                  <p className="wr-hint mt-1" role="status">
                    {rested ? "" : "I am getting this ready. The button opens in a few seconds."}
                  </p>
                  {trouble ? (
                    <p className="wr-error mt-2" role="alert">
                      {trouble}
                    </p>
                  ) : null}
                </form>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
