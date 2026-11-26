/*
 * Gene Keys and Human Design, from a chart that is already computed.
 *
 * COPIED FROM village-os (https://github.com/ReGen-Civics/village-os,
 * AGPL-3.0-or-later, Copyright (c) 2026 ReGen Civics and the Village OS
 * contributors), file shared/geneKeys.ts at commit 04e7309e. Kept here: the
 * wheel, the spheres, the profile, type and authority (`analyse`), the chart
 * check, and the words village-os ships for lines, spheres, strategy and
 * authority. Left behind: village-os's HTTP shapes, its guide, session cards,
 * Western signs and "Who complements me" (which needs village-os accounts).
 * Changes here: the Pearl sequence's words are kept but the love story does not
 * show them (they are about prosperity); `pairOf` is new, built only from
 * `fills` and `heldLines` as village-os computes them.
 *
 * Pure: no birth date ever reaches this file. The sky is read in the browser
 * (./sky.ts) and only gates and lines come here.
 *
 * From village-os's notes, kept: the wheel starts gate 41 at 302 degrees
 * (2 Aquarius) and the design moment is the Sun 88 degrees of arc before birth.
 * Both were checked on 2026-10-22 against genekeys.com and humandesignchart.org
 * / arcanepattern.com; server/wedding/loveGeneKeys.test.ts carries those births.
 * The node is the true (osculating) node: the mean node changes type or
 * authority for about 6% of people.
 *
 * The words: the line words are the ones genekeys.com shows; the Gene Keys are
 * the work of Richard Rudd (genekeys.com), and village-os notes that Richard
 * Rudd agreed to Amora using Gene Keys naming. Human Design is the system of Ra
 * Uru Hu (Jovian Archive). The strategy and authority lines began as
 * village-os's plain words; here they are retold in the third person, as what
 * Human Design says ("In Human Design, a Projector is said to..."), never as a
 * command in this site's voice and never as advice on whom to love. A test
 * (loveGeneKeys.test.ts) keeps imperative openers out of every one.
 *
 * Line words that can read as a verdict on a person's body, sexuality,
 * fertility, health or worth are never shown (`HIDDEN_LINE_WORDS`): the
 * Attraction and Core words ("Sterility", "Promiscuity", "Frigidity", "Shame")
 * and the EQ words ("Self-sabotage", "Meanness", "Aggression"). Those spheres
 * show their name and line number only.
 */

export const GENE_KEYS_CALC_VERSION = 1;

/** The 64 gates in wheel order, starting at WHEEL_START_DEG. */
export const WHEEL: readonly number[] = [
  41, 19, 13, 49, 30, 55, 37, 63, 22, 36, 25, 17, 21, 51, 42, 3, 27, 24, 2, 23, 8, 20, 16, 35, 45, 12, 15, 52, 39, 53, 62, 56,
  31, 33, 7, 4, 29, 59, 40, 64, 47, 6, 46, 18, 48, 57, 32, 50, 28, 44, 1, 43, 14, 34, 9, 5, 26, 11, 10, 58, 38, 54, 61, 60,
];
export const WHEEL_START_DEG = 302;
const GATE_DEG = 360 / 64;
const LINE_DEG = GATE_DEG / 6;

export const BODIES = [
  "Sun", "Earth", "NorthNode", "SouthNode", "Moon", "Mercury", "Venus", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune", "Pluto",
] as const;
export type Body = (typeof BODIES)[number];

export interface Activation {
  gate: number;
  line: number;
}
export type Activations = Record<Body, Activation>;
/** Personality is the birth moment; design is the Sun 88 degrees earlier. */
export interface Chart {
  personality: Activations;
  design: Activations;
}

export function normDeg(x: number): number {
  return ((x % 360) + 360) % 360;
}

/** A tropical ecliptic longitude to its gate and line. */
export function gateLine(longitude: number): Activation {
  const p = normDeg(longitude - WHEEL_START_DEG);
  const g = Math.floor(p / GATE_DEG);
  return { gate: WHEEL[g], line: Math.floor((p - g * GATE_DEG) / LINE_DEG) + 1 };
}

