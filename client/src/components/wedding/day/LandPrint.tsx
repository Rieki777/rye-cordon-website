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
import { num } from "@/components/wedding/kit/num";
import { useWedding } from "@/components/wedding/store";
import { areaWords, landArea } from "@shared/wedding/geometry";
import { designTitle } from "@shared/wedding/terms";
import type { Compass, View } from "@shared/wedding/types";
import { LAND_PRINT } from "@shared/wedding/wordsCopy";
import { ScaleLine } from "./scale";
import { cap, plantsByLayer, scrub } from "./logic";

const WORD: Record<Compass, string> = { N: "north", NE: "northeast", E: "east", SE: "southeast", S: "south", SW: "southwest", W: "west", NW: "northwest" };


/** Content under a head (a table head) that is printed again at the top of each page the content runs onto. A string head is set as a small running head. */
export function RunHead({ head, children }: { head: ReactNode; children: ReactNode }) {
  return (
    <table className="wp-rh" role="presentation">
      <thead role="presentation">
        <tr role="presentation">
          <th role="presentation" className={typeof head === "string" ? "wp-rh-head wp-eyebrow" : "wp-rh-head wp-rh-plain"}>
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
  );
}

/** A sheet that can run over several pages. Its head is printed again at the top of each page after the first. One with nothing in it shows on screen and is left off the paper. */
export function RunSheet({ head, labelledBy, empty, open, children }: { head: string; labelledBy: string; empty?: boolean; /** on a phone, whether the whole sheet is shown (PrintPack) */ open?: boolean; children: ReactNode }) {
  return (
    <section data-open={open ? "" : undefined} className={empty ? "wp-part wp-sheet wp-part-empty" : "wp-part wp-sheet"} aria-labelledby={labelledBy}>
      <RunHead head={head}>{children}</RunHead>
    </section>
  );
}

/**
 * The land design's own numbers for its printed map: each plant (a patch or
 * a row of many is one plant here, as it is one line of the list) numbered
 * in the order the layers list prints them.
 */
export function landSpots(plan: View["plan"]): Record<string, number> {
  const out: Record<string, number> = {};
  let n = 1;
  for (const g of plantsByLayer(plan)) for (const r of g.rows) out[r.itemId] = n++;
  return out;
}

/** The plants of the design in the nine layers, with counts. One sheet. */
export function LayersSheet({ view, spots, open }: { view: View; spots?: Record<string, number>; open?: boolean }) {
  const { plan } = view;
  const layers = useMemo(() => plantsByLayer(plan), [plan]);
  const total = layers.reduce((n, g) => n + g.count, 0);
  const title = scrub(designTitle(plan));
  // plants from the open library ask for credit wherever they are listed
  const credit = plan.items.some((i) => i.plantId?.startsWith("pp-"));
  return (
    <RunSheet head={`${title} · ${LAND_PRINT.layers}`} labelledBy="wp-layers-h" empty={!layers.length} open={open}>
      <h2 id="wp-layers-h" className="wp-h1">
        {LAND_PRINT.layers}
      </h2>
      {layers.length ? (
        <>
          <p className="wp-plants-sum">
            {num(total)} {total === 1 ? "plant" : "plants"} in all
          </p>
          {layers.map((g) => (
            <div key={g.layer} className="wp-plantgroup" data-layer={g.layer}>
              <h3 className="wp-h2">
                {g.layer}. {g.name} · {num(g.count)} {g.count === 1 ? "plant" : "plants"}
              </h3>
              <ul className={spots ? "wp-plants" : "wp-plants wp-plants-plain"}>
                {g.rows.map((r) => (
                  <li key={r.itemId}>
                    {spots ? (
                      <b className="wp-plants-spot">
                        {spots[r.itemId] !== undefined ? <span className="sr-only">Spot </span> : null}
                        {spots[r.itemId] ?? ""}
                      </b>
                    ) : null}
                    <span className="wp-plants-what">{cap(r.name)}</span>
                    <span className="wp-plants-qty">
                      {num(r.qty)}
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
  const spots = useMemo(() => landSpots(plan), [plan]);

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
          <LandMap plan={plan} season="summer" years={0} spots={spots} ink ground={ground} label="The land in ink line from above, with its plants, water and buildings, each plant numbered as in the list" />
        </div>
        {/* the map's own arrow shows north, the head gives the area and the scale line the size */}
        {land.upIs !== "N" ? (
          <p className="wp-mapcap wp-mapcap-full">
            <b>Up is {WORD[land.upIs]}</b>
          </p>
        ) : null}
        <ScaleLine plan={plan} />
        <MapKey ink plan={plan} ground={ground} show={{ spots: false }} className="wp-key" />
      </section>

      <LayersSheet view={view} spots={spots} />
    </div>
  );
}
