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
