/*
 * Gardens that grow like a forest: the blended polyculture is deterministic,
 * sized by area, true to the climate and the zone, balanced on purpose (every
 * job, five layers or more, food in every season, something that keeps where
 * winters are cold, never more than a quarter from one family, nothing that
 * takes over the patch). The sun window and the young forest mix are honest
 * and move with the years, and the three garden styles have plain words.
 */

import { describe, expect, it } from "vitest";
import { demoDocs } from "../../shared/wedding/demo";
import { STRENGTH_NOTE } from "../../shared/wedding/guilds";
import { lifeAt, plantById } from "../../shared/wedding/plants";
import { gardenWords, mixSizeFor, polycultureFor, sunWindow, youngForestMix, type TreeLike } from "../../shared/wedding/polyculture";
import { itemIn } from "../../shared/wedding/steps";
import { GARDEN_STYLES, LIMITS, SEASONS, type Climate, type Land, type Layer, type Season, type Years } from "../../shared/wedding/types";

const CLIMATES: Climate[] = ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"];
const ZONE: Record<Climate, number> = { cold: 4, temperate: 6, mediterranean: 9, subtropical: 9, tropical: 11, arid: 9 };
const BANNED = ["delve", "tapestry", "foster", "leverage", "vibrant", "crucial", "groundbreaking", "transformative", "testament to", "beacon", "unleash", "seamless", "robust", "comprehensive", "cutting-edge", "empower", "utilize", "embark", "what if", "journey"];
const MEDICAL = /\b(heal|cure|medic|remedy|immune|detox|therap|antioxidant|vitamin|prevent)/i;

const landOf = (climate: Climate, over: Partial<Land> = {}): Land => ({ ...demoDocs().plan.land, boundary: undefined, climate, zone: ZONE[climate], ...over });

/** a square of young fruit trees, `spacing` meters apart */
const orchard = (spacing: number, plantId = "apple", n = 4): TreeLike[] =>
  Array.from({ length: n }, (_, i) => ({ role: "orchard" as const, plantId, qty: 1, at: { x: 10 + (i % 2) * spacing, y: 10 + Math.floor(i / 2) * spacing } }));

