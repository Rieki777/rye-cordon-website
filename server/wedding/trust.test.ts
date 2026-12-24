/*
 * Lane TRUST: so nobody is lost or surprised (update list 1.1 to 1.6).
 *  - one person, one line: a claimant key in the partners' view, and the merge
 *  - old "already together" designs read without wedding words
 *  - the land's own clock, the same for every role
 *  - "just for me" on a partner's notes and photos, and what a circle will see
 *  - designs remembered on this device
 * The HTTP side (the zip, the photo route) is in trusthttp.test.ts; the zip
 * writer itself in zip.test.ts.
 */

import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { describe, expect, it, vi } from "vitest";
import { applyStep } from "../../shared/wedding/apply";
import { claimantKey, onePerPerson } from "../../shared/wedding/claimants";
import { demoDocs } from "../../shared/wedding/demo";
import { speechLines } from "../../shared/wedding/land";
import { keepByDefault, keepLabel, noteReaders, partnerNotes, seeWords } from "../../shared/wedding/seeFirst";
import { stepSchema, STEP_ROLES, type Step } from "../../shared/wedding/steps";
import { unwed, unwedItem } from "../../shared/wedding/terms";
import type { Actor, Docs, Journal } from "../../shared/wedding/types";
import { viewFor } from "../../shared/wedding/view";
import { clockFromLon, daysToGo, holidaysOf, landNoon, landToday, nextHoliday, roundFrom } from "../../shared/wedding/year";
import { daysUntil } from "../../shared/wedding/dayWords";
import { bringersLine } from "../../client/src/components/wedding/circle/helpers";
import { plantList } from "../../client/src/components/wedding/day/logic";
import { WhatTheyWillSee } from "../../client/src/components/wedding/circle/WhatTheyWillSee";
import CircleStage from "../../client/src/components/wedding/circle/CircleStage";
import { WeddingProvider } from "../../client/src/components/wedding/store";
import { deviceDesign, deviceDesigns, forgetByKey, forgetBySid, forgetDesign, rememberDesign, touchDesign, DEVICE_KEY } from "../../client/src/components/wedding/journey/linkMemory";
import { makeCtx } from "./testkit";

const PARTNER: Actor = { role: "partner", seat: "a", guestId: "gp" };
const ELDER: Actor = { role: "elder", guestId: "ge" };

const go = (docs: Docs, step: Record<string, unknown>, actor: Actor, ctx = makeCtx(500)) => applyStep(docs, stepSchema.parse(step) as Step, actor, ctx);

/** the sample, with its claims cleared, and a row of ten apples */
function rowDocs() {
  let d = demoDocs();
  d.circle.claims = [];
  const ctx = makeCtx(100);
  const r = go(d, { step: "item.add", item: { role: "fence-tree", label: "the apple row", at: { x: 10, y: 10 }, row: { x: 40, y: 10 }, qty: 10, when: "day", gift: { open: true } } }, PARTNER, ctx);
  d = r.docs;
  return { d, row: r.id!, ctx };
}

/* ---------------- 1.5 one person, one line ---------------- */

