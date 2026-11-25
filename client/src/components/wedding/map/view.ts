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