const WHEEL_INDEX: Record<number, number> = Object.fromEntries(WHEEL.map((g, i) => [g, i]));
/** The gate on the other side of the wheel. Sun and Earth, and the two nodes, always sit this way. */
export function oppositeGate(gate: number): number {
  return WHEEL[(WHEEL_INDEX[gate] + 32) % 64];
}

/* ---------------- the spheres ---------------- */

export const SPHERES = ["lifesWork", "evolution", "radiance", "purpose", "attraction", "iq", "eq", "sq", "core", "culture", "pearl"] as const;
export type Sphere = (typeof SPHERES)[number];
export type Sequence = "activation" | "venus" | "pearl";

export const SPHERE_SOURCE: Record<Sphere, { side: keyof Chart; body: Body; sequence: Sequence }> = {
  lifesWork: { side: "personality", body: "Sun", sequence: "activation" },
  evolution: { side: "personality", body: "Earth", sequence: "activation" },
  radiance: { side: "design", body: "Sun", sequence: "activation" },
  purpose: { side: "design", body: "Earth", sequence: "activation" },
  attraction: { side: "design", body: "Moon", sequence: "venus" },
  iq: { side: "personality", body: "Venus", sequence: "venus" },
  eq: { side: "personality", body: "Mars", sequence: "venus" },
  sq: { side: "design", body: "Venus", sequence: "venus" },
  core: { side: "design", body: "Mars", sequence: "venus" },
  culture: { side: "design", body: "Jupiter", sequence: "pearl" },
  pearl: { side: "personality", body: "Jupiter", sequence: "pearl" },
};

export function sphereOf(chart: Chart, sphere: Sphere): Activation {
  const s = SPHERE_SOURCE[sphere];
  return chart[s.side][s.body];
}

/** The profile, `2/5`: the personality Sun's line over the design Sun's. */
export function profileOf(chart: Chart): string {
  return `${chart.personality.Sun.line}/${chart.design.Sun.line}`;
}

/** The twelve profiles that exist (the design line is always two or three past the personality line, wrapping at six). */
export const PROFILES: readonly string[] = ["1/3", "1/4", "2/4", "2/5", "3/5", "3/6", "4/6", "4/1", "5/1", "5/2", "6/2", "6/3"];

/* ---------------- Human Design ---------------- */

export const CENTERS = {
  Head: [64, 61, 63],
  Ajna: [47, 24, 4, 17, 43, 11],
  Throat: [62, 23, 56, 35, 12, 45, 33, 8, 31, 20, 16],
  G: [7, 1, 13, 25, 46, 2, 15, 10],
  Heart: [21, 40, 26, 51],
  Spleen: [48, 57, 44, 50, 32, 28, 18],
  SolarPlexus: [36, 22, 37, 6, 49, 55, 30],
  Sacral: [34, 5, 14, 29, 59, 9, 3, 42, 27],
  Root: [53, 60, 52, 19, 39, 41, 58, 38, 54],
} as const;
export type Center = keyof typeof CENTERS;

/** The centers as people read them: "Solar Plexus", "G". */
export const CENTER_NAMES: Record<Center, string> = {
  Head: "Head", Ajna: "Ajna", Throat: "Throat", G: "G", Heart: "Heart", Spleen: "Spleen", SolarPlexus: "Solar Plexus", Sacral: "Sacral", Root: "Root",
};

export const CHANNELS: ReadonlyArray<readonly [number, number]> = [
  [64, 47], [61, 24], [63, 4], [17, 62], [43, 23], [11, 56], [31, 7], [8, 1], [33, 13], [20, 10], [45, 21], [16, 48],
  [20, 57], [12, 22], [35, 36], [20, 34], [25, 51], [2, 14], [15, 5], [46, 29], [10, 34], [10, 57], [26, 44], [37, 40],
  [50, 27], [57, 34], [32, 54], [28, 38], [18, 58], [42, 53], [3, 60], [9, 52], [59, 6], [19, 49], [39, 55], [41, 30],
];

