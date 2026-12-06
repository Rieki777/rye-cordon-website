/** @jsxRuntime automatic @jsxImportSource react */
/*
 * /space/settlement/new: begin a settlement (lane SETTLE). It is begun from
 * one of your designs: from a design's Settings (?from=<its page's short
 * name>), or here, choosing a design this phone knows or opening one with its
 * private link. A name, a few words, and then the two links, each said
 * plainly: the keepers' link to keep, the invitation link to send.
 */

import { useEffect, useMemo, useState } from "react";
import { Link, useSearch } from "wouter";
import { Button, ButtonRow, CanonPanel, Card, Eyebrow, Field, TextArea, useTitle } from "@/components/wedding/kit";
import { LinkBox } from "@/components/wedding/journey/parts";
import { settleApi, type Links } from "@/components/wedding/settlement/api";
import { DesignPicker } from "@/components/wedding/settlement/DesignPicker";
import { settleLink } from "@/components/wedding/settlement/KeeperTools";
import { rememberSettlement } from "@/components/wedding/settlement/memory";
import { SETTLEMENT_PANEL } from "@shared/wedding/canon";
import { SETTLE_LIMITS, type SettleView } from "@shared/wedding/settlement";
import { SETTLE_COPY } from "@shared/wedding/settlementCopy";
import "@/styles/wedding.css";

const SID = /^[A-Za-z0-9_-]{10}$/;
/** how long the form rests after it appears: longer than the server's own wait for a person */
export const SETTLE_REST_MS = 4000;

export default function SettlementNew() {
  useTitle("Begin a settlement · Space of Love");
  const search = useSearch();
  const from = useMemo(() => {
    const f = new URLSearchParams(search).get("from") ?? "";
    return SID.test(f) ? f : "";
  }, [search]);
  const [sid, setSid] = useState(from);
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

  return (
    <div className="wr min-h-screen pt-24 md:pt-28">
      <div className="mx-auto w-full max-w-[44rem] px-4 pb-16">
        <Link href="/space" className="wr-btn wr-btn-quiet -ml-3">
          Part of Space of Love
        </Link>
        <header className="mt-2">
          <Eyebrow>{SETTLE_COPY.eyebrow}</Eyebrow>
          <h1 className="wr-title">{made ? SETTLE_COPY.begun : SETTLE_COPY.newTitle}</h1>
          <p className="wr-lead">{made ? SETTLE_COPY.linksLead : SETTLE_COPY.newLead}</p>
        </header>

        {made ? (
          <Card className="mt-6" as="section" aria-label="The two links">
            <h2 className="m-0 text-[1.3rem] font-medium">{made.view.name}</h2>
            <LinkBox title={SETTLE_COPY.keeperLink} note={SETTLE_COPY.keeperNote} url={settleLink(made.links.keeper)} />
            <LinkBox title={SETTLE_COPY.inviteLink} note={SETTLE_COPY.inviteNote} url={settleLink(made.links.invite)} shareText={SETTLE_COPY.inviteShare} />
            <ButtonRow className="mt-5">
              <Button href={`/space/s?id=${encodeURIComponent(made.view.id)}&s=${encodeURIComponent(made.ssid)}`} size="large">
                {SETTLE_COPY.openSettlement}
              </Button>
            </ButtonRow>
          </Card>
        ) : (
          <>
            <CanonPanel panel={SETTLEMENT_PANEL} className="mt-4" />
            <Card className="mt-6" as="section" aria-labelledby="sn-form">
              <h2 id="sn-form" className="m-0 text-[1.3rem] font-medium">
                {SETTLE_COPY.newTitle}
              </h2>
              <p className="wr-hint mt-1">{SETTLE_COPY.fromDesignHint}</p>
              <DesignPicker value={sid} onChange={setSid} legend={SETTLE_COPY.fromDesign} prefer={from || null} />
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
                <ButtonRow className="mt-3">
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
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
