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
import { RoundsCard } from "../../client/src/components/wedding/circle/BooksGifts";
import { calendarFile, calendarTitle } from "../../client/src/components/wedding/circle/calendar";
import WhereThingsGo from "../../client/src/components/wedding/day/WhereThingsGo";
import Shell from "../../client/src/components/wedding/journey/Shell";
import FestivitiesStage from "../../client/src/components/wedding/ring/FestivitiesStage";
import {
  bringersLine,
  bringTo,
  bringWords,
  claimedForMap,
  comingWords,
  dateBeside,
  dateWords,
  dayLine,
  findItParts,
  findItText,
  giftGroups,
  GROUP_TITLES,
  handsFor,
  householdStatus,
  leftWords,
  offerState,
  partnerSentence,
  placeLists,
  roundClock,
  safeHref,
  stretchWords,
  timeWords,
  visitingCounts,
} from "../../client/src/components/wedding/circle/helpers";
import { SampleProvider, WeddingProvider, type SampleAs } from "../../client/src/components/wedding/store";
import { demoDocs, sampleDocs } from "../../shared/wedding/demo";
import { leftToClaim } from "../../shared/wedding/land";
import { FIRST_NIGHT } from "../../shared/wedding/dayWords";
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
      "Tools, materials, places and animal homes",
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
  it("says hands offered for a work item as hands, never as a count of a plant, for the app's tasks, its named gifts and a label a person types", () => {
    expect(handsFor("dig the pond", 4)).toBe("4 pairs of hands to dig the pond");
    expect(handsFor("cut the fence trench", 1)).toBe("a pair of hands to cut the fence trench");
    expect(handsFor(FIRST_NIGHT.label, 6)).toBe("6 pairs of hands for “Our first shelter and table”");
    expect(handsFor("An afternoon of company", 2)).toBe("2 pairs of hands for “An afternoon of company”");
    expect(handsFor("An hour of house work", 1)).toBe("a pair of hands for “An hour of house work”");
    expect(handsFor("Hands for weeding", 3)).toBe("3 pairs of hands for “Hands for weeding”");
    expect(handsFor("Dig the pond.", 2)).toBe("2 pairs of hands for “Dig the pond”");
    // in the visiting line itself
    const work = { ...view.plan.items[0], id: "w1", role: "work", label: FIRST_NIGHT.label, qty: 6 } as Item;
    const said = householdStatus({ id: "z", name: "Z", praise: "p" }, [{ id: "c", itemId: "w1", qty: 6, pending: false, householdId: "z", name: "Z", who: "Z" } as never], [work]).words;
    expect(said).toBe("Bringing 6 pairs of hands for “Our first shelter and table”");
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

  it("says a wished gift is chosen once the couple have answered, and until then that it was asked for", () => {
    const wishing = docs.circle.households.find((x) => x.wishItemId && docs.circle.claims.some((c) => c.itemId === x.wishItemId && c.householdId === x.id))!;
    const chosen = structuredClone(docs);
    expect(draw(household(wishing.id), at("invitation"), "invitation", chosen)).toContain("You are bringing");
    for (const c of chosen.circle.claims) if (c.itemId === wishing.wishItemId && c.householdId === wishing.id) c.pending = true;
    const waiting = draw(household(wishing.id), at("invitation"), "invitation", chosen);
    expect(waiting).toContain("You have asked to bring");
    expect(waiting).toContain("Waiting for Sarah and John to answer.");
    expect(waiting).not.toContain("You are bringing");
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
    expect(html).toContain("Only Sarah and John see it.");
  });

  it("shows the small gifts at the foot of a tree", () => {
    expect(draw(guest, at("circle", gift.id), "circle", docs)).toContain("Small gifts that help this tree");
  });

  it("tells a household what it holds, and where to walk when it is named", () => {
    const apples = docs.circle.claims.find((c) => c.householdId === h1.id)!;
    const html = draw(household(h1.id), at("circle", apples.itemId), "circle", docs);
    expect(html).toContain("You are bringing this");
    expect(html).toMatch(/At dawn, when it is named, you will walk to spot \d+ and stand there with what you bring\./);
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
    expect(after).toContain("The goat pen");
    expect(after).toContain("Yes, with thanks");
    expect(after).toContain("Not this year");
    expect(html).toContain("fiona@mail.example.org");
    expect(html).not.toContain("mailto:");
    expect(html).toContain("gifts have someone bringing them");
    expect(html).toContain("Offers from the heart");
    expect(html).toContain("Place it on the map");
    expect(html).toContain("Thank them, not now");
    expect(html).toContain("Nothing here is bought or sold. Only trees, tools and hands.");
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
    expect(inv).not.toContain("You keep bees");
    expect(sample("household", "circle", `${root}/circle`)).toContain("Your gifts");
    // the wish of the household a visitor looks through is still open, so its gold card is there to be answered
    expect(inv).toContain("A wish, if it feels right to you");
    expect(inv).toContain("The apple by the sleeping place");
    expect(inv).toContain("We will bring it");
  });
});

/* ---------------- the sample, the way on, and what a guest reads ---------------- */

describe("the sample keeps whose eyes you look through", () => {
  const root = "/games/wedding/sample";
  const page = (as: SampleAs, path: string) => renderToStaticMarkup(h(Router, { ssrPath: `${root}/${path}` } as never, h(SampleProvider, { as }, h(Shell, null, h(CircleStage)))));
  const inApp = (html: string) => (html.match(/href="\/games\/wedding\/sample[^"]*"/g) ?? []).map((x) => x.slice(6, -1));

  it("in every address a household or an elder can tap, the stages and the gifts alike", () => {
    const circle = inApp(page("household", "circle"));
    expect(circle.length).toBeGreaterThan(20);
    expect(circle).toContain(`${root}/circle/i001?as=household`);
    for (const a of circle) expect(a).toMatch(/\?as=household$/);
    const elder = inApp(page("elder", "elders"));
    expect(elder.length).toBeGreaterThan(0);
    for (const a of elder) expect(a).toMatch(/\?as=elder$/);
    // the couple's own addresses stay plain
    for (const a of inApp(page("partner", "circle"))) expect(a).not.toContain("?");
  });

  it("and never draws a couple's own page for them", () => {
    for (const [as, path] of [["household", "design"], ["household", "settings"], ["elder", "story"], ["elder", "circle"]] as const) expect(page(as, path), `${as} ${path}`).toBe("");
  });

  it("ends every part of the path with the way to the next one", () => {
    const next = (as: SampleAs, path: string) => /data-next-stage="true"><a href="([^"]*)"[^>]*>([^<]*)</.exec(page(as, path))?.slice(1, 3) ?? null;
    // the couple's path skips nothing: the story leads to the conditions
    expect(next("partner", "story")).toEqual([`${root}/conditions`, "On to seven questions"]);
    expect(next("partner", "festivities")).toEqual([`${root}/words`, "On to our words"]);
    expect(next("household", "circle")).toEqual([`${root}/festivities?as=household`, "On to the festivities"]);
    expect(next("household", "day")).toEqual([`${root}/living?as=household`, "On to the living map"]);
    // the last one leads to a design of your own, never to settings
    for (const [as, path] of [["partner", "living"], ["household", "living"], ["elder", "elders"]] as const) expect(next(as, path), as).toEqual(["/w/new", "Begin your own"]);
    // no second button where the page has its own, and none over the page of one thing
    for (const [as, path] of [["partner", "design"], ["partner", "settings"], ["household", "invitation"], ["partner", "circle/i001"], ["household", "circle/i001"]] as const) expect(next(as, path), `${as} ${path}`).toBeNull();
  });
});

