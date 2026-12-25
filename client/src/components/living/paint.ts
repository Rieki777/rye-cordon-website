/* The scroll painting publishes how far it has traveled, so plants can grow
 * in the painted land and travel with it. */
type Listener = (offset: number, height: number) => void;
const listeners = new Set<Listener>();
/** bump when the paintings change, so cached copies (7 days) are not shown */
export const PAINT_V = "lum1";

/** `left`: how much of the painting stands beyond the screen's left edge (a phone sees the middle of a wider picture) */
export const paint = { offset: 0, height: 0, width: 0, left: 0 };
export function publishPaint(offset: number, height: number, width: number, left: number) {
  paint.offset = offset;
  paint.height = height;
  paint.width = width;
  paint.left = left;
  listeners.forEach((l) => l(offset, height));
}
export function onPaint(l: Listener) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
