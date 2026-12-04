/*
 * Gene Keys and Human Design, held to what the public calculators said.
 *
 * COPIED FROM village-os (https://github.com/ReGen-Civics/village-os,
 * AGPL-3.0-or-later), shared/geneKeys.test.ts at commit 04e7309e, with its
 * imports pointed at this app's copy (shared/wedding/love). From its header:
 * every birth here is invented and was run through genekeys.com/free-profile,
 * humandesignchart.org and arcanepattern.com on 2026-10-22 (Love and Prosperity
 * on 2026-10-30). The expectations are what those sites printed, not what the
 * code produced, so a regression in the sky maths or the type rules fails here.
 * Added here: the radiance, core and pearl taglines are not printed, the new
 * centers and channels on the view, and the two-of-us reading.
 *
 * Changed by lane 6a (2026-12-04) on Rye's ruling that day ("Get rid of the
 * 'lens not a verdict' line and just keep to talking personally about the
 * read"): the Attraction, Core and EQ words are shown, but only as the name of
 * a pattern beside a kind sentence, and the strategy and authority lines lose
 * their "In Human Design, ... is said to" hedge.
 */
import { describe, expect, it } from "vitest";
import {
  AUTHORITY_WORDS, BODIES, HIDDEN_TAGLINES, LINE_WORDS, STRATEGY_WORDS, PROFILES, SPHERES, SPHERE_WORDS, analyse, chartProblems, gateLine, lineWord, oppositeGate, pairOf, profileOf, sphereOf, viewOf,
  type Chart,
} from "../../shared/wedding/love/geneKeys";
import { chartAt, resultsAcross, zonedToUtc } from "../../shared/wedding/love/sky";
import { pairFacts } from "../../shared/wedding/love/facts";
import { PATTERN_SPHERES } from "../../shared/wedding/love/readings";

const kl = (a: { gate: number; line: number }) => `${a.gate}.${a.line}`;
const activation = (chart: Chart) => (["lifesWork", "evolution", "radiance", "purpose"] as const).map((s) => kl(sphereOf(chart, s))).join(" ");

/** genekeys.com, Activation Sequence: Life's Work, Evolution, Radiance, Purpose. */
const GENEKEYS_COM = [
  { name: "New York, Radiance 1% into its line", zone: "America/New_York", local: [1990, 6, 15, 14, 30], keys: "12.2 11.2 36.5 6.5" },
  { name: "London, 2 min before a Life's Work line change", zone: "Europe/London", local: [2001, 7, 10, 4, 2], keys: "53.3 54.3 51.6 57.6" },
  { name: "London, 3 min after it", zone: "Europe/London", local: [2001, 7, 10, 4, 7], keys: "53.4 54.4 51.6 57.6" },
  { name: "Reykjavik 1960, read with today's offset as genekeys.com does", zone: "Atlantic/Reykjavik", local: [1960, 1, 10, 2, 30], keys: "54.4 53.4 32.1 42.1" },
  { name: "Tokyo, 2 min before a Radiance line change", zone: "Asia/Tokyo", local: [1995, 3, 3, 14, 54], keys: "63.1 64.1 5.3 35.3" },
  { name: "Tokyo, 4 min after it", zone: "Asia/Tokyo", local: [1995, 3, 3, 15, 0], keys: "63.1 64.1 5.4 35.4" },
  { name: "Adelaide, half-hour zone in summer time", zone: "Australia/Adelaide", local: [1985, 1, 20, 9, 15], keys: "60.4 56.4 50.6 3.6" },
] as const;

