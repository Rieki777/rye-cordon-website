/*
 * The characters a visitor can choose when they reach out, and the questions
 * each one answers (by voice or in writing). The one source for their names,
 * order, prices and colours. Rye's voice: "me" and "my" are always Rye. The
 * one with `together` is two people, Rye and Maggie, so there it says "us".
 * No em-dashes. Path ids match server/voiceQuest.ts. Prices come from
 * data/facts.ts, like everywhere on the site.
 */

import { OFFERS } from "@/data/facts";

export type PathId = "stage" | "village" | "seeker" | "couple" | "crew" | "wildcard";

export interface Character {
  id: PathId;
  name: string;
  calling: string;
  /** what pressing the card does, short enough for one line on a phone */
  cta: string;
  blurb: string;
  /** what it covers, in one line, for the short rows on a phone. Where I name a price, the price stands there. */
  row?: string;
  image: string;
  imageAlt: string;
  /** one of the forest's own colours, dark enough for small type on paper */
  accent: string;
  tags: string[];
  featured?: boolean;
  prompts: string[];
  links?: Array<{ label: string; href: string }>;
  /** price and length, where I name one */
  offer?: { price: string; length: string };
  /** the refund I stand behind: the line people look for, and all of it, word for word as on /work-with-me */
  refund?: string;
  promise?: string;
  /** Rye and Maggie Rose Alchemy, side by side: "us as", and both hear what you say */
  together?: boolean;
  /** a page of its own that tells all of it */
  page?: string;
  /** where to go once a message is on its way */
  next: Array<{ label: string; href: string }>;
}

/** in Rye's hand over a character's name */
export const asWho = (c: Character) => (c.together ? "us as" : "me as");

const tagOf = (o: { price: string; length: string }) => `${o.price} · ${o.length}`;
const REFUND = "Not satisfied after the first 3 months? I refund 75%, no questions asked.";