describe("1.5 one person, one line", () => {
  it("onePerPerson merges a person's claims in the order they first appear and sums their counts", () => {
    const lines = onePerPerson([
      { id: "c1", qty: 5, name: "Karin Lindqvist", who: "k" },
      { id: "c2", qty: 1, name: "Ana", who: "a" },
      { id: "c3", qty: 2, name: "Karin Lindqvist", who: "k" },
    ]);
    expect(lines.map((l) => [l.name, l.qty, l.claims.map((c) => c.id)])).toEqual([
      ["Karin Lindqvist", 7, ["c1", "c3"]],
      ["Ana", 1, ["c2"]],
    ]);
  });

  it("never merges by guesswork: without a key, two claims stay two, even with the same name", () => {
    expect(onePerPerson([{ id: "c1", qty: 1, name: "Sam" }, { id: "c2", qty: 1, name: "Sam" }])).toHaveLength(2);
    // a participant's own page can say which claims are theirs
    const mine = onePerPerson([{ id: "c1", qty: 2, mine: true }, { id: "c2", qty: 3, mine: true }, { id: "c3", qty: 1, mine: false }], (c) => (c.mine ? "me" : c.id));
    expect(mine.map((l) => l.qty)).toEqual([5, 1]);
  });

  it("claimantKey is short, one-way and per design: it never carries the id it came from", () => {
    const c = { guestId: "Gx7_secretGuestId", name: "Karin" };
    const k = claimantKey("plan-one", c);
    expect(k).toMatch(/^[0-9a-z]{6,12}$/);
    expect(k).not.toContain("secret");
    expect(claimantKey("plan-one", c)).toBe(k);
    expect(claimantKey("plan-two", c)).not.toBe(k);
    expect(claimantKey("plan-one", { guestId: "other", name: "Karin" })).not.toBe(k);
    // a household is one line whoever's phone it was
    expect(claimantKey("p", { householdId: "hh1", guestId: "a", name: "x" })).toBe(claimantKey("p", { householdId: "hh1", guestId: "b", name: "y" }));
    // claims the couple entered for people with no phone share the partner's browser id: they are told apart by name
    expect(claimantKey("p", { byCouple: true, guestId: "gp", name: "Oma" })).not.toBe(claimantKey("p", { byCouple: true, guestId: "gp", name: "Opa" }));
  });

  it("the partners' view carries a who on every claim; the circle and the elders never get one", () => {
    const { d, row, ctx } = rowDocs();
    let docs = go(d, { step: "claim.add", itemId: row, qty: 5, name: "Karin Lindqvist" }, { role: "guest", guestId: "gk" }, ctx).docs;
    docs = go(docs, { step: "claim.add", itemId: row, qty: 2, name: "Karin Lindqvist" }, { role: "guest", guestId: "gk" }, ctx).docs;
    docs = go(docs, { step: "claim.add", itemId: row, qty: 1, name: "Ana Ruiz" }, { role: "guest", guestId: "ga" }, ctx).docs;
    const pv = viewFor(docs, PARTNER);
    const mine = pv.circle.claims.filter((c) => c.itemId === row);
    expect(mine).toHaveLength(3);
    expect(mine[0].who).toBeTruthy();
    expect(mine[0].who).toBe(mine[1].who);
    expect(mine[2].who).not.toBe(mine[0].who);
    const text = JSON.stringify(pv.circle.claims);
    expect(text).not.toContain("gk");
    for (const a of [ELDER, { role: "guest", guestId: "ga" } as Actor, { role: "guest", guestId: "gk" } as Actor]) {
      expect(viewFor(docs, a).circle.claims.every((c) => c.who === undefined)).toBe(true);
    }
  });

  it("the circle's line, the speech and the plant list name a person once, with the counts summed", () => {
    const { d, row, ctx } = rowDocs();
    let docs = go(d, { step: "claim.add", itemId: row, qty: 5, name: "Karin Lindqvist" }, { role: "guest", guestId: "gk" }, ctx).docs;
    docs = go(docs, { step: "claim.add", itemId: row, qty: 2, name: "Karin Lindqvist" }, { role: "guest", guestId: "gk" }, ctx).docs;
    docs = go(docs, { step: "claim.add", itemId: row, qty: 1, name: "Ana Ruiz" }, { role: "guest", guestId: "ga" }, ctx).docs;
    const v = viewFor(docs, PARTNER);
    const item = v.plan.items.find((i) => i.id === row)!;
    expect(bringersLine(item, v.circle.claims)).toBe("Karin Lindqvist brings 7, Ana Ruiz brings 1");
    const line = speechLines(v.plan, v.day, v.circle.claims).find((l) => l.itemId === row)!;
    expect(line.bringers).toEqual(["Karin Lindqvist", "Ana Ruiz"]);
    // every claim is still there for the stretches and the spots
    expect(line.claimIds).toHaveLength(3);
    const rowOnList = plantList(v.plan, v.day, v.circle.claims).flatMap((g) => g.rows).find((r) => r.itemId === row)!;
    expect(rowOnList.bringers).toEqual(["Karin Lindqvist", "Ana Ruiz"]);
    expect(rowOnList.open).toBe(2);

    // the circle's own page for the row: one entry for Karin, with a release for each stretch
    const html = renderToStaticMarkup(
      h(Router, { ssrPath: `/w/abc1234567/circle/${row}` } as never, h(WeddingProvider, { sid: "abc1234567", first: v, fallback: () => null } as never, h(CircleStage))),
    );
    const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(text).toContain("Karin Lindqvist brings 7, in 2 stretches");
    expect(text).not.toContain("Karin Lindqvist brings 5");
    expect(text).toContain("Release this stretch of 5");
    expect(text).toContain("Release this stretch of 2");
  });
});

