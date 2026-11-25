/** @jsxRuntime automatic @jsxImportSource react */
/*
 * MapKey: a small legend for under a map. It says what the plain marks mean
 * and, when asked, what the numbers, glows, dots and pins mean.
 */

import type { ReactNode } from "react";
import { LAYERS, type Item, type ItemRole, type Layer, type Plan } from "@shared/wedding/types";
import { layerGlyph } from "./glyphs";
import { LineMarks } from "./lines";
import { keyFacts, type Foot } from "./model";
import { PlaceSymbol, ZonePatch } from "./places";
import { CREAM, GOLD, GOLD_LIGHT, INK, LAYER_LEAF, RIVER, SUGGEST, rng } from "./palette";

export interface MapKeyProps {
  /** which extra marks the map above uses */
  show?: { spots?: boolean; claims?: boolean; planted?: boolean; later?: boolean; pins?: boolean; layers?: Layer[]; lines?: ItemRole[]; places?: ItemRole[]; boundary?: boolean; picture?: boolean };
  /** the plan the map draws: the key then lists the layers, lines, places, property line and picture it really holds */
  plan?: Pick<Plan, "items" | "land">;
  /** the picture address the map was given (the picture is listed only when the plan also has one) */
  ground?: string | null;
  /** print version: ink only */
  ink?: boolean;
  className?: string;
}

function Swatch({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 18" width="24" height="18" aria-hidden="true" className="wr-key-swatch">
      {children}
    </svg>
  );
}

const LINE_TEXT: Record<string, string> = { creek: "A creek", swale: "A swale, with its bank on one side", path: "A path" };
const PLACE_TEXT: Record<string, string> = {
  well: "A spring or well",
  tank: "A water tank",
  greywater: "A reed bed for greywater",
  blackwater: "A compost toilet or septic",
  compost: "Compost",
  habitat: "A home for wildlife",
  building: "A building",
  zone: "A named area",
};

/** A stand-in item, so a key swatch can use the same drawing code as the map. */
function sample(role: ItemRole, over: Partial<Item> = {}): Item {
  return { id: `key-${role}`, role, label: "", qty: 1, when: "day", gift: { open: false }, touchedBy: "a", touchedAt: "", ...over };
}

