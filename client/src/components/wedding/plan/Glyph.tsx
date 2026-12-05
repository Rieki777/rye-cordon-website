/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The small drawings beside each choice in the palette: a crown for a tree,
 * a round bush, herbs, a spread of ground cover, a root, a vine, a mushroom,
 * a water plant, and simple shapes for places and lines, each in the color
 * the map paints it. They are my own small stand-ins, drawn here, because the
 * map's paintings are not part of its public surface.
 */

import type { ReactNode } from "react";
import type { ItemRole, Layer } from "@shared/wedding/types";
import type { Choice } from "./helpers";
import { spriteFor, thumbStyle } from "@/components/wedding/map/thumb";

const INK = "#2B2419";

type Shape = "tall" | "low" | "shrub" | "herb" | "ground" | "root" | "vine" | "mushroom" | "water" | "home" | "pond" | "drop" | "box" | "heap" | "nest" | "area" | "line" | "mound" | "gift" | "hens" | "hive";

const BY_LAYER: Record<Layer, Shape> = { 1: "tall", 2: "low", 3: "shrub", 4: "herb", 5: "ground", 6: "root", 7: "vine", 8: "mushroom", 9: "water" };
const BY_ROLE: Partial<Record<ItemRole, Shape>> = {
  "great-tree": "tall",
  "family-tree": "tall",
  "child-tree": "low",
  orchard: "low",
  "fence-tree": "low",
  "fence-shrub": "shrub",
  berry: "shrub",
  companion: "herb",
  groundcover: "ground",
  house: "home",
  building: "home",
  "sleep-shelter": "home",
  bath: "home",
  gazebo: "home",
  pond: "pond",
  well: "drop",
  tank: "box",
  greywater: "pond",
  blackwater: "box",
  compost: "heap",
  habitat: "nest",
  zone: "area",
  garden: "area",
  mound: "mound",
  hens: "hens",
  goats: "hens",
  hives: "hive",
};

function shapeOf(c: Choice): Shape {
  if (c.kind === "layer") return BY_LAYER[c.layer];
  // lane 4: a shape of its own looks like what it is: water, a line, a dense planting, ground
  if (c.kind === "shape") return c.role === "swale" ? "line" : c.role === "healing" ? "tall" : c.role === "patch" ? "low" : (BY_ROLE[c.role] ?? "box");
  if (c.kind === "line") return "line";
  if (c.kind === "gift") return "gift";
  return BY_ROLE[c.role] ?? (c.kind === "place" ? "box" : "low");
}