describe("the sample a visitor walks through", () => {
  const docs = sampleDocs();
  it("has the couple's private rooms lived in, in words every rule lets a couple write", () => {
    const { love, seats } = docs.plan.couple;
    expect(love?.birth).toBeUndefined();
    const { hands, ...rest } = love!;
    for (const step of [
      { step: "love.set", ...rest },
      { step: "love.set", hands: hands!.a },
      { step: "love.set", hands: hands!.b },
      { step: "couple.set", seat: "a", vows: seats.a.vows },
      { step: "couple.set", seat: "b", vows: seats.b.vows },
      { step: "couple.set", seat: "a", rite: seats.a.rite },
      { step: "couple.set", seat: "b", rite: seats.b.rite },
      { step: "reflect.share", answers: docs.priv.reflections.a!.answers },
      { step: "reflect.share", answers: docs.priv.reflections.b!.answers },
    ]) {
      const read = stepSchema.safeParse(step);
      expect(read.success, JSON.stringify(step)).toBe(true);
    }
    // all four of John's, two of Sarah's: two are left to try
    expect(Object.keys(seats.b.vows!)).toHaveLength(4);
    expect(Object.keys(seats.a.vows!)).toEqual(["you", "land"]);
    expect(Object.keys(docs.priv.reflections.a!.answers)).toEqual(Object.keys(docs.priv.reflections.b!.answers));
    const words = JSON.stringify([love, seats, docs.priv.reflections]);
    expect(words).not.toMatch(/[\u2013\u2014!@]/);
    expect(words).not.toMatch(/\b(bride|groom|husband|wife|vow|ring)\b/i);
  });
  it("is the tests' wedding with nothing else changed, and a fresh copy each time", () => {
    const back = sampleDocs();
    delete back.plan.couple.love;
    delete back.plan.couple.seats.a.vows;
    delete back.plan.couple.seats.b.vows;
    delete back.plan.couple.seats.a.rite;
    delete back.plan.couple.seats.b.rite;
    delete back.plan.land.places[0].knewOn;
    back.priv.reflections = {};
    expect(back).toEqual(demoDocs());
    expect(sampleDocs()).toEqual(docs);
  });
  it("shows none of it to a household, a guest or an elder", () => {
    for (const actor of [household("h001"), guest, { role: "elder", guestId: "e" } as Actor]) {
      const seen = JSON.stringify(viewFor(docs, actor));
      for (const said of [docs.plan.couple.love!.hour!, docs.plan.couple.love!.daysWords!, docs.plan.couple.seats.a.vows!.you!, docs.plan.couple.seats.b.vows!.god!, docs.plan.couple.seats.a.rite!.adds!, docs.plan.couple.seats.b.rite!.lines!.thanks!, docs.priv.reflections.a!.answers["1"], docs.priv.reflections.b!.answers["5"]]) {
        expect(seen, `${actor.role}: ${said.slice(0, 30)}`).not.toContain(said);
      }
    }
  });
  it("has nobody but one waiting house unopened, and that house brings nothing", () => {
    const shut = docs.circle.households.filter((x) => !x.openedAt);
    expect(shut.map((x) => x.name)).toEqual(["Aunt Priya"]);
    expect(docs.circle.claims.some((c) => c.householdId === shut[0].id)).toBe(false);
    for (const c of docs.circle.claims) {
      const hh = docs.circle.households.find((x) => x.id === c.householdId)!;
      expect(hh.openedAt! <= c.createdAt || hh.openedAt!.slice(0, 10) === c.createdAt.slice(0, 10), c.id).toBe(true);
    }
  });
});

