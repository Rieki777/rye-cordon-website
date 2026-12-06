/*
 * Fix-S (QA-2, December 2026): nobody holding a guest or household link can
 * make a design's gifts, journal, rhymes, offers or photos refuse the partners
 * or the real guests. Each list counts only what is live, the circle has a
 * share of its own, one guest id a smaller one, and a partner is never refused
 * because of what the circle wrote. Each test is at the size that matters.
 */

import { describe, expect, it } from "vitest";
import { applyStep } from "../../shared/wedding/apply";
import { StepError, type Step } from "../../shared/wedding/steps";
import { LIMITS, type Actor, type Docs, type Journal } from "../../shared/wedding/types";
import { GUEST, GUEST2, makeCtx, PA, run, seededWedding } from "./testkit";

const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    if (e instanceof StepError) return e.code;
    throw e;
  }
  return "no error";
};

const guest = (n: number): Actor => ({ role: "guest", guestId: `gx${n}` });

describe("QA2-01: claims let go of never fill the registry", () => {
  it("after 3001 claim and release cycles by one guest, a guest's claim and a partner's claim both apply, and what is kept stays bounded", { timeout: 60_000 }, () => {
    const { docs: start, ids } = seededWedding();
    const ctx = makeCtx(5000);
    let d = start;
    for (let i = 0; i < 3001; i++) {
      const c = applyStep(d, { step: "claim.add", itemId: ids.apple, qty: 1, name: "Loop" } as Step, GUEST, ctx);
      d = applyStep(c.docs, { step: "claim.release", id: c.id! } as Step, GUEST, ctx).docs;
    }
    const released = d.circle.claims.filter((c) => c.releasedAt).length;
    expect(released).toBe(LIMITS.releasedKept);
    expect(code(() => run(d, { step: "claim.add", itemId: ids.apple, qty: 1, name: "A real guest" }, GUEST2))).toBe("no error");
    expect(code(() => run(d, { step: "claim.add", itemId: ids.apple, qty: 1, name: "The couple" }, PA))).toBe("no error");
    // a claim still held is never what goes
    expect(d.circle.claims.some((c) => c.id === ids.claimA && !c.releasedAt)).toBe(true);
  });

  it("when the circle holds its whole share of live claims, a guest is refused and the partners still claim and place an offer", () => {
    const { docs, ids } = seededWedding();
    const live = docs.circle.claims.filter((c) => !c.releasedAt).length;
    const big = { ...docs.plan.items.find((i) => i.id === ids.work)!, qty: 9999 };
    const d: Docs = {
      ...docs,
      plan: { ...docs.plan, items: docs.plan.items.map((i) => (i.id === ids.work ? big : i)) },
      circle: {
        ...docs.circle,
        claims: [...docs.circle.claims, ...Array.from({ length: LIMITS.claims - live }, (_, i) => ({ id: `cl${i}`, itemId: ids.work, guestId: `gx${i}`, name: "n", qty: 1, createdAt: "t" }))],
      },
    };
    expect(code(() => run(d, { step: "claim.add", itemId: ids.work, qty: 1, name: "One more" }, GUEST))).toBe("full");
    expect(code(() => run(d, { step: "claim.add", itemId: ids.work, qty: 1, name: "The couple" }, PA))).toBe("no error");
    expect(code(() => run(d, { step: "offer.place", id: d.circle.offers[0].id, itemId: ids.work }, PA))).toBe("no error");
  });
});

describe("QA2-02: the circle cannot lock the partners out of their journal", () => {
  const notes = (n: number, over: Partial<Journal> = {}): Journal[] =>
    Array.from({ length: n }, (_, i) => ({ id: `jg${i}`, itemId: "x", name: "n", by: "guest", guestId: `gx${i}`, text: "t", createdAt: "t", ...over }));

  it("with the circle's share filled, a partner's note still applies and the next guest note is refused", () => {
    const { docs, ids } = seededWedding();
    const d: Docs = { ...docs, after: { ...docs.after, journal: [...docs.after.journal, ...notes(LIMITS.circleJournal)] } };
    expect(code(() => run(d, { step: "journal.add", text: "our own note" }, PA))).toBe("no error");
    expect(code(() => run(d, { step: "journal.add", text: "hi", name: "Pat", itemId: ids.hens }, GUEST2))).toBe("full");
  });

  it("even with as many circle notes as the old shared limit, the partners still write", () => {
    const { docs } = seededWedding();
    const d: Docs = { ...docs, after: { ...docs.after, journal: notes(LIMITS.journal) } };
    expect(code(() => run(d, { step: "journal.add", text: "our own note" }, PA))).toBe("no error");
  });

  it("one guest id has a share of its own, and another guest still writes", () => {
    const { docs, ids } = seededWedding();
    const d: Docs = { ...docs, after: { ...docs.after, journal: notes(LIMITS.journalPerGuest, { guestId: GUEST2.guestId }) } };
    expect(code(() => run(d, { step: "journal.add", text: "hi", name: "Pat", itemId: ids.hens }, GUEST2))).toBe("full");
    const held = run(d, { step: "claim.add", itemId: ids.apple, qty: 1, name: "Pia" }, GUEST).docs;
    expect(code(() => run(held, { step: "journal.add", text: "hi", name: "Pia", itemId: ids.apple }, GUEST))).toBe("no error");
  });
});