describe("the blended polyculture", () => {
  it("is the same every time for the same land and seed, and differs with the seed", () => {
    for (const c of CLIMATES) {
      const a = polycultureFor(landOf(c));
      expect(polycultureFor(landOf(c))).toEqual(a);
      expect(polycultureFor(landOf(c), { seed: "x" })).toEqual(polycultureFor(landOf(c), { seed: "x" }));
    }
    const a = polycultureFor(landOf("temperate"), { seed: "one" }).ids.join();
    const b = polycultureFor(landOf("temperate"), { seed: "two" }).ids.join();
    expect(a).not.toBe(b);
  });

  it("holds thirty to forty plants for a garden, and fewer for a small patch, by area", () => {
    expect(mixSizeFor(2)).toBeLessThan(mixSizeFor(10));
    expect(mixSizeFor(10)).toBeLessThan(mixSizeFor(30));
    expect(mixSizeFor(30)).toBeGreaterThanOrEqual(30);
    expect(mixSizeFor(5000)).toBe(LIMITS.mix);
    for (const c of CLIMATES) {
      const land = landOf(c);
      const big = polycultureFor(land, { areaM2: 150 }).ids.length;
      const mid = polycultureFor(land, { areaM2: 25 }).ids.length;
      const small = polycultureFor(land, { areaM2: 4 }).ids.length;
      expect(big, c).toBeGreaterThanOrEqual(30);
      expect(big, c).toBeLessThanOrEqual(40);
      expect(small, c).toBeLessThan(mid);
      expect(mid, c).toBeLessThan(big);
      expect(polycultureFor(land).ids.length, c).toBeGreaterThanOrEqual(30);
      expect(polycultureFor(land, { size: 20 }).ids.length, c).toBe(20);
    }
  });

  it("only offers plants of the land's climate and zone, none twice, none that spread hard or need a partner", () => {
    for (const c of CLIMATES) {
      for (const zone of [undefined, ZONE[c] - 1, ZONE[c], ZONE[c] + 1]) {
        const land = landOf(c, { zone });
        const mix = polycultureFor(land);
        expect(new Set(mix.ids).size, `${c} ${zone}`).toBe(mix.ids.length);
        expect(mix.ids.length).toBeLessThanOrEqual(LIMITS.mix);
        for (const id of mix.ids) {
          const p = plantById(id);
          expect(p, id).toBeDefined();
          expect(p!.climates, `${c} ${id}`).toContain(c);
          if (zone != null) expect(p!.zones[0] <= zone && zone <= p!.zones[1], `${c} zone ${zone} ${id}`).toBe(true);
          expect(p!.spreads, `${c} ${id} spreads`).toBeFalsy();
          expect(p!.needsPartner, `${c} ${id} needs a partner`).toBe(false);
          expect(p!.layer, id).toBeGreaterThanOrEqual(2);
          expect(p!.layer, id).toBeLessThanOrEqual(8);
        }
      }
    }
  });

  it("covers every job: nitrogen, pollinators, ground cover, deep roots, mulch and pest confusers", () => {
    for (const c of CLIMATES) {
      for (const size of [12, 20, 36, 40]) {
        const ids = polycultureFor(landOf(c), { size }).ids;
        for (const job of ["nitrogen", "pollinators", "ground", "deep-roots", "mulch", "pest"] as const) {
          expect(
            ids.some((id) => plantById(id)!.jobs.includes(job)),
            `${c} ${size} ${job}`,
          ).toBe(true);
        }
      }
    }
  });

  it("fills five layers or more, and a fuller mix fills more", () => {
    for (const c of CLIMATES) {
      for (const size of [12, 20, 36]) {
        const mix = polycultureFor(landOf(c), { size });
        expect(mix.layers.length, `${c} ${size}`).toBeGreaterThanOrEqual(5);
        expect(new Set(mix.ids.map((id) => plantById(id)!.layer)).size).toBe(mix.layers.length);
      }
      expect(polycultureFor(landOf(c)).layers.length, c).toBeGreaterThanOrEqual(6);
    }
  });

  it("gives food in every season the climate allows, with something that keeps where winters are cold", () => {
    for (const c of CLIMATES) {
      const mix = polycultureFor(landOf(c));
      expect(mix.seasons, c).toEqual(SEASONS);
      for (const s of SEASONS) {
        const fed = mix.ids.filter((id) => {
          const p = plantById(id)!;
          return p.harvest.includes(s) || (s === "winter" && p.keeps);
        }).length;
        expect(fed, `${c} ${s}`).toBeGreaterThanOrEqual(2);
      }
      const keepers = mix.ids.filter((id) => plantById(id)!.keeps).length;
      expect(mix.keeps, c).toBe(keepers);
      expect(keepers, c).toBeGreaterThanOrEqual(c === "cold" || c === "temperate" ? 3 : 1);
    }
  });

  it("never takes more than a quarter of the plants from one botanical family", () => {
    for (const c of CLIMATES) {
      for (const size of [12, 20, 30, 36, 40]) {
        const mix = polycultureFor(landOf(c), { size });
        const count = new Map<string, number>();
        for (const id of mix.ids) count.set(plantById(id)!.family, (count.get(plantById(id)!.family) ?? 0) + 1);
        const most = Math.max(...Array.from(count.values()));
        expect(most, `${c} ${size}`).toBeLessThanOrEqual(Math.max(2, Math.floor(mix.ids.length / 4)));
      }
    }
  });

  it("blends annuals and perennials, neither one crowding out the other", () => {
    for (const c of CLIMATES) {
      const land = landOf(c);
      const mix = polycultureFor(land);
      const annual = mix.ids.filter((id) => lifeAt(plantById(id)!, land) !== "perennial").length;
      expect(mix.annuals, c).toBe(annual);
      expect(mix.perennials, c).toBe(mix.ids.length - annual);
      expect(annual / mix.ids.length, c).toBeGreaterThanOrEqual(0.25);
      expect(annual / mix.ids.length, c).toBeLessThanOrEqual(0.75);
    }
  });

  it("says why each plant is there, in the guilds' own strength words, and sums it up in one line", () => {
    for (const c of CLIMATES) {
      const mix = polycultureFor(landOf(c));
      expect(mix.reasons.map((r) => r.id)).toEqual(mix.ids);
      for (const r of mix.reasons) {
        expect(r.name.length, r.id).toBeGreaterThan(2);
        expect(r.title.length, r.id).toBeGreaterThan(5);
        expect(r.why.endsWith("."), r.id).toBe(true);
        expect(r.why.length, r.id).toBeGreaterThan(20);
        if (r.strength) expect(Object.keys(STRENGTH_NOTE), r.id).toContain(r.strength);
        if (r.job === "nitrogen") expect(plantById(r.id)!.jobs).toContain("nitrogen");
        if (r.job === "food") expect(plantById(r.id)!.harvest.length).toBeGreaterThan(0);
      }
      const m = mix.summary.match(/^(\d+) plants, (\d+) layers, food in (one|two|three|four) seasons?$/);
      expect(m, mix.summary).not.toBeNull();
      expect(Number(m![1])).toBe(mix.ids.length);
      expect(Number(m![2])).toBe(mix.layers.length);
    }
  });

  it("makes a mix that the model accepts on a garden", () => {
    for (const c of CLIMATES) {
      const mix = polycultureFor(landOf(c));
      const item = { role: "garden", label: "the garden", at: { x: 10, y: 10 }, area: { w: 8, h: 6 }, style: "polyculture", mix: mix.ids, qty: 1, when: "later", gift: { open: false } };
      expect(itemIn.safeParse(item).success, c).toBe(true);
    }
  });

  it("follows the writing rules: no dashes, no banned words, no health claims, no promise of yield", () => {
    for (const c of CLIMATES) {
      const mix = polycultureFor(landOf(c));
      const text = [mix.summary, ...mix.reasons.map((r) => `${r.title} ${r.why}`)].join("\n").toLowerCase();
      expect(text).not.toMatch(/[–—]/);
      expect(text).not.toContain("!");
      for (const w of BANNED) expect(text, w).not.toContain(w);
      expect(text).not.toMatch(MEDICAL);
      expect(text).not.toMatch(/yield|bigger harvest|guarantee/);
    }
  });
});

