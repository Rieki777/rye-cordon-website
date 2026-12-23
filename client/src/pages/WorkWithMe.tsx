/*
 * Play With Me: choose the character you want me to be. A trail down the
 * golden painting through five versions of Rye, the Village Game Designer
 * first and largest, then how a game with him begins, questions, and the
 * choice. Field Journal style. Rye's voice. No em-dashes.
 */

import { Link } from "wouter";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, ArrowDown, ArrowUpRight, ShieldCheck } from "lucide-react";
import ScrollPainting from "@/components/ScrollPainting";
import Clearing from "@/components/living/Clearing";
import { TrailMap, Waypoint, TrailIndex } from "@/components/expedition/Trail";
import { Reveal } from "@/components/games/GameSections";
import VillageGame from "@/components/work/VillageGame";
import { MeAs, Plate, PriceTag, Sheet, Sprout } from "@/components/work/bits";
import "@/styles/work.css";
import FeaturedCourse from "@/components/FeaturedCourse";

const STOPS = [
  { id: "village", n: "I", name: "Village Game Designer" },
  { id: "stage", n: "II", name: "Storyteller" },
  { id: "seeker", n: "III", name: "Guide" },
  { id: "crew", n: "IV", name: "Crewmate" },
  { id: "wildcard", n: "V", name: "Wildcard" },
];

const CAST = [
  { id: "village", short: "Village Game Designer", img: "/images/quest/village.webp", pos: "62% 60%" },
  { id: "stage", short: "Storyteller", img: "/images/quest/stage.webp", pos: "50% 45%" },
  { id: "seeker", short: "Guide", img: "/images/quest/seeker.webp", pos: "68% 30%" },
  { id: "crew", short: "Crewmate", img: "/images/quest/crew.webp", pos: "50% 55%" },
  { id: "wildcard", short: "Wildcard", img: "/images/quest/wildcard.webp", pos: "50% 50%" },
];

