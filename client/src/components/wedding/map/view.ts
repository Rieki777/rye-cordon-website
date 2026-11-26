/*
 * Two small things a map and its frame share: how far the frame has zoomed
 * (so the map can keep its tap targets and numbers a good size on screen),
 * and a way to turn a screen tap into meters on the land.
 */

import { createContext } from "react";
import type { Point } from "@shared/wedding/types";

export const MapViewContext = createContext<{ zoom: number }>({ zoom: 1 });

/**
 * The ground picture of the wedding or design being shown, for every map on
 * the page. The store provides it, so a map shows the real land without each
 * screen having to pass it along. A map's own `ground` prop wins when given.
 */
export const GroundContext = createContext<string | null>(null);

/** The zoom steps the map reacts to, so a pinch does not redraw it on every frame. */
const STEPS = [1, 1.5, 2, 3, 4, 6, 8, 12];
export function zoomStep(zoom: number): number {
  let pick = 1;
  for (const s of STEPS) if (zoom >= s - 0.001) pick = s;
  return pick;
}

/** Turn a screen position into meters on the land, whatever the zoom, pan or page scroll. */
export function clientToLand(svg: SVGSVGElement, clientX: number, clientY: number): Point {
  const ctm = typeof svg.getScreenCTM === "function" ? svg.getScreenCTM() : null;
  if (ctm && typeof svg.createSVGPoint === "function") {
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const p = pt.matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  }
  // a plain fallback from the box and the viewBox, for environments with no CTM
  const box = svg.getBoundingClientRect();
  const vb = svg.viewBox.baseVal;
  const w = vb && vb.width ? vb.width : box.width;
  const h = vb && vb.height ? vb.height : box.height;
  return { x: ((clientX - box.left) / (box.width || 1)) * w, y: ((clientY - box.top) / (box.height || 1)) * h };
}

/**
 * Where on the map the zoom buttons look first, as fractions of its width and
 * depth: the middle of the property line's box when one is drawn, the middle
 * of the land's rectangle otherwise.
 */
export function zoomFocus(land: { widthM: number; depthM?: number; boundary?: Point[] }): { fx: number; fy: number } {
  const b = land.boundary;
  const w = Math.max(1, land.widthM);
  const d = Math.max(1, land.depthM ?? land.widthM);
  if (!b || b.length < 3) return { fx: 0.5, fy: 0.5 };
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of b) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
  return { fx: clamp01((x0 + x1) / 2 / w), fy: clamp01((y0 + y1) / 2 / d) };
}

/**
 * The view after a press of a zoom button, before it is kept inside the frame.
 * From the whole land, zooming in puts the property line's middle in the
 * middle of the frame; once someone has zoomed or moved, the zoom keeps the
 * middle of what they are looking at.
 */
export function zoomByButton(v: { s: number; x: number; y: number }, factor: number, W: number, H: number, focus: { fx: number; fy: number }, maxZoom: number): { s: number; x: number; y: number } {
  const s = Math.min(maxZoom, Math.max(1, v.s * factor));
  if (v.s <= 1.001 && factor > 1) return { s, x: W / 2 - focus.fx * W * s, y: H / 2 - focus.fy * H * s };
  const k = s / v.s;
  return { s, x: W / 2 - (W / 2 - v.x) * k, y: H / 2 - (H / 2 - v.y) * k };
}
