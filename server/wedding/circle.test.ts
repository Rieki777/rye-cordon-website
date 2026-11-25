/*
 * The visiting, the invitation and the circle. First the small helpers
 * (grouping, what is left, the partner sentence, "where to find it" notes,
 * dates), then the screens drawn on the server for each role, checking what
 * each person must never see: another household's praise, an email address.
 */

import * as React from "react";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { describe, expect, it } from "vitest";
import CircleStage from "../../client/src/components/wedding/circle/CircleStage";
import InvitationStage from "../../client/src/components/wedding/circle/InvitationStage";
import VisitingStage from "../../client/src/components/wedding/circle/VisitingStage";
import {
  bringersLine,
  bringWords,
  claimedForMap,
  comingWords,
  dateWords,
  findItParts,
  findItText,
  giftGroups,
  GROUP_TITLES,
  householdStatus,
  leftWords,
  offerState,
  partnerSentence,
  safeHref,
  stretchWords,
  timeWords,
  visitingCounts,
} from "../../client/src/components/wedding/circle/helpers";
import { SampleProvider, WeddingProvider } from "../../client/src/components/wedding/store";
import { demoDocs } from "../../shared/wedding/demo";
import type { Actor, ClaimView, Item } from "../../shared/wedding/types";
import { viewFor } from "../../shared/wedding/view";

// store.tsx (not mine) has no jsx pragma, so its markup needs React in scope when a test draws it
(globalThis as { React?: typeof React }).React = React;

/* ---------------- helpers ---------------- */

const base = (over: Partial<Item>): Item => ({
  id: "i1",
  role: "orchard",
  label: "the pear by the pond",
  qty: 1,
  when: "day",
  gift: { open: true },
  touchedBy: "a",
  touchedAt: "2026-11-01T00:00:00.000Z",
  ...over,
});
const claim = (over: Partial<ClaimView>): ClaimView => ({ id: "c1", itemId: "i1", qty: 1, mine: false, createdAt: "2026-11-02T10:00:00.000Z", ...over });

describe("grouping gifts", () => {
  it("puts each open gift under a plain heading and drops closed ones", () => {
    const items = [
      base({ id: "a", role: "orchard" }),
      base({ id: "b", role: "companion", companionOf: "a", label: "chives" }),
      base({ id: "c", role: "work", label: "dig the pond", qty: 8 }),
      base({ id: "d", role: "feast", label: "the feast" }),
      base({ id: "e", role: "berry", when: "later", label: "raspberries" }),
      base({ id: "f", role: "goats", label: "the goat pen" }),
      base({ id: "g", role: "orchard", label: "closed", gift: { open: false } }),
    ];
    const groups = giftGroups(items);
    expect(groups.map((g) => g.title)).toEqual([
      "Trees and plants for the wedding day",
      "Small gifts at the foot of a tree",
      "Helping hands",
      "The feast, music and things made by hand",
      "Tools, materials, animals and places",
      "Plantings for later seasons",
    ]);
    expect(groups.flatMap((g) => g.items.map((i) => i.id)).sort()).toEqual(["a", "b", "c", "d", "e", "f"]);
    expect(Object.values(GROUP_TITLES)).toContain("Helping hands");
  });

  it("leaves out groups with nothing in them", () => {
    expect(giftGroups([base({ id: "a" })]).map((g) => g.title)).toEqual(["Trees and plants for the wedding day"]);
    expect(giftGroups([])).toEqual([]);
  });
});

