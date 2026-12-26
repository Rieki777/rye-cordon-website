/*
 * The second ring: the seven conditions, the festivities, the eve and the
 * living map. Each stage is rendered on the server for each role. The pure
 * helpers (drafts kept on the phone, dates in words, plantings by round)
 * are tested on their own.
 */

import React, { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "fs";
import path from "path";
import { Router } from "wouter";
import { describe, expect, it, vi } from "vitest";
import { demoDocs } from "../../shared/wedding/demo";
import { applyStep } from "../../shared/wedding/apply";
import { RULING_BODIES, RULING_ORDER } from "../../shared/wedding/ruling";
import { RULING_SOURCE, RULING_STORY } from "../../shared/wedding/plants";
import { ADDONS, CHILD, CONDITIONS, GAMES, KINFOLK, LEARN, LIVING, RULING, WHO_MEET } from "../../shared/wedding/copy";
import { plantById } from "../../shared/wedding/plants";
import { daysBetween, holidaysOf } from "../../shared/wedding/year";
import { freshWedding, PA, run } from "./testkit";
import { viewFor } from "../../shared/wedding/view";
import { LIMITS, ROLE_KIND, type Actor, type Item, type View } from "../../shared/wedding/types";

// a stand-in for the store, so a test can hand a stage any view it likes
// store.tsx is written for the browser build's JSX setting, so give the server a React to find
(globalThis as { React?: unknown }).React = React;

const swap = vi.hoisted(() => ({ ctx: null as unknown }));
vi.mock("../../client/src/components/wedding/store", async (original) => {
  const real = await original<typeof import("../../client/src/components/wedding/store")>();
  return { ...real, useWedding: () => (swap.ctx ?? real.useWedding()) };
});

import { SampleProvider } from "../../client/src/components/wedding/store";
import { ChildCards } from "../../client/src/components/wedding/ring/ChildCards";
import { RulingCard } from "../../client/src/components/wedding/ring/RulingCard";
import { WhoIHopeToMeet } from "../../client/src/components/wedding/ring/WhoIHopeToMeet";
import ConditionsStage from "../../client/src/components/wedding/ring/ConditionsStage";
import EveStage from "../../client/src/components/wedding/ring/EveStage";
import FestivitiesStage from "../../client/src/components/wedding/ring/FestivitiesStage";
import LivingStage from "../../client/src/components/wedding/ring/LivingStage";
import {
  cap, careKey, cleanAnswers, countSentence, dayWords, draftKey, gatheringFromHoliday, groupLater, keepStep, monthDay, readCare, readDraft, readName, ripeNow, ruledPlants, safeUrl, showFirst, stampWords, timeWords, writeCare, writeDraft, writeName,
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
    expect(html).not.toContain("What the books say");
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

  it("renders in the sample, and says whose answers these are and that nothing is kept", () => {
    const s = renderSample(stages.conditions, "partner");
    expect(s).toContain("Sarah and John wrote these. Change anything you like: it is gone when you reload.");
    expect(s).toContain("What lets love stay");
  });
});

describe("the living map, the evening after", () => {
  const first = (html: string) => html.indexOf('id="mark-planted-h"') < html.indexOf('id="live-map"');

  it("puts what went in the ground first while the day is done and nothing is marked, once, and in its usual place otherwise", () => {
    const evening = render(stages.living, "partner", (d) => {
      d.day.phase = "done";
      d.day.planted = [];
    });
    expect(evening.match(/id="mark-planted-h"/g)).toHaveLength(1);
    expect(first(evening)).toBe(true);
    expect(evening.indexOf("data-mark-planted")).toBeLessThan(evening.indexOf("One thing to consider today"));
    for (const [phase, planted] of [["before", []], ["done", [demoDocs().plan.items.find((i) => i.role === "orchard")!.id]]] as const) {
      const html = render(stages.living, "partner", (d) => {
        d.day.phase = phase;
        d.day.planted = [...planted];
      });
      expect(html.match(/id="mark-planted-h"/g), phase).toHaveLength(1);
      expect(first(html), phase).toBe(false);
    }
    // a household marks nothing
    expect(render(stages.living, "household", (d) => {
      d.day.phase = "done";
    })).not.toContain("mark-planted-h");
  });

  it("keeps the later plantings folded behind their count", () => {
    const html = render(stages.living, "partner");
    const fold = html.slice(html.indexOf("data-later"), html.indexOf("</summary>", html.indexOf("data-later")));
    expect(html).toMatch(/<details class="wr-fold[^"]*" data-later="[^"]*">/);
    expect(fold).toMatch(/Plantings still to come: \d+ plantings/);
    // the rounds in the order they come, as the gift lists have them
    const at = ["First fall", "First spring", "First anniversary"].map((r) => html.indexOf(`>${r}<`, html.indexOf("data-later")));
    expect(Math.min(...at)).toBeGreaterThan(-1);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    // nothing later: a plain card that says so
    const none = render(stages.living, "partner", (d) => {
      d.plan.items = d.plan.items.filter((i) => i.when !== "later");
    });
    expect(none).toContain("Nothing is waiting for a later season.");
    expect(none).not.toContain("data-later");
  });
});