function draw(shape: Shape, color: string): ReactNode {
  const leaf = color;
  switch (shape) {
    case "tall":
      return (
        <>
          <path d="M12 21 V14" stroke="#7a5230" strokeWidth={1.6} />
          <path d="M12 2.5 C17.5 2.5 20.5 7 19.5 11 C18.5 15 14.5 15.5 12 15 C9.5 15.5 5.5 15 4.5 11 C3.5 7 6.5 2.5 12 2.5 Z" fill={leaf} stroke={INK} strokeWidth={1} />
        </>
      );
    case "low":
      return (
        <>
          <path d="M12 21 V15" stroke="#7a5230" strokeWidth={1.6} />
          <circle cx={12} cy={10.5} r={6.5} fill={leaf} stroke={INK} strokeWidth={1} />
          <circle cx={9.5} cy={9} r={1.2} fill="#c8553d" />
          <circle cx={14} cy={12} r={1.2} fill="#c8553d" />
        </>
      );
    case "shrub":
      return <path d="M4 19 C3 14 6 11 9 12 C9 8 15 8 15.5 12 C18.5 11 21 14 20 19 Z" fill={leaf} stroke={INK} strokeWidth={1} />;
    case "herb":
      return (
        <g fill={leaf} stroke={INK} strokeWidth={0.9}>
          <path d="M12 20 C11 15 7 12 5 9 C9 10 11.5 13 12 20 Z" />
          <path d="M12 20 C13 14 17 11 19.5 9.5 C15.5 11 12.5 14 12 20 Z" />
          <path d="M12 20 C12 14 11 9 12 4 C13 9 12.5 14 12 20 Z" />
        </g>
      );
    case "ground":
      return (
        <g fill={leaf} stroke={INK} strokeWidth={0.8}>
          <ellipse cx={7} cy={16} rx={4} ry={2.6} />
          <ellipse cx={14} cy={17} rx={4.5} ry={2.6} />
          <ellipse cx={11} cy={13} rx={4} ry={2.4} />
          <ellipse cx={18} cy={14} rx={3} ry={2} />
        </g>
      );
    case "root":
      return (
        <>
          <path d="M8 6 C9 4 11 3 12 5 C13 3 15 4 16 6" fill="none" stroke="#4f7a3a" strokeWidth={1.6} strokeLinecap="round" />
          <path d="M8.5 7 H15.5 C15 13 13 18 12 21 C11 18 9 13 8.5 7 Z" fill={leaf} stroke={INK} strokeWidth={1} />
        </>
      );
    case "vine":
      return (
        <>
          <path d="M5 20 C9 16 6 12 10 9 C14 6 12 4 17 3" fill="none" stroke="#4f7a3a" strokeWidth={1.4} />
          <circle cx={9} cy={14} r={2.6} fill={leaf} stroke={INK} strokeWidth={0.8} />
          <circle cx={13} cy={8} r={2.6} fill={leaf} stroke={INK} strokeWidth={0.8} />
          <circle cx={16.5} cy={11} r={1.4} fill="#6b3a6b" />
        </>
      );
    case "mushroom":
      return (
        <>
          <path d="M10 13 H14 V19 C14 20 10 20 10 19 Z" fill="#f3e7cf" stroke={INK} strokeWidth={1} />
          <path d="M4 13 C4 7 8 4.5 12 4.5 C16 4.5 20 7 20 13 Z" fill={leaf} stroke={INK} strokeWidth={1} />
        </>
      );
    case "water":
      return (
        <>
          <ellipse cx={12} cy={16} rx={9} ry={4} fill="#9cc6c4" stroke={INK} strokeWidth={0.9} />
          <path d="M12 15 C9 11 10 7 12 5 C14 7 15 11 12 15 Z" fill={leaf} stroke={INK} strokeWidth={0.9} />
        </>
      );
    case "home":
      return (
        <>
          <path d="M3.5 19 Q3.5 6 12 6 Q20.5 6 20.5 19 Z" fill="#f3e7cf" stroke={INK} strokeWidth={1} />
          <path d="M10 19 V14.5 Q12 12.5 14 14.5 V19" fill="#b98a5a" stroke={INK} strokeWidth={0.9} />
        </>
      );
    case "pond":
      return <path d="M3 13 C3 7 9 5.5 13 6.5 C18 7.5 21.5 10 20.5 14 C19.5 18 13 19.5 9 18.5 C5 17.5 3 16 3 13 Z" fill={color} stroke={INK} strokeWidth={1} />;
    case "drop":
      return <path d="M12 3 C15 8 18 11 18 14.5 C18 18 15.3 20.5 12 20.5 C8.7 20.5 6 18 6 14.5 C6 11 9 8 12 3 Z" fill={color} stroke={INK} strokeWidth={1} />;
    case "box":
      return <rect x={5} y={7} width={14} height={12} rx={4} fill={color} stroke={INK} strokeWidth={1} />;
    case "heap":
      return <path d="M3 19 C5 12 9 8 12 8 C15 8 19 12 21 19 Z" fill={color} stroke={INK} strokeWidth={1} />;
    case "nest":
      return (
        <>
          <path d="M4 13 C4 19 20 19 20 13 Z" fill={color} stroke={INK} strokeWidth={1} />
          <circle cx={9} cy={12} r={2} fill="#f3e7cf" stroke={INK} strokeWidth={0.7} />
          <circle cx={13} cy={11.5} r={2} fill="#f3e7cf" stroke={INK} strokeWidth={0.7} />
        </>
      );
    case "area":
      return <path d="M4 12 C4 6 10 5 14 5.5 C19 6 21 9 20 13 C19 17.5 13 19.5 9 18.5 C5.5 17.5 4 15.5 4 12 Z" fill={color} fillOpacity={0.75} stroke={INK} strokeWidth={1} strokeDasharray="2.5 2" />;
    case "line":
      return <path d="M2.5 16 C6 9 9 19 12.5 12 C15.5 6 18.5 14 21.5 8" fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" />;
    case "mound":
      return <path d="M2.5 18 C5 11 9 8.5 12 8.5 C15 8.5 19 11 21.5 18 Z" fill={color} stroke={INK} strokeWidth={1} />;
    case "gift":
      return (
        <>
          <circle cx={12} cy={13} r={6.5} fill={color} stroke={INK} strokeWidth={1} />
          <path d="M12 7 C10 3 7 4 8 6.5 M12 7 C14 3 17 4 16 6.5" fill="none" stroke="#4f7a3a" strokeWidth={1.4} />
        </>
      );
    case "hens":
      return (
        <>
          <ellipse cx={12} cy={14} rx={7} ry={5} fill={color} stroke={INK} strokeWidth={1} />
          <circle cx={17} cy={9} r={2.6} fill={color} stroke={INK} strokeWidth={1} />
        </>
      );
    case "hive":
      return (
        <>
          <path d="M6 19 H18 V12 C18 7 6 7 6 12 Z" fill={color} stroke={INK} strokeWidth={1} />
          <path d="M6 13 H18 M6 16 H18" stroke={INK} strokeWidth={0.8} />
        </>
      );
  }
}

