/*
 * The charts' facts (lane 6a), from first principles: made up charts that hold
 * exactly the gates a case needs, so every kind of "together" finding is
 * proved by construction, not by what the code happened to produce. Then the
 * rules Rye set on 2026-12-04, held over many real skies: both line names on
 * every line, no health and no money claims, no hedge, no birth detail in the
 * facts, and words that follow the site's copy rules.
 */
import { describe, expect, it } from "vitest";
import { pairFacts, type PairFacts } from "../../shared/wedding/love/facts";
import { BODIES, type Activations, type Chart } from "../../shared/wedding/love/geneKeys";
import { chartAt, zonedToUtc } from "../../shared/wedding/love/sky";

/**
 * A chart that holds only the gates given (the rest of its 13 bodies repeat
 * the first gate), with the Sun's lines setting the profile. Not a sky that
 * could exist, which is the point: nothing in it is there by accident.
 */
function made(personality: number[], design: number[] = [], lines: [number, number] = [1, 3]): Chart {
  const side = (gates: number[], line: number): Activations => {
    const g = gates.length ? gates : personality;
    return Object.fromEntries(BODIES.map((b, i) => [b, { gate: g[i % g.length], line: b === "Sun" || b === "Earth" ? line : 1 }])) as Activations;
  };
  return { personality: side(personality, lines[0]), design: side(design, lines[1]) };
}

const together = (f: PairFacts) => f.together!;
const channel = (f: PairFacts, id: string) => together(f).channels.find((c) => c.id === id);
const center = (f: PairFacts, c: string) => together(f).centers.find((x) => x.center === c)!;