describe("what a household reads is written to them", () => {
  it("on the circle, the festivities and their own page for the day, with the couple's names and never the couple's instructions", () => {
    const docs = docsWithEmails();
    const hh = household(docs.circle.households[0].id);
    const circle = draw(hh, at("circle"), "circle", docs);
    expect(circle).toContain("Choose what is yours, and your spot on the map lights up with your name.");
    expect(circle).toContain("Choose with your heart.");
    expect(circle).not.toContain("Let people choose by their own hearts.");
    const fest = drawEl(hh, at("festivities"), h(FestivitiesStage), docs);
    expect(fest).toContain("teasing rhymes about Sarah and John");
    expect(fest).not.toContain("about the two of you");
    expect(drawEl(partner, at("festivities"), h(FestivitiesStage), docs)).toContain("about the two of you");
    const day = drawEl(hh, at("day"), h(WhereThingsGo), docs);
    expect(day).toContain("Take a picture of this page before you leave home");
    expect(day).not.toContain("Print the map");
  });
  it("in a couple already together's words, without the word wedding, and in a land design's", () => {
    const docs = docsWithEmails();
    docs.plan.couple.together = true;
    expect(dayWords(docs.plan).guest.festivities).toContain("The weeks before the day are a good time for chastushki");
    expect(JSON.stringify(dayWords(docs.plan).guest)).not.toMatch(/wedding/i);
    expect(JSON.stringify(dayWords(landDocs().plan).guest)).not.toMatch(NOT_A_PLANTING_DAY);
  });
  it("tells a person who offered a day of work when it is, and never to bring it to the gate", () => {
    const docs = docsWithEmails();
    const w = dayWords(docs.plan);
    const pond = docs.plan.items.find((i) => i.label === "dig the pond")!;
    expect(bringTo(pond, docs.day, w)).toBe("This one is done together on Saturday, February 20.");
    const hollis = docs.circle.claims.find((c) => c.itemId === pond.id)!.householdId!;
    for (const html of [draw(household(hollis), at("circle", pond.id), "circle", docs), draw(household(hollis), at("circle"), "circle", docs)]) {
      expect(html).toContain("This one is done together on Saturday, February 20.");
    }
    const page = draw(household(hollis), at("circle", pond.id), "circle", docs);
    expect(page).not.toMatch(/bring it to the gate/i);
    expect(page).toContain("4 pairs of hands to dig the pond");
    expect(page).not.toContain("4 of dig the pond");
    const day = drawEl(household(hollis), at("day"), h(WhereThingsGo), docs);
    expect(day).toContain("On another day");
    expect(day).not.toContain("Bring it to the gate.");
    // an older wedding's work party has no date of its own; work for the day itself, and care after a birth, say their own true thing
    expect(bringTo({ ...pond, gift: { open: true } }, docs.day, w)).toBe("Sarah and John will tell you when.");
    expect(bringTo({ ...pond, label: "Our first shelter and table", gift: { open: true } }, docs.day, w)).toBe("Come to the gate. Your hands are the gift.");
    expect(bringTo({ ...pond, label: "Our first shelter and table", gift: { open: true } }, docs.day, dayWords(landDocs().plan))).toBe("Come to the gate. Your hands are what you bring.");
    expect(bringTo({ ...pond, when: "later", round: CARE.round, gift: { open: true, date: "2028-05-01" } }, docs.day, w)).toBe("This one is for Monday, May 1, 2028.");
    expect(bringTo(docs.plan.items.find((i) => i.role === "music")!, docs.day, w)).toBe("Bring it to the gate at dawn.");
  });
  it("names the people who will tell them when, in their own voice while no name is given, and never the design's title", () => {
    const say = (docs: Docs) => {
      const pond = { ...docs.plan.items.find((i) => i.label === "dig the pond")!, gift: { open: true } };
      const care = { ...pond, when: "later" as const, round: CARE.round };
      return [bringTo(pond, docs.day, dayWords(docs.plan)), bringTo(care, docs.day, dayWords(docs.plan))];
    };
    const unnamed = docsWithEmails();
    for (const s of ["a", "b"] as const) delete unnamed.plan.couple.seats[s].name;
    expect(say(unnamed)).toEqual(["We will tell you when.", "We will tell you when."]);
    expect(say(landDocs())).toEqual(["Sarah and John will tell you when.", "Sarah and John will tell you when."]);
    for (const line of say(landDocs({ named: false }))) expect(line).toMatch(/^(I|We) will tell you when\.$/);
  });
  it("on the page of where their things go, names the same day as the gift's own page, for every kind of care", () => {
    const docs = docsWithEmails();
    const hh = docs.circle.households[0].id;
    const w = dayWords(docs.plan);
    const care = CARE.kinds.map((k, n) => ({ ...base({ id: `care${n}`, role: k.role, label: k.label, when: "later", round: CARE.round, gift: { open: true, date: `2028-05-0${n + 1}`, note: k.note } }) }));
    docs.plan.items.push(...care);
    docs.circle.claims = care.map((i) => ({ id: `k-${i.id}`, itemId: i.id, householdId: hh, name: "Anders", qty: 1, createdAt: "2026-11-02T10:00:00.000Z" }));
    const page = () => drawEl(household(hh), at("day"), h(WhereThingsGo), docs);
    const dated = page();
    for (const [n, i] of care.entries()) {
      const date = ["Monday, May 1, 2028", "Tuesday, May 2, 2028", "Wednesday, May 3, 2028"][n];
      expect(dated).toContain(`${date}: ${i.label.charAt(0).toLowerCase()}${i.label.slice(1)}`);
      expect(bringTo(i, docs.day, w)).toBe(`This one is for ${date}.`);
      expect(dated).toContain(`This one is for ${date}.`);
      expect(draw(household(hh), at("circle", i.id), "circle", docs)).toContain(`This one is for ${date}.`);
    }
    // it waits for a family and not for the gate or a planting day, and nobody does it "together"
    expect(dated).toContain("On another day");
    for (const t of ["At the gate", "Bring it to the gate.", "no spot on the land", ">Gate<", "done together", "For a later season"]) expect(dated).not.toContain(t);
    care.forEach((i) => delete i.gift.date);
    const undated = page();
    expect(undated).toContain("A meal for the house");
    expect(count(undated, "Sarah and John will tell you when.")).toBe(3);
    expect(undated).not.toContain("to the gate.");
    // care asked for on the day itself still says its day
    expect(bringTo({ ...care[0], gift: { open: true, date: docs.day.date } }, docs.day, w)).toMatch(/^This one is for \w+, March \d+\.$/);
  });
  it("says the year of a gift in another year, on every page that names its day", () => {
    expect(dateBeside("2027-02-20", { date: "2027-03-13" })).toBe("Saturday, February 20");
    expect(dateBeside("2028-05-01", { date: "2027-03-13" })).toBe("Monday, May 1, 2028");
    const docs = docsWithEmails();
    const pond = docs.plan.items.find((i) => i.label === "dig the pond")!;
    pond.gift.date = "2028-05-01";
    const holder = docs.circle.claims.find((c) => c.itemId === pond.id)!.householdId!;
    const day = drawEl(household(holder), at("day"), h(WhereThingsGo), docs);
    expect(day).toContain("Monday, May 1, 2028: dig the pond");
    expect(day).toContain("This one is done together on Monday, May 1, 2028.");
    expect(draw(household(holder), at("circle"), "circle", docs)).toContain(" · Monday, May 1, 2028");
    expect(draw(partner, at("circle"), "circle", docs)).toContain(" · Monday, May 1, 2028");
  });
  it("on a planting day, asks for hands and never for a gift", () => {
    const docs = landDocs();
    const pond = docs.plan.items.find((i) => i.label === "dig the pond")!;
    Object.assign(pond, { label: "raise the first shelter", gift: { open: true } });
    delete pond.at;
    const holder = docs.circle.claims.find((c) => c.itemId === pond.id)!.householdId!;
    const day = said(drawEl(household(holder), at("day"), h(WhereThingsGo), docs));
    expect(day).toContain("Helping hands: raise the first shelter");
    expect(day).toContain("Come to the gate. Your hands are what you bring.");
    expect(day).not.toMatch(/\bgifts?\b/i);
    // a tree with a stake keeps its own title and walk
    const tree = { item: base({ at: { x: 5, y: 5 } }), title: "Spot 3: your pear", walk: "From the gate, walk north." };
    expect(dayLine(tree, docs.day, dayWords(docs.plan))).toEqual({ title: tree.title, walk: tree.walk });
  });
});

describe("a long list of gifts, folded", () => {
  const docs = docsWithEmails();
  const html = draw(guest, at("circle"), "circle", docs);
  const fold = (name: string) => new RegExp(`<details class="wr-fold" data-gift-fold="${name}">[\\s\\S]*?</details>`).exec(html)?.[0] ?? "";
  const first = docs.plan.items.find((i) => i.label === "the family cedar")!;
  const fence = docs.plan.items.filter((i) => i.role === "fence-tree");
  it("opens on what is still open, trees first, with the fence and the later seasons closed under their count", () => {
    expect(html).toMatch(/aria-pressed="true"[^>]*>Still open · \d+/);
    expect(html.indexOf(`/circle/${first.id}"`)).toBeLessThan(html.indexOf("data-gift-fold"));
    expect(fold("fence")).toMatch(/The living fence<\/h3><span[^>]*>\d+ still open/);
    expect(fold("later")).toContain("Plantings for later seasons");
    const left = fence.filter((i) => leftToClaim(i, docs.circle.claims) > 0);
    expect(count(fold("fence"), "/circle/")).toBe(left.length);
    // every stretch keeps its own page, and stands nowhere but in its fold
    for (const i of left) expect(count(html, `/circle/${i.id}"`), i.label).toBe(1);
  });
  it("asks for something else right after the first list, not after every gift", () => {
    expect(html.indexOf("something-else")).toBeLessThan(html.indexOf("Helping hands"));
    expect(html.indexOf("something-else")).toBeLessThan(html.indexOf("data-gift-fold"));
  });
  it("keeps every list under The gifts for someone moving by headings, the place to offer among them", () => {
    const docs2 = docsWithEmails();
    const offered = docs2.circle.offers[0];
    offered.householdId = docs2.circle.households[0].id;
    const page = draw(household(offered.householdId), at("circle"), "circle", docs2);
    const heads = Array.from(page.matchAll(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/g)).map((m) => [Number(m[1]), m[2].replace(/<[^>]+>/g, "")] as const);
    const from = heads.findIndex(([, t]) => t === dayWords(docs2.plan).bring.all);
    expect(heads[from][0]).toBe(2);
    const under = heads.slice(from + 1);
    expect(under.map(([, t]) => t)).toContain("The living fence");
    expect(under.filter(([l]) => l === 2)).toEqual([]);
    expect(under).toContainEqual([3, "Something else"]);
    expect(under).toContainEqual([4, "Your offers"]);
  });
  it("folds nothing when the list is short, or when there is nothing else to see", () => {
    const few = docsWithEmails();
    few.plan.items.forEach((i) => (i.gift.open = ["fence-tree", "music"].includes(i.role) && (i.role === "music" || i.id === fence[0].id || i.id === fence[1].id)));
    expect(draw(guest, at("circle"), "circle", few)).not.toContain("data-gift-fold");
    const only = docsWithEmails();
    only.plan.items.forEach((i) => (i.gift.open = i.role === "fence-tree"));
    const list = draw(guest, at("circle"), "circle", only);
    expect(list).not.toContain("data-gift-fold");
    expect(list).toContain(`/circle/${fence[1].id}"`);
  });
  it("says both of two, never all 2", () => {
    const two = base({ id: "t", qty: 2, label: "the log hives" });
    expect(leftWords(two, [claim({ itemId: "t", qty: 2 })])).toBe("Both are spoken for");
    expect(leftWords({ ...two, role: "work" }, [claim({ itemId: "t", qty: 2 })])).toBe("Both pairs of hands are spoken for");
  });
});