/* ---------------- 1.4 old "already together" designs ---------------- */

/** a design laid out as "already together" before the fix: its stored names still say wedding */
function oldTogether(): Docs {
  const d = demoDocs();
  d.plan.couple.together = true;
  const mound = d.plan.items.find((i) => i.role === "mound")!;
  mound.label = "the wedding mound";
  const feast = d.plan.items.find((i) => i.role === "feast") ?? d.plan.items.find((i) => i.role === "music")!;
  feast.role = "feast";
  feast.label = "the wedding feast";
  feast.gift = { open: true, note: "A dish to share after the wedding." };
  const work = d.plan.items.find((i) => i.role === "work")!;
  work.gift = { ...work.gift, note: "A work party before the wedding. Bring a spade and a friend." };
  const later = d.plan.items.find((i) => i.when === "later")!;
  later.round = "First anniversary";
  return d;
}

describe("1.4 an old 'already together' design reads without wedding words", () => {
  const WED = /wedding|anniversary/i;
  const said = (v: ReturnType<typeof viewFor>) => v.plan.items.map((i) => [i.label, i.round ?? "", i.gift.note ?? ""].join(" | ")).join("\n");

  it("mends labels, rounds and gift notes for every role, and the stored design is not rewritten", () => {
    const d = oldTogether();
    const before = JSON.stringify(d);
    const roles: Actor[] = [PARTNER, ELDER, { role: "guest", guestId: "g" }, { role: "household", householdId: d.circle.households[0].id, guestId: "h" }];
    for (const a of roles) {
      const text = said(viewFor(d, a));
      expect(text, a.role).not.toMatch(WED);
    }
    const pv = viewFor(d, PARTNER);
    expect(pv.plan.items.find((i) => i.role === "mound")!.label).toBe("the mound");
    expect(pv.plan.items.find((i) => i.role === "feast")!.label).toBe("the feast");
    expect(pv.plan.items.find((i) => i.role === "feast")!.gift.note).toBe("A dish to share after the day.");
    expect(pv.plan.items.find((i) => i.role === "work")!.gift.note).toBe("A work party before the day. Bring a spade and a friend.");
    expect(pv.plan.items.find((i) => i.round === "A year on")).toBeTruthy();
    expect(JSON.stringify(d)).toBe(before);
  });

  it("the speech and the plant list, which read the view, say no wedding either", () => {
    const v = viewFor(oldTogether(), PARTNER);
    const speech = speechLines(v.plan, v.day, v.circle.claims).map((l) => l.text).join(" ");
    expect(speech).not.toMatch(WED);
    expect(speech).toContain("the mound");
    const list = plantList(v.plan, v.day, v.circle.claims);
    expect(JSON.stringify(list)).not.toMatch(WED);
  });

  it("a wedding keeps its words, and a land design is left as it is", () => {
    const d = oldTogether();
    delete d.plan.couple.together;
    expect(said(viewFor(d, PARTNER))).toContain("the wedding mound");
    const it1 = { label: "the wedding mound", round: "First anniversary", gift: { note: "before the wedding" } };
    expect(unwedItem({ kind: "land" }, it1)).toBe(it1);
    expect(unwedItem({ couple: {} }, it1)).toBe(it1);
    expect(unwedItem({ couple: { together: true } }, it1)).toEqual({ label: "the mound", round: "A year on", gift: { note: "before the day" } });
    // a sentence is still the one unwed has always given
    expect(unwed({ couple: { together: true } }, "the wedding day")).toBe("the day");
  });
});

/* ---------------- 1.6 the land's own clock ---------------- */

