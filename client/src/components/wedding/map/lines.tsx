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

/** A band along a course, as wide at each step as `half` says: down one side and back up the other. */
function band(c: Step[], half: (st: Step, i: number) => number, shift = 0): string {
  let out = "";
  let back = "";
  c.forEach((st, i) => {
    const h = half(st, i);
    out += `${i ? "L" : "M"}${n2(st.x + st.nx * (shift + h))} ${n2(st.y + st.ny * (shift + h))}`;
    back = `L${n2(st.x + st.nx * (shift - h))} ${n2(st.y + st.ny * (shift - h))}${back}`;
  });
  return `${out}${back}Z`;
}

/** The middle of a course, moved sideways by `shift`, as an open line. */
const thread = (c: Step[], shift = 0) => c.map((st, i) => `${i ? "L" : "M"}${n2(st.x + st.nx * shift)} ${n2(st.y + st.ny * shift)}`).join("");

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
      const wide = (st: Step) => u * (0.78 + 0.3 * Math.sin(st.s / (5.5 * u) + ph) + 0.34 * Math.max(0, Math.sin(st.s / (13 * u) + ph * 2)) ** 3);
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
            <path d={thread(c)} stroke={INK} strokeWidth={n2(0.13 * u)} strokeDasharray={`${n2(1.2 * u)} ${n2(0.9 * u)} ${n2(0.4 * u)} ${n2(0.9 * u)}`} strokeOpacity={0.7} {...round} />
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
          for (const side of [-1, 1]) {
            if (rnd() < 0.3) continue;
            const far = wide(st) + (0.35 + rnd() * 0.7) * u;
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
            <path d={band(c, (st) => wide(st) + 1.05 * u)} fill={winter ? "#d5dccb" : season === "autumn" ? "#a9ad62" : "#8fb062"} fillOpacity={0.62} />
            <path d={band(c, (st) => wide(st) + 0.3 * u)} fill={winter ? "#a9c8cf" : LINE.creekEdge} fillOpacity={0.9} />
            <path d={band(c, wide)} fill={winter ? WATER.ice : LINE.creek} />
            <path d={band(c, (st) => wide(st) * 0.46, 0.08 * u)} fill={winter ? "#eef5f6" : LINE.creekLight} fillOpacity={0.85} />
            {!winter && <path d={thread(c, 0.12 * u)} stroke="#ffffff" strokeWidth={n2(0.14 * u)} strokeDasharray={`${n2(0.9 * u)} ${n2(2.2 * u)}`} strokeOpacity={0.85} {...round} />}
            {!winter && riffles.length > 0 && <path d={riffles.join("")} stroke="#ffffff" strokeWidth={n2(0.16 * u)} strokeOpacity={0.9} {...round} />}
            <path d={dotsPath(stones)} stroke="#9a9484" strokeWidth={n2(0.55 * u)} {...round} />
            <path d={dotsPath(stones.map((p) => ({ x: p.x - 0.08 * u, y: p.y - 0.1 * u })))} stroke="#cfcabb" strokeWidth={n2(0.26 * u)} {...round} />
            {tufts && <path d={tufts} fill="#6f9a4a" fillOpacity={0.8} stroke="#5f8a45" strokeWidth={n2(0.12 * u)} strokeLinecap="round" />}
            {bank}
            {trees}
          </>
        );
      }
    } else if (item.role === "swale") {
      const c = course(pts, 1.4 * u, 0.5 * u, `swale:${item.id}`);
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
        if (i % 9 === 5) sills.push(`M${n2(st.x - st.nx * 0.9 * u)} ${n2(st.y - st.ny * 0.9 * u)}L${n2(st.x + st.nx * 0.9 * u)} ${n2(st.y + st.ny * 0.9 * u)}`);
        hachure.push(`M${n2(st.x + st.nx * (reach + 0.5 * u * side))} ${n2(st.y + st.ny * (reach + 0.5 * u * side))}l${n2(st.nx * 0.9 * u * side)} ${n2(st.ny * 0.9 * u * side)}`);
      });
      if (ink) {
        body = (
          <>
            <path d={thread(c)} stroke={INK} strokeWidth={n2(0.45 * u)} strokeDasharray={`${n2(1.8 * u)} ${n2(1 * u)}`} {...round} />
            <path d={thread(c, reach)} stroke={INK} strokeWidth={n2(0.22 * u)} {...round} />
            <path d={hachure.join("")} stroke={INK} strokeWidth={n2(0.14 * u)} {...round} />
          </>
        );
      } else {
        // the mound is where the trees go: a small crown every few meters, herbs between
        const planted: ReactNode[] = [];
        let herbs = "";
        for (let i = 2; i < c.length - 1; i += 3) {
          const st = c[i];
          const x = st.x + st.nx * (reach + (rnd() - 0.5) * 0.5 * u);
          const y = st.y + st.ny * (reach + (rnd() - 0.5) * 0.5 * u);
          const leaf = winter ? null : season === "autumn" ? ["#d9b446", "#c9893a", "#b8562f"][i % 3] : ["#74a04c", "#5f8a42", "#8ab45a"][i % 3];
          const name = art && leaf ? nearest(art, i % 2 ? "shrub" : "broad", leaf, rnd, 90) : art && winter ? anyOf(art, "bare", rnd) : null;
          if (art && name) planted.push(painted(art, name, x, y, { size: (i % 2 ? 2.1 : 3.3) * u * (0.85 + rnd() * 0.3), turn: Math.floor(rnd() * 4) }, i));
          else herbs += dab(x, y, (0.9 + rnd() * 0.5) * u, (0.8 + rnd() * 0.5) * u, rnd, 7, 0.22);
        }
        body = (
          <>
            {/* faint lines of level ground on each side: a swale lies on contour */}
            <path d={thread(c, -4.2 * u * side) + thread(c, reach + 4.4 * u * side)} stroke={SEPIA} strokeWidth={n2(0.12 * u)} strokeOpacity={0.22} strokeDasharray={`${n2(0.2 * u)} ${n2(1.1 * u)}`} {...round} />
            <path d={band(c, () => 1.05 * u, reach)} fill={LINE.berm} fillOpacity={0.6} />
            <path d={band(c, () => 0.5 * u, reach - 0.2 * u * side)} fill="#c9b386" fillOpacity={0.6} />
            <path d={band(c, () => 1.0 * u)} fill={winter ? "#b9c2b0" : "#7f9a5e"} fillOpacity={0.7} />
            <path d={band(c, () => 0.48 * u)} fill={winter ? "#a9b8ae" : "#5f8058"} fillOpacity={0.62} />
            <path d={thread(c)} stroke={winter ? "#eef5f6" : "#bfe0e8"} strokeWidth={n2(0.24 * u)} strokeDasharray={`${n2(1.5 * u)} ${n2(2.4 * u)}`} strokeOpacity={0.85} {...round} />
            <path d={sills.join("")} stroke="#8a7a5a" strokeWidth={n2(0.3 * u)} {...round} />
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