describe("the couple's own pages of the circle", () => {
  it("count gifts in every place, so the places add up to the number at the top", () => {
    const docs = docsWithEmails();
    const view = viewFor(docs, partner);
    const gifts = view.plan.items.filter((i) => i.gift.open);
    const places = placeLists(gifts, view.plan, view.circle.claims);
    expect(places.reduce((n, p) => n + p.items.length, 0)).toBe(gifts.length);
    const coming = places.reduce((n, p) => n + p.coming, 0);
    const html = draw(partner, at("circle"), "circle", docs);
    expect(html).toContain(`${coming} of ${gifts.length} gifts have someone bringing them`);
    expect(html).toContain(`Coming · ${coming}`);
    const garden = places.find((p) => p.id === "garden")!;
    expect(html).toContain(`${garden.coming} of ${garden.items.length} gift${garden.items.length === 1 ? "" : "s"} coming`);
    expect(html).not.toContain("864 open");
  });
  it("show each household's praise, and drop a wish the household is already bringing", () => {
    const docs = docsWithEmails();
    const html = draw(partner, at("visiting"), "visiting", docs);
    expect(count(html, "data-praise")).toBe(docs.circle.households.length);
    expect(html).toContain("Quietly hoping for the apple by the sleeping place.");
    const okafor = docs.circle.households.find((x) => x.name === "The Okafor family")!;
    const wish = docs.plan.items.find((i) => i.id === okafor.wishItemId)!;
    expect(docs.circle.claims.some((c) => c.householdId === okafor.id && c.itemId === wish.id)).toBe(true);
    expect(html).not.toContain(`Quietly hoping for ${wish.label}.`);
    // somebody else bringing it keeps it a hope of this house
    const other = structuredClone(docs);
    other.circle.claims.forEach((c) => c.itemId === wish.id && (c.householdId = "h003"));
    expect(draw(partner, at("visiting"), "visiting", other)).toContain(`Quietly hoping for ${wish.label}.`);
  });
  it("open one household on a page of its own: its name the heading, and none of the list above its form", () => {
    const docs = docsWithEmails();
    const one = draw(partner, at("visiting", "h002"), "visiting", docs);
    expect(one).toMatch(/<h1[^>]*>The Okafor family<\/h1>/);
    expect(one).toContain("Back to all households");
    for (const t of ["How the visiting is going", "One link for a group chat", "Your households"]) expect(one).not.toContain(t);
    expect(draw(partner, at("visiting", "new"), "visiting", docs)).toMatch(/<h1[^>]*>Add a household<\/h1>/);
    expect(draw(partner, at("visiting", "gone1"), "visiting", docs)).toContain("We could not find that household");
  });
});