export const characters: Character[] = [
  {
    id: "stage",
    name: "The Storyteller",
    calling: "Bring me to your stage",
    cta: "Bring me to your stage",
    blurb:
      "I come to your stage: keynotes, workshops, podcasts and multi-day intensives on governance, coordination and designing infinite games. This is the most common version of me people play with.",
    row: "Keynotes, workshops, podcasts",
    image: "/images/quest/stage.webp",
    imageAlt: "Watercolor of a village gathered at a long table under lanterns, listening and deciding together",
    accent: "#7a5230",
    tags: ["Most common", "Keynote · workshop · podcast"],
    featured: true,
    prompts: [
      "Tell me about your stage. Who gathers, when, and where?",
      "What do you hope people walk away able to do?",
      "Anything else I should feel before I say yes?",
    ],
    next: [
      { label: "Get the speaker kit", href: "/speaking#speaker-kit" },
      { label: "Watch my talks", href: "/reel" },
    ],
  },
  {
    id: "village",
    name: "The Village Game Designer",
    calling: "Design your village's infinite game with me",
    cta: "Design your village's game",
    blurb:
      "I design your village's game with you: the economy, governance, legal and land structure, plus a working platform where every player finds their place.",
    image: "/images/quest/village.webp",
    imageAlt: "Watercolor of a regenerative village at golden hour with living roofs, a stone tower and a river",
    accent: "#2f5236",
    tags: ["Very limited", tagOf(OFFERS.village)],
    prompts: [
      "Tell me about your land and your people.",
      "What would your village look like if the game was working beautifully?",
      "Where are you stuck right now?",
    ],
    offer: OFFERS.village,
    next: [
      { label: "Read a day in the village", href: "/book" },
      { label: "See the games in play", href: "/games" },
    ],
  },
  {
    id: "seeker",
    name: "The Guide",
    calling: "A full life reset, side by side",
    cta: "Talk to me about a reset",
    blurb:
      "I walk beside you through a full life reset: private 1-on-1 holistic coaching across body, mind and spirit, for one year. I take very few of these at a time.",
    image: "/images/quest/seeker.webp",
    imageAlt: "Watercolor of two people at sunrise on top of a mossy stone tower above a village",
    accent: "#44702f",
    tags: ["Very limited", tagOf(OFFERS.guide)],
    prompts: [
      "Where is your body or your life asking for a reset?",
      "What have you already tried?",
      "What would feel like freedom a year from now?",
    ],
    offer: OFFERS.guide,
    refund: REFUND,
    promise: `${REFUND} After that, you can stop at any 3-month mark with a prorated refund.`,
    next: [
      { label: "Open my toolkit", href: "/resources" },
      { label: "Read how the Game found me", href: "/journey" },
    ],
  },
  {
    id: "couple",
    name: "The Wedding Gardeners",
    calling: "Design your land and your wedding with us",
    cta: "Write to both of us",
    blurb:
      "Maggie Rose Alchemy and I walk one or two couples a year through designing the land they'll live on and planting it at their wedding, with a year of support on the land after.",
    image: "/images/quest/couple.webp",
    imageAlt: "Watercolor of a couple walking under an arch of apple and grape at sunrise, in the food forest around their home",
    accent: "#8a3f4c",
    tags: ["One or two a year", tagOf(OFFERS.couple)],
    featured: true,
    prompts: [
      "Tell us about the two of you. How did you find each other?",
      "What land do you have or dream of, and when would you love to marry?",
      "What would you love your marriage to grow?",
    ],
    offer: OFFERS.couple,
    together: true,
    page: "/couples",
    next: [
      { label: "Walk through a sample wedding", href: "/games/wedding/sample" },
      { label: "Draw your land in Space of Love", href: "/space" },
    ],
  },
  {
    id: "crew",
    name: "The Crewmate",
    calling: "Build with me across my games",
    cta: "Join my crew",
    blurb:
      "I build alongside you, in any of my games: Amora, the ReGen Ship, ReGen Civics, Village OS and the ones still coming. Tell me what you love creating and which game is calling you.",
    row: "Amora, the ship, ReGen Civics, Village OS",
    image: "/images/quest/crew.webp",
    imageAlt: "Watercolor of neighbors building an earthship together from earth, tires and timber",
    accent: "#2c6464",
    tags: ["Open roles", "Every game"],
    prompts: [
      "Which game is calling you: Amora, the ReGen Ship, ReGen Civics, Village OS, or something we haven't named yet?",
      "What do you love creating, and what are you good at?",
      "What would you bring this season?",
    ],
    links: [
      { label: "Explore open roles", href: "/roles" },
      { label: "Amora's roles board", href: "https://amora.regencivics.earth/roles" },
      { label: "Board the ship", href: "https://regencivics.earth/ship" },
    ],
    next: [
      { label: "See every open role", href: "/roles" },
      { label: "See the games in play", href: "/games" },
    ],
  },
  {
    id: "wildcard",
    name: "The Wildcard",
    calling: "A version of me we haven't met yet",
    cta: "Bring me your wild idea",
    blurb: "Partnerships, media, a collaboration, or a wild idea that doesn't fit a box. Bring it, and we'll find the version of me it needs.",
    row: "Partnerships, media, a wild idea",
    image: "/images/quest/wildcard.webp",
    imageAlt: "Watercolor of a round window looking out over terraced gardens and a village",
    accent: "#5a4426",
    tags: ["Open door"],
    prompts: ["What's on your mind?", "Why now?"],
    next: [
      { label: "See the games in play", href: "/games" },
      { label: "Read how the Game found me", href: "/journey" },
    ],
  },
];

export const isPathId = (id: string | null | undefined): id is PathId => characters.some((c) => c.id === id);

/** a small copy of a character's picture (560 px wide) */
export const smallImage = (c: Character) => c.image.replace(/\.webp$/, "-sm.webp");

export const characterById = (id: PathId) => characters.find((c) => c.id === id)!;
