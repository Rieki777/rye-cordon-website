/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The settlements section on /space (lane SETTLE): what a settlement is, the ones this phone holds, and where to begin one.
 */

import { useEffect, useState } from "react";
import { Button, ButtonRow } from "@/components/wedding/kit";
import { SETTLE_COPY } from "@shared/wedding/settlementCopy";
import { settleApi } from "./api";
import { designsHere, noLongerIn, rememberSettlement, settlementsHere, type SettlementHere } from "./memory";

/* ---------------- /space ---------------- */

/** A settlement's own address, carrying the design that joined it from this phone, so it opens as that domain. */
export const settlementHref = (h: SettlementHere) => {
  const p = new URLSearchParams({ id: h.id });
  if (h.ssid) p.set("s", h.ssid);
  if (h.w) p.set("w", h.w);
  return `/space/s?${p.toString()}`;
};

export function SettlementOnSpace() {
  const [here, setHere] = useState<SettlementHere[]>([]);
  useEffect(() => {
    setHere(settlementsHere());
    // the server can tell, from each design's own session, which settlements a design on this phone is in
    let alive = true;
    void (async () => {
      const gone = new Set<string>();
      for (const d of designsHere().slice(0, 8)) {
        const r = await settleApi.mine(d.sid);
        if (!alive || !r.ok) continue;
        for (const s of r.data.settlements) {
          rememberSettlement({ ssid: "", id: s.id, name: s.name, kind: "member", w: d.sid });
          gone.delete(s.id);
        }
        // and the ones that design was in and is in no more: closed, or its land taken out
        for (const id of noLongerIn(d.sid, r.data.settlements.map((s) => s.id))) gone.add(id);
      }
      if (alive) setHere(settlementsHere().filter((h) => !gone.has(h.id)));
    })();
    return () => {
      alive = false;
    };
  }, []);
  return (
    <section aria-labelledby="space-settle" className="mt-8 rounded-2xl border border-[var(--wr-line)] bg-[var(--wr-card)] p-4">
      <h2 id="space-settle" className="m-0 text-[1.2rem] font-medium">
        {SETTLE_COPY.spaceTitle}
      </h2>
      <p className="mt-1 text-[1rem] text-[var(--wr-soft)]">{SETTLE_COPY.spaceLead}</p>
      {here.length ? (
        <>
          <h3 className="wr-label mt-3">{SETTLE_COPY.yourSettlements}</h3>
          <ul className="m-0 mt-1 flex list-none flex-col gap-2 p-0">
            {here.map((h) => (
              <li key={h.id}>
                <Button variant="outline" sentence href={settlementHref(h)}>
                  {h.kind === "invite" && !h.w ? SETTLE_COPY.invitation(h.name) : h.name}
                </Button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <ButtonRow className="mt-3">
        <Button href="/space/settlement/new" variant="outline">
          {SETTLE_COPY.newTitle}
        </Button>
        <Button href="/space/library?tab=settlements" variant="quiet">
          Listed settlements
        </Button>
      </ButtonRow>
    </section>
  );
}

export default SettlementOnSpace;