describe("two charts together, by construction", () => {
  it("A holds 61 and B holds 24: they complete 61-24 together, and Head and Ajna are defined only together", () => {
    const f = pairFacts(made([61]), made([24]), { theirName: "Robin" });
    const c = channel(f, "61-24")!;
    expect(c).toMatchObject({ kind: "completed", yourGate: 61, theirGate: 24 });
    expect(c.text).toContain("You hold gate 61");
    expect(c.text).toContain("Robin holds gate 24");
    expect(c.text).toContain("complete the channel of awareness");
    expect(center(f, "Head").state).toBe("together");
    expect(center(f, "Ajna").state).toBe("together");
    // alone, neither has a channel or a defined center
    for (const p of f.people) {
      expect(p.channels).toEqual([]);
      expect(p.centers.every((x) => !x.defined)).toBe(true);
      expect(p.type).toBe("Reflector");
    }
    expect(together(f).findings[0].kind).toBe("completed");
  });

  it("the other way round, A holds 24 and B holds 61: still completed, with each gate named for its holder", () => {
    const f = pairFacts(made([24]), made([61]), { theirName: "Robin" });
    expect(channel(f, "61-24")).toMatchObject({ kind: "completed", yourGate: 24, theirGate: 61 });
  });

  it("both have 61-24 whole: shared, familiar ground", () => {
    const f = pairFacts(made([61, 24]), made([24, 61]), { theirName: "Robin" });
    expect(channel(f, "61-24")).toMatchObject({ kind: "shared" });
    expect(channel(f, "61-24")!.text).toContain("You both have the channel of awareness whole");
    expect(center(f, "Head").state).toBe("both");
  });

  it("A has 61-24 whole and B neither gate: A brings it, and B has Head and Ajna open where A has them defined", () => {
    const f = pairFacts(made([61, 24]), made([1]), { theirName: "Robin" });
    expect(channel(f, "61-24")).toMatchObject({ kind: "whole", whole: "you" });
    expect(channel(f, "61-24")!.text).toContain("Robin gets to feel it through you");
    expect(center(f, "Head").state).toBe("you");
    expect(center(f, "Head").about).toContain("Robin takes in your questions");
  });

  it("B has 61-24 whole and A holds gate 24 alone: a compromise, said of A", () => {
    const f = pairFacts(made([24]), made([61, 24]), { theirName: "Robin" });
    expect(channel(f, "61-24")).toMatchObject({ kind: "compromise", whole: "them" });
    expect(channel(f, "61-24")!.text).toContain("you hold only gate 24");
    expect(channel(f, "61-24")!.text).toContain("You may find yourself giving way to Robin's way");
  });

  it("centers no gate of either touches stay open in both, even together", () => {
    const f = pairFacts(made([61]), made([24]), { theirName: "Robin" });
    for (const c of ["Throat", "G", "Heart", "Spleen", "SolarPlexus", "Sacral", "Root"]) expect(center(f, c).state, c).toBe("open");
    expect(together(f).findings.filter((x) => x.kind === "open-both")).toHaveLength(7);
  });

  it("A holds 34 and B holds 20: together they make Sacral to Throat, a Manifesting Generator pair, though neither is one alone", () => {
    const f = pairFacts(made([34]), made([20]), { theirName: "Robin" });
    expect(channel(f, "20-34")).toMatchObject({ kind: "completed", yourGate: 34, theirGate: 20 });
    expect(together(f).type).toBe("Manifesting Generator");
    expect(f.people.map((p) => p.type)).toEqual(["Reflector", "Reflector"]);
  });

  it("no channel at all between two charts gives no channel findings", () => {
    const f = pairFacts(made([1]), made([2]), { theirName: "Robin" });
    expect(together(f).channels).toEqual([]);
  });

  it("a gate in three channels names all three, and says which of them one person has whole", () => {
    // A holds 34 and 57: 34-57 whole; 10 and 20, the far ends of 34's other two channels, are open
    const f = pairFacts(made([34, 57]), null, { solo: true });
    const g34 = f.people[0].gates.find((g) => g.gate === 34)!.about;
    expect(g34).toContain("It sits in 3 channels: the channel of busy now (34 to 20), the channel of living one's convictions (34 to 10) and the channel of instinct and strength (34 to 57).");
    expect(g34).toMatch(/\(34 to 57\)\./);
    expect(g34).toMatch(/You have the channel of [^.]+ whole\./);
    expect(g34).toContain("For the others, the far end (gates 20 and 10) is open in you");
    // a gate with one channel, its far end not held
    const f2 = pairFacts(made([26]), null, { solo: true });
    expect(f2.people[0].gates.find((g) => g.gate === 26)!.about).toContain(
      "It is one end of the channel of passing on what works (26 to 44). The far end, gate 44, is open in you: someone who holds it completes the channel with you.",
    );
    // said of a partner, by name
    const f3 = pairFacts(made([1]), made([20, 57]), { theirName: "Robin" });
    const r20 = f3.people[1].gates.find((g) => g.gate === 20)!.about;
    expect(r20).toContain("Robin has the channel of the inner voice spoken whole.");
    expect(r20).toContain("is open in Robin");
  });

  it("a gate the two of them hold says, for every channel it sits in, what the two of them have of it", () => {
    // A holds 34; Robin holds 20 and 10 (so Robin has 10-20 whole): 34 completes 20-34 and 10-34 together, and 34-57 stays open
    const f = pairFacts(made([34]), made([20, 10]), { theirName: "Robin" });
    const g34 = together(f).gates.find((g) => g.gate === 34)!.about;
    expect(g34).toContain("It sits in 3 channels.");
    expect(g34).toContain("The channel of busy now (34 to 20): you complete it together (your gate 34, Robin's gate 20).");
    expect(g34).toContain("The channel of living one's convictions (34 to 10): you complete it together (your gate 34, Robin's gate 10).");
    expect(g34).toMatch(/\(34 to 57\): its far end, gate 57, is open in both of you\./);
    const g10 = together(f).gates.find((g) => g.gate === 10)!.about;
    expect(g10).toMatch(/\(10 to 20\): Robin has it whole\./);
  });

  it("the six lines: which each brings, which they share, which stay open", () => {
    const f = pairFacts(made([1], [], [2, 5]), made([2], [], [1, 3]), { theirName: "Robin" });
    const t = together(f);
    expect(t.lines.map((l) => [l.line, l.state])).toEqual([
      [1, "them"],
      [2, "you"],
      [3, "them"],
      [4, "open"],
      [5, "you"],
      [6, "open"],
    ]);
    expect(t.held).toEqual([1, 2, 3, 5]);
    expect(t.open).toEqual([4, 6]);
    expect(t.youBring).toEqual([2, 5]);
    expect(t.theyBring).toEqual([1, 3]);
    expect(t.lines[3].text).toMatch(/^Line 4, Opportunist and Server: still open between you\./);
    const same = pairFacts(made([1], [], [2, 5]), made([1], [], [2, 5]), { theirName: "Robin" });
    expect(together(same).lines.filter((l) => l.state === "both").map((l) => l.line)).toEqual([2, 5]);
  });
});

