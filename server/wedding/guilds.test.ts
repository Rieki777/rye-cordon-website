/*
 * Guilds from jobs: every guild is deterministic, every helper comes from our
 * own library and suits the land, no plant fills two jobs, the ring stays
 * inside the tree's drip line and on the land, and the planting is one step.
 */

import { describe, expect, it } from "vitest";
import { demoDocs } from "../../shared/wedding/demo";
import { dist, matureCrown, onTheLand } from "../../shared/wedding/geometry";
import {
  STRENGTH_NOTE,
  applyStamp,
  defaultPicks,
  guildFor,
  guildGaps,
  guildItems,
  isGuildCenter,
  pickedCount,
  stampOf,
  type Guild,
  type GuildJob,
} from "../../shared/wedding/guilds";
import { compassVector } from "../../shared/wedding/land";
import { PLANTS, lifeAt, plantById } from "../../shared/wedding/plants";
import { itemIn, stepSchema } from "../../shared/wedding/steps";
import type { Climate, Item, Land, Layer } from "../../shared/wedding/types";
import { PA, freshWedding, makeCtx, run } from "./testkit";

const CLIMATES: Climate[] = ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"];
const ZONE: Record<Climate, number> = { cold: 4, temperate: 6, mediterranean: 9, subtropical: 9, tropical: 11, arid: 9 };

const landOf = (climate: Climate, over: Partial<Land> = {}): Land => ({ ...demoDocs().plan.land, boundary: undefined, climate, zone: ZONE[climate], ...over });

/** a tree of the library standing on the land */
const tree = (plantId: string, at = { x: 50, y: 50 }, id = "tree0001"): Item => {
  const p = plantById(plantId)!;
  return {
    id,
    role: p.layer === 1 ? "great-tree" : p.layer === 2 ? "orchard" : "layer-plant",
    ...(p.layer === 3 ? { layer: 3 as Layer } : {}),
    plantId,
    label: `the ${p.name.toLowerCase()}`,
    at,
    qty: 1,
    when: "day",
    gift: { open: true },
    touchedBy: "a",
    touchedAt: "2026-11-25T10:00:00.000Z",
  };
};

/** every tree and large shrub of the library that suits a climate */
const centersFor = (land: Land) => PLANTS.filter((p) => p.layer <= 3 && p.climates.includes(land.climate) && p.zones[0] <= (land.zone ?? 0) && (land.zone ?? 0) <= p.zones[1]).map((p) => tree(p.id)).filter(isGuildCenter);

const guildsFor = (land: Land) => centersFor(land).map((c) => ({ c, g: guildFor(c, land) })).filter((x): x is { c: Item; g: Guild } => !!x.g);

describe("who can have a guild", () => {
  it("is a tree or a large shrub with one place, from our own library", () => {
    const land = landOf("temperate");
    expect(guildFor(tree("apple"), land)).not.toBeNull();
    expect(guildFor(tree("blueberry"), land)).not.toBeNull();
    // small plants, rows, groves and plants with no place have none
    expect(guildFor(tree("raspberry"), land)).toBeNull();
    expect(guildFor(tree("comfrey"), land)).toBeNull();
    expect(guildFor({ ...tree("apple"), row: { x: 60, y: 50 } }, land)).toBeNull();
    expect(guildFor({ ...tree("apple"), area: { w: 10, h: 10 } }, land)).toBeNull();
    expect(guildFor({ ...tree("apple"), at: undefined }, land)).toBeNull();
    expect(guildFor({ ...tree("apple"), role: "pond" }, land)).toBeNull();
    // a plant from the open library has no jobs on file, so no guild
    expect(guildFor({ ...tree("apple"), plantId: "pp-1234", custom: { name: "Quince", crownM: 4, heightM: 5 } }, land)).toBeNull();
  });
});

