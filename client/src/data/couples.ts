/*
 * The couples' offering: what Rye Cordon and Maggie Rose Alchemy do for one or
 * two couples a year. The one source of its words, for the page (pages/Couples)
 * and for the plain words the server writes (server/plain.ts). "We" is always
 * the two of them. The price is in data/facts.ts. No em-dashes.
 *
 * The app is free. What is paid here is their time.
 */

import { OFFERS } from "./facts";

export const COUPLES = {
  eyebrow: "For couples · one or two a year",
  title: ["Marry each other,", "and the land."],
  lede: "We design the home land you'll live on, together with you. Then everyone you love plants it at your wedding.",
  hello:
    "We're Rye Cordon and Maggie Rose Alchemy. We walk one or two couples a year from the first drawing of their land, through their wedding, and through the first year of tending it, wherever in the world they are.",
  source: "It's all inspired by the Vedic wedding rites described in the Ringing Cedars books.",
  ask: "Write to both of us",

  getTitle: "What you get",
  get: [
    {
      title: "Your Space of Love",
      text: "A homestead design that meets your needs: the house, the water, the gardens and the food forest, all on one map. We make it with you, tree by tree.",
    },
    {
      title: "Your wedding",
      text: "We help you organize it and see it through: the rite, the words, your families, who brings which plant, and the day itself. A coordinator where you live takes care of things on the ground.",
    },
    {
      title: "A year on the land",
      text: "After the wedding we stay beside you for a year of growing: what to water, what to plant next, and what the land shows you as the seasons turn.",
    },
  ],

  stepsTitle: "Every step has two sides",
  stepsLead: "Rye walks with you on the land and through the day. Maggie walks with the two of you.",
  sides: ["With Rye", "With Maggie"],
  steps: [
    { title: "The land", rye: "Water, sun, wind and soil, and where your home wants to stand", maggie: "What home means to each of you" },
    { title: "The design", rye: "House, gardens and food forest, drawn together", maggie: "How the two of you decide things" },
    { title: "Your people", rye: "Who you'll visit, and who brings which plant", maggie: "Your families, and what's still unsaid" },
    { title: "The words", rye: "The rite, line by line, made yours", maggie: "What you want to promise" },
    { title: "The day", rye: "The telling of the land and the planting", maggie: "Room for just the two of you" },
    { title: "The first year", rye: "Tending what you planted", maggie: "Tending your love" },
  ],

  who: [
    {
      name: "Rye Cordon",
      text: "Rye brings the land and the structure: the design of your homestead, the shape of the rite, and the plan for the day.",
    },
    {
      name: "Maggie Rose Alchemy",
      text: "Maggie offers spiritual guidance and deep inner work. She helps you see what each of you carries into your marriage, so your love has room to deepen.",
    },
  ],
  photo: { src: "/images/rye-and-maggie.webp", sm: "/images/rye-and-maggie-sm.webp", alt: "Maggie Rose Alchemy and Rye Cordon, side by side, smiling", caption: "Maggie & Rye" },
  clergy: "We're both clergy of the Church of the Regenerative Earth.",

  priceTitle: "Made for the two of you",
  priceText:
    `${OFFERS.couple.from} is where it starts. The size of your land, the plan, and what we build together make each one different, so we meet first. If it feels like a good fit for all of us, you get a proposal made for the two of you.`,
  free: "Space of Love, the app we draw your land in, is free, with or without us. What you pay for is our time.",
  next: "A note from you, then a free exploration call with both of us, then your proposal.",

  faqTitle: "What couples ask",
  faq: [
    { q: "Do we need our own land?", a: "No. There are land projects already growing where you may be able to plant and hold your ceremony. We'll look for the right place with you." },
    { q: "Where in the world do you do this?", a: "Anywhere. We support you through the whole way there, together with a coordinator who knows the place." },
    { q: "When should we write?", a: "Before you set a date. The best weeks for planting depend on where your land is, so we choose the day with the land." },
    { q: "Will it be our legal wedding too?", a: "It can be, depending on where you marry. We're both clergy, and every country has its own rules and papers. We find out with you what yours asks for." },
    { q: "What does \u201cinspired by\u201d mean?", a: "In the Ringing Cedars books, Vedic is the name of an ancient culture, and its couples design their land and plant it at their wedding. We take our inspiration from that story, and your wedding is your own. Hindu weddings are a living tradition of their own." },
    { q: "Is the inner work therapy?", a: "No, it's spiritual guidance. If you have a therapist, keep them. And if you don't feel safe at home, please turn to people near you who can help with that first." },
    { q: "Can we ask you anything?", a: "Yes. That's what the exploration call is for: about us, about the rite, about the land." },
  ],

  endTitle: ["Tell us about", "the two of you."],
  endText: "Talk to us by voice or in writing. Rye listens to every message and shares it with Maggie.",
  app: "See the free app",
  sample: "Walk through a sample wedding",
  offer: OFFERS.couple,
};