describe("what is left", () => {
  const row = base({ id: "r", role: "fence-tree", qty: 60, label: "the hazels along the east fence" });
  it("says how many are still to come", () => {
    expect(leftWords(row, [claim({ itemId: "r", qty: 19 })])).toBe("41 of 60 still to come");
    expect(leftWords(row, [claim({ itemId: "r", qty: 60 })])).toBe("All 60 are spoken for");
    expect(leftWords(base({}), [])).toBe("Still open");
    expect(leftWords(base({}), [claim({})])).toBe("Spoken for");
  });
  it("counts hands for a work party", () => {
    const work = base({ id: "w", role: "work", qty: 8 });
    expect(leftWords(work, [claim({ itemId: "w", qty: 3 })])).toBe("5 of 8 pairs of hands still to come");
  });
  it("words it from the couple's side", () => {
    expect(comingWords(row, [claim({ itemId: "r", qty: 19 })])).toBe("19 of 60 coming");
    expect(comingWords(row, [])).toBe("Nobody yet");
  });
  it("lists who brings what", () => {
    const both = [claim({ id: "c1", itemId: "r", qty: 12, name: "Ana" }), claim({ id: "c2", itemId: "r", qty: 7, name: "Theo" }), claim({ id: "c3", itemId: "r", qty: 2, name: "Wait", pending: true })];
    expect(bringersLine(row, both)).toBe("Ana brings 12, Theo brings 7");
    expect(bringersLine(base({}), [claim({ name: "Rosa" })])).toBe("Rosa brings it");
  });
});

describe("the partner sentence", () => {
  const pear = base({ id: "p1", partnerOf: "p2", label: "the pear by the pond" });
  const other = base({ id: "p2", partnerOf: "p1", label: "the pear by the garden" });
  it("tells a guest to bring a different variety", () => {
    expect(partnerSentence(pear, [pear, other])).toBe("Bring a different variety than the pear by the garden, so both can fruit.");
  });
  it("works from either side of the pair and names a known variety", () => {
    const lone = base({ id: "p3", label: "the quince" });
    const sibling = base({ id: "p4", partnerOf: "p3", label: "the other quince", variety: "Vranja" });
    expect(partnerSentence(lone, [lone, sibling])).toContain("the other quince");
    expect(partnerSentence(lone, [lone, sibling])).toContain("That one is Vranja.");
  });
  it("says nothing when there is no partner", () => {
    expect(partnerSentence(base({ id: "x" }), [base({ id: "x" })])).toBeNull();
    expect(partnerSentence(base({ id: "x", partnerOf: "gone" }), [base({ id: "x", partnerOf: "gone" })])).toBeNull();
  });
  it("words what to bring", () => {
    expect(bringWords(base({ plantId: "pear", size: "bare-root", variety: "Conference" }))).toBe("Pear, Conference, bare root");
    expect(bringWords(base({ role: "work", label: "dig the pond" }))).toBe("dig the pond");
  });
});

describe("where to find it", () => {
  it("keeps plain text and turns web addresses into safe links", () => {
    const parts = findItParts("Hollis Nursery has good ones. See https://hollis.example.org/pears, or ask Rosa.");
    const links = parts.filter((p) => "href" in p);
    expect(links).toEqual([{ text: "https://hollis.example.org/pears", href: "https://hollis.example.org/pears" }]);
    expect(findItText("Hollis Nursery has good ones. See https://hollis.example.org/pears, or ask Rosa.")).toBe(
      "Hollis Nursery has good ones. See https://hollis.example.org/pears, or ask Rosa.",
    );
  });
  it("adds a scheme to www addresses and trims the full stop", () => {
    const parts = findItParts("Try www.seeds.example.com.");
    expect(parts).toContainEqual({ text: "www.seeds.example.com", href: "https://www.seeds.example.com/" });
    expect(findItText("Try www.seeds.example.com.")).toBe("Try www.seeds.example.com.");
  });
  it("never links anything but http and https", () => {
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("data:text/html,hi")).toBeNull();
    expect(safeHref("ftp://x.example.org/a")).toBeNull();
    expect(safeHref("https://ok.example.org/a")).toBe("https://ok.example.org/a");
    const parts = findItParts("javascript:alert(1) and <b>bold</b>");
    expect(parts.some((p) => "href" in p)).toBe(false);
    expect(findItText("javascript:alert(1) and <b>bold</b>")).toBe("javascript:alert(1) and <b>bold</b>");
  });
  it("gives back a note with no address as one piece of text", () => {
    expect(findItParts("Any good local nursery.")).toEqual([{ text: "Any good local nursery." }]);
  });
});

