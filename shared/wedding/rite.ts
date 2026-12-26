/*
 * The wedding day as the books tell it, beat by beat: what happens, who does
 * it, and every line that is said aloud, by whom and to whom. The order is
 * the one of both tellings (Book 6, The Book of Kin, pages 107 to 115; Book 8
 * part 2, Rites of Love, pages 139 to 144). The lines are in our own words,
 * with the couple's names and chosen words set in. The screens, the paper and
 * the day all ask this file, so they always tell the same rite.
 *
 * In the books one of the two tells the land and the other sets the crown.
 * Here they are whoever the couple chose (settings.speakers and
 * settings.crowning), and every choice has an order of its own:
 *   the one who tells   leads the other up, thanks everyone, asks for the creatures
 *   the one who crowns  answers their own family first, may add something, sets the crown
 *   the one crowned     answers their own family next
 * Pure: no React, no browser. No em dashes.
 */

import { beloved, other, togetherWords, who } from "./terms";
import type { Plan, RiteLineId, Seat } from "./types";

export type RitePlan = Pick<Plan, "couple" | "settings">;

/** Who speaks or is spoken to: one of the two, the one who asks for a family, or everyone. */
export type Voice = Seat | "family-a" | "family-b";
export type Hearer = Voice | "all";

export interface RiteLine {
  id: string;
  by: Voice;
  to: Hearer;
  /** what is said: the partner's own line when they wrote one, else the given one */
  text: string;
  given: string;
  /** a line of one of the two, which that one alone may say another way */
  key?: RiteLineId;
  /** they wrote it themselves */
  own?: boolean;
}

export type RiteStep =
  /** something that happens, said as a play says it */
  | { k: "do"; text: string }
  /** the whole land is told here, plant by plant */
  | { k: "tell" }
  | { k: "say"; line: RiteLine }
  /**
   * What the one who crowns adds to the land: a surprise. `text` is only there
   * for the one who wrote it (view.ts takes it out for the other), and `kept`
   * says that there is one.
   */
  | { k: "add"; seat: Seat; kept: boolean; text?: string }
  /** anything more the two want to say: the four parts of "Our words" */
  | { k: "more" }
  /** everyone plants at once */
  | { k: "plant"; text: string };

export type BeatId = "dawn" | "telling" | "inspired" | "asked" | "crown" | "answered" | "second-crown" | "planting" | "creatures" | "last" | "evening";

export interface Beat {
  id: BeatId;
  title: string;
  steps: RiteStep[];
}

export interface RiteRoles {
  /** who tells the land, or begins it when both tell */
  teller: Seat;
  /** the other one: the one who inspired it */
  listener: Seat;
  /** they tell it in turns */
  both: boolean;
  /** who sets the (first) crown, and whose family asks first */
  crowner: Seat;
  crowned: Seat;
  /** each crowns the other */
  each: boolean;
}