/** One choice's small drawing, in the color the map paints it. */
/** Which painted sprite of the map stands for a choice, when the map has one. Lines and gifts keep their drawing. */
const SPRITE_BY_SHAPE: Partial<Record<Shape, string>> = { tall: "broad", low: "broad", shrub: "shrub", herb: "herb", ground: "cover", root: "root", vine: "vine", mushroom: "mushroom", water: "wet", pond: "pond", drop: "well", heap: "compostheap", nest: "nestbox", hive: "skep", mound: "mound", hens: "roundhen" };
const SPRITE_BY_ROLE: Partial<Record<ItemRole, string>> = {
  house: "home-ceramic-dome",
  building: "workshop",
  "sleep-shelter": "sleep",
  bath: "bath",
  gazebo: "gazebo",
  tank: "tank",
  blackwater: "outhouse",
  greywater: "reedbed",
  goats: "goatshed",
  garden: "garden",
  zone: "floor-green",
};

/** The sprite kind for a choice, or null where the small drawing stays. */
export function spriteKindOf(c: Choice): string | null {
  if (c.kind === "line" || c.kind === "gift") return null;
  if (c.kind === "shape") return c.role === "pond" || c.role === "zone" ? (SPRITE_BY_ROLE[c.role] ?? null) : c.role === "healing" ? (SPRITE_BY_SHAPE.tall ?? null) : null;
  if (c.kind !== "layer" && SPRITE_BY_ROLE[c.role]) return SPRITE_BY_ROLE[c.role]!;
  return SPRITE_BY_SHAPE[shapeOf(c)] ?? null;
}

/**
 * The tile's picture. With `painted`, a small crop of the map's own painting
 * (the crown nearest the plant's color); the drawing otherwise, and wherever
 * the map has no painting for it.
 */
export default function Glyph({ choice, color, size = 20, painted = false }: { choice: Choice; color: string; size?: number; painted?: boolean }) {
  const kind = painted ? spriteKindOf(choice) : null;
  const name = kind ? spriteFor(kind, kind === "broad" || kind === "shrub" ? color : undefined) : null;
  const style = name ? thumbStyle(name, size) : null;
  if (style)
    return (
      <span aria-hidden className="inline-flex flex-none items-center justify-center" style={{ width: size, height: size }} data-sprite={name ?? undefined}>
        <span className="block" style={style} />
      </span>
    );
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden focusable="false" className="flex-none">
      {draw(shapeOf(choice), color)}
    </svg>
  );
}
