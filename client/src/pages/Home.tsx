/*
 * Home, v4: the Expedition Map. A trailhead, then a dotted trail that winds
 * down the painting through six waypoints: Amora (hiring), the ReGen Ship,
 * a rest stop with the playable experiment, ReGen Civics, Village OS, and the
 * visitor's own path. A lookout over the whole trail, then base camp.
 * Rye's voice. No em-dashes.
 */

import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, ArrowDown, ArrowUpRight, BookOpen } from "lucide-react";
import ScrollPainting from "@/components/ScrollPainting";
import SacredSeed from "@/components/living/SacredSeed";
import VideoZeppelin, { FILM_COUNT, filmsSeen } from "@/components/living/VideoZeppelin";
import { forestSummary, forestTally } from "@/components/living/forestStore";
import { zeppelin } from "@/data/zeppelins";
import { FACTS } from "@/data/facts";
import { LITE } from "@/lib/lite";
import VoiceButton from "@/components/voice/VoiceButton";
import { useVoices } from "@/components/voice/useVoices";
import ReelStrip from "@/components/reel/ReelStrip";
import FeaturedCourse from "@/components/FeaturedCourse";
import { useReel, isVideo, when, smallThumb } from "@/components/reel/useReel";
import { TOP, compact, type Highlight } from "@/data/highlights";
import BeforeAfter from "@/components/expedition/BeforeAfter";
import { Eyebrow, Reveal, AMORA_FACTS, ROLES, DECK, TRIAD, PILLARS, LiveSeasonLine } from "@/components/games/GameSections";
import { gameById } from "@/components/games/gamesData";
import { characters } from "@/components/quest/questData";
import { TrailMap, Waypoint, Coord, LegendStrip, TrailIndex } from "@/components/expedition/Trail";
import "@/styles/trail.css";
import "@/styles/reel.css";
import "@/styles/games.css";

const PROFILE = "/images/rye-profile.webp";

const STOPS = [
  { id: "amora", n: "I", name: "Amora" },
  { id: "ship", n: "II", name: "The ReGen Ship" },
  { id: "play", n: "III", name: "Rest stop" },
  { id: "regencivics", n: "IV", name: "ReGen Civics" },
  { id: "village-os", n: "V", name: "Village OS" },
  { id: "your-path", n: "VI", name: "Your path" },
];

function Ext({ href, className, children }: { href: string; className: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={`${className} whitespace-nowrap`}>
      {children}
      <ArrowUpRight className="w-4 h-4" />
    </a>
  );
}

/* on phones, a pulsing nudge in the gaps between cards: tap the ground here */
function PlantHint() {
  return (
    <p className="ex-plant-hint" aria-hidden="true">
      <i />
      tap the ground to plant
    </p>
  );
}

function Trailhead() {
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
    <section className="relative pt-24 md:pt-32 mb-20 md:mb-28" aria-labelledby="trailhead-title">
      <SacredSeed className="ex-hero-seed" />
      <p className="ex-seed-note mpe-hand" aria-hidden="true">
        27 ticks, one for every plant in the forest below. Plant them all.
      </p>
      <motion.div {...rise(0.05)} className="ex-card fj-ruled md:max-w-[780px] !pt-9">
        <figure className="ex-me">
          <span className="ex-me-frame">
            <img src="/images/rye-portrait.webp" alt="Rye (Rieki) Cordon" width="480" height="893" fetchPriority="high" decoding="async" />
          </span>
          <span className="ex-me-hi" aria-hidden="true">hi, I'm Rye</span>
          <figcaption>
            <span className="ex-me-name">Rye (Rieki) Cordon</span>
            <span className="ex-me-role">Game designer for real life</span>
          </figcaption>
        </figure>
        <p className="mpe-mono text-[0.75rem] mb-5" style={{ color: "var(--teal)" }}>
          Trailhead · the whole game starts here
        </p>
        <h1 id="trailhead-title" className="mpe-display [overflow-wrap:anywhere] text-[3rem] leading-[0.95] sm:text-7xl md:text-[5.4rem]">
          Earth is a multiplayer <span className="mpe-gold-text">game.</span>
        </h1>
        <p className="mpe-serif-italic text-2xl sm:text-[1.7rem] mt-5 leading-snug">
          Let's design one worth playing, built on love, truth and freedom.
        </p>
        <p className="mpe-soft text-lg leading-relaxed mt-5 max-w-2xl">
          I build infinite games and serious games: economic, governance and financial games that real people play to
          grow real villages and other epic regenerative endeavors. Follow the trail down through the games I'm playing
          right now.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 mt-8">
          <a href="#amora" className="mpe-btn mpe-btn-gold">
            Start the trail
            <ArrowDown className="w-4 h-4" />
          </a>
          <a href="#your-path" className="mpe-btn mpe-btn-ghost">
            Skip to your path
          </a>
        </div>
        {/* new here: who I am, what I do, how to reach me, in plain words */}
        <div className="ex-new-box mt-7">
          <p className="mpe-mono text-[0.75rem] m-0" style={{ color: "#2c6464" }}>New here?</p>
          <ul className="m-0 mt-1.5 p-0 list-none space-y-1 leading-snug">
            <li>I'm Rye. I help people design villages, and the games those villages use to share their money, decisions and work.</li>
            <li>Right now I'm building Amora in Costa Rica, the ReGen Ship in Cascadia and ReGen Civics online.</li>
            <li>
              Want to talk?{" "}
              <Link href="/contact" className="mpe-link">
                Write to me
              </Link>
              , or follow the trail down and play.
            </li>
          </ul>
        </div>
        {/* for villages: the price, the time and how to start, on the first screen */}
        <div className="ex-village-box mt-7">
          <p className="mpe-mono text-[0.75rem] m-0" style={{ color: "#4b6b3a" }}>For land projects and village founders</p>
          <p className="m-0 mt-1 leading-snug">
            I design your village's whole game with you in 3 months, from <b>US$21,000</b>. Remote, worldwide.
          </p>
          <div className="flex flex-wrap gap-x-5 gap-y-1 mt-2 text-sm">
            <Link href="/contact?path=village" className="mpe-link">
              Start with a voice note <ArrowRight className="w-4 h-4" />
            </Link>
            <Link href="/work-with-me" className="mpe-link">
              How it works
            </Link>
          </div>
        </div>
        <LegendStrip className="mt-7" />
        {/* where the trail begins */}
        <span className="absolute -bottom-[13px] left-[58px] md:left-[62%] w-[26px] h-[26px] rounded-full bg-[#f8f2e3] border-[3px] border-[#7a5230]" data-pin="center" aria-hidden="true" />
        <p className="mpe-hand absolute -bottom-10 left-[92px] md:left-[calc(62%+34px)] text-2xl -rotate-2 [text-shadow:0_0_10px_#f8f2e3,0_0_3px_#f8f2e3]" aria-hidden="true">
          start here
        </p>
      </motion.div>
    </section>
  );
}

