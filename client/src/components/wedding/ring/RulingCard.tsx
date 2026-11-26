/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The ruling bodies of plants: an optional care card under the days after.
 * The books list which plants belong to the Sun, the Moon, Venus, Mars and
 * Mercury. This card says so, as the books' teaching and never as our own
 * claim, and names the plants in this design that the books name. It stores
 * nothing and counts nothing.
 */

import { CanonPanel } from "@/components/wedding/kit";
import { useWedding } from "@/components/wedding/store";
import { RULING_BODIES, RULING_PANEL } from "@shared/wedding/canon";
import { RULING } from "@shared/wedding/copy";
import { Fold, From } from "./Fold";
import { ruledPlants } from "./helpers";

export function RulingCard({ open }: { open?: boolean } = {}) {
  const { view } = useWedding();
  const mine = ruledPlants(view.plan.items);
  const any = RULING_BODIES.some((b) => mine[b.id].length > 0);
  return (
    <Fold title={RULING.title} chip={RULING.chip} startOpen={open}>
      <p className="m-0">{RULING.text}</p>
      <p className="m-0 font-medium">{RULING.care}</p>
      {any ? null : <p className="wr-hint m-0">{RULING.anyNone}</p>}
      <ul aria-label={RULING.title} className="m-0 flex list-none flex-col gap-2 p-0">
        {RULING_BODIES.map((b) => (
          <li key={b.id} data-body={b.id} className="rounded-lg border p-3" style={{ borderColor: "var(--wr-line-strong)", background: "var(--wr-card)" }}>
            <p className="m-0 font-medium">
              {b.name}
              <span className="wr-hint">{`, ${b.gives}`}</span>
            </p>
            <p className="m-0 mt-1">
              <span className="wr-label">{RULING.namedHead} </span>
              {b.plants.map((p) => p.name).join(", ")}
            </p>
            <p className="m-0 mt-1">
              <span className="wr-label">{RULING.yoursHead} </span>
              {mine[b.id].length
                ? mine[b.id]
                    .map((r) => `${r.name}${r.qty > 1 ? ` (${r.qty})` : ""}`)
                    .join(", ")
                : RULING.none}
            </p>
          </li>
        ))}
      </ul>
      <From lines={RULING.source} />
      <CanonPanel panel={RULING_PANEL} />
    </Fold>
  );
}
