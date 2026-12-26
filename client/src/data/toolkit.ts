/*
 * The toolkit's words: the drawers and the card for each guide, as plain data.
 * pages/Resources.tsx draws them as a cabinet and server/plain.ts prints them
 * for whoever reads without scripts. A new guide is one entry in CARDS.
 * Rye's voice. No em-dashes.
 */

import { FACTS } from "./facts";

export const TOOLKIT = {
  title: ["Game manuals and", "blueprints."],
  lede: "Guides, frameworks and handbooks from a decade of designing Games for Earth.",
  intro: "Everything here is free. I'd start with the one that started it all.",
} as const;

export const BLUEPRINT = {
  title: "Our NeighbourGood: A Blueprint",
  about: `My original blueprint for co-creating societies designed for the 21st century and beyond, first published in ${FACTS.blueprintYear}. It became the foundation for everything I've built since.`,
  size: "PDF · 58 pages · 3.2 MB",
  file: "neighbourgood-blueprint",
} as const;

export type ShelfId = "tools" | "economies" | "health" | "how-i-work";

/** the drawers, in order. The id is what the address says: /resources?shelf=health */
export const SHELVES: Array<{ id: ShelfId; name: string; color: string; plant: string; note: string }> = [
  {
    id: "tools",
    name: "Use today",
    color: "#a14a31",
    plant: "mango",
    note: "Two working tools. Open one and begin.",
  },
  {
    id: "economies",
    name: "Village economies",
    color: "#2f5236",
    plant: "cacao",
    note: "How people who share a village can share its money, roles and decisions too.",
  },
  {
    id: "health",
    name: "Health",
    color: "#2c6464",
    plant: "tulsi",
    note: "I'm a coach, not a doctor. Nothing in this drawer is medical advice, so keep your own doctor in the loop.",
  },
  {
    id: "how-i-work",
    name: "How I work",
    color: "#7a5230",
    plant: "hibiscus",
    note: "How I make a choice when there's too much to know.",
  },
];

export type Card = {
  /** its own address: /resources#life-hack opens the page at this card */
  id: string;
  shelf: ShelfId;
  title: string;
  /** what it is, on the card's coloured tab */
  kind: string;
  /** how big, which version, or where it lives: typed beside the number */
  size: string;
  /** the plant pressed onto the card, by its id in the food forest */
  plant: string;
  /** in marked words: [a link](/like-this) is drawn as one */
  about: string;
  action: string;
  /** a page here or elsewhere, or a file of ours to save */
  href: string;
  /** another way into it, here or on another site */
  also?: { href: string; label: string };
};

/** where the files of ours are kept, each under its own plain name. server/guides.test.ts holds what is said of them to the files. */
export const PDF = "/downloads";

/** a file of ours is saved, wherever it lives; anything else on this site is a page, and opens */
export const isFile = (href: string) => /^\/.*\.pdf$/.test(href);

export const CARDS: Card[] = [
  {
    id: "village-os",
    shelf: "tools",
    title: "Village OS",
    kind: "Open source",
    size: "AGPL",
    plant: "ginger",
    about: "Free software for running a village: quests, gratitude, proposals and votes, a living map of the land, and a clear record of who holds which power. Amora runs on it today.",
    action: "About Village OS",
    href: "https://regencivics.earth/village-os",
    also: { href: "https://github.com/ReGen-Civics/village-os", label: "Code on GitHub" },
  },
  {
    id: "space-of-love",
    shelf: "tools",
    title: "Space of Love",
    kind: "Land designer",
    size: "On this site",
    plant: "lotus",
    about: "An app I built from the books I love most. Draw your land tree by tree, on your own or with the person you love. No account needed.",
    action: "Open Space of Love",
    href: "/space",
    also: { href: "/games/wedding/sample", label: "Walk through a sample" },
  },
  {
    id: "seeds-guide",
    shelf: "economies",
    title: "The SEEDS Guide",
    kind: "Web guide",
    size: "V0.8.5",
    plant: "clover",
    about: "How we designed money to flow toward regeneration. I wrote it with feedback from hundreds of community members. Start here for the economics.",
    action: "Read the guide",
    href: "https://explore.joinseeds.earth/1.-seeds-foundations-start-here/2.-the-seeds-guide/",
  },
  {
    id: "seeds-constitution",
    shelf: "economies",
    title: "The SEEDS Constitution",
    kind: "PDF",
    size: "V1.0 · 3.5 MB",
    plant: "grape",
    about: "The agreements SEEDS citizens ratified by vote in July 2021. I led the drafting, with hundreds of citizens weighing in. Useful if you're writing your own.",
    action: "Read the constitution",
    href: "https://joinseeds.earth/pdf/Official_SEEDS_Constitution_V_1_July_10_2021.pdf",
    also: {
      href: "https://explore.joinseeds.earth/1.-seeds-foundations-start-here/watch-the-constitution-come-to-life/co-creation-process",
      label: "See how it was written",
    },
  },
  {
    id: "hypha-handbook",
    shelf: "economies",
    title: "The Hypha Handbook",
    kind: "Google Doc",
    size: "V0.3",
    plant: "oyster",
    about: "How we ran Hypha day to day: proposals, roles, pay and decisions, with no bosses. Borrow whatever helps.",
    action: "Read the handbook",
    href: "https://docs.google.com/document/d/1hFJPe1N0yyntJ9g-iQFvhtf9j2pDsxmmG-ufxqnAt5g/edit?usp=sharing",
  },
  {
    id: "regen-civics",
    shelf: "economies",
    title: "ReGen Civics",
    kind: "Civic game board",
    size: "regencivics.earth",
    plant: "passionfruit",
    about: "Land projects design their village economies here and play them for real, with seasons, quests and a shared board. It's the campaign I came back for.",
    action: "Visit the board",
    href: "https://regencivics.earth",
  },
  {
    id: "life-hack",
    shelf: "health",
    title: "Operation Life Hack",
    kind: "PDF",
    size: "10 pages · 1.1 MB",
    plant: "comfrey",
    about: "The year I take my coaching clients through: whole foods, fasting, breath and daily habits. For how it works today, see [Work with me](/work-with-me#seeker).",
    action: "Download the PDF",
    href: "/downloads/operation-life-hack.pdf",
  },
  {
    id: "terrain-model",
    shelf: "health",
    title: "The Raw Key",
    kind: "Website",
    size: "therawkey.com",
    plant: "papaya",
    about: "Lauren's own site. A first introduction to the terrain model and natural hygiene: how food, rest and the way you live set your body up to heal.",
    action: "Visit her site",
    href: "https://www.therawkey.com/",
  },
  {
    id: "heart-mind-gut",
    shelf: "how-i-work",
    title: "Lead with Heart, Manage with Mind, Know with Gut",
    kind: "PDF",
    size: "8 pages · 0.7 MB",
    plant: "strawberry",
    about: "Three centers for making sense of the world: heart, mind and gut, and how I use each one to decide. For the days when you feel lost.",
    action: "Download the PDF",
    href: "/downloads/lead-with-heart.pdf",
    also: { href: "/blog/lead-with-heart", label: "Read my first essay on it" },
  },
];
