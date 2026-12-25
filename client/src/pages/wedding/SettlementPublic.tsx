/** @jsxRuntime automatic @jsxImportSource react */
/*
 * /space/s/:id: a settlement its keepers chose to list in the shared library
 * (lane SETTLE). Its name and its map only: the lands drawn small around the
 * common clearing, with no names, and only those whose people said yes. No
 * taps into anyone's land. Then a way to dream one of your own, and a way to
 * tell Rye something is wrong.
 */

import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "wouter";
import { Button, ButtonRow, CanonPanel, Card, Notice, TextArea, useTitle } from "@/components/wedding/kit";
import { publicSettlements } from "@/components/wedding/settlement/api";
import { publicMapDomains, SettlementMap } from "@/components/wedding/settlement/SettlementMap";
import { SETTLEMENT_PANEL } from "@shared/wedding/canon";
import { SETTLE_LIMITS, SETTLE_PUBLIC_ID, type PublicSettlement } from "@shared/wedding/settlement";
import { SETTLE_COPY } from "@shared/wedding/settlementCopy";
import "@/styles/journal.css";
import "@/styles/wedding.css";

/** How many domains there are, and how many chose to be drawn, said whole: the library's cards have room only for "3 domains, 2 drawn". */
function countWords(drawn: number, all: number): string {
  if (all === 1) return drawn ? "1 domain. Its land is drawn here." : "1 domain. It has not chosen to show its land here yet.";
  if (!drawn) return `${all} domains. None has chosen to show its land here yet.`;
  if (drawn === all) return `${all} domains. All their lands are drawn here.`;
  return `${all} domains. ${drawn} chose to show ${drawn === 1 ? "its land" : "their lands"} here.`;
}

type Got = { state: "loading" } | { state: "gone" } | { state: "offline" } | { state: "ok"; s: PublicSettlement };

export default function SettlementPublic() {
  const { id = "" } = useParams<{ id: string }>();
  const [got, setGot] = useState<Got>({ state: "loading" });
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState("");
  const [reported, setReported] = useState<"" | "sending" | "sent" | "failed">("");
  useTitle(got.state === "ok" ? `${got.s.name} · A settlement · Space of Love` : "A settlement · Space of Love");

  useEffect(() => {
    let alive = true;
    if (!SETTLE_PUBLIC_ID.test(id)) {
      setGot({ state: "gone" });
      return;
    }
    void publicSettlements.one(id).then((r) => {
      if (alive) setGot(r.ok ? { state: "ok", s: r.data } : { state: r.status === 404 ? "gone" : "offline" });
    });
    return () => {
      alive = false;
    };
  }, [id]);

  const domains = useMemo(() => (got.state === "ok" ? publicMapDomains(got.s) : []), [got]);

  return (
    <div className="mpe wr wr-door sd sd-lib">
      <div className="sd-dawn" aria-hidden="true">
        <picture>
          <source media="(min-width: 768px)" srcSet="/images/paintings/golden-full.avif" type="image/avif" />
          <source media="(min-width: 768px)" srcSet="/images/paintings/golden-full.webp" type="image/webp" />
          <source srcSet="/images/paintings/golden-mobile.avif" type="image/avif" />
          <img src="/images/paintings/golden-mobile.webp" alt="" width={720} height={2747} decoding="async" />
        </picture>
      </div>
      <div className="ex-wrap sd-page sd-settled">
        <header className="ex-card sd-title" role={got.state === "loading" ? "status" : undefined}>
          <span className="jr-tape" aria-hidden="true" />
          <p className="jr-eyebrow">
            <Link href="/space/library?tab=settlements" className="sd-up">
              The shared library
            </Link>
          </p>
          <h1 className="mpe-display sd-h1">
            {got.state === "loading" ? "One moment" : got.state === "offline" ? "I could not reach the library" : got.state === "gone" ? "This settlement is not listed" : got.s.name}
          </h1>
          {got.state === "ok" ? (
            <>
              <p className="sd-text">A settlement is a few households whose land designs, their domains, lie side by side around a common clearing. This one is listed by its keepers.</p>
              <p className="sd-text">{SETTLE_COPY.publicLead}</p>
              <p className="sd-text sd-ink">{countWords(got.s.domains.length, got.s.count)}</p>
            </>
          ) : got.state === "loading" ? null : (
            <>
              <p className="sd-text">{got.state === "offline" ? SETTLE_COPY.offlineLead : "Its keepers may have taken it out of the library, or the address may be wrong. A listing is always a choice, and it can be taken back."}</p>
              <ButtonRow className="mt-6">
                <Button href="/space/library?tab=settlements">Look in the shared library</Button>
              </ButtonRow>
            </>
          )}
        </header>

        {got.state === "ok" ? (
          <>
            <section aria-labelledby="sp-map">
              <h2 id="sp-map" className="mpe-display jr-h2">
                {SETTLE_COPY.mapTitle}
              </h2>
              <p className="sd-sub">A picture of neighbors, not a survey: each land keeps its own shape, drawn at a size that lets everyone be seen.</p>
              <div className="sd-map">
                <SettlementMap domains={domains} common={got.s.common} label={`${got.s.name}: a painted map of ${domains.length} ${domains.length === 1 ? "land" : "lands"} around the common clearing`} />
              </div>
              <CanonPanel panel={SETTLEMENT_PANEL} className="mt-6" />
            </section>

            <section aria-labelledby="sp-yours" className="ex-card sd-began">
              <h2 id="sp-yours" className="mpe-display jr-h2">
                Dream one with your friends
              </h2>
              <p>It begins with one design. Draw your land, then bring it beside your neighbors' around a clearing of your own.</p>
              <ButtonRow className="mt-6">
                <Button href="/w/new?way=land">Design a piece of land</Button>
                <Button href="/space#space-settle" variant="quiet">
                  How a settlement works
                </Button>
              </ButtonRow>
            </section>

            <section aria-label="Report">
              <Button variant="quiet" onClick={() => setReporting((v) => !v)} aria-expanded={reporting}>
                {SETTLE_COPY.report}
              </Button>
              {reporting ? (
                <Card className="mt-3">
                  {/* here from the start, so a screen reader hears the thanks arrive */}
                  <div role="status">
                    {reported === "sent" ? (
                      <Notice tone="good" title="Thank you">
                        <p className="m-0">{SETTLE_COPY.reportThanks}</p>
                      </Notice>
                    ) : null}
                  </div>
                  {reported === "sent" ? null : (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!reason.trim()) return;
                        setReported("sending");
                        const r = await publicSettlements.report(id, reason.trim());
                        setReported(r.ok ? "sent" : "failed");
                      }}
                    >
                      <TextArea label={SETTLE_COPY.reportLabel} hint={SETTLE_COPY.reportHint} value={reason} maxLength={SETTLE_LIMITS.report} rows={3} onChange={(e) => setReason(e.target.value)} />
                      {reported === "failed" ? (
                        <p className="wr-error mt-2" role="alert">
                          That did not go through. Try again in a moment.
                        </p>
                      ) : null}
                      <ButtonRow className="mt-2">
                        <Button type="submit" variant="outline" disabled={!reason.trim() || reported === "sending"}>
                          {reported === "sending" ? "Sending" : SETTLE_COPY.reportSend}
                        </Button>
                      </ButtonRow>
                    </form>
                  )}
                </Card>
              ) : null}
            </section>
          </>
        ) : null}
      </div>
    </div>
  );
}