describe("the sun between young trees", () => {
  const land = landOf("temperate");

  it("gives a longer window for wider spacing", () => {
    const windows = [3, 4, 5, 6, 7].map((s) => sunWindow(orchard(s), land)!);
    for (const w of windows) expect(w.none).toBe(false);
    for (let i = 1; i < windows.length; i++) {
      expect(windows[i].toYears, `${i}`).toBeGreaterThanOrEqual(windows[i - 1].toYears);
    }
    expect(windows[4].toYears).toBeGreaterThan(windows[0].toYears);
    expect(windows[4].fromYears).toBeGreaterThan(windows[0].fromYears);
  });

  it("says it as a range of years, and how it was worked out", () => {
    const w = sunWindow(orchard(5), land)!;
    expect(w.text).toMatch(/^about \d+ to \d+ years$|^about \d+ years$/);
    expect(w.fromYears).toBeGreaterThanOrEqual(1);
    expect(w.toYears).toBeGreaterThanOrEqual(w.fromYears);
    expect(w.spacingM).toBe(5);
    expect(w.how).toContain("5 m");
    expect(w.how).toMatch(/crowns/);
    expect(w.how).toMatch(/guess/);
    expect(w.how).not.toMatch(/[–—]/);
  });

  it("gives none once the crowns touch", () => {
    const tight = sunWindow(orchard(0.5), land)!;
    expect(tight.none).toBe(true);
    expect(tight.toYears).toBe(0);
    expect(tight.text).toMatch(/^none/);
    const hedge = Array.from({ length: 6 }, (_, i): TreeLike => ({ role: "fence-tree", plantId: "birch", qty: 1, at: { x: i * 0.7, y: 0 } }));
    expect(sunWindow(hedge, land)!.none).toBe(true);
  });

  it("reads a row or a grove as well as single trees, and returns nothing when there are no trees", () => {
    const row: TreeLike[] = [{ role: "orchard", plantId: "apple", qty: 6, at: { x: 5, y: 5 }, row: { x: 35, y: 5 } }];
    expect(sunWindow(row, land)!.spacingM).toBe(6);
    const grove: TreeLike[] = [{ role: "orchard", plantId: "pear", qty: 16, at: { x: 20, y: 20 }, area: { w: 24, h: 24 } }];
    expect(sunWindow(grove, land)).not.toBeNull();
    expect(sunWindow([], land)).toBeNull();
    expect(sunWindow([{ role: "pond", qty: 1, at: { x: 1, y: 1 } }], land)).toBeNull();
  });

  it("is shorter where the sun sits low, since shade reaches farther", () => {
    const cold = sunWindow(orchard(6), landOf("cold"))!;
    const tropic = sunWindow(orchard(6), landOf("tropical"))!;
    expect(cold.toYears).toBeLessThanOrEqual(tropic.toYears);
    expect(cold.how).toContain("lower");
  });

  it("works with the trees of a real plan", () => {
    const plan = demoDocs().plan;
    const trees = plan.items.filter((i) => i.role === "orchard");
    expect(trees.length).toBeGreaterThan(1);
    const w = sunWindow(trees, plan.land);
    expect(w).not.toBeNull();
  });
});