const CENTER_OF: Record<number, Center> = {};
for (const [c, gates] of Object.entries(CENTERS) as Array<[Center, readonly number[]]>) for (const g of gates) CENTER_OF[g] = c;
const MOTORS: readonly Center[] = ["Sacral", "SolarPlexus", "Heart", "Root"];

export function centerOf(gate: number): Center | undefined {
  return CENTER_OF[gate];
}

export const HD_TYPES = ["Generator", "Manifesting Generator", "Projector", "Manifestor", "Reflector"] as const;
export type HdType = (typeof HD_TYPES)[number];
export const AUTHORITIES = ["Emotional", "Sacral", "Splenic", "Ego Manifested", "Ego Projected", "Self-Projected", "Mental", "Lunar"] as const;
export type Authority = (typeof AUTHORITIES)[number];

export interface Design {
  type: HdType;
  authority: Authority;
  channels: string[];
  centers: Center[];
}

/**
 * Type and authority from the 26 activations. A motor reaches the Throat
 * through ANY chain of defined channels, not only a direct one.
 */
export function analyse(chart: Chart): Design {
  const set = new Set<number>();
  for (const side of ["personality", "design"] as const) for (const b of BODIES) set.add(chart[side][b].gate);
  const channels = CHANNELS.filter(([a, b]) => set.has(a) && set.has(b));
  const defined = new Set<Center>();
  const adj = new Map<Center, Set<Center>>();
  for (const [a, b] of channels) {
    const x = CENTER_OF[a], y = CENTER_OF[b];
    defined.add(x); defined.add(y);
    if (!adj.has(x)) adj.set(x, new Set());
    if (!adj.has(y)) adj.set(y, new Set());
    adj.get(x)!.add(y); adj.get(y)!.add(x);
  }
  const reaches = (from: Center, to: Center): boolean => {
    const seen = new Set([from]);
    const queue = [from];
    while (queue.length) {
      const c = queue.shift()!;
      if (c === to) return true;
      for (const n of Array.from(adj.get(c) ?? [])) if (!seen.has(n)) { seen.add(n); queue.push(n); }
    }
    return false;
  };
  const motorToThroat = defined.has("Throat") && MOTORS.some((m) => defined.has(m) && reaches(m, "Throat"));
  let type: HdType;
  if (defined.size === 0) type = "Reflector";
  else if (defined.has("Sacral")) type = motorToThroat ? "Manifesting Generator" : "Generator";
  else type = motorToThroat ? "Manifestor" : "Projector";
  let authority: Authority;
  if (type === "Reflector") authority = "Lunar";
  else if (defined.has("SolarPlexus")) authority = "Emotional";
  else if (defined.has("Sacral")) authority = "Sacral";
  else if (defined.has("Spleen")) authority = "Splenic";
  else if (defined.has("Heart")) authority = adj.get("Heart")?.has("Throat") ? "Ego Manifested" : "Ego Projected";
  else if (defined.has("G") && adj.get("G")?.has("Throat")) authority = "Self-Projected";
  else authority = "Mental";
  return {
    type,
    authority,
    channels: channels.map(([a, b]) => `${a}-${b}`),
    centers: (Object.keys(CENTERS) as Center[]).filter((c) => defined.has(c)),
  };
}

/* ---------------- checking a chart ---------------- */

function isActivation(v: unknown): v is Activation {
  const a = v as Activation;
  return !!a && Number.isInteger(a.gate) && a.gate >= 1 && a.gate <= 64 && Number.isInteger(a.line) && a.line >= 1 && a.line <= 6;
}