describe("QA2-03: rhymes, offers and photos follow the same rule", () => {
  it("hidden rhymes leave room; one guest id has five; a partner writes past the circle's share", () => {
    const { docs } = seededWedding();
    const rh = (n: number, over = {}) => Array.from({ length: n }, (_, i) => ({ id: `r${i}`, guestId: `gx${i}`, name: "n", text: "t", createdAt: "t", ...over }));
    const hidden: Docs = { ...docs, circle: { ...docs.circle, rhymes: rh(LIMITS.rhymes, { hidden: true }) } };
    expect(code(() => run(hidden, { step: "rhyme.add", name: "A real guest", text: "a rhyme" }, GUEST))).toBe("no error");
    const shown: Docs = { ...docs, circle: { ...docs.circle, rhymes: rh(LIMITS.rhymes) } };
    expect(code(() => run(shown, { step: "rhyme.add", name: "A guest", text: "a rhyme" }, GUEST))).toBe("full");
    expect(code(() => run(shown, { step: "rhyme.add", name: "John", text: "our rhyme" }, PA))).toBe("no error");
    const one: Docs = { ...docs, circle: { ...docs.circle, rhymes: rh(LIMITS.rhymesPerGuest, { guestId: GUEST.guestId }) } };
    expect(code(() => run(one, { step: "rhyme.add", name: "Same", text: "again" }, GUEST))).toBe("full");
    expect(code(() => run(one, { step: "rhyme.add", name: "Other", text: "mine" }, GUEST2))).toBe("no error");
    // what is kept stays bounded even so
    const kept: Docs = { ...docs, circle: { ...docs.circle, rhymes: rh(2 * LIMITS.rhymes, { hidden: true }) } };
    expect(code(() => run(kept, { step: "rhyme.add", name: "John", text: "x" }, PA))).toBe("full");
  });

  it("declined offers leave room, and one guest id has five", () => {
    const { docs } = seededWedding();
    const of = (n: number, over = {}) => Array.from({ length: n }, (_, i) => ({ id: `o${i}`, guestId: `gx${i}`, name: "n", text: "t", createdAt: "t", ...over }));
    const declined: Docs = { ...docs, circle: { ...docs.circle, offers: of(LIMITS.offers, { declinedAt: "t" }) } };
    expect(code(() => run(declined, { step: "offer.add", name: "A real guest", text: "a cake" }, GUEST))).toBe("no error");
    const one: Docs = { ...docs, circle: { ...docs.circle, offers: of(LIMITS.offersPerGuest, { guestId: GUEST.guestId }) } };
    expect(code(() => run(one, { step: "offer.add", name: "Same", text: "more" }, GUEST))).toBe("full");
    expect(code(() => run(one, { step: "offer.add", name: "Other", text: "bread" }, GUEST2))).toBe("no error");
  });

  it("the circle's photos never use the partners' room", () => {
    const { docs, ids } = seededWedding();
    const pics: Journal[] = Array.from({ length: LIMITS.circlePhotos }, (_, i) => ({ id: `jp${i}`, itemId: "x", name: "n", by: "guest", guestId: `gx${i}`, text: "t", createdAt: "t", photo: { id: `photo${i}xx`, w: 100, h: 100 } }));
    const d: Docs = { ...docs, after: { ...docs.after, journal: pics } };
    expect(code(() => run(d, { step: "journal.add", text: "our tree", photo: { id: "ourphoto01", w: 100, h: 100 } }, PA))).toBe("no error");
    expect(code(() => run(d, { step: "journal.add", text: "mine", name: "Pat", itemId: ids.hens, photo: { id: "guestpic01", w: 100, h: 100 } }, GUEST2))).toBe("full");
    // without a photo the guest's note still goes
    expect(code(() => run(d, { step: "journal.add", text: "mine", name: "Pat", itemId: ids.hens }, GUEST2))).toBe("no error");
    const one: Docs = { ...docs, after: { ...docs.after, journal: pics.slice(0, LIMITS.photosPerGuest).map((j) => ({ ...j, guestId: GUEST2.guestId })) } };
    expect(code(() => run(one, { step: "journal.add", text: "mine", name: "Pat", itemId: ids.hens, photo: { id: "guestpic02", w: 100, h: 100 } }, GUEST2))).toBe("full");
  });

  it("a guest's own share is counted by guest id, never by name", () => {
    const { docs } = seededWedding();
    const d: Docs = { ...docs, circle: { ...docs.circle, rhymes: Array.from({ length: LIMITS.rhymesPerGuest }, (_, i) => ({ id: `r${i}`, guestId: guest(i).guestId, name: "Pia", text: "t", createdAt: "t" })) } };
    expect(code(() => run(d, { step: "rhyme.add", name: "Pia", text: "mine" }, GUEST))).toBe("no error");
  });
});

describe("QA2-04: a map note's replies have a ceiling", () => {
  it("refuses the reply past the ceiling", () => {
    const { docs } = seededWedding();
    const note = docs.plan.notes[0];
    const full: Docs = { ...docs, plan: { ...docs.plan, notes: [{ ...note, replies: Array.from({ length: LIMITS.replies }, () => ({ by: "a" as const, text: "t", at: "t" })) }] } };
    expect(code(() => run(full, { step: "note.reply", id: note.id, text: "one more" }, PA))).toBe("full");
    expect(code(() => run(docs, { step: "note.reply", id: note.id, text: "first" }, PA))).toBe("no error");
  });
});