describe("a guild", () => {
  it("is deterministic", () => {
    const land = landOf("temperate");
    const a = guildFor(tree("apple"), land)!;
    expect(guildFor(tree("apple"), land)).toEqual(a);
    expect(guildItems(a, defaultPicks(a), tree("apple"), land)).toEqual(guildItems(a, defaultPicks(a), tree("apple"), land));
  });

  it("gives the apple the jobs the plan asked for, with a plain sentence and a strength word each", () => {
    const g = guildFor(tree("apple"), landOf("temperate"))!;
    expect(g.centerName).toBe("apple");
    const jobs = g.slots.map((s) => s.job);
    for (const j of ["nitrogen", "mulch", "deep-roots", "pollinators", "ground", "pest"] as GuildJob[]) expect(jobs).toContain(j);
    for (const s of g.slots) {
      expect(s.why.length).toBeGreaterThan(20);
      expect(s.why.split(/[.!?]\s/).length).toBe(1);
      expect(s.candidates.length).toBeGreaterThanOrEqual(1);
      expect(s.candidates.length).toBeLessThanOrEqual(3);
      expect(Object.keys(STRENGTH_NOTE)).toContain(s.strength);
    }
  });

  it("says only what each job can honestly say", () => {
    const g = guildFor(tree("apple"), landOf("temperate"))!;
    const by = (j: GuildJob) => g.slots.find((s) => s.job === j)!;
    expect(by("nitrogen").strength).toBe("well shown");
    expect(by("ground").strength).toBe("well shown");
    expect(by("pollinators").strength).toBe("well shown");
    expect(by("mulch").strength).toBe("widely practiced");
    expect(by("pest").strength).toBe("tradition says");
    expect(by("deep-roots").strength).toBe("tradition says");
    // no promise of a harvest, no health claim, and minerals are not stated as fact
    const all = g.slots.map((s) => `${s.title} ${s.why}`).join(" ").toLowerCase();
    expect(all).not.toMatch(/yield|bigger|more fruit|heal|cure|prevent|health|medicin|guarantee|proven|mine /);
    expect(by("deep-roots").why).toMatch(/growers say/);
    expect(Object.values(STRENGTH_NOTE).join(" ")).toMatch(/not proven/);
  });

  it("does not offer a neighbor job to a tree that does it itself, and warns about a walnut", () => {
    const land = landOf("temperate");
    const alder = guildFor({ ...tree("alder"), role: "fence-tree" }, land)!;
    expect(alder.slots.map((s) => s.job)).not.toContain("nitrogen");
    expect(guildFor(tree("walnut"), land)!.note).toMatch(/Ask a local nursery/);
    expect(guildFor(tree("apple"), land)!.note).toBeUndefined();
  });

  it("starts with the plants the tree itself lists as companions, where they fit", () => {
    const land = landOf("temperate");
    const g = guildFor(tree("apple"), land)!;
    const picks = defaultPicks(g);
    expect(picks.mulch).toBe("comfrey");
    expect(picks.pest).toBe("chives");
    const pear = guildFor(tree("pear"), land)!;
    expect(defaultPicks(pear).nitrogen).toBe("goumi");
  });

  it("leaves the extras (scent, a root crop, a vine, a mushroom) for the person to choose", () => {
    const g = guildFor(tree("sweet-chestnut"), landOf("temperate"))!;
    const picks = defaultPicks(g);
    for (const j of ["scent", "root", "vine", "mushroom"] as GuildJob[]) {
      const s = g.slots.find((x) => x.job === j);
      expect(s, j).toBeTruthy();
      expect(s!.optional).toBe(true);
      expect(picks[j]).toBeNull();
    }
    // a small tree is not offered a vine
    expect(guildFor(tree("apple"), landOf("temperate"))!.slots.map((s) => s.job)).not.toContain("vine");
  });

  it("only offers helpers that suit the climate and the zone, from layers below the tree", () => {
    let guilds = 0;
    for (const climate of CLIMATES) {
      const land = landOf(climate);
      for (const { c, g } of guildsFor(land)) {
        guilds++;
        const own = plantById(c.plantId)!;
        for (const s of g.slots) {
          for (const id of s.candidates) {
            const p = plantById(id);
            expect(p, id).toBeTruthy();
            expect(p!.climates, `${id} in ${climate}`).toContain(climate);
            expect(p!.zones[0] <= land.zone! && land.zone! <= p!.zones[1], `${id} zone`).toBe(true);
            expect(p!.layer, `${id} under ${own.id}`).toBeGreaterThan(own.layer);
            expect(id).not.toBe(own.id);
          }
        }
      }
    }
    expect(guilds).toBeGreaterThan(40);
  });

  it("never uses a plant for two jobs, as a choice or as a pick", () => {
    for (const climate of CLIMATES) {
      for (const { g } of guildsFor(landOf(climate))) {
        const all = g.slots.flatMap((s) => s.candidates);
        expect(new Set(all).size).toBe(all.length);
        const picked = Object.values(defaultPicks(g)).filter(Boolean);
        expect(new Set(picked).size).toBe(picked.length);
      }
    }
  });

  it("always gives at least the soil and ground jobs a plant in the temperate and cold north", () => {
    for (const climate of ["cold", "temperate"] as Climate[]) {
      for (const id of ["apple", "pear", "sour-cherry"]) {
        const g = guildFor(tree(id), landOf(climate))!;
        expect(g, `${id} ${climate}`).toBeTruthy();
        for (const j of ["nitrogen", "ground"] as GuildJob[]) expect(g.slots.map((s) => s.job)).toContain(j);
      }
    }
  });
});

