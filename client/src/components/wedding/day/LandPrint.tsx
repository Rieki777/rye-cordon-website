/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The printed page of a land design: its name, the map in ink with its key,
 * how big the land is, and every plant grouped by the nine layers with
 * counts. Nothing here speaks of a wedding, and nothing else is on the paper:
 * no speech, no stakes, no cards, no eve list. A design that has called a
 * planting day prints the same layers sheet as one part of its pack
 * (LayersSheet), beside the planting day's own map, plant list and cards.
 */

import { useMemo, type ReactNode } from "react";
import LandMap from "@/components/wedding/map/LandMap";
import MapKey from "@/components/wedding/map/MapKey";
import { useWedding } from "@/components/wedding/store";
import { areaWords, landArea } from "@shared/wedding/geometry";
import { designTitle } from "@shared/wedding/terms";
import type { Compass, View } from "@shared/wedding/types";
import { LAND_PRINT } from "@shared/wedding/wordsCopy";
import { ScaleLine } from "./scale";
import { plantsByLayer, scrub } from "./logic";

const WORD: Record<Compass, string> = { N: "north", NE: "northeast", E: "east", SE: "southeast", S: "south", SW: "southwest", W: "west", NW: "northwest" };


/** A sheet that can run over several pages. Its head (a table head) is printed again at the top of each page after the first. */
export function RunSheet({ head, labelledBy, children }: { head: string; labelledBy: string; children: ReactNode }) {
  return (
    <section className="wp-part wp-sheet" aria-labelledby={labelledBy}>
      <table className="wp-rh" role="presentation">
        <thead role="presentation">
          <tr role="presentation">
            <th role="presentation" className="wp-rh-head wp-eyebrow">
              {head}
            </th>
          </tr>
        </thead>
        <tbody role="presentation">
          <tr role="presentation">
            <td role="presentation">{children}</td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}

/** The plants of the design in the nine layers, with counts. One sheet. */
export function LayersSheet({ view }: { view: View }) {
  const { plan } = view;
  const layers = useMemo(() => plantsByLayer(plan), [plan]);
  const total = layers.reduce((n, g) => n + g.count, 0);
  const title = scrub(designTitle(plan));
  // plants from the open library ask for credit wherever they are listed
  const credit = plan.items.some((i) => i.plantId?.startsWith("pp-"));
  return (
    <RunSheet head={`${title} · ${LAND_PRINT.layers}`} labelledBy="wp-layers-h">
      <h2 id="wp-layers-h" className="wp-h1">
        {LAND_PRINT.layers}
      </h2>
      {layers.length ? (
        <>
          <p className="wp-plants-sum">
            {total} {total === 1 ? "plant" : "plants"} in all
          </p>
          {layers.map((g) => (
            <div key={g.layer} className="wp-plantgroup" data-layer={g.layer}>
              <h3 className="wp-h2">
                {g.layer}. {g.name} · {g.count} {g.count === 1 ? "plant" : "plants"}
              </h3>
              <ul className="wp-plants wp-plants-plain">
                {g.rows.map((r) => (
                  <li key={r.itemId}>
                    <span className="wp-plants-what">{r.name}</span>
                    <span className="wp-plants-qty">
                      {r.qty}
                      <span className="sr-only"> {r.qty === 1 ? "plant" : "plants"}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {credit ? <p className="wp-mapcap">Some plant data from Permapeople.org, CC BY-SA 4.0</p> : null}
        </>
      ) : (
        <p>{LAND_PRINT.none}</p>
      )}
    </RunSheet>
  );
}

export default function LandPrint({ view }: { view: View }) {
  const { ground } = useWedding();
  const { plan } = view;
  const { land } = plan;
  const title = scrub(designTitle(plan));

  return (
    <div className="wp-pack">
      <section className="wp-part wp-sheet" aria-labelledby="wp-land-h">
        <header className="wp-head">
          <h2 id="wp-land-h" className="wp-h1">
            {title}
          </h2>
          <p className="wp-when">{areaWords(landArea(land))}</p>
        </header>
        <div className="wp-mapbox wp-mapbox-full">
          <LandMap plan={plan} season="summer" years={0} ink ground={ground} label="The land in ink line from above, with its plants, water and buildings" />
        </div>
        <p className="wp-mapcap wp-mapcap-full">
          <b>{land.upIs === "N" ? "N ↑" : `Up is ${WORD[land.upIs]}`}</b> · The land is {areaWords(landArea(land))}
        </p>
        <ScaleLine plan={plan} />
        <MapKey ink plan={plan} ground={ground} show={{ spots: false }} className="wp-key" />
      </section>

      <LayersSheet view={view} />
    </div>
  );
}
