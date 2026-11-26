/*
 * A line one partner keeps for the other ("one line to my beloved") is a
 * journal entry marked private. Only the two partners are ever sent it.
 */

import { describe, expect, it } from "vitest";

describe("a note between the two partners", () => {
  it("is kept for them and never sent to a household, a guest or an elder", async () => {
    const { demoDocs } = await import("../../shared/wedding/demo");
    const { applyStep } = await import("../../shared/wedding/apply");
    const { viewFor } = await import("../../shared/wedding/view");
    const d = demoDocs();
    let n = 0;
    const done = applyStep(
      d,
      { step: "journal.add", text: "You are the dawn to me.", private: true },
      { role: "partner", seat: "a", guestId: "g-partner-a" },
      { now: "2027-06-01T08:00:00.000Z", id: () => `pv${++n}` },
    );
    const partner = viewFor(done.docs, { role: "partner", seat: "b", guestId: "g-partner-b" });
    expect(JSON.stringify(partner.after.journal)).toContain("You are the dawn to me.");
    const household = done.docs.circle.households[0];
    for (const actor of [
      { role: "household" as const, householdId: household.id, guestId: "g-h" },
      { role: "guest" as const, guestId: "g-guest" },
      { role: "elder" as const, guestId: "g-elder" },
    ]) {
      expect(JSON.stringify(viewFor(done.docs, actor))).not.toContain("You are the dawn to me.");
    }
  });
});

describe("how we met, and who one person hopes to meet", () => {
  it("is sent to the partners and to no one else", async () => {
    const { demoDocs } = await import("../../shared/wedding/demo");
    const { viewFor } = await import("../../shared/wedding/view");
    const d = demoDocs();
    d.plan.couple.howWeMet = "We met under the old walnut at the midsummer fire.";
    const partner = viewFor(d, { role: "partner", seat: "a", guestId: "g-partner-a" });
    expect(partner.plan.couple.howWeMet).toContain("old walnut");
    const household = d.circle.households[0];
    for (const actor of [
      { role: "household" as const, householdId: household.id, guestId: "g-h" },
      { role: "guest" as const, guestId: "g-guest" },
      { role: "elder" as const, guestId: "g-elder" },
    ]) {
      expect(JSON.stringify(viewFor(d, actor))).not.toContain("old walnut");
    }
  });
});