describe("the seam", () => {
  const A = chartAt(zonedToUtc(1990, 6, 15, 14, 30, "America/New_York"));
  const B = chartAt(zonedToUtc(1995, 3, 3, 14, 54, "Asia/Tokyo"));

  it("works for nobody, for one person alone, for one partner waiting on the other, and for two", () => {
    expect(pairFacts(null, null)).toMatchObject({ people: [], together: null });
    const solo = pairFacts(A, null, { solo: true });
    expect(solo.people).toHaveLength(1);
    expect(solo.together).toBeNull();
    expect(solo.people[0].practice.map((p) => p.key)).toEqual(["yes", "ask", "carry", "tired", "try", "land"]);
    expect(JSON.stringify(solo)).not.toMatch(/\b(we|us|our)\b|the two of you|your partner/i);
    const waiting = pairFacts(A, null, { theirName: "Robin" });
    expect(waiting.people.map((p) => p.who)).toEqual(["you"]);
    expect(pairFacts(null, B, { theirName: "Robin" }).people.map((p) => p.who)).toEqual(["them"]);
    const two = pairFacts(A, B, { theirName: "Robin" });
    expect(two.people.map((p) => p.who)).toEqual(["you", "them"]);
    expect(two.together).not.toBeNull();
  });

  it("carries all 26 activations, all 11 spheres with both names, and the Pearl sequence as what is brought", () => {
    const p = pairFacts(A, null, { solo: true }).people[0];
    expect(p.gates).toHaveLength(26);
    expect(p.spheres.map((s) => s.sphere)).toEqual(["lifesWork", "evolution", "radiance", "purpose", "attraction", "iq", "eq", "sq", "core", "culture", "pearl"]);
    expect(p.spheres.find((s) => s.sphere === "pearl")).toMatchObject({ keyLine: "53.1", hd: "Investigator", gk: "Simplicity", tagline: "what is brought that lasts" });
    expect(p.profile).toMatchObject({ code: "2/5" });
    expect(p.profile.lines.map((l) => [l.hd, l.gk])).toEqual([
      ["Hermit", "Dancer"],
      ["Heretic", "Fixer"],
    ]);
  });

  it("never holds a birth date, time, zone or town", () => {
    const text = JSON.stringify(pairFacts(A, B, { theirName: "Robin" }));
    for (const s of ["1990", "1995", "14:30", "14:54", "America", "New_York", "New York", "Tokyo", "Asia/"]) expect(text, s).not.toContain(s);
    const keys = new Set<string>();
    const walk = (v: unknown) => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) (keys.add(k), walk(x));
    };
    walk(JSON.parse(text));
    for (const k of ["date", "time", "zone", "place", "birth", "about_birth"]) expect(keys.has(k), k).toBe(false);
  });

  it("is specific to the charts: two different pairs never get the same practical words", () => {
    const C = chartAt(zonedToUtc(1985, 1, 20, 9, 15, "Australia/Adelaide"));
    const one = pairFacts(A, B, { theirName: "Robin" }).together!.practice;
    const two = pairFacts(B, C, { theirName: "Robin" }).together!.practice;
    for (const key of ["land", "ask", "carry", "tired", "try"] as const) expect(one.find((p) => p.key === key)!.text, key).not.toBe(two.find((p) => p.key === key)!.text);
  });

  it("ties practice to the app where there is a real link: a condition's own question", () => {
    const land = pairFacts(A, B, { theirName: "Robin" }).together!.practice.find((p) => p.key === "land")!;
    expect(land.tie).toMatchObject({ kind: "condition", id: "3", title: "A shared design" });
  });
});

/* ---------------- the wording rules, over many skies ---------------- */

const DASHES = /[–—]/;
const BANNED = [
  "delve", "tapestry", "foster", "leverage", "vibrant", "crucial", "groundbreaking", "transformative", "testament to", "beacon", "unleash", "seamless", "robust",
  "comprehensive", "cutting-edge", "empower", "utilize", "embark", "journey", "join us on", "be part of something", "together we can", "what if", "more than just",
];
const NOT_HERE = /\b(health|healthy|healing|heal|cure|illness|disease|medical|money|income|wealth|prosperity|prosperous|salary|whom to marry)\b|gift|is said to|In Human Design, |not my claim/i;

function ourWords(f: PairFacts): string[] {
  const out: string[] = [];
  const walk = (v: unknown, k: string) => {
    if (typeof v === "string") {
      // the Gene Keys' own line words (Richard Rudd's, as genekeys.com shows them) are names, not our copy
      if (k !== "gk") out.push(v);
    } else if (Array.isArray(v)) v.forEach((x) => walk(x, k));
    else if (v && typeof v === "object") for (const [kk, x] of Object.entries(v)) walk(x, kk);
  };
  walk(f, "");
  return out;
}

