/*
 * Fix-S (QA2-09): the voice quest's "link" becomes an href in Rye's email and
 * inbox, so only an http or https address is kept.
 */

import { describe, expect, it } from "vitest";
import { questLink, questSchema } from "./voiceQuest";

const form = (link?: string) => ({ path: Object.keys(questSchema.shape.path.enum)[0], name: "Ana", email: "ana@example.com", answers: [{ prompt: "Who are you", text: "hello" }], ...(link !== undefined ? { link } : {}) });

describe("the quest's link", () => {
  it("keeps http and https addresses", () => {
    expect(questLink("https://ana.example/me")).toBe("https://ana.example/me");
    expect(questLink("http://ana.example")).toBe("http://ana.example/");
  });

  it("gives a bare address https", () => {
    expect(questLink("ana.example/garden")).toBe("https://ana.example/garden");
    expect(questLink("  www.ana.example  ")).toBe("https://www.ana.example/");
  });

  it("refuses any other scheme, whatever its case or spacing", () => {
    for (const bad of ["javascript:alert(1)", "JavaScript:alert(1)", " data:text/html,hi", "file:///etc/passwd", "vbscript:x"]) {
      expect(questLink(bad)).toBeNull();
      expect(questSchema.safeParse(form(bad)).success).toBe(false);
    }
  });

  it("leaves out text that is no address, and keeps the message", () => {
    expect(questLink("my instagram")).toBeUndefined();
    const p = questSchema.safeParse(form("my instagram"));
    expect(p.success).toBe(true);
    expect(p.success && p.data.link).toBeUndefined();
    expect(questSchema.safeParse(form()).success).toBe(true);
  });

  it("stores the address it checked", () => {
    const p = questSchema.safeParse(form("ana.example"));
    expect(p.success && p.data.link).toBe("https://ana.example/");
  });
});
