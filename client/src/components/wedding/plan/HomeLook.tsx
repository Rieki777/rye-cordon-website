/** @jsxRuntime automatic @jsxImportSource react */
/*
 * "What kind of home?": a card for each look a house or building can have,
 * each with a small drawing and one warm line. The ceramic dome comes first
 * and is the one a home has until someone picks another. Picking sends one
 * `item.update` with `look`; the map paints the home that way.
 *
 * Each card shows a small crop of the map's own painting of that home; the small drawings stand in where the map has none.
 */

import type { ReactNode } from "react";
import { spriteFor, thumbStyle } from "@/components/wedding/map/thumb";
import { BUILDING_LOOKS, buildingLook, type BuildingLook, type Item } from "@shared/wedding/types";

/** Each look's name, one warm line, and how a sentence says it ("The house is now an earthship."). */
export const LOOK_WORDS: Record<BuildingLook, { name: string; line: string; as: string }> = {
  "ceramic-dome": { name: "Ceramic dome", line: "A rounded home of fired earth, smooth as a bowl and glazed by the sun.", as: "a ceramic dome" },
  earthship: { name: "Earthship", line: "Tucked into a bank of earth, with a long glass face turned to the sun.", as: "an earthship" },
  "cob-round": { name: "Cob roundhouse", line: "Earth and straw shaped by hand, under a round living roof.", as: "a cob roundhouse" },
  bamboo: { name: "Bamboo", line: "Light and airy, woven from cane that grows back fast.", as: "a bamboo home" },
  "dome-cluster": { name: "Linked domes", line: "A family of small domes, joined like cells, that can grow one more at a time.", as: "a cluster of linked domes" },
  timber: { name: "Timber", line: "Wood from the land, with deep eaves and a warm heart.", as: "a timber home" },
  pitched: { name: "Pitched roof", line: "The familiar house, with a roof of two slopes.", as: "a house with a pitched roof" },
};

const INK = "#2B2419";
const CLAY = "#E8D3B0";
const GLAZE = "#F3E7CF";
const EARTH = "#B98A5A";
const GREEN = "#7FA35B";
const GLASS = "#BFD9D6";
const WOOD = "#A0703F";
const CANE = "#C9B26A";

/** A small drawing of each look, seen a little from the side so the shapes read at a glance. */
export function LookDrawing({ look }: { look: BuildingLook }) {
  const shapes: Record<BuildingLook, ReactNode> = {
    "ceramic-dome": (
      <>
        <path d="M12 34 Q12 8 32 8 Q52 8 52 34 Z" fill={GLAZE} stroke={INK} strokeWidth={1.5} />
        <path d="M20 16 Q26 11 32 11" fill="none" stroke="#fff" strokeWidth={2} strokeLinecap="round" />
        <path d="M28 34 V25 Q32 21 36 25 V34" fill={EARTH} stroke={INK} strokeWidth={1.2} />
        <circle cx={22} cy={24} r={2.6} fill={GLASS} stroke={INK} strokeWidth={1} />
        <circle cx={42} cy={24} r={2.6} fill={GLASS} stroke={INK} strokeWidth={1} />
      </>
    ),
    earthship: (
      <>
        <path d="M4 34 Q10 12 34 12 L60 12 L60 34 Z" fill={GREEN} stroke={INK} strokeWidth={1.5} />
        <path d="M14 34 L20 20 L52 20 L52 34 Z" fill={CLAY} stroke={INK} strokeWidth={1.2} />
        <path d="M20 20 L52 20 L48 30 L24 30 Z" fill={GLASS} stroke={INK} strokeWidth={1} />
        <path d="M30 20 L28 30 M38 20 L37 30 M46 20 L44 30" stroke={INK} strokeWidth={0.8} />
      </>
    ),
    "cob-round": (
      <>
        <path d="M14 34 V22 Q14 18 32 18 Q50 18 50 22 V34 Z" fill={CLAY} stroke={INK} strokeWidth={1.5} />
        <path d="M10 22 Q32 2 54 22 Z" fill={GREEN} stroke={INK} strokeWidth={1.5} />
        <path d="M28 34 V27 Q32 24 36 27 V34" fill={WOOD} stroke={INK} strokeWidth={1.2} />
        <circle cx={21} cy={27} r={2.2} fill={GLASS} stroke={INK} strokeWidth={1} />
      </>
    ),
    bamboo: (
      <>
        <path d="M8 20 Q32 4 56 20 Z" fill={CANE} stroke={INK} strokeWidth={1.5} />
        <path d="M14 34 V20 M22 34 V20 M42 34 V20 M50 34 V20" stroke={WOOD} strokeWidth={2.4} />
        <path d="M14 26 H50" stroke={WOOD} strokeWidth={1.2} />
        <rect x={26} y={22} width={12} height={12} fill={GLASS} stroke={INK} strokeWidth={1} />
      </>
    ),
    "dome-cluster": (
      <>
        <path d="M4 34 Q4 20 16 20 Q28 20 28 34 Z" fill={GLAZE} stroke={INK} strokeWidth={1.4} />
        <path d="M20 34 Q20 10 36 10 Q52 10 52 34 Z" fill={GLAZE} stroke={INK} strokeWidth={1.5} />
        <path d="M46 34 Q46 24 54 24 Q62 24 62 34 Z" fill={GLAZE} stroke={INK} strokeWidth={1.3} />
        <path d="M32 34 V27 Q36 24 40 27 V34" fill={EARTH} stroke={INK} strokeWidth={1.1} />
        <circle cx={14} cy={27} r={2} fill={GLASS} stroke={INK} strokeWidth={0.9} />
      </>
    ),
    timber: (
      <>
        <path d="M6 18 L32 8 L58 18 Z" fill={WOOD} stroke={INK} strokeWidth={1.5} />
        <rect x={12} y={18} width={40} height={16} fill="#D8B98C" stroke={INK} strokeWidth={1.4} />
        <path d="M12 22 H52 M12 26 H52 M12 30 H52" stroke={WOOD} strokeWidth={0.7} />
        <rect x={28} y={24} width={8} height={10} fill={WOOD} stroke={INK} strokeWidth={1} />
        <rect x={16} y={21} width={7} height={6} fill={GLASS} stroke={INK} strokeWidth={0.9} />
      </>
    ),
    pitched: (
      <>
        <path d="M10 20 L32 6 L54 20 Z" fill="#9A6A54" stroke={INK} strokeWidth={1.5} />
        <rect x={14} y={20} width={36} height={14} fill={CLAY} stroke={INK} strokeWidth={1.4} />
        <rect x={29} y={25} width={7} height={9} fill={WOOD} stroke={INK} strokeWidth={1} />
        <rect x={18} y={23} width={7} height={6} fill={GLASS} stroke={INK} strokeWidth={0.9} />
        <rect x={40} y={23} width={7} height={6} fill={GLASS} stroke={INK} strokeWidth={0.9} />
      </>
    ),
  };
  return (
    <svg viewBox="0 0 64 38" className="block h-12 w-full" aria-hidden focusable="false">
      <path d="M2 34.5 H62" stroke={EARTH} strokeWidth={1.2} strokeLinecap="round" />
      {shapes[look]}
    </svg>
  );
}