/** Human Design type, profile and authority as the calculators printed them. */
const HUMAN_DESIGN = [
  { name: "T1 New York", zone: "America/New_York", local: [1990, 6, 15, 14, 30], type: "Manifestor", profile: "2/5", authority: "Emotional" },
  { name: "T2 London", zone: "Europe/London", local: [2001, 7, 10, 4, 2], type: "Generator", profile: "3/6", authority: "Emotional" },
  { name: "T3 London", zone: "Europe/London", local: [2001, 7, 10, 4, 7], type: "Generator", profile: "4/6", authority: "Emotional" },
  { name: "T5 Tokyo", zone: "Asia/Tokyo", local: [1995, 3, 3, 14, 54], type: "Generator", profile: "1/3", authority: "Sacral" },
  { name: "T6 Tokyo", zone: "Asia/Tokyo", local: [1995, 3, 3, 15, 0], type: "Generator", profile: "1/4", authority: "Sacral" },
  { name: "T7 Adelaide", zone: "Australia/Adelaide", local: [1985, 1, 20, 9, 15], type: "Generator", profile: "4/6", authority: "Sacral" },
  // the node model decides these two: the mean node would make N2 a Projector and N3 a Manifesting Generator
  { name: "N2 London, true node", zone: "Europe/London", local: [1989, 12, 18, 8, 0], type: "Generator", profile: "5/1", authority: "Emotional" },
  { name: "N3 London, true node", zone: "Europe/London", local: [1983, 1, 1, 11, 0], type: "Generator", profile: "2/4", authority: "Sacral" },
  // humandesignchart.org prints Generator here; arcanepattern.com and the standard rule say Manifesting Generator
  { name: "N1 London, Sacral reaches the Throat through the G", zone: "Europe/London", local: [1992, 11, 18, 4, 0], type: "Manifesting Generator", profile: "2/4", authority: "Sacral" },
] as const;

const birth = (zone: string, l: readonly number[]) => chartAt(zonedToUtc(l[0], l[1], l[2], l[3], l[4], zone));

describe("the Activation Sequence matches genekeys.com", () => {
  for (const b of GENEKEYS_COM) {
    it(b.name, () => {
      expect(activation(birth(b.zone, b.local))).toBe(b.keys);
    });
  }
});

describe("type, profile and authority match the Human Design calculators", () => {
  for (const b of HUMAN_DESIGN) {
    it(b.name, () => {
      const chart = birth(b.zone, b.local);
      const d = analyse(chart);
      expect({ type: d.type, profile: profileOf(chart), authority: d.authority }).toEqual({ type: b.type, profile: b.profile, authority: b.authority });
    });
  }
});

describe("all 26 activations and all 11 spheres for one birth", () => {
  const chart = birth("America/New_York", [1990, 6, 15, 14, 30]);

  it("matches humandesignchart.org body by body, true node included", () => {
    const design = "36.5 6.5 13.3 7.3 34.1 36.3 19.4 41.3 15.4 61.3 58.6 38.6 1.5";
    const personality = "12.2 11.2 19.1 33.1 22.3 16.1 23.1 21.2 53.1 61.4 58.5 38.5 1.3";
    expect(BODIES.map((b) => kl(chart.design[b])).join(" ")).toBe(design);
    expect(BODIES.map((b) => kl(chart.personality[b])).join(" ")).toBe(personality);
  });

  it("matches genekeys.com sphere by sphere", () => {
    const spheres = "12.2 11.2 36.5 6.5 34.1 23.1 21.2 19.4 41.3 15.4 53.1";
    expect(SPHERES.map((s) => kl(sphereOf(chart, s))).join(" ")).toBe(spheres);
  });
});