/** Everything wrong with a chart, or an empty list. These are facts of the sky. */
export function chartProblems(chart: unknown): string[] {
  const c = chart as Chart;
  const problems: string[] = [];
  if (!c || typeof c !== "object" || !c.personality || !c.design) return ["The chart needs a personality and a design side."];
  for (const side of ["personality", "design"] as const) {
    for (const b of BODIES) if (!isActivation(c[side][b])) problems.push(`${side} ${b} is not a gate and line.`);
  }
  if (problems.length) return problems;
  for (const side of ["personality", "design"] as const) {
    const s = c[side];
    if (s.Earth.gate !== oppositeGate(s.Sun.gate) || s.Earth.line !== s.Sun.line) problems.push(`${side} Earth is not opposite the Sun.`);
    if (s.SouthNode.gate !== oppositeGate(s.NorthNode.gate) || s.SouthNode.line !== s.NorthNode.line) problems.push(`${side} South Node is not opposite the North Node.`);
  }
  const lineIndex = (a: Activation) => WHEEL_INDEX[a.gate] * 6 + (a.line - 1);
  const back = (lineIndex(c.personality.Sun) - lineIndex(c.design.Sun) + 384) % 384;
  if (back !== 93 && back !== 94) problems.push("The design Sun is not 88 degrees behind the personality Sun.");
  return problems;
}

/* ---------------- the words village-os ships ---------------- */

/** The words genekeys.com shows for each line, per sphere (village-os read them off the profiler). */
export const LINE_WORDS: Record<Sphere, readonly string[]> = {
  lifesWork: ["Creator", "Dancer", "Changer", "Server", "Fixer", "Teacher"],
  evolution: ["Self & Empowerment", "Passion & Relationship", "Energy & Experience", "Love & Community", "Power & Projection", "Education & Surrender"],
  radiance: ["Solitude", "Marriage", "Interaction", "Friendship", "Impact", "Nurture"],
  purpose: ["Physicality", "Posture", "Movement", "Breath", "Voice", "Intent"],
  attraction: ["Sterility / Fertility", "Lust / Passion", "Promiscuity / Playfulness", "Frigidity / Romance", "Entrapment / Sensuality", "Disappointment / Innocence"],
  iq: ["The Contemplative mind", "The Brilliant mind", "The Flexible mind", "The Influential mind", "The Practical mind", "The Objective mind"],
  eq: ["Self-esteem / Self-sabotage", "Courtesy / Aggression", "Sympathy / Apathy", "Kindness / Meanness", "Respect / Disrespect", "Reverence / Alienation"],
  sq: ["Certainty", "Freedom", "Pleasure", "Belonging", "Mentoring", "Patience"],
  core: ["Repression / Honesty", "Denial / Ease", "Shame / Humour", "Rejection / Gentleness", "Guilt / Forgiveness", "Isolation / Care"],
  culture: ["Individual", "Partnership", "Unit", "Network", "Society", "System"],
  pearl: ["Simplicity", "Recognition", "Celebration", "Charity", "Power", "Nature"],
};

/** The one word for a line wherever a single word is needed (the Life's Work six). */
export function lineWord(line: number): string {
  return LINE_WORDS.lifesWork[line - 1] ?? "";
}

/**
 * Sphere names and one-line taglines as village-os ships them. The four
 * Activation taglines are Richard Rudd's, as genekeys.com prints them; the
 * others are village-os's (Amora's) own. The love story leaves out the taglines
 * that speak of health or healing (`HIDDEN_TAGLINES`), since this site gives no
 * health word of its own.
 */
