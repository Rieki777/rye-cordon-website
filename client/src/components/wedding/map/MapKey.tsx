/** @jsxRuntime automatic @jsxImportSource react */
/*
 * MapKey: a small legend for under a map. It says what the marks mean and,
 * when asked, what the numbers, glows, dots and pins mean. Every swatch is
 * drawn by the same code that draws the map, so the key and the land are
 * painted by one hand: the same crowns, the same water, the same roofs.
 */

import { createContext, useContext, type ReactNode } from "react";
import { DEFAULT_BUILDING_LOOK, DEFAULT_GARDEN_STYLE, LAYERS, type BuildingLook, type GardenStyle, type Item, type ItemRole, type Layer, type Plan } from "@shared/wedding/types";
import { crown } from "./crowns";
import { layerGlyph } from "./glyphs";
import { LineMarks } from "./lines";
import { keyFacts, type Foot } from "./model";
import { Garden, Gate, PlaceSymbol, Pond, ZonePatch } from "./places";
import { HealingWhole } from "./shapes";
import { HEALING_SOFT } from "@shared/wedding/healing";
import { GrovePatch, TroddenRound } from "./grove";
import { GROVE } from "@shared/wedding/copy";
import { BARK, CREAM, GOLD, GOLD_LIGHT, INK, LAYER_LEAF, RIVER, SEPIA, SUGGEST, rng } from "./palette";
import { useArt } from "./sprites";

export interface MapKeyProps {
  /** which extra marks the map above uses */
  show?: { spots?: boolean; claims?: boolean; planted?: boolean; later?: boolean; pins?: boolean; layers?: Layer[]; lines?: ItemRole[]; places?: ItemRole[]; boundary?: boolean; picture?: boolean; gardens?: GardenStyle[]; looks?: BuildingLook[]; familyGrove?: boolean; gate?: boolean };
  /** the plan the map draws: the key then lists the layers, lines, places, property line and picture it really holds */
  plan?: Pick<Plan, "items" | "land">;
  /** the picture address the map was given (the picture is listed only when the plan also has one) */
  ground?: string | null;
  /** lane 4: the key is read by the partners themselves (their design stage), and may tell a healing whole in their own words; anywhere else it is told softly (R-18) */
  forPartners?: boolean;
  /** print version: ink only */
  ink?: boolean;
  className?: string;
}

function Swatch({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 18" width="32" height="24" aria-hidden="true" className="wr-key-swatch">
      {children}
    </svg>
  );
}

/** A garden is named by how it is grown. With no plan to read, the key shows the default: a mixed polyculture. */
const GARDEN_TEXT: Record<GardenStyle, string> = {
  polyculture: "A mixed polyculture: many plants grown together",
  "young-forest": "A young forest garden",
  rows: "A garden in rows",
};
/** A home is named by its look. With no plan to read, the key shows the default: a ceramic dome. */
const LOOK_TEXT: Record<BuildingLook, string> = {
  "ceramic-dome": "A ceramic dome home",
  earthship: "An earthship, banked with earth, glass to the sun",
  "cob-round": "A round cob house with a living roof",
  bamboo: "A bamboo pavilion",
  "dome-cluster": "A cluster of linked domes",
  timber: "A timber roundhouse",
  pitched: "A house with a pitched roof",
};
const LINE_TEXT: Record<string, string> = { creek: "A creek", swale: "A swale, with its bank on one side", path: "A path" };
const PLACE_TEXT: Record<string, string> = {
  well: "A spring or well",
  tank: "A water tank",
  greywater: "A reed bed for greywater, the used water from sinks and showers",
  blackwater: "A compost toilet or septic",
  compost: "Compost",
  habitat: "A home for wild neighbors",
  building: "A building",
  zone: "A named area",
};
/** A plant each layer's swatch stands for, so the key shows the painting a map would most likely use. */
const LAYER_WORDS: Record<Layer, string> = { 1: "", 2: "", 3: "", 4: "comfrey", 5: "clover", 6: "carrot", 7: "grape", 8: "shiitake", 9: "lily" };

/** A stand-in item, so a key swatch can use the same drawing code as the map. */
function sample(role: ItemRole, over: Partial<Item> = {}): Item {
  return { id: `key-${role}`, role, label: "", qty: 1, when: "day", gift: { open: false }, touchedBy: "a", touchedAt: "", ...over };
}
const foot = (id: string, shape: Foot["shape"], cx: number, cy: number, rx: number, ry: number): Foot => ({ id, shape, cx, cy, rx, ry, angle: 0, first: { x: cx, y: cy }, crown: 0, kind: "place" });

