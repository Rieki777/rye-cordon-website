/*
 * The talks, bios and press photos shared by /speaking and its printable
 * one-sheet. The bios are third person because bookers paste them straight
 * into programs. Every fact here already lives on the site (Journey, Home,
 * Work With Me, Speaking). No em-dashes.
 */

export interface Talk {
  /** its own address: /speaking#cryptocurrency opens the program at this talk */
  id: string;
  title: string;
  subtitle: string;
  description: string;
  /** one of the three talks printed on the one-sheet */
  signature?: boolean;
}

export const TALKS: Talk[] = [
  {
    id: "infinite-games",
    title: "Designing Infinite Games",
    subtitle: "How to turn any shared effort into a Game people want to keep playing",
    description: "Finite games are played to win and end. Infinite games are played to keep playing: healthy communities, living economies, thriving ecosystems. This talk teaches the design lens I've used across SEEDS, Hypha, and ReGen Civics: the roles, quests, feedback loops, and governance that keep the play alive. It applies to companies, movements, villages, and families.",
    signature: true,
  },
  {
    id: "cryptocurrency",
    title: "Designing Cryptocurrency for Regeneration",
    subtitle: "What 15 years in crypto taught me about building money that serves life",
    description: "I've been building in the crypto space since 2011. Most of that time was spent asking one question: can we design money that rewards regeneration instead of extraction? This talk covers the practical mechanics of regenerative token design, community treasuries, and economic systems that align financial incentives with ecological outcomes. I'll show you the real architecture, and the failures too.",
  },
  {
    id: "governance",
    title: "Governance Without Hierarchy",
    subtitle: "How to make collective decisions that actually work",
    description: "Every community, company, and movement eventually hits the same wall: how do we make decisions together without it turning into a mess? I've spent years designing and testing decentralized governance systems. This talk covers what works, what doesn't, and how to build decision-making structures that honor every voice while still getting things done.",
    signature: true,
  },
  {
    id: "village-economies",
    title: "Building Village Economies from Scratch",
    subtitle: "The complete playbook for community-scale economic design",
    description: "Starting an intentional community, revitalizing a rural town, designing a new neighborhood: in every case the economics have to work. This talk walks the full framework: legal structures, member flows, local currency design, governance, and the coordination systems that hold it together. You can start building the next day.",
    signature: true,
  },
  {
    id: "regenerative-renaissance",
    title: "The Regenerative Renaissance",
    subtitle: "Why this moment in history matters and what we can do about it",
    description: "I think we're in the middle of a big turn. The extractive way of doing things is wearing out, and I can see something new growing in the cracks. In this talk I connect regenerative agriculture, decentralized finance, community governance, and ecological restoration into a picture of where we're headed, grounded in real projects.",
  },
  {
    id: "extraction-to-regeneration",
    title: "From Extraction to Regeneration",
    subtitle: "A practical guide to redesigning systems that serve life",
    description: "Every system we live inside was designed by someone, and most were designed to extract. This talk covers the mindset shift and practical tools for redesigning systems, economic, organizational, agricultural, and technological, so they regenerate what they touch. Useful whether you run a startup, a farm, a nonprofit, or a city council.",
  },
  {
    id: "health-sovereignty",
    title: "Radical Health Sovereignty",
    subtitle: "Reclaiming your body through the terrain model and natural hygiene",
    description: "Most people have outsourced their health to a system that profits from their sickness. This talk introduces a different paradigm: the terrain model of health, fasting as medicine, and whole-foods plant-based nutrition as the foundation for vitality. It's the framework I used to transform my own health and now coach others through.",
  },
];

/** the ways to have him speak. `short` is the name where there is little room (the one-sheet) */
export const FORMATS: Array<{ name: string; short?: string; time: string; line: string }> = [
  { name: "Keynote", time: "30 to 60 min", line: "To open or close your main stage." },
  { name: "Workshop", time: "2 to 4 hours", line: "Your people design a piece of their own Game with me." },
  { name: "Panel", time: "45 to 90 min", line: "I'll bring real projects to the table, and what they taught me." },
  { name: "Podcast or interview", short: "Podcast", time: "30 to 90 min", line: "A long, honest conversation." },
  { name: "Multi-day intensive", short: "Intensive", time: "2 to 5 days", line: "A few days together, going deep." },
];

export const SIGNATURE_TALKS = TALKS.filter((t) => t.signature);

/** the talk to watch, on /speaking and on the one-sheet */
export const STAGE_TALK = {
  youtubeId: "XkWgO7bLJxA",
  title: "Co-Creating a Global Renaissance",
  place: "The Conscious Society, Ubud, Bali",
  about: "14 minutes · published January 2020",
} as const;

export const SHORT_BIO =
  "Rye (Rieki) Cordon is a game designer for real-life regenerative villages. He co-founded SEEDS, a regenerative economy that drew 10,000+ citizens worldwide, and helped build Hypha DAO. Today he builds ReGen Civics, the Amora Game in Costa Rica and the ReGen Ship in Cascadia, and speaks on governance, coordination and designing infinite games.";

export const LONG_BIO = [
  "In 2014 Rye (Rieki) Cordon came home as Corporal Cordon from the United States Marine Corps, carrying PTSD, and it nearly cost him his life.",
  "The way back to his heart led through Guatemala, Bali, and 30+ other places and intentional communities, where he studied permaculture and community organizing and tasted what he had been missing: people organized around love instead of fear.",
  "Building civilizations on love, truth and freedom, and everything they need to exist, became his life's work.",
  "In 2017 he named SEEDS, wrote its white paper and co-founded it, a regenerative economy that drew 10,000+ citizens worldwide to create the foundations for regenerative economic systems.",
  "From 2019 he named and helped form Hypha DAO, which coordinated hundreds of contributors across dozens of countries to provide the tools for communities to create their own governance and economic systems. It distributed millions of dollars without ever setting up a bank account or a company.",
  "After dedicating four years to the transition into fatherhood, he came back to continue the mission: ReGen Civics, Village OS, the ReGen Ship, and Amora, a village in Costa Rica organized with love as one infinite game.",
  "Today he designs the economic, governance and financial games real communities play, and speaks on the road from war to love-based villages and what it takes to build them.",
].join("\n\n");

export const PRESS_PHOTOS = [
  {
    src: "/images/rye-speaking.webp",
    /** the same photo as a JPG, which every print shop and program can open */
    file: "/images/press/rye-cordon-on-stage.jpg",
    label: "On stage",
    width: 1440,
    height: 966,
    alt: "Rye on stage with a microphone, beside a slide that asks the room whether our dominant systems are meeting all their needs",
  },
  {
    src: "/images/rye-portrait.webp",
    file: "/images/press/rye-cordon-portrait.jpg",
    label: "Portrait",
    width: 480,
    height: 893,
    alt: "Portrait of Rye Cordon",
  },
] as const;

export const BOOKING_PATH = "/contact?path=stage";
export const BOOKING_EMAIL = "rieki@pm.me";
