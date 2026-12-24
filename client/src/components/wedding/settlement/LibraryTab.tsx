/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The "Settlements" tab of the shared library (lane SETTLE): listed ones
 * only, each with its name and its map, no names of the people.
 */

import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { Button, ButtonRow } from "@/components/wedding/kit";
import { SETTLE_COPY } from "@shared/wedding/settlementCopy";
import { publicSettlements, type SettlementList } from "./api";
import { publicMapDomains, SettlementMap } from "./SettlementMap";

/* ---------------- the library's tab ---------------- */

export function SettlementsTab() {
  const [page, setPage] = useState(1);
  const [got, setGot] = useState<{ state: "loading" } | { state: "offline" } | { state: "ok"; list: SettlementList }>({ state: "loading" });
  const top = useRef<HTMLHeadingElement>(null);
  // the fifth tab sits past the edge of a phone: bring it into the row's view when it is the one open
  useEffect(() => {
    document.getElementById("lib-tab-settlements")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, []);
  useEffect(() => {
    let alive = true;
    setGot({ state: "loading" });
    void publicSettlements.list(page).then((r) => {
      if (alive) setGot(r.ok ? { state: "ok", list: r.data } : { state: "offline" });
    });
    return () => {
      alive = false;
    };
  }, [page]);
  return (
    <div>
      <p className="mt-3 text-[1.02rem] text-[var(--wr-soft)]">{SETTLE_COPY.libLead}</p>
      <h2 ref={top} tabIndex={-1} className="mt-6 text-[1.2rem] font-medium outline-none" aria-live="polite">
        {got.state === "ok" ? (got.list.total === 0 ? SETTLE_COPY.libNone : `${got.list.total} listed ${got.list.total === 1 ? "settlement" : "settlements"}`) : got.state === "loading" ? "Looking" : "The library is out of reach"}
      </h2>
      {got.state === "ok" && got.list.total === 0 ? <p className="mt-2 text-[1.02rem]">A settlement is private until its keepers list it. You can begin one from any of your designs.</p> : null}
      {got.state === "ok" && got.list.settlements.length ? (
        <ul className="mt-3 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2">
          {got.list.settlements.map((s) => (
            <li key={s.pid}>
              <Link href={`/space/s/${s.pid}`} className="block min-h-[44px] overflow-hidden rounded-2xl border-[1.5px] border-[var(--wr-line-strong)] bg-[var(--wr-card)] text-[var(--wr-ink)] no-underline hover:border-[var(--wr-forest)]">
                <div className="pointer-events-none border-b border-[var(--wr-line)]">
                  <SettlementMap still domains={publicMapDomains(s)} common={s.common} label="" />
                </div>
                <div className="p-4">
                  <h3 className="m-0 text-[1.15rem] font-semibold leading-snug">{s.name}</h3>
                  <p className="mt-1 text-[0.98rem] text-[var(--wr-soft)]">{SETTLE_COPY.libCount(s.domains.length, s.count)}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {got.state === "ok" && got.list.pages > 1 ? (
        <nav aria-label="Pages of listed settlements" className="mt-5">
          <ButtonRow>
            <Button variant="outline" disabled={page <= 1} onClick={() => (setPage(page - 1), top.current?.focus())}>
              Newer settlements
            </Button>
            <span className="wr-hint self-center">
              Page {got.list.page} of {got.list.pages}
            </span>
            <Button variant="outline" disabled={page >= got.list.pages} onClick={() => (setPage(page + 1), top.current?.focus())}>
              Older settlements
            </Button>
          </ButtonRow>
        </nav>
      ) : null}
    </div>
  );
}
