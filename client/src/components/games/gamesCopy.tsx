/*
 * What the home page and /games both say about the games: Amora's numbers and
 * the roles Rye holds there, the ship's deck, and why games at all. One place,
 * so the trailer and the full story never disagree. Rye's voice, no em-dashes.
 */

import { Anchor, Compass, Eye, Heart, Layers, Network, Scale, Sprout, Sun, Users } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { FACTS } from "@/data/facts";

export const PILLARS = [
  {
    Icon: Compass,
    title: "Infinite games",
    body: "The point is to keep playing. New players arrive, old players rest, and the game goes on for generations.",
  },
  {
    Icon: Scale,
    title: "Serious games",
    body: "These games move actual land and actual money. The rules are economic agreements and governance, and the score is soil, water and trust.",
  },
  {
    Icon: Network,
    title: "Woven knowledge",
    body: "Every game I build sits on a living knowledge base: the rules, the ledger and every lesson, written where the whole village can read them.",
  },
];

export const TRIAD = [
  { Icon: Heart, word: "Love", line: "is why we play." },
  { Icon: Eye, word: "Truth", line: "is a ledger anyone can read." },
  { Icon: Sun, word: "Freedom", line: "is power you can always hand back." },
];

export const AMORA_FACTS = [
  { k: FACTS.amoraHectares, v: "hectares of protected land" },
  { k: FACTS.amoraTrees, v: "fruit trees and hardwoods planted since 2024" },
  { k: FACTS.amoraForestKept, v: "of the forest kept standing" },
  { k: "4", v: "shared centers planned: community, education, retreat, wellness" },
];

export const ROLES = [
  { Icon: Users, title: "Human Operations and Onboarding", body: "How people arrive, find their role and grow into it." },
  { Icon: Layers, title: "Front-End and Game Platform", body: "The Amora Game itself, the screens every player touches." },
  { Icon: Scale, title: "Organizational Design and Governance", body: "Circles, roles, seasons and how power moves." },
];

export const DECK = [
  {
    Icon: Sprout,
    title: "Tired ground, coming back",
    body: "Pine plantations turning back toward food forests across Cascadia, one voyage at a time.",
  },
  {
    Icon: Sun,
    title: "A power plant that drives to the job",
    body: "By one in the afternoon the batteries are full and the panels are still pulling. We point that surplus at pumps on wells, tools on builds, and the lights of a work camp.",
  },
  {
    Icon: Anchor,
    title: "Run on Ship's Articles",
    body: "Real pirate ships ran on written articles. The crew voted on them, elected the captain and shared the work and the say. That's a village vote on wheels, so that's how we sail.",
  },
];

const WORDS: Record<number, string> = { 12: "Twelve", 13: "Thirteen", 14: "Fourteen", 15: "Fifteen", 16: "Sixteen", 17: "Seventeen", 18: "Eighteen", 19: "Nineteen", 20: "Twenty" };
const years = new Date().getFullYear() - 2014;
/** counted from the Heart Collaborative in 2014, so it's still true next January */
export const YEARS_OF_GAMES = WORDS[years] ?? String(years);

/** How many land projects have joined ReGen Civics, read live. Says nothing when the count can't be read. */
export function LiveProjects({ className = "" }: { className?: string }) {
  const { data } = trpc.game.liveStatus.useQuery(undefined, { staleTime: 5 * 60 * 1000, retry: false });
  const n = data?.projectCount ?? 0;
  if (!n) return null;
  return (
    <p className={className}>
      {n} land project{n === 1 ? " has" : "s have"} joined so far
    </p>
  );
}
