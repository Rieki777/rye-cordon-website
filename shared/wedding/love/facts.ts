/*
 * Everything the charts page says, as structured facts (lane 6a, 2026-12-04).
 *
 * `pairFacts` is the one seam between a chart and anything that tells it: the
 * page renders from it, and a later reading written by a language model (lane
 * 6b) is to be given the same facts, so the screen and the reading can never
 * disagree. It is pure. It takes charts (gates and lines only) and the names
 * the two people go by on the page; it never sees, and so can never return, a
 * birth date, time, zone or town.
 *
 * The voice is Rye's ruling of 2026-12-04: personal, to "you" and "the two of
 * you", about the read and how it relates to co-creating a space of love. No
 * health and no money claims. The Pearl sequence is told as what a person
 * brings and serves, never as income.
 */

import { CONDITIONS } from "../copy";
import {
  GENE_KEYS_SITE, AUTHORITY_WORDS, BODIES, CENTERS, CENTER_NAMES, CHANNELS, LINE_WORDS, MOON_SPHERES, SPHERES, SPHERE_SOURCE, SPHERE_WORDS, STRATEGY_WORDS,
  analyse, analyseGates, centerOf, gatesOf, lineWord, profileOf, sphereOf, withArticle,
  type Authority, type Body, type Center, type Chart, type HdType, type Sequence, type Sphere,
} from "./geneKeys";
import { AUTHORITY_PACE, CENTER_WORDS, CHANNEL_ABOUT, CREDITS, GATES, HD_LINES, LINE_BETWEEN, PATTERN_SPHERES, SPHERE_LINE_ABOUT, SPHERE_TAGLINE, TYPE_WORDS } from "./readings";

export const FACTS_VERSION = 1;

/* ---------------- the shapes ---------------- */

/** A line with both its names: Human Design's (Ra Uru Hu) and the Gene Keys word (Richard Rudd). */
export interface LineFact {
  line: number;
  /** "Hermit" */
  hd: string;
  /** "Dancer" (in a sphere, that sphere's word; for Attraction, Core and EQ a pattern's name such as "Lust / Passion") */
  gk: string;
  /** one plain line about it */
  about: string;
}

export interface SphereFact extends LineFact {
  sphere: Sphere;
  name: string;
  tagline: string;
  sequence: Sequence;
  gate: number;
  /** "12.2" */
  keyLine: string;
  /** the gate's own theme, in our words */
  gateTheme: string;
  /** true for Attraction, Core and EQ: `gk` is the name Gene Keys gives a pattern, never a label for the person */
  pattern: boolean;
  /** read from the Moon, which moves fast: a rough birth time may misread it */
  moon: boolean;
}

export type Side = "personality" | "design";

export interface GateFact {
  side: Side;
  body: Body;
  gate: number;
  line: number;
  center: Center;
  theme: string;
  /** the sentence a tap shows */
  about: string;
}

export interface CenterFact {
  center: Center;
  name: string;
  defined: boolean;
  /** the gates this person holds in it */
  gates: number[];
  about: string;
}

export interface ChannelFact {
  /** "61-24" */
  id: string;
  gates: [number, number];
  centers: [Center, Center];
  title: string;
  about: string;
}

export type PracticeKey = "yes" | "ask" | "land" | "carry" | "tired" | "try";
/** Where in Space of Love a point leads. */
export type AppTie = { kind: "condition"; id: string; title: string; question: string } | { kind: "meeting" } | { kind: "design" };

export interface PracticePoint {
  key: PracticeKey;
  text: string;
  tie?: AppTie;
}

export interface PersonFacts {
  /** "you" is the person reading; "them" is their partner */
  who: "you" | "them";
  name: string;
  type: HdType;
  typeAbout: string;
  strategy: string;
  strategyLine: string;
  authority: Authority;
  authorityName: string;
  authorityLine: string;
  profile: { code: string; lines: [LineFact, LineFact]; about: string };
  /** all eleven: Activation, Venus (love) and Pearl sequences */
  spheres: SphereFact[];
  /** all 26 activations */
  gates: GateFact[];
  centers: CenterFact[];
  channels: ChannelFact[];
  offTrack: string;
  onTrack: string;
  /** keyed practical points: yes, ask, carry, tired, try */
  practice: PracticePoint[];
  /** small things to try this week, every one from this chart */
  tries: string[];
}

export type FindingKind = "line" | "completed" | "shared" | "whole" | "compromise" | "together-center" | "open-both" | "carried-center" | "type";

export interface Finding {
  key: string;
  kind: FindingKind;
  text: string;
}

export type LineState = "both" | "you" | "them" | "open";

export interface TogetherChannel extends ChannelFact {
  kind: "completed" | "shared" | "whole" | "compromise";
  /** who has it whole, for "whole" and "compromise" */
  whole?: "you" | "them";
  /** for "completed": the gate each of you holds */
  yourGate?: number;
  theirGate?: number;
  text: string;
}

export interface TogetherCenter {
  center: Center;
  name: string;
  state: "both" | "you" | "them" | "together" | "open";
  about: string;
}

