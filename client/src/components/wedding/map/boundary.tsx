/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The property line: a clear dashed line round the land that is ours, and a
 * soft veil of bare paper over everything outside it, so the land inside reads as "ours".
 * The wash is one even-odd path (the whole rectangle with the property cut
 * out). In ink the line is plain dark dashes and the outside is lightly hatched.
 */

import { memo, useId } from "react";
import { softPath } from "@shared/wedding/geometry";
import type { Point } from "@shared/wedding/types";
import { BARK, CREAM, INK, n2 } from "./palette";
import { larger } from "./model";

interface Props {
  corners: Point[];
  w: number;
  d: number;
  ink: boolean;
  /** a dreamed line, drawn as one flowing curve. A traced line keeps its true corners. */
  soft?: boolean;
}

const same = (a: Props, b: Props) =>
  a.w === b.w && a.d === b.d && a.ink === b.ink && !!a.soft === !!b.soft && a.corners.length === b.corners.length && a.corners.every((p, i) => p.x === b.corners[i].x && p.y === b.corners[i].y);

export const Boundary = memo(function Boundary({ corners, w, d, ink, soft }: Props) {
  const u = larger(w, d) / 100;
  const hatch = `wrb${useId().replace(/\W/g, "")}`;
  const line = soft ? softPath(corners) : corners.map((p, i) => `${i ? "L" : "M"}${n2(p.x)} ${n2(p.y)}`).join("") + "Z";
  const outside = `M0 0H${w}V${d}H0Z${line}`;
  return (
    <g pointerEvents="none" className="wr-boundary" data-boundary="true">
      {ink && (
        <defs>
          <pattern id={hatch} width={n2(1.6 * u)} height={n2(1.6 * u)} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2={n2(1.6 * u)} stroke={INK} strokeWidth={n2(0.14 * u)} opacity={0.5} />
          </pattern>
        </defs>
      )}
      <path className="wr-outside" d={outside} fillRule="evenodd" clipRule="evenodd" fill={ink ? `url(#${hatch})` : "#f6efdc"} fillOpacity={ink ? 1 : 0.62} stroke="none" />
      {ink && <path d={outside} fillRule="evenodd" fill="#ffffff" fillOpacity={0.35} stroke="none" />}
      {!ink && <path d={line} fill="none" stroke="#8a7a52" strokeWidth={n2(2.2 * u)} strokeLinejoin="round" strokeOpacity={0.14} />}
      {!ink && <path d={line} fill="none" stroke={CREAM} strokeWidth={n2(1.2 * u)} strokeLinejoin="round" strokeOpacity={0.75} />}
      <path
        className="wr-property-line"
        d={line}
        fill="none"
        stroke={ink ? INK : BARK}
        strokeWidth={n2((ink ? 0.45 : 0.6) * u)}
        strokeDasharray={`${n2(2.2 * u)} ${n2(1.2 * u)}`}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </g>
  );
}, same);
