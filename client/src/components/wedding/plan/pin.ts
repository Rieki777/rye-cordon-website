/*
 * Whether a map pinned at the top of a phone's screen (sticky) leaves enough
 * room under it. The design stage asks first (DesignStage.tsx), and "Where your
 * things go" asks the same: on a short screen (a phone turned sideways, or a
 * page zoomed to 200 percent) the map scrolls with the page instead.
 */

export interface PinRule {
  /** below this window height the map is never pinned */
  minH: number;
  /** the share of the window the part under the pinned map keeps, at the least */
  left: number;
}

/**
 * `h` is the window's height, `bar` the site's own pinned bar, `block` the pinned
 * part's height. `was` is the answer last time: a little give either way, so a
 * line under the map that comes and goes never flips it back and forth.
 */
export function shouldPin(h: number, bar: number, block: number, was: boolean, rule: PinRule): boolean {
  const room = h - bar - block;
  return h >= rule.minH && room >= h * (was ? rule.left - 0.02 : rule.left + 0.02);
}
