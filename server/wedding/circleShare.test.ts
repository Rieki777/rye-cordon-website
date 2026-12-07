/*
 * Fix-S (QA-2, December 2026): nobody holding a guest or household link can
 * make a design's gifts, journal, rhymes, offers or photos refuse the partners
 * or the real guests. Each list counts only what is live, the circle has a
 * share of its own, one guest id a smaller one, and a partner is never refused
 * because of what the circle wrote. Each test is at the size that matters.
 */

import { describe, expect, it } from "vitest";
import { applyStep, HiddenFull, ShareRefusal } from "../../shared/wedding/apply";
import { StepError, type Step } from "../../shared/wedding/steps";
import { LIMITS, type Actor, type Docs, type Journal } from "../../shared/wedding/types";
import { GUEST, GUEST2, makeCtx, PA, run, seededWedding } from "./testkit";

const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    // the key the server sends: a guest at their own share is told so, never that the design is full
    if (e instanceof ShareRefusal || e instanceof HiddenFull) return e.key;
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
    expect(code(() => run(d, { step: "journal.add", text: "hi", name: "Pat", itemId: ids.hens }, GUEST2))).toBe("your-share");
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
    expect(code(() => run(one, { step: "rhyme.add", name: "Same", text: "again" }, GUEST))).toBe("your-share");
    expect(code(() => run(one, { step: "rhyme.add", name: "Other", text: "mine" }, GUEST2))).toBe("no error");
  });

  it("nit 4: a fill of 500 is hidden and everyone still writes; past 500 hidden, hiding is refused and no rhyme is ever let go of", { timeout: 60_000 }, () => {
    let { docs: d } = seededWedding();
    // the seeded wall's own rhymes (one of them hidden) set aside, so the numbers are the limit's own
    d = { ...d, circle: { ...d.circle, rhymes: [] } };
    const ctx = makeCtx(7000);
    const fill = (round: number) => {
      for (let i = d.circle.rhymes.filter((r) => !r.hidden).length; i < LIMITS.rhymes; i++) d = applyStep(d, { step: "rhyme.add", name: "Fill", text: `x${round}-${i}` } as Step, guest(round * 1000 + i), ctx).docs;
    };
    fill(0);
    expect(code(() => run(d, { step: "rhyme.add", name: "A real guest", text: "mine" }, GUEST))).toBe("full");
    for (const r of d.circle.rhymes.filter((x) => !x.hidden)) d = applyStep(d, { step: "rhyme.hide", id: r.id, hidden: true } as Step, PA, ctx).docs;
    // the first fill, hidden: guests write again, and the partners too
    expect(code(() => run(d, { step: "rhyme.add", name: "A real guest", text: "mine" }, GUEST))).toBe("no error");
    expect(code(() => run(d, { step: "rhyme.add", name: "John", text: "ours" }, PA))).toBe("no error");
    // a second fill: as many are hidden as are kept, so the next hide is refused in words of its own, and nothing goes
    fill(1);
    const written = d.circle.rhymes.map((r) => `${r.id}|${r.text}`);
    expect(written).toHaveLength(LIMITS.rhymes * 2);
    const next = d.circle.rhymes.find((r) => !r.hidden)!;
    expect(code(() => run(d, { step: "rhyme.hide", id: next.id, hidden: true }, PA))).toBe("hidden-full");
    // hiding one already hidden is no change, and is never refused
    const old = d.circle.rhymes.find((r) => r.hidden)!;
    expect(code(() => run(d, { step: "rhyme.hide", id: old.id, hidden: true }, PA))).toBe("no error");
    // the way out the words give: show a hidden one again, then this one hides
    d = run(d, { step: "rhyme.hide", id: old.id, hidden: false }, PA).docs;
    d = run(d, { step: "rhyme.hide", id: next.id, hidden: true }, PA).docs;
    expect(d.circle.rhymes.find((r) => r.id === next.id)!.hidden).toBe(true);
    expect(d.circle.rhymes.filter((r) => r.hidden)).toHaveLength(LIMITS.rhymes);
    // every rhyme ever written is still there, word for word, for the couple to read and show again
    expect(d.circle.rhymes.map((r) => `${r.id}|${r.text}`)).toEqual(written);
  });

  it("R-32: a partner removes a rhyme for good, shown or hidden; a guest or a household never can; a rhyme already gone is no change", () => {
    const { docs, ids } = seededWedding();
    const [shown, hidden] = [docs.circle.rhymes.find((r) => !r.hidden)!, docs.circle.rhymes.find((r) => r.hidden)!];
    for (const who of [GUEST, { role: "household", householdId: ids.hhA, guestId: "gA" } as Actor]) {
      expect(code(() => run(docs, { step: "rhyme.remove", id: shown.id }, who))).toBe("not-allowed");
    }
    let d = run(docs, { step: "rhyme.remove", id: shown.id }, PA).docs;
    d = run(d, { step: "rhyme.remove", id: hidden.id }, PA).docs;
    expect(d.circle.rhymes.map((r) => r.id)).not.toContain(shown.id);
    expect(d.circle.rhymes.map((r) => r.id)).not.toContain(hidden.id);
    expect(d.circle.rhymes).toHaveLength(docs.circle.rhymes.length - 2);
    const again = run(d, { step: "rhyme.remove", id: shown.id }, PA);
    expect(again.docs.circle).toEqual(d.circle);
  });

  it("R-32: the wall never closes for good: at 500 hidden and 500 shown, removing one lets the refused hide through, and a guest writes again", { timeout: 60_000 }, () => {
    let { docs: d } = seededWedding();
    d = { ...d, circle: { ...d.circle, rhymes: [] } };
    const ctx = makeCtx(7100);
    const fill = (round: number) => {
      for (let i = d.circle.rhymes.filter((r) => !r.hidden).length; i < LIMITS.rhymes; i++) d = applyStep(d, { step: "rhyme.add", name: "Fill", text: `x${round}-${i}` } as Step, guest(round * 1000 + i), ctx).docs;
    };
    fill(0);
    for (const r of d.circle.rhymes.filter((x) => !x.hidden)) d = applyStep(d, { step: "rhyme.hide", id: r.id, hidden: true } as Step, PA, ctx).docs;
    fill(1);
    // the flood's worst: guests are told the wall is full, and the couple cannot hide another
    expect(code(() => run(d, { step: "rhyme.add", name: "A real guest", text: "mine" }, GUEST))).toBe("full");
    const flood = d.circle.rhymes.find((r) => !r.hidden)!;
    expect(code(() => run(d, { step: "rhyme.hide", id: flood.id, hidden: true }, PA))).toBe("hidden-full");
    // a hidden one removed for good makes room, and the refused hide goes through
    d = run(d, { step: "rhyme.remove", id: d.circle.rhymes.find((r) => r.hidden)!.id }, PA).docs;
    d = run(d, { step: "rhyme.hide", id: flood.id, hidden: true }, PA).docs;
    expect(d.circle.rhymes.find((r) => r.id === flood.id)!.hidden).toBe(true);
    // a flood rhyme still shown, removed for good: a real guest writes again
    d = run(d, { step: "rhyme.remove", id: d.circle.rhymes.find((r) => !r.hidden)!.id }, PA).docs;
    expect(code(() => run(d, { step: "rhyme.add", name: "A real guest", text: "mine" }, GUEST))).toBe("no error");
  });

  it("declined offers leave room, and one guest id has five", () => {
    const { docs } = seededWedding();
    const of = (n: number, over = {}) => Array.from({ length: n }, (_, i) => ({ id: `o${i}`, guestId: `gx${i}`, name: "n", text: "t", createdAt: "t", ...over }));
    const declined: Docs = { ...docs, circle: { ...docs.circle, offers: of(LIMITS.offers, { declinedAt: "t" }) } };
    expect(code(() => run(declined, { step: "offer.add", name: "A real guest", text: "a cake" }, GUEST))).toBe("no error");
    const one: Docs = { ...docs, circle: { ...docs.circle, offers: of(LIMITS.offersPerGuest, { guestId: GUEST.guestId }) } };
    expect(code(() => run(one, { step: "offer.add", name: "Same", text: "more" }, GUEST))).toBe("your-share");
    expect(code(() => run(one, { step: "offer.add", name: "Other", text: "bread" }, GUEST2))).toBe("no error");
    // placed offers are gifts on their way, not offers waiting
    const placed: Docs = { ...docs, circle: { ...docs.circle, offers: of(LIMITS.offers, { placedItemId: "x" }) } };
    expect(code(() => run(placed, { step: "offer.add", name: "A real guest", text: "a cake" }, GUEST))).toBe("no error");
    const waiting: Docs = { ...docs, circle: { ...docs.circle, offers: of(LIMITS.offers) } };
    expect(code(() => run(waiting, { step: "offer.add", name: "A guest", text: "a cake" }, GUEST))).toBe("full");
  });

  it("B1: declined offers are kept only so far, so declining always makes room", () => {
    const { docs } = seededWedding();
    const of = (n: number, over = {}) => Array.from({ length: n }, (_, i) => ({ id: `o${i}`, guestId: `gx${i}`, name: "n", text: "t", createdAt: "t", ...over }));
    let d: Docs = { ...docs, circle: { ...docs.circle, offers: [...of(LIMITS.offers, { declinedAt: "2026-01-01T00:00:00.000Z" }), ...docs.circle.offers] } };
    d = run(d, { step: "offer.decline", id: docs.circle.offers[0].id }, PA).docs;
    expect(d.circle.offers.filter((o) => o.declinedAt).length).toBe(LIMITS.offers);
    // the oldest declined went, the one declined just now stayed
    expect(d.circle.offers.some((o) => o.id === docs.circle.offers[0].id)).toBe(true);
    expect(d.circle.offers.some((o) => o.id === "o0")).toBe(false);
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
    expect(code(() => run(one, { step: "journal.add", text: "mine", name: "Pat", itemId: ids.hens, photo: { id: "guestpic02", w: 100, h: 100 } }, GUEST2))).toBe("your-share");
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
