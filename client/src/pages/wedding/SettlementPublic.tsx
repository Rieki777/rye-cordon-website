/** @jsxRuntime automatic @jsxImportSource react */
/*
 * /space/s/:id: a settlement its keepers chose to list in the shared library
 * (lane SETTLE). Its name and its map only: the lands drawn small around the
 * common clearing, with no names, and only those whose people said yes. No
 * taps into anyone's land. A way to tell Rye something is wrong.
 */

import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "wouter";
import { Button, ButtonRow, CanonPanel, Card, Eyebrow, Notice, TextArea, useTitle } from "@/components/wedding/kit";
import { publicSettlements } from "@/components/wedding/settlement/api";
import { publicMapDomains, SettlementMap } from "@/components/wedding/settlement/SettlementMap";
import { SETTLEMENT_PANEL } from "@shared/wedding/canon";
import { SETTLE_LIMITS, SETTLE_PUBLIC_ID, type PublicSettlement } from "@shared/wedding/settlement";
import { SETTLE_COPY } from "@shared/wedding/settlementCopy";
import "@/styles/wedding.css";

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
    <div className="wr min-h-screen pt-24 md:pt-28">
      <div className="mx-auto w-full max-w-[52rem] px-4 pb-16">
        <Link href="/space/library?tab=settlements" className="wr-btn wr-btn-quiet -ml-3">
          The shared library
        </Link>
        {got.state === "loading" ? (
          <div role="status">
            <Eyebrow>{SETTLE_COPY.publicEyebrow}</Eyebrow>
            <h1 className="wr-title">One moment</h1>
          </div>
        ) : got.state !== "ok" ? (
          <>
            <Eyebrow>{SETTLE_COPY.eyebrow}</Eyebrow>
            <h1 className="wr-title">{got.state === "offline" ? "I could not reach the library" : "This settlement is not listed"}</h1>
            <p className="wr-lead">{got.state === "offline" ? SETTLE_COPY.offlineLead : "Its keepers may have taken it out of the library, or the address may be wrong. A listing is always a choice, and it can be taken back."}</p>
            <ButtonRow className="mt-6">
              <Button href="/space/library?tab=settlements">Look in the shared library</Button>
            </ButtonRow>
          </>
        ) : (
          <>
            <header className="mt-2">
              <Eyebrow>{SETTLE_COPY.publicEyebrow}</Eyebrow>
              <h1 className="wr-title">{got.s.name}</h1>
              <p className="wr-lead">{SETTLE_COPY.publicLead}</p>
              <p className="wr-hint mt-1">{SETTLE_COPY.libCount(got.s.domains.length, got.s.count)}</p>
              <CanonPanel panel={SETTLEMENT_PANEL} className="mt-4" />
            </header>
            <section aria-labelledby="sp-map" className="mt-8">
              <h2 id="sp-map" className="m-0 text-[1.4rem] font-medium">
                {SETTLE_COPY.mapTitle}
              </h2>
              <p className="wr-hint mt-1">A picture of neighbors, not a survey: each land keeps its own shape, drawn at a size that lets everyone be seen.</p>
              <div className="mt-3">
                <SettlementMap domains={domains} common={got.s.common} label={`${got.s.name}: a painted map of ${domains.length} ${domains.length === 1 ? "land" : "lands"} around the common clearing`} />
              </div>
            </section>
            <section aria-label="Report" className="mt-10">
              <ButtonRow>
                <Button variant="quiet" onClick={() => setReporting((v) => !v)} aria-expanded={reporting}>
                  {SETTLE_COPY.report}
                </Button>
              </ButtonRow>
              {reporting ? (
                <Card className="mt-3">
                  {reported === "sent" ? (
                    <Notice tone="good" title="Thank you">
                      <p className="m-0">{SETTLE_COPY.reportThanks}</p>
                    </Notice>
                  ) : (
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
                      {reported === "failed" ? <p className="wr-error mt-2">That did not go through. Try again in a moment.</p> : null}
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
        )}
      </div>
    </div>
  );
}
