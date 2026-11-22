import { describe, expect, it } from "vitest";
import {
  DEFAULT_SIGNAL_URL,
  DEFAULT_WHATSAPP_URL,
  isTooFast,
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
  expect(s).not.toContain("3853703537");
};

describe("messaging links on /api/quest", () => {
  it("a stored submission's reply carries WhatsApp and Signal", () => {
    expect(questSuccessBody("2026-11-22-abc", {})).toEqual({
      ok: true,
      id: "2026-11-22-abc",
      whatsapp: "https://wa.me/13853703537",
      signal: "https://signal.me/#p/+13853703537",
    });
    expect(DEFAULT_WHATSAPP_URL).toBe("https://wa.me/13853703537");
    expect(DEFAULT_SIGNAL_URL).toBe("https://signal.me/#p/+13853703537");
  });

  it("WHATSAPP_URL and SIGNAL_URL override the defaults, and an empty value turns one off", () => {
    const env = { WHATSAPP_URL: "https://wa.me/15550000000", SIGNAL_URL: "https://signal.me/#p/+15550000000" };
    expect(questSuccessBody("id1", env)).toMatchObject({ whatsapp: env.WHATSAPP_URL, signal: env.SIGNAL_URL });
    const noWa = questSuccessBody("id1", { WHATSAPP_URL: "" });
    expect(noWa).not.toHaveProperty("whatsapp");
    expect(noWa).toHaveProperty("signal", DEFAULT_SIGNAL_URL);
    const noSignal = questSuccessBody("id1", { SIGNAL_URL: "" });
    expect(noSignal).not.toHaveProperty("signal");
    expect(noSignal).toHaveProperty("whatsapp", DEFAULT_WHATSAPP_URL);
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
  });
});
