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
import { ADDONS, CONDITIONS } from "../../shared/wedding/copy";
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
  cap, cleanAnswers, countSentence, dayWords, draftKey, groupLater, monthDay, readDraft, readName, safeUrl, stampWords, timeWords, writeDraft, writeName,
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