export interface TogetherFacts {
  lines: (LineFact & { state: LineState; text: string })[];
  held: number[];
  open: number[];
  youBring: number[];
  theyBring: number[];
  channels: TogetherChannel[];
  centers: TogetherCenter[];
  /** gates either of you holds, with who */
  gates: { gate: number; you: boolean; them: boolean; theme: string; about: string }[];
  /** the type the two charts make together */
  type: HdType;
  findings: Finding[];
  practice: PracticePoint[];
  tries: string[];
}

export interface PairFacts {
  version: number;
  people: PersonFacts[];
  together: TogetherFacts | null;
  credits: { short: string[]; link: string; url: string; sources: string[] };
}

/* ---------------- a little grammar ---------------- */

interface Who {
  name: string;
  you: boolean;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** a name inside a sentence: "your co-designer" rather than "Your co-designer" */
const mid = (name: string) => (/^Your /.test(name) ? `your ${name.slice(5)}` : name);
const subj = (w: Who) => (w.you ? "you" : mid(w.name));
const Subj = (w: Who) => cap(subj(w));
const poss = (w: Who) => (w.you ? "your" : `${mid(w.name)}'s`);
const Poss = (w: Who) => cap(poss(w));
const vb = (w: Who, you: string, they: string) => (w.you ? you : they);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

const cond = (id: string): AppTie => {
  const c = CONDITIONS.find((x) => x.id === id)!;
  return { kind: "condition", id, title: c.title, question: c.question };
};

/* ---------------- one person ---------------- */

export function lineFact(line: number): LineFact {
  return { line, hd: HD_LINES[line].name, gk: lineWord(line), about: HD_LINES[line].about };
}


function sphereFact(chart: Chart, sphere: Sphere): SphereFact {
  const a = sphereOf(chart, sphere);
  return {
    sphere,
    name: SPHERE_WORDS[sphere].name,
    tagline: SPHERE_TAGLINE[sphere],
    sequence: SPHERE_SOURCE[sphere].sequence,
    gate: a.gate,
    line: a.line,
    keyLine: `${a.gate}.${a.line}`,
    hd: HD_LINES[a.line].name,
    gk: LINE_WORDS[sphere][a.line - 1],
    about: SPHERE_LINE_ABOUT[sphere][a.line - 1],
    gateTheme: GATES[a.gate].theme,
    pattern: PATTERN_SPHERES.has(sphere),
    moon: MOON_SPHERES.has(sphere),
  };
}

const BODY_NAME: Record<Body, string> = {
  Sun: "Sun", Earth: "Earth", NorthNode: "North Node", SouthNode: "South Node", Moon: "Moon", Mercury: "Mercury", Venus: "Venus", Mars: "Mars",
  Jupiter: "Jupiter", Saturn: "Saturn", Uranus: "Uranus", Neptune: "Neptune", Pluto: "Pluto",
};
export const bodyName = (b: Body) => BODY_NAME[b];

/** What the two sides mean, said plainly. */
export const SIDE_WORDS: Record<Side, string> = {
  personality: "the side you know in yourself, from the moment of birth",
  design: "the side others often see before you do, from about three months before birth",
};

function sideOf(w: Who, side: Side): string {
  if (side === "personality") return w.you ? "the side you know in yourself" : `the side ${mid(w.name)} knows in themselves`;
  return w.you ? "the side others often see in you first" : `the side others often see in ${mid(w.name)} first`;
}

function personGates(w: Who, chart: Chart, held: Set<number>, channels: ChannelFact[], spheres: SphereFact[]): GateFact[] {
  const out: GateFact[] = [];
  for (const side of ["personality", "design"] as const) {
    for (const body of BODIES) {
      const { gate, line } = chart[side][body];
      const center = centerOf(gate)!;
      const parts = [`Gate ${gate}, line ${line}: ${GATES[gate].theme}. In ${poss(w)} ${CENTER_NAMES[center]}, on ${sideOf(w, side)}, from the ${BODY_NAME[body]}.`, GATES[gate].about];
      parts.push(gateChannels(w, gate, channels));
      const sp = spheres.filter((s) => s.gate === gate && SPHERE_SOURCE[s.sphere].side === side && SPHERE_SOURCE[s.sphere].body === body);
      if (sp.length) parts.push(`It is ${poss(w)} ${list(sp.map((s) => s.name))} in the Gene Keys.`);
      out.push({ side, body, gate, line, center, theme: GATES[gate].theme, about: parts.join(" ") });
    }
  }
  return out;
}

/** Every channel a gate sits in (one for most, three for gates 10, 20, 34 and 57), as "a-b" ids. */
export function channelsOfGate(gate: number): string[] {
  return CHANNELS.filter(([x, y]) => x === gate || y === gate).map(([x, y]) => `${x}-${y}`);
}
const farEnd = (id: string, gate: number) => id.split("-").map(Number).find((g) => g !== gate)!;
/** "the channel of busy now (34 to 20)": named from the gate being read, out to its far end */
const chName = (id: string, from: number) => `the channel of ${CHANNEL_ABOUT[id].title} (${from} to ${farEnd(id, from)})`;

/** What a gate's channels are to one person: every one named, and which of them they have whole. */
function gateChannels(w: Who, gate: number, channels: ChannelFact[]): string {
  const all = channelsOfGate(gate);
  const whole = all.filter((id) => channels.some((c) => c.id === id));
  const rest = all.filter((id) => !whole.includes(id));
  const them = w.you ? "you" : mid(w.name);
  const parts: string[] = [];
  if (all.length === 1) {
    const id = all[0];
    if (whole.length) parts.push(`It is one end of ${chName(id, gate)}, which ${subj(w)} ${vb(w, "have", "has")} whole.`);
    else parts.push(`It is one end of ${chName(id, gate)}. The far end, gate ${farEnd(id, gate)}, is open in ${them}: someone who holds it completes the channel with ${w.you ? "you" : "them"}.`);
    return parts.join(" ");
  }
  parts.push(`It sits in ${all.length} channels: ${list(all.map((id) => chName(id, gate)))}.`);
  if (whole.length === all.length) parts.push(`${Subj(w)} ${vb(w, "have", "has")} all ${all.length} whole.`);
  else if (whole.length) parts.push(`${Subj(w)} ${vb(w, "have", "has")} ${list(whole.map((id) => `the channel of ${CHANNEL_ABOUT[id].title}`))} whole.`);
  else parts.push(`${Subj(w)} ${vb(w, "have", "has")} none of them whole.`);
  if (rest.length) {
    const far = rest.map((id) => farEnd(id, gate));
    parts.push(
      `${whole.length ? "For the other" + (rest.length > 1 ? "s" : "") : "For each"}, the far end (gate${far.length > 1 ? "s" : ""} ${list(far.map(String))}) is open in ${them}: someone who holds ${far.length > 1 ? "one" : "it"} completes that channel with ${w.you ? "you" : "them"}.`,
    );
  }
  return parts.join(" ");
}

function channelFact(id: string): ChannelFact {
  const [a, b] = id.split("-").map(Number) as [number, number];
  return { id, gates: [a, b], centers: [centerOf(a)!, centerOf(b)!], title: CHANNEL_ABOUT[id].title, about: CHANNEL_ABOUT[id].about };
}

const CARRY_ORDER: Center[] = ["SolarPlexus", "Sacral", "G", "Heart", "Root", "Head", "Ajna", "Spleen", "Throat"];

function yesText(w: Who, a: Authority): string {
  switch (a) {
    case "Emotional":
      return `${Poss(w)} clear yes comes over time, not in the moment. Feelings rise and fall like a wave; the yes that still feels right after ${vb(w, "you have", "they have")} slept on it, once or a few times, is the real one.`;
    case "Sacral":
      return `${Poss(w)} clear yes is in the gut, right now: a sound, a lift, a pull toward. If the answer needs a long think, it is not yet a yes.`;
    case "Splenic":
      return `${Poss(w)} clear yes is a quiet first hunch that speaks once and does not repeat itself. Notice it the first time, before the mind argues.`;
    case "Ego Manifested":
    case "Ego Projected":
      return `${Poss(w)} clear yes is what the heart truly wants and will stand behind. If ${subj(w)} would not promise it, it is not a yes.`;
    case "Self-Projected":
      return `${Poss(w)} clear yes comes from hearing ${vb(w, "yourself", "themselves")} say it. Talking it through with someone who only listens shows ${w.you ? "you" : "them"} what is true.`;
    case "Mental":
      return `${Poss(w)} clear yes comes from talking it over with trusted people, in a place that feels right, and hearing what ${subj(w)} ${vb(w, "say", "says")}. It is never a snap decision.`;
    case "Lunar":
      return `${Poss(w)} clear yes takes about a month, a full turn of the moon. Big choices get that long, talked over along the way with people ${subj(w)} ${vb(w, "trust", "trusts")}.`;
  }
}

function askText(w: Who, o: Who | null, t: HdType, a: Authority): string {
  const O = o ? cap(subj(o)) : "";
  let s: string;
  if (t === "Generator" || t === "Manifesting Generator") {
    s = w.you
      ? o
        ? `${O} gets truer answers from you with yes or no questions: "Do you want to plant the hedge on Saturday?" works better than "What should we do this weekend?"`
        : `Put choices to yourself as yes or no questions, one at a time, and listen for the gut's answer.`
      : `Ask ${mid(w.name)} yes or no questions: "Do you want to plant the hedge on Saturday?" gets a truer answer than "What should we do this weekend?"`;
    if (t === "Manifesting Generator") s += w.you ? ` Moving fast comes naturally to you; say what you are starting before you start.` : ` ${cap(mid(w.name))} moves fast; ask them to say what they are starting before they start.`;
  } else if (t === "Projector") {
    s = w.you
      ? o
        ? `You are heard best when asked. Tell ${mid(o.name)} that an invitation, like "Would you look at the water plan and tell me what you see?", gets your clearest guidance.`
        : `Your guidance lands best when someone asks for it. Notice who invites you in, on the land and off it.`
      : `Invite ${mid(w.name)} rather than tell: "Would you look at the water plan and tell me what you see?" ${cap(poss(w))} guidance lands when it is asked for.`;
  } else if (t === "Manifestor") {
    s = w.you
      ? o
        ? `You do best free to start things. Tell ${mid(o.name)} before you begin, and ask what they need from you in return; it saves you both surprises.`
        : `You do best free to start things. Tell the people it touches before you begin, and the way clears.`
      : `${cap(mid(w.name))} does best free to start things. Ask ${mid(w.name)} to tell you before they begin, and say what you need in return.`;
  } else {
    s = w.you
      ? o
        ? `You need time and the right surroundings. Ask ${mid(o.name)} to bring things to you early, and to ask how a place feels to you rather than what you think.`
        : `You need time and the right surroundings. Bring big questions to yourself early, and notice how each place feels.`
      : `Bring things to ${mid(w.name)} early and give time. Ask how a place feels to them: they read the people and places around them.`;
  }
  if (a === "Emotional") s += w.you ? (o ? ` And ask ${mid(o.name)} never to need your answer on the spot.` : ` And never give an answer on the spot.`) : ` And never ask for an answer on the spot.`;
  return s;
}

function carryText(w: Who, centers: CenterFact[]): string {
  const open = CARRY_ORDER.filter((c) => !centers.find((x) => x.center === c)!.defined);
  const defined = (Object.keys(CENTERS) as Center[]).filter((c) => centers.find((x) => x.center === c)!.defined);
  if (!open.length) return `Every center is defined in ${w.you ? "you" : mid(w.name)}: ${subj(w)} ${vb(w, "carry", "carries")} little that is not ${w.you ? "your own" : "their own"}, and others can count on ${w.you ? "you" : "them"} to be the same from day to day.`;
  const top = open.slice(0, 3);
  const parts = [
    `${Subj(w)} ${vb(w, "tend", "tends")} to carry what comes in through the open ${list(top.map((c) => CENTER_NAMES[c]))}. ${CENTER_WORDS[top[0]].open}`,
    `What to hand back: ${list(top.map((c) => CENTER_WORDS[c].handOver))}.`,
  ];
  if (defined.length) parts.push(`What others can count on in ${w.you ? "you" : "them"}: a steady ${list(defined.slice(0, 3).map((c) => CENTER_WORDS[c].short))}.`);
  return parts.join(" ");
}

function tiredText(w: Who, t: HdType): string {
  const tw = TYPE_WORDS[t];
  const why: Record<HdType, string> = {
    Generator: `It usually means ${vb(w, "you said", "they said")} yes to something the gut never chose. Stop, rest, and wait for something worth answering.`,
    "Manifesting Generator": `It usually means skipping steps, or starting without telling anyone. Go back for the step that was missed.`,
    Projector: `It usually means working without being invited, or past the energy there is. Rest before tired, and lie down before worn out.`,
    Manifestor: `It usually comes from being blocked or surprised by others. Telling people first keeps the way clear.`,
    Reflector: `It usually comes from the wrong place or the wrong people. A change of surroundings does more than effort.`,
  };
  let s = `When ${subj(w)} ${vb(w, "are", "is")} worn out or off track, the sign is ${tw.offTrack}. ${why[t]} When it goes well, it feels like ${tw.onTrack}.`;
  if (!w.you) s += ` If you notice ${tw.offTrack} in ${mid(w.name)}, name it gently and suggest stopping for the day.`;
  return s;
}

const TYPE_TRY: Record<HdType, (o: string) => string> = {
  Generator: (o) => `For one day, say your gut's sounds out loud${o ? ` to ${o}` : ""}: an "mm hmm" for yes, an "unh unh" for no. Notice how often you already knew.`,
  "Manifesting Generator": () => `Pick one task on the land and do every step of it, slowly, without skipping one.`,
  Projector: (o) => `Ask ${o || "someone you trust"} for one invitation this week: to look at the design and say what you see.`,
  Manifestor: (o) => `Before each thing you start this week, tell ${o || "the people it touches"} in one line.`,
  Reflector: () => `Visit the land, or the place you hope for, at the new moon and again at the full moon, and note how it feels each time.`,
};

const AUTH_TRY: Record<Authority, (o: string) => string> = {
  Emotional: () => `Hold one question about the land for three nights before answering, and see whether the answer changes.`,
  Sacral: (o) => `Have ${o || "a friend"} ask you ten quick yes or no questions about the design, and answer each with a sound, not words.`,
  Splenic: () => `Write down your first hunch about one spot on the land before anyone else speaks.`,
  "Ego Manifested": () => `Say one thing you truly want for the land, and one thing you will not promise.`,
  "Ego Projected": () => `Say one thing you truly want for the land, and one thing you will not promise.`,
  "Self-Projected": (o) => `Talk for five minutes about what you want the land to feel like while ${o || "a friend"} only listens.`,
  Mental: () => `Talk one choice over in two places, indoors and out on the land, and notice where it feels clear.`,
  Lunar: () => `Mark one big choice on the calendar and look at it again at the next new moon.`,
};

const LINE_TRY: Record<number, string> = {
  1: "Read one thing about the soil or the water where you hope to plant.",
  2: "Take one afternoon fully alone at the place, with nothing to do.",
  3: "Try one small planting you are not sure will work, and call it an experiment.",
  4: "Invite one friend to walk the land with you.",
  5: "Solve one practical problem in the design that has been waiting.",
  6: "Sit and watch the land for an hour without changing anything.",
};

function personTries(w: Who, o: Who | null, t: HdType, a: Authority, lines: [number, number], centers: CenterFact[], spheres: SphereFact[]): string[] {
  const on = o ? mid(o.name) : "";
  const tries = [TYPE_TRY[t](on), AUTH_TRY[a](on), LINE_TRY[lines[0]]];
  const lw = spheres.find((s) => s.sphere === "lifesWork")!;
  tries.push(`Give one hour to your Life's Work, gate ${lw.gate}, ${lw.gateTheme}, somewhere on the land or in the design.`);
  if (!centers.find((c) => c.center === "G")!.defined) tries.push("Spend an hour at the place you hope to live and notice who you are there. Your open G takes its direction from places.");
  if (!centers.find((c) => c.center === "Sacral")!.defined) tries.push("Stop one task this week the moment you have had enough, even if there is light left.");
  if (!w.you) return [];
  return tries;
}

function personFacts(w: Who, o: Who | null, chart: Chart): PersonFacts {
  const d = analyse(chart);
  const held = gatesOf(chart);
  const channels = d.channels.map(channelFact);
  const spheres = SPHERES.map((s) => sphereFact(chart, s));
  const centers: CenterFact[] = (Object.keys(CENTERS) as Center[]).map((c) => {
    const defined = d.centers.includes(c);
    const cw = CENTER_WORDS[c];
    const gates = CENTERS[c].filter((g) => held.has(g));
    const about = defined
      ? `${CENTER_NAMES[c]}, ${cw.what}. Defined in ${w.you ? "you" : mid(w.name)}: ${lower(cw.defined)}`
      : `${CENTER_NAMES[c]}, ${cw.what}. Open in ${w.you ? "you" : mid(w.name)}: ${lower(cw.open)} What to hand back: ${cw.handOver}.`;
    return { center: c, name: CENTER_NAMES[c], defined, gates, about };
  });
  const p = chart.personality.Sun.line, ds = chart.design.Sun.line;
  const s = STRATEGY_WORDS[d.type], au = AUTHORITY_WORDS[d.authority];
  const profileAbout = `${Poss(w)} profile is ${p}/${ds}: line ${p}, the ${HD_LINES[p].name} (${lineWord(p)} in the Gene Keys), over line ${ds}, the ${HD_LINES[ds].name} (${lineWord(ds)}). The first is how ${subj(w)} ${vb(w, "know", "knows")} ${w.you ? "yourself" : "themselves"}; the second is how others tend to meet ${w.you ? "you" : "them"}.`;
  const practice: PracticePoint[] = [
    { key: "yes", text: yesText(w, d.authority) },
    { key: "ask", text: askText(w, o, d.type, d.authority) },
    { key: "carry", text: carryText(w, centers) },
    { key: "tired", text: tiredText(w, d.type) },
  ];
  const tries = personTries(w, o, d.type, d.authority, [p, ds], centers, spheres);
  if (tries.length) practice.push({ key: "try", text: tries[0] });
  if (!o) practice.push({ key: "land", text: soloLand(d.type, d.authority), tie: cond("3") });
  return {
    who: w.you ? "you" : "them",
    name: w.name,
    type: d.type,
    typeAbout: `${w.you ? "You are" : `${cap(mid(w.name))} is`} ${withArticle(d.type)}. ${TYPE_WORDS[d.type].about}`,
    strategy: s.strategy,
    strategyLine: s.line,
    authority: d.authority,
    authorityName: au.name,
    authorityLine: au.line,
    profile: { code: profileOf(chart), lines: [lineFact(p), lineFact(ds)], about: profileAbout },
    spheres,
    gates: personGates(w, chart, held, channels, spheres),
    centers,
    channels,
    offTrack: TYPE_WORDS[d.type].offTrack,
    onTrack: TYPE_WORDS[d.type].onTrack,
    practice,
    tries,
  };
}

function soloLand(t: HdType, a: Authority): string {
  const pace = AUTHORITY_PACE[a];
  const lead = t === "Projector" ? "Ask someone you trust to invite you to look over the plan, then" : t === "Manifestor" ? "Tell the people it touches what you are about to change, then" : t === "Reflector" ? "Walk the land at different times of the month, then" : "Put each choice to yourself as a yes or no question, then";
  return `Decide about the land at the pace of your own clarity: ${pace.takes}. ${lead} place one thing at a time in the design and see how it sits before the next.`;
}

/* ---------------- two people ---------------- */

function landText(them: Who, a: PersonFacts, b: PersonFacts): string {
  const pa = AUTHORITY_PACE[a.authority], pb = AUTHORITY_PACE[b.authority];
  const tn = mid(them.name), Tn = cap(tn);
  const parts: string[] = [];
  if (pa.rank === pb.rank)
    parts.push(
      pa.way === pb.way
        ? `You both come to clarity in much the same way, by ${pa.way}, so give each choice about the land what that takes: ${pa.takes}.`
        : `You come to clarity at much the same pace, you by ${pa.way} and ${tn} by ${pb.way}, so give each choice about the land what that takes: ${pa.takes}.`,
    );
  else if (pa.rank > pb.rank)
    parts.push(`Decide about the land at the pace of the slower clarity. You need ${pa.takes}; ${tn} knows by ${pb.way}. So ${tn} says a first answer out loud, and the choice is made once you have had your time.`);
  else parts.push(`Decide about the land at the pace of the slower clarity. ${Tn} needs ${pb.takes}; you know by ${pa.way}. So you say a first answer out loud, and the choice is made once ${tn} has had that time.`);
  const gen = (t: HdType) => t === "Generator" || t === "Manifesting Generator";
  if (gen(a.type) && gen(b.type)) parts.push(`Put land choices to each other as single yes or no questions: "The pond here?"`);
  else {
    if (gen(a.type)) parts.push(`Ask ${tn} to put land choices to you as single yes or no questions: "The pond here?"`);
    if (gen(b.type)) parts.push(`Put land choices to ${tn} as single yes or no questions: "The pond here?"`);
  }
  if (a.type === "Projector") parts.push(`Ask ${tn} to invite you to look over the whole design and say what you see.`);
  if (b.type === "Projector") parts.push(`Invite ${tn} to look over the whole design and say what they see.`);
  if (a.type === "Manifestor") parts.push(`Tell ${tn} before you move or plant anything.`);
  if (b.type === "Manifestor") parts.push(`${Tn} tells you before moving or planting anything.`);
  if (a.type === "Reflector") parts.push(`Walk the land at different times of the month before you settle a big choice.`);
  if (b.type === "Reflector") parts.push(`Walk the land with ${tn} at different times of the month before settling a big choice.`);
  parts.push(`In the design, place one thing at a time and ask each other about each one.`);
  return parts.join(" ");
}

const PRIORITY: FindingKind[] = ["completed", "together-center", "line", "carried-center", "compromise", "whole", "shared", "open-both", "type"];

function togetherFacts(you: Who, them: Who, ca: Chart, cb: Chart, a: PersonFacts, b: PersonFacts): TogetherFacts {
  const ga = gatesOf(ca), gb = gatesOf(cb);
  const findings: Finding[] = [];

  // the six lines
  const la = a.profile.lines.map((l) => l.line), lb = b.profile.lines.map((l) => l.line);
  const lines = [1, 2, 3, 4, 5, 6].map((n) => {
    const inA = la.includes(n), inB = lb.includes(n);
    const state: LineState = inA && inB ? "both" : inA ? "you" : inB ? "them" : "open";
    const lf = lineFact(n);
    const head = `Line ${n}, ${lf.hd} and ${lf.gk}:`;
    const text =
      state === "both"
        ? `${head} you both bring it. ${LINE_BETWEEN[n].held}`
        : state === "you"
          ? `${head} you bring it to ${mid(them.name)}. ${LINE_BETWEEN[n].held}`
          : state === "them"
            ? `${head} ${mid(them.name)} brings it to you. ${LINE_BETWEEN[n].held}`
            : `${head} still open between you. ${LINE_BETWEEN[n].open}`;
    findings.push({ key: `line-${n}`, kind: "line", text });
    return { ...lf, state, text };
  });
  const held = lines.filter((l) => l.state !== "open").map((l) => l.line);

  // the channels
  const channels: TogetherChannel[] = [];
  for (const [x, y] of CHANNELS) {
    const id = `${x}-${y}`;
    const cf = channelFact(id);
    const aW = ga.has(x) && ga.has(y), bW = gb.has(x) && gb.has(y);
    let ch: TogetherChannel | null = null;
    if (aW && bW) ch = { ...cf, kind: "shared", text: `You both have the channel of ${cf.title} whole: ${lower(cf.about)} Familiar ground: here you understand each other without explaining.` };
    else if (aW || bW) {
      const [w, o, og] = aW ? [you, them, gb] : [them, you, ga];
      const one = og.has(x) ? x : og.has(y) ? y : null;
      ch = one
        ? {
            ...cf,
            kind: "compromise",
            whole: w.you ? "you" : "them",
            text: `${Subj(w)} ${vb(w, "have", "has")} the channel of ${cf.title} whole (gates ${x} and ${y}), and ${subj(o)} ${vb(o, "hold", "holds")} only gate ${one}: ${lower(cf.about)} ${Subj(o)} may find ${o.you ? "yourself" : "themselves"} giving way to ${poss(w)} way here. Say so when it happens, kindly.`,
          }
        : {
            ...cf,
            kind: "whole",
            whole: w.you ? "you" : "them",
            text: `${Subj(w)} ${vb(w, "have", "has")} the channel of ${cf.title} whole and ${subj(o)} ${vb(o, "hold", "holds")} neither gate: ${lower(cf.about)} ${Subj(o)} ${vb(o, "get", "gets")} to feel it through ${w.you ? "you" : mid(w.name)}.`,
          };
    } else if ((ga.has(x) && gb.has(y)) || (ga.has(y) && gb.has(x))) {
      const yours = ga.has(x) ? x : y, theirs = yours === x ? y : x;
      ch = {
        ...cf,
        kind: "completed",
        yourGate: yours,
        theirGate: theirs,
        text: `You hold gate ${yours} (${GATES[yours].theme}) and ${mid(them.name)} holds gate ${theirs} (${GATES[theirs].theme}). Together you complete the channel of ${cf.title}: ${lower(cf.about)} Neither of you has it alone, so you feel it most when you are together.`,
      };
    }
    if (ch) {
      channels.push(ch);
      findings.push({ key: `channel-${id}`, kind: ch.kind, text: ch.text });
    }
  }

  // the centers
  const both = analyseGates(new Set([...Array.from(ga), ...Array.from(gb)]));
  const da = new Set(a.centers.filter((c) => c.defined).map((c) => c.center)), db = new Set(b.centers.filter((c) => c.defined).map((c) => c.center));
  const centers: TogetherCenter[] = (Object.keys(CENTERS) as Center[]).map((c) => {
    const cw = CENTER_WORDS[c], name = CENTER_NAMES[c];
    let state: TogetherCenter["state"], about: string, kind: FindingKind | null = null;
    if (da.has(c) && db.has(c)) {
      state = "both";
      about = `${name}, ${cw.what}: defined in both of you. You each bring your own steady ${cw.short}, and you will not always bring it the same way.`;
    } else if (da.has(c) || db.has(c)) {
      const [d, o] = da.has(c) ? [you, them] : [them, you];
      state = d.you ? "you" : "them";
      kind = "carried-center";
      about = `${name}, ${cw.what}: ${subj(d)} ${vb(d, "have", "has")} it defined and ${subj(o)} ${vb(o, "have", "has")} it open, so ${subj(o)} ${vb(o, "take", "takes")} in ${poss(d)} ${cw.short} and may feel ${cw.short === "moods" ? "them" : "it"} more strongly than ${subj(d)} ${vb(d, "do", "does")}. ${o.you ? cw.between : cw.between.replace(/The open one/g, cap(mid(o.name))).replace(/the open one/g, mid(o.name))}`;
    } else if (both.centers.includes(c)) {
      state = "together";
      kind = "together-center";
      about = `${name}, ${cw.what}: open in each of you alone, defined when you are together. Together you feel a steady ${cw.short} that neither of you has apart, and it eases when you part.`;
    } else {
      state = "open";
      kind = "open-both";
      about = `${name}, ${cw.what}: open in both of you, even together. What comes in here comes from outside: guests, neighbours, the land itself. Notice it, and let it pass through.`;
    }
    if (kind) findings.push({ key: `center-${c}`, kind, text: about });
    return { center: c, name, state, about };
  });

  const tn = mid(them.name);

  // the gates either holds
  const gates = Array.from(new Set([...Array.from(ga), ...Array.from(gb)]))
    .sort((p, q) => p - q)
    .map((g) => {
      const y = ga.has(g), t = gb.has(g);
      const whoHolds = y && t ? "You both hold it." : y ? `You hold it; ${mid(them.name)} does not.` : `${cap(mid(them.name))} holds it; you do not.`;
      const ids = channelsOfGate(g);
      const said = ids.map((id) => {
        const ch = channels.find((c) => c.id === id);
        const what = !ch
          ? `its far end, gate ${farEnd(id, g)}, is open in both of you`
          : ch.kind === "completed"
            ? `you complete it together (your gate ${ch.yourGate}, ${possOf(tn)} gate ${ch.theirGate})`
            : ch.kind === "shared"
              ? "you both have it whole"
              : ch.whole === "you"
                ? "you have it whole"
                : `${tn} has it whole`;
        return `${cap(chName(id, g))}: ${what}.`;
      });
      const lead = ids.length > 1 ? `It sits in ${ids.length} channels.` : "";
      return { gate: g, you: y, them: t, theme: GATES[g].theme, about: [`Gate ${g}: ${GATES[g].theme}.`, whoHolds, GATES[g].about, lead, ...said].filter(Boolean).join(" ") };
    });

  findings.push({ key: "type", kind: "type", text: `Together, your two charts read as ${withArticle(both.type)}. ${TYPE_WORDS[both.type].about}` });
  findings.sort((p, q) => PRIORITY.indexOf(p.kind) - PRIORITY.indexOf(q.kind));

  // practice for the two of you
  const carried = centers.filter((c) => c.state === "you" || c.state === "them");
  const completed = channels.filter((c) => c.kind === "completed");
  const openLines = lines.filter((l) => l.state === "open");
  const openBoth = centers.filter((c) => c.state === "open");
  const lwA = a.spheres.find((s) => s.sphere === "lifesWork")!, lwB = b.spheres.find((s) => s.sphere === "lifesWork")!;
  const radB = b.spheres.find((s) => s.sphere === "radiance")!;
  const paceA = AUTHORITY_PACE[a.authority], paceB = AUTHORITY_PACE[b.authority];

  const tries: string[] = [];
  if (completed.length) {
    const c = completed[0];
    tries.push(`Spend an hour on something that calls for ${c.title}, since you only have it together (your gate ${c.yourGate}, ${possOf(tn)} gate ${c.theirGate}). Notice how it feels while you are side by side.`);
  }
  tries.push(
    `Make something small by hand for ${tn} from your Life's Work, gate ${lwA.gate}, ${lwA.gateTheme}, and let ${tn} make one for you from theirs, gate ${lwB.gate}, ${lwB.gateTheme}. ${
      paceA.rank === paceB.rank
        ? `You both come to clarity ${paceA.way === paceB.way ? `by ${paceA.way}` : "at much the same pace"}, so give them to each other on the same day.`
        : paceA.rank < paceB.rank
          ? `You go first, since your clarity comes sooner, by ${paceA.way}. ${cap(tn)} needs ${paceB.takes}, and gives theirs after.`
          : `${cap(tn)} goes first, since ${possOf(tn)} clarity comes sooner, by ${paceB.way}. You need ${paceA.takes}, and give yours after.`
    }`,
  );
  if (openLines.length) tries.push(LINE_BETWEEN[openLines[0].line].open);
  if (openBoth.length) tries.push(`Notice what comes in through the ${openBoth[0].name} you both have open. When it arrives, ask each other: whose is this?`);
  tries.push(
    `Each evening this week, tell ${tn} one moment you saw them light up. ${cap(possOf(tn))} Radiance is line ${radB.line}, the ${radB.hd} (${radB.gk} in the Gene Keys): "${radB.about}" Look for it there.`,
  );

  const practice: PracticePoint[] = [
    { key: "land", text: landText(them, a, b), tie: cond("3") },
    { key: "ask", text: `${b.practice.find((x) => x.key === "ask")!.text} ${a.practice.find((x) => x.key === "ask")!.text}` },
    {
      key: "carry",
      text: carried.length
        ? carried.slice(0, 3).map((c) => c.about).join(" ")
        : `Neither of you carries a center the other has defined: what you feel from each other is close to what each of you feels alone.`,
    },
    {
      key: "tired",
      text:
        a.offTrack === b.offTrack
          ? `You share the same sign when worn out: ${a.offTrack}. Agree on a word either of you can say when you see it, and stop for the day.`
          : `When you are worn out it shows as ${a.offTrack}; when ${tn} is, as ${b.offTrack}. Agree on a word either of you can say when you see it, and stop for the day.`,
    },
    { key: "try", text: tries[0], tie: completed.length ? { kind: "design" } : { kind: "meeting" } },
    { key: "yes", text: `${a.practice[0].text} ${b.practice[0].text}`, tie: cond("2") },
  ];

  return {
    lines,
    held,
    open: openLines.map((l) => l.line),
    youBring: la.filter((l) => !lb.includes(l)).filter((l, i, xs) => xs.indexOf(l) === i).sort((p, q) => p - q),
    theyBring: lb.filter((l) => !la.includes(l)).filter((l, i, xs) => xs.indexOf(l) === i).sort((p, q) => p - q),
    channels,
    centers,
    gates,
    type: both.type,
    findings,
    practice,
    tries,
  };
}

const possOf = (name: string) => `${name}'s`;

/* ---------------- the seam ---------------- */

/**
 * Everything the charts page states, for the person reading (`mine`) and, if
 * there is one, their partner (`theirs`, called `theirName` on the page).
 * Either chart may be missing; with neither, there are no people and nothing
 * together. Pure, and free of any birth detail.
 */
export function pairFacts(mine: Chart | null, theirs: Chart | null = null, opts: { theirName?: string; solo?: boolean } = {}): PairFacts {
  const you: Who = { name: "You", you: true };
  const them: Who | null = opts.solo ? null : { name: opts.theirName?.trim() || "Your partner", you: false };
  const people: PersonFacts[] = [];
  const a = mine ? personFacts(you, them, mine) : null;
  const b = theirs && them ? personFacts(them, you, theirs) : null;
  if (a) people.push(a);
  if (b) people.push(b);
  return {
    version: FACTS_VERSION,
    people,
    together: a && b && mine && theirs && them ? togetherFacts(you, them, mine, theirs, a, b) : null,
    credits: { short: [...CREDITS.short], link: CREDITS.link, url: GENE_KEYS_SITE, sources: [...CREDITS.sources] },
  };
}

/** The practical topics, in the order the page offers them, with the words on their tabs. */
export const PRACTICE_TOPICS: { key: PracticeKey; label: string }[] = [
  { key: "yes", label: "A clear yes" },
  { key: "ask", label: "Asking each other" },
  { key: "land", label: "Deciding about the land" },
  { key: "carry", label: "What you carry" },
  { key: "tired", label: "When tired" },
  { key: "try", label: "This week" },
];