describe("the ring", () => {
  it("stays inside the mature drip line and on the land, in every climate", () => {
    let checked = 0;
    for (const climate of CLIMATES) {
      const land = landOf(climate);
      for (const { c, g } of guildsFor(land)) {
        const R = matureCrown(c) / 2;
        // every optional job picked too, to test the most crowded ring
        const picks = defaultPicks(g);
        for (const s of g.slots) if (!picks[s.job]) picks[s.job] = s.candidates[0];
        for (const it of guildItems(g, picks, c, land)) {
          checked++;
          expect(dist(it.at!, c.at!), `${it.label} at ${it.at?.x},${it.at?.y}`).toBeLessThanOrEqual(R + 0.06);
          expect(onTheLand(land, it.at!)).toBe(true);
          if (it.row) {
            expect(dist(it.row, c.at!)).toBeLessThanOrEqual(R + 0.06);
            expect(onTheLand(land, it.row)).toBe(true);
          }
          if (it.area) expect(it.area.w / 2).toBeLessThanOrEqual(R + 0.06);
        }
      }
    }
    expect(checked).toBeGreaterThan(300);
  });

  it("sets each helper as a food forest plant for a later season, tied to the tree and not offered as a gift", () => {
    const land = landOf("temperate");
    const c = tree("apple");
    const g = guildFor(c, land)!;
    const items = guildItems(g, defaultPicks(g), c, land);
    expect(items.length).toBe(pickedCount(g, defaultPicks(g)));
    for (const it of items) {
      expect(it).toMatchObject({ role: "layer-plant", when: "later", gift: { open: false }, companionOf: c.id });
      expect(it.layer).toBe(plantById(it.plantId)!.layer);
      expect(it.label).toMatch(/ (by|around) the apple$/);
      expect(it.qty).toBeGreaterThanOrEqual(1);
      expect(itemIn.safeParse(it).success, it.label).toBe(true);
    }
    expect(items.some((i) => i.label === "the comfrey by the apple")).toBe(true);
  });

  it("puts the nitrogen fixer on the sunny side, wherever the map points", () => {
    for (const hemisphere of ["N", "S"] as const) {
      for (const upIs of ["N", "E", "S", "W", "NE"] as const) {
        const land = landOf("temperate", { hemisphere, upIs });
        const c = tree("apple");
        const g = guildFor(c, land)!;
        const picks = defaultPicks(g);
        const fixer = guildItems(g, picks, c, land).find((i) => i.plantId === picks.nitrogen)!;
        const sun = compassVector(hemisphere === "N" ? "S" : "N", upIs);
        const to = { x: fixer.at!.x - c.at!.x, y: fixer.at!.y - c.at!.y };
        const cos = (to.x * sun.x + to.y * sun.y) / Math.hypot(to.x, to.y);
        expect(cos, `${hemisphere} ${upIs}`).toBeGreaterThan(0.9);
      }
    }
  });

  it("lays the ground cover as a patch around the trunk, with a sensible count", () => {
    const land = landOf("temperate");
    const c = tree("apple");
    const g = guildFor(c, land)!;
    const patch = guildItems(g, defaultPicks(g), c, land).find((i) => i.plantId === defaultPicks(g).ground)!;
    expect(patch.at).toEqual(c.at);
    expect(patch.area!.w).toBeGreaterThanOrEqual(1);
    expect(patch.area!.w).toBe(patch.area!.h);
    expect(patch.qty).toBeGreaterThanOrEqual(3);
    expect(patch.qty).toBeLessThanOrEqual(36);
  });

  it("keeps clear of the edge and of a drawn property line where it can", () => {
    const edge = landOf("temperate");
    for (const at of [{ x: 1.5, y: 1.5 }, { x: 98.5, y: 50 }, { x: 50, y: 99 }]) {
      const c = tree("apple", at);
      const g = guildFor(c, edge)!;
      for (const it of guildItems(g, defaultPicks(g), c, edge)) {
        expect(onTheLand(edge, it.at!), `${it.label} near ${at.x},${at.y}`).toBe(true);
        if (it.row) expect(onTheLand(edge, it.row)).toBe(true);
      }
    }
    // a property line that cuts across: the tree stands just inside it
    const cut = landOf("temperate", { boundary: [{ x: 0, y: 0 }, { x: 60, y: 0 }, { x: 60, y: 60 }, { x: 0, y: 60 }] });
    const c = tree("apple", { x: 58, y: 30 });
    const g = guildFor(c, cut)!;
    const items = guildItems(g, defaultPicks(g), c, cut);
    expect(items.length).toBeGreaterThan(0);
    for (const it of items) expect(onTheLand(cut, it.at!), it.label).toBe(true);
  });

  it("ignores a pick that is not one of the slot's choices, and a slot that is skipped", () => {
    const land = landOf("temperate");
    const c = tree("apple");
    const g = guildFor(c, land)!;
    expect(guildItems(g, { nitrogen: "ceiba" }, c, land)).toEqual([]);
    expect(guildItems(g, {}, c, land)).toEqual([]);
    expect(guildItems(g, { mulch: "comfrey" }, c, land)).toHaveLength(1);
    expect(guildItems(g, defaultPicks(g), { ...c, at: undefined }, land)).toEqual([]);
  });

  it("is planted by one item.addMany with companionOf set to the tree", () => {
    const land = landOf("temperate");
    let docs = freshWedding();
    const added = run(docs, { step: "item.add", item: { role: "orchard", plantId: "apple", label: "the apple", at: { x: 40, y: 40 }, qty: 1, when: "day", gift: { open: true } } }, PA);
    docs = added.docs;
    const center = docs.plan.items.find((i) => i.id === added.id)!;
    const g = guildFor(center, docs.plan.land)!;
    const items = guildItems(g, defaultPicks(g), center, docs.plan.land);
    const step = stepSchema.parse({ step: "item.addMany", items });
    const after = run(docs, step, PA, makeCtx(950));
    const made = after.docs.plan.items.filter((i) => i.companionOf === center.id);
    expect(made).toHaveLength(items.length);
    expect(after.docs.plan.items).toHaveLength(docs.plan.items.length + items.length);
    for (const m of made) {
      expect(m.role).toBe("layer-plant");
      expect(m.layer).toBeGreaterThanOrEqual(2);
      expect(m.gift.open).toBe(false);
      expect(m.when).toBe("later");
    }
    expect(land).toBeTruthy();
  });
});

