import { describe, expect, it } from "vitest";
import { decodeGift, encodeGift, giftIn, landingRotation, readProgress, readSeeds, readSpin, seedsKey, vault } from "../client/src/components/gift/giftLink";

const gift = {
  id: "glow-up-2026",
  title: "Spin for your gift",
  options: ["A friendly high five", "72 bananas", "Hair glow up", "One slightly used rubber duck"],
  rig: 2,
};

// a made-up gift, encoded by the page as it was before this rebuild
const OLD_LINK = "JjuslSMoUD399mreLIfKyt07aZeol7Ccu6Saq-JGOHlgJR1qSw7r_ProLTUhS7khsyHYDC3AQUjlTrHBYuULItA5TR5KaPBHAxjk6kTafUchErhDtRKOOrryoSB4smAOjM45sWXw9jzilbsdDk8KA9pCADG8CQvBWRD0SaHwukNZTnBpPjRCfpxEIT9FgjW7hl8FpsQCS9bq3A";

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

  it("still opens a link that was sent before the page was rebuilt", () => {
    // made by the first version of the scrambler: four bytes of salt, then the settings
    expect(giftIn(`#g=${OLD_LINK}`)).toEqual({ ...gift, name: "Sam" });
  });

  it("says a link is broken when any of its end is missing, and never when there is no gift in the address", () => {
    const link = encodeGift({ ...gift, name: "Sam" });
    for (const keep of [0, 1, 5, 40, link.length - 12, link.length - 2]) expect(giftIn(`#g=${link.slice(0, keep)}`)).toBe("broken");
    expect(giftIn(`#g=${link}`)).toEqual({ ...gift, name: "Sam" });
    expect(giftIn("")).toBeNull();
    expect(giftIn("#main-content")).toBeNull();
    expect(giftIn("#games")).toBeNull();
    // cut right after the g, or in the middle of a rewritten "="
    for (const hash of ["#g", "#g=", "#g%3D", "#g%3", "#g%"]) expect(giftIn(hash)).toBe("broken");
  });

  it("opens a link whose = was rewritten by a chat or mail app", () => {
    const link = encodeGift({ ...gift, name: "Sam" });
    for (const eq of ["%3D", "%3d"]) expect(giftIn(`#g${eq}${link}`)).toEqual({ ...gift, name: "Sam" });
    expect(giftIn(`#g%3D${link.slice(0, 40)}`)).toBe("broken");
  });
});

describe("the wheel", () => {
  it("comes to rest inside the slice it chose, away from its edges, whatever it turned from", () => {
    for (const n of [4, 8, 11, 12]) {
      for (let index = 0; index < n; index++) {
        const from = (index * 137.5) % 720;
        const to = landingRotation(from, index, n);
        expect(to - from).toBeGreaterThan(5 * 360 - 1);
        // the slice under the crystal is the one the wheel has turned back to the top
        const under = (((360 - (to % 360)) % 360) + 360) % 360;
        const where = under / (360 / n) - index;
        expect(where).toBeGreaterThan(0.149);
        expect(where).toBeLessThan(0.851);
      }
    }
  });
});

describe("what a browser remembers of a gift", () => {
  // node has no localStorage: the same as a browser that blocks it
  it("carries the visit when storage is blocked", () => {
    expect(readSpin("x")).toBeNull();
    vault.set("gift-spin:x", { index: 2, label: "Hair glow up", at: 1 });
    expect(readSpin("x")?.label).toBe("Hair glow up");
    vault.drop("gift-spin:x");
    expect(readSpin("x")).toBeNull();
  });

  it("reads the records saved by earlier versions, and shrugs at a damaged one", () => {
    vault.set(seedsKey("old"), { seeds: 2, line: "A busy bee." });
    expect(readSeeds("old")).toEqual({ seeds: 2, line: "A busy bee." });
    vault.set("gift-progress:old", { results: [{ index: 1, label: "72 bananas", at: 5 }] });
    expect(readProgress("old")).toHaveLength(1);
    vault.set("gift-progress:old", { results: "nonsense" });
    expect(readProgress("old")).toEqual([]);
    vault.set("gift-spin:old", 7);
    expect(readSpin("old")).toBeNull();
  });
});

import { fairPick, GIFT_PRESETS } from "../client/src/components/gift/giftLink";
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

import { BEE_ONE, BEE_TWO, beeSeeds } from "../client/src/components/gift/rules";
import { dealGuild, GUILD_SPOTS, guildSeeds, LANDS, MAX_SCORE, oneSwap, scoreGuild, scoreLine, suits } from "../client/src/components/gift/guildPuzzle";

/** a repeatable random source, so a failing deal can be found again */
const seeded = (n: number) => () => ((n = (n * 1103515245 + 12345) % 2147483648) / 2147483648);

