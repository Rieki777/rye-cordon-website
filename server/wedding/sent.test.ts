/*
 * What this person sent, told from everything else in the design (client/src/components/wedding/plan/sent.ts), over the
 * server's own rules: a thing is sent, kept as the server keeps it, and looked for. A wrong yes drops what someone placed.
 */

import { describe, expect, it } from "vitest";
import { isWhatISent, sameRequest } from "../../client/src/components/wedding/plan/sent";
import type { ItemIn } from "../../shared/wedding/steps";
import type { Actor } from "../../shared/wedding/types";
import { PA, PB, freshWedding, run } from "./testkit";

const docs = freshWedding();
const keptAs = (item: ItemIn, who: Actor) => {
  const r = run(docs, { step: "item.add", item }, who);
  return r.docs.plan.items.find((i) => i.id === r.id)!;
};
const berries: ItemIn = { role: "berry", plantId: "blackcurrant", label: " an area of blackcurrants ", at: { x: 41.37219, y: 27.0000001 }, area: { w: 24, h: 18.3 }, qty: 60, when: "day", gift: { open: true } };
const own = (name: string): ItemIn => ({ ...berries, plantId: undefined, custom: { name, crownM: 4, heightM: 5 }, label: "an area of my own" });

describe("what this person sent", () => {
  it("is known again as the server keeps it", () => {
    for (const sent of [berries, own("Quince"), { ...berries, area: undefined, row: { x: 50, y: 27 } }, { ...berries, plantId: undefined, role: "zone" as const, grove: true, label: "the family grove" }]) expect(isWhatISent(sent, keptAs(sent, PA), "a"), sent.label).toBe(true);
  });
  it("is never the other partner's, even the same in every way", () => {
    expect(isWhatISent(berries, keptAs(berries, PB), "a")).toBe(false);
    expect(isWhatISent(berries, keptAs(berries, PA), null)).toBe(false);
  });
  it("is not one of another size, plant, name, kind or spot, however near", () => {
    const others: [string, ItemIn][] = [
      ["another size", { ...berries, area: { w: 20, h: 15 } }],
      ["another plant", { ...berries, plantId: "raspberry" }],
      ["a hand's width away", { ...berries, at: { x: 41.47219, y: 27 } }],
      ["another name", { ...berries, label: "another area of blackcurrants" }],
      ["no area", { ...berries, area: undefined }],
    ];
    for (const [what, item] of others) expect(isWhatISent(berries, keptAs(item, PA), "a"), what).toBe(false);
    expect(isWhatISent(own("Medlar"), keptAs(own("Quince"), PA), "a"), "another plant of one's own").toBe(false);
  });
  it("a request made again is the same one only when nothing chosen has changed; its name may have", () => {
    expect(sameRequest(berries, { ...berries, label: "another area" })).toBe(true);
    expect(sameRequest(berries, { ...berries, area: { w: 24, h: 18 } })).toBe(false);
    expect(sameRequest(own("Quince"), own("Medlar"))).toBe(false);
    expect(sameRequest(own("Quince"), { ...own("Quince"), custom: { name: "Quince", crownM: 6, heightM: 5 } })).toBe(false);
  });
});