export function riteRoles(settings: Pick<Plan["settings"], "speakers" | "crowning">): RiteRoles {
  const teller = settings.speakers[0] ?? "a";
  const listener = other(teller);
  // when each crowns the other, the one who told the land is crowned first, as in the books
  const crowner = settings.crowning === "each" ? listener : settings.crowning;
  return { teller, listener, both: settings.speakers.length > 1, crowner, crowned: other(crowner), each: settings.crowning === "each" };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const familySeat = (v: Hearer): Seat | null => (v === "family-a" ? "a" : v === "family-b" ? "b" : null);
export const familyOf = (seat: Seat): Voice => `family-${seat}`;

/** "Sarah's family", or "the Goddess's family" */
export const familyName = (plan: Pick<Plan, "couple">, seat: Seat) => `${who(plan, seat).call}'s family`;

/** The one who asks for a partner's family, when that partner named them. */
export const askerName = (plan: Pick<Plan, "couple">, seat: Seat): string => plan.couple.seats[seat].rite?.asks?.trim() ?? "";

/** How a voice is named in a sentence: "Sarah", "Grandma Rosa, for Sarah's family", "John's family", "everyone". */
function voiceName(plan: Pick<Plan, "couple">, v: Hearer): string {
  if (v === "all") return "everyone";
  const fam = familySeat(v);
  if (!fam) return who(plan, v as Seat).call;
  const name = askerName(plan, fam);
  return name ? `${name}, for ${familyName(plan, fam)}` : familyName(plan, fam);
}

/** The same without the family, where the family has just been named: "Grandma Rosa", or "Sarah's family" while nobody is named. */
const shortName = (plan: Pick<Plan, "couple">, v: Hearer): string => {
  const fam = familySeat(v);
  return (fam && askerName(plan, fam)) || voiceName(plan, v);
};

/** Who says a line to whom, over the line itself: "Sarah, to everyone", "Grandma Rosa asks Sarah". For the one who reads it as `me`, "You, to everyone". `before` is the line said just before it. */
export function lineLabel(plan: Pick<Plan, "couple">, line: Pick<RiteLine, "by" | "to">, me?: Seat, before?: Pick<RiteLine, "by" | "to">): string {
  // in the middle of question and answer the two are known, so only the one who speaks is named
  const same = !!before && [before.by, before.to].sort().join() === [line.by, line.to].sort().join();
  if (same) return cap(line.by === me ? "you" : shortName(plan, line.by));
  const by = line.by === me ? "you" : shortName(plan, line.by);
  const hears = line.to === me ? "you" : shortName(plan, line.to);
  return cap(familySeat(line.by) ? `${by} asks ${hears}` : `${by}, to ${hears}`);
}

/** Whether this partner has something to add on the day. The other partner is only told that there is something. */
export const hasSurprise = (plan: Pick<Plan, "couple">, seat: Seat): boolean => !!(plan.couple.seats[seat].rite?.adds?.trim() || plan.couple.seats[seat].rite?.hasAdds);

/** Whether a partner has made any of the day's words their own: a line of the rite, what they will add, or one of the four parts. */
export function wordsBegun(plan: Pick<Plan, "couple">, seat: Seat): boolean {
  const s = plan.couple.seats[seat];
  return [...Object.values(s.vows ?? {}), ...Object.values(s.rite?.lines ?? {}), s.rite?.adds].some((t) => !!t?.trim());
}

/** The day, beat by beat. */
export function riteBeats(plan: RitePlan): Beat[] {
  const { teller: T, listener: L, both, crowner: X, crowned: Y, each } = riteRoles(plan.settings);
  const n = (s: Seat) => who(plan, s).call;
  const N = (s: Seat) => cap(n(s));
  /** the name someone is spoken to by. While none is given the line does without: "God, who are you" is no way for a family to ask. */
  const named = (s: Seat) => who(plan, s).name;
  /** a line that begins with that name, when there is one */
  const calls = (s: Seat, line: string) => (named(s) ? `${named(s)}, ${line}` : cap(line));
  const word = (s: Seat) => who(plan, s).word;
  const together = !!plan.couple.together;
  const xFam = familyOf(X);
  const yFam = familyOf(Y);
  // the one who crowns told the land too, alone or in turns: their family asks as people who have just heard them
  const xTold = both || X === T;
  const adds = hasSurprise(plan, X);

  const say = (by: Seat, hears: Hearer, key: RiteLineId, given: string): RiteStep => {
    const mine = plan.couple.seats[by].rite?.lines?.[key]?.trim();
    return { k: "say", line: { id: `${by}-${key}`, by, to: hears, key, given, text: mine || given, ...(mine ? { own: true } : {}) } };
  };
  const ask = (by: Voice, hears: Seat, id: string, given: string): RiteStep => ({ k: "say", line: { id: `ask-${id}`, by, to: hears, given, text: given } });
  const does = (text: string): RiteStep => ({ k: "do", text });

  const beats: Beat[] = [
    {
      id: "dawn",
      title: "At dawn",
      steps: [does("Everyone stands around the edge of the land, each holding what they bring. Nobody plants yet. In the middle is a small mound with flowers on it.")],
    },
    {
      id: "telling",
      title: "The land is told",
      steps: [
        does(
          both
            ? `${N(T)} and ${n(L)} go up the mound and tell the whole land in turns, plant by plant, showing each place. ${N(T)} begins.`
            : `${N(T)} goes up the mound and tells the whole land, plant by plant, showing each place.`,
        ),
        does("When a plant is named, the person who brings it walks to its place and stays there, and the others bow to them."),
        { k: "tell" },
      ],
    },
    {
      id: "inspired",
      title: both ? "Who inspired it" : "The one who inspired it",
      steps: both
        ? [does(`${N(T)} and ${n(L)} stand on the mound hand in hand, before everyone.`), say(T, "all", "inspired", togetherWords(plan, T)), say(L, "all", "inspired", togetherWords(plan, L))]
        : [does(`${N(T)} comes down, takes ${n(L)} by the hand, and they go up together. Now both stand before everyone.`), say(T, "all", "inspired", togetherWords(plan, T))],
    },
    {
      id: "asked",
      title: `${cap(familyName(plan, X))} asks`,
      steps: [
        does(`${cap(familyName(plan, X))} comes to the mound, young and old, and bows to the two. ${askerName(plan, X) || "One of them"} asks for them all.`),
        ask(xFam, X, "see", calls(X, `the wisdom of our whole family lives in you. ${xTold ? "You have told us this land. Do you see it, as it will be?" : "Tell us, do you see what this land will become?"}`)),
        say(X, xFam, "see", "Yes. I see it."),
        ask(xFam, X, "like", xTold ? "And do you like all of it, or is something still missing?" : "And do you like all of it, just as you heard it told?"),
        say(X, xFam, "like", adds ? "I like it very much. There is only one small thing I would add." : "I like all of it. This will be a garden like Paradise, and a home that lives."),
        { k: "add", seat: X, kept: adds, ...(plan.couple.seats[X].rite?.adds?.trim() ? { text: plan.couple.seats[X].rite?.adds?.trim() } : {}) },
        ...(adds ? [does(`People carry seeds and saplings to the place ${n(X)} shows. Then ${n(X)} comes back to the mound.`), say(X, "all", "whole", "Now it is whole. Wait and see what the earth will show us here.")] : []),
      ],
    },
    {
      id: "crown",
      title: "The crown",
      steps: [
        ask(xFam, X, "crown", `Then tell everyone${named(X) ? `, ${named(X)}` : ""}: of all the people on the Earth, who shall wear the crown here?`),
        say(X, Y, "crown", `The crown belongs to the one whose thought can create a future that is beautiful for everyone around. ${named(Y) ? `${named(Y)}, it is yours.` : `It is yours, ${beloved(plan, Y)}.`}`),
        does(`${N(Y)} goes down on one knee. ${N(X)} sets the crown on ${n(Y)}'s head: a garland of sweet-smelling grasses that ${n(X)} wove.`),
        does(`${N(Y)} stands up. ${N(X)} goes down from the mound and bows a little. Now ${n(Y)} stands there alone, crowned.`),
      ],
    },
    {
      id: "answered",
      title: `${cap(familyName(plan, Y))} asks`,
      steps: [
        does(`${cap(familyName(plan, Y))} comes to the mound, young and old. ${askerName(plan, Y) || "One of them"} asks before everyone.`),
        ask(yFam, Y, "who", `Who are you, ${named(Y) ? `${named(Y)}, ` : ""}that your thought can make a Space of Love?`),
        say(Y, yFam, "child", "I am a child of this family, and a child of the Creator."),
        ask(yFam, Y, "task", "A crown is a great task. What will you do here with it?"),
        say(Y, yFam, "task", "I will create a future that stays beautiful for all who live around it."),
        ask(yFam, Y, "strength", "Where will you find the strength for it, and what will inspire you?"),
        say(Y, yFam, "strength", "Love."),
        ask(yFam, Y, "love", "Love travels the whole Universe. How will you see it here on the Earth?"),
        say(Y, yFam, "love", `There is one person here, and in ${named(X) ?? beloved(plan, X)} I see that love on the Earth.`),
        does(`${N(Y)} comes down, takes ${n(X)} by the hand, and they go up again. The two families become one, with embraces and laughter, from the youngest to the oldest.`),
      ],
    },
    ...(each
      ? [
          {
            id: "second-crown" as const,
            title: "The second crown",
            steps: [
              does(`${N(Y)} has woven a garland too.`),
              say(Y, X, "crown", `And this one is for you, ${named(X) ?? beloved(plan, X)}. We dreamed this land together, and we will care for it together.`),
              does(`${N(X)} goes down on one knee, and ${n(Y)} sets it on ${n(X)}'s head. Now both of them are crowned.`),
            ],
          },
        ]
      : []),
    {
      id: "planting",
      title: "Thank you, and everyone plants",
      steps: [
        does(`${N(T)} lifts a hand, and it grows quiet.`),
        say(T, "all", "thanks", "Thank you, all of you who listened. What we have dreamed, may it grow from this earth now."),
        { k: "plant", text: "Everyone plants at once." },
        does("Each person plants their own. Whoever has no place walks around the edge of the land in a round dance and sows seeds."),
      ],
    },
    {
      id: "creatures",
      title: "A wish for every creature",
      steps: [does(`When the garden stands, ${n(both ? L : T)} lifts a hand again.`), say(both ? L : T, "all", "creatures", "May every creature the Creator made live here with us in friendship.")],
    },
    {
      id: "last",
      title: "The last words",
      steps: [
        does("They go up the mound once more, hand in hand."),
        say(T, "all", "everyone", "Thank you from my heart, everyone who made this place with us. Those who come after us will care for it."),
        say(L, "all", "mothers", "And thank you to the mothers who brought us both into the world."),
        { k: "more" },
        say(L, T, "together", "For the joy of the One who made the Sun, the Moon, the stars and this Earth, I will create with you whatever you can dream."),
        say(T, L, "dreams", together ? `With you, my ${word(L)}, and with all these people. After all our years, you are still the one who inspires my dreams.` : `With you, my ${word(L)}, and with all these people. You are the one who inspires my dreams.`),
      ],
    },
    {
      id: "evening",
      title: "Toward evening",
      steps: [
        does("There are songs, and round dances around the new garden."),
        does("In the books the two part toward evening, and each goes home with their own family for two nights and a day, while others make the house ready."),
      ],
    },
  ];
  return beats;
}

/** Every spoken line, in order. */
export const riteLines = (plan: RitePlan): RiteLine[] => riteBeats(plan).flatMap((b) => b.steps.flatMap((s) => (s.k === "say" ? [s.line] : [])));

export interface AskCard {
  seat: Seat;
  /** the name they gave, or "" */
  asker: string;
  /** "Sarah's family" */
  family: string;
  /** when to come to the mound */
  when: string;
  questions: { text: string; cue?: string }[];
}

/** The two small cards for the ones who ask, in the order they are needed: when to come, and their questions only. */
export function askCards(plan: RitePlan): AskCard[] {
  const { teller: T, listener: L, both, crowner: X, crowned: Y } = riteRoles(plan.settings);
  const n = (s: Seat) => who(plan, s).call;
  const asks = (seat: Seat) => riteLines(plan).filter((l) => l.by === familyOf(seat));
  const card = (seat: Seat, when: string): AskCard => ({
    seat,
    asker: askerName(plan, seat),
    family: familyName(plan, seat),
    when,
    questions: asks(seat).map((l) => ({ text: l.text, ...(l.id === "ask-crown" ? { cue: `Wait until ${n(X)} stands beside ${n(Y)}, then ask for all to hear:` } : {}) })),
  });
  return [
    card(X, `${both ? `When ${n(T)} and ${n(L)} have both told everyone who inspired the land` : `When ${n(T)} has told everyone that ${n(L)} inspired the land`}, come to the mound with the whole family and bow. Ask, and wait for each answer.`),
    card(Y, `When ${n(Y)} stands on the mound alone, crowned, come with the whole family. Ask, and wait for each answer.`),
  ];
}
