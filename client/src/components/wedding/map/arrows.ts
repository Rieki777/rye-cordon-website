/*
 * Where the arrow keys go on a map, so that they reach everything on it.
 *
 * An arrow goes to the nearest thing that way (stepFocus in model.ts). Left at that, a thing that is nobody's nearest is
 * never come to, and of two things on one spot (the family tree in the middle of its grove) neither lies any way from the
 * other: on the sample's maps the arrows missed 11 or 12 of about 97. So whatever is missed is set into a step that passes
 * it: where an arrow went from one thing to the next, it stops at the missed one between them and then goes on, still the
 * way it was pressed. Where no step passes it (tidy rows), the shortest step to it is taken that loses nothing else. No
 * step goes against the way it was pressed, and from anything on the map everything else can be come to.
 *
 * Why the work always ends (a round that never did would freeze the page on the first arrow pressed). Count what can be come
 * to from the first thing, F, and what can come back to it, B; neither can pass the number of things. setIn puts a thing not
 * yet come to between two steps of one that is, so all that was come to still is, by way of it: F grows, whatever B does (the
 * only step it writes over is the missed thing's own, which nothing come to had used). joinUp is taken only when neither F
 * nor B falls and one of them grows. So every round raises F, or keeps F and raises B, and there are only so many of those;
 * a round that can do neither is the last.
 */

import { stepFocus, type Foot } from "./model";

export const WAYS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
/** closer than this, in meters, two things stand on one spot */
const SPOT = 0.01;

/** For each thing, where each of the four ways (right, left, down, up) goes; null where nothing lies that way. */
export type Steps = Map<string, (string | null)[]>;

export function arrowSteps(feet: Foot[]): Steps {
  const at = new Map(feet.map((f, i) => [f.id, { x: f.cx, y: f.cy, i }]));
  const steps: Steps = new Map(feet.map((f) => [f.id, WAYS.map(([dx, dy]) => stepFocus(f.id, dx, dy, feet))]));
  if (feet.length < 2) return steps;

  /** How far `b` is from `a` along a way and across it. Things on one spot follow each other in the map's own order; null when `b` lies the other way. */
  const from = (a: string, b: string, way: number): { along: number; across: number } | null => {
    const p = at.get(a)!;
    const q = at.get(b)!;
    const [dx, dy] = WAYS[way];
    const along = (q.x - p.x) * dx + (q.y - p.y) * dy;
    const across = Math.abs((q.x - p.x) * dy - (q.y - p.y) * dx);
    if (Math.abs(along) <= SPOT && across <= SPOT) return (q.i - p.i) * (dx + dy) > 0 ? { along: 0, across: 0 } : null;
    return along > SPOT ? { along, across } : null;
  };
  const cost = (s: { along: number; across: number }) => s.along + s.across * 2;

  const walk = (start: string, next: (id: string) => Iterable<string | null>) => {
    const seen = new Set([start]);
    for (const id of seen) for (const to of next(id)) if (to) seen.add(to);
    return seen;
  };
  const forward = (start: string) => walk(start, (id) => steps.get(id)!);
  const backward = (start: string) => {
    const into = new Map<string, string[]>(feet.map((f) => [f.id, []]));
    for (const [id, tos] of steps) for (const to of tos) if (to) into.get(to)!.push(id);
    return walk(start, (id) => into.get(id)!);
  };

  /** Set `id` into the step it lengthens least, among those that start in `where`; its own step that way then goes on to where that step went. */
  const setIn = (id: string, where: Set<string>): boolean => {
    let best: { a: string; way: number; on: string | null; more: number } | null = null;
    for (const a of where) {
      if (a === id) continue;
      for (let way = 0; way < WAYS.length; way++) {
        const to = from(a, id, way);
        if (!to) continue;
        const on = steps.get(a)![way];
        if (on === id) continue;
        const rest = on ? from(id, on, way) : null;
        if (on && !rest) continue; // it lies past that one: a later step passes it
        const more = cost(to) + (rest ? cost(rest) - cost(from(a, on!, way) ?? { along: 0, across: 0 }) : 0);
        if (!best || more < best.more) best = { a, way, on, more };
      }
    }
    if (!best) return false;
    steps.get(best.a)![best.way] = id;
    if (best.on) steps.get(id)![best.way] = best.on;
    return true;
  };

  const start = feet[0].id;
  /**
   * Where nothing can be set in (in tidy rows a missed thing lies level with every next one): the shortest step from one of
   * `some` to one of `others` that lets more be come to, or more come back, and takes nothing from either.
   */
  const joinUp = (some: Iterable<string>, others: string[]): boolean => {
    const tries: { a: string; way: number; to: string; far: number }[] = [];
    for (const a of some)
      for (const to of others)
        for (let way = 0; way < WAYS.length; way++) {
          const s = a === to ? null : from(a, to, way);
          // an arrow that did nothing is used before one that went somewhere
          if (s && steps.get(a)![way] !== to) tries.push({ a, way, to, far: cost(s) + (steps.get(a)![way] ? 1e6 : 0) });
        }
    tries.sort((x, y) => x.far - y.far);
    const to0 = forward(start).size;
    const back0 = backward(start).size;
    for (const t of tries) {
      const went = steps.get(t.a)!;
      const was = went[t.way];
      went[t.way] = t.to;
      const to = forward(start).size;
      const back = to < to0 ? 0 : backward(start).size;
      if (to >= to0 && back >= back0 && to + back > to0 + back0) return true;
      went[t.way] = was;
    }
    return false;
  };

  // everything is come to from the first thing
  for (let seen = forward(start); seen.size < feet.length; seen = forward(start)) {
    const missed = feet.filter((f) => !seen.has(f.id)).map((f) => f.id);
    if (!setIn(missed[0], seen) && !joinUp(seen, missed)) break;
  }
  // and the first thing from everything
  for (let back = backward(start); back.size < feet.length; back = backward(start)) {
    const away = feet.filter((f) => !back.has(f.id)).map((f) => f.id);
    if (!joinUp(away, [...back])) break;
  }
  return steps;
}