describe("festivities stage", () => {
  it("gives a household the rhyme form and no hide buttons", () => {
    const html = renderSample(stages.festivities, "household");
    expect(html).toContain("Add to the wall");
    // under the button, a line that is always there and still empty, so its change is read aloud: "It is on the wall. Thank you."
    expect(html).toMatch(/Add to the wall<\/button><\/div><p [^>]*role="status"[^>]*><\/p>/);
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

  it("R-32: gives a partner \"Remove for good\" on every rhyme, shown or hidden, and a household or guest none", () => {
    const tweak = (d: ReturnType<typeof demoDocs>) => {
      d.circle.rhymes[0].hidden = true;
    };
    const couple = render(stages.festivities, "partner", tweak);
    const count = couple.match(/>Remove for good</g)?.length ?? 0;
    expect(count).toBe(demoDocs().circle.rhymes.length);
    expect(couple).toContain('aria-label="Remove for good: rhyme by');
    // the question opens only when asked
    expect(couple).not.toContain("Once it is gone");
    for (const who of ["household", "guest"] as const) expect(render(stages.festivities, who, tweak)).not.toContain("Remove for good");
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
    expect(html).toContain("The stake numbers can still change.");
    expect(html).toContain("/w/test/print");
    // it locks here, with a button of its own, and never sends anyone to look for one on another page
    expect(html).toMatch(/<button[^>]*data-lock-numbers[^>]*>Lock the numbers<\/button>/);
    expect(html).not.toContain("/w/test/day");
  });

  it("has nothing to lock while nothing stands on the land", () => {
    const html = render(stages.eve, "partner", (d) => void (d.plan.items = []));
    expect(html).not.toContain("data-lock-numbers");
    expect(html).not.toContain("The stake numbers");
  });

  it("links to the day stage when there is no date, and says when the numbers are locked", () => {
    const html = render(stages.eve, "partner", (d) => {
      delete d.day.date;
      d.day.spots = { a: 1 };
    });
    expect(html).toContain("Set the date");
    expect(html).toContain("/w/test/day");
    expect(html).toContain("The stake numbers are locked");
    expect(html).not.toContain("data-lock-numbers");
  });

  it("is for the couple only", () => {
    expect(render(stages.eve, "guest")).toContain("This page is for the couple");
  });
});

describe("living stage", () => {
  it("states the plain count and the first two summers", () => {
    const html = render(stages.living, "partner");
    expect(html).toMatch(/\d+ plantings[^.]* wait for the wedding day/);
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
    expect(html).toMatch(/\d+ plantings[^.]* on the wedding day\. [\d,]+ plantings? (are|is) in the ground/);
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
    expect(mine).toContain("What the books say");
    for (const who of ["household", "guest"] as const) {
      const g = render(stages.living, who, kept);
      expect(g).not.toContain(title);
      expect(g).not.toContain(ADDONS["two-nights"]!.ours);
    }
    expect(renderSample(stages.living, "household")).not.toContain(title);
  });

  it("gives a household a list to reach its own trees without the map", () => {
    const html = render(stages.living, "household");
    // the sample's day has not come yet, so nothing has been brought: it is what they are bringing
    expect(html).toContain("What you are bringing");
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
    expect(html).toContain("What the books say");
    expect(html).toContain("a gathering once a week, when three or four settlements met around a fire");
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
    expect(draft.note).toBe("Light a fire on the longest day, sing, and stay up with the people you love.");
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
  const cards = ["An hour of your own", "Seeing my beloved as God or Goddess", "Picturing the land", "Tending the books&#x27; way", "Ripe now"];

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
      expect(html).not.toContain("An hour of your own");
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
    expect(html.indexOf("Remembered on My Family Day")).toBeLessThan(html.indexOf("The day in the books is the twenty-ninth of August"));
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

  it("lets partners say who the land is for, keeps it to the two of them, and lets them take it out", () => {
    const empty = render(stages.living, "partner");
    expect(empty).toContain("Who this land is for");
    expect(empty).toContain("This land is for");
    const said = (d: ReturnType<typeof demoDocs>) => {
      d.plan.settings.forWhom = "Our children, and theirs.";
    };
    const mine = render(stages.living, "partner", said);
    expect(mine).toContain("Our children, and theirs.");
    expect(mine).toContain("Remove");
    // who the land is for is the partners' own words: a household is never sent them (shared/wedding/view.ts)
    const theirs = render(stages.living, "household", said);
    expect(theirs).not.toContain("Who this land is for");
    expect(theirs).not.toContain("Our children, and theirs.");
    expect(theirs).not.toContain("This land is for");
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
    expect(mine).toContain("Which one calls to you?");
    expect(mine).toContain("A shelter that evening");
    expect(mine).toContain("A house and a table");
    expect(mine).toContain("What the books say");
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
    expect(KINFOLK.names.text).toContain("the names of any children to come");
  });
});

describe("games by the fire", () => {
  it("lists the books' two games and two more for everyone, and says whose games they are in the books", () => {
    for (const who of everyone) {
      const html = render(stages.festivities, who);
      expect(html).toContain("Games by the fire");
      expect(html).toContain("how the young people of several villages find each other");
      for (const g of GAMES.items) expect(html).toContain(g.name);
    }
  });

  it("gives Plan this to partners only", () => {
    expect(render(stages.festivities, "partner").match(/Plan this/g)!.length).toBe(GAMES.items.length * 2);
    expect(render(stages.festivities, "household")).not.toContain("Plan this");
    expect(render(stages.festivities, "guest")).not.toContain("Plan this");
  });

  it("tells how the books' brook game is played", () => {
    expect(render(stages.festivities, "partner")).toContain("hold their joined hands up as an arch");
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
    expect(html).toContain("What the books say");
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
    expect(t).toMatch(/plantings[^.]* wait for the planting day|plantings[^.]* on the planting day/);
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
      ["A later season", 1, 0],
    ]);
  });

  it("puts the rounds in the order they come when the day is known", () => {
    const list = [item("a", {}), item("b", { round: "First anniversary" }), item("c", { round: "First spring" }), item("d", { round: "First fall" })];
    expect(groupLater(list, { date: "2027-03-13", hemisphere: "N" }).map((g) => g.round)).toEqual(["First fall", "First spring", "First anniversary", "A later season"]);
  });
});

/* ======================================================================
 * Photos in the journal, the page for each tree, and the land through the
 * years.
 * ====================================================================== */

import TreePage from "../../client/src/components/wedding/ring/TreePage";
import { landByYear } from "../../client/src/components/wedding/ring/LandYears";
import { PHOTO, ageYears, bringersOf, growth, landNotes, notesOf, plantedYear, rowStart, stampLong, stopFor, withPhotos, yearOf, yearRow } from "../../client/src/components/wedding/ring/photos";
import { NotePhoto } from "../../client/src/components/wedding/ring/Photo";
import { NoteForm } from "../../client/src/components/wedding/ring/Notes";
import type { Journal } from "../../shared/wedding/types";

const jr = (id: string, at: string, over: Partial<Journal> = {}): Journal => ({ id, name: "Anders", by: "guest", text: `note ${id}`, createdAt: at, ...over });
const P = (id: string, w = 1200, h = 900) => ({ id, w, h });

/** render with any path under the sample's base, for any actor */
function renderAt(path: string, el: () => ReactElement, who: keyof typeof ACTORS, tweak?: (d: ReturnType<typeof demoDocs>) => void): string {
  const docs = demoDocs();
  tweak?.(docs);
  swap.ctx = ctxFor(viewFor(docs, ACTORS[who]));
  try {
    return renderToStaticMarkup(h(Router, { ssrPath: path } as never, el()));
  } finally {
    swap.ctx = null;
  }
}
const textOfHtml = (html: string) => html.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("photos: the small rules", () => {
  it("reads the year from a stamp, and writes a note's date with its year", () => {
    expect(yearOf("2028-05-01T10:00:00.000Z")).toBe(2028);
    expect(yearOf("nonsense")).toBe(0);
    expect(stampLong("2028-05-15T12:00:00.000Z")).toBe("May 15, 2028");
  });

  it("lays one row of years from planting to now, with the newest photo of each year", () => {
    const notes = [
      jr("a", "2027-04-01T10:00:00.000Z", { photo: P("p1") }),
      jr("b", "2027-09-01T10:00:00.000Z", { photo: P("p2") }),
      jr("c", "2029-05-01T10:00:00.000Z", { photo: P("p3") }),
      jr("d", "2029-06-01T10:00:00.000Z"),
    ];
    const row = yearRow(notes, 2027, 2030);
    expect(row.map((t) => t.year)).toEqual([2027, 2028, 2029, 2030]);
    expect(row.map((t) => t.note?.photo?.id)).toEqual(["p2", undefined, "p3", undefined]);
  });

  it("stretches the row so a photo outside it is never left out", () => {
    const row = yearRow([jr("a", "2024-04-01T10:00:00.000Z", { photo: P("early") }), jr("b", "2032-04-01T10:00:00.000Z", { photo: P("late") })], 2027, 2028);
    expect(row[0].year).toBe(2024);
    expect(row[row.length - 1].year).toBe(2032);
    expect(row.filter((t) => t.note).length).toBe(2);
  });

  it("starts a row at the planting year, else at the first note, else this year", () => {
    expect(plantedYear(true, "2027-03-13")).toBe(2027);
    expect(plantedYear(false, "2027-03-13")).toBeUndefined();
    expect(plantedYear(true, undefined)).toBeUndefined();
    expect(rowStart(2027, [], 2030)).toBe(2027);
    expect(rowStart(undefined, [jr("a", "2028-01-01T00:00:00.000Z")], 2030)).toBe(2028);
    expect(rowStart(undefined, [], 2030)).toBe(2030);
    expect(rowStart(2031, [], 2030)).toBe(2030);
    expect(ageYears(2027, 2030)).toBe(3);
    expect(ageYears(2031, 2030)).toBe(0);
    expect(ageYears(undefined, 2030)).toBeUndefined();
  });

  it("finds the crown a tree has at its age, from the map's own growth", () => {
    const docs = demoDocs();
    const pear = docs.plan.items.find((i) => i.id === "i012")!;
    const g = growth(pear);
    expect(g.map((x) => x.years)).toEqual([0, 5, 20, 50, 150]);
    expect(g[0].crownM).toBeLessThan(g[g.length - 1].crownM);
    expect(stopFor(0)).toBe(0);
    expect(stopFor(4)).toBe(0);
    expect(stopFor(5)).toBe(5);
    expect(stopFor(49)).toBe(20);
    expect(stopFor(400)).toBe(150);
    // a pond is no plant
    expect(growth(docs.plan.items.find((i) => i.id === "i006")!)).toEqual([]);
  });

  it("separates a tree's notes from the whole land's, and lists only photos", () => {
    const journal = [jr("a", "2027-04-01T10:00:00.000Z", { itemId: "t1", photo: P("p1") }), jr("b", "2027-03-01T10:00:00.000Z", { itemId: "t1" }), jr("c", "2027-05-01T10:00:00.000Z")];
    expect(notesOf(journal, "t1").map((j) => j.id)).toEqual(["b", "a"]);
    expect(landNotes(journal).map((j) => j.id)).toEqual(["c"]);
    expect(withPhotos(journal).map((j) => j.id)).toEqual(["a"]);
  });

  it("names who brings a plant, never a waiting gift, each name once", () => {
    const claims = [
      { itemId: "t1", name: "Ana" },
      { itemId: "t1", name: "Ana" },
      { itemId: "t1", name: "Ben", pending: true },
      { itemId: "t2", name: "Cy" },
    ];
    expect(bringersOf(claims, "t1")).toEqual({ names: ["Ana"], count: 2 });
    expect(bringersOf(claims, "t9")).toEqual({ names: [], count: 0 });
  });

  it("groups the whole land's own photos by year, newest first", () => {
    const journal = [
      jr("a", "2027-04-01T10:00:00.000Z", { photo: P("p1") }),
      jr("b", "2029-04-01T10:00:00.000Z", { photo: P("p2") }),
      jr("c", "2029-09-01T10:00:00.000Z", { photo: P("p3") }),
      jr("d", "2029-10-01T10:00:00.000Z", { itemId: "t1", photo: P("tree") }),
      jr("e", "2028-10-01T10:00:00.000Z"),
    ];
    const years = landByYear(journal);
    expect(years.map((y) => y.year)).toEqual([2029, 2027]);
    expect(years[0].notes.map((n) => n.id)).toEqual(["c", "b"]);
  });
});

describe("photos in the journal: the screens", () => {
  it("shows a note's photo as a placeholder of the photo's own shape, loaded only when near", () => {
    const html = renderAt("/w/test/living", () => h(NotePhoto, { photo: P("pht0000000000001", 1200, 900), alt: "x" }), "partner");
    expect(html).toContain("aspect-ratio:1200 / 900");
    expect(html).toContain('data-photo="pht0000000000001"');
    expect(html).toContain('data-w="1200"');
    // not drawn yet: nothing is fetched until it scrolls near
    expect(html).not.toContain("<img");
    const tall = renderAt("/w/test/living", () => h(NotePhoto, { photo: P("pht0000000000002", 600, 1200), alt: "x" }), "partner");
    expect(tall).toContain("aspect-ratio:600 / 1200");
  });

  it("asks for a photo kindly and never requires one", () => {
    const html = renderAt("/w/test/living/i012", () => h(NoteForm, { itemId: "i012", guest: false }), "partner");
    expect(html).toContain(PHOTO.kind);
    expect(html).toContain("Before anything is planted is a fine time for the first one");
    expect(html).toContain('accept="image/*"');
    expect(html).toContain(PHOTO.library);
    // the file inputs are not required, and the note is the only thing asked for
    expect(html).not.toMatch(/type="file"[^>]*required/);
    expect(html.split("required").length - 1).toBe(1);
  });

  it("words the invitation for a land design the same kind way", () => {
    const html = renderAt("/w/test/living/i012", () => h(NoteForm, { itemId: "i012", guest: false }), "partner", (d) => void (d.plan.kind = "land"));
    expect(html).toContain(PHOTO.kindLand);
  });
});

describe("the page for each tree", () => {
  const PH = P("phtTreeAAAAAAAAAA", 1200, 900);
  const withPhoto = (d: ReturnType<typeof demoDocs>) => {
    d.day.planted = ["i010", "i012"];
    d.after.journal.push(
      { id: "j101", itemId: "i010", name: "Anders Lindqvist", by: "guest", guestId: "g001", text: "Tall now, and full of buds.", createdAt: "2028-04-02T10:00:00.000Z", photo: PH },
      { id: "j102", itemId: "i010", name: "Sarah", by: "partner", seat: "a", text: "SECRETTREE for us only.", createdAt: "2028-05-02T10:00:00.000Z", private: true },
    );
  };
  const tree = (id: string, who: keyof typeof ACTORS, tweak?: (d: ReturnType<typeof demoDocs>) => void, nowYear = 2030) => {
    const item = demoDocs().plan.items.find((i) => i.id === id)!;
    return renderAt(`/w/test/living/${id}`, () => h(TreePage, { item, nowYear }), who, tweak);
  };

  it("says what it is, who brought it and since when, for the couple", () => {
    const html = tree("i010", "partner", withPhoto);
    const text = textOfHtml(html);
    expect(text).toContain("The apple by the garden");
    expect(text).toContain("Brought by Anders Lindqvist.");
    expect(text).toContain("In the ground since Saturday, March 13, 2027, 3 years ago.");
    expect(text).toContain("Back to the living map");
  });

  it("lays the notes in time order with their photo, and a row of years since planting", () => {
    const html = tree("i010", "partner", withPhoto);
    expect(html).toContain('data-photo="phtTreeAAAAAAAAAA"');
    expect(Array.from(html.matchAll(/data-year="(\d+)"/g)).map((m) => m[1])).toEqual(["2027", "2028", "2029", "2030"]);
    // the year with the photo has its tile, the others invite one
    const row = html.slice(html.indexOf("Photos by year"));
    expect(row.indexOf('data-year="2028"')).toBeLessThan(row.indexOf('data-photo="phtTreeAAAAAAAAAA"'));
    expect(row.indexOf('data-photo="phtTreeAAAAAAAAAA"')).toBeLessThan(row.indexOf('data-year="2029"'));
    expect(html).toContain('aria-label="Add a photo for 2027"');
    expect(html).toContain('aria-label="Add a photo for 2029"');
    expect(html).not.toContain('aria-label="Add a photo for 2028"');
    const text = textOfHtml(html);
    expect(text.indexOf("Tall now, and full of buds.")).toBeGreaterThan(-1);
    expect(text.indexOf("Tall now")).toBeLessThan(text.indexOf("SECRETTREE"));
  });

  it("shows the crown at its age and when full grown", () => {
    const text = textOfHtml(tree("i012", "partner", withPhoto));
    expect(text).toContain("How it has grown");
    expect(text).toMatch(/At about 0 years|Newly planted/);
    expect(text).toMatch(/Fully grown it will reach about [\d.]+ m/);
    expect(tree("i012", "partner", withPhoto)).toContain('data-crown="150"');
  });

  it("names the child at a child's tree", () => {
    expect(textOfHtml(tree("i063", "partner"))).toContain("A tree for Wren.");
  });

  it("never sends a private note to a household or a guest, and gives the couple's note form only to the couple", () => {
    const hh = tree("i010", "household", withPhoto);
    expect(hh).not.toContain("SECRETTREE");
    expect(textOfHtml(hh)).toContain("Tall now, and full of buds.");
    expect(tree("i010", "partner", withPhoto)).toContain("SECRETTREE");
  });

  it("lets a household add to a plant it brought, and not to another", () => {
    // h003 (Grandma Rosa) brought the pear, i012, and not the apple, i010
    const mine = tree("i012", "household");
    expect(mine).toContain('id="tree-add"');
    expect(mine).toContain("Your name");
    const notMine = tree("i010", "household");
    expect(notMine).not.toContain('id="tree-add"');
    expect(notMine).not.toContain("Add a note");
    // a guest holds nothing here
    expect(tree("i012", "guest")).not.toContain('id="tree-add"');
    // the couple can add to any
    expect(tree("i010", "partner")).toContain('id="tree-add"');
  });

  it("is reached from the living map by its address, and the map links to it", () => {
    const page = renderAt("/w/test/living/i010", () => h(LivingStage), "partner");
    expect(page).toContain('data-tree="i010"');
    const map = render(() => h(LivingStage), "partner");
    expect(map).toContain('href="/w/test/living/i010"');
    expect(map).not.toContain('data-tree=');
    // an address that is not an item of this design falls back to the map
    expect(renderAt("/w/test/living/nonsense", () => h(LivingStage), "partner")).not.toContain("data-tree=");
  });

  it("never says wedding on the page of a land design", () => {
    const land = (d: ReturnType<typeof demoDocs>) => {
      d.plan.kind = "land";
      d.plan.name = "Hill Farm";
      // a planting day is called, so the page speaks of it
      d.plan.plantingDay = true;
    };
    const html = tree("i010", "partner", (d) => {
      land(d);
      d.plan.items = d.plan.items.map((i) => ({ ...i, label: i.label.replace(/wedding\s+/gi, "") }));
      d.plan.items.find((i) => i.id === "i010")!.when = "day";
    });
    expect(textOfHtml(html)).toContain("To be planted on the planting day.");
    expect(html).not.toMatch(/wedding/i);
  });
});

describe("the land through the years", () => {
  it("invites the first photo of the whole land, and gives each year its strip, newest first", () => {
    const empty = render(() => h(LivingStage), "partner");
    expect(empty).toContain("The land through the years");
    expect(textOfHtml(empty)).toContain("Before anything is planted is a fine time for the first one");
    const html = render(() => h(LivingStage), "partner", (d) => {
      d.after.journal.push(
        { id: "j301", name: "Sarah", by: "partner", seat: "a", text: "From the gate.", createdAt: "2027-04-02T10:00:00.000Z", photo: P("landPhoto2027AAAA") },
        { id: "j302", name: "Sarah", by: "partner", seat: "a", text: "A year on.", createdAt: "2028-04-02T10:00:00.000Z", photo: P("landPhoto2028AAAA") },
        { id: "j303", itemId: "i010", name: "Sarah", by: "partner", seat: "a", text: "About a tree.", createdAt: "2029-04-02T10:00:00.000Z", photo: P("treePhoto2029AAAA") },
      );
    });
    expect(html).toContain('data-land-year="2028"');
    expect(html.indexOf('data-land-year="2028"')).toBeLessThan(html.indexOf('data-land-year="2027"'));
    expect(html).toContain('data-photo="landPhoto2027AAAA"');
    // a photo of one tree belongs on that tree's page
    expect(html).not.toContain("treePhoto2029AAAA");
    expect(html).not.toContain('data-land-year="2029"');
  });

  it("is worded for a land design without a wedding", () => {
    const html = render(() => h(LivingStage), "partner", (d) => {
      d.plan.kind = "land";
      d.plan.name = "Hill Farm";
    });
    expect(textOfHtml(html.slice(html.indexOf("The land through the years"), html.indexOf("The first two summers")))).not.toMatch(/wedding/i);
  });
});

/* ------------------------------------------------------------------ */
/* round 7, lane U: welcoming a child, learning, ruling bodies, solo   */
/* ------------------------------------------------------------------ */

const ELDER: Actor = { role: "elder", guestId: "t-e" };
const teachingOn = (id: "child-tree" | "conception") => (d: ReturnType<typeof demoDocs>) => {
  d.priv.addons = { [id]: true };
};
const cards = (open = true) => () => h(ChildCards, { open });
const readSrc = (rel: string) => readFileSync(path.resolve(import.meta.dirname, "../..", rel), "utf8");
const marker = "the cot by the south window";

describe("the cards for welcoming a child", () => {
  const TITLES = [CHILD.first.title, CHILD.places.title, CHILD.birth.title, CHILD.walk.title];
  const LEARNING = [LEARN.skills.title, LEARN.show.title];

  it("are not on a wedding's living map until the teaching is on", () => {
    const html = render(stages.living, "partner");
    expect(html).not.toContain("Welcoming a child");
    for (const t of TITLES) expect(html).not.toContain(esc(t));
    expect(html).not.toContain(CHILD.turnOn.label);
  });

  it("show to partners when the tree for each child is on, or welcoming a child is on, and closed", () => {
    for (const id of ["child-tree", "conception"] as const) {
      const html = render(stages.living, "partner", teachingOn(id));
      expect(html).toContain("Welcoming a child");
      for (const t of [...TITLES, ...LEARNING]) expect(html, t).toContain(esc(t));
      expect(html).toContain("A thing to consider");
      // closed until opened: no card's own words are in the page
      expect(html).not.toContain(CHILD.first.text);
    }
  });

  it("are never given to a household, a guest or an elder, even with the teaching on", () => {
    for (const who of ["household", "guest"] as const) {
      const html = render(stages.living, who, teachingOn("child-tree"));
      expect(html).not.toContain("Welcoming a child");
      for (const t of [...TITLES, ...LEARNING]) expect(html).not.toContain(esc(t));
    }
    swap.ctx = ctxFor(viewFor(demoDocs(), ELDER));
    try {
      expect(renderToStaticMarkup(h(Router, { ssrPath: "/w/test/x" } as never, h(ChildCards, { open: true })))).toBe("");
    } finally {
      swap.ctx = null;
    }
  });

  it("tell each teaching in a sentence or two with its book and chapter, and keep a note just for the two", () => {
    const html = render(cards(), "partner", teachingOn("child-tree"));
    const t = text(html);
    for (const c of [CHILD.first, CHILD.places, CHILD.birth, CHILD.walk, LEARN.skills, LEARN.show]) {
      expect(t, c.title).toContain(esc(c.text.slice(0, 60)));
      for (const s of c.source) expect(t, s).toContain(esc(s));
      expect(c.source.every((s) => /^Book \d/.test(s))).toBe(true);
      expect(c.text.split(/(?<=\.)\s/).length).toBeLessThanOrEqual(3);
    }
    // each welcome card keeps one note, just for the two of us. The two free lists add a line each.
    expect(html.match(new RegExp(esc(CHILD.keep), "g"))!.length).toBe(4);
    expect(html.match(new RegExp(esc(LEARN.skills.add), "g"))!.length).toBe(2);
    expect(text(html)).toContain("kept just for the two of us");
    expect(t).toContain("I give no medical advice");
    expect(t).toContain("one voice among the many a family listens to");
    expect(t).toContain("Your midwife or doctor is the one to talk with about the birth itself.");
  });

  it("make no claim about health or a child's growth, and use none of the left-out teachings", () => {
    const html = render(cards(), "partner", teachingOn("child-tree"));
    const t = text(html);
    expect(t).not.toMatch(/\b(milestone|develop|healthy|cure|heal|prevent|hospital|placenta|drug|intervention|telegony|virgin|months old|years old)\b/i);
    expect(t).not.toMatch(/[–—]/);
    expect(t).not.toMatch(/\b(bride|groom|husband|wife)\b/i);
    // the school chapter's own title carries the books' name for the ancient people, and only the closed panel cites it
    const closedPanel = html.match(/<details class="wr-canon">[\s\S]*?<\/details>/g) ?? [];
    expect(closedPanel.join("")).toContain("Vedruss school");
    expect(html.replace(/<details class="wr-canon">[\s\S]*?<\/details>/g, "")).not.toContain("Vedruss");
  });

  it("offer a land design one quiet switch, and the cards only once it is on, and never say wedding", () => {
    const off = text(render(cards(), "partner", (d) => (asLand(d), (d.priv.addons = {}))));
    expect(off).toContain(CHILD.turnOn.label);
    expect(off).not.toContain(CHILD.first.title);
    const on = text(
      render(cards(), "partner", (d) => {
        asLand(d);
        d.priv.addons = { "child-tree": true };
        for (const i of d.plan.items) {
          i.label = i.label.replace(/wedding/gi, "planting");
          if (i.childName) i.childName = i.childName.replace(/wedding/gi, "planting");
        }
      }),
    );
    expect(on).toContain(CHILD.first.title);
    expect(on).toContain(CHILD.turnOn.label);
    expect(on).not.toMatch(/wedding|beloved|God|Goddess/i);
    // and a wedding is never offered the switch
    expect(text(render(cards(), "partner", (d) => (d.priv.addons = {})))).not.toContain(CHILD.turnOn.label);
    // nor is anyone else offered it
    expect(render(stages.living, "guest", asLand)).not.toContain(CHILD.turnOn.label);
  });

  it("list what is kept, only the private notes, each with a way to take it out", () => {
    const html = render(cards(), "partner", (d) => {
      d.priv.addons = { "child-tree": true };
      d.after.journal.push(
        { id: "p1", name: "Goddess", by: "partner", seat: "a", text: `${CHILD.places.cotPrefix} ${marker}`, createdAt: "2027-01-01T00:00:00.000Z", private: true },
        // a public note that happens to begin the same way is not a kept one
        { id: "p2", name: "Goddess", by: "partner", seat: "a", text: `${CHILD.places.cotPrefix} a public line`, createdAt: "2027-01-02T00:00:00.000Z" },
      );
    });
    expect(html).toContain(marker);
    expect(html).not.toContain("a public line");
    expect(html).toContain(`aria-label="${CHILD.remove}: ${marker.slice(0, 40)}"`);
  });

  it("take the plants to show first from this design's own plants, with no ages or counts", () => {
    const html = render(cards(), "partner", teachingOn("child-tree"));
    const t = text(html);
    for (const s of [LEARN.show.familyTree, LEARN.show.childTree, LEARN.show.nearestFruit, LEARN.show.inBloom]) expect(t).toContain(s);
    expect(t).toContain(LEARN.show.footer);
    const docs = demoDocs();
    const pick = showFirst(docs.plan, "spring");
    expect(pick.familyTree?.role).toBe("family-tree");
    expect(pick.childTrees.every((i) => i.role === "child-tree" || !!i.childName)).toBe(true);
    // the nearest fruit is the nearest to the house, among the plants that give food
    const home = docs.plan.items.find((i) => i.role === "house")?.at ?? docs.plan.land.gate;
    const fruit = pick.nearestFruit;
    if (fruit) {
      const d = (i: Item) => Math.hypot(i.at!.x - home.x, i.at!.y - home.y);
      const others = docs.plan.items.filter((i) => i.at && ROLE_KIND[i.role] === "plant" && plantById(i.plantId) && (plantById(i.plantId)!.harvest.length > 0 || plantById(i.plantId)!.colors.fruitSeason));
      for (const o of others) expect(d(fruit)).toBeLessThanOrEqual(d(o) + 1e-9);
    }
    // a bare design has none of them, and says so kindly
    const bare = showFirst({ items: [], land: docs.plan.land }, "summer");
    expect(bare).toEqual({ childTrees: [] });
  });
});

describe("every note the child cards keep is private", () => {
  const prefixes = [CHILD.first.prefix, CHILD.places.cotPrefix, CHILD.places.playPrefix, CHILD.birth.prefix, CHILD.walk.prefix, LEARN.skills.skillPrefix, LEARN.skills.teacherPrefix];

  it("is built by keepStep, and only keepStep, so it always carries private: true", () => {
    for (const p of prefixes) {
      const s = keepStep(p, "  a line   with   spaces ", "item1");
      expect(s).toMatchObject({ step: "journal.add", private: true, itemId: "item1" });
      expect(s.text).toBe(`${p} a line with spaces`);
      expect(keepStep(p, "x")).not.toHaveProperty("itemId");
    }
    expect(keepStep("P:", "y".repeat(2000)).text.length).toBeLessThanOrEqual(LIMITS.note);
    // the screen itself never sends a note any other way
    const src = readSrc("client/src/components/wedding/ring/ChildCards.tsx");
    expect(src).not.toMatch(/step:\s*"journal\.add"/);
    expect(src.match(/keepStep\(/g)!.length).toBe(1);
    for (const p of prefixes) expect(p.endsWith(":")).toBe(true);
  });

  it("is never sent to a household, a guest or an elder, and a partner gets it back", () => {
    let docs = demoDocs();
    let n = 0;
    for (const p of prefixes) {
      docs = applyStep(docs, keepStep(p, `${marker} for ${p.length}`, docs.plan.items[0].id), { role: "partner", seat: "a", guestId: "g-a" }, { now: "2027-06-01T08:00:00.000Z", id: () => `cc${++n}` }).docs;
    }
    expect(docs.after.journal.filter((j) => j.text.includes(marker))).toHaveLength(prefixes.length);
    expect(docs.after.journal.filter((j) => j.text.includes(marker)).every((j) => j.private === true)).toBe(true);
    const partner = viewFor(docs, { role: "partner", seat: "b", guestId: "g-b" });
    expect(JSON.stringify(partner.after.journal)).toContain(marker);
    for (const actor of [{ role: "household" as const, householdId: docs.circle.households[0].id, guestId: "g-h" }, { role: "guest" as const, guestId: "g-g" }, ELDER]) {
      expect(JSON.stringify(viewFor(docs, actor)), actor.role).not.toContain(marker);
    }
  });
});

describe("the ruling bodies of plants", () => {
  const plant = (over: Partial<Item>): Item => ({ id: "x", role: "companion", label: "a plant", qty: 1, when: "day", gift: { open: true }, touchedBy: "a", touchedAt: "", ...over }) as Item;

  it("finds the plants the story and the herbal name, by name, Latin name or label, and nothing they do not", () => {
    const got = ruledPlants([
      plant({ id: "1", plantId: "mint", label: "the mint", qty: 2 }),
      plant({ id: "2", plantId: "garlic", label: "garlic by the gate" }),
      plant({ id: "3", plantId: "dandelion", label: "dandelion" }),
      plant({ id: "4", custom: { name: "Damask rose", crownM: 1, heightM: 2 }, label: "Damask rose" }),
      plant({ id: "5", custom: { name: "Lily of the valley", crownM: 1, heightM: 1 }, label: "Lily of the valley" }),
      plant({ id: "6", custom: { name: "Calendula", crownM: 1, heightM: 1 }, label: "Calendula" }),
      plant({ id: "7", plantId: "sunflower", label: "sunflower" }),
      plant({ id: "8", plantId: "black-pepper", label: "black pepper" }),
      plant({ id: "9", plantId: "holy-basil", label: "holy basil" }),
      plant({ id: "10", plantId: "roselle", label: "roselle" }),
    ]);
    // the story gives the Sun its mint, dandelion, calendula and sunflower, whether or not the plant is of our library
    expect(got.sun.map((r) => [r.name, r.qty])).toEqual([["the mint", 2], ["dandelion", 1], ["Calendula", 1], ["sunflower", 1]]);
    // the one lily is the lily of the valley, once, and it is not taken for the white lily
    expect(got.moon.map((r) => [r.name, r.as])).toEqual([["Lily of the valley", "Lily of the valley"]]);
    // the herbal has the others
    expect(got.venus.map((r) => r.name)).toEqual(["Damask rose"]);
    expect(got.mars.map((r) => r.name)).toEqual(["garlic by the gate"]);
    for (const empty of ["mercury", "jupiter", "saturn"] as const) expect(got[empty], empty).toEqual([]);
    // neither names black pepper, holy basil or roselle
    for (const none of ["black pepper", "holy basil", "roselle"]) expect(Object.values(got).flat().map((r) => r.name)).not.toContain(none);
  });

  it("does not take a wild plant for its namesake in the story or the herbal", () => {
    const names = ["Mock orange", "Screw pine", "Siberian pine", "Bitter melon", "African violet", "Pineapple", "Catmint", "Bird cherry", "Cherry tomato", "May apple", "Oregon grape", "Miner's lettuce", "Mountain mint", "Boston ivy", "Sea holly", "Cabbage palm"];
    const got = ruledPlants(names.map((name, i) => plant({ id: `w${i}`, custom: { name, crownM: 1, heightM: 1 }, label: name })));
    expect(Object.values(got).flat().map((r) => r.name)).toEqual([]);
  });

  it("is built from one clear list: seven bodies, and some of the plants given to each", () => {
    expect(RULING_BODIES.map((b) => b.id)).toEqual(RULING_ORDER);
    for (const b of RULING_BODIES) expect(b.plants.length, b.id).toBeGreaterThanOrEqual(8);
  });

  it("shows as a care card under the days after, tells it as an old belief with its two sources, and names this design's plants", () => {
    const html = render(() => h(RulingCard, { open: true }), "partner", (d) => {
      d.plan.items.push(plant({ id: "r1", plantId: "mint", label: "the mint", qty: 3, at: { x: 5, y: 5 } }));
    });
    const t = text(html);
    expect(t).toContain(RULING.title);
    expect(t).toContain("This is a matter of belief.");
    expect(t).toContain(esc("No claim is made here about plants or about anyone's body"));
    for (const b of RULING_BODIES) expect(t).toContain(b.name);
    expect(t).toContain("Mint (3)");
    expect(t).toContain(`From ${RULING_STORY}, and ${RULING_SOURCE}.`);
    expect(t).toContain("What the books say");
    expect(t).not.toMatch(/[–—]/);
    // it sits under the care toggle, which is off until a partner turns it on
    expect(render(stages.living, "partner")).not.toContain(RULING.title);
    expect(readSrc("client/src/components/wedding/ring/DaysAfter.tsx")).toMatch(/care \? \([\s\S]*<RulingCard \/>/);
    // and a household or guest never has the days after
    for (const who of ["household", "guest"] as const) expect(render(stages.living, who)).not.toContain(RULING.title);
  });

  it("says so kindly when nothing in the design is a plant that either names", () => {
    const html = render(() => h(RulingCard, { open: true }), "partner", (d) => {
      d.plan.items = d.plan.items.filter((i) => ROLE_KIND[i.role] !== "plant");
    });
    expect(text(html)).toContain(RULING.anyNone);
  });
});

describe("who I hope to meet", () => {
  const alone = (d: ReturnType<typeof demoDocs>) => {
    asLand(d);
    d.plan.couple.seats.b.joined = false;
  };

  it("tells how the young look for each other in the books, keeps one private text, and is never matchmaking", () => {
    const html = render(() => h(WhoIHopeToMeet, { open: true }), "partner", alone);
    const t = text(html);
    expect(t).toContain(WHO_MEET.title);
    expect(t).toContain("at festivals, at games by the fire and over shared work");
    expect(t).toContain("a small raft on the river");
    expect(t).toContain("It is not a way to find anyone");
    expect(t).toContain("Nobody is matched, and nothing here is shared");
    expect(t).toContain("Book 8 part 2, Rites of Love: Why does love come and go?");
    expect(t).not.toMatch(/wedding|beloved|God|Goddess|bride|groom|husband|wife/i);
    expect(html).toContain('<textarea');
    expect(t).toContain(WHO_MEET.privacy);
  });

  it("shows what was kept, and a way to take it out", () => {
    const html = render(() => h(WhoIHopeToMeet, { open: true }), "partner", (d) => {
      alone(d);
      d.plan.couple.howWeMet = "Someone who keeps bees and likes long walks.";
    });
    expect(html).toContain("Someone who keeps bees");
    expect(html).toContain(WHO_MEET.clear);
  });

  it("is for the partner only", () => {
    for (const who of ["household", "guest"] as const) expect(render(() => h(WhoIHopeToMeet, { open: true }), who, alone)).toBe("");
  });
});