describe("1.6 the land's own clock, the same for everyone in its circle", () => {
  it("is the land's longitude rounded to the quarter hour: a time zone, never a place", () => {
    expect(clockFromLon(undefined)).toBeUndefined();
    expect(clockFromLon(8.1)).toEqual({ offsetMin: 30 });
    expect(clockFromLon(18.1)).toEqual({ offsetMin: 75 });
    expect(clockFromLon(-122.4)).toEqual({ offsetMin: -495 });
    expect(clockFromLon(0.4)).toEqual({ offsetMin: 0 });
    expect(clockFromLon(179.9)).toEqual({ offsetMin: 720 });
    // a quarter hour is 3.75 degrees: two places 3 degrees apart can share a clock
    expect(clockFromLon(16.9)).toEqual(clockFromLon(18.6));
  });

  it("every role is sent the same clock, and none of them the place", () => {
    const d = demoDocs();
    d.plan.land.facts = { lat: 59.3, lon: 18.1, credit: "c", at: "t" };
    const hhId = d.circle.households[0].id;
    const roles: Actor[] = [PARTNER, ELDER, { role: "guest", guestId: "g" }, { role: "household", householdId: hhId, guestId: "h" }];
    const clocks = roles.map((a) => viewFor(d, a).clock);
    for (const c of clocks) expect(c).toEqual({ offsetMin: 75 });
    for (const a of roles.slice(1)) {
      const text = JSON.stringify(viewFor(d, a));
      expect(text).not.toContain("59.3");
      expect(text).not.toContain("18.1");
    }
    delete d.plan.land.facts;
    expect(viewFor(d, PARTNER).clock).toBeUndefined();
  });

  it("today on the land turns over at the land's midnight, wherever the phone is", () => {
    const clock = { offsetMin: 600 }; // ten hours ahead of UTC
    expect(landToday(clock, new Date("2026-11-06T13:59:00Z"))).toBe("2026-11-06");
    expect(landToday(clock, new Date("2026-11-06T14:00:00Z"))).toBe("2026-11-07");
    const west = { offsetMin: -480 };
    expect(landToday(west, new Date("2026-01-01T07:59:00Z"))).toBe("2025-12-31");
    expect(landToday(west, new Date("2026-01-01T08:00:00Z"))).toBe("2026-01-01");
    // a household twelve hours from the land: the moment is the same, so the date is the land's, not the phone's
    const at = new Date("2026-11-06T23:30:00Z");
    expect(landToday({ offsetMin: 75 }, at)).toBe("2026-11-07");
    expect(daysToGo("2026-11-08", { offsetMin: 75 }, at)).toBe(1);
    expect(daysToGo("2026-11-08", { offsetMin: -600 }, at)).toBe(2);
    // the older local-date helper counts on the land too, through landNoon
    expect(daysUntil("2026-11-08", landNoon({ offsetMin: 75 }, at))).toBe(1);
    expect(landNoon(undefined, at)).toBe(at);
  });

  it("a holiday whose moment falls near midnight has one date for the host and the household", () => {
    // find a holiday that lands on a different day in UTC than twelve hours east: the edge where the two used to part
    const east = { offsetMin: 720 };
    const utc = holidaysOf(2026, "N");
    const land = holidaysOf(2026, "N", east);
    const moved = land.filter((h, i) => h.date !== utc[i]?.date);
    expect(moved.length).toBeGreaterThan(0);
    // host and household both count on the view's clock, so they read the same day
    const d = demoDocs();
    d.plan.land.facts = { lat: -41.3, lon: 174.8, credit: "c", at: "t" };
    const host = viewFor(d, PARTNER).clock;
    const house = viewFor(d, { role: "household", householdId: d.circle.households[0].id, guestId: "h" }).clock;
    const today = landToday(house, new Date("2026-10-31T12:00:00Z"));
    expect(nextHoliday(today, "S", host)).toEqual(nextHoliday(landToday(host, new Date("2026-10-31T12:00:00Z")), "S", house));
    expect(roundFrom(today, "S", { lon: host })).toEqual(roundFrom(today, "S", { lon: house }));
    // a longitude still works as before
    expect(holidaysOf(2026, "N", 8.1).length).toBe(8);
  });
});

/* ---------------- 1.2 just for me, and what a circle will see ---------------- */

/** a land design begun alone, with two notes and a photo, and no planting day yet */
function aloneWithNotes() {
  let d = demoDocs();
  d.plan.kind = "land";
  d.plan.name = "Cedar Hollow";
  delete d.plan.plantingDay;
  d.plan.couple.seats.b.joined = false;
  d.after.journal = [];
  d.circle.claims = [];
  const ctx = makeCtx(700);
  const add = (extra: Record<string, unknown>) => {
    const r = go(d, { step: "journal.add", text: "A note", ...extra }, PARTNER, ctx);
    d = r.docs;
    return r.id!;
  };
  const shared = add({ text: "The swale held the rain.", private: false });
  const secret = add({ text: "I am afraid this will fail.", private: true });
  const pic = add({ text: "First frost", photo: { id: "photoAbc12345", w: 800, h: 600 }, private: false });
  return { d, shared, secret, pic, ctx };
}

