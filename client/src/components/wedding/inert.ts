/*
 * Lane 4: `inert` set by more than one part of the page at once (the map's full screen keeps the page behind it out of
 * reach, a thing's sheet keeps what it covers out of reach), each holding it for itself. An element stays inert while any
 * part still holds it, so one part letting go never frees what another still needs held. An element the page made inert
 * on its own is left to the page: no part takes hold of it, and none frees it.
 */

const holders = new Map<Element, Set<object>>();

/** Hold `el` inert for `by`. False when the page itself made it inert, so it is not `by`'s to free. */
export function holdInert(el: Element, by: object): boolean {
  let set = holders.get(el);
  if (!set) {
    if (el.hasAttribute("inert")) return false;
    set = new Set();
    holders.set(el, set);
    el.setAttribute("inert", "");
  }
  set.add(by);
  return true;
}

/** Let go of `el` for `by`; it is freed once nothing holds it. */
export function releaseInert(el: Element, by: object): void {
  const set = holders.get(el);
  if (!set) return;
  set.delete(by);
  if (!set.size) {
    holders.delete(el);
    el.removeAttribute("inert");
  }
}