describe("the young forest mix", () => {
  const land = landOf("temperate");
  const trees = orchard(5);
  const part = (ids: string[]) => ids.filter((id) => plantById(id)!.light === "part").length;

  it("moves from sun lovers to plants that take part shade as the crowns close", () => {
    const y0 = youngForestMix(land, trees, 0);
    const y5 = youngForestMix(land, trees, 5);
    const y20 = youngForestMix(land, trees, 20);
    const y50 = youngForestMix(land, trees, 50);
    expect(y0.phase).toBe("sun");
    expect(y20.phase).toBe("shade");
    expect(y50.phase).toBe("shade");
    expect(y0.coverPct).toBeLessThan(y20.coverPct);
    const share = (m: typeof y0) => part(m.ids) / m.ids.length;
    expect(share(y0)).toBeLessThan(0.4);
    expect(share(y5)).toBeLessThanOrEqual(share(y20));
    expect(share(y20)).toBe(1);
    expect(share(y50)).toBe(1);
    expect(y0.partShade).toBe(part(y0.ids));
    expect(y0.sunLovers + y0.partShade).toBe(y0.ids.length);
  });

  it("grows squash, corn, tomatoes and their kin first, then greens, alliums, berries and herbs", () => {
    const young = youngForestMix(land, trees, 0).ids;
    expect(young.some((id) => ["summer-squash", "winter-squash", "corn", "tomato", "sunflower", "bush-bean", "pole-bean", "cucumber"].includes(id))).toBe(true);
    const shade = youngForestMix(land, trees, 20).ids;
    for (const id of shade) expect(plantById(id)!.light, id).toBe("part");
    expect(shade.some((id) => ["lettuce", "spinach", "chard", "kale", "arugula", "bok-choy", "mustard-greens"].includes(id))).toBe(true);
    expect(shade.some((id) => ["chives", "bunching-onion", "garlic"].includes(id) || plantById(id)!.family === "Amaryllidaceae")).toBe(true);
    expect(shade.some((id) => plantById(id)!.layer === 3)).toBe(true);
    expect(shade.some((id) => plantById(id)!.layer === 4)).toBe(true);
  });

  it("suits the climate and zone in every climate, takes in short lived plants, and is the same every time", () => {
    for (const c of CLIMATES) {
      const l = landOf(c);
      for (const y of [0, 5, 20, 50, 150] as Years[]) {
        const m = youngForestMix(l, trees, y);
        expect(m.ids.length, `${c} ${y}`).toBeGreaterThanOrEqual(12);
        expect(new Set(m.ids).size).toBe(m.ids.length);
        expect(m.reasons.map((r) => r.id)).toEqual(m.ids);
        for (const id of m.ids) {
          const p = plantById(id)!;
          expect(p.climates, `${c} ${id}`).toContain(c);
          expect(p.zones[0] <= ZONE[c] && ZONE[c] <= p.zones[1], `${c} ${y} ${id}`).toBe(true);
          expect(p.spreads, id).toBeFalsy();
        }
        expect(youngForestMix(l, trees, y)).toEqual(m);
      }
      const m0 = youngForestMix(l, trees, 0);
      expect(m0.ids.some((id) => lifeAt(plantById(id)!, l) !== "perennial"), c).toBe(true);
    }
  });

  it("stays a sunny mix when there are no trees, and fills a young forest garden's mix limit", () => {
    const none = youngForestMix(land, [], 20);
    expect(none.phase).toBe("sun");
    expect(none.coverPct).toBe(0);
    expect(youngForestMix(land, trees, 0, { size: 40 }).ids.length).toBeLessThanOrEqual(LIMITS.mix);
    const item = { role: "garden", label: "the young forest garden", at: { x: 10, y: 10 }, area: { w: 8, h: 6 }, style: "young-forest", mix: youngForestMix(land, trees, 0).ids, qty: 1, when: "later", gift: { open: false } };
    expect(itemIn.safeParse(item).success).toBe(true);
  });

  it("says each phase in plain words", () => {
    for (const y of [0, 5, 20] as Years[]) {
      const m = youngForestMix(land, trees, y);
      expect(m.summary).toMatch(/^\d+ plants for the /);
      expect(`${m.summary} ${m.reasons.map((r) => r.why).join(" ")}`).not.toMatch(/[–—]|!/);
      expect(`${m.summary} ${m.reasons.map((r) => r.why).join(" ")}`).not.toMatch(MEDICAL);
    }
  });
});