describe("Love and Prosperity match genekeys.com", () => {
  const LIVE: Array<[string, string]> = [
    ["1960-01-07", "54.2 53.2 57.4 51.4 30.3 9.1 11.3 40.1 32.4 34.2 26.4"],
    ["1960-01-10", "54.5 53.5 32.1 42.1 17.3 9.5 11.5 40.3 32.6 34.2 26.5"],
    ["1960-01-13", "61.2 62.2 32.4 42.4 2.2 5.3 10.2 40.6 50.2 34.3 26.5"],
    ["1960-01-22", "60.6 56.6 28.2 27.2 40.1 11.2 58.3 47.1 28.3 34.5 11.1"],
    ["1975-12-04", "5.1 35.1 64.3 63.3 46.2 50.1 12.5 29.4 35.3 42.4 21.6"],
    ["1988-02-17", "30.4 29.4 14.6 8.6 26.5 17.6 11.5 11.1 50.3 51.6 42.6"],
    ["2003-01-29", "19.2 33.2 44.4 24.4 32.6 11.1 9.3 28.5 48.3 7.4 7.1"],
  ];

  it.each(LIVE)("all 11 spheres for a birth on %s", (date, spheres) => {
    const chart = chartAt(new Date(`${date}T12:00:00Z`));
    expect(SPHERES.map((s) => kl(sphereOf(chart, s))).join(" ")).toBe(spheres);
  });

  it("names the four line words the profiler showed for the first time", () => {
    const words = (date: string, sphere: "culture" | "pearl") => viewOf(chartAt(new Date(`${date}T12:00:00Z`))).prosperity.find((s) => s.sphere === sphere)!.word;
    expect(words("1960-01-13", "culture")).toBe("Unit");
    expect(words("1960-01-22", "culture")).toBe("Society");
    expect(words("1960-01-07", "pearl")).toBe("Charity");
    expect(words("1960-01-10", "pearl")).toBe("Power");
  });

  it("has six words and a tagline for every sphere, and the view carries all three sequences", () => {
    for (const s of SPHERES) {
      expect(LINE_WORDS[s].filter(Boolean)).toHaveLength(6);
      expect(SPHERE_WORDS[s].tagline).toBeTruthy();
    }
    const v = viewOf(chartAt(new Date("1975-12-04T12:00:00Z")));
    expect([v.spheres.length, v.love.length, v.prosperity.length]).toEqual([4, 5, 2]);
    // the Attraction word is the one genekeys.com shows (the page tells it as a pattern's name: see below)
    expect(v.love[0]).toMatchObject({ name: "Attraction", keyLine: "46.2", line: 2, word: "Lust / Passion" });
  });

  it("shows a word that could read as a verdict only as a pattern's name, beside its Human Design name and a kind sentence", () => {
    expect(Array.from(PATTERN_SPHERES).sort()).toEqual(["attraction", "core", "eq"]);
    const verdicts = /Sterility|Fertility|Lust|Promiscuity|Frigidity|Entrapment|Sensuality|Disappointment|Shame|Humour|Repression|Denial|Rejection|Guilt|Isolation|Self-sabotage|Aggression|Apathy|Meanness|Disrespect|Alienation/;
    // a day at a time across two years walks every gate and line of every sphere
    for (let day = 0; day < 730; day += 1) {
      const f = pairFacts(chartAt(new Date(Date.UTC(1980, 0, 1 + day, (day * 7) % 24))), null, { solo: true });
      for (const s of f.people[0].spheres) {
        expect(s.hd, s.sphere).toMatch(/^(Investigator|Hermit|Martyr|Opportunist|Heretic|Role Model)$/);
        expect(s.gk, s.sphere).toBeTruthy();
        if (verdicts.test(s.gk)) {
          expect(s.pattern, `${s.sphere} ${s.gk}`).toBe(true);
          expect(s.about).toMatch(/What helps: /);
        }
        if (s.pattern) expect(s.about).not.toMatch(verdicts);
      }
    }
  });

  it("tells strategy and authority plainly: no hedge, no command, no gift, and said of anyone", () => {
    const lines = [...Object.values(STRATEGY_WORDS).map((w) => w.line), ...Object.values(AUTHORITY_WORDS).map((w) => w.line)];
    for (const line of lines) {
      expect(line).not.toMatch(/In Human Design|is said to|not my claim/);
      expect(line).not.toMatch(/^(Trust|Sleep on|Go with|Wait|Follow|Let|Start|Give|Take|Talk|Listen)/);
      // shown on your chart and on your partner's alike, so never "you"; and a gift in this app is what a guest brings
      expect(line).not.toMatch(/\b(you|your)\b|gift/i);
    }
  });
});

describe("the wheel", () => {
  it("puts gate 25 at the March equinox and 41 at 2 Aquarius", () => {
    expect(gateLine(0).gate).toBe(25);
    expect(gateLine(302)).toEqual({ gate: 41, line: 1 });
    expect(gateLine(301.99).gate).toBe(60);
  });

  it("pairs every gate with one opposite, both ways", () => {
    for (let g = 1; g <= 64; g++) expect(oppositeGate(oppositeGate(g))).toBe(g);
    expect(oppositeGate(25)).toBe(46);
  });

  it("names lines with the Life's Work words", () => {
    expect([1, 2, 3, 4, 5, 6].map(lineWord)).toEqual(["Creator", "Dancer", "Changer", "Server", "Fixer", "Teacher"]);
  });
});

