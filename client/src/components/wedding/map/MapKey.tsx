/** @jsxRuntime automatic @jsxImportSource react */
/*
 * MapKey: a small legend for under a map. It says what the plain marks mean
 * and, when asked, what the numbers, glows, dots and pins mean.
 */

import type { ReactNode } from "react";
import { CREAM, GOLD, GOLD_LIGHT, INK, RIVER, SUGGEST } from "./palette";

export interface MapKeyProps {
  /** which extra marks the map above uses */
  show?: { spots?: boolean; claims?: boolean; planted?: boolean; later?: boolean; pins?: boolean };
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

export default function MapKey({ show = {}, ink = false, className }: MapKeyProps) {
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