describe("dates", () => {
  it("writes the date in plain American English", () => {
    expect(dateWords("2027-03-13")).toBe("Saturday, March 13, 2027");
    expect(dateWords("2027-02-27", { year: false })).toBe("Saturday, February 27");
    expect(dateWords("2026-11-17T18:02:00.000Z")).toBe("Tuesday, November 17, 2026");
  });
  it("gives nothing for what is not a date", () => {
    expect(dateWords(undefined)).toBe("");
    expect(dateWords("soon")).toBe("");
    expect(dateWords("2027-13-40")).toBe("");
  });
  it("writes the time of day", () => {
    expect(timeWords("06:10")).toBe("6:10 AM");
    expect(timeWords("00:05")).toBe("12:05 AM");
    expect(timeWords("15:30")).toBe("3:30 PM");
    expect(timeWords(undefined)).toBe("");
  });
});

describe("the visiting numbers and the map", () => {
  const docs = demoDocs();
  const hs = docs.circle.households;
  const view = viewFor(docs, { role: "partner", seat: "a", guestId: "x" });
  it("counts households, opened invitations and households bringing a gift", () => {
    const c = visitingCounts(view.circle.households, view.circle.claims);
    expect(c.households).toBe(14);
    expect(c.opened).toBe(hs.filter((x) => x.openedAt).length);
    expect(c.bringing).toBe(new Set(view.circle.claims.filter((x) => x.householdId && !x.pending).map((x) => x.householdId)).size);
  });
  it("words each household's status", () => {
    const items = view.plan.items;
    expect(householdStatus({ id: "z", name: "Z", praise: "p" }, [], items).words).toBe("Not yet opened");
    expect(householdStatus({ id: "z", name: "Z", praise: "p", openedAt: "2026-11-15T10:00:00.000Z" }, [], items).words).toBe("Opened their invitation");
    const st = householdStatus(hs[0], view.circle.claims, items);
    expect(st.tone).toBe("bringing");
    expect(st.words).toMatch(/^Bringing /);
    const fiona = hs.find((x) => x.name.includes("Fraser"))!;
    expect(householdStatus(fiona, view.circle.claims, items).words).toContain("waiting for your answer");
  });
  it("shows the bringer's name on the map, or taken when the view gives none", () => {
    const items = [base({ id: "a", qty: 1 }), base({ id: "b", qty: 10, role: "fence-tree" }), base({ id: "c", qty: 3, role: "great-tree" })];
    const claims = [
      claim({ id: "1", itemId: "a", name: "Rosa" }),
      claim({ id: "2", itemId: "b", qty: 10 }),
      claim({ id: "3", itemId: "c", qty: 1, mine: true, name: "Maria Lopez" }),
    ];
    const m = claimedForMap(items, claims);
    expect(m.a).toEqual({ label: "Rosa", full: true });
    expect(m.b).toEqual({ label: "taken", full: true });
    expect(m.c).toEqual({ label: "Maria Lopez", full: false, mine: true });
    expect(claimedForMap(items, [])).toEqual({});
  });
  it("words a stretch of a row", () => {
    const row = base({ id: "r", role: "fence-tree", qty: 40, label: "the birches along the east fence", row: { x: 1, y: 1 } });
    expect(stretchWords(row, { from: 13, to: 24 }, 12)).toBe("plants 13 to 24 of the birches along the east fence");
    expect(stretchWords(base({}), undefined, 1)).toBe("the pear by the pond");
  });
  it("tells where an offer stands", () => {
    expect(offerState({})).toBe("waiting");
    expect(offerState({ placedItemId: "i1" })).toBe("placed");
    expect(offerState({ declinedAt: "2026-11-20T00:00:00.000Z" })).toBe("declined");
  });
});

/* ---------------- the screens, drawn on the server ---------------- */

/** A wedding with an email on every claim, so we can check who may see one. */
function docsWithEmails() {
  const docs = demoDocs();
  for (const c of docs.circle.claims) docs.priv.guestEmails[c.id] = `${c.name.split(" ")[0].toLowerCase()}@mail.example.org`;
  return docs;
}

const partner: Actor = { role: "partner", seat: "a", guestId: "p" };
const household = (id: string): Actor => ({ role: "household", householdId: id, guestId: "h" });
const guest: Actor = { role: "guest", guestId: "g-open" };