describe("the words for each garden style", () => {
  it("has a name, one warm line and one honest trade-off for each of the three", () => {
    expect(GARDEN_STYLES).toHaveLength(3);
    for (const s of GARDEN_STYLES) {
      const w = gardenWords(s);
      expect(w.name.length).toBeGreaterThan(3);
      expect(w.line.length).toBeGreaterThan(30);
      expect(w.tradeOff.length).toBeGreaterThan(30);
      const text = `${w.name} ${w.line} ${w.tradeOff}`.toLowerCase();
      expect(text).not.toMatch(/[–—]|!/);
      for (const b of BANNED) expect(text, b).not.toContain(b);
      // never scolding
      expect(text).not.toMatch(/\b(should|must|wrong|mistake|bad|lazy|worse|poor)\b/);
      expect(text).not.toMatch(MEDICAL);
    }
  });

  it("reads the polyculture as the natural choice, the young forest garden as the way to eat while trees grow, and rows as a fair choice", () => {
    expect(gardenWords("polyculture").line.toLowerCase()).toMatch(/meadow/);
    expect(gardenWords("polyculture").line).toMatch(/no cut beds/);
    expect(gardenWords("young-forest").line.toLowerCase()).toMatch(/young trees/);
    expect(gardenWords("young-forest").line.toLowerCase()).toMatch(/eat well/);
    expect(gardenWords("rows").line.toLowerCase()).toMatch(/easy/);
    // each one names a real cost, kindly
    expect(gardenWords("polyculture").tradeOff.toLowerCase()).toMatch(/wild|learn/);
    expect(gardenWords("young-forest").tradeOff.toLowerCase()).toMatch(/light fades|change/);
    expect(gardenWords("rows").tradeOff.toLowerCase()).toMatch(/bare/);
    expect(new Set(GARDEN_STYLES.map((s) => gardenWords(s).name)).size).toBe(3);
  });
});

describe("the seasons and layers a mix reports", () => {
  it("lists only real seasons and layers, in order", () => {
    for (const c of CLIMATES) {
      const mix = polycultureFor(landOf(c));
      expect(mix.seasons.every((s: Season) => SEASONS.includes(s))).toBe(true);
      expect([...mix.layers].sort((a: Layer, b: Layer) => a - b)).toEqual(mix.layers);
    }
  });
});
