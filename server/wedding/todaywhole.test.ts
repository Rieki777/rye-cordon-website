/*
 * "Today" for a design that is whole enough (lane NUDGE): when the land is
 * known, every step of the order is begun, every gauge of "How whole is it?"
 * is full, nobody waits and the long things are written, the card offers
 * only gentle things. The gauges are stood in for here, so the test is about
 * the order and not about how many plants make a whole design.
 */

import { describe, expect, it, vi } from "vitest";

vi.mock("../../shared/wedding/wholeness", async (original) => {
  const real = await original<typeof import("../../shared/wedding/wholeness")>();
  return {
    ...real,
    wholeness: (plan: Parameters<typeof real.wholeness>[0]) => real.wholeness(plan).map((g) => ({ ...g, whole: true, value: Math.max(g.value, g.target) })),
    designOrder: (plan: Parameters<typeof real.designOrder>[0]) => real.designOrder(plan).map((s) => ({ ...s, done: true })),
  };
});
vi.mock("../../shared/wedding/land", async (original) => {
  const real = await original<typeof import("../../shared/wedding/land")>();
  return { ...real, landNotes: () => [] };
});

import { applyStep, newDocs } from "../../shared/wedding/apply";
import { starterById } from "../../shared/wedding/starters";
import { todayNudges } from "../../shared/wedding/today";
import { viewFor } from "../../shared/wedding/view";
import { starterSteps } from "../../client/src/components/wedding/journey/newBody";
import type { Docs } from "../../shared/wedding/types";
import { PA } from "./testkit";

const NOW = "2026-11-25T10:00:00.000Z";

function whole(): Docs {
  let d = newDocs("wtoday-whole", { kind: "land", name: "Hillside", a: { word: "Goddess" }, b: { word: "God" } }, { now: NOW, id: () => "i1" });
  let n = 0;
  for (const s of starterSteps(starterById("hectare")!, "temperate")) d = applyStep(d, s, PA, { now: NOW, id: () => `id${(n++).toString(36).padStart(4, "0")}` }).docs;
  d.plan.couple.seats.b.joined = true;
  d.plan.land.facts = { lat: 51.5, lon: -0.1, credit: "x", at: NOW };
  delete d.plan.land.boundarySoft;
  d.plan.land.image = { id: "picturepicture01", pxW: 800, pxH: 600, at: { x: 0, y: 0 }, mPerPx: 0.1, fade: 0.8, scaled: true };
  d.plan.elders.blessedAt = NOW;
  d.plan.settings.forWhom = "the children";
  d.after.kin = [{ id: "k1", name: "Grandmother" }];
  return d;
}

describe("a design whole enough", () => {
  it("is offered gentle things first: walk the land, a line in the journal, the grove, fifty years ahead", () => {
    const d = whole();
    const list = todayNudges(viewFor(d, PA), "2026-11-26");
    const gentle = new Set(["walk", "journal", "grove", "years", "grove-none"]);
    expect(list.length).toBeGreaterThan(0);
    for (const n of list) expect(gentle.has(n.kind), n.kind).toBe(true);
  });
});
