/*
 * lane FINAL2: the fixes from the second build's three reviews. A neighbor who
 * joined a settlement finds the way back to it (the design this phone joined
 * with is remembered, and the designs offered are the ones on this device);
 * a pinned map gives way on a short screen; the open link's message promises
 * no page of its own; numbers carry their thousands comma; the day page never
 * counts "0 plants"; and the words read rightly for one note and for none.
 */

import { describe, expect, it } from "vitest";
import { begunFrom, designsHere, forgetDesign, joinedWith, rememberJoined, rememberSettlement, settlementsHere } from "../../client/src/components/wedding/settlement/memory";
import { rememberDesign as rememberOnDevice } from "../../client/src/components/wedding/journey/linkMemory";
import { shouldPin } from "../../client/src/components/wedding/plan/pin";
import { WHERE_PIN } from "../../client/src/components/wedding/day/WhereThingsGo";
import { MARK } from "../../client/src/components/wedding/day/MarkPlanted";
import { dayHolds, SHARE_LOC, WHERE } from "../../shared/wedding/dayWords";
import { demoDocs } from "../../shared/wedding/demo";
import { areaWords } from "../../shared/wedding/geometry";
import { remembranceTreeItem } from "../../shared/wedding/grove";
import { seeWords } from "../../shared/wedding/seeFirst";
import { SETTLE_COPY } from "../../shared/wedding/settlementCopy";
import { openLinkMessage, shareMessage, towardWords } from "../../shared/wedding/whereGo";
import { NUDGE } from "../../shared/wedding/todayCopy";
import type { Journal } from "../../shared/wedding/types";

function memStore() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}

describe("a settlement, remembered on this phone", () => {
  it("keeps the design it was joined with, so the invitation or /space opens the joined view, and forgets it on leaving", () => {
    const s = memStore();
    rememberSettlement({ ssid: "AAAAAAAAAA", id: "set1", name: "Linden Clearing", kind: "invite" }, s);
    expect(joinedWith("set1", s)).toBeNull();
    rememberSettlement({ ssid: "AAAAAAAAAA", id: "set1", name: "Linden Clearing", kind: "invite", w: "WWWWWWWWWW" }, s);
    expect(joinedWith("set1", s)).toBe("WWWWWWWWWW");
    // opening the invitation again keeps the design it joined with
    rememberSettlement({ ssid: "BBBBBBBBBB", id: "set1", name: "Linden Clearing", kind: "invite" }, s);
    expect(joinedWith("set1", s)).toBe("WWWWWWWWWW");
    expect(settlementsHere(s)[0].ssid).toBe("BBBBBBBBBB");
    rememberJoined("set1", null, s);
    expect(joinedWith("set1", s)).toBeNull();
  });

  it("never lets a design-only memory take the place of a keeper's or an invitation's link", () => {
    const s = memStore();
    rememberSettlement({ ssid: "KKKKKKKKKK", id: "set2", name: "Two", kind: "keeper", from: "FFFFFFFFFF" }, s);
    rememberSettlement({ ssid: "", id: "set2", name: "Two", kind: "member", w: "WWWWWWWWWW" }, s);
    const h = settlementsHere(s)[0];
    expect([h.kind, h.ssid, h.w]).toEqual(["keeper", "KKKKKKKKKK", "WWWWWWWWWW"]);
    expect(begunFrom("set2", s)).toBe("FFFFFFFFFF");
  });

  it("offers the designs in Your designs on this device, then any older entries, once each", () => {
    const s = memStore();
    rememberOnDevice({ id: "p1", seat: "a", sid: "DDDDDDDDDD", title: "Hazel Corner", kind: "land", lastOpened: "2026-11-26T10:00:00.000Z", key: "k".repeat(24) }, s as never);
    s.setItem("wr-settle-designs", JSON.stringify([{ sid: "DDDDDDDDDD", title: "Hazel Corner" }, { sid: "OOOOOOOOOO", title: "Old one" }]));
    expect(designsHere(s).map((d) => d.title)).toEqual(["Hazel Corner", "Old one"]);
    forgetDesign("OOOOOOOOOO", s);
    expect(designsHere(s).map((d) => d.sid)).toEqual(["DDDDDDDDDD"]);
  });
});

