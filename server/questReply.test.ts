import { describe, expect, it } from "vitest";
import { DEFAULT_WHATSAPP_URL, isTooFast, questSuccessBody, quietDropBody } from "./questReply";

describe("WhatsApp gating on /api/quest", () => {
  it("a stored submission's reply carries the WhatsApp link", () => {
    const body = questSuccessBody("2026-11-22-abc", {});
    expect(body).toEqual({ ok: true, id: "2026-11-22-abc", whatsapp: "https://wa.me/13853703537" });
    expect(DEFAULT_WHATSAPP_URL).toBe("https://wa.me/13853703537");
  });

  it("WHATSAPP_URL overrides the default, and an empty value turns it off", () => {
    expect(questSuccessBody("id1", { WHATSAPP_URL: "https://wa.me/15550000000" })).toMatchObject({
      whatsapp: "https://wa.me/15550000000",
    });
    expect(questSuccessBody("id1", { WHATSAPP_URL: "" })).not.toHaveProperty("whatsapp");
  });

  it("the quiet drop for a too-fast bot carries no WhatsApp link", () => {
    const body = quietDropBody();
    expect(body).toEqual({ ok: true, id: "x" });
    expect(body).not.toHaveProperty("whatsapp");
    expect(JSON.stringify(body)).not.toContain("wa.me");
  });

  it("only submissions under four seconds count as too fast", () => {
    const now = 1_000_000;
    expect(isTooFast(now - 1000, now)).toBe(true);
    expect(isTooFast(now - 3999, now)).toBe(true);
    expect(isTooFast(now - 4000, now)).toBe(false);
    expect(isTooFast(undefined, now)).toBe(false);
  });
});
