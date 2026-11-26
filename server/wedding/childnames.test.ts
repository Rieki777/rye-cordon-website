/*
 * A child named for a plant (Rose, Hazel, Bean) must never make a design
 * impossible to share, and a rose must stay a rose in the public copy. A
 * child's name that is no plant's is still hidden everywhere and still stops
 * a share that would print it.
 */
import { describe, expect, it } from "vitest";
import { isPlantWord, leaks, privateStrings, publicCopy } from "../../shared/wedding/commons";
import { applyStep, newDocs } from "../../shared/wedding/apply";
import type { Docs, Shared } from "../../shared/wedding/types";

let n = 0;
const ctx = () => ({ now: "2026-11-25T10:00:00.000Z", id: () => `t${(++n).toString().padStart(3, "0")}` });
const actor = { role: "partner", seat: "a", guestId: "g-a" } as const;

function land(): Docs {
  let docs = newDocs("wplantname01", { a: { word: "Goddess", name: "Mira" }, b: { word: "God" } }, ctx() as never, { kind: "land" } as never);
  const send = (step: unknown) => {
    docs = applyStep(docs, step as never, actor as never, ctx() as never).docs;
  };
  send({ step: "items.replace", items: [] });
  return docs;
}

const shared = (over: Partial<Shared> = {}): Shared => ({ on: true, id: "abcdefghijkl", title: "A food forest", about: "", by: "", picture: false, at: "2026-11-25T10:00:00.000Z", renewedAt: "2026-11-25T10:00:00.000Z", ...over }) as Shared;

describe("a child named for a plant", () => {
  it("knows plant words, singular and plural", () => {
    expect(isPlantWord("Rose")).toBe(true);
    expect(isPlantWord("hazel")).toBe(true);
    expect(isPlantWord("Mira")).toBe(false);
  });

  it("does not block a share, hides the name on the child's own tree, and leaves the plant's own name alone", () => {
    const docs = land();
    const at = { x: docs.plan.land.widthM / 2, y: docs.plan.land.depthM / 2 };
    docs.plan.items.push(
      { id: "c1", role: "child-tree", plantId: "apple", label: "Rose's tree", childName: "Rose", at, qty: 1, when: "day", gift: { open: false }, touchedBy: "a", touchedAt: "2026-11-25T10:00:00.000Z" } as never,
      { id: "r1", role: "layer-plant", layer: 3, label: "the rose by the gate", at, qty: 1, when: "day", gift: { open: false }, touchedBy: "a", touchedAt: "2026-11-25T10:00:00.000Z" } as never,
    );
    expect(privateStrings(docs).some((p) => p.text === "rose")).toBe(false);
    const pub = publicCopy(docs, shared());
    expect(leaks(pub, docs)).toEqual([]);
    const labels = pub.items.map((i) => i.label);
    expect(labels).toContain("a child's tree");
    expect(labels).toContain("the rose by the gate");
  });

  it("still hides and guards a child's name that is no plant's", () => {
    const docs = land();
    const at = { x: docs.plan.land.widthM / 2, y: docs.plan.land.depthM / 2 };
    docs.plan.items.push(
      { id: "c1", role: "child-tree", plantId: "apple", label: "Mirabel's tree", childName: "Mirabel", at, qty: 1, when: "day", gift: { open: false }, touchedBy: "a", touchedAt: "2026-11-25T10:00:00.000Z" } as never,
      { id: "s1", role: "gazebo", label: "the swing where Mirabel plays", at, qty: 1, when: "day", gift: { open: false }, touchedBy: "a", touchedAt: "2026-11-25T10:00:00.000Z" } as never,
    );
    const pub = publicCopy(docs, shared());
    expect(JSON.stringify(pub)).not.toMatch(/Mirabel/);
    expect(privateStrings(docs).some((p) => p.text === "mirabel")).toBe(true);
    expect(leaks(publicCopy(docs, shared({ about: "For Mirabel" })), docs)).toContain("Mirabel");
  });

  it("carries a home's look and a potted plant's size into the public copy, as words from fixed lists", () => {
    const docs = land();
    const at = { x: docs.plan.land.widthM / 2, y: docs.plan.land.depthM / 2 };
    docs.plan.items.push(
      { id: "h1", role: "house", label: "the house", look: "earthship", at, qty: 1, when: "day", gift: { open: false }, touchedBy: "a", touchedAt: "2026-11-25T10:00:00.000Z" } as never,
      { id: "p1", role: "berry", plantId: "raspberry", label: "the raspberry", size: "potted", at, qty: 1, when: "day", gift: { open: false }, touchedBy: "a", touchedAt: "2026-11-25T10:00:00.000Z" } as never,
      { id: "h2", role: "house", label: "another", look: "a made up look", at, qty: 1, when: "day", gift: { open: false }, touchedBy: "a", touchedAt: "2026-11-25T10:00:00.000Z" } as never,
    );
    const pub = publicCopy(docs, shared());
    expect(pub.items.find((i) => i.label === "the house")?.look).toBe("earthship");
    expect(pub.items.find((i) => i.label === "the raspberry")?.size).toBe("potted");
    expect(pub.items.find((i) => i.label === "another")?.look).toBeUndefined();
  });
});

describe("a grown person named for a plant", () => {
  it("does not block a share of a design that grows that plant, and is still caught in the words typed for the share", () => {
    let docs = newDocs("wplantname02", { a: { word: "Goddess", name: "Rowan" }, b: { word: "God" } }, ctx() as never, { kind: "land" } as never);
    docs = applyStep(docs, { step: "items.replace", items: [] } as never, actor as never, ctx() as never).docs;
    const at = { x: docs.plan.land.widthM / 2, y: docs.plan.land.depthM / 2 };
    docs.plan.items.push({ id: "r1", role: "fence-tree", plantId: "rowan", label: "the rowans along the south fence", at, qty: 6, when: "day", gift: { open: false }, touchedBy: "a", touchedAt: "2026-11-25T10:00:00.000Z" } as never);
    expect(isPlantWord("Rowan")).toBe(true);
    expect(leaks(publicCopy(docs, shared()), docs)).toEqual([]);
    expect(leaks(publicCopy(docs, shared({ about: "Rowan's first homestead" })), docs)).toContain("Rowan");
  });
});
