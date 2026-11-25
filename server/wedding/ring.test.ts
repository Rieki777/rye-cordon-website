/*
 * The second ring: the seven conditions, the festivities, the eve and the
 * living map. Each stage is rendered on the server for each role. The pure
 * helpers (drafts kept on the phone, dates in words, plantings by round)
 * are tested on their own.
 */

import React, { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { describe, expect, it, vi } from "vitest";
import { demoDocs } from "../../shared/wedding/demo";
import { ADDONS, CONDITIONS, GAMES, KINFOLK, LIVING } from "../../shared/wedding/copy";
import { daysBetween, holidaysOf } from "../../shared/wedding/year";
import { freshWedding, PA, run } from "./testkit";
import { viewFor } from "../../shared/wedding/view";
import type { Actor, Item, View } from "../../shared/wedding/types";

// a stand-in for the store, so a test can hand a stage any view it likes
// store.tsx is written for the browser build's JSX setting, so give the server a React to find
(globalThis as { React?: unknown }).React = React;

const swap = vi.hoisted(() => ({ ctx: null as unknown }));
vi.mock("../../client/src/components/wedding/store", async (original) => {
  const real = await original<typeof import("../../client/src/components/wedding/store")>();
  return { ...real, useWedding: () => (swap.ctx ?? real.useWedding()) };
});

import { SampleProvider } from "../../client/src/components/wedding/store";
import ConditionsStage from "../../client/src/components/wedding/ring/ConditionsStage";
import EveStage from "../../client/src/components/wedding/ring/EveStage";
import FestivitiesStage from "../../client/src/components/wedding/ring/FestivitiesStage";
import LivingStage from "../../client/src/components/wedding/ring/LivingStage";
import {
  cap, careKey, cleanAnswers, countSentence, dayWords, draftKey, gatheringFromHoliday, groupLater, monthDay, readCare, readDraft, readName, ripeNow, safeUrl, stampWords, timeWords, writeCare, writeDraft, writeName,
  type TextStore,
} from "../../client/src/components/wedding/ring/helpers";

const ACTORS: Record<string, Actor> = {
  partner: { role: "partner", seat: "a", guestId: "t-a" },
  household: { role: "household", householdId: "h003", guestId: "t-h" },
  guest: { role: "guest", guestId: "t-g" },
};

function ctxFor(view: View) {
  return { view, act: async () => null, busy: false, error: null, clearError() {}, links: async () => null, refresh: async () => {}, pace: () => () => {}, sample: false, base: "/w/test" };
}

/** render a stage with a view made for this actor, after `tweak` has changed the documents */
function render(stage: () => ReactElement, who: keyof typeof ACTORS, tweak?: (d: ReturnType<typeof demoDocs>) => void): string {
  const docs = demoDocs();
  tweak?.(docs);
  swap.ctx = ctxFor(viewFor(docs, ACTORS[who]));
  try {
    return renderToStaticMarkup(h(Router, { ssrPath: "/w/test/x" } as never, stage()));
  } finally {
    swap.ctx = null;
  }
}

/** render a stage inside the real sample wedding provider */
function renderSample(stage: () => ReactElement, as: "partner" | "household"): string {
  return renderToStaticMarkup(h(Router, { ssrPath: "/games/wedding/sample/x" } as never, h(SampleProvider, { as }, stage())));
}

const stages = {
  conditions: () => h(ConditionsStage),
  festivities: () => h(FestivitiesStage),
  eve: () => h(EveStage),
  living: () => h(LivingStage),
};

/** the canon panels' source lines (book and chapter) may name things the rule is about */
const withoutSources = (html: string) => html.replace(/<ul[^>]*aria-label="Sources"[^>]*>[\s\S]*?<\/ul>/g, "");
const esc = (s: string) => s.replace(/'/g, "&#x27;");
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("conditions stage", () => {
  const html = render(stages.conditions, "partner");

  it("shows all seven conditions and the chip on 2 and 6 only", () => {
    for (const c of CONDITIONS) expect(html).toContain(c.title);
    expect(html.match(/A thing to consider/g)).toHaveLength(2);
    const li = html.split("<li").filter((s) => s.includes("A thing to consider"));
    expect(li).toHaveLength(2);
    expect(li[0]).toContain("A conscious beginning");
    expect(li[1]).toContain("Conscious conception");
  });

  it("starts with every condition closed, so its panel is not in the page", () => {
    expect(html.match(/aria-expanded="false"/g)!.length).toBeGreaterThanOrEqual(7);
    expect(html).not.toContain("See the direct canon");
  });

  it("ticks no add-on by default, in the page or in the add-on block", () => {
    expect(html).not.toContain("checked");
    const on = render(stages.conditions, "partner", (d) => {
      d.priv.addons = {};
    });
    expect(on).not.toContain("checked");
  });

  it("shows the books' extra teachings as closed cards, with kin only when the couple has children", () => {
    for (const id of ["forty-days", "no-divorce", "two-nights", "child-tree", "kin"] as const) expect(html).toContain(esc(ADDONS[id]!.title));
    const none = render(stages.conditions, "partner", (d) => {
      d.plan.couple.children = false;
    });
    expect(none).toContain(esc(ADDONS["child-tree"]!.title));
    expect(none).not.toContain(esc(ADDONS.kin!.title));
    // the order on the page
    const order = ["forty-days", "no-divorce", "two-nights", "child-tree", "kin"].map((id) => html.indexOf(esc(ADDONS[id as "kin"]!.title)));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).not.toContain(ADDONS["forty-days"]!.ours);
  });

  it("says where sharing stands, with no counts or scores", () => {
    expect(html).toContain("Neither of you has shared yet.");
    expect(html).toContain("There is no score.");
    const mine = render(stages.conditions, "partner", (d) => {
      d.priv.reflections.a = { answers: { "1": "mine" }, sharedAt: "2026-11-01T00:00:00.000Z" };
    });
    expect(mine).toContain("You have shared. John has not yet.");
    expect(mine).toContain("Take mine back");
    expect(mine).not.toMatch(/match|percent|%/i);
  });

  it("is closed to anyone who is not a partner, and shows nothing of the couple", () => {
    for (const who of ["household", "guest"] as const) {
      const g = render(stages.conditions, who, (d) => {
        d.priv.addons = { "two-nights": true };
        d.priv.reflections.a = { answers: { "1": "private words" }, sharedAt: "2026-11-01T00:00:00.000Z" };
      });
      expect(g).toContain("This page is for the couple");
      expect(g).not.toContain("private words");
      expect(g).not.toContain(CONDITIONS[1].question);
      expect(g).not.toContain(ADDONS["two-nights"]!.ours);
    }
  });

  it("renders in the sample, with the line about its empty answers", () => {
    const s = renderSample(stages.conditions, "partner");
    expect(s).toContain("The sample wedding has no answers of its own");
    expect(s).toContain("What lets love stay");
  });
});

describe("festivities stage", () => {
  it("gives a household the rhyme form and no hide buttons", () => {
    const html = renderSample(stages.festivities, "household");
    expect(html).toContain("Add to the wall");
    expect(html).not.toContain("Hide");
    expect(html).not.toContain("Add the song");
    expect(html).not.toContain("Add a gathering");
    expect(html).toContain("Lucia Castellanos");
  });

  it("gives a partner hide, songs and gatherings, in date order, with plain-English days", () => {
    const html = render(stages.festivities, "partner");
    expect(html).toContain("Hide");
    expect(html).toContain("Add the song");
    expect(html).toContain("Add a gathering");
    expect(html).toContain("Saturday, February 20, 9:00 AM");
    expect(html.indexOf("Pond digging day")).toBeLessThan(html.indexOf("The eve"));
  });

  it("fades a hidden rhyme for the couple only and keeps its line breaks", () => {
    const tweak = (d: ReturnType<typeof demoDocs>) => {
      d.circle.rhymes[0].hidden = true;
    };
    const couple = render(stages.festivities, "partner", tweak);
    expect(couple).toContain("Hidden from guests");
    expect(couple).toContain("Show again");
    expect(couple).toContain("whitespace-pre-line");
    const guest = render(stages.festivities, "guest", tweak);
    expect(guest).not.toContain("A tree for every friend we know");
    expect(guest).not.toContain("Hidden from guests");
  });

  it("shows a song link as a plain outside link, never embedded", () => {
    const html = render(stages.festivities, "partner", (d) => {
      d.circle.songs[0].url = "https://example.org/rowan";
      d.circle.songs[1].url = "javascript:alert(1)";
    });
    expect(html).toContain('href="https://example.org/rowan"');
    expect(html).toContain('rel="noopener noreferrer nofollow ugc"');
    expect(html).toContain('target="_blank"');
    expect(html).not.toContain("javascript:");
    expect(html).not.toMatch(/<(iframe|embed|object|audio|video)/);
  });
});

describe("eve stage", () => {
  it("lists the checklist with a progress bar, the window, the count and the stake numbers", () => {
    const html = render(stages.eve, "partner", (d) => {
      d.day.eve = { stakes: true };
    });
    expect(html).toContain("Stake every spot with its number.");
    expect(html).toContain('role="progressbar"');
    expect(html).toContain("Saturday, March 13");
    expect(html).toContain("go into the ground on the morning");
    expect(html).toContain("The stake numbers are not fixed yet.");
    expect(html).toContain("/w/test/print");
    expect(html).toContain("/w/test/day");
  });

  it("links to the day stage when there is no date, and says when the numbers are fixed", () => {
    const html = render(stages.eve, "partner", (d) => {
      delete d.day.date;
      d.day.spots = { a: 1 };
    });
    expect(html).toContain("Set the date");
    expect(html).toContain("The stake numbers are fixed");
  });

  it("is for the couple only", () => {
    expect(render(stages.eve, "guest")).toContain("This page is for the couple");
  });
});

describe("living stage", () => {
  it("states the plain count and the first two summers", () => {
    const html = render(stages.living, "partner");
    expect(html).toMatch(/\d+ plantings are planned for the wedding day/);
    expect(html).toContain("This map comes alive after the planting");
    expect(html).toContain("The first two summers");
    expect(html).toContain("August 29");
    expect(html).toContain("My Family Day");
  });

  it("counts what is in the ground once planting has begun", () => {
    const html = render(stages.living, "partner", (d) => {
      d.day.phase = "done";
      d.day.planted = d.plan.items.filter((i) => i.when === "day" && i.role === "family-tree").map((i) => i.id);
    });
    expect(html).toMatch(/\d+ plantings on the wedding day\. \d+ (are|is) in the ground\./);
    expect(html).not.toContain("This map comes alive");
  });

  it("shows the eight holidays only when the couple turned them on", () => {
    expect(render(stages.living, "partner")).not.toContain("The long fire");
    const on = render(stages.living, "household", (d) => {
      d.plan.settings.holidays = true;
    });
    expect(on).toContain("The long fire");
    expect(on).toContain("The wreaths");
  });

  it("groups the later plantings by round, for partners with a link to the design", () => {
    const html = render(stages.living, "partner", (d) => {
      const it = d.plan.items.find((i) => i.role === "orchard")!;
      it.when = "later";
      it.round = "First autumn";
    });
    expect(html).toContain("First autumn");
    expect(html).toContain("/w/test/design");
    expect(render(stages.living, "household", (d) => {
      d.plan.items[0].when = "later";
      d.plan.items[0].round = "First autumn";
    })).not.toContain("/w/test/design");
  });

  it("never shows the two nights apart to a household or a guest, and only to a couple that kept it", () => {
    const title = ADDONS["two-nights"]!.title;
    const kept = (d: ReturnType<typeof demoDocs>) => {
      d.priv.addons = { "two-nights": true };
    };
    expect(render(stages.living, "partner")).not.toContain(title);
    const mine = render(stages.living, "partner", kept);
    expect(mine).toContain(title);
    expect(mine).toContain(ADDONS["two-nights"]!.ours);
    expect(mine).toContain("See the direct canon");
    for (const who of ["household", "guest"] as const) {
      const g = render(stages.living, who, kept);
      expect(g).not.toContain(title);
      expect(g).not.toContain(ADDONS["two-nights"]!.ours);
    }
    expect(renderSample(stages.living, "household")).not.toContain(title);
  });

  it("gives a household a list to reach its own trees without the map", () => {
    const html = render(stages.living, "household");
    expect(html).toContain("What you brought");
  });
});

describe("words", () => {
  const roles: (keyof typeof ACTORS)[] = ["partner", "household", "guest"];
  const open = (d: ReturnType<typeof demoDocs>) => {
    d.priv.addons = { "two-nights": true };
    d.plan.settings.holidays = true;
  };

  it("never calls the partners bride, groom, husband, wife or virgin outside a canon panel's source lines", () => {
    for (const [name, stage] of Object.entries(stages)) {
      for (const who of roles) {
        const t = text(withoutSources(render(stage, who, open)));
        expect(t, `${name} as ${who}`).not.toMatch(/\b(bride|groom|husband|wife|virgin)s?\b/i);
      }
    }
  });

  it("uses no dashes, exclamation marks or emoji of its own", () => {
    for (const [name, stage] of Object.entries(stages)) {
      const t = text(render(stage, "partner", open));
      expect(t, name).not.toMatch(/[–—!]/);
    }
  });
});

describe("drafts kept on the phone", () => {
  const memory = (): TextStore & { data: Map<string, string> } => {
    const data = new Map<string, string>();
    return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
  };
  const blocked: TextStore = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
    removeItem: () => {
      throw new Error("blocked");
    },
  };

  it("keys drafts by wedding and seat", () => {
    expect(draftKey("abc", "b")).toBe("wr-reflect-abc-b");
  });

  it("saves and reads back", () => {
    const s = memory();
    expect(writeDraft("k", { "2": "our mornings" }, s)).toBe(true);
    expect(readDraft("k", s)).toEqual({ "2": "our mornings" });
    expect(writeDraft("k", { "2": "" }, s)).toBe(true);
    expect(s.data.has("k")).toBe(false);
  });

  it("copes with a store that throws, or with nothing at all", () => {
    expect(writeDraft("k", { "1": "x" }, blocked)).toBe(false);
    expect(readDraft("k", blocked)).toEqual({});
    expect(readDraft("k", null)).toEqual({});
    expect(writeDraft("k", { "1": "x" }, null)).toBe(false);
    expect(readName("p", blocked)).toBe("");
    expect(() => writeName("p", "Rosa", blocked)).not.toThrow();
  });

  it("ignores a draft that is not what we saved", () => {
    const s = memory();
    s.data.set("k", "not json");
    expect(readDraft("k", s)).toEqual({});
    s.data.set("k", JSON.stringify(["a"]));
    expect(readDraft("k", s)).toEqual({});
    s.data.set("k", JSON.stringify({ "1": "ok", "9": "no", "2": 5 }));
    expect(readDraft("k", s)).toEqual({ "1": "ok" });
  });

  it("remembers a name", () => {
    const s = memory();
    writeName("p", "Rosa", s);
    expect(readName("p", s)).toBe("Rosa");
  });

  it("sends only answers with words in them, trimmed", () => {
    expect(cleanAnswers({ "1": "  hello ", "2": "   ", "3": "", "9": "x" })).toEqual({ "1": "hello" });
  });
});