export default function MapKey({ show = {}, ink = false, className, plan, ground }: MapKeyProps) {
  const facts = plan ? keyFacts(plan, ground) : undefined;
  const layers = show.layers ?? facts?.layers ?? [];
  const lines = show.lines ?? facts?.lines ?? [];
  const places = show.places ?? facts?.places ?? [];
  const boundary = show.boundary ?? facts?.boundary ?? false;
  const picture = show.picture ?? facts?.picture ?? false;
  const { spots = true, claims = false, planted = false, later = false, pins = false } = show;
  const stroke = INK;
  const leaf = ink ? "#ffffff" : "#5f8a45";
  const rows: { key: string; icon: ReactNode; text: string }[] = [
    {
      key: "tree",
      text: "A tree or shrub, drawn at the size it has reached",
      icon: (
        <Swatch>
          <circle cx="12" cy="9" r="7" fill={leaf} stroke={stroke} strokeOpacity={ink ? 1 : 0.4} strokeWidth="1" />
          {!ink && <circle cx="10" cy="7" r="4" fill="#a9c97d" opacity="0.6" />}
        </Swatch>
      ),
    },
    {
      key: "row",
      text: "A row, such as the living fence",
      icon: (
        <Swatch>
          {[4, 9, 14, 19].map((x) => (
            <circle key={x} cx={x} cy="9" r="2.6" fill={leaf} stroke={stroke} strokeOpacity={ink ? 1 : 0.4} />
          ))}
        </Swatch>
      ),
    },
    {
      key: "grove",
      text: "A grove or patch of many plants",
      icon: (
        <Swatch>
          {[[7, 6], [14, 5], [11, 11], [18, 11], [5, 12]].map(([x, y]) => (
            <circle key={`${x}${y}`} cx={x} cy={y} r="3.6" fill={leaf} stroke={stroke} strokeOpacity={ink ? 1 : 0.4} opacity="0.9" />
          ))}
        </Swatch>
      ),
    },
    {
      key: "pond",
      text: "The pond",
      icon: (
        <Swatch>
          <ellipse cx="12" cy="9" rx="10" ry="7" fill={ink ? "#e3eff1" : "#8cc0cd"} stroke={ink ? stroke : "#4f8798"} />
        </Swatch>
      ),
    },
    {
      key: "house",
      text: "The house, the mound and the other places",
      icon: (
        <Swatch>
          <rect x="1.5" y="4" width="11" height="10" rx="1" fill={ink ? "#ffffff" : "#b9744a"} stroke={stroke} />
          <circle cx="18.5" cy="9" r="4.5" fill={ink ? "#ffffff" : "#c9b68a"} stroke={stroke} />
        </Swatch>
      ),
    },
  ];
  for (const id of layers) {
    const info = LAYERS.find((l) => l.id === id);
    if (!info) continue;
    rows.push({
      key: `layer-${id}`,
      text: `${info.name}, layer ${id}`,
      icon: <Swatch>{layerGlyph({ layer: id, cx: 12, cy: 9, r: id === 1 ? 8 : 7, u: 1, ink, later: false, season: "summer", base: LAYER_LEAF[id], dot: id === 2 ? "#d0663f" : undefined, rnd: rng(`key:${id}`), seed: `key:${id}` })}</Swatch>,
    });
  }
  for (const role of lines) {
    const path = [{ x: 1, y: 13 }, { x: 8, y: 4 }, { x: 15, y: 14 }, { x: 23, y: 5 }];
    rows.push({
      key: `line-${role}`,
      text: LINE_TEXT[role] ?? role,
      icon: (
        <Swatch>
          <LineMarks item={sample(role, { at: path[0], path })} season="summer" ink={ink} w={100} d={100} />
        </Swatch>
      ),
    });
  }
  for (const role of places) {
    const wide = role === "greywater" || role === "building" || role === "zone";
    const foot: Foot = { id: `key-${role}`, shape: wide ? "box" : "circle", cx: 12, cy: 9, rx: wide ? 10 : 6.5, ry: wide ? 6.5 : 6.5, angle: 0, first: { x: 12, y: 9 }, crown: 0, kind: "place" };
    const item = sample(role, { at: { x: 12, y: 9 } });
    rows.push({
      key: `place-${role}`,
      text: PLACE_TEXT[role] ?? role,
      icon: <Swatch>{role === "zone" ? <ZonePatch item={item} foot={foot} season="summer" ink={ink} w={100} d={100} /> : <PlaceSymbol item={item} foot={foot} season="summer" ink={ink} w={100} d={100} />}</Swatch>,
    });
  }
  if (boundary)
    rows.push({
      key: "boundary",
      text: "The property line",
      icon: (
        <Swatch>
          <path d="M2 4 L22 3 L21 15 L3 14 Z" fill="none" stroke={ink ? INK : GOLD} strokeWidth="1.6" strokeDasharray="4 2.4" strokeLinejoin="round" />
        </Swatch>
      ),
    });
  if (picture)
    rows.push({
      key: "picture",
      text: "A picture of the real land",
      icon: (
        <Swatch>
          <rect x="2" y="2" width="20" height="14" rx="1.5" fill={ink ? "#ffffff" : "#c9d6b0"} stroke={stroke} />
          <path d="M3 14 L9 7 L13 11 L16 8 L21 14 Z" fill={ink ? "none" : "#7d9a68"} stroke={stroke} strokeOpacity={ink ? 1 : 0.4} />
          <circle cx="17" cy="5.5" r="1.6" fill={ink ? "none" : GOLD_LIGHT} stroke={ink ? stroke : "none"} />
        </Swatch>
      ),
    });
  if (spots)
    rows.push({
      key: "spots",
      text: "A numbered spot: the stake someone stands at",
      icon: (
        <Swatch>
          <circle cx="12" cy="9" r="7" fill={CREAM} stroke={stroke} strokeWidth="1.2" />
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
            <circle cx="12" cy="9" r="8.5" fill={GOLD_LIGHT} opacity="0.3" />
            <circle cx="12" cy="9" r="5.5" fill={GOLD_LIGHT} opacity="0.45" />
            <circle cx="12" cy="9" r="3" fill={leaf} />
          </Swatch>
        ),
      });
    rows.push({
      key: "open",
      text: "A dashed ring: part of it is still open",
      icon: (
        <Swatch>
          <circle cx="12" cy="9" r="7" fill="none" stroke={ink ? stroke : GOLD} strokeWidth="1.6" strokeDasharray="3 2.2" />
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
          <circle cx="12" cy="9" r="4" fill={GOLD_LIGHT} stroke={stroke} />
        </Swatch>
      ),
    });
  if (later)
    rows.push({
      key: "later",
      text: "Faint with a dashed edge: planted in a later season",
      icon: (
        <Swatch>
          <circle cx="12" cy="9" r="7" fill={leaf} fillOpacity="0.45" stroke={stroke} strokeDasharray="2.4 1.8" />
        </Swatch>
      ),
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
      text: "A red pin: a thought from an elder",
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
