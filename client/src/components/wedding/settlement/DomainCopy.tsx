/** @jsxRuntime automatic @jsxImportSource react */
/*
 * One domain's copy, as its neighbors see it (lane SETTLE): the same view
 * the shared library's design page gives, from the same kind of copy. The
 * name it goes by here, the land's facts, the map (read only, with the
 * picture when its people sent it), the key, and the plants by layer: each
 * kind once with how many of it, and one press away where each one stands.
 */

import { useEffect, useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Card, Chip, cap } from "@/components/wedding/kit";
import { CrownIcon } from "@/components/wedding/map";
import LandMap from "@/components/wedding/map/LandMap";
import MapFrame from "@/components/wedding/map/MapFrame";
import MapKey from "@/components/wedding/map/MapKey";
import { planOfPublic, type PublicDesign } from "@shared/wedding/commons";
import { areaWords } from "@shared/wedding/geometry";
import type { DomainLine } from "@shared/wedding/settlement";
import { sentWords, SETTLE_COPY } from "@shared/wedding/settlementCopy";
import { LAYERS } from "@shared/wedding/types";
import { pictureOf, settleApi, type Asker } from "./api";
import { growingOn } from "./growing";

type Got = { state: "loading" } | { state: "gone" } | { state: "ok"; copy: PublicDesign };

export function DomainCopy({ settlementId, domain, who }: { settlementId: string; domain: DomainLine; who: Asker }) {
  const [got, setGot] = useState<Got>({ state: "loading" });
  const [ground, setGround] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    let url: string | null = null;
    setGot({ state: "loading" });
    void settleApi.copy(settlementId, domain.id, who).then(async (r) => {
      if (!alive) return;
      setGot(r.ok ? { state: "ok", copy: r.data } : { state: "gone" });
      if (r.ok && r.data.picture) {
        url = await pictureOf(settlementId, domain.id, who);
        if (alive) setGround(url);
      }
    });
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settlementId, domain.id, domain.sentAt, who.ssid, who.sid]);

  const copy = got.state === "ok" ? got.copy : null;
  const plan = useMemo(() => (copy ? planOfPublic(copy) : null), [copy]);
  const growing = useMemo(() => growingOn(plan?.items ?? []), [plan]);

  if (got.state === "loading") return <p role="status">One moment.</p>;
  if (!copy || !plan) return <p>This land is not here any more.</p>;
  const land = copy.land;
  const layers = LAYERS.filter((l) => growing.has(l.id));
  return (
    <div>
      <p className="wr-hint m-0">
        {SETTLE_COPY.lastSent} {sentWords(domain.sentAt)}
      </p>
      <div className="mt-2 flex flex-wrap gap-2" aria-label="About this land">
        <Chip>{`${land.climate} climate`}</Chip>
        {land.zone !== undefined ? <Chip>{`Hardiness zone ${land.zone}`}</Chip> : null}
        {land.ecoregion ? <Chip>{land.ecoregion}</Chip> : null}
        <Chip>{areaWords(copy.counts.areaM2)}</Chip>
        <Chip>{`${copy.counts.plants.toLocaleString("en-US")} ${copy.counts.plants === 1 ? "plant" : "plants"}`}</Chip>
      </div>
      <div className="mt-3 overflow-hidden rounded-2xl border border-[var(--wr-line)] bg-[var(--wr-card)]">
        <MapFrame plan={plan}>
          <LandMap plan={plan} season="summer" years={5} ground={ground} showLabels={copy.items.length <= 40} label={`${domain.goesBy}: their land seen from above, with ${copy.counts.plants} plants and the places on it`} />
        </MapFrame>
      </div>
      <MapKey plan={plan} ground={ground} show={{ spots: false }} className="mt-3" />
      <h3 className="mt-5 text-[1.15rem] font-medium">The plants, by layer</h3>
      {layers.length ? (
        <>
          <div className="mt-2 grid gap-3">
            {layers.map((l) => {
              const g = growing.get(l.id)!;
              return (
                <Card key={l.id} as="section" aria-label={`${l.name}, ${g.total}`}>
                  <h4 className="m-0 text-[1.05rem] font-semibold">
                    {l.name} <span className="wr-hint">({g.total.toLocaleString("en-US")})</span>
                  </h4>
                  <ul className="mb-0 mt-2 list-none p-0 text-[1rem]">
                    {g.kinds.map((k) => (
                      <li key={k.key} className="flex min-h-[42px] items-center gap-3 border-t border-dashed border-[var(--wr-line-strong)]">
                        <CrownIcon plantId={k.plantId} layer={l.id} size={30} />
                        <span className="min-w-0 flex-1">{cap(k.name)}</span>
                        <span className="font-medium">{k.n.toLocaleString("en-US")}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              );
            })}
          </div>
          <details className="wr-fold">
            <summary>
              Where each one stands
              <ChevronDown aria-hidden="true" />
            </summary>
            <div className="pb-4">
              {layers.map((l) => (
                <div key={l.id} className="mt-3 first:mt-1">
                  <h4 className="wr-label m-0">{l.name}</h4>
                  <ul className="mb-0 mt-1 list-none space-y-1 p-0 text-[1rem]">
                    {growing.get(l.id)!.placed.map(([name, n]) => (
                      <li key={name}>
                        {cap(name)}
                        {n > 1 ? `,\u00a0${n.toLocaleString("en-US")}` : ""}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </details>
        </>
      ) : (
        <p className="wr-hint">No plants on this land yet.</p>
      )}
    </div>
  );
}