function Hero() {
  const reduce = useReducedMotion();
  const rise = (d: number) =>
    reduce
      ? {}
      : {
          initial: { opacity: 1, y: 22 },
          animate: { opacity: 1, y: 0 },
          transition: { delay: d, duration: 0.9, ease: [0.22, 1, 0.36, 1] as const },
        };
  return (
    <section className="relative pt-24 md:pt-32 mb-20 md:mb-28" aria-labelledby="ww-title">
      <motion.div {...rise(0.05)} className="ex-card fj-ruled ww-hero">
        <div className="ww-hero-grid">
          <div className="ww-hero-text">
            <p className="mpe-mono text-[0.75rem] mb-5" style={{ color: "#4b6b3a" }}>
              Play with me · five versions of me
            </p>
            <h1 id="ww-title" className="mpe-display ww-h1">
              Choose the character you want <span className="mpe-gold-text">me to be.</span>
            </h1>
            <p className="mpe-serif-italic text-[1.45rem] sm:text-[1.7rem] mt-5 leading-snug">
              Each one plays a different game with you. Pick yours and we'll <span className="whitespace-nowrap">co-create</span> the rest.
            </p>
            <p className="mpe-soft text-lg leading-relaxed mt-5 max-w-2xl">
              Most people meet me on a stage. A few villages each year bring me in to design the game they'll play
              together, and a few people walk a whole year beside me. Some come to build with me in one of my games:
              Amora, the ReGen Ship, ReGen Civics or Village OS. Prices and commitments are right on the cards, so you can choose with your eyes open.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 mt-8">
              <a href="#village" className="mpe-btn mpe-btn-gold">
                Meet the characters
                <ArrowDown className="w-4 h-4" />
              </a>
              <Link href="/roles" className="mpe-btn mpe-btn-ghost">
                Explore open roles
              </Link>
            </div>
          </div>
          <figure className="ww-portrait">
            <span className="ww-portrait-frame">
              <img src="/images/rye-portrait.webp" alt="Rye (Rieki) Cordon" width={480} height={893} fetchPriority="high" decoding="async" />
            </span>
            <span className="ww-portrait-hi mpe-hand" aria-hidden="true">
              hi, it's Rye.
              <br />
              the real one.
            </span>
            <figcaption>
              <span className="ww-portrait-name">Rye (Rieki) Cordon</span>
              <span className="ww-portrait-role">Game designer for real life</span>
            </figcaption>
          </figure>
        </div>

        <nav className="ww-cast" aria-label="The five characters">
          <p className="mpe-hand ww-cast-note">the cast. tap one to jump to it.</p>
          <p className="mpe-hand ww-fav" aria-hidden="true">
            <span>
              my favorite
              <br />
              game to play
            </span>
            <svg width="48" height="28" viewBox="0 0 48 28" fill="none" stroke="#2c6464" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M2 22C14 8 30 5 44 11" />
              <path d="M36 4l8 7-9 5" />
            </svg>
          </p>
          <ul>
            {CAST.map((c, i) => (
              <li key={c.id} style={{ ["--i" as string]: i }}>
                <a href={`#${c.id}`}>
                  <span className="ww-cast-img">
                    <img src={c.img} alt="" loading="lazy" style={{ objectPosition: c.pos }} />
                  </span>
                  <span className="ww-cast-name">{c.short}</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <span className="ww-start-pin" data-pin="center" aria-hidden="true" />
      </motion.div>
    </section>
  );
}

function Storyteller() {
  const C = "#7a5230";
  return (
    <Waypoint id="stage" n="II" color={C} side="left" width={940} label="The Storyteller">
      <div className="ww-stage-art">
        <Plate src="/images/quest/stage.webp" alt="Watercolor of a village gathered at a long table under lanterns, listening and deciding together" />
        <figure className="ww-polaroid">
          <img src="/images/rye-speaking-sm.webp" alt="Rye speaking on stage with a microphone, a slide about meeting human needs behind him" loading="lazy" />
          <figcaption className="mpe-hand">me, mid-story</figcaption>
        </figure>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3 mt-6">
        <MeAs name="The Storyteller" color={C} id="stage-title" />
        <span className="mpe-chip mpe-mono rotate-2 mb-1" style={{ color: C }}>
          <span className="mpe-dot" />
          Most common
        </span>
      </div>
      <p className="mpe-serif-italic text-[1.5rem] leading-snug mt-3" style={{ color: C }}>
        Bring me to your stage.
      </p>
      <p className="mpe-soft text-[1.05rem] leading-relaxed mt-4">
        I speak about governance, coordination, and how to design infinite games for whatever beautiful thing you're trying
        to get humans to do together. People leave with a new way of seeing their own village, team or movement as a game
        they can redesign, and a few moves they can make on Monday.
      </p>
      <p className="mpe-mono text-[0.75rem] mt-6 mb-3" style={{ color: C }}>
        Watch me teach · my intro course on DAO design and tokenomics
      </p>
      <FeaturedCourse compact />
      <Sheet
        color={C}
        stats={[
          { k: "Quest length", v: "An hour to a few days" },
          { k: "Party", v: "Your whole room" },
          { k: "Formats", v: "Keynote, workshop, podcast, intensive" },
          { k: "Openings", v: "The most open" },
        ]}
      />
      <div className="flex flex-col sm:flex-row gap-3 mt-7">
        <Link href="/contact?path=stage" className="mpe-btn mpe-btn-gold">
          Bring me to your stage
          <ArrowRight className="w-4 h-4" />
        </Link>
        <Link href="/speaking" className="mpe-btn mpe-btn-ghost">
          See talks and formats
        </Link>
      </div>
    </Waypoint>
  );
}

const SEASONS = [
  { n: "Nourish", t: "Nutrient loading", d: "Whole-food plant-based eating, a gut reset, and building the reserves your body heals with." },
  { n: "Clear", t: "Fasting and cleansing", d: "Guided fasting cycles, breath work and deep rest, tuned to your body at every step." },
  { n: "Rebuild", t: "Gut and strength", d: "Probiotic foods, raw seasons, and the return of movement and physical strength." },
  { n: "Sustain", t: "Your new baseline", d: "A maintenance rhythm you own, with the habits and understanding to keep it." },
];

function Guide() {
  const C = "#44702f";
  return (
    <Waypoint id="seeker" n="III" color={C} side="right" width={940} label="The Guide">
      <Plate src="/images/quest/seeker.webp" alt="Watercolor of two people at sunrise on top of a mossy stone tower above a village" position="50% 40%" className="ww-plate-wide">
        <span className="ww-stamp ww-stamp-guide mpe-mono" aria-hidden="true">
          Very
          <br />
          limited
        </span>
      </Plate>
      <div className="ww-guide-head mt-6">
        <div>
          <p className="mpe-mono text-[0.75rem] mb-3" style={{ color: C }}>
            Character III · a few people at a time
          </p>
          <MeAs name="The Guide" color={C} id="seeker-title" />
          <p className="mpe-serif-italic text-[1.5rem] leading-snug mt-3" style={{ color: C }}>
            A full life reset, side by side.
          </p>
        </div>
        <PriceTag price="US$15,000+" line="1 year, 1-on-1" className="ww-tag-guide" />
      </div>
      <div className="space-y-4 mpe-soft text-[1.05rem] leading-relaxed mt-4">
        <p>
          Private 1-on-1 holistic coaching across body, mind and spirit, for one year. I use the terrain model of health,
          natural hygiene and years of my own practice and study. We work through diet, fasting, detox and how you live,
          until you understand how your body actually works and you've set up the conditions for it to heal.
        </p>
        <p>
          We start with a full picture of you: hormones, blood work, mindset, habits, nutrition, pH balance, allergies,
          relationships and thought patterns. It's built on my Operation Life Hack framework.
        </p>
      </div>
      <p className="ww-health-note">
        I'm a coach, not a doctor. Nothing here is medical advice, so keep your own doctor in the loop.
      </p>

      <div className="mt-8">
        <div className="flex flex-wrap items-end justify-between gap-2 mb-4">
          <h3 className="mpe-display text-3xl">The year moves in seasons.</h3>
          <p className="mpe-hand text-[1.4rem] leading-none">and round again, tuned to your body</p>
        </div>
        <ol className="ww-seasons">
          {SEASONS.map((s, i) => (
            <li key={s.n}>
              <span className="ww-season-n" aria-hidden="true">
                {i + 1}
              </span>
              <p className="mpe-mono text-[0.75rem]" style={{ color: C }}>
                {s.n}
              </p>
              <h4 className="mpe-display text-xl leading-tight mt-1">{s.t}</h4>
              <p className="mpe-soft text-sm leading-relaxed mt-1.5">{s.d}</p>
            </li>
          ))}
        </ol>
        <p className="mpe-faint text-sm leading-relaxed mt-3">
          Your month-by-month protocol is personal to your body and your history. We map it together in the first weeks.
        </p>
      </div>

      <div className="grid md:grid-cols-[1.2fr_1fr] gap-4 mt-7">
        <div className="ww-note">
          <p className="mpe-mono text-[0.75rem] mb-2" style={{ color: C }}>
            Every week you get
          </p>
          <ul className="ww-ticks ww-ticks-tight">
            {[
              "A 1-on-1 coaching session",
              "Personal meal plans",
              "A supplement regimen made for you",
              "Practice and lifestyle plans",
              "Direct support by text or call in the hard moments",
            ].map((x) => (
              <li key={x}>
                <Sprout color={C} />
                <span>{x}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="ww-guarantee">
          <p className="ww-guarantee-badge mpe-mono">
            <ShieldCheck className="w-4 h-4" />
            Refund guarantee
          </p>
          <p className="leading-relaxed mt-3">
            Not satisfied after the first 3 months? I refund 75%, no questions asked. After that, you can stop at any 3-month
            mark with a prorated refund.
          </p>
        </div>
      </div>

      <Sheet
        color={C}
        stats={[
          { k: "Quest length", v: "1 year" },
          { k: "Party", v: "You and me" },
          { k: "Your part", v: "60 to 90 min a week, plus daily practice" },
          { k: "Made for", v: "Chronic health challenges, a whole-food plant-based shift, radical ownership of your health" },
        ]}
      />
      <div className="flex flex-col sm:flex-row gap-3 mt-7">
        <Link href="/contact?path=seeker" className="mpe-btn mpe-btn-gold">
          Start my reset
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </Waypoint>
  );
}

function Ext({ href, children, className }: { href: string; children: React.ReactNode; className: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={`${className} whitespace-nowrap`}>
      {children}
      <ArrowUpRight className="w-4 h-4" />
    </a>
  );
}

function Crewmate() {
  const C = "#2c6464";
  return (
    <Waypoint id="crew" n="IV" color={C} side="left" width={860} label="The Crewmate">
      <Plate src="/images/quest/crew.webp" alt="Watercolor of neighbors building an earthship together from earth, tires and timber" position="50% 55%" className="ww-plate-wide" />
      <div className="flex flex-wrap items-end justify-between gap-3 mt-6">
        <MeAs name="The Crewmate" color={C} id="crew-title" />
        <span className="mpe-chip mpe-mono -rotate-2 mb-1" style={{ color: C }}>
          <span className="mpe-dot mpe-breathe" />
          Open roles
        </span>
      </div>
      <p className="mpe-serif-italic text-[1.5rem] leading-snug mt-3" style={{ color: C }}>
        Build with me, in any of my games.
      </p>
      <p className="mpe-soft text-[1.05rem] leading-relaxed mt-4">
        I build alongside you. Builders, growers, stewards, finance minds and game designers: tell me what you love
        creating and which game is calling you. Characters fill roles, and each role has a clear purpose and real powers.
      </p>
      <div className="grid sm:grid-cols-2 gap-4 mt-6">
        <div className="ww-crew">
          <p className="mpe-mono text-[0.75rem]" style={{ color: "#44702f" }}>
            Dominicalito, Costa Rica
          </p>
          <h3 className="mpe-display text-2xl mt-1">Amora</h3>
          <p className="mpe-soft text-sm leading-relaxed mt-1.5">
            A regenerative village on the South Pacific coast, organized as one infinite game. Most of my days go here.
          </p>
          <Ext href="https://amora.regencivics.earth/roles" className="mpe-link mpe-link-solo text-sm mt-3">
            See Amora's open roles
          </Ext>
        </div>
        <div className="ww-crew">
          <p className="mpe-mono text-[0.75rem]" style={{ color: C }}>
            Cascadia, from Ashland, Oregon
          </p>
          <h3 className="mpe-display text-2xl mt-1">The ReGen Ship</h3>
          <p className="mpe-soft text-sm leading-relaxed mt-1.5">
            A 40-foot solar land yacht that carries seeds, spring water and compost to heal land wherever it rolls.
          </p>
          <Ext href="https://regencivics.earth/ship" className="mpe-link mpe-link-solo text-sm mt-3">
            Board the ship
          </Ext>
        </div>
      </div>
      <div className="flex flex-col sm:flex-row flex-wrap gap-3 mt-7">
        <Link href="/roles" className="mpe-btn mpe-btn-gold" style={{ background: C }}>
          Explore open roles
          <ArrowRight className="w-4 h-4" />
        </Link>
        <Link href="/contact?path=crew" className="mpe-btn mpe-btn-ghost">
          Tell me what you'd bring
        </Link>
      </div>
    </Waypoint>
  );
}

function Wildcard() {
  const C = "#c8822e";
  return (
    <Waypoint id="wildcard" n="V" color={C} side="right" width={760} label="The Wildcard">
      <div className="ww-wild">
        <span className="ww-wild-window">
          <img src="/images/quest/wildcard.webp" alt="Watercolor of a round window looking out over terraced gardens and a village" loading="lazy" />
        </span>
        <div>
          <span className="mpe-chip mpe-mono rotate-1" style={{ color: "#94591a" }}>
            Open door
          </span>
          <div className="mt-4">
            <MeAs name="The Wildcard" color="#94591a" id="wildcard-title" />
          </div>
          <p className="mpe-serif-italic text-[1.4rem] leading-snug mt-3" style={{ color: "#94591a" }}>
            A version of me we haven't met yet.
          </p>
          <p className="mpe-soft leading-relaxed mt-3">
            Partnerships, media, a collaboration, or a wild idea that doesn't fit a box. Bring it, and we'll find the
            version of me it needs.
          </p>
          <Link href="/contact?path=wildcard" className="mpe-btn mpe-btn-ghost mt-6">
            Bring me something new
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </Waypoint>
  );
}

const STEPS = [
  {
    t: "Pick a character",
    d: "Choose the version of me you want and tell me about your vision, your people and where you're stuck, by voice or in writing. It shows us both whether we're a fit before anyone books a call.",
  },
  {
    t: "We talk",
    d: "If it feels aligned, I'll reach out to set up a call. It's free, and you'll walk away clearer about your next move whether or not we play together.",
  },
  {
    t: "Your plan",
    d: "From that call I write a plan for your engagement with clear deliverables, a timeline and the investment. Every village and every person is different, so every plan is too.",
  },
  {
    t: "We play",
    d: "We work closely, week by week, whether that's designing your village's game or walking through your reset. You get my full attention in every session.",
  },
];

function HowItBegins() {
  return (
    <section className="ex-card ex-stop ex-center ww-steps-card" style={{ ["--ex-w" as string]: "1000px" }} aria-labelledby="begins-title">
      <p className="mpe-hand text-3xl -rotate-2 mb-2">how a game with me begins</p>
      <h2 id="begins-title" className="mpe-display text-4xl sm:text-5xl">
        Four moves to the <span className="mpe-gold-text">first session.</span>
      </h2>
      <ol className="ww-steps">
        {STEPS.map((s, i) => (
          <li key={s.t}>
            <Reveal delay={i * 0.08}>
              <span className="ww-step-n">{i + 1}</span>
              <h3 className="mpe-display text-2xl mt-3">{s.t}</h3>
              <p className="mpe-soft leading-relaxed mt-2">{s.d}</p>
            </Reveal>
          </li>
        ))}
      </ol>
    </section>
  );
}

const FAQ = [
  {
    q: "How much time does it take on my end?",
    a: "For a village game, plan on 2 to 3 hours a week for our meetings and your review. For coaching, a weekly 60 to 90 minute session plus daily practice. Both need you in it. We build this side by side.",
  },
  {
    q: "Do you work with communities outside the US?",
    a: "Yes. Through SEEDS and Hypha I've worked with people across dozens of countries. Village design and coaching happen remotely, with in-person visits when the project calls for them. Time zones have never stopped us.",
  },
  {
    q: "I'm not sure which character I need.",
    a: "Pick the Wildcard and tell me what's on your mind. The first conversation is free and carries no obligation. We'll work out which version of me fits, or whether it's something new.",
  },
  {
    q: "How does the coaching refund guarantee work?",
    a: "If you're not satisfied after the first 3 months, I refund 75%, no questions asked. After that, you can stop at any 3-month mark with a prorated refund. I stand behind this work because I've seen what it does.",
  },
  {
    q: "Can I start with something smaller?",
    a: "The minimums are there because a village's game and a body's reset both need time to take root. A 2-week sprint would shortchange us both. If you want a smaller first step, bring me to your stage for a talk or a workshop.",
  },
  {
    q: "What makes your approach different?",
    a: "I've built what I teach. SEEDS, Hypha and The Heart Collaborative are real systems used by real people in real communities, and right now I'm building the Amora Game in Costa Rica. I bring a decade of hands-on experience designing regenerative economies, with the scars and lessons to match.",
  },
  {
    q: "How soon can we start?",
    a: "I play with only a few clients at a time. I'll answer your message within a few business days, and most engagements begin 2 to 4 weeks after our first call.",
  },
];

function Questions() {
  return (
    <section className="ex-card ex-stop ex-center ex-off" style={{ ["--ex-w" as string]: "860px" }} aria-labelledby="faq-title">
      <p className="mpe-mono text-[0.75rem] mb-3" style={{ color: "#4b6b3a" }}>
        Field questions
      </p>
      <h2 id="faq-title" className="mpe-display text-4xl sm:text-5xl mb-6">
        What people ask me first.
      </h2>
      <div className="ww-faq">
        {FAQ.map((f, i) => (
          <details key={f.q} open={i === 0}>
            <summary>
              <span className="mpe-display">{f.q}</span>
              <span className="ww-faq-plus" aria-hidden="true" />
            </summary>
            <p className="mpe-soft leading-relaxed">{f.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

const CHOOSE = [
  { id: "village", name: "The Village Game Designer", tag: "US$21,000+ · 3 months", img: "/images/quest/village.webp", c: "#2f5236" },
  { id: "stage", name: "The Storyteller", tag: "Most common", img: "/images/quest/stage.webp", c: "#7a5230" },
  { id: "seeker", name: "The Guide", tag: "US$15,000+ · 1 year", img: "/images/quest/seeker.webp", c: "#44702f" },
  { id: "crew", name: "The Crewmate", tag: "We're hiring", img: "/images/quest/crew.webp", c: "#2c6464" },
  { id: "wildcard", name: "The Wildcard", tag: "Open door", img: "/images/quest/wildcard.webp", c: "#94591a" },
];

function Choose() {
  return (
    <section className="ex-card ex-stop ex-center text-center ww-choose" style={{ ["--ex-w" as string]: "1080px" }} aria-labelledby="choose-title">
      <span className="ww-end-pin" data-pin="center" aria-hidden="true" />
      <p className="mpe-mono text-[0.75rem] mb-3" style={{ color: "#7a5230" }}>
        The end of the trail is yours
      </p>
      <h2 id="choose-title" className="mpe-display text-5xl md:text-6xl">
        Who do you want me <span className="mpe-gold-text">to be?</span>
      </h2>
      <p className="mpe-soft text-lg leading-relaxed mt-4 mb-8 max-w-2xl mx-auto">
        Pick a card and talk it out with me by voice, or write if you'd rather. Best done outside, looking at something
        beautiful. I listen to every voice note myself.
      </p>
      <ul className="ww-deck">
        {CHOOSE.map((c, i) => (
          <li key={c.id} style={{ ["--i" as string]: i - 2 }}>
            <Link href={`/contact?path=${c.id}`} className="ww-deck-card group">
              <span className="ww-deck-img">
                <img src={c.img} alt="" loading="lazy" />
              </span>
              <span className="block p-3 text-left">
                <span className="mpe-mono text-[0.75rem] block mb-1" style={{ color: c.c }}>
                  {c.tag}
                </span>
                <span className="mpe-hand text-lg leading-none block" style={{ color: c.c }}>
                  me as
                </span>
                <span className="mpe-display text-lg leading-tight block">{c.name}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="flex flex-col sm:flex-row gap-3 justify-center mt-9">
        <Link href="/contact" className="mpe-btn mpe-btn-gold">
          Start a conversation
          <ArrowRight className="w-4 h-4" />
        </Link>
        <Link href="/roles" className="mpe-btn mpe-btn-ghost">
          Explore open roles
        </Link>
      </div>
      <p className="mpe-hand text-2xl mt-6">I answer within a few business days.</p>
    </section>
  );
}

export default function WorkWithMe() {
  return (
    <>
      <ScrollPainting painting="golden" />
      <div className="mpe ww">
        <TrailIndex stops={STOPS} />
        <div className="ex-wrap">
          <TrailMap>
            <Hero />
            <VillageGame />
            <Clearing />
            <Storyteller />
            <Clearing />
            <Guide />
            <Crewmate />
            <Clearing />
            <Wildcard />
            <HowItBegins />
            <Clearing />
            <Questions />
            <Choose />
          </TrailMap>
        </div>
        <div className="h-16" />
      </div>
    </>
  );
}