describe("helpers already there", () => {
  it("are not offered again, and do not make the tree look alone", () => {
    const docs = demoDocs();
    const apple = docs.plan.items.find((i) => i.id === "i010")!;
    const g = guildFor(apple, docs.plan.land, { items: docs.plan.items })!;
    const by = (j: GuildJob) => g.slots.find((s) => s.job === j)!;
    expect(by("mulch").have).toBeTruthy();
    expect(by("mulch").pick).toBeNull();
    expect(by("nitrogen").have).toBeTruthy();
    expect(by("ground").have).toBeUndefined();
    const picks = defaultPicks(g);
    expect(guildItems(g, { ...picks, mulch: "comfrey" }, apple, docs.plan.land).some((i) => i.plantId === "comfrey")).toBe(false);
    // no helper in any slot is a second copy of one standing there
    expect(guildItems(g, picks, apple, docs.plan.land).every((i) => i.plantId !== "goumi" && i.plantId !== "chives")).toBe(true);
  });
});

describe("the stamp", () => {
  it("brings back last time's picks, drops a plant that no longer suits, and keeps skipped slots skipped", () => {
    const land = landOf("temperate");
    const g = guildFor(tree("apple"), land)!;
    const picks = defaultPicks(g);
    picks.mulch = "yarrow";
    picks.pest = null;
    picks.scent = g.slots.find((s) => s.job === "scent")!.candidates[0];
    const saved = stampOf(g, picks);
    const back = applyStamp(g, saved);
    expect(back.picks.mulch).toBe("yarrow");
    expect(back.picks.pest).toBeNull();
    expect(back.picks.scent).toBe(picks.scent);
    expect(back.used).toBeGreaterThan(3);
    // on a tropical-looking stamp, plants that are not choices here fall back to the suggestions
    const odd = applyStamp(g, { mulch: "cacao", nitrogen: "gliricidia" });
    expect(odd.picks.mulch).toBe(defaultPicks(g).mulch);
    expect(odd.used).toBe(0);
    expect(applyStamp(g, null).used).toBe(0);
  });
});