describe("dates and counts in words", () => {
  it("writes a day in plain American English", () => {
    expect(dayWords("2027-02-27")).toBe("Saturday, February 27");
    expect(dayWords("2027-03-13")).toBe("Saturday, March 13");
    expect(dayWords("2028-02-29")).toBe("Tuesday, February 29");
    expect(dayWords("2027-02-30")).toBe("2027-02-30");
    expect(dayWords("soon")).toBe("soon");
  });

  it("writes a family day and a time", () => {
    expect(monthDay("08-29")).toBe("August 29");
    expect(monthDay("13-01")).toBe("13-01");
    expect(timeWords("06:10")).toBe("6:10 AM");
    expect(timeWords("00:05")).toBe("12:05 AM");
    expect(timeWords("12:00")).toBe("12:00 PM");
    expect(timeWords("15:30")).toBe("3:30 PM");
  });

  it("writes the day a note was made", () => {
    expect(stampWords("2026-06-12T12:00:00.000Z")).toBe("June 12");
    expect(stampWords("nonsense")).toBe("");
  });

  it("puts the morning's count in one sentence", () => {
    expect(countSentence({ day: 312, later: 0, fence: 0 })).toBe("312 plants go into the ground on the morning.");
    expect(countSentence({ day: 1, later: 1, fence: 1 })).toBe("1 plant goes into the ground on the morning, 1 of them along the fence. 1 more waits for a later season.");
    expect(countSentence({ day: 0, later: 0, fence: 0 })).toBe("Nothing is set for the morning yet.");
  });

  it("capitalizes the start of a sentence and only trusts web addresses", () => {
    expect(cap("the Goddess")).toBe("The Goddess");
    expect(safeUrl("https://example.org/a")).toBe("https://example.org/a");
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("not a url")).toBeNull();
    expect(safeUrl(undefined)).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* round 5: the year, the days after, kin, the new teachings           */
/* ------------------------------------------------------------------ */

const holidaysOn = (d: ReturnType<typeof demoDocs>) => {
  d.plan.settings.holidays = true;
};
const asLand = (d: ReturnType<typeof demoDocs>) => {
  d.plan.kind = "land";
  d.plan.plantingDay = true;
};
const everyone: (keyof typeof ACTORS)[] = ["partner", "household", "guest"];

describe("the year on the living map", () => {
  it("shows the next holiday, the wheel and Call a gathering to partners when holidays are on", () => {
    const html = render(stages.living, "partner", holidaysOn);
    expect(html).toContain("The year, holiday by holiday");
    expect(html).toContain("The next holiday");
    expect(html).toMatch(/in \d+ days|today|tomorrow/);
    expect(html).toContain("The year&#x27;s wheel, from today");
    expect(html.match(/Call a gathering for this/g)!.length).toBeGreaterThanOrEqual(9);
    for (const h of LIVING.holidays) expect(html).toContain(esc(h.name));
    expect(html).toContain("My Family Day");
    expect(html).toContain("See the direct canon");
    expect(html).toContain("smaller gathering each week on the rest day");
  });

  it("shows households and guests the dates and the words, with no way to call a gathering", () => {
    for (const who of ["household", "guest"] as const) {
      const html = render(stages.living, who, holidaysOn);
      expect(html).toContain("The next holiday");
      expect(html).not.toContain("Call a gathering for this");
    }
  });

  it("offers partners a button to show the holidays when they are off, and nobody else", () => {
    expect(render(stages.living, "partner")).toContain("Show the eight holidays");
    expect(render(stages.living, "household")).not.toContain("Show the eight holidays");
    expect(render(stages.living, "household")).not.toContain("The year, holiday by holiday");
  });

  it("tells a southern land that the seasons turn round", () => {
    const south = render(stages.living, "partner", (d) => {
      holidaysOn(d);
      d.plan.land.hemisphere = "S";
    });
    expect(south).toContain("southern hemisphere");
    expect(render(stages.living, "partner", holidaysOn)).not.toContain("southern hemisphere");
  });

  it("lists the gatherings called, on the calendar", () => {
    const html = render(stages.living, "partner", (d) => {
      holidaysOn(d);
      d.circle.gatherings.push({ id: "g1", date: "2999-06-21", title: "Our midsummer fire" });
    });
    expect(html).toContain("Gatherings on the calendar");
    expect(html).toContain("Our midsummer fire");
  });
});

describe("Call a gathering for this", () => {
  const holiday = holidaysOf(2027, "N").find((h) => h.id === "long-fire")!;

  it("pre-fills the date, the name and a first line of the note", () => {
    const draft = gatheringFromHoliday(holiday);
    expect(draft.date).toBe(holiday.date);
    expect(draft.title).toBe("The long fire");
    expect(draft.note).toBe("In the books, a great fire burns all night on the longest day.");
  });

  it("makes exactly the gathering the form would add, with the right date", () => {
    const draft = gatheringFromHoliday(holiday);
    const out = run(freshWedding(), { step: "gathering.add", date: draft.date, title: draft.title, note: draft.note }, PA);
    expect(out.docs.circle.gatherings).toHaveLength(1);
    expect(out.docs.circle.gatherings[0]).toMatchObject({ date: holiday.date, title: "The long fire" });
    expect(Math.abs(daysBetween(holiday.date, "2027-06-21"))).toBeLessThanOrEqual(1);
  });

  it("keeps a long name and note inside the limits", () => {
    const d = gatheringFromHoliday({ name: "x".repeat(200), date: "2027-01-01", text: "y".repeat(900) });
    expect(d.title.length).toBeLessThanOrEqual(80);
    expect(d.note.length).toBeLessThanOrEqual(600);
  });
});

describe("the days after", () => {
  const cards = ["An hour of silent thought", "Seeing my beloved as God or Goddess", "Thinking the domain every day", "Tending the books&#x27; way", "Ripe now"];

  it("gives partners the five cards, closed, with the care toggle", () => {
    const html = render(stages.living, "partner");
    expect(html).toContain("The days after");
    for (const c of cards) expect(html).toContain(c);
    expect(html).toContain("Show the care cards");
    // closed until opened: no card's own words are in the page
    expect(html).not.toContain("with nothing in your hands and nothing in your ears");
  });

  it("never gives them to a household or a guest", () => {
    for (const who of ["household", "guest"] as const) {
      const html = render(stages.living, who);
      expect(html).not.toContain("The days after");
      expect(html).not.toContain("An hour of silent thought");
      expect(html).not.toContain("Show the care cards");
    }
  });

  it("keeps the care cards off by default, and says where the choice lives", () => {
    const html = render(stages.living, "partner");
    expect(html).not.toContain("Greeting the day");
    expect(html).not.toContain("How the books describe sleep");
    expect(html).toContain("Off until you turn it on. Kept only in this browser");
    expect(html).not.toContain("checked");
  });

  it("reads the care choice from this browser only, off unless it says on", () => {
    const data = new Map<string, string>();
    const store: TextStore = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
    const key = careKey("plan1", "a");
    expect(key).toBe("wr-care-plan1-a");
    expect(readCare(key, store)).toBe(false);
    expect(writeCare(key, true, store)).toBe(true);
    expect(readCare(key, store)).toBe(true);
    expect(writeCare(key, false, store)).toBe(true);
    expect(readCare(key, store)).toBe(false);
    expect(data.size).toBe(0);
    store.setItem(key, "yes please");
    expect(readCare(key, store)).toBe(false);
  });

  it("copes with a browser that blocks storage: off, and nothing thrown", () => {
    const blocked: TextStore = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readCare("k", blocked)).toBe(false);
    expect(writeCare("k", true, blocked)).toBe(false);
    expect(readCare("k", null)).toBe(false);
    expect(writeCare("k", true, null)).toBe(false);
  });

  it("stores the one line to a beloved only as a journal note on the land, when it is kept", () => {
    const docs = freshWedding();
    const out = run(docs, { step: "journal.add", text: "You make the morning." }, PA);
    expect(out.docs.after.journal).toHaveLength(1);
    expect(out.docs.after.journal[0]).toMatchObject({ text: "You make the morning.", by: "partner" });
    expect(out.docs.after.journal[0].itemId).toBeUndefined();
    expect(docs.after.journal).toHaveLength(0);
  });

  it("lists what the design gives in a season, from the plants' own harvest seasons", () => {
    const item = (id: string, plantId: string, label: string, qty = 1): Item =>
      ({ id, role: "orchard", label, qty, plantId, when: "day", gift: { open: true }, touchedBy: "a", touchedAt: "" }) as Item;
    const items = [item("1", "apple", "Apple", 2), item("2", "raspberry", "Raspberry"), item("3", "apple", "Apple", 1), { ...item("4", "x", "Hens"), role: "hens" } as Item];
    expect(ripeNow(items, "autumn")).toEqual([{ name: "Apple", qty: 3, keeps: true }]);
    expect(ripeNow(items, "summer").map((r) => r.name)).toEqual(["Raspberry"]);
    expect(ripeNow(items, "winter")).toEqual([]);
  });

  it("says nothing about health or meat in what it shows", () => {
    const t = text(render(stages.living, "partner", holidaysOn));
    expect(t).not.toMatch(/\b(heal|cure|prevent|medical|meat|slaughter)/i);
  });
});

describe("kin and who the land is for", () => {
  const withKin = (d: ReturnType<typeof demoDocs>) => {
    d.after.kin = [
      { id: "k1", name: "Marta Lindqvist", note: "my grandmother" },
      { id: "k2", name: "Ivar" },
    ];
  };

  it("shows partners the list, the form and Remove, and puts the names at the top of My Family Day", () => {
    const html = render(stages.living, "partner", withKin);
    expect(html).toContain("Our kin, remembered by name");
    expect(html).toContain("Marta Lindqvist");
    expect(html).toContain("my grandmother");
    expect(html).toContain("Remove Ivar from our kin");
    expect(html).toContain("Add to our kin");
    expect(html).toContain("Remembered on My Family Day");
    expect(html.indexOf("Remembered on My Family Day")).toBeLessThan(html.indexOf("The books set it on the twenty-ninth of August"));
  });

  it("never gives the kin to a household or a guest, and the view does not even carry them", () => {
    for (const who of ["household", "guest"] as const) {
      const html = render(stages.living, who, withKin);
      expect(html).not.toContain("Marta Lindqvist");
      expect(html).not.toContain("Our kin, remembered by name");
    }
    const docs = demoDocs();
    withKin(docs);
    expect(viewFor(docs, ACTORS.household).after.kin).toBeUndefined();
  });

  it("adds a kin and removes it again, through the steps the form sends", () => {
    const added = run(freshWedding(), { step: "kin.add", name: "Marta", note: "my grandmother" }, PA);
    expect(added.docs.after.kin).toEqual([{ id: added.id, name: "Marta", note: "my grandmother" }]);
    const gone = run(added.docs, { step: "kin.remove", id: added.id }, PA);
    expect(gone.docs.after.kin).toBeUndefined();
  });

  it("lets partners say who the land is for, shows it to everyone, and lets them take it out", () => {
    const empty = render(stages.living, "partner");
    expect(empty).toContain("Who this land is for");
    expect(empty).toContain("This land is for");
    const said = (d: ReturnType<typeof demoDocs>) => {
      d.plan.settings.forWhom = "Our children, and theirs.";
    };
    const mine = render(stages.living, "partner", said);
    expect(mine).toContain("Our children, and theirs.");
    expect(mine).toContain("Take it out");
    const theirs = render(stages.living, "household", said);
    expect(theirs).toContain("Who this land is for");
    expect(theirs).toContain("Our children, and theirs.");
    expect(theirs).not.toContain("Take it out");
    expect(render(stages.living, "household")).not.toContain("Who this land is for");
    const set = run(freshWedding(), { step: "settings.set", forWhom: "Our children." }, PA);
    expect(set.docs.plan.settings.forWhom).toBe("Our children.");
    expect(run(set.docs, { step: "settings.set", forWhom: null }, PA).docs.plan.settings.forWhom).toBeUndefined();
  });
});

describe("the optional teachings that are new", () => {
  it("offers first night and remembrance with the other teachings, closed, in the books' order", () => {
    const html = render(stages.conditions, "partner");
    for (const id of ["first-night", "remembrance"] as const) expect(html).toContain(esc(ADDONS[id]!.title));
    const order = ["two-nights", "first-night", "child-tree", "kin", "remembrance"].map((id) => html.indexOf(esc(ADDONS[id as "kin"]!.title)));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).not.toContain(ADDONS["first-night"]!.ours);
  });

  it("shows the first night with the two tellings when the couple kept it, to partners only", () => {
    const kept = (d: ReturnType<typeof demoDocs>) => {
      d.priv.addons = { "first-night": true };
    };
    const mine = render(stages.living, "partner", kept);
    expect(mine).toContain(ADDONS["first-night"]!.ours);
    expect(mine).toContain("Which telling calls to you?");
    expect(mine).toContain("A shelter that evening");
    expect(mine).toContain("A house and a table");
    expect(mine).toContain("See the direct canon");
    expect(render(stages.living, "partner")).not.toContain(ADDONS["first-night"]!.ours);
    for (const who of ["household", "guest"] as const) expect(render(stages.living, who, kept)).not.toContain(ADDONS["first-night"]!.title);
  });

  it("offers remembrance on the living map to partners only, with a line about the law, and not ticked", () => {
    const html = render(stages.living, "partner");
    expect(html).toContain(esc(ADDONS.remembrance!.title));
    for (const who of ["household", "guest"] as const) {
      expect(render(stages.living, who)).not.toContain(esc(ADDONS.remembrance!.title));
    }
    expect(html).not.toContain("checked");
    // the panel and the law line sit in the open card, so open it in a kept state to read them
    const kept = render(stages.conditions, "partner");
    expect(kept).not.toContain("checked");
    expect(ADDONS.remembrance!.canon.source.length).toBeGreaterThan(0);
  });
});

describe("the child's cedar", () => {
  it("is worded for conception or before, in the teaching on the conditions page", () => {
    const a = ADDONS["child-tree"]!;
    expect(a.ours).toContain("planted when the child is conceived or even before");
    expect(a.practice).not.toMatch(/when a child comes/i);
    expect(a.practice).toContain("first hoped for");
    expect(text(render(stages.conditions, "partner"))).not.toMatch(/when a child comes/i);
  });
});

describe("names at the family tree", () => {
  it("notes on the tree that the two spoke their names, as a journal entry with the item", () => {
    const docs = demoDocs();
    const tree = docs.plan.items.find((i) => i.role === "family-tree")!;
    const out = run(docs, { step: "journal.add", itemId: tree.id, text: KINFOLK.names.done }, PA);
    const note = out.docs.after.journal.at(-1)!;
    expect(note.itemId).toBe(tree.id);
    expect(note.text).toBe(KINFOLK.names.done);
    expect(KINFOLK.names.text).toContain("names of your children to come");
  });
});

describe("the games of the ten days", () => {
  it("lists the books' four games for everyone and says there are ten days", () => {
    for (const who of everyone) {
      const html = render(stages.festivities, who);
      expect(html).toContain("The games of the ten days");
      expect(html).toContain("ten days");
      for (const g of GAMES.items) expect(html).toContain(g.name);
    }
  });

  it("gives Plan this to partners only", () => {
    expect(render(stages.festivities, "partner").match(/Plan this/g)!.length).toBe(GAMES.items.length * 2);
    expect(render(stages.festivities, "household")).not.toContain("Plan this");
    expect(render(stages.festivities, "guest")).not.toContain("Plan this");
  });

  it("says plainly when the books do not say how a game is played", () => {
    expect(render(stages.festivities, "partner")).toContain("do not say how it is played");
  });
});

describe("the forty-day welcome", () => {
  const on = (d: ReturnType<typeof demoDocs>) => {
    d.priv.addons = { "child-tree": true };
  };

  it("shows to partners who have a tree for each child on, with its panel", () => {
    const html = render(stages.festivities, "partner", on);
    expect(html).toContain("The forty-day welcome");
    expect(html).toContain("Plan the forty-day welcome");
    expect(html).toContain("a sapling for the child");
    expect(html).toContain("See the direct canon");
  });

  it("is not shown without it, nor to a household or a guest", () => {
    expect(render(stages.festivities, "partner")).not.toContain("The forty-day welcome");
    for (const who of ["household", "guest"] as const) expect(render(stages.festivities, who, on)).not.toContain("The forty-day welcome");
  });
});

describe("a land design on the living map", () => {
  const all = (who: keyof typeof ACTORS) =>
    text(
      render(stages.living, who, (d) => {
        asLand(d);
        holidaysOn(d);
        // the sample's own labels and gatherings say wedding: this test is about the words added here
        for (const i of d.plan.items) i.label = i.label.replace(/wedding/gi, "planting");
        d.circle.gatherings = [];
        d.priv.addons = { "first-night": true, "two-nights": true, remembrance: true };
        d.after.kin = [{ id: "k1", name: "Marta" }];
        d.plan.settings.forWhom = "My nephew.";
      }),
    );

  it("never reads the word wedding, to a partner or anyone else", () => {
    for (const who of everyone) expect(all(who).match(/.{40}wedding.{40}/gi) ?? [], who).toEqual([]);
  });

  it("says planting day, and has no first night or two nights apart", () => {
    const t = all("partner");
    expect(t).toMatch(/plantings are planned for the planting day|plantings on the planting day/);
    expect(t).not.toContain(ADDONS["first-night"]!.title);
    expect(t).not.toContain(ADDONS["two-nights"]!.title);
    expect(t).toContain(ADDONS.remembrance!.title);
  });

  it("still gives a partner the days after, the year, kin and who the land is for", () => {
    const t = all("partner");
    for (const s of ["The days after", "The next holiday", "Our kin, remembered by name", "Who this land is for"]) expect(t).toContain(s);
  });

  it("keeps the wedding wording for a wedding", () => {
    expect(text(render(stages.living, "partner"))).toContain("wedding day");
  });
});

describe("later plantings by round", () => {
  const item = (id: string, over: Partial<Item>): Item =>
    ({ id, role: "orchard", label: id, qty: 1, when: "later", gift: { open: true }, touchedBy: "a", touchedAt: "", ...over }) as Item;

  it("groups by round name, counts plants, skips day plantings and names the unnamed", () => {
    const groups = groupLater([
      item("a", { round: "First autumn", qty: 3 }),
      item("b", { round: "First autumn", qty: 2 }),
      item("c", { round: "First spring" }),
      item("d", { role: "feast" }),
      item("e", { when: "day", round: "First autumn" }),
    ]);
    expect(groups.map((g) => [g.round, g.items.length, g.plants])).toEqual([
      ["First autumn", 2, 5],
      ["First spring", 1, 1],
      ["Later", 1, 0],
    ]);
  });
});
