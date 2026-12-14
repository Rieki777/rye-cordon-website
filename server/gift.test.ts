import { describe, expect, it } from "vitest";
import { decodeGift, encodeGift } from "../client/src/pages/Gift";

const gift = {
  id: "glow-up-2026",
  title: "Spin for your gift",
  options: ["A friendly high five", "72 bananas", "Hair glow up", "One slightly used rubber duck"],
  rig: 2,
};

describe("gift wheel share link", () => {
  it("round-trips the settings", () => {
    expect(decodeGift(encodeGift(gift))).toEqual(gift);
  });

  it("gives a different link each time for the same wheel", () => {
    expect(encodeGift(gift)).not.toEqual(encodeGift(gift));
  });

  it("hides the gifts from a plain base64 decode", () => {
    const link = encodeGift(gift);
    expect(link).toMatch(/^[A-Za-z0-9_-]+$/);
    const decoded = Buffer.from(link, "base64url").toString("latin1");
    for (const word of ["Hair", "glow", "bananas", "rig", "options"]) expect(decoded).not.toContain(word);
    expect(link.startsWith("eyJ")).toBe(false); // the tell of base64 JSON
  });

  it("refuses a tampered or junk link", () => {
    expect(decodeGift("not-a-gift")).toBeNull();
    expect(decodeGift("")).toBeNull();
  });
});

import { fairPick, GIFT_PRESETS } from "../client/src/pages/Gift";
import { KNOWN_ROUTES } from "../shared/pageMeta";
import { isPrivatePage } from "./_core/http";

describe("gift pages", () => {
  it("each page has its own wheel and its own one-spin lock", () => {
    const ids = Object.values(GIFT_PRESETS).map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("/gift is rigged and /gift1 is a fair spin", () => {
    expect(GIFT_PRESETS["/gift"].rig).not.toBeNull();
    expect(GIFT_PRESETS["/gift1"].rig).toBeNull();
  });

  it("every gift page is served, and kept out of search", () => {
    for (const path of Object.keys(GIFT_PRESETS)) {
      expect(KNOWN_ROUTES.test(path)).toBe(true);
      expect(isPrivatePage(path)).toBe(true);
    }
    expect(KNOWN_ROUTES.test("/gift2")).toBe(false);
  });

  it("a fair pick lands on every slice about equally", () => {
    const n = 10;
    const counts = new Array(n).fill(0);
    const draws = 50000;
    for (let i = 0; i < draws; i++) counts[fairPick(n)]++;
    for (const c of counts) expect(Math.abs(c - draws / n)).toBeLessThan(draws / n * 0.1);
  });
});

describe("personal touches travel in the link", () => {
  it("round-trips a name, a message per prize and a closing line", () => {
    const g = {
      ...gift,
      name: "Sam",
      notes: ["", "", "You won a day out.", ""],
      closing: "Send me a screenshot.",
    };
    expect(decodeGift(encodeGift(g))).toEqual(g);
  });

  it("keeps them out of a plain decode", () => {
    const link = encodeGift({ ...gift, name: "Sam", notes: ["", "", "secret plan", ""] });
    const decoded = Buffer.from(link, "base64url").toString("latin1");
    for (const word of ["Sam", "secret"]) expect(decoded).not.toContain(word);
  });

  it("every game on /gift1 has its few words", () => {
    const g = GIFT_PRESETS["/gift1"];
    expect(g.notes?.length).toBe(g.options.length);
    for (const n of g.notes ?? []) expect(n.length).toBeGreaterThan(10);
  });
});

import { BEE_THREE, BEE_TWO, beeSeeds, GUILD_PLANTS, guildScore, guildSeeds } from "../client/src/components/gift/MiniGames";

describe("the mini games", () => {
  const plant = (n: string) => GUILD_PLANTS.find((p) => p.name === n)!;

  it("a perfect guild covers all seven jobs with four plants, and earns three seeds", () => {
    const { score } = guildScore(["White clover", "Comfrey", "Chives", "Lupine"].map(plant));
    expect(score).toBe(7);
    expect(guildSeeds(score)).toBe(3);
  });

  it("harmful plants cost jobs, and nobody leaves with fewer than one seed", () => {
    const { covered, score } = guildScore(["White clover", "Comfrey", "Lawn grass"].map(plant));
    expect(covered.size).toBe(4);
    expect(score).toBe(3);
    expect(guildSeeds(guildScore(["Black walnut", "Lawn grass", "Daffodil", "Strawberry"].map(plant)).score)).toBe(1);
  });

  it("the bee earns one to three seeds", () => {
    expect([0, BEE_TWO - 1, BEE_TWO, BEE_THREE - 1, BEE_THREE, 60].map(beeSeeds)).toEqual([1, 1, 2, 2, 3, 3]);
  });

  it("a link can turn the mini game off, and leaves it on by default", () => {
    expect(decodeGift(encodeGift({ ...gift, play: false }))?.play).toBe(false);
    expect(decodeGift(encodeGift(gift))?.play).toBeUndefined();
  });
});