describe("the nudge", () => {
  it("names a tree that stands alone, a few at a time, food trees first", () => {
    const docs = demoDocs();
    const gaps = guildGaps(docs.plan, docs.plan.land);
    expect(gaps.length).toBeGreaterThan(0);
    expect(gaps.length).toBeLessThanOrEqual(3);
    for (const g of gaps) {
      const item = docs.plan.items.find((i) => i.id === g.itemId)!;
      expect(isGuildCenter(item)).toBe(true);
      expect(docs.plan.items.some((o) => o.companionOf === item.id)).toBe(false);
      expect(g.text).toMatch(/stands on its own/);
      expect(g.text).not.toMatch(/—|–/);
    }
    // the apple that already has small plants at its foot is not mentioned
    expect(gaps.map((g) => g.itemId)).not.toContain("i010");
    expect(gaps.map((g) => g.itemId)).toContain("i011");
  });

  it("is quiet when there is nothing to say, and caps at three", () => {
    const docs = demoDocs();
    expect(guildGaps({ ...docs.plan, items: [] }, docs.plan.land)).toEqual([]);
    const many = Array.from({ length: 9 }, (_, k) => ({ ...tree("apple", { x: 10 + k * 9, y: 20 }, `apple00${k}`) }));
    expect(guildGaps({ ...docs.plan, items: many }, docs.plan.land)).toHaveLength(3);
  });
});

describe("annuals for a tree's first years", () => {
  const YOUNG: Record<Climate, string> = { cold: "apple", temperate: "apple", mediterranean: "olive", subtropical: "orange", tropical: "papaya", arid: "olive" };

  it("offers squash, beans and greens beside a young tree, marked temporary, and never picks them for you", () => {
    for (const c of CLIMATES) {
      const land = landOf(c);
      const g = guildFor(tree(YOUNG[c]), land)!;
      const slot = g.slots.find((s) => s.job === "annuals");
      expect(slot, c).toBeDefined();
      expect(slot!.temporary, c).toBe(true);
      expect(slot!.optional, c).toBe(true);
      expect(slot!.pick, c).toBeNull();
      expect(slot!.title).toMatch(/first years/);
      expect(slot!.why.split(/[.!?]\s/).length).toBe(1);
      expect(slot!.why).not.toMatch(/[–—]|!/);
      expect(Object.keys(STRENGTH_NOTE)).toContain(slot!.strength);
      expect(slot!.candidates.length).toBeGreaterThanOrEqual(1);
      expect(slot!.candidates.length).toBeLessThanOrEqual(3);
      for (const id of slot!.candidates) {
        const p = plantById(id)!;
        expect(p.jobs, id).toContain("food");
        expect(lifeAt(p, land), `${c} ${id}`).not.toBe("perennial");
        expect([4, 5, 6, 7], id).toContain(p.layer);
        expect(p.climates).toContain(c);
      }
      // nothing else in the guild is temporary, and the extras stay last
      expect(g.slots.filter((s) => s.temporary).map((s) => s.job)).toEqual(["annuals"]);
      expect(g.slots[g.slots.length - 1].job).toBe("annuals");
    }
  });

  it("leaves the annuals out for a shrub, which has no young years of open ground", () => {
    const g = guildFor(tree("hazel", { x: 50, y: 50 }, "hazel001"), landOf("temperate"));
    if (g) expect(g.slots.map((s) => s.job)).not.toContain("annuals");
  });

  it("plants the annuals as items for a later season, tied to the tree, when picked", () => {
    const land = landOf("temperate");
    const center = tree("apple");
    const g = guildFor(center, land)!;
    const slot = g.slots.find((s) => s.job === "annuals")!;
    const picks = { ...defaultPicks(g), annuals: slot.candidates[0] };
    expect(pickedCount(g, picks)).toBe(pickedCount(g, defaultPicks(g)) + 1);
    const items = guildItems(g, picks, center, land);
    const planted = items.find((i) => i.plantId === slot.candidates[0])!;
    expect(planted).toBeDefined();
    expect(planted.companionOf).toBe(center.id);
    expect(planted.when).toBe("later");
    expect(planted.gift.open).toBe(false);
    for (const it of items) expect(itemIn.safeParse(it).success, it.label).toBe(true);
  });

  it("keeps the other slots' helpers lasting ones, a perennial before an annual", () => {
    for (const c of CLIMATES) {
      const land = landOf(c);
      const g = guildFor(tree(YOUNG[c]), land)!;
      for (const job of ["nitrogen", "mulch", "pollinators", "ground"] as GuildJob[]) {
        const s = g.slots.find((x) => x.job === job);
        if (!s?.pick) continue;
        const perennialExists = s.candidates.some((id) => lifeAt(plantById(id)!, land) === "perennial");
        if (perennialExists) expect(lifeAt(plantById(s.pick)!, land), `${c} ${job}`).toBe("perennial");
      }
    }
  });
});