describe("1.2 just for me, and what a circle will see", () => {
  it("journal.private is a partner's step, on a partner's own note only", () => {
    expect(STEP_ROLES["journal.private"]).toEqual(["partner"]);
    const { d, shared, ctx } = aloneWithNotes();
    const kept = go(d, { step: "journal.private", id: shared, private: true }, PARTNER, ctx).docs;
    expect(kept.after.journal.find((j) => j.id === shared)!.private).toBe(true);
    const back = go(kept, { step: "journal.private", id: shared, private: false }, PARTNER, ctx).docs;
    expect(back.after.journal.find((j) => j.id === shared)!.private).toBeUndefined();
    expect(() => go(d, { step: "journal.private", id: shared, private: true }, { role: "guest", guestId: "g" }, ctx)).toThrow();
    expect(() => go(d, { step: "journal.private", id: "nope1234", private: true }, PARTNER, ctx)).toThrow(/not-found/);
    // a note Rye left (no seat) or one from the circle is not the partners' to show or hide
    const rye: Journal = { id: "rye00001", name: "Rye", by: "partner", text: "This design is no longer shared.", createdAt: "t", private: true };
    const withRye = { ...d, after: { ...d.after, journal: [...d.after.journal, rye] } };
    expect(() => go(withRye, { step: "journal.private", id: rye.id, private: false }, PARTNER, ctx)).toThrow(/not-allowed/);
  });

  it("a household and a guest are never sent a note kept just for me, nor its photo's id", () => {
    const { d, pic, ctx } = aloneWithNotes();
    let docs = go(d, { step: "journal.private", id: pic, private: true }, PARTNER, ctx).docs;
    docs = go(docs, { step: "plan.plantingDay", on: true }, PARTNER, ctx).docs;
    docs = go(docs, { step: "household.add", name: "The Larsens", praise: "Kind." }, PARTNER, ctx).docs;
    const hhId = docs.circle.households[0].id;
    for (const a of [{ role: "household", householdId: hhId, guestId: "h" } as Actor, { role: "guest", guestId: "g" } as Actor]) {
      const text = JSON.stringify(viewFor(docs, a));
      expect(text).toContain("The swale held the rain.");
      expect(text).not.toContain("I am afraid");
      expect(text).not.toContain("First frost");
      expect(text).not.toContain("photoAbc12345");
    }
    expect(JSON.stringify(viewFor(docs, ELDER).after)).not.toContain("swale");
  });

  it("a new note starts just for me in a land design and shared in a wedding; the words follow the switch", () => {
    expect(keepByDefault({ kind: "land" })).toBe(true);
    expect(keepByDefault({})).toBe(false);
    expect(keepLabel(true)).toBe("Just for me");
    expect(keepLabel(false)).toBe("Just for the two of us");
    expect(noteReaders({ land: true, alone: true, kept: true })).toMatch(/^Only you will see/);
    expect(noteReaders({ land: true, alone: true, kept: false })).toMatch(/people you ask to the land/);
    expect(noteReaders({ land: false, alone: false, kept: true })).toMatch(/two of you/);
  });

  it("the step lists every note and photo, counts only what will be shown, and never says we to a person alone", () => {
    const { d, pic } = aloneWithNotes();
    const notes = partnerNotes(d.after.journal);
    expect(notes).toHaveLength(3);
    const w = seeWords({ land: true, alone: true, open: 0, notes, clock: true });
    expect(w.living).toBe("Living on it, with these 2 notes and 1 photo. Switch any of them to just for me:");
    expect(w.open).toMatch(/Nothing is open yet/);
    expect(w.later).toMatch(/changed later, from the note itself/);
    expect(w.never).toMatch(/time zone/);
    for (const s of Object.values(w)) expect(s).not.toMatch(/\b(we|us|our)\b/i);
    const allKept = notes.map((n) => ({ ...n, private: true }));
    expect(seeWords({ land: true, alone: true, open: 3, notes: allKept }).living).toMatch(/no notes or photos/);
    expect(seeWords({ land: false, alone: false, open: 3, notes: [] }).open).toMatch(/3 things/);

    // drawn: each note with its own switch, and the one kept private is ticked
    const view = viewFor(d, PARTNER);
    const html = renderToStaticMarkup(
      h(Router, { ssrPath: "/w/abc1234567/settings" } as never, h(WeddingProvider, { sid: "abc1234567", first: view, fallback: () => null } as never, h(WhatTheyWillSee, { go: () => {}, goLabel: "Call a planting day", back: () => {} }))),
    );
    expect(html).toContain("What your people will see");
    expect(html.match(/data-see-note=/g)).toHaveLength(3);
    expect(html.match(/Just for me/g)).toHaveLength(3);
    expect(html.match(/checked=""/g)).toHaveLength(1);
    expect(html).toContain(`data-see-note="${pic}"`);
    expect(html).toContain("with a photo");
  });
});