/** The map's own painting of a look, seen from above as the map shows it: a small crop of its sprite. The drawing stands in where there is none. */
export function LookPicture({ look }: { look: BuildingLook }) {
  const name = spriteFor(look === "pitched" ? "house" : `home-${look}`);
  const style = name ? thumbStyle(name, 64) : null;
  if (!style) return <LookDrawing look={look} />;
  return (
    <span aria-hidden className="flex h-16 w-full items-center justify-center" data-sprite={name ?? undefined}>
      <span className="block" style={style} />
    </span>
  );
}

export interface HomeLookProps {
  item: Pick<Item, "id" | "role" | "look">;
  onPick: (look: BuildingLook) => void;
  /** two columns beside a wide map, a row a thumb can swipe on a phone */
  wide?: boolean;
}

/** The chooser itself. It shows only for a house or a building. */
export default function HomeLook({ item, onPick, wide = false }: HomeLookProps) {
  const now = buildingLook(item);
  if (!now) return null;
  const head = `look-${item.id}`;
  return (
    <section aria-labelledby={head} className="mt-3 flex flex-col gap-2">
      <h3 id={head} className="wr-eyebrow m-0">
        What kind of home?
      </h3>
      <div role="group" aria-labelledby={head} className={wide ? "grid grid-cols-2 gap-2" : "-mx-1 flex snap-x gap-2 overflow-x-auto overscroll-x-contain px-1 pb-1 [scrollbar-width:thin]"}>
        {BUILDING_LOOKS.map((look) => {
          const w = LOOK_WORDS[look];
          const chosen = now === look;
          return (
            <button
              key={look}
              type="button"
              data-look={look}
              aria-pressed={chosen}
              onClick={() => (chosen ? undefined : onPick(look))}
              className={`wr-card flex min-h-11 flex-col gap-1 !p-2 text-left ${wide ? "" : "w-40 flex-none snap-start"} ${chosen ? "wr-card-selected" : ""}`}
            >
              <LookPicture look={look} />
              <span className="text-[15px] font-semibold">{w.name}</span>
              <span className="text-[13px] leading-snug text-[var(--wr-soft)]">{w.line}</span>
              {chosen ? <span className="text-[13px] font-semibold">This home now</span> : null}
            </button>
          );
        })}
      </div>
    </section>
  );
}