/**
 * The healing whole's key line in the partners' own words, given by the partners' design stage (R-18). The key holds
 * none of their words itself, so a public page that draws it never downloads them; with none given it is the soft line.
 */
export const PartnerHealingKey = createContext<string | null>(null);

export default function MapKey({ show = {}, ink = false, className, plan, ground, forPartners = false }: MapKeyProps) {
  const partnerKey = useContext(PartnerHealingKey);
  const facts = plan ? keyFacts(plan, ground) : undefined;
  const layers = show.layers ?? facts?.layers ?? [];
  const lines = show.lines ?? facts?.lines ?? [];
  const places = show.places ?? facts?.places ?? [];
  const boundary = show.boundary ?? facts?.boundary ?? false;
  const picture = show.picture ?? facts?.picture ?? false;
  const gardens = show.gardens ?? facts?.gardens ?? [DEFAULT_GARDEN_STYLE];
  const looks = show.looks ?? facts?.looks ?? [DEFAULT_BUILDING_LOOK];
  const { spots = true, claims = false, planted = false, later = false, pins = false } = show;
  // a numbered spot is listed when asked for, or by default when there is no plan to read
  const listSpots = show.spots ?? !facts?.has.pot;
  // the same paintings the map uses in summer, at their small size
  const art = useArt("summer", ink, 0);
  const env = { season: "summer" as const, ink, w: 100, d: 100, art };
  const tree = (id: string, cx: number, cy: number, r: number, leaf: string, over: { shrub?: boolean; later?: boolean; blossom?: string } = {}) =>
    crown({ cx, cy, r, u: 1, rnd: rng(`key:${id}`), season: "summer", ink, later: false, leaf, art, ...over }, id);
  const rows: { key: string; icon: ReactNode; text: string }[] = [
    {
      key: "tree",
      text: "A tree or shrub, drawn at the size it has reached",
      icon: <Swatch>{tree("tree", 12, 9, 7.6, "#5f8a42")}</Swatch>,
    },
    {
      key: "row",
      text: "A row, such as the living fence",
      icon: (
        <Swatch>
          {tree("row1", 4, 9, 3.4, "#4d7a3c")}
          {tree("row2", 9.4, 9.4, 2.5, "#74a04c", { shrub: true, blossom: ink ? undefined : "#b49ac9" })}
          {tree("row3", 14.6, 8.8, 3.4, "#5f8a42")}
          {tree("row4", 20, 9.3, 2.5, "#74a04c", { shrub: true, blossom: ink ? undefined : "#d1502f" })}
        </Swatch>
      ),
    },
    {
      key: "grove",
      text: "A grove or patch of many plants",
      icon: (
        <Swatch>
          {tree("g1", 6, 6, 4.4, "#4d7a3c")}
          {tree("g2", 15, 5.4, 4, "#74a04c")}
          {tree("g3", 19, 12, 3.8, "#5f8a42")}
          {tree("g4", 10.6, 12, 4.6, "#5f8a42")}
        </Swatch>
      ),
    },
    {
      key: "pond",
      text: "The pond",
      icon: (
        <Swatch>
          <Pond item={sample("pond", { at: { x: 12, y: 9 } })} foot={foot("key-pond", "ellipse", 12, 9, 10.5, 7.6)} {...env} />
        </Swatch>
      ),
    },
    {
      key: "house",
      text: "The mound, the bath house and the other places",
      icon: (
        <Swatch>
          <PlaceSymbol item={sample("bath", { at: { x: 6.5, y: 9 } })} foot={foot("key-bath", "circle", 6.5, 9, 5, 5)} {...env} />
          <PlaceSymbol item={sample("mound", { at: { x: 18.5, y: 9 } })} foot={foot("key-mound", "circle", 18.5, 9, 4.6, 4.6)} {...env} />
        </Swatch>
      ),
    },
  ];
  // with a plan to read, the key lists only what is really drawn on its map
  if (facts) {
    const keep: Record<string, boolean> = { tree: facts.has.tree, row: facts.has.row, grove: facts.has.grove, pond: facts.has.pond, house: facts.has.places };
    for (let i = rows.length - 1; i >= 0; i--) if (keep[rows[i].key] === false) rows.splice(i, 1);
    if (facts.has.pot)
      rows.push({
        key: "pot",
        text: "A plant in its pot",
        icon: (
          <Swatch>
            <circle cx="12" cy="9" r="7.4" fill={ink ? "#ffffff" : "#b9643c"} stroke={ink ? INK : "#8a4a2b"} strokeWidth="1" />
            <circle cx="12" cy="9" r="5.6" fill={ink ? "#ffffff" : "#4a3a2a"} stroke={ink ? INK : "none"} strokeWidth="0.6" />
            {tree("pot", 12, 9, 3.6, "#5f8a42", { shrub: true })}
          </Swatch>
        ),
      });
  }
  for (const grown of gardens) {
    rows.push({
      key: `garden-${grown}`,
      text: GARDEN_TEXT[grown],
      icon: (
        <Swatch>
          <Garden item={sample("garden", { id: `key-garden-${grown}`, style: grown, at: { x: 12, y: 9 }, area: { w: 21, h: 15 } })} foot={foot(`key-garden-${grown}`, "box", 12, 9, 10.5, 7.5)} years={5} coarse={2.3} {...env} />
        </Swatch>
      ),
    });
  }
  for (const look of looks) {
    const long = look === "earthship" || look === "pitched";
    rows.push({
      key: `look-${look}`,
      text: LOOK_TEXT[look],
      icon: (
        <Swatch>
          <PlaceSymbol item={sample("house", { id: `key-home-${look}`, look, at: { x: 12, y: 9 }, area: long ? { w: 18, h: 12 } : undefined })} foot={foot(`key-home-${look}`, "box", 12, 9, long ? 9.6 : 7.6, long ? 6.6 : 7.6)} {...env} />
        </Swatch>
      ),
    });
  }
  for (const id of layers) {
    const info = LAYERS.find((l) => l.id === id);
    if (!info) continue;
    rows.push({
      key: `layer-${id}`,
      text: `${info.name}, layer ${id}`,
      icon: <Swatch>{layerGlyph({ layer: id, cx: 12, cy: 9, r: id === 1 ? 8 : id <= 3 ? 6.6 : 7.4, u: 1, ink, later: false, season: "summer", base: LAYER_LEAF[id], dot: id === 2 ? "#d0663f" : undefined, rnd: rng(`key:${id}`), seed: `key:${id}`, art, words: LAYER_WORDS[id] })}</Swatch>,
    });
  }
  for (const role of lines) {
    const path = [{ x: 1, y: 13 }, { x: 8, y: 4 }, { x: 15, y: 14 }, { x: 23, y: 5 }];
    rows.push({
      key: `line-${role}`,
      text: LINE_TEXT[role] ?? role,
      icon: (
        <Swatch>
          <LineMarks item={sample(role, { at: path[0], path })} {...env} />
        </Swatch>
      ),
    });
  }
  for (const role of places) {
    const wide = role === "greywater" || role === "building" || role === "zone";
    const f = foot(`key-${role}`, wide ? "box" : "circle", 12, 9, wide ? 10 : 6.5, 6.5);
    const item = sample(role, { at: { x: 12, y: 9 } });
    rows.push({
      key: `place-${role}`,
      text: role === "healing" ? (forPartners ? (partnerKey ?? HEALING_SOFT.key) : HEALING_SOFT.key) : (PLACE_TEXT[role] ?? role),
      icon: (
        <Swatch>
          {role === "healing" ? (
            <HealingWhole id="key-healing" ring={[{ x: 3, y: 9 }, { x: 7, y: 3.2 }, { x: 15, y: 2.8 }, { x: 21, y: 7 }, { x: 18.5, y: 14.6 }, { x: 9, y: 15.4 }]} u={0.6} season="summer" ink={ink} />
          ) : role === "zone" ? (
            <ZonePatch item={item} foot={f} {...env} />
          ) : (
            <PlaceSymbol item={item} foot={f} {...env} />
          )}
        </Swatch>
      ),
    });
  }
  // lane GROVE: the family grove, drawn small the way the map draws it
  if (show.familyGrove ?? facts?.familyGrove ?? false) {
    const item = sample("zone", { id: "key-grove", grove: true, at: { x: 12, y: 9 } });
    rows.push({ key: "family-grove", text: GROVE.key, icon: (
        <Swatch>
          {!ink && <ellipse cx={12} cy={9} rx={11.6} ry={8.6} fill="#a9c97a" fillOpacity={0.7} />}
          <GrovePatch item={item} foot={foot("key-grove", "circle", 12, 9, 9.4, 6.6)} {...env} w={36} d={36} />
          {!ink && <TroddenRound x={12} y={9} r={3.5} seed="key-grove" />}
          {tree("grove-tree", 12, 9, 2.7, "#5f8a42")}
          {tree("grove-young", 5.6, 10.6, 1.25, "#74a04c")}
          {tree("grove-young2", 18, 6.8, 1.05, "#8ab45a")}
        </Swatch>
      ),
    });
  }
  // the way in: listed wherever the map draws a gate (a land with its line, never the pot's small round)
  if (show.gate ?? (!!plan && !facts?.has.pot))
    rows.push({
      key: "gate",
      text: "The gate, where the way in begins",
      icon: (
        <Swatch>
          <Gate gate={{ x: 12, y: 9.6 }} w={ink ? 420 : 300} d={ink ? 420 : 300} ink={ink} art={art} />
        </Swatch>
      ),
    });
  if (boundary)
    rows.push({
      key: "boundary",
      text: "The property line",
      icon: (
        <Swatch>
          <path d="M2 4 L22 3 L21 15 L3 14 Z" fill="none" stroke={ink ? INK : BARK} strokeWidth="1.6" strokeDasharray="4 2.4" strokeLinejoin="round" />
        </Swatch>
      ),
    });
  if (picture)
    rows.push({
      key: "picture",
      text: "A picture of the real land",
      icon: (
        <Swatch>
          <rect x="2" y="2" width="20" height="14" rx="1.5" fill={ink ? "#ffffff" : "#c9d6b0"} stroke={ink ? INK : SEPIA} />
          <path d="M3 14 L9 7 L13 11 L16 8 L21 14 Z" fill={ink ? "none" : "#7d9a68"} stroke={ink ? INK : SEPIA} strokeOpacity={ink ? 1 : 0.5} />
          <circle cx="17" cy="5.5" r="1.6" fill={ink ? "none" : GOLD_LIGHT} stroke={ink ? INK : "none"} />
        </Swatch>
      ),
    });
  if (spots && listSpots)
    rows.push({
      key: "spots",
      text: "A numbered spot: the stake someone stands at",
      icon: (
        <Swatch>
          {!ink && <circle cx="12.6" cy="10" r="7.2" fill="#3a2f22" fillOpacity="0.2" />}
          <circle cx="12" cy="9" r="7" fill={ink ? "#ffffff" : CREAM} stroke={INK} strokeWidth="1.2" />
          <text x="12" y="12.4" fontSize="9" fontWeight="700" textAnchor="middle" fill={INK} fontFamily="Newsreader, Georgia, serif">
            7
          </text>
        </Swatch>
      ),
    });
  if (claims) {
    if (!ink)
      rows.push({
        key: "claimed",
        text: "A gold glow: someone is bringing it",
        icon: (
          <Swatch>
            <circle cx="12" cy="9" r="8.8" fill={GOLD_LIGHT} fillOpacity="0.28" />
            <circle cx="12" cy="9" r="6.6" fill="#ffdc86" fillOpacity="0.6" />
            {tree("claimed", 12, 9, 4.2, "#5f8a42")}
          </Swatch>
        ),
      });
    rows.push({
      key: "open",
      text: "A dashed ring: part of it is still open",
      icon: (
        <Swatch>
          <circle cx="12" cy="9" r="7" fill="none" stroke={ink ? INK : GOLD} strokeWidth="1.6" strokeDasharray="3 2.2" />
        </Swatch>
      ),
    });
  }
  if (planted)
    rows.push({
      key: "planted",
      text: "A gold dot: it is in the ground",
      icon: (
        <Swatch>
          <circle cx="12" cy="9" r="4" fill={GOLD_LIGHT} stroke={INK} />
        </Swatch>
      ),
    });
  if (later)
    rows.push({
      key: "later",
      text: "Faint with a dashed edge: planted in a later season",
      icon: <Swatch>{crown({ cx: 12, cy: 9, r: 7, u: 1, rnd: rng("key:later"), season: "summer", ink, later: true, leaf: "#5f8a42", art }, "later")}</Swatch>,
    });
  if (pins) {
    rows.push({
      key: "note",
      text: "A green pin: a note from the couple",
      icon: (
        <Swatch>
          <path d="M12 16 l-4 -8 a4.4 4.4 0 1 1 8 0 z" fill={RIVER} stroke="#fffaf0" />
        </Swatch>
      ),
    });
    rows.push({
      key: "suggestion",
      text: "A brown pin: a thought from an elder",
      icon: (
        <Swatch>
          <path d="M12 16 l-4 -8 a4.4 4.4 0 1 1 8 0 z" fill={SUGGEST} stroke="#fffaf0" />
        </Swatch>
      ),
    });
  }
  return (
    <ul className={["wr-key", className].filter(Boolean).join(" ")} aria-label="What the marks on the map mean">
      {rows.map((r) => (
        <li key={r.key}>
          {r.icon}
          <span>{r.text}</span>
        </li>
      ))}
    </ul>
  );
}
