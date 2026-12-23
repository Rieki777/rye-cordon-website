/*
 * Sections for the night world (home and /games). Rye's voice, first person.
 * No em-dashes. Every external link opens in a new tab.
 */

import type { ReactNode } from "react";
import { Link } from "wouter";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowUpRight, ArrowRight, Sun, Anchor, Sprout, Scale, Eye, Heart, Users, Compass, Layers, Network } from "lucide-react";
import { games, gameById, type Game } from "./gamesData";
import { trpc } from "@/lib/trpc";
import { FACTS } from "@/data/facts";
import "@/styles/games.css";

/* ---------- small building blocks ---------- */

export function Reveal({ children, delay = 0, className = "" }: { children: ReactNode; delay?: number; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.7, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

export function Eyebrow({ children, color, center }: { children: ReactNode; color?: string; center?: boolean }) {
  return (
    <p className={`mpe-mono text-[0.75rem] mb-5 flex items-center gap-3 ${center ? "justify-center" : ""}`} style={{ color: color ?? "var(--gold)" }}>
      <span className="h-px w-8" style={{ background: "currentColor", opacity: 0.6 }} />
      {children}
      {center && <span className="h-px w-8" style={{ background: "currentColor", opacity: 0.6 }} />}
    </p>
  );
}

export function ExtLink({ href, children, className = "mpe-link" }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
      <ArrowUpRight className="w-4 h-4 shrink-0" />
    </a>
  );
}

/* ---------- marquee ---------- */

const WORDS = [
  "Infinite games",
  "Serious games",
  "Village economies",
  "Governance that works",
  "Regenerative finance",
  "Knowledge that outlives its keepers",
  "Love",
  "Truth",
  "Freedom",
];

export function Marquee() {
  const row = [...WORDS, ...WORDS];
  return (
    <div className="relative border-y-[1.5px] border-[color:var(--ink)] bg-[color:var(--paper)] py-4 overflow-hidden" aria-hidden="true">
      <div className="mpe-marquee-track">
        {row.map((w, i) => (
          <span key={i} className="flex items-center">
            <span className="mpe-display text-2xl md:text-3xl px-6 text-[color:var(--ink-soft)]">{w}</span>
            <span className="text-[color:var(--teal)]">✦</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/* ---------- thesis ---------- */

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

export function Thesis() {
  return (
    <section className="mpe-section mpe-aurora">
      <div className="container relative">
        <div className="grid lg:grid-cols-[1fr_1.1fr] gap-12 lg:gap-20 items-end mb-16 md:mb-20">
          <Reveal>
            <Eyebrow>Why games</Eyebrow>
            <h2 className="mpe-display text-4xl sm:text-5xl md:text-6xl">
              The most joyful way I know to build a <span className="mpe-gold-text">new civilization</span>.
            </h2>
          </Reveal>
          <Reveal delay={0.1}>
            <p className="text-lg md:text-xl mpe-soft leading-relaxed">
              My ultimate passion is helping us build civilizations based on love, truth and freedom. I've tried a lot
              of ways to get there. Games are the most effective one I've found, especially games built on economics,
              governance and finance that hold up in the real world. When the rules are fair and the play is fun,
              people show up again tomorrow.
            </p>
          </Reveal>
        </div>

        <div className="grid md:grid-cols-3 gap-5">
          {PILLARS.map(({ Icon, title, body }, i) => (
            <Reveal key={title} delay={i * 0.08}>
              <div className="mpe-card p-7 md:p-8 h-full hover:-translate-y-1">
                <div className="w-11 h-11 rounded-xl grid place-items-center mb-6 border border-[color:var(--line)] bg-[color:var(--paper)]">
                  <Icon className="w-5 h-5 mpe-gold" />
                </div>
                <h3 className="mpe-display text-2xl mb-3">{title}</h3>
                <p className="mpe-soft leading-relaxed">{body}</p>
              </div>
            </Reveal>
          ))}
        </div>

        <Reveal delay={0.1}>
          <div className="mt-16 md:mt-20 grid sm:grid-cols-3 gap-8 text-center">
            {TRIAD.map(({ Icon, word, line }) => (
              <div key={word}>
                <Icon className="w-5 h-5 mx-auto mb-3 mpe-gold" />
                <p className="mpe-display text-3xl md:text-4xl">{word}</p>
                <p className="mpe-serif-italic text-xl mpe-soft mt-1">{line}</p>
              </div>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ---------- game art (no external images needed) ---------- */

function GameArt({ game }: { game: Game }) {
  if (game.image) {
    return (
      <img
        src={game.image}
        srcSet={game.imageSm ? `${game.imageSm} 640w, ${game.image} 1280w` : undefined}
        sizes={game.imageSm ? "(max-width: 700px) 92vw, 600px" : undefined}
        alt={game.imageAlt ?? ""}
        style={{ objectPosition: game.imagePosition ?? "center" }}
        loading="lazy"
        className="absolute inset-0 w-full h-full object-cover transition-transform duration-[1.2s] ease-out group-hover:scale-105"
      />
    );
  }
  const a = game.accent;
  if (game.id === "amora") {
    return (
      <svg viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 w-full h-full" aria-hidden="true">
        <defs>
          <linearGradient id="am-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2a1a3a" />
            <stop offset="0.55" stopColor="#c2604a" />
            <stop offset="1" stopColor="#f2a07b" />
          </linearGradient>
        </defs>
        <rect width="400" height="240" fill="url(#am-sky)" />
        <circle cx="270" cy="150" r="34" fill="#ffd7a0" opacity="0.95" />
        <rect y="160" width="400" height="80" fill="#1c3b4a" />
        <path d="M0 165 H400" stroke="#ffd7a0" strokeOpacity="0.5" />
        <path d="M200 172 h140 M230 182 h80 M250 192 h40" stroke="#ffd7a0" strokeOpacity="0.35" />
        <path d="M0 130 C60 90 110 110 160 140 C190 158 210 170 240 240 H0Z" fill="#0f2a20" />
        <path d="M0 170 C50 140 100 150 150 175 C175 188 190 205 205 240 H0Z" fill="#0a1d16" />
        <g fill="#0a1d16">
          <path d="M70 120 l6 -34 l6 34z" />
          <path d="M95 128 c0 -20 4 -30 4 -30 s4 10 4 30z" />
          <circle cx="40" cy="120" r="14" />
          <circle cx="120" cy="135" r="11" />
        </g>
      </svg>
    );
  }
  if (game.id === "regencivics") {
    const hexes = [];
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 10; c++) {
        const x = c * 46 + (r % 2 ? 23 : 0);
        const y = r * 40;
        const lit = (r * 7 + c * 3) % 9 === 0;
        hexes.push(
          <polygon
            key={`${r}-${c}`}
            points="0,-22 19,-11 19,11 0,22 -19,11 -19,-11"
            transform={`translate(${x} ${y + 20})`}
            fill={lit ? a : "transparent"}
            fillOpacity={lit ? 0.35 : 0}
            stroke={a}
            strokeOpacity={lit ? 0.9 : 0.2}
          />,
        );
      }
    }
    return (
      <svg viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 w-full h-full" aria-hidden="true">
        <rect width="400" height="240" fill="#f3ead2" />
        {hexes}
      </svg>
    );
  }
  // village-os: a network of circles around a core
  const ring = Array.from({ length: 12 }, (_, i) => {
    const t = (i / 12) * Math.PI * 2;
    return { x: 200 + Math.cos(t) * 92, y: 120 + Math.sin(t) * 74 };
  });
  return (
    <svg viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 w-full h-full" aria-hidden="true">
      <rect width="400" height="240" fill="#f3ead2" />
      {ring.map((p, i) => (
        <g key={i}>
          <line x1="200" y1="120" x2={p.x} y2={p.y} stroke={a} strokeOpacity="0.25" />
          <line x1={p.x} y1={p.y} x2={ring[(i + 1) % 12].x} y2={ring[(i + 1) % 12].y} stroke={a} strokeOpacity="0.4" />
          <circle cx={p.x} cy={p.y} r={i % 3 === 0 ? 7 : 4} fill={a} fillOpacity={i % 3 === 0 ? 0.9 : 0.5} />
        </g>
      ))}
      <circle cx="200" cy="120" r="22" fill="none" stroke={a} strokeWidth="2" />
      <circle cx="200" cy="120" r="10" fill={a} />
    </svg>
  );
}

export function LiveSeasonLine() {
  const { data } = trpc.game.liveStatus.useQuery(undefined, { staleTime: 5 * 60 * 1000, retry: false });
  if (!data?.season && !data?.projectCount) return null;
  return (
    <p className="mpe-mono text-[0.75rem] mt-3" style={{ color: "var(--teal)" }}>
      Now: {data.season?.name}
      {data.projectCount ? ` · ${data.projectCount} land project${data.projectCount === 1 ? "" : "s"}` : ""}
    </p>
  );
}

/* ---------- games grid ---------- */

export function GameCard({ game, i }: { game: Game; i: number }) {
  return (
    <Reveal delay={i * 0.07} className="h-full">
      <article
        className="group mpe-card h-full flex flex-col overflow-hidden hover:-translate-y-1.5"
        style={{ boxShadow: `0 30px 80px -50px ${game.accent}` }}
      >
        <div className="relative aspect-[16/10] overflow-hidden">
          <GameArt game={game} />
          <div className="absolute inset-x-0 bottom-0 h-px bg-[color:var(--ink)]" />
          <span className="absolute top-4 left-4 mpe-chip mpe-mono" style={{ color: game.accent }}>
            <span className={`mpe-dot ${game.status === "hiring" || game.status === "live" ? "mpe-breathe" : ""}`} />
            {game.statusLabel}
          </span>
        </div>
        <div className="p-6 md:p-7 flex flex-col flex-1">
          <p className="mpe-mono text-[0.75rem] mpe-faint mb-2">{game.kind}</p>
          <h3 className="mpe-display text-3xl mb-2">{game.name}</h3>
          <p className="mpe-serif-italic text-xl leading-snug mb-4" style={{ color: game.accent }}>
            {game.tagline}
          </p>
          <p className="mpe-soft leading-relaxed text-[0.97rem] flex-1">{game.blurb}</p>
          {game.id === "regencivics" && <LiveSeasonLine />}
          <div className="mt-6 pt-5 border-t border-[color:var(--line)] flex flex-wrap gap-x-5 gap-y-3 text-sm">
            {game.links.map((l) => (
              <ExtLink key={l.href} href={l.href}>
                {l.label}
              </ExtLink>
            ))}
          </div>
        </div>
      </article>
    </Reveal>
  );
}

export function GamesGrid({
  id = "games",
  only,
  eyebrow = "Choose your game",
  title = "Games I'm playing right now",
  blurb = "Regenerative village games are my favorite games of all. These are the ones I wake up inside of every day.",
}: {
  id?: string;
  only?: string[];
  eyebrow?: string;
  title?: string;
  blurb?: string;
}) {
  const list = only ? games.filter((g) => only.includes(g.id)) : games;
  return (
    <section id={id} className="mpe-section scroll-mt-20">
      <div className="container">
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6 mb-12 md:mb-16">
          <Reveal>
            <Eyebrow>{eyebrow}</Eyebrow>
            <h2 className="mpe-display text-4xl sm:text-5xl md:text-6xl max-w-2xl">{title}</h2>
          </Reveal>
          <Reveal delay={0.1}>
            <p className="mpe-soft max-w-md text-lg leading-relaxed">{blurb}</p>
          </Reveal>
        </div>
        <div className="grid md:grid-cols-2 gap-6 md:gap-7">
          {list.map((g, i) => (
            <GameCard key={g.id} game={g} i={i} />
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------- the playable demo, framed ---------- */

export function PlaySection({ children }: { children: ReactNode }) {
  return (
    <section id="play" className="mpe-section scroll-mt-20">
      <div className="container relative">
        <div className="max-w-3xl mb-12 md:mb-14">
          <Reveal>
            <Eyebrow color="var(--teal)">Play it · 60 seconds</Eyebrow>
            <h2 className="mpe-display text-4xl sm:text-5xl md:text-6xl mb-6">
              The game that <span className="mpe-gold-text">remembers</span>.
            </h2>
            <p className="text-lg md:text-xl mpe-soft leading-relaxed">
              My latest obsession is weaving games on top of living knowledge bases. Most communities quietly depend on
              one or two people who hold everything in their heads. When those people burn out or move on, the game
              collapses. Try it both ways.
            </p>
          </Reveal>
        </div>
        <Reveal delay={0.1}>{children}</Reveal>
      </div>
    </section>
  );
}

/* ---------- Amora ---------- */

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

export function HiringCard() {
  return (
    <div
      className="relative overflow-hidden rounded-lg p-7 md:p-9 border-[1.5px] shadow-[5px_7px_0_var(--tan)]"
      style={{
        borderColor: "var(--ink)",
        background: "#fbf3e8",
      }}
    >
      <img
        src="/images/games/amora-ridge.webp"
        alt="Two people sitting on the ridge at Amora looking out over the forest to the ocean"
        loading="lazy"
        className="w-full h-48 md:h-56 object-cover rounded-2xl mb-6"
        style={{ objectPosition: "center 70%" }}
      />
      <span className="mpe-chip mpe-mono mb-5" style={{ color: "var(--coral)" }}>
        <span className="mpe-dot mpe-breathe" />
        Amora is hiring
      </span>
      <h3 className="mpe-display text-3xl md:text-4xl mb-4">Come build with us.</h3>
      <p className="mpe-soft leading-relaxed mb-7 text-lg">
        We're growing the team for amora.cr and for the Amora Game. If you're a builder, a grower, a steward, a finance
        mind or a game designer, and you want your work to become a living village, I want to hear from you.
        Pick a role in the Amora Game and tell us what you'd bring, or write to me directly. I built Amora's roles board,
        and the whole Amora Game it lives in, as part of my work there. It's a working example of what I bring to a village.
      </p>
      <div className="flex flex-wrap gap-3">
        <a href="https://amora.regencivics.earth/roles" target="_blank" rel="noopener noreferrer" className="mpe-btn mpe-btn-gold whitespace-nowrap">
          See the open roles
          <ArrowUpRight className="w-4 h-4" />
        </a>
        <Link href="/contact?path=crew" className="mpe-btn mpe-btn-ghost whitespace-nowrap">
          Write to me
        </Link>
      </div>
    </div>
  );
}

export function AmoraFeature() {
  const g = gameById("amora");
  return (
    <section id="amora" className="relative scroll-mt-20 py-10 md:py-14">
      <div className="fj-page container">
      <span className="fj-tape -top-3 left-10 -rotate-3" aria-hidden="true" />
      <Reveal>
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div>
            <Eyebrow color="var(--coral)">Now playing · Specimen No. 01 · Costa Rica</Eyebrow>
            <h2 className="mpe-display text-5xl sm:text-6xl md:text-7xl">Amora</h2>
          </div>
          <span className="mpe-chip mpe-mono rotate-3" style={{ color: "var(--coral)" }}>Hiring</span>
        </div>
      </Reveal>
      <div className="relative h-[42vh] min-h-[300px] max-h-[520px] rounded-lg overflow-hidden border-[1.5px] border-[color:var(--ink)]">
        <div className="absolute inset-0 grid grid-cols-1 sm:grid-cols-3 gap-[3px] bg-[color:var(--ink)]">
          <img src="/images/games/amora-sunset-1.webp" alt="Acro yoga silhouetted against the sun setting over the ocean at Amora" className="w-full h-full object-cover" style={{ objectPosition: "center 30%" }} loading="lazy" />
          <img src="/images/games/amora-sunset-2.webp" alt="A child on a parent's shoulders under a pink sunset sky at Amora" className="hidden sm:block w-full h-full object-cover" loading="lazy" />
          <img src="/images/games/amora-sunset-3.webp" alt="Two acro yoga poses silhouetted on the ridge at dusk at Amora" className="hidden sm:block w-full h-full object-cover" style={{ objectPosition: "center 40%" }} loading="lazy" />
        </div>
      </div>
      <p className="mpe-hand text-2xl mt-3 text-right">sunsets on the ridge at Amora</p>

      <div className="pt-8">
        <div className="grid lg:grid-cols-[1.1fr_1fr] gap-12 lg:gap-16">
          <div>
            <Reveal>
              <p className="mpe-serif-italic text-2xl md:text-3xl leading-snug mb-8" style={{ color: "var(--coral)" }}>
                A regenerative village on the South Pacific coast of Costa Rica, organized as one infinite game.
              </p>
              <div className="space-y-5 text-lg mpe-soft leading-relaxed">
                <p>
                  Amora is a multigenerational village in Dominicalito, a ten-minute walk from the beach. Households will
                  own their homes, and every resident is a co-steward of the land, which we hold as a whole.
                </p>
                <p>
                  <strong className="text-[color:var(--ink)]">The Amora Game</strong> is how we organize ourselves. Each person finds
                  where what they love, what they're good at, and what the village needs all meet. Then they take up
                  roles in circles, take quests, and plan their part each season. There are no bosses. Decisions move
                  by proposal and consent, and every member can read the ledger.
                </p>
                <p>
                  This is my active role right now. I hold three roles at Amora, and my whole job is to build the human
                  structures and the interfaces so Amora runs without any one of us holding all the threads.
                </p>
              </div>
            </Reveal>

            <Reveal delay={0.1}>
              <dl className="grid grid-cols-2 gap-px mt-10 rounded-2xl overflow-hidden border border-[color:var(--line)] bg-[color:var(--line)]">
                {AMORA_FACTS.map((f) => (
                  <div key={f.v} className="bg-[color:var(--night)] p-5 md:p-6">
                    <dt className="mpe-display text-3xl md:text-4xl" style={{ color: "var(--coral)" }}>
                      {f.k}
                    </dt>
                    <dd className="mpe-soft text-sm mt-1 leading-snug">{f.v}</dd>
                  </div>
                ))}
              </dl>
            </Reveal>

            <Reveal delay={0.15}>
              <div className="flex flex-wrap gap-x-6 gap-y-3 mt-8">
                {g.links.map((l) => (
                  <ExtLink key={l.href} href={l.href}>
                    {l.label}
                  </ExtLink>
                ))}
              </div>
            </Reveal>
          </div>

          <div className="space-y-6">
            <Reveal delay={0.05}>
              <div className="mpe-card p-7 md:p-8">
                <p className="mpe-mono text-[0.75rem] mpe-faint mb-5">Roles I hold (filled)</p>
                <ul className="space-y-5">
                  {ROLES.map(({ Icon, title, body }) => (
                    <li key={title} className="flex gap-4">
                      <span className="w-10 h-10 rounded-xl shrink-0 grid place-items-center border border-[color:var(--line)]" style={{ color: "var(--coral)" }}>
                        <Icon className="w-4.5 h-4.5" />
                      </span>
                      <div>
                        <p className="font-semibold text-[color:var(--ink)]">{title}</p>
                        <p className="mpe-soft text-[0.95rem]">{body}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </Reveal>
            <Reveal delay={0.08}>
              <a
                href="https://amora.regencivics.earth/roles"
                target="_blank"
                rel="noopener noreferrer"
                className="group block mpe-card overflow-hidden hover:-translate-y-1"
              >
                <div className="relative aspect-[16/9] overflow-hidden border-b border-[color:var(--line)]">
                  <img
                    src="/images/games/amora-onboarding-roles.webp"
                    alt="The Join the founding team page in the Amora Game, showing open and filled roles"
                    loading="lazy"
                    className="w-full h-full object-cover object-top transition-transform duration-[1.2s] group-hover:scale-105"
                  />
                </div>
                <div className="p-6 md:p-7">
                  <p className="mpe-mono text-[0.75rem] mb-2" style={{ color: "var(--coral)" }}>An example of my work</p>
                  <h3 className="mpe-display text-2xl md:text-3xl mb-2">Amora's onboarding journey</h3>
                  <p className="mpe-soft leading-relaxed">
                    I designed and built how people find their place at Amora: every role written down with its purpose
                    and powers, open roles shown live, and a path from curious visitor to founding team.
                  </p>
                  <span className="mpe-link mt-4">
                    Walk the journey <ArrowUpRight className="w-4 h-4" />
                  </span>
                </div>
              </a>
            </Reveal>
            <Reveal delay={0.12}>
              <HiringCard />
            </Reveal>
          </div>
        </div>
      </div>
      </div>
    </section>
  );
}

/* ---------- The ReGen Ship ---------- */

export const DECK = [
  {
    Icon: Sprout,
    title: "Seeds, spring water, compost",
    body: "The ship carries all three wherever it goes, to heal tired ground across Cascadia: pine plantations turning back toward food forests, one voyage at a time.",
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

export function ShipFeature() {
  const g = gameById("ship");
  return (
    <section id="ship" className="relative scroll-mt-20 py-10 md:py-14">
      <div className="fj-page container">
        <span className="fj-tape -top-3 right-12 rotate-2" aria-hidden="true" />
        <Reveal>
          <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
            <div>
              <Eyebrow color="var(--sea)">Now sailing · Specimen No. 02 · {g.where}</Eyebrow>
              <h2 className="mpe-display text-5xl sm:text-6xl md:text-7xl">The ReGen Ship</h2>
              <p className="mpe-serif-italic text-2xl md:text-3xl mt-3" style={{ color: "var(--sea)" }}>
                A regenerative pirate ship. Sail Cascadia, plant as you go.
              </p>
            </div>
            <span className="mpe-chip mpe-mono -rotate-3" style={{ color: "var(--sea)" }}>Sailing</span>
          </div>
        </Reveal>
        <figure className="relative rounded-lg overflow-hidden border-[1.5px] border-[color:var(--ink)] h-[46vh] min-h-[300px] max-h-[560px] mb-10">
          <img src="/images/games/ship-crater-lake-day.webp" alt="The ReGen Ship parked above Crater Lake on a clear summer day" className="absolute inset-0 w-full h-full object-cover" style={{ objectPosition: "50% 72%" }} loading="lazy" />
        </figure>

        <div className="mb-14">
          <Reveal className="max-w-3xl mb-12">
            <p className="text-lg md:text-xl mpe-soft leading-relaxed">
              The ReGen Ship regenerates landscapes wherever it goes. It carries seeds, spring water and compost to
              heal land across the Cascadia bioregion, where it does most of its voyaging. You can rent a voyage, from
              a week to a full lunar cycle, and spend it planting. It's also the flagship of a fleet: regenerative
              pirates who roll onto land projects together, help raise the first gardens and structures, and leave a
              stronger village behind.
            </p>
            <div className="flex flex-wrap gap-3 mt-8">
              <a href="https://regencivics.earth/ship" target="_blank" rel="noopener noreferrer" className="mpe-btn mpe-btn-gold whitespace-nowrap">
                Board the ship
                <ArrowUpRight className="w-4 h-4" />
              </a>
              <a href="https://regencivics.earth/ship/quest" target="_blank" rel="noopener noreferrer" className="mpe-btn mpe-btn-ghost whitespace-nowrap">
                The ReGen Ship Quest
              </a>
            </div>
          </Reveal>
          <div className="grid md:grid-cols-3 gap-4 md:gap-5">
            {DECK.map(({ Icon, title, body }, i) => (
              <Reveal key={title} delay={i * 0.08} className="h-full">
                <div className="mpe-card p-7 h-full">
                  <Icon className="w-5 h-5 mb-5" style={{ color: "var(--sea)" }} />
                  <h3 className="mpe-display text-2xl mb-3 leading-tight">{title}</h3>
                  <p className="mpe-soft text-[0.93rem] leading-relaxed">{body}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
        <Reveal>
          <figure className="relative rounded-lg overflow-hidden border-[1.5px] border-[color:var(--ink)]">
            <img src="/images/games/ship-panorama.webp" alt="Panorama of the ReGen Ship on the road around Crater Lake under a blue sky" loading="lazy" width={1280} height={366} className="w-full h-auto" />
            <figcaption className="absolute bottom-2 left-3 mpe-mono text-[0.75rem] bg-[color:var(--paper)] px-2 py-1 rounded">Crater Lake, Oregon · July 2026</figcaption>
          </figure>
        </Reveal>
      </div>
    </section>
  );
}

/* ---------- quest log (lineage) ---------- */

const QUESTS = [
  { year: "2014", title: "The Heart Collaborative", body: "The first campaign. A holistic cooperative where the rules of every later game got their first playtest." },
  { year: "2017", title: "SEEDS", body: `A regenerative currency played by ${FACTS.seedsCitizens} citizens around the world. Money redesigned to reward healing.` },
  { year: FACTS.hyphaStart, title: "Hypha", body: "Coordination tools for organizations that run without bosses: proposals, roles and consent." },
  { year: "2022", title: "The fatherhood quest", body: "Four years raising my children. I came back with more clarity than I left with." },
  { year: "2026", title: "ReGen Civics and Village OS", body: "Back in the game, building the civic board and the open engine villages run on." },
  { year: "Now", title: "Amora and the ReGen Ship", body: "A village in Costa Rica and a pirate fleet in Cascadia. The games I'm inside every day.", now: true },
];

export function QuestLog() {
  return (
    <section className="mpe-section">
      <div className="container">
        <Reveal>
          <Eyebrow>Quest log</Eyebrow>
          <h2 className="mpe-display text-4xl sm:text-5xl md:text-6xl mb-14 max-w-3xl">Twelve years of games for Earth.</h2>
        </Reveal>
        <div className="relative">
        <div className="hidden lg:block absolute left-0 right-0 top-[11px] mpe-rule" aria-hidden="true" />
        <ol className="relative grid md:grid-cols-3 lg:grid-cols-6 gap-6 lg:gap-4">
          {QUESTS.map((q, i) => (
              <motion.li
                key={q.title}
                className="relative pl-8 lg:pl-0 lg:pt-10"
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-80px" }}
                transition={{ duration: 0.7, delay: i * 0.06, ease: [0.22, 1, 0.36, 1] }}
              >
                <span
                  className={`absolute left-0 top-1 lg:top-0 w-[22px] h-[22px] rounded-full border-2 grid place-items-center ${q.now ? "mpe-breathe" : ""}`}
                  style={{ borderColor: "var(--gold)", background: q.now ? "var(--gold)" : "var(--night)" }}
                  aria-hidden="true"
                />
                <p className="mpe-mono text-[0.75rem] mpe-gold mb-2">{q.year}</p>
                <h3 className="mpe-display text-xl mb-2 leading-tight">{q.title}</h3>
                <p className="mpe-soft text-[0.93rem] leading-relaxed">{q.body}</p>
              </motion.li>
          ))}
        </ol>
        </div>
      </div>
    </section>
  );
}

/* ---------- how I build a game ---------- */

const STEPS = [
  { n: "01", title: "Find the purpose", body: "What is this village for? We start where each player's purpose meets what the land and the people need." },
  { n: "02", title: "Design the economy", body: "What counts as a contribution, how it's recognized, and how money and value flow back to the land." },
  { n: "03", title: "Set the governance", body: "Circles, roles, terms and proposals. Who holds which power, and exactly how to hand it back." },
  { n: "04", title: "Weave the knowledge", body: "Every rule, role card, decision and lesson goes into a living knowledge base the whole village can read." },
  { n: "05", title: "Play in seasons", body: "Moons and seasons give the game a rhythm. Everyone re-chooses their part. The game learns and gets better." },
];

export function BuildSteps() {
  return (
    <section className="mpe-section">
      <div className="container">
        <Reveal>
          <Eyebrow>How I build a game</Eyebrow>
          <h2 className="mpe-display text-4xl sm:text-5xl md:text-6xl mb-14 max-w-3xl">From a piece of land to a game that plays itself.</h2>
        </Reveal>
        <div className="grid md:grid-cols-5 gap-4">
          {STEPS.map((s, i) => (
            <Reveal key={s.n} delay={i * 0.06} className="h-full">
              <div className="mpe-card p-6 h-full">
                <p className="mpe-mono text-xs mpe-gold mb-6">{s.n}</p>
                <h3 className="mpe-display text-2xl mb-3 leading-tight">{s.title}</h3>
                <p className="mpe-soft text-[0.95rem] leading-relaxed">{s.body}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------- closing invitation ---------- */

export function FinalCTA() {
  return (
    <section className="mpe-section mpe-aurora overflow-hidden">
      <div className="container relative text-center max-w-4xl">
        <Reveal>
          <Eyebrow center>Your move</Eyebrow>
          <h2 className="mpe-display text-5xl sm:text-6xl md:text-7xl mb-8">
            Pull up a chair. <span className="mpe-gold-text">There's a role for you.</span>
          </h2>
          <p className="text-lg md:text-xl mpe-soft leading-relaxed max-w-2xl mx-auto mb-10">
            If you steward land and want a village economy that works, or you want to take a role in any of my games,
            write to me. Tell me what you're playing for.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Link href="/contact" className="mpe-btn mpe-btn-gold">
              Start a conversation
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link href="/work-with-me" className="mpe-btn mpe-btn-ghost">
              Ways to play with me
            </Link>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
