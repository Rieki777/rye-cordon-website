/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The drawn lines of the land: a creek, a swale and a path. Each is one
 * item with a list of points, and none of them is drawn ruler-straight.
 *
 * A creek is a living stream: it meanders between its points, widens into
 * pools and narrows into riffles, carries light on its water, and has a
 * green bank of moss, reeds and stones on both sides, with a willow or an
 * alder here and there. A swale is an earthwork on contour: a level ditch
 * of damp darker ground with its mound on the downhill side, the mound
 * planted, small sills along it, and faint contour lines beside it. A path
 * is pale trodden earth, dotted like footsteps. The tap targets are built
 * in LandMap from the item's own points, and stay as they were.
 */

import { memo, type ReactNode } from "react";
import type { Item, Point } from "@shared/wedding/types";
import { INK, LINE, SEPIA, WATER, n2, rng } from "./palette";
import { larger, offsetLine, smoothPath } from "./model";
import { sameItem, type Env } from "./plants";
import { dab, dotsPath, tuft } from "./paint";
import { anyOf, nearest, painted } from "./sprites";

interface LineProps extends Env {
  item: Item;
}

interface Step extends Point {
  /** the unit normal, to the right of the way the line runs */
  nx: number;
  ny: number;
  /** meters from the start */
  s: number;
}

/**
 * The course a line really takes: a smooth curve through its points, cut
 * into short steps, wandering a little to each side on the way (never at its
 * two ends, which stay where they were put).
 */