function AmoraStop() {
  const g = gameById("amora");
  return (
    <Waypoint id="amora" n="I" color="#44702f" side="right" width={860} label="Waypoint one: Amora">
      <Coord>9.2°N · 83.8°W · Dominicalito, Costa Rica</Coord>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="mpe-display text-5xl md:text-6xl">Amora</h2>
        <a href="https://amora.regencivics.earth/roles" target="_blank" rel="noopener noreferrer" className="mpe-chip mpe-mono rotate-2 mb-1" style={{ color: "var(--coral)" }}>
          <span className="mpe-dot mpe-breathe" />
          Amora is hiring
        </a>
      </div>
      <p className="mpe-serif-italic text-2xl leading-snug mt-3 mb-5" style={{ color: "var(--coral)" }}>
        A regenerative village on the South Pacific coast of Costa Rica, organized as one infinite game.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
        <img src="/images/games/amora-sunset-1.webp" alt="Acro yoga silhouetted against the sun setting over the ocean at Amora" className="ex-shot h-48 hidden sm:block" style={{ objectPosition: "center 30%" }} loading="lazy" />
        <img src="/images/games/amora-sunset-2.webp" alt="A child on a parent's shoulders under a pink sunset sky at Amora" className="ex-shot block h-52 sm:h-48" loading="lazy" />
        <img src="/images/games/amora-sunset-3.webp" alt="Two acro yoga poses silhouetted on the ridge at dusk at Amora" className="ex-shot h-48 hidden sm:block" style={{ objectPosition: "center 40%" }} loading="lazy" />
      </div>
      <p className="mpe-hand text-2xl mt-2 text-right">sunsets on the ridge at Amora</p>

      <div className="grid md:grid-cols-[1.15fr_1fr] gap-8 mt-5">
        <div className="space-y-4 mpe-soft leading-relaxed">
          <p>
            Amora is a multigenerational village in Dominicalito, a ten-minute walk from the beach. Households will own
            their homes, and every resident is a co-steward of the land, which we hold as a whole.
          </p>
          <p>
            <strong className="text-[color:var(--ink)]">The Amora Game</strong> is how we organize ourselves. Each person
            finds where what they love, what they're good at, and what the village needs all meet. Then they take up roles
            in circles, take quests, and plan their part each season. Decisions move by proposal and consent, and every
            member can read the ledger.
          </p>
          <p>
            This is my active role right now. I hold three roles here, and my whole job is to build the human structures
            and the interfaces so Amora runs without any one of us holding all the threads.
          </p>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 pt-2">
            {AMORA_FACTS.map((f) => (
              <div key={f.v}>
                <dt className="mpe-display text-3xl" style={{ color: "var(--coral)" }}>{f.k}</dt>
                <dd className="text-sm leading-snug">{f.v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="space-y-5">
          <div className="mpe-card p-5">
            <p className="mpe-mono text-[0.75rem] mpe-faint mb-3">Roles I hold (filled)</p>
            <ul className="space-y-3">
              {ROLES.map(({ Icon, title, body }) => (
                <li key={title} className="flex gap-3">
                  <Icon className="w-4 h-4 mt-1 shrink-0" style={{ color: "var(--coral)" }} />
                  <div>
                    <p className="font-semibold text-[0.95rem] leading-snug">{title}</p>
                    <p className="mpe-soft text-sm">{body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* what I bring to a team: the door before I got involved, and after */}
      <div className="mt-9">
        <p className="mpe-mono text-[0.75rem] mb-1" style={{ color: "var(--teal)" }}>What I bring to a team</p>
        <h3 className="mpe-display text-3xl md:text-4xl mb-5">How Amora's founding team forms, before me and with me.</h3>
        <div className="amora-ba">
          <div className="amora-ba-before">
            <p className="mpe-mono text-[0.75rem] mb-2" style={{ color: "#5b5a48" }}>Before I got involved</p>
            <p className="mpe-display text-2xl leading-tight">A contact form.</p>
            <p className="mpe-soft text-[0.95rem] leading-relaxed mt-2 mb-4">
              You proposed a venture on amora.cr and waited to hear back. What the village needed, and where you'd fit, lived
              in a few people's heads.
            </p>
            <Ext href="https://amora.cr/work-with-us/" className="mpe-btn mpe-btn-ghost !py-2.5">The venture form</Ext>
          </div>
          <span className="amora-ba-arrow" aria-hidden="true">
            <ArrowRight className="w-6 h-6" />
          </span>
          <div className="amora-ba-after">
            <p className="mpe-mono text-[0.75rem] mb-2" style={{ color: "#2f5236" }}>With me</p>
            <p className="mpe-display text-2xl leading-tight">A living roles board, inside the Amora Game.</p>
            <img
              src="/images/games/amora-onboarding-roles.webp"
              alt="The Join the founding team page in the Amora Game, showing open and filled roles"
              loading="lazy"
              className="w-full h-36 object-cover object-top rounded-md border-[1.5px] border-[color:var(--ink)] my-3"
            />
            <p className="mpe-soft text-[0.95rem] leading-relaxed mb-4">
              Every role with its purpose and powers, who holds it, and what's open, live. You read a role card, see where
              you fit, and take it. I built this board as part of my work at Amora, and the whole Amora Game around it,
              the roles, the map, the quests and the seasons, is what I bring to a team.
            </p>
            <div className="flex flex-wrap gap-2.5">
              <Ext href="https://amora.regencivics.earth/roles" className="mpe-btn mpe-btn-gold !py-2.5">See Amora's open roles</Ext>
              <Link href="/roles" className="mpe-btn mpe-btn-ghost !py-2.5 max-w-full text-center">
                Explore roles across all my games
              </Link>
            </div>
          </div>
        </div>
        <p className="mpe-soft mt-5">
          Thinking of living at Amora with your family?{" "}
          <a href="https://amora.regencivics.earth/resident" target="_blank" rel="noopener noreferrer" className="mpe-link">
            Visit and meet the village <ArrowUpRight className="w-4 h-4" />
          </a>
        </p>
        <p className="mpe-hand text-2xl mt-4">
          that's the work: turning what lives in a few heads into a game anyone can play.{" "}
          <Link href="/contact?path=crew" className="underline decoration-1 underline-offset-4">write to me</Link>
        </p>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2 mt-5 text-sm">
        {g.links.filter((l) => !/roles|work-with-us|resident/.test(l.href)).map((l) => (
          <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" className="mpe-link">
            {l.label} <ArrowUpRight className="w-4 h-4" />
          </a>
        ))}
      </div>
    </Waypoint>
  );
}

function ShipStop() {
  return (
    <Waypoint id="ship" n="II" color="#2c6464" side="left" width={800} label="Waypoint two: the ReGen Ship">
      <Coord>42.2°N · 122.7°W · Cascadia, from Ashland, Oregon</Coord>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="mpe-display text-5xl md:text-6xl">The ReGen Ship</h2>
        <span className="mpe-chip mpe-mono -rotate-2 mb-1" style={{ color: "var(--sea)" }}>
          <span className="mpe-dot" />
          Booking voyages
        </span>
      </div>
      <p className="mpe-serif-italic text-2xl leading-snug mt-3 mb-5" style={{ color: "var(--sea)" }}>
        A regenerative pirate ship. Sail Cascadia, plant as you go.
      </p>
      <img src="/images/games/ship-crater-lake-day.webp" alt="The ReGen Ship parked above Crater Lake on a clear summer day" className="ex-shot block h-64 md:h-72" style={{ objectPosition: "50% 72%" }} width={1280} height={960} loading="lazy" />
      <p className="mpe-soft leading-relaxed mt-5">
        The ReGen Ship regenerates landscapes wherever it goes. It's a 40-foot solar land yacht that carries seeds, spring
        water and compost to heal land across the Cascadia bioregion, where it does most of its voyaging. Rent a voyage,
        from a week to a full lunar cycle, and spend it planting. It's also the flagship of a fleet: regenerative pirates
        who roll onto land projects together and leave a stronger village behind.
      </p>
      <p className="mpe-hand text-[1.6rem] leading-tight mt-4">field kit: seeds · spring water · compost · solar surplus · Ship's Articles</p>
      <div className="grid sm:grid-cols-3 gap-4 mt-6">
        {DECK.map(({ Icon, title, body }) => (
          <div key={title} className="border-t-[1.5px] border-[color:var(--ink)] pt-3">
            <Icon className="w-4 h-4 mb-2" style={{ color: "var(--sea)" }} />
            <h3 className="mpe-display text-xl leading-tight mb-1.5">{title}</h3>
            <p className="mpe-soft text-sm leading-relaxed">{body}</p>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-3 mt-7">
        <Ext href="https://regencivics.earth/ship" className="mpe-btn mpe-btn-gold !bg-[#2c6464] hover:!bg-[#22465d]">Board the ship</Ext>
        <Ext href="https://regencivics.earth/ship/quest" className="mpe-btn mpe-btn-ghost">The ReGen Ship Quest</Ext>
      </div>
      <figure className="relative mt-7">
        <img src="/images/games/ship-panorama.webp" alt="Panorama of the ReGen Ship on the road around Crater Lake under a blue sky" loading="lazy" width={1280} height={366} className="ex-shot block h-auto" />
        <figcaption className="absolute bottom-2 left-3 mpe-mono text-[0.75rem] bg-[color:var(--paper)] px-2 py-1 rounded">Crater Lake, Oregon · July 2026</figcaption>
      </figure>
    </Waypoint>
  );
}

function RestStop() {
  return (
    <Waypoint id="play" n="III" color="#7a5230" side="center" width={1120} label="Waypoint three: a rest stop, before and after">
      <div className="text-center max-w-3xl mx-auto mb-8 pt-2">
        <p className="mpe-mono text-[0.75rem] mb-3" style={{ color: "var(--teal)" }}>Rest stop · before and after</p>
        <h2 className="mpe-display text-4xl sm:text-5xl md:text-6xl mb-4">
          Before, the founder wrote documents. Now you get to <span className="mpe-gold-text">play again.</span>
        </h2>
        <p className="mpe-soft text-lg leading-relaxed">
          The same village, two ways to bring people in. One founder writing it all down and answering everything, or a
          Game the whole village plays, so the Game carries what the founder used to carry.
        </p>
        <p className="mpe-hand text-[1.8rem] leading-tight mt-3">
          you can go fast and short alone, or far and joyful together.
        </p>
      </div>
      <BeforeAfter />
    </Waypoint>
  );
}

function BoardStop() {
  const g = gameById("regencivics");
  return (
    <Waypoint id="regencivics" n="IV" color="#4b6b3a" side="left" width={700} label="Waypoint four: ReGen Civics">
      <Coord>Online, everywhere · the civic game board</Coord>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="mpe-display text-5xl">ReGen Civics</h2>
        <span className="mpe-chip mpe-mono rotate-1 mb-1" style={{ color: "var(--teal)" }}>
          <span className="mpe-dot mpe-breathe" />
          {g.statusLabel}
        </span>
      </div>
      <p className="mpe-serif-italic text-[1.4rem] leading-snug mt-3 mb-4" style={{ color: "var(--teal)" }}>
        {g.tagline}
      </p>
      <img src="/images/book/ch3-game-board.webp" srcSet="/images/book/ch3-game-board-sm.webp 1280w, /images/book/ch3-game-board.webp 2816w" sizes="(max-width: 860px) 92vw, 700px" alt="Watercolor of villagers gathered around a game board map of their village" className="ex-shot block h-56" loading="lazy" />
      <p className="mpe-soft leading-relaxed mt-4">{g.blurb}</p>
      <LiveSeasonLine />
      <div className="flex flex-wrap gap-3 mt-6">
        {g.links.slice(0, 1).map((l) => (
          <Ext key={l.href} href={l.href} className="mpe-btn mpe-btn-gold !bg-[#4b6b3a] hover:!bg-[#3c5730]">{l.label}</Ext>
        ))}
        {g.links.slice(1, 3).map((l) => (
          <Ext key={l.href} href={l.href} className="mpe-btn mpe-btn-ghost">{l.label}</Ext>
        ))}
      </div>
    </Waypoint>
  );
}

function EngineStop() {
  const g = gameById("village-os");
  return (
    <Waypoint id="village-os" n="V" color="#7a5312" side="right" width={700} label="Waypoint five: Village OS">
      <Coord>Free and open source · runs anywhere</Coord>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="mpe-display text-5xl">Village OS</h2>
        <span className="mpe-chip mpe-mono -rotate-1 mb-1" style={{ color: "#7a5312" }}>
          <span className="mpe-dot" />
          {g.statusLabel}
        </span>
      </div>
      <p className="mpe-serif-italic text-[1.4rem] leading-snug mt-3 mb-4" style={{ color: "#7a5312" }}>
        The engine underneath. Power you can always hand back.
      </p>
      <img src={g.image} alt={g.imageAlt ?? ""} className="ex-shot block h-60 object-top" loading="lazy" />
      <p className="mpe-soft leading-relaxed mt-4">{g.blurb}</p>
      <div className="flex flex-wrap gap-3 mt-6">
        {g.links.slice(0, 1).map((l) => (
          <Ext key={l.href} href={l.href} className="mpe-btn mpe-btn-gold !bg-[#7a5312] hover:!bg-[#62420e]">{l.label}</Ext>
        ))}
        {g.links.slice(1, 3).map((l) => (
          <Ext key={l.href} href={l.href} className="mpe-btn mpe-btn-ghost">{l.label}</Ext>
        ))}
      </div>
    </Waypoint>
  );
}

/* At the lookout: the cards fade away and the view drifts back up the trail,
   so you can see every plant you grew on the way down. */
function LookoutFlyover() {
  const reduce = useReducedMotion();
  const [n, setN] = useState(0);
  const [flying, setFlying] = useState(false);
  const stopRef = useRef<() => void>(() => {});
  const btnRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const on = (e: Event) => setN((e as CustomEvent<{ n: number }>).detail.n);
    window.addEventListener("forest:change", on);
    return () => {
      window.removeEventListener("forest:change", on);
      stopRef.current();
    };
  }, []);
  const fly = () => {
    if (flying) return;
    const root = document.documentElement;
    const top = document.getElementById("amora");
    const here = document.getElementById("lookout-title");
    if (!top || !here) return;
    const back = window.scrollY;
    const from = top.getBoundingClientRect().top + window.scrollY - 80;
    let raf = 0;
    let timer = 0;
    const end = () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      root.classList.remove("lg-lookout");
      ["wheel", "touchstart", "keydown", "pointerdown"].forEach((t) => window.removeEventListener(t, end));
      window.scrollTo({ top: back, behavior: "instant" as ScrollBehavior });
      setFlying(false);
      btnRef.current?.focus({ preventScroll: true });
    };
    stopRef.current = end;
    root.classList.add("lg-lookout");
    setFlying(true);
    // any touch, key or wheel brings the trail back
    window.setTimeout(() => ["wheel", "touchstart", "keydown", "pointerdown"].forEach((t) => window.addEventListener(t, end, { passive: true })), 300);
    if (reduce) {
      timer = window.setTimeout(end, 5000);
      return;
    }
    const dur = 9000;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / dur);
      // up to the top of the trail, then back down to the lookout
      const e = k < 0.35 ? 1 - Math.pow(1 - k / 0.35, 2) : 1 - (k - 0.35) / 0.65;
      const ease = k < 0.35 ? e : e * e * (3 - 2 * e);
      window.scrollTo({ top: back + (from - back) * ease, behavior: "instant" as ScrollBehavior });
      if (k < 1) raf = requestAnimationFrame(step);
      else timer = window.setTimeout(end, 400);
    };
    timer = window.setTimeout(() => (raf = requestAnimationFrame(step)), 700);
  };
  if (!n) {
    return <p className="mpe-hand text-2xl mb-6" style={{ color: "var(--teal)" }}>tap the ground on the way down. from here you can look out over everything you grew.</p>;
  }
  return (
    <div className="flex flex-wrap items-center gap-3 mb-8">
      <button ref={btnRef} type="button" className="mpe-btn mpe-btn-gold" onClick={fly} aria-disabled={flying}>
        Look out over the {n} {n === 1 ? "plant" : "plants"} you grew
      </button>
      <span className="mpe-soft text-sm">The cards step aside for a moment. Tap anywhere to bring them back.</span>
    </div>
  );
}

function Lookout() {
  return (
    <section className="ex-card ex-off ex-stop ex-center" style={{ ["--ex-w" as string]: "980px" }} aria-labelledby="lookout-title">
      <p className="mpe-hand text-3xl -rotate-2 mb-2">a lookout over the whole trail</p>
      <LookoutFlyover />
      <div className="grid lg:grid-cols-[1fr_1.1fr] gap-8 items-end mb-8">
        <div>
          <Eyebrow>Why games</Eyebrow>
          <h2 id="lookout-title" className="mpe-display text-4xl sm:text-5xl">
            The most joyful way I know to build a <span className="mpe-gold-text">new civilization</span>.
          </h2>
        </div>
        <p className="mpe-soft text-lg leading-relaxed">
          My ultimate passion is helping us build civilizations based on love, truth and freedom. Games are the most
          effective way I've found, especially games built on economics, governance and finance that hold up in the real
          world. When the rules are fair and the play is fun, people show up again tomorrow.
        </p>
      </div>
      <div className="grid md:grid-cols-3 gap-4">
        {PILLARS.map(({ Icon, title, body }) => (
          <div key={title} className="mpe-card p-5">
            <Icon className="w-5 h-5 mpe-gold mb-3" />
            <h3 className="mpe-display text-2xl mb-2">{title}</h3>
            <p className="mpe-soft text-[0.95rem] leading-relaxed">{body}</p>
          </div>
        ))}
      </div>
      <div className="mt-8 grid sm:grid-cols-3 gap-6 text-center">
        {TRIAD.map(({ Icon, word, line }) => (
          <div key={word}>
            <Icon className="w-5 h-5 mx-auto mb-2 mpe-gold" />
            <p className="mpe-display text-3xl">{word}</p>
            <p className="mpe-serif-italic text-lg mpe-soft">{line}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function GrownOnTheWay() {
  const [g, setG] = useState({ n: 0, layers: 0 });
  useEffect(() => {
    const on = (e: Event) => setG((e as CustomEvent<{ n: number; layers: number }>).detail);
    window.addEventListener("forest:change", on);
    return () => window.removeEventListener("forest:change", on);
  }, []);
  if (!g.n) return null;
  return (
    <p className="mpe-hand text-[1.6rem] leading-snug mt-2 mb-6 max-w-xl mx-auto" style={{ color: "var(--teal)" }}>
      {g.n === 27
        ? "You grew all 27 on the way down. That's a whole food forest, and it's how every village I love began."
        : `You grew ${g.n} of the 27 plants, across ${g.layers} of the 9 layers, on the way down. That's how villages start: one planting at a time.`}
    </p>
  );
}

function YourPath() {
  const voices = useVoices();
  return (
    <Waypoint id="your-path" n="VI" color="#24261d" side="center" width={980} label="Waypoint six: your path" className="text-center !mb-16">
      <p className="mpe-mono text-[0.75rem] mt-3 mb-3" style={{ color: "var(--gold)" }}>The last waypoint is yours</p>
      <h2 className="mpe-display text-5xl md:text-6xl">
        Choose the character you want <span className="mpe-gold-text">me to be.</span>
      </h2>
      <GrownOnTheWay />
      <p className="mpe-soft text-lg leading-relaxed mt-4 mb-8 max-w-2xl mx-auto">
        Each card is a version of me you can co-create with. Pick the one you want to play with, then talk it out with
        me by voice. Best played outside, looking at something beautiful. I listen to every voice note myself.
      </p>
      <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-left">
        {characters.map((c) => (
          <li key={c.id} className="relative">
            <Link
              href={`/contact?path=${c.id}`}
              className="group block rounded-lg overflow-hidden border-[1.5px] border-[color:var(--ink)] bg-[#fbf7ec] shadow-[4px_5px_0_var(--tan)] hover:-translate-y-1 transition-transform h-full"
            >
              <span className="block relative aspect-[4/3] overflow-hidden border-b-[1.5px] border-[color:var(--ink)]">
                <img src={c.image.replace(/\.webp$/, "-sm.webp")} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-105" />
              </span>
              <span className="block p-3">
                <span className="mpe-mono text-[0.75rem] block mb-1" style={{ color: c.accent }}>{c.tags[0]}</span>
                <span className="mpe-hand text-lg leading-none block" style={{ color: c.accent }}>me as</span>
                <span className="mpe-display text-lg leading-tight block">{c.name}</span>
                <span className="mpe-soft text-xs block mt-0.5">{c.calling}</span>
                {c.tags[1] && /\$/.test(c.tags[1]) && (
                  <span className="mpe-mono text-[0.75rem] block mt-1.5" style={{ color: c.accent }}>{c.tags[1]}</span>
                )}
              </span>
            </Link>
            {voices[c.id] && <VoiceButton voice={voices[c.id]} name={c.name} className="voice-on-card" />}
          </li>
        ))}
      </ul>
      <div className="flex flex-col sm:flex-row gap-3 justify-center mt-8">
        <Link href="/contact" className="mpe-btn mpe-btn-gold">
          Start a conversation
          <ArrowRight className="w-4 h-4" />
        </Link>
        <Link href="/work-with-me" className="mpe-btn mpe-btn-ghost">
          Ways to play with me
        </Link>
      </div>
      <p className="mpe-hand text-2xl mt-6">end of the trail. base camp is just below.</p>
    </Waypoint>
  );
}

/* base camp: what you did on the way down, then where to take it next */
function TrailScore() {
  // the forest you left last time, so the score is right from the first paint
  const [boot] = useState(() => forestSummary());
  const [plants, setPlants] = useState({ n: boot.n, layers: boot.layers });
  const [ships, setShips] = useState(boot.ships.length);
  // buildings in every garden, not only this one
  const [village, setVillage] = useState(() => forestTally().buildings);
  const [films, setFilms] = useState(0);
  const [xp, setXp] = useState<{ a: number; b: number; role: string | null } | null>(null);
  const [shared, setShared] = useState<{ plants: number; travelers: number } | null>(null);
  useEffect(() => {
    const on = (e: Event) => setShared((e as CustomEvent<{ plants: number; travelers: number }>).detail);
    window.addEventListener("trail:stats", on);
    return () => window.removeEventListener("trail:stats", on);
  }, []);
  useEffect(() => {
    setFilms(Math.min(FILM_COUNT, filmsSeen().length));
    try {
      const raw = localStorage.getItem("mpe-expedition");
      if (raw) setXp(JSON.parse(raw));
    } catch {
      /* storage blocked */
    }
    const onP = (e: Event) => setPlants((e as CustomEvent<{ n: number; layers: number }>).detail);
    const onS = (e: Event) => setShips((e as CustomEvent<{ n: number }>).detail.n);
    const onF = (e: Event) => setFilms(Math.min(FILM_COUNT, (e as CustomEvent<string[]>).detail.length));
    const onX = (e: Event) => setXp((e as CustomEvent<{ a: number; b: number; role: string | null }>).detail);
    const onV = (e: Event) => setVillage((e as CustomEvent<{ n: number }>).detail.n);
    window.addEventListener("village:change", onV);
    window.addEventListener("forest:change", onP);
    window.addEventListener("sky:change", onS);
    window.addEventListener("films:change", onF);
    window.addEventListener("expedition:done", onX);
    return () => {
      window.removeEventListener("forest:change", onP);
      window.removeEventListener("sky:change", onS);
      window.removeEventListener("films:change", onF);
      window.removeEventListener("expedition:done", onX);
      window.removeEventListener("village:change", onV);
    };
  }, []);
  const tiles = [
    { k: `${plants.n}/27`, v: "plants grown", sub: plants.n === 27 ? "the whole food forest" : plants.n ? `${plants.layers} of 9 layers` : "tap the ground" },
    ...(LITE ? [] : [{ k: `${ships}/7`, v: "airships met", sub: ships >= 7 ? "the whole fleet" : ships ? "the sky is filling" : "tap the sky" }]),
    { k: `${films}/${FILM_COUNT}`, v: "films watched", sub: films >= FILM_COUNT ? "every film in the fleet" : films ? "from the zeppelins" : "tap a zeppelin" },
    { k: xp ? `${xp.b} mi` : "not yet", v: "the expedition", sub: xp ? `alone went ${xp.a} mi` : "walk it at the rest stop" },
    { k: `${village}`, v: "village buildings", sub: village ? "a village is taking root" : "build one from the field guide" },
  ];
  const did = plants.n + ships + films + village + (xp ? 1 : 0);
  const note = [
    "I walked the trail on multiplayer.earth.",
    plants.n ? `I grew ${plants.n} of the 27 plants.` : "",
    ships ? `I met ${ships} of the 7 airships.` : "",
    films ? `I watched ${films} of the zeppelin films.` : "",
    village ? `I built ${village} ${village === 1 ? "building" : "buildings"} in the village.` : "",
    xp ? `In the expedition the village went ${xp.b} miles${xp.role ? `, and I walked with them as ${xp.role}` : ""}.` : "",
    "Here's what it stirred in me:",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <section className="mpe-section pb-0 md:pb-0" aria-labelledby="score-title">
      <div className="container">
        <div className="ex-card trail-score">
          <p className="mpe-hand text-2xl -rotate-1 m-0" style={{ color: "var(--teal)" }}>
            {did ? "your trail, so far" : "base camp. the trail is right above you."}
          </p>
          <h2 id="score-title" className="mpe-display text-4xl md:text-5xl mt-1 mb-5">
            What you played on the way down
          </h2>
          {shared && shared.plants > 0 && (
            <p className="mpe-soft -mt-3 mb-5">
              The forest is shared: {shared.travelers > 1 ? `${shared.travelers.toLocaleString("en-US")} travelers have` : "travelers have"} planted{" "}
              {shared.plants.toLocaleString("en-US")} plants along this trail.
            </p>
          )}
          <ul className="trail-score-tiles">
            {tiles.map((t) => (
              <li key={t.v}>
                <span className="mpe-display text-3xl md:text-4xl">{t.k}</span>
                <span className="mpe-mono text-[0.75rem] uppercase">{t.v}</span>
                <span className="mpe-soft text-sm">{t.sub}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-3 mt-6">
            <Link href={`/contact?path=wildcard&note=${encodeURIComponent(note)}`} className="mpe-btn mpe-btn-gold">
              Write to me about it
              <ArrowRight className="w-4 h-4" />
            </Link>
            <a href="https://regencivics.earth/quest" target="_blank" rel="noopener noreferrer" className="mpe-btn mpe-btn-ghost">
              Go on more quests at ReGen Civics
              <ArrowUpRight className="w-4 h-4" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

function WhoIsPlaying() {
  const [imgOk, setImgOk] = useState(true);
  const stats = [
    { k: FACTS.seedsCitizens, v: "SEEDS citizens around the world" },
    { k: FACTS.moved, v: "moved toward regeneration" },
    { k: FACTS.orgsBuilt, v: "organizations co-founded or built" },
  ];
  return (
    <section className="mpe-section pb-0 md:pb-0">
      <div className="container">
        <div className="grid md:grid-cols-[auto_1fr] gap-10 md:gap-16 items-center">
          <Reveal>
            <div className="relative w-56 h-56 md:w-72 md:h-72 mx-auto md:mx-0">
              <span className="fj-tape -top-3 left-1/2 -translate-x-1/2 rotate-2 z-10" aria-hidden="true" />
              {imgOk ? (
                <img
                  src={PROFILE}
                  alt="Rye Cordon"
                  onError={() => setImgOk(false)}
                  loading="lazy"
                  width={288}
                  height={288}
                  className="relative w-full h-full object-cover rounded-full border-[1.5px] border-[color:var(--ink)] shadow-[8px_10px_0_var(--tan)]"
                />
              ) : (
                <div className="relative w-full h-full rounded-[1.75rem] grid place-items-center bg-[color:var(--paper)] border-[1.5px] border-[color:var(--ink)] mpe-display text-7xl mpe-gold">R</div>
              )}
            </div>
          </Reveal>
          <Reveal delay={0.1}>
            <Eyebrow>Base camp · your guide</Eyebrow>
            <h2 className="mpe-display text-4xl md:text-5xl mb-6">Hi, I'm Rye.</h2>
            <div className="space-y-4 text-lg mpe-soft leading-relaxed max-w-2xl">
              <p>
                I'm a game designer for real life. For over a decade I've been chasing one question:{" "}
                <em className="text-[color:var(--ink)]">what would our systems look like if playing them healed us and our Earth?</em>
              </p>
              <p>
                I co-created SEEDS, helped build Hypha, took four years to raise my children, and came back to build
                ReGen Civics, Village OS, the Amora Game and the ReGen Ship. Right now most of my days go to Amora.
              </p>
            </div>
            <dl className="flex flex-wrap gap-x-10 gap-y-5 mt-8">
              {stats.map((s) => (
                <div key={s.v}>
                  <dt className="mpe-display text-3xl mpe-gold">{s.k}</dt>
                  <dd className="mpe-faint text-sm">{s.v}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap gap-x-6 gap-y-2 mt-8">
              <Link href="/journey" className="mpe-link">
                Read my full story <ArrowRight className="w-4 h-4" />
              </Link>
              <Link href="/sources" className="mpe-link">
                Where these numbers come from <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* near the bottom: Rye teaching, so people can see how he presents */
function CourseStop() {
  return (
    <section className="mpe-section" aria-labelledby="course-title">
      <div className="container">
        <div className="ex-card !p-5 md:!p-8">
          <p className="mpe-mono text-[0.75rem]" style={{ color: "var(--teal)" }}>
            Watch me teach · a short course
          </p>
          <h2 id="course-title" className="mpe-display text-4xl md:text-5xl mt-1">
            Which organ is <span className="mpe-gold-text">your DAO?</span>
          </h2>
          <p className="mpe-soft mt-2 mb-6 max-w-2xl">
            Three workshops from my intro course on DAO design and tokenomics, recorded with DAO Universe. Start with the role
            your DAO plays in its ecosystem, then what its token is for.
          </p>
          <FeaturedCourse />
        </div>
      </div>
    </section>
  );
}

function Reading() {
  const { items } = useReel();
  const [fresh, setFresh] = useState<Record<string, number>>({});
  // live view counts for the known top videos, when the server has a YouTube key
  useEffect(() => {
    const ids = TOP.map((t) => t.youtubeId).filter(Boolean).join(",");
    fetch(`/api/reel/views?ids=${ids}`)
      .then((r) => (r.ok ? r.json() : { views: {} }))
      .then((d: { views: Record<string, number> }) => setFresh(d.views ?? {}))
      .catch(() => {});
  }, []);
  // highlights: the known top videos plus any newer piece that out-performs them
  const pool = new Map<string, Highlight>();
  for (const t of TOP) pool.set(t.id, { ...t, views: (t.youtubeId && fresh[t.youtubeId]) || t.views });
  for (const it of items) {
    if (!it.views || pool.has(it.id)) continue;
    pool.set(it.id, { id: it.id, title: it.title, url: it.url, youtubeId: it.youtubeId, thumbnail: it.thumbnail, platform: it.platform ?? "YouTube", views: it.views });
  }
  const top = Array.from(pool.values())
    .sort((a, b) => b.views - a.views)
    .slice(0, 3);
  const topIds = new Set(top.map((t) => t.id));
  const latest = items.filter((i) => !topIds.has(i.id)).slice(0, 5);
  return (
    <section className="mpe-section">
      <div className="container grid lg:grid-cols-[1fr_1.3fr] gap-8 lg:gap-10">
        <Reveal className="h-full">
          <Link href="/book" className="group block relative h-full min-h-[460px] rounded-lg overflow-hidden border-[1.5px] border-[color:var(--ink)]">
            <img
              src="/images/book/cover-long-table-sm.webp"
              alt="Illustration of a village gathered around a long table"
              loading="lazy"
              className="absolute inset-0 w-full h-full object-cover transition-transform duration-[1.2s] group-hover:scale-105"
            />
            <div className="absolute inset-x-3 bottom-3 p-6 md:p-7 bg-[color:var(--paper)] border-[1.5px] border-[color:var(--ink)] rounded-md">
              <p className="mpe-mono text-[0.75rem] mpe-gold mb-3">The free book</p>
              <h3 className="mpe-display text-3xl md:text-4xl mb-3">A Day in the Life of a ReGen NeighborGood</h3>
              <p className="mpe-soft mb-4 max-w-md">One day inside a neighborhood designed for life. The clearest picture I can paint of the world these games build.</p>
              <span className="mpe-btn mpe-btn-gold">
                <BookOpen className="w-4 h-4" />
                Read it free
              </span>
            </div>
          </Link>
        </Reveal>
        <div>
          <Reveal>
            <div className="flex items-end justify-between gap-4 mb-5">
              <div>
                <Eyebrow>Most watched</Eyebrow>
                <h2 className="mpe-display text-4xl md:text-5xl">Highlights</h2>
                <p className="mpe-soft text-[0.95rem] mt-1">The pieces people have watched the most.</p>
              </div>
              <Link href="/reel" className="mpe-link shrink-0 mb-1">
                All of it <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </Reveal>
          <ol className="fn-top">
            {top.map((h, i) => (
              <li key={h.id}>
                <a href={h.url} target="_blank" rel="noopener noreferrer" className="fn-top-card group">
                  <span className="fn-top-img">
                    {h.thumbnail && <img src={h.thumbnail} alt="" loading="lazy" />}
                    <span className="fn-top-rank">{i + 1}</span>
                  </span>
                  <span className="fn-top-body">
                    <span className="mpe-mono text-[0.75rem] mpe-gold">
                      {h.platform} · {compact(h.views)} views
                    </span>
                    <span className="mpe-display text-lg leading-snug block mt-1 group-hover:text-[color:var(--gold)] transition-colors">{h.title}</span>
                  </span>
                </a>
              </li>
            ))}
          </ol>
          <div className="flex items-end justify-between gap-4 mt-8 mb-2">
            <h3 className="mpe-display text-2xl">Latest</h3>
            <span className="mpe-hand text-xl">updates itself as I publish</span>
          </div>
          <div className="divide-y divide-[color:var(--line)] border-y border-[color:var(--line)]">
            {latest.map((p) => (
              <Link key={p.id} href={`/reel?item=${encodeURIComponent(p.id)}`} className="group flex gap-4 py-4 items-center">
                <span className="fn-latest-img" aria-hidden="true">
                  {p.thumbnail ? <img src={smallThumb(p.thumbnail)} alt="" loading="lazy" decoding="async" /> : <span>📜</span>}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="mpe-mono text-[0.75rem] mpe-gold block">
                    <span aria-hidden="true">{isVideo(p) ? "📽️" : "📜"}</span>
                    <span className="sr-only">{isVideo(p) ? "Video," : "Writing,"}</span> {p.lane ?? ""} · {when(p.publishedAt)}
                  </span>
                  <span className="mpe-display text-lg leading-snug block mt-0.5 group-hover:text-[color:var(--gold)] transition-colors line-clamp-2">{p.title}</span>
                </span>
                <ArrowRight className="w-5 h-5 mpe-faint group-hover:text-[color:var(--gold)] group-hover:translate-x-1 transition-all shrink-0" />
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export default function Home() {
  useEffect(() => {
    const jsonLd = {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "Person",
          "@id": "https://multiplayer.earth/#rye-cordon",
          name: "Rye (Rieki) Cordon",
          alternateName: "Rieki Cordon",
          jobTitle: "Game designer for regenerative villages",
          description:
            "Designs infinite games and serious games: economic, governance and financial games for regenerative villages, woven on living knowledge bases.",
          image: `https://multiplayer.earth${PROFILE}`,
          knowsAbout: [
            "Infinite games",
            "Serious games",
            "Regenerative economics",
            "Decentralized governance",
            "Village economy design",
            "Knowledge bases",
            "Community design",
          ],
          sameAs: ["https://www.linkedin.com/in/rieki-cordon777/", "https://regencivics.earth", "https://www.youtube.com/@SEEDSRegenerativeEconomies"],
          worksFor: [
            { "@type": "Organization", name: "Amora", url: "https://amora.cr" },
            { "@type": "Organization", name: "ReGen Civics", url: "https://regencivics.earth" },
          ],
          founder: [
            { "@type": "Organization", name: "The Heart Collaborative" },
            { "@type": "Organization", name: "SEEDS", url: "https://joinseeds.earth" },
            { "@type": "Organization", name: "ReGen Civics", url: "https://regencivics.earth" },
          ],
          affiliation: [{ "@type": "Organization", name: "Hypha", url: "https://hypha.earth" }],
        },
        {
          "@type": "WebSite",
          name: "multiplayer.earth",
          url: "https://multiplayer.earth",
          description: "Earth is a multiplayer game. Rye Cordon designs infinite games for civilizations built on love, truth and freedom.",
          author: { "@id": "https://multiplayer.earth/#rye-cordon" },
        },
      ],
    };
    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.textContent = JSON.stringify(jsonLd);
    script.id = "home-jsonld";
    document.head.appendChild(script);
    return () => document.getElementById("home-jsonld")?.remove();
  }, []);

  return (
    <>
      <ScrollPainting painting="coastal" />
      <div className="mpe">
        <TrailIndex stops={STOPS} />
        <div className="ex-wrap">
          <TrailMap>
            <Trailhead />
            <VideoZeppelin z={zeppelin("amora")} />
            <AmoraStop />
            <PlantHint />
            <VideoZeppelin z={zeppelin("ship")} />
            <ShipStop />
            <PlantHint />
            {/* two airships pass each other on the way into the rest stop */}
            <div className="zep-pair">
              <VideoZeppelin z={zeppelin("village")} />
              <VideoZeppelin z={zeppelin("founder")} />
            </div>
            <RestStop />
            <PlantHint />
            <VideoZeppelin z={zeppelin("regencivics")} />
            <BoardStop />
            <PlantHint />
            <VideoZeppelin z={zeppelin("village-os")} />
            <EngineStop />
            <PlantHint />
            <Lookout />
            <YourPath />
          </TrailMap>
        </div>
        <div id="base-camp">
          <TrailScore />
          <WhoIsPlaying />
          <CourseStop />
          <ReelStrip />
          <Reading />
        </div>
      </div>
    </>
  );
}