describe("the mini games", () => {
  it("every land in Guild Builder has a perfect guild of four", () => {
    LANDS.forEach((land, i) => {
      const deal = dealGuild(seeded(i + 1), i);
      expect(deal.land).toBe(land);
      const answer = deal.hand.filter((c) => deal.answer.includes(c.id));
      expect(answer.length).toBe(GUILD_SPOTS);
      expect(scoreGuild(answer, land).score).toBe(MAX_SCORE);
      expect(guildSeeds(MAX_SCORE)).toBe(2);
    });
  });

  it("deals tempting decoys: plants that would die here, and the traps", () => {
    for (let n = 1; n <= 40; n++) {
      const { hand, land } = dealGuild(seeded(n));
      expect(new Set(hand.map((c) => c.id)).size).toBe(hand.length);
      expect(hand.some((c) => !c.harm && !suits(c, land) && c.jobs.length >= 2)).toBe(true);
      expect(hand.filter((c) => c.harm).length).toBeGreaterThanOrEqual(2);
      expect(hand.length).toBeGreaterThanOrEqual(11);
    }
  });

  it("only plants that can live on the land do their jobs, and traps cost points", () => {
    const { hand, land, answer } = dealGuild(seeded(7), 0);
    const perfect = hand.filter((c) => answer.includes(c.id));
    const dying = hand.find((c) => !c.harm && !suits(c, land) && c.jobs.length >= 2)!;
    const swapped = scoreGuild([...perfect.slice(0, 3), dying], land);
    expect(swapped.score).toBeLessThan(MAX_SCORE);
    expect(swapped.verdicts[3].lives).toBe(false);
    expect(swapped.verdicts[3].line).toMatch(/would not survive/);
    const walnut = hand.find((c) => c.id === "black-walnut")!;
    expect(scoreGuild([...perfect.slice(0, 3), walnut], land).harm).toBe(2);
    expect(guildSeeds(0)).toBe(0);
  });

  it("finds the one trade that would have made a guild perfect", () => {
    const { hand, land, answer } = dealGuild(seeded(7), 0);
    const perfect = hand.filter((c) => answer.includes(c.id));
    const walnut = hand.find((c) => c.id === "black-walnut")!;
    const near = [...perfect.slice(0, 3), walnut];
    const swap = oneSwap(near, hand, land)!;
    expect(scoreGuild([...near.filter((c) => c !== swap.out), swap.into], land).score).toBe(MAX_SCORE);
  });

  it("adds up its score out loud, harm included", () => {
    const { hand, land, answer } = dealGuild(seeded(7), 0);
    const walnut = hand.find((c) => c.id === "black-walnut")!;
    const r = scoreGuild([...hand.filter((c) => answer.includes(c.id)).slice(0, 3), walnut], land);
    expect(scoreLine(r)).toBe(`${r.jobs.size} of 6 jobs and ${Math.min(3, r.layers.size)} of 3 layers, less 2 for the harm done: ${r.score}\u00a0of\u00a09\u00a0points.`);
  });

  it("no card gives away the harm it does", () => {
    for (const c of dealGuild(seeded(3)).hand.filter((x) => x.harm)) expect(c.tell).toBeTruthy();
  });

  it("each game earns none, one or two seeds", () => {
    expect([0, BEE_ONE - 1, BEE_ONE, BEE_TWO - 1, BEE_TWO, 60].map(beeSeeds)).toEqual([0, 0, 1, 1, 2, 2]);
    expect([0, 4, 5, 8, MAX_SCORE].map(guildSeeds)).toEqual([0, 0, 1, 1, 2]);
  });

  it("a link can turn the mini game off, and leaves it on by default", () => {
    expect(decodeGift(encodeGift({ ...gift, play: false }))?.play).toBe(false);
    expect(decodeGift(encodeGift(gift))?.play).toBeUndefined();
  });
});

import { priceWeight, weightedPick } from "../client/src/components/gift/giftLink";

describe("the board game wheel's odds", () => {
  it("leans gently toward the cheaper games", () => {
    expect(priceWeight(18, 18)).toBe(1);
    expect(priceWeight(45, 18)).toBeCloseTo(0.632, 2);
    const weights = [priceWeight(45, 18), priceWeight(20, 18), priceWeight(18, 18)];
    const counts = [0, 0, 0];
    const draws = 60000;
    for (let i = 0; i < draws; i++) counts[weightedPick(weights)]++;
    const total = weights.reduce((a, b) => a + b, 0);
    weights.forEach((w, k) => expect(Math.abs(counts[k] / draws - w / total)).toBeLessThan(0.01));
    expect(counts[0]).toBeLessThan(counts[1]);
    expect(counts[1]).toBeLessThan(counts[2]);
  });
});