describe("every word the facts say", () => {
  const skies = Array.from({ length: 120 }, (_, i) => chartAt(new Date(Date.UTC(1950, 0, 1) + i * 977_003_000)));

  it("keeps to the copy rules and to Rye's: no dash, no exclamation, no banned word, no health or money, no hedge, no gift", () => {
    const seen = new Set<string>();
    for (let i = 0; i < skies.length; i += 2) {
      for (const f of [pairFacts(skies[i], skies[i + 1], { theirName: "Robin" }), pairFacts(skies[i], null, { solo: true })]) for (const s of ourWords(f)) seen.add(s);
    }
    expect(seen.size).toBeGreaterThan(500);
    const bad: string[] = [];
    for (const s of Array.from(seen)) {
      if (DASHES.test(s) || s.includes("!") || NOT_HERE.test(s) || / - /.test(s)) bad.push(s);
      for (const w of BANNED) if (new RegExp(`\\b${w}`, "i").test(s)) bad.push(`${w}: ${s}`);
    }
    expect(bad).toEqual([]);
  });

  it("names every line both ways, wherever a line is shown", () => {
    for (let i = 0; i < skies.length; i += 2) {
      const f = pairFacts(skies[i], skies[i + 1], { theirName: "Robin" });
      for (const p of f.people) {
        for (const l of [...p.spheres, ...p.profile.lines]) {
          expect(l.hd).toMatch(/^(Investigator|Hermit|Martyr|Opportunist|Heretic|Role Model)$/);
          expect(l.gk.length).toBeGreaterThan(2);
          expect(l.about.length).toBeGreaterThan(20);
        }
      }
      for (const l of f.together!.lines) expect(l.text).toContain(`${l.hd} and ${l.gk}`);
    }
  });

  it("speaks to the person reading as you, and of the partner by name", () => {
    const f = pairFacts(skies[0], skies[1], { theirName: "Robin" });
    expect(f.people[0].typeAbout).toMatch(/^You are an? /);
    expect(f.people[1].typeAbout).toMatch(/^Robin is an? /);
    expect(f.people[1].practice.find((p) => p.key === "tired")!.text).toContain("If you notice");
  });

  it("never says you of the partner: on the partner's chart, a sentence with you in it names the partner too", () => {
    const slips = new Set<string>();
    let seen = 0;
    for (let i = 0; i + 1 < skies.length; i++) {
      const robin = pairFacts(skies[i], skies[i + 1], { theirName: "Robin" }).people[1];
      for (const s of ourWords({ ...robin } as unknown as PairFacts)) {
        // quoted speech is one sentence with what is around it
        for (const sentence of s.split(/(?<=[.?:;])\s+(?=[A-Z])/)) {
          seen++;
          if (/\b(you|your|yours|yourself)\b/i.test(sentence) && !sentence.includes("Robin")) slips.add(sentence);
        }
      }
    }
    expect(seen).toBeGreaterThan(5000);
    expect(Array.from(slips)).toEqual([]);
  });

  it("ties the two weekly ideas everyone gets to these two charts: whose clarity comes sooner, and the partner's Radiance", () => {
    const f = pairFacts(skies[0], skies[1], { theirName: "Robin" });
    const [a, b] = f.people;
    const made = f.together!.tries.find((t) => t.startsWith("Make something small by hand"))!;
    const lwA = a.spheres.find((s) => s.sphere === "lifesWork")!, lwB = b.spheres.find((s) => s.sphere === "lifesWork")!;
    expect(made).toContain(`gate ${lwA.gate}`);
    expect(made).toContain(`gate ${lwB.gate}`);
    expect(made).toMatch(/You go first|Robin goes first|on the same day/);
    expect(made).not.toMatch(/books tell|three day/);
    const evening = f.together!.tries.find((t) => t.startsWith("Each evening"))!;
    const rad = b.spheres.find((s) => s.sphere === "radiance")!;
    expect(evening).toContain(`Robin's Radiance is line ${rad.line}, the ${rad.hd}`);
    expect(evening).not.toMatch(/at their deepest/);
    // and over many pairs, neither line reads the same for every couple
    const evenings = new Set<string>(), makes = new Set<string>();
    for (let i = 0; i + 1 < skies.length; i += 2) {
      const t = pairFacts(skies[i], skies[i + 1], { theirName: "Robin" }).together!.tries;
      evenings.add(t.find((x) => x.startsWith("Each evening"))!);
      makes.add(t.find((x) => x.startsWith("Make something"))!);
    }
    expect(evenings.size).toBeGreaterThanOrEqual(6);
    expect(makes.size).toBeGreaterThan(40);
  });
});
