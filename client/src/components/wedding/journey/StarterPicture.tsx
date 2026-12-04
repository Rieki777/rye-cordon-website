/** @jsxRuntime automatic @jsxImportSource react */
/*
 * A starter's little picture: its own soft line, the way the map will draw
 * it, or a small pot. Drawn on the first page of a land design and on a
 * wedding's empty design, wherever the starters are offered.
 */

import { softPath } from "@shared/wedding/geometry";
import { starterLandFields, type Starter, type StarterId } from "@shared/wedding/starters";

/** How wide each starter's little picture is drawn, so a bigger land looks bigger. */
const PIC_PX: Record<StarterId, number> = { pot: 30, yard: 38, quarter: 46, hectare: 56, bare: 56 };

export default function StarterPicture({ st }: { st: Starter }) {
  const px = PIC_PX[st.id];
  if (!st.organic) {
    return (
      <svg aria-hidden width={px} height={px} viewBox="0 0 30 30" className="flex-none">
        <ellipse cx="15" cy="10" rx="9" ry="7" fill="#7f9f62" stroke="#2f5236" strokeWidth="1.2" />
        <path d="M8 15 h14 l-2 12 h-10 z" fill="#c98a5a" stroke="#7a5230" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M7 15 h16" stroke="#7a5230" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  const land = starterLandFields(st);
  const pts = land.boundary ?? [];
  const pad = Math.max(land.widthM, land.depthM) * 0.05;
  const h = Math.round((px * (land.depthM + 2 * pad)) / (land.widthM + 2 * pad));
  return (
    <svg aria-hidden width={px} height={h} viewBox={`${-pad} ${-pad} ${land.widthM + 2 * pad} ${land.depthM + 2 * pad}`} className="flex-none">
      <path d={softPath(pts)} fill={st.id === "bare" ? "#f4eadb" : "#c9d9b4"} stroke="#2f5236" strokeWidth={Math.max(land.widthM, land.depthM) * 0.035} strokeLinejoin="round" />
    </svg>
  );
}
