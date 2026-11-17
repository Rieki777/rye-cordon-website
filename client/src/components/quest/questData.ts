/*
 * The characters a visitor can choose when they reach out, and the questions
 * each one answers (by voice or in writing). Rye's voice. No em-dashes.
 * Path ids match server/voiceQuest.ts.
 */

export type PathId = "stage" | "village" | "seeker" | "crew" | "wildcard";

export interface Character {
  id: PathId;
  name: string;
  calling: string;
  blurb: string;
  image: string;
  imageAlt: string;
  accent: string;
  tags: string[];
  featured?: boolean;
  limited?: boolean;
  prompts: string[];
  links?: Array<{ label: string; href: string }>;
}

export const characters: Character[] = [
  {
    id: "stage",
    name: "The Storyteller",
    calling: "Bring me to your stage",
    blurb:
      "Keynotes, workshops, podcasts and multi-day intensives on governance, coordination and designing infinite games. This is the most common way to play with me.",
    image: "/images/quest/stage.webp",
    imageAlt: "Watercolor of a village gathered at a long table under lanterns, listening and deciding together",
    accent: "#7a5312",
    tags: ["Most common", "Keynote · workshop · podcast"],
    featured: true,
    prompts: [
      "Tell me about your stage. Who gathers, when, and where?",
      "What do you hope people walk away able to do?",
      "Anything else I should feel before I say yes?",
    ],
  },
  {
    id: "village",
    name: "The Village Founder",
    calling: "Design your village's infinite game",
    blurb:
      "The economy, governance, legal and land structure for your village, plus a working platform where every player finds their place.",
    image: "/images/quest/village.webp",
    imageAlt: "Watercolor of a regenerative village at golden hour with living roofs, a stone tower and a river",
    accent: "#4b6b3a",
    tags: ["Very limited", "$20K+ · 3 months"],
    limited: true,
    prompts: [
      "Tell me about your land and your people.",
      "What would your village look like if the game was working beautifully?",
      "Where are you stuck right now?",
    ],
  },
  {
    id: "seeker",
    name: "The Seeker",
    calling: "A full life reset",
    blurb:
      "Private 1-on-1 holistic coaching across body, mind and spirit, for one year. I take very few of these at a time.",
    image: "/images/quest/seeker.webp",
    imageAlt: "Watercolor of two people at sunrise on top of a mossy stone tower above a village",
    accent: "#a3462a",
    tags: ["Very limited", "$15K+ · 1 year"],
    limited: true,
    prompts: [
      "Where is your body or your life asking for a reset?",
      "What have you already tried?",
      "What would feel like freedom a year from now?",
    ],
  },
  {
    id: "crew",
    name: "The Crewmate",
    calling: "Join Amora or the ReGen Ship",
    blurb:
      "Builders, growers, stewards, finance minds and game designers. Tell me what you love creating and which crew is calling you.",
    image: "/images/quest/crew.webp",
    imageAlt: "Watercolor of neighbors building an earthship together from earth, tires and timber",
    accent: "#2b5672",
    tags: ["We're hiring", "Amora · the ship"],
    prompts: [
      "Which crew is calling you: Amora, the ReGen Ship, or something we haven't named yet?",
      "What do you love creating, and what are you good at?",
      "What would you bring this season?",
    ],
    links: [
      { label: "See Amora's open roles", href: "https://amora.regencivics.earth/roles" },
      { label: "Work with Amora", href: "https://amora.cr/work-with-us/" },
      { label: "Board the ship", href: "https://regencivics.earth/ship" },
    ],
  },
  {
    id: "wildcard",
    name: "The Wildcard",
    calling: "Something else entirely",
    blurb: "Partnerships, media, a collaboration, or a wild idea that doesn't fit a box. Go ahead, I'm listening.",
    image: "/images/quest/wildcard.webp",
    imageAlt: "Watercolor of a round window looking out over terraced gardens and a village",
    accent: "#6a4a8a",
    tags: ["Open door"],
    prompts: ["What's on your mind?", "Why now?"],
  },
];

export const characterById = (id: PathId) => characters.find((c) => c.id === id)!;