describe("a pinned map on a short screen", () => {
  it("pins on a tall phone and gives way sideways or at 200 percent", () => {
    // 390 by 844, a map block of about 42 percent: pinned
    expect(shouldPin(844, 64, 350, true, WHERE_PIN)).toBe(true);
    // a phone turned sideways, 568 by 320: never pinned
    expect(shouldPin(320, 64, 200, true, WHERE_PIN)).toBe(false);
    // 720 by 450 (1440 by 900 at 200 percent): under 500 tall
    expect(shouldPin(450, 64, 150, true, WHERE_PIN)).toBe(false);
    // tall enough, but the map would leave less than 45 percent
    expect(shouldPin(600, 64, 300, true, WHERE_PIN)).toBe(false);
  });
});

describe("Share locations", () => {
  it("sends the open link with words that promise no page of its own", () => {
    const plan = demoDocs().plan;
    const m = openLinkMessage(plan, "https://x/w?to=day#k");
    expect(m).toContain("same phone you chose your things with");
    expect(m).not.toMatch(/your page|here is where your things go/i);
    expect(shareMessage(plan, "u", "Sam")).toMatch(/^Sam, here/);
    expect(SHARE_LOC.copiedHere).toBe("Copied on this phone");
    expect(SHARE_LOC.guestsLand).not.toMatch(/guest/i);
  });

  it("names each spot's Google Maps link apart", () => {
    expect(WHERE.mapsFor(14, "Your pear")).toBe("Open spot 14, Your pear, in Google Maps");
    expect(WHERE.mapsFor(undefined, "A spade")).toBe("Open A spade, in Google Maps");
  });
});

describe("numbers and counts", () => {
  it("writes a thousand with its comma", () => {
    expect(areaWords(1001)).toBe("1,001 m²");
    expect(towardWords({ x: 0, y: 0 }, { x: 0, y: 1500 }, { upIs: "N" }, null)).toContain("1,500 m");
  });

  it("says one domain, and how many are drawn", () => {
    expect(SETTLE_COPY.libCount(0, 1)).toBe("1 domain, 0 drawn");
    expect(SETTLE_COPY.libCount(2, 2)).toBe("2 domains");
  });

  it("counts what went in the ground in the same word as the living map's headline", () => {
    expect(MARK.count(0, 54)).toBe("0 of 54 plantings are marked as in the ground.");
  });

  it("never says 0 plants, about 1 minute, before the design has plantings", () => {
    const plan = demoDocs().plan;
    const lines = dayHolds(plan, "0 plants", 1).join(" ");
    expect(lines).not.toMatch(/0 plants|about 1 minute/);
    expect(lines).toContain("once the design has plantings in it");
  });

  it("says this note for one, and names the love story among what nobody else sees", () => {
    const note = { id: "n", text: "a", createdAt: "2026-11-26T00:00:00.000Z" } as unknown as Journal;
    const w = seeWords({ land: false, alone: false, open: 0, notes: [note] });
    expect(w.living).toContain("with this note and");
    expect(w.never).toContain("love story and birth details");
    expect(seeWords({ land: true, alone: true, open: 0, notes: [] }).open).not.toMatch(/on The circle/);
  });

  it("keeps a proper name in capitals in a tree's label", () => {
    const plan = demoDocs().plan;
    const t = remembranceTreeItem(plan, { x: 1, y: 1 });
    expect(t.label).not.toMatch(/siberian/);
  });

  it("tells the pond is still open, not that nobody brings it", () => {
    expect(NUDGE.nobody("the pond").text).toBe("The pond is still open for someone to bring.");
  });
});