export const SPHERE_WORDS: Record<Sphere, { name: string; tagline: string | null }> = {
  lifesWork: { name: "Life's Work", tagline: "what I'm here to do" },
  evolution: { name: "Evolution", tagline: "what I'm here to learn" },
  radiance: { name: "Radiance", tagline: "what keeps me healthy" },
  purpose: { name: "Purpose", tagline: "what deeply fulfills me" },
  attraction: { name: "Attraction", tagline: "who and what I draw to me" },
  iq: { name: "IQ", tagline: "how my mind works best" },
  eq: { name: "EQ", tagline: "how I meet other people's feelings" },
  sq: { name: "SQ", tagline: "how my heart opens" },
  core: { name: "Core", tagline: "where my deepest healing lies" },
  culture: { name: "Culture", tagline: "how I serve the whole" },
  pearl: { name: "Pearl", tagline: "where my prosperity comes from" },
};
/** Taglines the love story does not print: they speak of health, healing or prosperity. */
export const HIDDEN_TAGLINES: ReadonlySet<Sphere> = new Set<Sphere>(["radiance", "core", "pearl"]);
/**
 * Spheres whose line words are never shown, only the line number: beside a
 * partner's name they read as a verdict on a person's body, sexuality,
 * fertility or worth ("Promiscuity", "Frigidity", "Sterility / Fertility",
 * "Shame", "Meanness", "Self-sabotage").
 */
export const HIDDEN_LINE_WORDS: ReadonlySet<Sphere> = new Set<Sphere>(["attraction", "core", "eq"]);

export const STRATEGY_WORDS: Record<HdType, { strategy: string; line: string }> = {
  Generator: { strategy: "Respond", line: "In Human Design, a Generator is said to do best by responding to what life brings, and to know by what lights them up." },
  "Manifesting Generator": { strategy: "Respond, then inform", line: "In Human Design, a Manifesting Generator is said to respond first, then let people know what they are starting." },
  Projector: { strategy: "Wait for the invitation", line: "In Human Design, a Projector is said to be best received when invited." },
  Manifestor: { strategy: "Inform", line: "In Human Design, a Manifestor is said to start things, and to let people know first so they can make room." },
  Reflector: { strategy: "Wait a moon", line: "In Human Design, a Reflector is said to give big choices a full cycle of the moon." },
};

export const AUTHORITY_WORDS: Record<Authority, { name: string; line: string }> = {
  Emotional: { name: "Emotional", line: "In Human Design, an Emotional authority is said to find clarity over time, not in the moment." },
  Sacral: { name: "Sacral", line: "In Human Design, a Sacral authority is said to answer with the gut's yes or no, in the moment." },
  Splenic: { name: "Splenic", line: "In Human Design, a Splenic authority is said to know by a quiet first hunch." },
  "Ego Manifested": { name: "Ego", line: "In Human Design, an Ego authority is said to know by what the heart truly wants." },
  "Ego Projected": { name: "Ego", line: "In Human Design, an Ego authority is said to know by what the heart truly wants." },
  "Self-Projected": { name: "Self", line: "In Human Design, a Self authority is said to find clarity by hearing themselves speak." },
  Mental: { name: "Outer", line: "In Human Design, an Outer authority is said to find clarity by talking things over with trusted people, somewhere that feels right." },
  Lunar: { name: "Lunar", line: "In Human Design, a Lunar authority is said to take a full cycle of the moon before choosing." },
};

/** Richard Rudd's own site, where village-os sends a person to go deeper. */
export const GENE_KEYS_SITE = "https://genekeys.com/free-profile/";

/** "a Manifestor", "an Emotional". */
export function withArticle(word: string): string {
  return `${/^[AEIOU]/.test(word) ? "an" : "a"} ${word}`;
}

/* ---------------- what a reader sees of a chart ---------------- */

export interface SphereView {
  sphere: Sphere;
  name: string;
  tagline: string | null;
  /** "12.2" */
  keyLine: string;
  gate: number;
  line: number;
  /** the word genekeys.com shows for this line in this sphere, or "" where it is never shown (`HIDDEN_LINE_WORDS`) */
  word: string;
}

export interface GeneKeysView {
  profile: string;
  /** the two profile lines as one word each, "Dancer · Fixer" */
  names: string;
  lines: [number, number];
  /** the Activation Sequence: Life's Work, Evolution, Radiance, Purpose */
  spheres: SphereView[];
  /** the Venus Sequence: Attraction, IQ, EQ, SQ, Core */
  love: SphereView[];
  /** the Pearl Sequence: Culture, Pearl (computed, not shown in the love story) */
  prosperity: SphereView[];
  type: HdType;
  strategy: string;
  strategyLine: string;
  authority: Authority;
  authorityName: string;
  authorityLine: string;
  /** the defined centers and channels, as `analyse` finds them */
  centers: Center[];
  channels: string[];
}