/* ---------------- 1.1 designs on this device ---------------- */

function memStore() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

const rec = (over: Partial<Parameters<typeof rememberDesign>[0]> = {}) => ({
  id: "plan0001",
  seat: "a" as const,
  sid: "sid0000001",
  title: "Cedar Hollow",
  kind: "land" as const,
  lastOpened: "2026-11-26T10:00:00.000Z",
  key: "K".repeat(32),
  ...over,
});

describe("1.1 designs on this device", () => {
  it("remembers, refreshes and lists the last opened first; kept stays kept", () => {
    const s = memStore();
    rememberDesign(rec(), s);
    rememberDesign(rec({ id: "plan0002", title: "Our wedding", kind: "wedding", lastOpened: "2026-11-26T11:00:00.000Z", key: "L".repeat(32), kept: true }), s);
    expect(deviceDesigns(s).map((d) => d.id)).toEqual(["plan0002", "plan0001"]);
    expect(deviceDesign("plan0001", "a", s)?.kept).toBeUndefined();
    touchDesign("plan0001", "a", { kept: true, lastOpened: "2026-11-26T12:00:00.000Z" }, s);
    expect(deviceDesigns(s)[0].id).toBe("plan0001");
    rememberDesign(rec({ lastOpened: "2026-11-26T13:00:00.000Z" }), s);
    expect(deviceDesign("plan0001", "a", s)?.kept).toBe(true);
    expect(touchDesign("nothere1", "a", { title: "x" }, s)).toBe(false);
  });

  it("forgets the page that said it was begun too, so Back shows no names after Forget in this browser", () => {
    const tab = new Map([["wr-just-made", JSON.stringify({ names: "Ada and Ben" })], ["another", "stays"]]);
    vi.stubGlobal("window", { sessionStorage: { removeItem: (k: string) => void tab.delete(k) } });
    forgetDesign("plan0001", undefined, memStore());
    vi.unstubAllGlobals();
    expect(Array.from(tab.keys())).toEqual(["another"]);
  });

  it("forgets one design, a gone page and a dead key, and reads nothing it does not trust", () => {
    const s = memStore();
    rememberDesign(rec(), s);
    rememberDesign(rec({ id: "plan0002", sid: "sid0000002", key: "L".repeat(32) }), s);
    rememberDesign(rec({ id: "plan0003", sid: "sid0000003", key: "M".repeat(32) }), s);
    forgetDesign("plan0001", undefined, s);
    forgetBySid("sid0000002", s);
    expect(deviceDesigns(s).map((d) => d.id)).toEqual(["plan0003"]);
    forgetByKey("M".repeat(32), s);
    expect(deviceDesigns(s)).toEqual([]);
    s.setItem(DEVICE_KEY, JSON.stringify([{ id: "x", seat: "a", sid: "s", title: "t", kind: "land", lastOpened: "t", key: "<script>" }, "junk"]));
    expect(deviceDesigns(s)).toEqual([]);
    s.setItem(DEVICE_KEY, "not json");
    expect(deviceDesigns(s)).toEqual([]);
  });

  it("carries on quietly when storage is blocked", () => {
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(() => rememberDesign(rec(), blocked)).not.toThrow();
    expect(deviceDesigns(blocked)).toEqual([]);
    expect(deviceDesigns(null)).toEqual([]);
  });
});
