/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Plants and the sky: an optional care card under the days after. A story of
 * the books names plants of the Sun and the Moon, and an old English herbal
 * (Culpeper, 1653) gives the others to the Sun, the Moon and the planets. The
 * card shows them body by body with the ones in this design. It is told as an
 * old belief, with whose word it is, and never as a claim.
 * What the books say about plants and the sky is in the panel under it, with
 * its own pages. It stores nothing and counts nothing.
 */

import { CanonPanel } from "@/components/wedding/kit";
import { useWedding } from "@/components/wedding/store";
import { RULING_PANEL } from "@shared/wedding/canon";
import { RULING } from "@shared/wedding/copy";
import { RULING_SOURCE, RULING_STORY } from "@shared/wedding/plants";
import { RULING_BODIES } from "@shared/wedding/ruling";
import { Fold } from "./Fold";
import { ruledPlants, type RuledPlant } from "./helpers";

/** The kinds of plant and how many of each: a whole land has dozens of labels, and this card is only about the kinds. */
function kinds(list: RuledPlant[]): string {
  const n = new Map<string, number>();
  for (const r of list) n.set(r.as, (n.get(r.as) ?? 0) + r.qty);
  return Array.from(n, ([name, qty]) => (qty > 1 ? `${name} (${qty.toLocaleString("en-US")})` : name)).join(", ");
}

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
            <p className="m-0 font-medium">{b.name}</p>
            <p className="m-0 mt-1">
              <span className="wr-label">{RULING.namedHead} </span>
              {b.plants.map((p) => p.name).join(", ")}
            </p>
            <p className="m-0 mt-1">
              <span className="wr-label">{RULING.yoursHead} </span>
              {mine[b.id].length ? kinds(mine[b.id]) : RULING.none}
            </p>
          </li>
        ))}
      </ul>
      <p className="wr-hint m-0">{`From ${RULING_STORY}, and ${RULING_SOURCE}.`}</p>
      <CanonPanel panel={RULING_PANEL} />
    </Fold>
  );
}