function draw(actor: Actor, path: string, stage: "visiting" | "invitation" | "circle", docs = docsWithEmails()): string {
  const view = viewFor(docs, actor);
  const Stage = stage === "visiting" ? VisitingStage : stage === "invitation" ? InvitationStage : CircleStage;
  const el: ReactElement = h(
    Router,
    { ssrPath: path } as never,
    h(WeddingProvider, { sid: "abc1234567", first: view, fallback: () => null } as never, h(Stage)),
  );
  return renderToStaticMarkup(el);
}
const at = (stage: string, id?: string) => `/w/abc1234567/${stage}${id ? `/${id}` : ""}`;

describe("what each role sees", () => {
  const docs = docsWithEmails();
  const [h1, h2, h3] = docs.circle.households;
  const gift = docs.plan.items.find((i) => i.label.includes("pear by the pond"))!;
  const fence = docs.plan.items.find((i) => i.role === "fence-tree" && i.qty > 20)!;
  const pages = (actor: Actor) => [
    draw(actor, at("invitation"), "invitation", docs),
    draw(actor, at("circle"), "circle", docs),
    draw(actor, at("circle", gift.id), "circle", docs),
    draw(actor, at("circle", fence.id), "circle", docs),
  ];

  it("shows a household its own praise and never another household's", () => {
    const html = pages(household(h1.id));
    expect(html[0]).toContain(h1.name);
    expect(html[0]).toContain("We came to tell you.");
    expect(html[0]).toContain("Sarah and John");
    for (const page of html) {
      for (const other of docs.circle.households.filter((x) => x.id !== h1.id)) {
        expect(page, other.name).not.toContain(other.praise);
      }
    }
    for (const page of html) expect(page).not.toContain(h2.praise);
    expect(draw(household(h3.id), at("invitation"), "invitation", docs)).not.toContain(h1.praise);
  });

  it("shows a household's wish only while it is open, and a guest no wish at all", () => {
    const plum = docs.plan.items.find((i) => i.role === "orchard" && i.label.includes("plum"))!;
    const wishing = docs.circle.households.find((x) => x.wishItemId)!;
    const open = structuredClone(docs);
    open.circle.claims = open.circle.claims.filter((c) => c.itemId !== wishing.wishItemId);
    const withWish = draw(household(wishing.id), at("invitation"), "invitation", open);
    expect(withWish).toContain("A wish, if it feels right to you");
    expect(withWish).toContain("We will bring it");
    expect(withWish).toContain("Something else");
    expect(draw(guest, at("invitation"), "invitation", open)).not.toContain("A wish, if it feels right to you");
    void plum;
  });

  it("gives a guest the welcome and no praise", () => {
    const html = draw(guest, at("invitation"), "invitation", docs);
    expect(html).toContain("Come as you are, and bring what your hands can carry");
    for (const x of docs.circle.households) expect(html).not.toContain(x.praise);
  });

  it("never shows a guest or a household an email address", () => {
    for (const actor of [guest, household(h1.id)]) {
      for (const page of [...pages(actor), draw(actor, at("circle"), "circle", docs)]) {
        expect(page).not.toContain("@");
        expect(page).not.toContain("mailto:");
      }
    }
  });

  it("writes the date in plain English and says plainly when it is not set", () => {
    expect(draw(guest, at("invitation"), "invitation", docs)).toContain("Saturday, March 13, 2027");
    const unset = demoDocs();
    delete unset.day.date;
    expect(draw(guest, at("invitation"), "invitation", unset)).toContain("The day is not set yet");
  });

  it("lists the gifts under plain headings, with what is left", () => {
    const html = draw(guest, at("circle"), "circle", docs);
    for (const t of ["Trees and plants for the wedding day", "Helping hands", "Plantings for later seasons", "Something else"]) expect(html).toContain(t);
    expect(html).toMatch(/\d+ of \d+ still to come/);
  });

  it("shows one gift with its partner sentence, its care line, its small gifts and the form", () => {
    const apple = docs.plan.items.find((i) => i.label === "the apple by the sleeping place")!;
    const html = draw(guest, at("circle", apple.id), "circle", docs);
    expect(html).toContain("Bring a different variety than the apple by the garden, so both can fruit.");
    expect(html).toContain("Ask a local nursery what does well near you.");
    expect(html).toContain("Your name");
    expect(html).toContain("only Sarah and John see this");
  });

  it("shows the small gifts at the foot of a tree", () => {
    expect(draw(guest, at("circle", gift.id), "circle", docs)).toContain("Small gifts that help this tree");
  });

  it("tells a household what it holds and where to stand", () => {
    const apples = docs.circle.claims.find((c) => c.householdId === h1.id)!;
    const html = draw(household(h1.id), at("circle", apples.itemId), "circle", docs);
    expect(html).toContain("You are bringing this");
    expect(html).toMatch(/At dawn you will stand on spot \d+, holding it/);
    expect(html).toContain("I can no longer bring this");
    expect(draw(household(h1.id), at("circle"), "circle", docs)).toContain("Your gifts");
  });

  it("gives a talk-first gift its notice before anyone claims it", () => {
    const goat = docs.plan.items.find((i) => i.role === "goats")!;
    goat.gift.talkFirst = true;
    const html = draw(guest, at("circle", goat.id), "circle", docs);
    expect(html).toContain("Talk with us first");
  });

  it("shows the couple the pending claims under 'Waiting for our answer', with emails as plain text", () => {
    const html = draw(partner, at("circle"), "circle", docs);
    const i = html.indexOf("Waiting for our answer</h2>");
    expect(i).toBeGreaterThan(-1);
    const after = html.slice(i, i + 3000);
    expect(after).toContain("Fiona Fraser");
    expect(after).toContain("the goat pen");
    expect(after).toContain("Yes, with thanks");
    expect(after).toContain("Not this year");
    expect(html).toContain("fiona@mail.example.org");
    expect(html).not.toContain("mailto:");
    expect(html).toContain("gifts have someone bringing them");
    expect(html).toContain("Offers from the heart");
    expect(html).toContain("Place it on the map");
    expect(html).toContain("Thank them, not now");
    expect(html).toContain("No money moves here");
  });

  it("shows the couple who brings what on a row", () => {
    const html = draw(partner, at("circle"), "circle", docs);
    expect(html).toMatch(/Lucia Castellanos brings 12, Magnus Haugen brings 9/);
  });

  it("shows the couple the visiting with its three numbers and every household", () => {
    const html = draw(partner, at("visiting"), "visiting", docs);
    expect(html).toContain("Households");
    expect(html).toContain("Opened");
    expect(html).toContain("Bringing");
    for (const x of docs.circle.households) expect(html).toContain(x.name);
    expect(draw(partner, at("visiting"), "visiting", { ...docs, circle: { ...docs.circle, claims: [] } })).toContain("Not yet opened");
    expect(html).toContain("One link for a group chat");
  });

  it("opens the household editor with the praise prompt and a way to replace the link", () => {
    const html = draw(partner, at("visiting", h1.id), "visiting", docs);
    expect(html).toContain("What we admire in what you grow, make or tend");
    expect(html).toContain("A gift we quietly hope for (optional)");
    expect(html).toContain("Replace this link");
    expect(html).toContain("Remove this household");
    expect(html).toContain("In the books, this praise is what moves each family to choose its gift.");
  });

  it("draws every screen inside the sample wedding for each role", () => {
    const sample = (as: "partner" | "household", stage: "visiting" | "invitation" | "circle", path: string) =>
      renderToStaticMarkup(
        h(Router, { ssrPath: path } as never, h(SampleProvider, { as }, h(stage === "visiting" ? VisitingStage : stage === "invitation" ? InvitationStage : CircleStage))),
      );
    const root = "/games/wedding/sample";
    expect(sample("partner", "visiting", `${root}/visiting`)).toContain("The Lindqvist family");
    expect(sample("partner", "circle", `${root}/circle`)).toContain("Waiting for our answer");
    const inv = sample("household", "invitation", `${root}/invitation`);
    expect(inv).toContain("For The Lindqvist family");
    expect(inv).not.toContain("They keep bees");
    expect(sample("household", "circle", `${root}/circle`)).toContain("Your gifts");
  });
});