describe("a chart is checked against the sky's own rules", () => {
  const real = birth("Europe/London", [2001, 7, 10, 4, 2]);

  it("passes a real chart, and only the twelve profiles ever appear", () => {
    expect(chartProblems(real)).toEqual([]);
    for (let i = 0; i < 40; i++) {
      const c = chartAt(new Date(Date.UTC(1950, 0, 1) + i * 1_000_003_000));
      expect(chartProblems(c)).toEqual([]);
      expect(PROFILES).toContain(profileOf(c));
    }
  });

  it("refuses an Earth that is not opposite the Sun", () => {
    const bad = structuredClone(real);
    bad.personality.Earth = { gate: 1, line: 3 };
    expect(chartProblems(bad)).toContain("personality Earth is not opposite the Sun.");
  });

  it("refuses a design Sun that is not 88 degrees back", () => {
    const bad = structuredClone(real);
    bad.design.Sun = { ...real.personality.Sun };
    bad.design.Earth = { ...real.personality.Earth };
    expect(chartProblems(bad)).toContain("The design Sun is not 88 degrees behind the personality Sun.");
  });

  it("refuses a line out of range and a missing side", () => {
    const bad = structuredClone(real);
    bad.design.Moon = { gate: 12, line: 7 };
    expect(chartProblems(bad)).toContain("design Moon is not a gate and line.");
    expect(chartProblems({ personality: real.personality })).toHaveLength(1);
  });
});

describe("birth time windows", () => {
  it("finds the London change at 4:05 to the minute", () => {
    const w = resultsAcross({ year: 2001, month: 7, day: 10 }, "Europe/London", 4 * 60 - 28, 4 * 60 + 32, 5);
    expect(w.map((x) => [x.from, x.to, x.result.profile])).toEqual([
      [212, 245, "3/6"],
      [245, 273, "4/6"],
    ]);
  });

  it("gives one window when time does not matter in the span", () => {
    const w = resultsAcross({ year: 1985, month: 1, day: 20 }, "Australia/Adelaide", 9 * 60, 9 * 60 + 20, 5);
    expect(w).toHaveLength(1);
    expect(w[0].result.profile).toBe("4/6");
  });
});

/* ---------------- added for the love story ---------------- */

describe("what the love story shows of a chart", () => {
  const v = viewOf(birth("America/New_York", [1990, 6, 15, 14, 30]));

  it("prints no tagline that speaks of health, healing or prosperity", () => {
    for (const s of [...v.spheres, ...v.love, ...v.prosperity]) {
      if (HIDDEN_TAGLINES.has(s.sphere)) expect(s.tagline).toBeNull();
      else expect(s.tagline).toBe(SPHERE_WORDS[s.sphere].tagline);
    }
    expect([...v.spheres, ...v.love, ...v.prosperity].map((s) => s.tagline ?? "").join(" ")).not.toMatch(/health|healing|prosperity/i);
  });

  it("carries the defined centers and channels analyse finds", () => {
    const d = analyse(birth("America/New_York", [1990, 6, 15, 14, 30]));
    expect(v.centers).toEqual(d.centers);
    expect(v.channels).toEqual(d.channels);
    expect(v.type).toBe("Manifestor");
  });

  it("reads two charts together only as village-os does: lines held, and what each brings", () => {
    const a = viewOf(birth("America/New_York", [1990, 6, 15, 14, 30])); // 2/5
    const b = viewOf(birth("Asia/Tokyo", [1995, 3, 3, 14, 54])); // 1/3
    const p = pairOf(a, b);
    expect(p.held).toEqual([1, 2, 3, 5]);
    expect(p.aFills).toEqual([2, 5]);
    expect(p.bFills).toEqual([1, 3]);
    expect(p.byLine.map((l) => [l.line, l.a, l.b])).toEqual([
      [1, false, true],
      [2, true, false],
      [3, false, true],
      [4, false, false],
      [5, true, false],
      [6, false, false],
    ]);
    expect(p.sameType).toBe(false);
    const same = pairOf(a, a);
    expect(same.aFills).toEqual([]);
    expect(same.held).toEqual([2, 5]);
  });
});
