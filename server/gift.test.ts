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
