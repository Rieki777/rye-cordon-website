/*
 * Whether a thing in the design is the very one this person sent. When an answer is lost the server may have kept what was
 * sent, so the design is looked through before it is sent again. A wrong yes drops something the person placed while the page
 * says it was placed; a wrong no leaves two, which can be seen and undone. So everything that was chosen has to match, and
 * anything in doubt is a no. (The server keeps a spot and a size as they were sent: shared/wedding/apply.ts, makeItem.)
 */

import type { ItemIn } from "@shared/wedding/steps";
import type { Item, Point, Seat } from "@shared/wedding/types";

/** the same number, but for what writing it down and reading it again can change */
const same = (a: number | undefined, b: number | undefined) => a === b || (a !== undefined && b !== undefined && Math.abs(a - b) < 0.005);
const samePoint = (a?: Point, b?: Point) => same(a?.x, b?.x) && same(a?.y, b?.y);

type Asked = Pick<ItemIn, "role" | "plantId" | "custom" | "at" | "row" | "area" | "grove" | "remembrance">;

/** Two requests for one thing: the same kind and plant (a plant of one's own by its name and its size), spot and size. */
export function sameRequest(a: Asked, b: Asked): boolean {
  return (
    a.role === b.role &&
    a.plantId === b.plantId &&
    a.custom?.name === b.custom?.name &&
    same(a.custom?.crownM, b.custom?.crownM) &&
    same(a.custom?.heightM, b.custom?.heightM) &&
    samePoint(a.at, b.at) &&
    samePoint(a.row, b.row) &&
    same(a.area?.w, b.area?.w) &&
    same(a.area?.h, b.area?.h) &&
    !!a.grove === !!b.grove &&
    !!a.remembrance === !!b.remembrance
  );
}

/** Is this thing of the design what this person sent: the same request, under the same name, placed by them? */
export const isWhatISent = (sent: ItemIn, now: Item, seat: Seat | null | undefined): boolean => !!seat && now.touchedBy === seat && now.label === sent.label.trim() && sameRequest(sent, now);