describe("the day in a calendar", () => {
  const now = new Date("2026-12-01T09:30:15.250Z");
  const day = { date: "2027-03-13", time: "06:10", placeName: "The south meadow, Hollis farm" };
  it("is the clock time on the invitation, with no zone, no link and its commas escaped", () => {
    const text = calendarFile(day, "Sarah and John: the wedding day", now)!;
    expect(text).toContain("\r\nDTSTART:20270313T061000\r\n");
    expect(text).toContain("DTSTAMP:20261201T093015Z");
    expect(text).toContain("SUMMARY:Sarah and John: the wedding day");
    expect(text).toContain("LOCATION:The south meadow\\, Hollis farm");
    expect(text).not.toMatch(/https?:|\/w\/|TZID|DTSTART:\S*Z/);
    expect(calendarFile(day, "Sarah and John: the wedding day", new Date())!.match(/UID:.*/)![0]).toBe(text.match(/UID:.*/)![0]);
  });
  it("is named so it still makes sense on a phone months later", () => {
    const docs = docsWithEmails();
    const title = () => calendarTitle(dayWords(docs.plan), !!docs.plan.couple.together);
    expect(title()).toBe("Sarah and John: the wedding day");
    docs.plan.couple.together = true;
    expect(title()).toBe("Sarah and John: the day on their land");
    expect(calendarTitle(dayWords(landDocs().plan), true)).toBe("Hill Farm: the planting day");
  });
  it("is the whole day while no time is set, and nothing while there is no date", () => {
    expect(calendarFile({ date: "2027-03-13" }, "x", now)).toContain("DTSTART;VALUE=DATE:20270313\r\n");
    expect(calendarFile({ time: "06:10" }, "x", now)).toBeNull();
  });
  it("keeps every line within 75 bytes and loses no letter of a long name", () => {
    const place = "Göteborgs gröna äng, ".repeat(8).trim();
    const text = calendarFile({ ...day, placeName: place }, "x", now)!;
    for (const line of text.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(text.replace(/\r\n /g, "")).toContain(place.replace(/,/g, "\\,"));
  });
  it("is offered on the invitation once the day has a date, with the way to the gate when the land is on real ground", () => {
    const docs = docsWithEmails();
    const said = draw(guest, at("invitation"), "invitation", docs);
    expect(said).toContain("Add it to my calendar");
    expect(said).toContain("We would love you to come.");
    expect(said).not.toContain("How to find the gate");
    docs.plan.land.fit = { v: 1, lat0: 38.7, lon0: -9.1, mx: 10, my: 90, k: 1, theta: 0, sepM: 60, accM: 4 } as never;
    expect(draw(guest, at("invitation"), "invitation", docs)).toContain("How to find the gate");
    delete docs.day.date;
    expect(draw(guest, at("invitation"), "invitation", docs)).not.toContain("Add it to my calendar");
  });
});

/* ======================================================================
 * Round 5, lane C2: the circle for everyone. A land design that has called a
 * planting day gathers people the way a wedding does, in words of its own,
 * and the books' teachings (the seed, the first shelter, the forty days, the
 * visiting notice, the later rounds) show in both kinds of design.
 * ====================================================================== */

import { afterEach, vi } from "vitest";
import PlantingDayCall from "../../client/src/components/wedding/circle/PlantingDayCall";
import { giftLists, groupOf, roundGathering, roundWhen } from "../../client/src/components/wedding/circle/helpers";
import { applyStep } from "../../shared/wedding/apply";
import {
  CARE,
  FIRST_NIGHT,
  PLANTING_CALL,
  SEED,
  callOffBlocked,
  careItems,
  dayWords,
  daysUntil,
  firstNightItem,
  isCare,
  laterRounds,
  roundGatheringTitle,
  seedKind,
  visitingNotice,
} from "../../shared/wedding/dayWords";
import { DAY, INVITE, STAGE_COPY } from "../../shared/wedding/copy";
import { stepSchema } from "../../shared/wedding/steps";
import { ROLE_KIND, type Docs } from "../../shared/wedding/types";

const NOT_A_PLANTING_DAY = /wedding|beloved|\bgod\b|goddess|crown|\bvows?\b/i;

/** what a person reads and hears on a screen: its text, and the names a screen reader speaks */
const said = (html: string) => {
  const attrs = Array.from(html.matchAll(/ (?:aria-label|alt|title|placeholder)="([^"]*)"/g)).map((m) => m[1]).join(" ");
  return `${html.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ")} ${attrs}`.replace(/\s+/g, " ");
};

/** the sample, turned into a land design that has called a planting day */
function landDocs(opts: { named?: boolean } = {}): Docs {
  const docs = docsWithEmails();
  docs.plan.kind = "land";
  docs.plan.plantingDay = true;
  docs.plan.name = "Hill Farm";
  if (opts.named === false) for (const s of ["a", "b"] as const) delete docs.plan.couple.seats[s].name;
  // the sample has one plant with a word of the wedding in its name: this test is about our words, not a person's
  for (const i of docs.plan.items) i.label = i.label.replace(/wedding\s+/gi, "").replace(/crown/gi, "top");
  docs.circle.gatherings = [];
  return docs;
}

function drawEl(actor: Actor, path: string, el: ReactElement, docs: Docs): string {
  const view = viewFor(docs, actor);
  return renderToStaticMarkup(h(Router, { ssrPath: path } as never, h(WeddingProvider, { sid: "abc1234567", first: view, fallback: () => null } as never, el)));
}

const plants = (docs: Docs) => docs.plan.items.filter((i) => ROLE_KIND[i.role] === "plant" && i.at);

describe("a planting day: every screen of the circle speaks of a planting day", () => {
  for (const named of [true, false]) {
    it(`never says wedding, beloved, God, Goddess, crown or vow, for the designer, a household and a guest (${named ? "names given" : "no names"})`, () => {
      const docs = landDocs({ named });
      const gift = docs.plan.items.find((i) => i.label.includes("pear by the pond"))!;
      const fence = docs.plan.items.find((i) => i.role === "fence-tree" && i.qty > 20)!;
      const [h1] = docs.circle.households;
      const screens: string[] = [];
      for (const a of [partner]) {
        screens.push(
          draw(a, at("visiting"), "visiting", docs),
          draw(a, at("visiting", h1.id), "visiting", docs),
          draw(a, at("visiting", "new"), "visiting", docs),
          draw(a, at("invitation"), "invitation", docs),
          draw(a, at("circle"), "circle", docs),
          draw(a, at("circle", gift.id), "circle", docs),
          draw(a, at("circle", fence.id), "circle", docs),
        );
      }
      for (const a of [household(h1.id), guest]) {
        screens.push(
          draw(a, at("invitation"), "invitation", docs),
          draw(a, at("circle"), "circle", docs),
          draw(a, at("circle", gift.id), "circle", docs),
          draw(a, at("circle", fence.id), "circle", docs),
        );
      }
      expect(screens.length).toBe(7 + 8);
      for (const html of screens) expect(said(html)).not.toMatch(NOT_A_PLANTING_DAY);
    });
  }

  it("shows each screen what it should", () => {
    const docs = landDocs();
    const [h1] = docs.circle.households;
    // a plant nobody has chosen yet, so its form shows
    const gift = plants(docs).find((i) => i.gift.open && !docs.circle.claims.some((c) => c.itemId === i.id) && i.qty === 1)!;
    const visiting = draw(partner, at("visiting"), "visiting", docs);
    expect(visiting).toContain("Who we ask");
    expect(visiting).toContain("Hill Farm");
    expect(visiting).toContain("Add a household");
    expect(visiting).toContain("One link for a group chat");
    expect(draw(partner, at("visiting", h1.id), "visiting", docs)).toContain("What we admire in what you grow, make or tend");
    // the household's own invitation: its praise, a planting day's greeting, no marriage
    const inv = draw(household(h1.id), at("invitation"), "invitation", docs);
    expect(inv).toContain("Come and plant with us");
    expect(inv).toContain(h1.praise.slice(0, 20));
    expect(inv).toContain("Hill Farm");
    expect(inv).toContain("The land from above.");
    // the registry for the designer
    const reg = draw(partner, at("circle"), "circle", docs);
    expect(reg).toContain("The circle · Hill Farm");
    expect(reg).toMatch(/\d+ of \d+ have someone bringing them|Nobody is bringing anything yet/);
    expect(reg).toContain("What to bring, by where they stand");
    expect(reg).toContain("Who we ask");
    // the guest's list and a single gift
    const list = draw(guest, at("circle"), "circle", docs);
    expect(list).toContain("Hill Farm&#x27;s circle");
    expect(list).toContain("Trees and plants for the planting day");
    const one = draw(household(h1.id), at("circle", gift.id), "circle", docs);
    expect(one).toContain("I will bring this");
    // a household that has chosen a plant is told where to walk, on the day and not at dawn
    const mineClaim = docs.circle.claims.find((c) => c.householdId === h1.id && !c.pending)!;
    const held = draw(household(h1.id), at("circle", mineClaim.itemId), "circle", docs);
    expect(held).toContain("On the day, when it is named, you will walk to spot");
    expect(held).not.toContain("At dawn");
    expect(draw(household(h1.id), at("circle", mineClaim.itemId), "circle", docs.plan.kind === "land" ? { ...docs, plan: { ...docs.plan, kind: "wedding" } } : docs)).toContain("At dawn, when it is named, you will walk to spot");
  });

  it("names the people of the design when it has no name of its own, and never God or Goddess", () => {
    const docs = landDocs({ named: false });
    delete docs.plan.name;
    const html = draw(guest, at("circle"), "circle", docs);
    expect(said(html)).toContain("this land");
    expect(said(html)).not.toMatch(NOT_A_PLANTING_DAY);
    const docs2 = landDocs();
    delete docs2.plan.name;
    expect(said(draw(guest, at("circle"), "circle", docs2))).toContain("Sarah and John");
  });
});

describe("a wedding keeps its own words", () => {
  const wedding = demoDocs().plan;
  const w = dayWords(wedding);
  it("gives a wedding's own words", () => {
    expect(w.land).toBe(false);
    expect(w.dayName).toBe("The wedding day");
    expect(w.host).toBe("Sarah and John");
    expect(w.groups.day).toBe(GROUP_TITLES.day);
    expect(w.groups.later).toBe(GROUP_TITLES.later);
    expect(w.visiting.title).toBe(STAGE_COPY.visiting.title);
    expect(w.visiting.lead).toBe(STAGE_COPY.visiting.lead);
    expect(w.invitation.heading).toBe(INVITE.married);
    expect(w.day.paperFirst).toBe(DAY.paperFirst);
    expect(w.day.afterPlanting).toBe(DAY.afterPlanting);
    expect(w.dawn).toBe("at dawn");
    expect(w.reader.whoLine(["a", "b"])).toBe("Sarah and John tell the land in turns. Sarah crowns John.");
  });
  it("draws the wedding's circle with its wedding words", () => {
    const docs = docsWithEmails();
    const html = draw(partner, at("circle"), "circle", docs);
    expect(html).toContain("The gifts, by where they stand");
    expect(html).toContain("The visiting");
    expect(draw(household(docs.circle.households[0].id), at("invitation"), "invitation", docs)).toContain(INVITE.married);
  });
});

describe("the seed held before it is planted", () => {
  /** four plants on the land: a seed, a bare root plant, a potted one, and one with no size that a nursery sells bare root */
  function seeded(docs: Docs) {
    const [seed, root, pot] = plants(docs).filter((i) => i.qty === 1);
    for (const i of [seed, root, pot]) i.gift.open = true;
    seed.size = "seed";
    root.size = "bare-root";
    pot.size = "potted";
    return { seed, root, pot };
  }
  it("knows which gifts carry it", () => {
    expect(seedKind({ role: "orchard", size: "seed" })).toBe("seed");
    expect(seedKind({ role: "orchard", size: "bare-root" })).toBe("root");
    expect(seedKind({ role: "orchard", size: "potted" })).toBeNull();
    expect(seedKind({ role: "orchard", size: "cutting" })).toBeNull();
    expect(seedKind({ role: "pond" })).toBeNull();
    expect(seedKind({ role: "work", size: "seed" })).toBeNull();
  });
  for (const kind of ["wedding", "land"] as const) {
    it(`tells the teaching on a seed and a bare root gift only, with its book and chapter (${kind})`, () => {
      const docs = kind === "land" ? landDocs() : docsWithEmails();
      const { seed, root, pot } = seeded(docs);
      const a = draw(guest, at("circle", seed.id), "circle", docs);
      const b = draw(guest, at("circle", root.id), "circle", docs);
      const c = draw(guest, at("circle", pot.id), "circle", docs);
      expect(a).toContain('data-seed-line="seed"');
      expect(a).toContain("a seed is held in the mouth before it is planted");
      expect(a).toContain("so hold yours in your closed hand");
      expect(a).toContain("it comes to know the one who plants it");
      expect(a).toContain("Book 1, Anastasia: Advice from Anastasia (pages 64 to 65)");
      expect(b).toContain('data-seed-line="root"');
      expect(c).not.toContain("data-seed-line");
      expect(c).not.toContain("held in the mouth");
      // a gift that is not a plant never carries it
      const work = docs.plan.items.find((i) => i.role === "work")!;
      expect(draw(guest, at("circle", work.id), "circle", docs)).not.toContain("held in the mouth");
      // told as the books' teaching, and nothing about what it does for anyone's health
      for (const html of [a, b]) expect(said(html)).not.toMatch(/\b(heal|heals|healing|cure|cures|medicine|prevent|prevents|illness|disease)\b/i);
      if (kind === "land") expect(said(a)).not.toMatch(NOT_A_PLANTING_DAY);
    });
  }
});

describe("the first shelter and table", () => {
  const withTeaching = (docs: Docs, on = true) => {
    docs.priv.addons["first-night"] = on;
    return docs;
  };
  it("is offered to the partners only with the teaching on", () => {
    const off = draw(partner, at("circle"), "circle", withTeaching(docsWithEmails(), false));
    expect(off).not.toContain(FIRST_NIGHT.title);
    expect(off).not.toContain("data-first-night");
    const on = draw(partner, at("circle"), "circle", withTeaching(docsWithEmails()));
    expect(on).toContain(FIRST_NIGHT.title);
    expect(on).toContain(FIRST_NIGHT.open);
    // with what the books tell of the house, and the pages of its canon panel
    expect(on).toContain("the best craftsmen of two villages build a little log house on the newly planted land while the two rest apart");
    expect(on).toContain("A union of two: a wedding, pages 104 and 115 to 120");
  });
  it("is offered in a planting day's own words, with the house the books tell of", () => {
    const html = draw(partner, at("circle"), "circle", withTeaching(landDocs()));
    expect(html).toContain(FIRST_NIGHT.title);
    expect(html).toContain("build a little log house on the newly planted land");
    expect(html).toContain("Book 6, The Book of Kin: The history of mankind, as told by Anastasia (pages 115 to 116)");
    expect(said(html)).not.toMatch(NOT_A_PLANTING_DAY);
  });
  it("is a work and materials gift the whole circle can claim together", () => {
    const docs = withTeaching(landDocs());
    const step = { step: "item.add" as const, item: firstNightItem() };
    expect(stepSchema.safeParse(step).success).toBe(true);
    const done = applyStep(docs, step, { role: "partner", seat: "a", guestId: "p" }, { now: "2026-11-25T10:00:00.000Z", id: () => "fn0001" });
    const made = done.docs.plan.items.find((i) => i.id === "fn0001")!;
    expect(made.role).toBe("work");
    expect(made.qty).toBeGreaterThan(1);
    expect(made.gift.open).toBe(true);
    expect(made.gift.note).toMatch(/shelter/);
    // once it is open, it is a gift like any other: the offer goes away and a guest can claim it
    const after = withTeaching(landDocs());
    after.plan.items.push({ ...made, touchedBy: "a", touchedAt: "2026-11-25T10:00:00.000Z" });
    const reg = draw(partner, at("circle"), "circle", after);
    expect(reg).toContain(FIRST_NIGHT.done);
    expect(reg).not.toContain(FIRST_NIGHT.open);
    const page = draw(household(after.circle.households[0].id), at("circle", made.id), "circle", after);
    expect(page).toContain("Our first shelter and table");
    expect(page).toContain("From the books");
    expect(page).toContain("build a little log house on the newly planted land");
    expect(page).toContain("I will bring this");
    expect(said(page)).not.toMatch(NOT_A_PLANTING_DAY);
  });
  it("is never offered to a guest or a household", () => {
    const docs = withTeaching(landDocs());
    expect(draw(guest, at("circle"), "circle", docs)).not.toContain(FIRST_NIGHT.title);
    expect(draw(household(docs.circle.households[0].id), at("circle"), "circle", docs)).not.toContain(FIRST_NIGHT.open);
  });
});

describe("gifts of care for after a birth", () => {
  const withTeaching = (docs: Docs, on = true) => {
    docs.priv.addons["child-tree"] = on;
    return docs;
  };
  it("is an offer to the partners only with the teaching on", () => {
    expect(draw(partner, at("circle"), "circle", withTeaching(docsWithEmails(), false))).not.toContain(CARE.title);
    const on = draw(partner, at("circle"), "circle", withTeaching(docsWithEmails()));
    expect(on).toContain(CARE.title);
    expect(on).toContain(CARE.open);
    // care after a birth is the app's own offer, so it names no book
    expect(on).not.toMatch(/Book \d[^<]*birth/);
    expect(on).not.toContain("Vedruss");
    expect(on).toContain("Nobody sees it until you open it.");
    // an invitation, never a rule, and no claim about health
    expect(said(on)).not.toMatch(/\b(heal|heals|healing|cure|cures|medicine|prevent|prevents)\b/i);
    const land = draw(partner, at("circle"), "circle", withTeaching(landDocs()));
    expect(land).toContain(CARE.title);
    expect(said(land)).not.toMatch(NOT_A_PLANTING_DAY);
  });
  it("makes a few gifts, each claimable by date, that stay out of the planting day", () => {
    const made = careItems("2027-05-01", ["meals", "chores", "company"]);
    expect(made.length).toBe(CARE.offsets.length * 3);
    expect(made.map((i) => i.gift.date).filter((d, k, all) => all.indexOf(d) === k)).toEqual(["2027-05-01", "2027-05-11", "2027-05-21", "2027-05-31"]);
    for (const i of made) {
      expect(i.when).toBe("later");
      expect(i.gift.open).toBe(true);
      expect(i.gift.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(careItems("2027-05-01", ["meals"]).length).toBe(CARE.offsets.length);
    const step = { step: "item.addMany" as const, items: made };
    expect(stepSchema.safeParse(step).success).toBe(true);
    let n = 0;
    const done = applyStep(landDocs(), step, { role: "partner", seat: "a", guestId: "p" }, { now: "2026-11-25T10:00:00.000Z", id: () => `cr${String(++n).padStart(4, "0")}` });
    const care = done.docs.plan.items.filter(isCare);
    expect(care.length).toBe(made.length);
    expect(care.every((i) => groupOf(i) === "care")).toBe(true);
  });
  it("is never shown to a guest before the partners open the gifts, and shows with its dates after", () => {
    const docs = withTeaching(landDocs());
    for (const a of [guest, household(docs.circle.households[0].id)]) {
      const html = draw(a, at("circle"), "circle", docs);
      expect(html).not.toContain("A meal for the house");
      expect(html).not.toContain("Care after a birth");
      expect(html).not.toContain(CARE.title);
      expect(html).not.toContain(CARE.open);
    }
    let n = 0;
    const opened = applyStep(docs, { step: "item.addMany", items: careItems("2027-05-01", ["meals", "company"]) }, { role: "partner", seat: "a", guestId: "p" }, { now: "2026-11-25T10:00:00.000Z", id: () => `cr${String(++n).padStart(4, "0")}` });
    const html = draw(guest, at("circle"), "circle", opened.docs);
    expect(html).toContain("Care for after a birth");
    expect(html).toContain("A meal for the house");
    expect(html).toContain("An afternoon of company");
    expect(html).toContain("Saturday, May 1");
    expect(html).toContain("Tuesday, May 11");
    expect(said(html)).not.toMatch(NOT_A_PLANTING_DAY);
    const meal = opened.docs.plan.items.find((i) => i.label === "A meal for the house" && i.gift.date === "2027-05-01")!;
    const page = draw(guest, at("circle", meal.id), "circle", opened.docs);
    expect(page).toContain("Saturday, May 1, 2027");
    expect(page).toContain("I will bring this");
    // the partners see them as gifts, and the offer is done
    const reg = draw(partner, at("circle"), "circle", withTeaching(opened.docs));
    expect(reg).toContain(CARE.opened);
    expect(reg).not.toContain(CARE.open);
  });
});

describe("the visiting notice: how many weeks remain", () => {
  const wedding = demoDocs().plan;
  const land = landDocs().plan;
  const now = new Date(2027, 0, 30, 9, 0);
  afterEach(() => vi.useRealTimers());

  it("counts whole days and words the weeks", () => {
    expect(daysUntil("2027-03-13", now)).toBe(42);
    expect(daysUntil("2027-01-30", now)).toBe(0);
    expect(daysUntil("2027-01-29", now)).toBe(-1);
    expect(daysUntil(undefined, now)).toBeNull();
    expect(daysUntil("soon", now)).toBeNull();
  });
  it("says the weeks left, and nothing before the day is set or after it has gone", () => {
    expect(visitingNotice(wedding, "2027-05-01", true, now)?.weeks).toBe("13 weeks to go");
    expect(visitingNotice(wedding, "2027-02-06", true, now)?.weeks).toBe("1 week to go");
    expect(visitingNotice(wedding, "2027-02-02", true, now)?.weeks).toBe("3 days to go");
    expect(visitingNotice(wedding, "2027-01-31", true, now)?.weeks).toBe("1 day to go");
    expect(visitingNotice(wedding, "2027-01-30", true, now)?.weeks).toBe("The day is today");
    expect(visitingNotice(wedding, "2027-01-01", true, now)).toBeNull();
    expect(visitingNotice(wedding, undefined, false, now)).toBeNull();
  });
  it("adds a gentle note at six weeks, for a house that has not been told", () => {
    const six = visitingNotice(wedding, "2027-03-13", false, now);
    expect(six?.weeks).toBe("6 weeks to go");
    expect(six?.note).toContain("the couple go to every door themselves in the last weeks before the day");
    expect(six?.note).toContain("Book 8 part 2, Rites of Love");
    expect(visitingNotice(wedding, "2027-03-14", false, now)?.note).toBeUndefined();
    expect(visitingNotice(wedding, "2027-03-13", true, now)?.note).toBeUndefined();
    const landNote = visitingNotice(land, "2027-03-13", false, now)?.note ?? "";
    expect(landNote).toContain("the people go to every door themselves in the last weeks before the day");
    expect(landNote).not.toMatch(NOT_A_PLANTING_DAY);
  });
  it("says the weeks once over the list, and the note on each unopened household's card, for a wedding and for a planting day", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(now);
    for (const docs of [docsWithEmails(), landDocs()]) {
      docs.day.date = "2027-03-13";
      const html = draw(partner, at("visiting"), "visiting", docs);
      expect(count(html, "data-weeks")).toBe(1);
      expect(count(html, "6 weeks to go")).toBe(1);
      const unopened = docs.circle.households.filter((x) => !x.openedAt).length;
      expect(count(html, "This house has not opened its invitation yet")).toBe(unopened);
      expect(unopened).toBeGreaterThan(0);
      if (docs.plan.kind === "land") expect(said(html)).not.toMatch(NOT_A_PLANTING_DAY);
    }
    const far = docsWithEmails();
    far.day.date = "2027-06-01";
    const html = draw(partner, at("visiting"), "visiting", far);
    expect(html).toContain("17 weeks to go");
    expect(html).not.toContain("This house has not opened its invitation yet");
    const none = docsWithEmails();
    delete none.day.date;
    expect(draw(partner, at("visiting"), "visiting", none)).not.toContain("data-weeks");
  });
});

function count(html: string, needle: string) {
  return html.split(needle).length - 1;
}

describe("a planting day can happen again: the later rounds", () => {
  function withRounds(docs: Docs) {
    const [a, b, c] = plants(docs).filter((i) => i.qty === 1);
    for (const [it, round] of [[a, "The second spring"], [b, "The second spring"], [c, "A year on"]] as const) {
      it.when = "later";
      it.round = round;
      it.gift.open = true;
    }
    return { docs, a, b, c };
  }
  it("splits the plants for later seasons into a list for each round, with the old heading over them", () => {
    const { docs } = withRounds(docsWithEmails());
    const lists = giftLists(docs.plan.items.filter((i) => i.gift.open), dayWords(docs.plan));
    const later = lists.filter((l) => l.round);
    expect(later.map((l) => l.round)).toEqual(expect.arrayContaining(["The second spring", "A year on"]));
    expect(later.filter((l) => l.heading).length).toBe(1);
    expect(later[0].heading).toBe("Plantings for later seasons");
    expect(later.find((l) => l.round === "The second spring")!.items.length).toBeGreaterThanOrEqual(2);
    expect(laterRounds(docs.plan.items).map((r) => r.name)).toEqual(expect.arrayContaining(["The second spring", "A year on"]));
    // every plant is in exactly one round, and the rounds hold only plants
    const inRounds = later.flatMap((l) => l.items.map((i) => i.id));
    expect(new Set(inRounds).size).toBe(inRounds.length);
    expect(later.flatMap((l) => l.items).every((i) => ROLE_KIND[i.role] === "plant" && i.when === "later")).toBe(true);
  });
  it("puts the rounds in the order they come once the day has a date", () => {
    const docs = docsWithEmails();
    const gifts = docs.plan.items.filter((i) => ROLE_KIND[i.role] === "plant" && i.when === "later");
    const rounds = giftLists(gifts, dayWords(docs.plan), roundClock(docs)).filter((l) => l.round).map((l) => l.round);
    // a March wedding: the fall comes first, then the anniversary
    expect(rounds.indexOf("First fall")).toBeLessThan(rounds.indexOf("First anniversary"));
    const day = drawEl(partner, at("day"), h(RoundsCard), docs);
    expect(day.indexOf("First fall")).toBeLessThan(day.indexOf("First anniversary"));
    // and a count in it is written as everywhere else
    expect(day).toMatch(/1,\d{3} plants/);
  });
  it("keeps the group's own heading for a lone round with no name, and adds no second one", () => {
    const docs = docsWithEmails();
    const one = { ...plants(docs)[0], when: "later" as const, round: undefined, gift: { open: true } };
    const lists = giftLists([one], dayWords(docs.plan));
    expect(lists.length).toBe(1);
    expect(lists[0].heading).toBe("Plantings for later seasons");
    expect(lists[0].title).toBe("");
    expect(lists[0].label).toBe("Plantings for later seasons");
  });
  it("shows each round to a guest as its own list that can be opened and claimed", () => {
    const { docs, a } = withRounds(landDocs());
    const html = draw(guest, at("circle"), "circle", docs);
    expect(html).toContain("Plantings for later seasons");
    expect(html).toContain("The second spring");
    expect(html).toContain("A year on");
    expect(html).toContain(`/circle/${a.id}`);
    expect(said(html)).not.toMatch(NOT_A_PLANTING_DAY);
  });
  it("shows the day called for a round, as a date in the circle", () => {
    const { docs } = withRounds(landDocs());
    docs.circle.gatherings = [{ id: "ga77", date: "2027-04-10", time: "09:00", title: roundGatheringTitle("The second spring") }];
    expect(roundWhen(roundGathering(docs.circle.gatherings, "The second spring"))).toBe("Saturday, April 10, 2027, 9:00 AM");
    expect(roundGathering(docs.circle.gatherings, "A year on")).toBeUndefined();
    const html = draw(guest, at("circle"), "circle", docs);
    expect(html).toContain("The planting day for this round: Saturday, April 10, 2027, 9:00 AM");
    expect(count(html, "data-round-date")).toBe(1);
  });
  it("offers the partners a way to call the next planting day once the first is done", () => {
    const { docs } = withRounds(landDocs());
    expect(draw(partner, at("circle"), "circle", docs)).not.toContain("data-rounds");
    docs.day.phase = "done";
    const html = draw(partner, at("circle"), "circle", docs);
    expect(html).toContain("The next planting days");
    expect(html).toContain("The second spring");
    expect(html).toContain("Call this planting day");
    // the phone reader for a round went with the phones in hand: a round is read from paper
    expect(html).not.toContain("Read this round");
    expect(said(html)).not.toMatch(NOT_A_PLANTING_DAY);
    // calling it is a gathering the circle can see: the step the screen takes is a valid one
    const step = { step: "gathering.add" as const, date: "2027-04-10", title: roundGatheringTitle("The second spring") };
    expect(stepSchema.safeParse(step).success).toBe(true);
  });
});

describe("calling a planting day, and calling it off", () => {
  const render = (actor: Actor, docs: Docs) => drawEl(actor, at("design"), h(PlantingDayCall), docs);
  it("explains what a planting day is and offers to call one, to the designer only", () => {
    const docs = landDocs();
    delete docs.plan.plantingDay;
    docs.circle.claims = [];
    const html = render(partner, docs);
    expect(html).toContain("A planting day");
    expect(html).toContain("Call a planting day");
    expect(html).toContain('data-planting-call="open"');
    expect(html).toContain("Who we ask, The circle, Gatherings and The planting day");
    expect(html).toContain("Book 5, Who Are We?: Making it come true (page 118)");
    expect(said(html)).not.toMatch(NOT_A_PLANTING_DAY);
    expect(render(guest, docs)).toBe("");
    expect(render(household(docs.circle.households[0].id), docs)).toBe("");
    expect(render(partner, docsWithEmails())).toBe("");
  });
  it("lets a design with nobody bringing anything call it off, after asking", () => {
    const docs = landDocs();
    docs.circle.claims = [];
    const html = render(partner, docs);
    expect(html).toContain('data-planting-call="called"');
    expect(html).toContain("Call it off");
    expect(html).toContain("Open who we ask");
    expect(html).not.toContain(PLANTING_CALL.holds);
    expect(callOffBlocked(viewFor(docs, partner).circle.claims)).toBe(false);
    const off = applyStep(docs, { step: "plan.plantingDay", on: false }, { role: "partner", seat: "a", guestId: "p" }, { now: "2026-11-25T10:00:00.000Z", id: () => "x0000001" });
    expect(off.docs.plan.plantingDay).toBeUndefined();
  });
  it("refuses kindly to call it off while people are bringing plants", () => {
    const docs = landDocs();
    expect(docs.circle.claims.length).toBeGreaterThan(0);
    const html = render(partner, docs);
    // while it is held there is no yes that goes nowhere: it says why, and opens the circle where each choice can be let go
    expect(html).not.toContain("Call it off");
    expect(html).toContain(PLANTING_CALL.holds);
    expect(html).toContain(PLANTING_CALL.toCircle);
    expect(html).toMatch(/href="[^"]*\/circle"/);
    expect(callOffBlocked(viewFor(docs, partner).circle.claims)).toBe(true);
    expect(() => applyStep(docs, { step: "plan.plantingDay", on: false }, { role: "partner", seat: "a", guestId: "p" }, { now: "2026-11-25T10:00:00.000Z", id: () => "x0000001" })).toThrow(/has-claims/);
    expect(said(html)).not.toMatch(NOT_A_PLANTING_DAY);
  });
  it("is something a wedding can never do", () => {
    expect(() => applyStep(docsWithEmails(), { step: "plan.plantingDay", on: true }, { role: "partner", seat: "a", guestId: "p" }, { now: "2026-11-25T10:00:00.000Z", id: () => "x0000001" })).toThrow(/bad/);
  });
});
