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
  handsFor,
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
import { PANELS } from "../../shared/wedding/canon";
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
    // a household that has chosen a plant is told where to stand, on the day and not at dawn
    const mineClaim = docs.circle.claims.find((c) => c.householdId === h1.id && !c.pending)!;
    const held = draw(household(h1.id), at("circle", mineClaim.itemId), "circle", docs);
    expect(held).toContain("On the day you will stand on spot");
    expect(held).not.toContain("At dawn");
    expect(draw(household(h1.id), at("circle", mineClaim.itemId), "circle", docs.plan.kind === "land" ? { ...docs, plan: { ...docs.plan, kind: "wedding" } } : docs)).toContain("At dawn you will stand on spot");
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
  it("gives the words the screens always used", () => {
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
    expect(w.reader.whoLine(["a", "b"])).toBe("Sarah and John take turns reading the speech. Sarah and John crown each other.");
  });
  it("draws the wedding's circle with its wedding words", () => {
    const docs = docsWithEmails();
    const html = draw(partner, at("circle"), "circle", docs);
    expect(html).toContain("The gifts, by where they stand");
    expect(html).toContain("The visiting");
    expect(draw(household(docs.circle.households[0].id), at("invitation"), "invitation", docs)).toContain(INVITE.married);
  });
});

describe("the seed held between the lips", () => {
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
      expect(a).toContain("a seed is held between the lips before it is planted");
      expect(a).toContain("or hold it in your closed hand");
      expect(a).toContain("the plant comes to know the one who plants it");
      expect(a).toContain("Book 1, What she said about the dachniks");
      expect(a).toContain("Book 2, The Space of Love. Book 4, Co-Creation: The Space of Love");
      expect(b).toContain('data-seed-line="root"');
      expect(c).not.toContain("data-seed-line");
      expect(c).not.toContain("between the lips");
      // a gift that is not a plant never carries it
      const work = docs.plan.items.find((i) => i.role === "work")!;
      expect(draw(guest, at("circle", work.id), "circle", docs)).not.toContain("between the lips");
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
    // with a line from its canon panel, and where it comes from
    expect(on).toContain("The books tell the end of the wedding day in two ways.");
    expect(on).toContain(PANELS["first-night"].paraphrase[0].slice(0, 60));
    expect(on).toContain("Book 6, The Book of Kin: A union of two, a wedding");
  });
  it("is offered in a planting day's own words, from the first telling", () => {
    const html = draw(partner, at("circle"), "circle", withTeaching(landDocs()));
    expect(html).toContain(FIRST_NIGHT.title);
    expect(html).toContain("raise a simple shelter on the new land before evening");
    expect(html).toContain("Book 6, The Book of Kin: A union of two");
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
    expect(page).toContain("raise a simple shelter on the new land before evening");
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
    expect(on).toContain("Book 8 part 2, Rites of Love (the chapter on the birth)");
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
  it("adds the books' note at six weeks, for a house that has not been told", () => {
    const six = visitingNotice(wedding, "2027-03-13", false, now);
    expect(six?.weeks).toBe("6 weeks to go");
    expect(six?.note).toContain("visit every house six weeks before the day");
    expect(six?.note).toContain("Book 8 part 2, Rites of Love");
    expect(visitingNotice(wedding, "2027-03-14", false, now)?.note).toBeUndefined();
    expect(visitingNotice(wedding, "2027-03-13", true, now)?.note).toBeUndefined();
    const landNote = visitingNotice(land, "2027-03-13", false, now)?.note ?? "";
    expect(landNote).toContain("the people visit every house six weeks before the day");
    expect(landNote).not.toMatch(NOT_A_PLANTING_DAY);
  });
  it("shows on each household card, for a wedding and for a planting day", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(now);
    for (const docs of [docsWithEmails(), landDocs()]) {
      docs.day.date = "2027-03-13";
      const html = draw(partner, at("visiting"), "visiting", docs);
      expect(count(html, "data-weeks")).toBe(docs.circle.households.length);
      expect(count(html, "6 weeks to go")).toBe(docs.circle.households.length);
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
    expect(html).toContain("Book 3, Put your vision of happiness into practice");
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
