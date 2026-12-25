/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The settlements card in a design's Settings (lane SETTLE): begin one, open the ones this design is in, and join one
 * whose invitation was opened on this phone.
 */

import { useEffect, useState } from "react";
import { Button, ButtonRow, Card } from "@/components/wedding/kit";
import { useWedding } from "@/components/wedding/store";
import { designTitle } from "@shared/wedding/terms";
import { SETTLE_COPY } from "@shared/wedding/settlementCopy";
import { settleApi } from "./api";
import { settlementsHere, type SettlementHere } from "./memory";

/* ---------------- a design's Settings ---------------- */

const SID = /^\/w\/([A-Za-z0-9_-]{10})$/;

/** The settlements card in a design's Settings: partners only, never on the sample. */
export function SettlementCard() {
  const { view, sample, base } = useWedding();
  const sid = SID.exec(base)?.[1] ?? "";
  const [mine, setMine] = useState<{ id: string; name: string; count: number }[] | null>(null);
  const [here, setHere] = useState<SettlementHere[]>([]);
  const title = designTitle(view.plan);
  const partner = view.role === "partner";
  useEffect(() => {
    if (sample || !partner || !sid) return;
    // this design is in "Your designs on this device" already (RememberHere), so an invitation opened here offers it
    setHere(settlementsHere());
    let alive = true;
    void settleApi.mine(sid).then((r) => {
      if (alive && r.ok) setMine(r.data.settlements);
    });
    return () => {
      alive = false;
    };
  }, [sample, partner, sid]);
  if (sample || !partner || !sid) return null;
  const inIds = new Set((mine ?? []).map((m) => m.id));
  // (an invitation this very design has used already is no invitation: it is in, or its land was taken out)
  const waiting = here.filter((h) => h.kind === "invite" && h.w !== sid && !inIds.has(h.id));
  const kept = here.filter((h) => h.kind === "keeper" && !inIds.has(h.id));
  return (
    <Card className="mt-4" as="section" aria-labelledby="settle-card">
      <h2 id="settle-card" className="m-0 text-[1.3rem] font-medium">
        {SETTLE_COPY.cardTitle}
      </h2>
      <p className="m-0 mt-1">{SETTLE_COPY.cardLead}</p>
      {mine && mine.length ? (
        <>
          <h3 className="wr-label mt-3">{SETTLE_COPY.thisDesignIn}</h3>
          <ul className="m-0 mt-1 flex list-none flex-col gap-2 p-0">
            {mine.map((m) => (
              <li key={m.id}>
                <Button variant="outline" sentence href={`/space/s?id=${encodeURIComponent(m.id)}&w=${encodeURIComponent(sid)}`}>
                  {`${m.name} (${m.count} ${m.count === 1 ? "domain" : "domains"})`}
                </Button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {waiting.length || kept.length ? (
        <>
          <h3 className="wr-label mt-3">{waiting.length ? SETTLE_COPY.invitesHere : SETTLE_COPY.yourSettlements}</h3>
          <ul className="m-0 mt-1 flex list-none flex-col gap-2 p-0">
            {[...waiting, ...kept].map((h) => (
              <li key={h.id}>
                <Button variant="outline" sentence href={`/space/s?id=${encodeURIComponent(h.id)}${h.ssid ? `&s=${encodeURIComponent(h.ssid)}` : ""}&w=${encodeURIComponent(h.kind === "invite" ? sid : (h.w ?? sid))}`}>
                  {h.kind === "invite" ? `${SETTLE_COPY.joinTitle}: ${h.name}` : h.name}
                </Button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <ButtonRow className="mt-3">
        <Button variant="outline" href={`/space/settlement/new?from=${encodeURIComponent(sid)}`}>
          {SETTLE_COPY.newTitle}
        </Button>
      </ButtonRow>
    </Card>
  );
}

export default SettlementCard;
