import { describe, expect, it } from "vitest";
import {
  DEFAULT_SIGNAL_URL,
  DEFAULT_WHATSAPP_URL,
  isTooFast,
  looksAutomatic,
  questErrorBody,
  questSuccessBody,
  quietDropBody,
} from "./questReply";

const noLinks = (body: object) => {
  expect(body).not.toHaveProperty("whatsapp");
  expect(body).not.toHaveProperty("signal");
  const s = JSON.stringify(body);
  expect(s).not.toContain("wa.me");
  expect(s).not.toContain("signal.me");
  // no phone number of any kind
  expect(s).not.toMatch(/\d{7,}/);
};

describe("messaging links on /api/quest", () => {
  it("a stored submission's reply carries WhatsApp and Signal when the server has them set", () => {
    const env = { WHATSAPP_URL: "https://wa.me/15555550100", SIGNAL_URL: "https://signal.me/#p/+15555550100" };
    expect(questSuccessBody("2026-11-22-abc", env)).toEqual({
      ok: true,
      id: "2026-11-22-abc",
      whatsapp: env.WHATSAPP_URL,
      signal: env.SIGNAL_URL,
    });
  });

  it("the links live only in the server's settings: the code holds no number, and unset or empty means no button", () => {
    expect(DEFAULT_WHATSAPP_URL).toBe("");
    expect(DEFAULT_SIGNAL_URL).toBe("");
    expect(questSuccessBody("id1", {})).toEqual({ ok: true, id: "id1" });
    const noWa = questSuccessBody("id1", { WHATSAPP_URL: "", SIGNAL_URL: "https://signal.me/#p/+15555550100" });
    expect(noWa).not.toHaveProperty("whatsapp");
    expect(noWa).toHaveProperty("signal");
    const noSignal = questSuccessBody("id1", { WHATSAPP_URL: "https://wa.me/15555550100", SIGNAL_URL: "" });
    expect(noSignal).not.toHaveProperty("signal");
    expect(noSignal).toHaveProperty("whatsapp");
  });

  it("the quiet drop for a too-fast bot carries neither link", () => {
    const body = quietDropBody();
    expect(body).toEqual({ ok: true, id: "x" });
    noLinks(body);
  });

  it("error replies carry neither link", () => {
    for (const msg of [
      "Something in the form didn't come through. Please check and try again.",
      "Answer at least one quest, by voice or in writing.",
      "Something went wrong saving your message. Please email rieki@pm.me directly.",
    ]) {
      const body = questErrorBody(msg);
      expect(body).toEqual({ error: msg });
      noLinks(body);
    }
  });

  it("only submissions under four seconds count as too fast", () => {
    const now = 1_000_000;
    expect(isTooFast(now - 1000, now)).toBe(true);
    expect(isTooFast(now - 3999, now)).toBe(true);
    expect(isTooFast(now - 4000, now)).toBe(false);
    expect(isTooFast(undefined, now)).toBe(false);
    expect(isTooFast(now + 5 * 60_000, now)).toBe(false); // a clock that runs ahead of ours
  });

  it("goes by how long the form was open when the form says so, whatever the visitor's clock reads", () => {
    const now = 1_000_000_000;
    expect(looksAutomatic({ openMs: 3999 }, now)).toBe(true);
    expect(looksAutomatic({ openMs: 4000 }, now)).toBe(false);
    expect(looksAutomatic({ openMs: 32_000, startedAt: now - 2000 }, now)).toBe(false);
    expect(looksAutomatic({ startedAt: now - 2000 }, now)).toBe(true);
    expect(looksAutomatic({}, now)).toBe(false);
  });
});
