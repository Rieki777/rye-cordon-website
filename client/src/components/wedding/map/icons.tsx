/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Small pictures made with the map's own brush, for use off the map: the
 * crown of one plant (a library card, a tree's own page), and a whole design
 * painted small from the few marks a library card carries. They are the
 * same paintings as the land itself, so a list of plants and the land they
 * grow on look like one piece of work.
 */

import { useMemo } from "react";
import { plantById } from "@shared/wedding/plants";
import type { Thumb } from "@shared/wedding/commons";
import type { Item, Layer, Plan, Season } from "@shared/wedding/types";
import LandMap from "./LandMap";
import { crown } from "./crowns";
import { layerGlyph } from "./glyphs";
import { LAYER_LEAF, rng } from "./palette";
import { CONIFER, leafFor } from "./plants";
import { useArt } from "./sprites";

export interface CrownIconProps {
  /** a plant from the library */
  plantId?: string;
  /** or only its layer, 1 to 9 */
  layer?: Layer;
  /** how wide the picture is on the page, in px */
  size?: number;
  season?: Season;
  /** how much of the picture the crown fills, 0 to 1: a young tree is drawn small in the same frame */
  fill?: number;
  /** a name for the crown's shape, so two pictures of one plant can differ or agree */
  seed?: string;
  className?: string;
}

/** One plant's crown, seen from above, as the map would paint it. Decorative: the name stands beside it in words. */
export function CrownIcon({ plantId, layer, size = 32, season = "summer", fill = 1, seed, className }: CrownIconProps) {
  const art = useArt(season, false, 0);
  const plant = plantById(plantId);
  const lay = (plant?.layer ?? layer ?? 2) as Layer;
  const leaf = plant?.colors.leaf ?? LAYER_LEAF[lay];
  const name = seed ?? `icon:${plantId ?? lay}`;
  const rnd = rng(name);
  const paint = rng(`${name}:paint`);
  const base = leafFor(leaf, plant?.evergreen ?? lay === 8, plant?.colors.autumn, false, season, paint);
  const r = 4.3 * Math.max(0.12, Math.min(1, fill));
  const blossom = plant?.colors.blossom && plant.colors.blossomSeason === season ? plant.colors.blossom : undefined;
  const fruit = plant?.colors.fruit && plant.colors.fruitSeason === season ? plant.colors.fruit : undefined;
  const body =
    lay <= 3
      ? crown({ cx: 5, cy: 5, r, u: 1, rnd, paint, season, ink: false, later: false, leaf: base, shrub: lay === 3, conifer: CONIFER.test(`${plant?.id ?? ""}`), blossom, fruit, art, plain: true, sapling: fill < 0.3 }, "c")
      : layerGlyph({ layer: lay, cx: 5, cy: 5, r, u: 1, ink: false, later: false, season, base, rnd, paint, seed: name, art, words: `${plant?.id ?? ""} ${plant?.name.toLowerCase() ?? ""}`, blossom, fruit });
  return (
    <svg viewBox="0 0 10 10" width={size} height={size} aria-hidden="true" focusable="false" className={className} style={{ flex: "none", pointerEvents: "none" }}>
      {body}
    </svg>
  );
}

/** A plan made from a library card's marks: enough for the map to paint the design small, in its own hand. */
export function planFromThumb(thumb: Thumb): Plan {
  const land = {
    mode: "have",
    widthM: thumb.w,
    depthM: thumb.d,
    hemisphere: "N",
    climate: thumb.climate ?? "temperate",
    upIs: "N",
    gate: thumb.gate ? { x: thumb.gate[0], y: thumb.gate[1] } : { x: thumb.w / 2, y: thumb.d },
    places: [],
    boundary: thumb.boundary && thumb.boundary.length >= 3 ? thumb.boundary.map(([x, y]) => ({ x, y })) : undefined,
  };
  const shell = { v: 1, id: "thumb", kind: "land", createdAt: "", updatedAt: "", couple: { seats: { a: { word: "", joined: true }, b: { word: "", joined: false } } }, notes: [], elders: { suggestions: [] }, settings: { showNames: false, speakers: ["a"], crowning: "each", familyDay: "", holidays: false } };
  if (thumb.items) {
    // the card carries the design itself, small: each thing is painted as what it is
    const items = thumb.items.map((t, i) => ({
      // (named as the shared page names them, so each thing is painted from the same seed and comes out the same picture)
      id: `p${i + 1}`,
      role: t.r,
      label: "",
      qty: t.q ?? 1,
      when: "day",
      gift: { open: false },
      touchedBy: "a",
      touchedAt: "",
      at: { x: t.x, y: t.y },
      ...(t.p ? { plantId: t.p } : t.c ? { custom: { name: "", crownM: t.c, heightM: 1 } } : {}),
      ...(t.l ? { layer: t.l } : {}),
      ...(t.s ? { style: t.s } : {}),
      ...(t.m ? { mix: t.m } : {}),
      ...(t.z ? { growing: "pot" } : {}),
      ...(t.g ? { grove: true } : {}),
      ...(t.to ? { row: { x: t.to[0], y: t.to[1] } } : {}),
      ...(t.a ? { area: { w: t.a[0], h: t.a[1] } } : {}),
      ...(t.path ? { path: t.path.map(([x, y]) => ({ x, y })) } : {}),
    }));
    return { ...shell, land: { ...land, boundarySoft: land.boundary && thumb.soft ? true : undefined }, items } as unknown as Plan;
  }
  const mk = (id: string, role: string, x: number, y: number, over: Partial<Item>): Item => ({ id, role, label: "", qty: 1, when: "day", gift: { open: false }, touchedBy: "a", touchedAt: "", at: { x, y }, ...over }) as Item;
  const items: Item[] = [];
  thumb.marks.forEach(([x, y, r, k], i) => {
    const wide = Math.max(0.6, r * 2);
    if (k <= 9) items.push(mk(`m${i}`, "layer-plant", x, y, { layer: k as Layer, custom: { name: "", crownM: wide, heightM: 1 } }));
    else if (k === 10) items.push(mk(`m${i}`, "pond", x, y, { area: { w: wide, h: wide * 0.82 } }));
    else if (k === 11) items.push(mk(`m${i}`, "house", x, y, { area: { w: wide, h: wide } }));
    else items.push(mk(`m${i}`, "garden", x, y, { area: { w: wide, h: wide * 0.78 } }));
  });
  thumb.lines.forEach((l, i) => {
    const path = l.pts.map(([x, y]) => ({ x, y }));
    if (path.length >= 2) items.push(mk(`l${i}`, l.k, path[0].x, path[0].y, { path }));
  });
  const boundary = thumb.boundary && thumb.boundary.length >= 3 ? thumb.boundary.map(([x, y]) => ({ x, y })) : undefined;
  return {
    v: 1,
    id: "thumb",
    kind: "land",
    createdAt: "",
    updatedAt: "",
    couple: { seats: { a: { word: "", joined: true }, b: { word: "", joined: false } } },
    land: { mode: "have", widthM: thumb.w, depthM: thumb.d, hemisphere: "N", climate: "temperate", upIs: "N", gate: { x: thumb.w / 2, y: thumb.d }, places: [], boundary, boundarySoft: boundary ? true : undefined },
    items,
    notes: [],
    elders: { suggestions: [] },
    settings: { showNames: false, speakers: ["a"], crowning: "each", familyDay: "", holidays: false },
  } as unknown as Plan;
}

/** A library card's picture: the design painted small by the map itself. No names, no taps, one fixed season. */
export function MapThumb({ thumb, season = "summer" }: { thumb: Thumb; season?: Season }) {
  const plan = useMemo(() => planFromThumb(thumb), [thumb]);
  // the marks carry each plant at the size it was shared at, so the picture is drawn fully grown
  // a card that carries the design itself is painted as its shared page first shows it, in summer at five years; an older card, from its marks, fully grown
  return thumb.items ? <LandMap plan={plan} season={season} years={5} callout={false} showGate={!!thumb.gate} ground={null} label="" /> : <LandMap plan={plan} season={season} years={150} callout={false} showGate={false} ground={null} label="" />;
}