export const SHOWN_SPHERES: readonly Sphere[] = ["lifesWork", "evolution", "radiance", "purpose"];
export const LOVE_SPHERES: readonly Sphere[] = ["attraction", "iq", "eq", "sq", "core"];
export const PROSPERITY_SPHERES: readonly Sphere[] = ["culture", "pearl"];

/** Attraction follows the design Moon, which changes line every couple of hours: a chosen birth time may misread it. */
export const MOON_SPHERES: ReadonlySet<Sphere> = new Set<Sphere>(["attraction"]);

function sphereView(chart: Chart, sphere: Sphere): SphereView {
  const act = sphereOf(chart, sphere);
  return {
    sphere,
    name: SPHERE_WORDS[sphere].name,
    tagline: HIDDEN_TAGLINES.has(sphere) ? null : SPHERE_WORDS[sphere].tagline,
    keyLine: `${act.gate}.${act.line}`,
    gate: act.gate,
    line: act.line,
    word: HIDDEN_LINE_WORDS.has(sphere) ? "" : (LINE_WORDS[sphere][act.line - 1] ?? ""),
  };
}

export function viewOf(chart: Chart): GeneKeysView {
  const design = analyse(chart);
  const p = chart.personality.Sun.line, d = chart.design.Sun.line;
  const s = STRATEGY_WORDS[design.type], a = AUTHORITY_WORDS[design.authority];
  return {
    profile: profileOf(chart),
    names: `${lineWord(p)} · ${lineWord(d)}`,
    lines: [p, d],
    spheres: SHOWN_SPHERES.map((sphere) => sphereView(chart, sphere)),
    love: LOVE_SPHERES.map((sphere) => sphereView(chart, sphere)),
    prosperity: PROSPERITY_SPHERES.map((sphere) => sphereView(chart, sphere)),
    type: design.type,
    strategy: s.strategy,
    strategyLine: s.line,
    authority: design.authority,
    authorityName: a.name,
    authorityLine: a.line,
    centers: design.centers,
    channels: design.channels,
  };
}

/* ---------------- two charts together ---------------- */

/** The lines a set of people holds between them, lowest first (village-os, client/src/components/geneKeys/shownLines.ts). */
export function heldLines(views: ReadonlyArray<GeneKeysView | null>): number[] {
  const held = new Set<number>();
  for (const v of views) for (const l of v?.lines ?? []) held.add(l);
  return Array.from(held).sort((a, b) => a - b);
}

/** The lines one person carries that the other does not, lowest first (village-os, `complementsFor`). */
export function fills(view: GeneKeysView, other: GeneKeysView): number[] {
  return Array.from(new Set(view.lines)).filter((l) => !other.lines.includes(l)).sort((a, b) => a - b);
}

export interface Pair {
  /** the lines held between the two, lowest first */
  held: number[];
  /** for each of the six lines (index 0 is line 1): whether a, b, both or neither holds it */
  byLine: { line: number; word: string; a: boolean; b: boolean }[];
  /** what each brings that the other does not carry */
  aFills: number[];
  bFills: number[];
  sameType: boolean;
}

/** All the village-os code says about two charts together: who holds which of the six lines, and what each brings the other. */
export function pairOf(a: GeneKeysView, b: GeneKeysView): Pair {
  return {
    held: heldLines([a, b]),
    byLine: [1, 2, 3, 4, 5, 6].map((line) => ({ line, word: lineWord(line), a: a.lines.includes(line), b: b.lines.includes(line) })),
    aFills: fills(a, b),
    bFills: fills(b, a),
    sameType: a.type === b.type,
  };
}