export function course(points: Point[], step: number, wander: number, seed: string): Step[] {
  let pts = points;
  const rnd = rng(seed);
  if (pts.length === 2) {
    const [a, b] = pts;
    const side = (rnd() - 0.5) * 0.2;
    pts = [a, { x: (a.x + b.x) / 2 - (b.y - a.y) * side, y: (a.y + b.y) / 2 + (b.x - a.x) * side }, b];
  }
  const n = pts.length;
  const raw: Point[] = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(n - 1, i + 2)];
    const k = Math.max(2, Math.min(40, Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y) / step)));
    for (let j = 0; j < k; j++) {
      const t = j / k;
      const t2 = t * t;
      const t3 = t2 * t;
      raw.push({
        x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  raw.push(pts[n - 1]);
  // a line drawn point by point has corners at its points: water and earth do not. The corners are worn away, the two ends stay put.
  for (let pass = 0; pass < 6; pass++) {
    const prev = raw.map((q) => ({ x: q.x, y: q.y }));
    for (let i = 1; i < raw.length - 1; i++) {
      const lo = prev[Math.max(0, i - 2)];
      const hi = prev[Math.min(raw.length - 1, i + 2)];
      raw[i] = { x: (lo.x + prev[i - 1].x + prev[i].x * 2 + prev[i + 1].x + hi.x) / 6, y: (lo.y + prev[i - 1].y + prev[i].y * 2 + prev[i + 1].y + hi.y) / 6 };
    }
  }
  let total = 0;
  const along = raw.map((p, i) => (i ? (total += Math.hypot(p.x - raw[i - 1].x, p.y - raw[i - 1].y)) : 0));
  const p1 = rnd() * 6.28;
  const p2 = rnd() * 6.28;
  return raw.map((p, i) => {
    const a = raw[Math.max(0, i - 1)];
    const b = raw[Math.min(raw.length - 1, i + 1)];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / len;
    const ny = (b.x - a.x) / len;
    const t = total ? along[i] / total : 0;
    // two slow waves, fading to nothing at each end
    const off = wander * Math.sin(Math.PI * t) ** 0.6 * (0.62 * Math.sin((along[i] / (wander * 14 + 1)) * 6.28 + p1) + 0.38 * Math.sin((along[i] / (wander * 6 + 1)) * 6.28 + p2));
    return { x: p.x + nx * off, y: p.y + ny * off, nx, ny, s: along[i] };
  });
}

/** A closed loop through points as one flowing curve (each point a control, the curve passing midway between neighbors). */
function loop(pts: [number, number][]): string {
  const n = pts.length;
  if (n < 3) return "";
  const mid = (i: number) => [(pts[i][0] + pts[(i + 1) % n][0]) / 2, (pts[i][1] + pts[(i + 1) % n][1]) / 2];
  const m0 = mid(n - 1);
  let d = `M${n2(m0[0])} ${n2(m0[1])}`;
  for (let i = 0; i < n; i++) {
    const m = mid(i);
    d += `Q${n2(pts[i][0])} ${n2(pts[i][1])} ${n2(m[0])} ${n2(m[1])}`;
  }
  return d + "Z";
}

/** A band along a course, as wide at each step as `half` says: down one side and back up the other. */
function band(c: Step[], half: (st: Step, i: number) => number, shift = 0): string {
  return ribbon(c, (st, i) => shift - half(st, i), (st, i) => shift + half(st, i));
}

/** A ribbon along a course between two sideways offsets that may differ at every step: an edge that is wider here, thinner there. */
function ribbon(c: Step[], lo: (st: Step, i: number) => number, hi: (st: Step, i: number) => number): string {
  const out: [number, number][] = [];
  const back: [number, number][] = [];
  c.forEach((st, i) => {
    const a = hi(st, i);
    const b = lo(st, i);
    out.push([st.x + st.nx * a, st.y + st.ny * a]);
    back.unshift([st.x + st.nx * b, st.y + st.ny * b]);
  });
  return loop([...out, ...back]);
}

/** Which way the course is turning at a step: positive when it bends toward its own right-hand side. */
function bend(c: Step[], i: number): number {
  const a = c[Math.max(0, i - 3)];
  const b = c[i];
  const e = c[Math.min(c.length - 1, i + 3)];
  return (b.x - a.x) * (e.y - b.y) - (b.y - a.y) * (e.x - b.x);
}

/** A few short glints of light lying along the water, each its own length, never a ruled dash. */
function glints(c: Step[], rnd: () => number, reach: (st: Step) => number, every: number): string {
  let d = "";
  for (let i = 2 + Math.floor(rnd() * every); i < c.length - 3; i += every + Math.floor(rnd() * every)) {
    const len = 1 + Math.floor(rnd() * 3);
    const off = (rnd() - 0.5) * 1.1;
    for (let k = 0; k <= len && i + k < c.length; k++) {
      const st = c[i + k];
      const h = reach(st) * off;
      d += `${k ? "L" : "M"}${n2(st.x + st.nx * h)} ${n2(st.y + st.ny * h)}`;
    }
  }
  return d;
}

/** The middle of a course, moved sideways by `shift`, as an open line. */
const thread = (c: Step[], shift = 0) => {
  const q = c.map((st) => [st.x + st.nx * shift, st.y + st.ny * shift]);
  let d = `M${n2(q[0][0])} ${n2(q[0][1])}`;
  for (let i = 1; i < q.length - 1; i++) d += `Q${n2(q[i][0])} ${n2(q[i][1])} ${n2((q[i][0] + q[i + 1][0]) / 2)} ${n2((q[i][1] + q[i + 1][1]) / 2)}`;
  return `${d}L${n2(q[q.length - 1][0])} ${n2(q[q.length - 1][1])}`;
};

export const LineMarks = memo(
  function LineMarks({ item, season, ink, w, d, art, fall }: LineProps) {
    const pts = item.path;
    if (!pts || pts.length < 2) return null;
    const u = larger(w, d) / 100;
    const later = item.when === "later";
    const fade = later ? 0.6 : undefined;
    const winter = season === "winter";
    const round = { fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
    const rnd = rng(`line:${item.id}`);
    let body: ReactNode = null;

    if (item.role === "creek") {
      const c = course(pts, 0.9 * u, 1.3 * u, `creek:${item.id}`);
      const ph = rnd() * 6.28;
      // pools and riffles: the water is never one width for long
      // (between about 70 and 130 percent of itself, with a wider pool now and then)
      // (slow swells, from about 70 to 130 percent of itself along its length, and wider still at a pool)
      const wide = (st: Step) => u * 0.9 * Math.max(0.6, 1 + 0.27 * Math.sin(st.s / (1.9 * u) + ph) + 0.15 * Math.sin(st.s / (4.7 * u) + ph * 3) + 0.55 * Math.max(0, Math.sin(st.s / (8 * u) + ph * 2)) ** 3);
      // the green of the bank is never one width either, and never the same on both sides
      const p2 = rnd() * 6.28;
      // (from next to nothing to several meters, wandering, with a ragged outer edge)
      const mossL = (st: Step) => u * Math.max(0.35, 1.5 + 1.0 * Math.sin(st.s / (2.6 * u) + p2) + 0.55 * Math.sin(st.s / (0.9 * u) + p2 * 2) + 0.3 * Math.sin(st.s / (0.45 * u) + ph));
      const mossR = (st: Step) => u * Math.max(0.35, 1.5 + 1.0 * Math.sin(st.s / (3.0 * u) + p2 * 1.7) + 0.55 * Math.sin(st.s / (1.1 * u) + ph) + 0.3 * Math.sin(st.s / (0.5 * u) + p2));
      const stones: Point[] = [];
      const riffles: string[] = [];
      c.forEach((st, i) => {
        const h = wide(st);
        if (i % 3 === 1 && rnd() < 0.55) {
          const side = rnd() < 0.5 ? -1 : 1;
          stones.push({ x: st.x + st.nx * side * (h + (rnd() - 0.2) * 0.3 * u), y: st.y + st.ny * side * (h + (rnd() - 0.2) * 0.3 * u) });
        }
        // where the stream is narrow it runs fast over stones: short bright marks across it
        if (h < 0.66 * u && i % 2 === 0) riffles.push(`M${n2(st.x - st.nx * h * 0.6)} ${n2(st.y - st.ny * h * 0.6)}L${n2(st.x + st.nx * h * 0.6)} ${n2(st.y + st.ny * h * 0.6)}`);
      });
      if (ink) {
        body = (
          <>
            <path d={band(c, wide)} fill="#ffffff" stroke={INK} strokeWidth={n2(0.2 * u)} strokeLinejoin="round" />
            <path d={glints(c, rnd, (st) => wide(st) * 0.6, 4)} stroke={INK} strokeWidth={n2(0.12 * u)} strokeOpacity={0.7} {...round} />
            <path d={dotsPath(stones)} stroke={INK} strokeWidth={n2(0.3 * u)} {...round} />
          </>
        );
      } else {
        const bank: ReactNode[] = [];
        const edgeKind = winter ? "edge-winter" : "edge";
        const painting = !!art && !!anyOf(art, edgeKind, rng("probe"));
        let tufts = "";
        c.forEach((st, i) => {
          if (i % 2) return;
          // reeds and rushes crowd the inside of a bend, where the water slows; the outside bank is cut cleaner
          const turn = bend(c, i);
          const inner = Math.abs(turn) > 0.4 * u * u ? Math.sign(turn) : 0;
          for (const side of [-1, 1]) {
            if (rnd() < (inner === side ? 0.04 : inner === -side ? 0.62 : 0.34)) continue;
            const far = wide(st) + (inner === side ? 0.15 + rnd() * 0.5 : 0.35 + rnd() * 0.7) * u;
            const x = st.x + st.nx * side * far;
            const y = st.y + st.ny * side * far;
            if (painting) bank.push(painted(art!, anyOf(art, edgeKind, rnd) as string, x, y, { size: (1.5 + rnd() * 1.1) * u }, `b${i}${side}`));
            else tufts += dab(x, y, (0.5 + rnd() * 0.4) * u, (0.4 + rnd() * 0.4) * u, rnd, 5, 0.3) + tuft(x, y, 0.9 * u, rnd, 3, 0.9, rnd() * 6.28);
          }
        });
        // a willow or an alder leans over the water here and there
        const trees: ReactNode[] = [];
        if (art && !winter) {
          for (let i = 6; i < c.length - 4; i += 11 + Math.floor(rnd() * 6)) {
            const st = c[i];
            const side = rnd() < 0.5 ? -1 : 1;
            const name = nearest(art, "broad", season === "autumn" ? "#d9b446" : "#74a04c", rnd, 90);
            if (name) trees.push(painted(art, name, st.x + st.nx * side * (wide(st) + 2 * u), st.y + st.ny * side * (wide(st) + 2 * u), { size: (3.6 + rnd() * 1.6) * u, turn: Math.floor(rnd() * 4), opacity: 0.92 }, `t${i}`));
          }
        }
        body = (
          <>
            {/* a mossy bank of uneven width, soft at its outer edge, then the wet margin, the water and its lighter heart */}
            <path d={ribbon(c, (st) => -(wide(st) + mossL(st) + 0.5 * u), (st) => wide(st) + mossR(st) + 0.5 * u)} fill={winter ? "#d5dccb" : season === "autumn" ? "#a9ad62" : "#8fb062"} fillOpacity={0.22} />
            <path d={ribbon(c, (st) => -(wide(st) + mossL(st)), (st) => wide(st) + mossR(st))} fill={winter ? "#d5dccb" : season === "autumn" ? "#a9ad62" : "#8fb062"} fillOpacity={0.36} />
            <path d={ribbon(c, (st) => -(wide(st) + mossL(st) * 0.45), (st) => wide(st) + mossR(st) * 0.45)} fill={winter ? "#c9d4c4" : season === "autumn" ? "#9aa552" : "#7fa858"} fillOpacity={0.34} />
            {/* the water's edge is soft: a breath of deeper blue, never a ruled line */}
            <path d={band(c, (st) => wide(st) + 0.3 * u)} fill={winter ? "#a9c8cf" : "#6f9fae"} fillOpacity={0.16} />
            <path d={band(c, (st) => wide(st) + 0.13 * u)} fill={winter ? "#a9c8cf" : "#6f9fae"} fillOpacity={0.4} />
            <path d={band(c, wide)} fill={winter ? WATER.ice : LINE.creek} />
            <path d={band(c, (st) => wide(st) * 0.72, 0.04 * u)} fill={winter ? "#eef5f6" : LINE.creekLight} fillOpacity={0.4} />
            <path d={band(c, (st) => wide(st) * 0.42, 0.1 * u)} fill={winter ? "#eef5f6" : LINE.creekLight} fillOpacity={0.7} />
            {/* light on the water: a few short glints of their own lengths, never a ruled dash down the middle */}
            {!winter && <path className="wr-glints" d={glints(c, rnd, (st) => wide(st) * 0.6, 7)} stroke="#e9f4f2" strokeWidth={n2(0.16 * u)} strokeOpacity={0.75} {...round} />}
            {!winter && riffles.length > 0 && <path d={riffles.join("")} stroke="#ffffff" strokeWidth={n2(0.13 * u)} strokeOpacity={0.6} {...round} />}
            <path d={dotsPath(stones)} stroke="#9a9484" strokeWidth={n2(0.55 * u)} {...round} />
            <path d={dotsPath(stones.map((p) => ({ x: p.x - 0.08 * u, y: p.y - 0.1 * u })))} stroke="#cfcabb" strokeWidth={n2(0.26 * u)} {...round} />
            {tufts && <path d={tufts} fill="#6f9a4a" fillOpacity={0.8} stroke="#5f8a45" strokeWidth={n2(0.12 * u)} strokeLinecap="round" />}
            {bank}
            {trees}
          </>
        );
      }
    } else if (item.role === "swale") {
      const c = course(pts, 0.9 * u, 0.5 * u, `swale:${item.id}`);
      const sp = rnd() * 6.28;
      // (slow swells only: a quick one, cut into short steps, would come out as corners)
      const swell = (st: Step) => 1 + 0.2 * Math.sin(st.s / (3.3 * u) + sp) + 0.1 * Math.sin(st.s / (2.2 * u) + sp * 2);
      // the mound belongs on the downhill side: when the land's slope is known it is put there, and otherwise it stays to the right of the way the line was drawn
      let side = 1;
      if (fall !== null && fall !== undefined) {
        const m = c[Math.floor(c.length / 2)];
        if (m.nx * Math.sin((fall * Math.PI) / 180) - m.ny * Math.cos((fall * Math.PI) / 180) < 0) side = -1;
      }
      const reach = 1.9 * u * side;
      const sills: string[] = [];
      const hachure: string[] = [];
      c.forEach((st, i) => {
        if (i % 14 === 7) sills.push(`M${n2(st.x - st.nx * 0.3 * u)} ${n2(st.y - st.ny * 0.3 * u)}h0M${n2(st.x + st.nx * 0.24 * u + st.ny * 0.2 * u)} ${n2(st.y + st.ny * 0.24 * u - st.nx * 0.2 * u)}h0`);
        hachure.push(`M${n2(st.x + st.nx * (reach + 0.5 * u * side))} ${n2(st.y + st.ny * (reach + 0.5 * u * side))}l${n2(st.nx * 0.9 * u * side)} ${n2(st.ny * 0.9 * u * side)}`);
      });
      if (ink) {
        body = (
          <>
            <path d={thread(c, -0.6 * u * side)} stroke={INK} strokeWidth={n2(0.2 * u)} {...round} />
            <path d={thread(c, 0.6 * u * side)} stroke={INK} strokeWidth={n2(0.12 * u)} strokeOpacity={0.6} {...round} />
            <path d={thread(c, reach)} stroke={INK} strokeWidth={n2(0.22 * u)} {...round} />
            <path d={hachure.join("")} stroke={INK} strokeWidth={n2(0.14 * u)} {...round} />
          </>
        );
      } else {
        // the mound is where the trees go: a small crown every few meters, herbs between
        const planted: ReactNode[] = [];
        let herbs = "";
        for (let i = 2; i < c.length - 1; i += 4) {
          const st = c[i];
          const x = st.x + st.nx * (reach + (rnd() - 0.5) * 0.5 * u);
          const y = st.y + st.ny * (reach + (rnd() - 0.5) * 0.5 * u);
          const leaf = winter ? null : season === "autumn" ? ["#d9b446", "#c9893a", "#b8562f"][i % 3] : ["#74a04c", "#5f8a42", "#8ab45a"][i % 3];
          const name = art && leaf ? nearest(art, (i >> 2) % 2 ? "shrub" : "broad", leaf, rnd, 90) : art && winter ? anyOf(art, "bare", rnd) : null;
          if (art && name) planted.push(painted(art, name, x, y, { size: ((i >> 2) % 2 ? 2.1 : 3.3) * u * (0.85 + rnd() * 0.3), turn: Math.floor(rnd() * 4) }, i));
          else herbs += dab(x, y, (0.9 + rnd() * 0.5) * u, (0.8 + rnd() * 0.5) * u, rnd, 7, 0.22);
        }
        // an earthwork has no cut ends: the trough and its mound thin away to nothing where they stop
        const total = c[c.length - 1].s || 1;
        const taper = (st: Step) => Math.min(1, Math.sqrt(Math.min(st.s, total - st.s) / (2.2 * u)));
        body = (
          <>
            {/* faint lines of level ground on each side: a swale lies on contour */}
            <path d={thread(c, -4.2 * u * side) + thread(c, reach + 4.4 * u * side)} stroke={SEPIA} strokeWidth={n2(0.12 * u)} strokeOpacity={0.2} strokeDasharray={`${n2(0.2 * u)} ${n2(1.1 * u)}`} {...round} />
            {/* the mound on the downhill side: pale turned earth, soft at its edges */}
            <path d={band(c, (st) => 1.3 * u * taper(st) * swell(st), reach)} fill={LINE.berm} fillOpacity={0.2} />
            <path d={band(c, (st) => 0.95 * u * taper(st) * swell(st), reach)} fill="#e6d9b4" fillOpacity={winter ? 0.6 : 0.8} />
            {/* the trough: a soft hollow of damp, darker green that holds the rain */}
            <path d={band(c, (st) => 1.25 * u * taper(st) * (2 - swell(st)))} fill={winter ? "#aab8a8" : "#5d7a4a"} fillOpacity={0.26} />
            <path d={band(c, (st) => 0.72 * u * taper(st) * (2 - swell(st)))} fill={winter ? "#9fb0a6" : "#5d7a4a"} fillOpacity={0.5} />
            <path className="wr-glints" d={glints(c, rnd, () => 0.3 * u, 9)} stroke={winter ? "#eef5f6" : "#cfe6e4"} strokeWidth={n2(0.2 * u)} strokeOpacity={0.6} {...round} />
            <path d={sills.join("")} stroke="#8a7a5a" strokeWidth={n2(0.4 * u)} strokeOpacity={0.5} {...round} />
            {herbs && <path d={herbs} fill={winter ? "#b9b48a" : "#6f9a4a"} fillOpacity={0.8} />}
            {planted}
          </>
        );
      }
    } else {
      const dd = smoothPath(pts.length === 2 ? course(pts, 6 * u, 0, `path:${item.id}`) : pts);
      const line = pts.length === 2 ? course(pts, 6 * u, 0, `path:${item.id}`) : pts;
      body = ink ? (
        <>
          <path d={dd} stroke={INK} strokeWidth={n2(2.1 * u)} {...round} />
          <path d={dd} stroke="#ffffff" strokeWidth={n2(1.75 * u)} {...round} />
          <path d={dd} stroke={INK} strokeWidth={n2(0.3 * u)} strokeDasharray={`${n2(0.1 * u)} ${n2(1.2 * u)}`} strokeOpacity={0.7} {...round} />
        </>
      ) : (
        <>
          <path d={dd} stroke={LINE.pathEdge} strokeWidth={n2(2.3 * u)} strokeOpacity={0.5} {...round} />
          <path d={dd} stroke={LINE.path} strokeWidth={n2(1.8 * u)} {...round} />
          <path d={smoothPath(offsetLine(line, 0.35 * u))} stroke="#a3855a" strokeWidth={n2(0.42 * u)} strokeDasharray={`${n2(0.1 * u)} ${n2(1.3 * u)}`} strokeOpacity={0.8} {...round} />
          <path d={smoothPath(offsetLine(line, -0.35 * u))} stroke={SEPIA} strokeWidth={n2(0.3 * u)} strokeDasharray={`${n2(0.1 * u)} ${n2(1.3 * u)}`} strokeDashoffset={n2(0.65 * u)} strokeOpacity={0.45} {...round} />
        </>
      );
    }
    return (
      <g pointerEvents="none" data-item={item.id} data-line={item.role} opacity={fade}>
        {body}
      </g>
    );
  },
  (a, b) => sameItem(a.item, b.item) && a.season === b.season && a.ink === b.ink && a.w === b.w && a.d === b.d && a.art === b.art && a.fall === b.fall,
);
