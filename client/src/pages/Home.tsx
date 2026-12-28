/*
 * Home: the trail. You start under the sun at the trailhead and walk down the
 * painting through six waypoints: Amora, the ReGen Ship, a rest stop, ReGen
 * Civics, Village OS and the ways to work with me. Then a lookout over what you
 * grew, and base camp: your score, your guide, and something to watch and read.
 * This page is the trailer; /games holds each game's whole story.
 * Styles: styles/home.css and styles/trail.css. Rye's voice. No em-dashes.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { ArrowDown, ArrowRight, ArrowUpRight, FileText, Play, Sprout } from "lucide-react";
import { Eyebrow, JournalCard, Plate } from "@/components/journal/Journal";
import SacredSeed from "@/components/living/SacredSeed";
import { openGuide } from "@/components/living/openGuide";
import VideoZeppelin, { FILM_COUNT, filmsSeen } from "@/components/living/VideoZeppelin";
import { forestSummary, forestTally, loadForest } from "@/components/living/forestStore";
import { zeppelin } from "@/data/zeppelins";
import { FACTS, OFFERS } from "@/data/facts";
import { COURSE } from "@/data/course";
import { TOP, compact, type Highlight } from "@/data/highlights";
import { LITE } from "@/lib/lite";
import VoiceButton from "@/components/voice/VoiceButton";
import { useVoices } from "@/components/voice/useVoices";
import FeaturedCourse from "@/components/FeaturedCourse";
import { isVideo, smallThumb, useReel, when } from "@/components/reel/useReel";
import BeforeAfter from "@/components/expedition/BeforeAfter";
import { AMORA_FACTS, LiveProjects, PILLARS, ROLES, TRIAD } from "@/components/games/gamesCopy";
import { gameById, todayAt } from "@/components/games/gamesData";
import { asWho, characters } from "@/components/quest/questData";
import { Coord, TrailIndex, TrailMap, Waypoint } from "@/components/expedition/Trail";
import { useAway } from "@/hooks/useAway";
import "@/styles/trail.css";
import "@/styles/home.css";

const STOPS = [
  { id: "amora", n: "I", name: "Amora", note: gameById("amora").statusLabel, color: "#44702f" },
  { id: "ship", n: "II", name: "The ReGen Ship", note: gameById("ship").statusLabel, color: "#2c6464" },
  { id: "play", n: "III", name: "Rest stop", note: "Before and after", color: "#7a5230" },
  { id: "regencivics", n: "IV", name: "ReGen Civics", note: gameById("regencivics").statusLabel, color: "#4b6b3a" },
  { id: "village-os", n: "V", name: "Village OS", note: gameById("village-os").statusLabel, color: "#7a5230" },
  { id: "your-path", n: "VI", name: "Work with me", note: "Six ways to play", color: "#24261d" },
];

/** the small green light beside "hiring". It breathes only while it can be seen. */
function BreathingDot() {
  return <span ref={useAway<HTMLSpanElement>()} className="mpe-dot mpe-breathe" />;
}

function Ext({ href, className = "mpe-link", children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
      <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

/* on phones, a nudge in the first gaps between cards: tap the ground here (the living ground shows it only over meadow) */
function PlantHint() {
  return (
    <p className="ex-plant-hint" aria-hidden="true">
      <i />
      tap the ground to plant
    </p>
  );
}

/** a waypoint's name, where it stands today, and its one line */
function StopHead({ title, status, line, color, children }: { title: string; status: ReactNode; line: string; color: string; children?: ReactNode }) {
  return (
    <div style={{ ["--c" as string]: color }}>
      {children}
      <div className="hm-stop-title">
        <h2 className="mpe-display">{title}</h2>
        {status}
      </div>
      <p className="mpe-serif-italic hm-stop-line">{line}</p>
    </div>
  );
}

const Status = ({ children }: { children: ReactNode }) => (
  <span className="mpe-chip mpe-mono hm-status">
    <span className="mpe-dot" />
    {children}
  </span>
);

/** "US$21,000+ · 3 months" breaks at the dot, never inside a price or a length */
const whole = (s: string) =>
  s
    .split(" · ")
    .map((part) => part.replace(/ /g, "\u00a0"))
    .join("\u00a0· ");

/** for someone who has planted here before: a word that it's all still growing (the forest lives in this browser) */
function WelcomeBack() {
  const [was] = useState(() => ({ n: forestSummary().n, here: loadForest().plants.length > 0 }));
  // the count goes on with what you plant now, and the line goes when the land is cleared
  const [n, setN] = useState(was.n);
  useEffect(() => {
    const on = (e: Event) => setN((e as CustomEvent<{ n: number }>).detail.n);
    window.addEventListener("forest:change", on);
    return () => window.removeEventListener("forest:change", on);
  }, []);
  if (!was.n || !n) return null;
  return (
    <p className="hm-back">
      <Sprout className="w-5 h-5" aria-hidden="true" />
      <span>
        Welcome back. Your forest is still growing: {n === 27 ? "all 27 plants." : `${n} of 27 plants.`}{" "}
        {was.here && <a href="#lookout">Look out over it</a>}
      </span>
    </p>
  );
}

function Trailhead() {
  return (
    <section className="hm-head" aria-labelledby="trailhead-title">
      <SacredSeed className="hm-sun" sky />
      <p className="hm-ticks" aria-hidden="true">
        27 ticks, one for every plant below
      </p>
      <div className="ex-card hm-hello">
        <div className="hm-top">
          <figure className="hm-me">
            <span className="hm-me-frame">
              <img src="/images/rye-portrait.webp" alt="Rye (Rieki) Cordon" width={480} height={893} fetchPriority="high" decoding="sync" />
            </span>
            <span className="hm-me-hi" aria-hidden="true">
              hi, I'm Rye
            </span>
            <figcaption>
              <span className="hm-me-name">Rye (Rieki) Cordon</span>
              <span className="hm-me-role">Game designer for real life</span>
            </figcaption>
          </figure>
          <h1 id="trailhead-title" className="mpe-display hm-h1">
            Earth is a multiplayer <span className="mpe-gold-text">game.</span>
          </h1>
          <p className="mpe-serif-italic hm-line">Let's design one worth playing, built on love, truth and freedom.</p>
          <p className="hm-lead">
            I help people design villages, and the games those villages use to share their money, decisions and work.
            <span>
              {" "}
              Right now I'm building Amora in Costa Rica, the ReGen Ship in Cascadia and ReGen Civics online.
            </span>
          </p>
          <div className="hm-ways">
            <a href="#amora" className="mpe-btn mpe-btn-gold">
              Start the trail
              <ArrowDown className="w-4 h-4" aria-hidden="true" />
            </a>
            <a href="#your-path" className="mpe-btn mpe-btn-ghost">
              Ways to work with me
            </a>
          </div>
        </div>
        <WelcomeBack />
        {/* the two people who come here with a question already in hand */}
        <div className="hm-doors">
          <div className="hm-door is-stage">
            <h2>For event organizers</h2>
            <p>I come to your stage: keynotes, workshops, podcasts and multi-day intensives.</p>
            <p className="hm-door-links">
              <Link href="/contact?path=stage" className="mpe-link mpe-link-solo">
                Book me to speak <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link href="/speaking" className="mpe-link mpe-link-solo">
                See my talks
              </Link>
            </p>
          </div>
          <div className="hm-door is-village">
            <h2>For land projects and villages</h2>
            <p>
              I design your village's whole game with you in {OFFERS.village.length}, from <b>{OFFERS.village.from}</b>. Mostly
              online, with visits when your land calls for them. Your village covers the travel.
            </p>
            <p className="hm-door-links">
              {/* the card's title, not its top: that is a picture as tall as a laptop's screen */}
              <Link href="/work-with-me#village-title" className="mpe-link mpe-link-solo">
                How it works <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link href="/contact?path=village" className="mpe-link mpe-link-solo">
                Write to me
              </Link>
            </p>
          </div>
        </div>
        {/* where the trail begins */}
        <span className="hm-start" data-pin="center" aria-hidden="true" />
        <p className="hm-start-here" aria-hidden="true">
          start here
        </p>
      </div>
      <nav className="hm-map" aria-label="The six waypoints">
        <p className="hm-map-t">six stops on the way down</p>
        <ol>
          {STOPS.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`} style={{ ["--c" as string]: s.color }}>
                <span className="hm-map-n" aria-hidden="true">
                  {s.n}
                </span>
                <span className="hm-map-name">{s.name}</span>
                <span className="hm-map-note">{s.note}</span>
              </a>
            </li>
          ))}
        </ol>
        {/* a wide screen shows it (things grow where the pointer goes); on a phone the round button is mostly out of the words' way */}
        <p className="hm-map-tap">tap the open land on the way down, and something grows there.</p>
      </nav>
    </section>
  );
}

const SUNSETS = [
  { n: 1, alt: "Acro yoga silhouetted against the sun setting over the ocean at Amora", at: "center 30%" },
  { n: 2, alt: "A child on a parent's shoulders under a pink sunset sky at Amora", at: "center" },
  { n: 3, alt: "Two acro yoga poses silhouetted on the ridge at dusk at Amora", at: "center 40%" },
];

/** the old way in, drawn: a form with nobody behind it yet */
const FormSketch = () => (
  <svg className="hm-ba-pic" viewBox="0 0 368 201.6" fill="none" aria-hidden="true">
    <g fill="#c9b88f">
      <rect x="22" y="21" width="62" height="7" rx="3.5" />
      <rect x="22" y="74" width="98" height="7" rx="3.5" />
      <rect x="22" y="127" width="78" height="7" rx="3.5" />
      <rect x="256" y="154" width="90" height="28" rx="4" />
    </g>
    <g stroke="#c9b88f" strokeWidth="1.6">
      <rect x="22" y="36" width="324" height="24" rx="4" />
      <rect x="22" y="89" width="324" height="24" rx="4" />
      <rect x="22" y="142" width="218" height="40" rx="4" />
    </g>
    <g fill="#7a5230">
      <circle cx="288" cy="168" r="2.6" />
      <circle cx="301" cy="168" r="2.6" />
      <circle cx="314" cy="168" r="2.6" />
    </g>
  </svg>
);

function AmoraStop() {
  return (
    <Waypoint id="amora" n="I" color="#44702f" side="right" width={900} label="Waypoint one: Amora">
      <StopHead
        title="Amora"
        color="#3d5f2c"
        line="A regenerative village on the South Pacific coast of Costa Rica, organized as one infinite game."
        status={
          <a href="https://amora.regencivics.earth/roles" target="_blank" rel="noopener noreferrer" className="mpe-chip mpe-mono hm-status">
            <BreathingDot />
            Amora is hiring
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        }
      >
        <Coord>9.2°N · 83.8°W · Dominicalito, Costa Rica</Coord>
      </StopHead>
      <div className="hm-shots">
        {SUNSETS.map((s) => (
          <img
            key={s.n}
            src={`/images/games/amora-sunset-${s.n}.webp`}
            srcSet={`/images/games/amora-sunset-${s.n}-sm.webp 480w, /images/games/amora-sunset-${s.n}.webp 800w`}
            sizes="(max-width: 639px) 88vw, 280px"
            alt={s.alt}
            width={800}
            height={1000}
            style={{ objectPosition: s.at }}
            loading="lazy"
            decoding="async"
          />
        ))}
      </div>
      <p className="hm-shots-note">sunsets on the ridge at Amora</p>

      <div className="hm-text hm-pair">
        <p>
          Amora is a multigenerational village we're building in Dominicalito, a ten-minute walk from the beach. The first lots
          are open now, at amora.cr. Homes come next, so families join the waitlist there. They'll own their homes, and every
          resident will be a co-steward of the land, which we hold as a whole.
        </p>
        <p>
          <strong>The Amora Game</strong> is how we organize ourselves. Each person finds where what they love, what they're good
          at, and what the village needs all meet. Then they take up roles in circles, take quests, and plan their part each
          season. Decisions move by proposal and consent, and every member can read the ledger.
        </p>
      </div>
      <div className="hm-seats">
        <h3 className="hm-label">Roles I hold (filled)</h3>
        <ul>
          {ROLES.map(({ Icon, title }) => (
            <li key={title}>
              <Icon className="w-4 h-4" aria-hidden="true" />
              {title}
            </li>
          ))}
        </ul>
      </div>
      <dl className="hm-facts">
        {AMORA_FACTS.map((f) => (
          <div key={f.v}>
            <dt className="mpe-display">{f.k}</dt>
            <dd>{f.v}</dd>
          </div>
        ))}
      </dl>

      {/* what I bring to a team: the door before I got involved, and after */}
      <h3 className="mpe-display hm-h3">How Amora's founding team forms, before me and with me.</h3>
      <div className="hm-ba">
        <div className="hm-ba-before">
          <p className="hm-label">Before I got involved</p>
          <p className="mpe-display hm-ba-t">A contact form.</p>
          <FormSketch />
          <p>
            You proposed a venture on amora.cr and waited to hear back. What the village needed, and where you'd fit, lived in a
            few people's heads.
          </p>
        </div>
        <ArrowRight className="hm-ba-arrow" aria-hidden="true" />
        <div className="hm-ba-after">
          <p className="hm-label">With me</p>
          <p className="mpe-display hm-ba-t">A living roles board, inside the Amora Game.</p>
          <img
            className="hm-ba-pic"
            src="/images/games/amora-onboarding-roles-crop.webp"
            alt="The Join the founding team page in the Amora Game, with its count of open and filled roles"
            width={920}
            height={504}
            loading="lazy"
            decoding="async"
          />
          <p>
            Every role with its purpose and powers, who holds it, and what's open, live. You read a role card, see where you fit,
            and apply. I built this board, and the Amora Game around it.
          </p>
        </div>
      </div>
      <div className="hm-actions">
        <Ext href="https://amora.regencivics.earth/roles" className="mpe-btn mpe-btn-gold">
          See Amora's open roles
        </Ext>
        <Ext href="https://amora.cr/events/" className="mpe-btn mpe-btn-ghost">
          Come and meet the village
        </Ext>
      </div>
      <p className="hm-aside">The roles board asks your name and email first. The land tours and potlucks are free.</p>
      <div className="hm-foot">
        <p className="mpe-hand">
          that's the work: turning what lives in a few heads into a game anyone can play.{" "}
          <Link href="/contact?path=village">want this for your village? write to me</Link>
        </p>
        <Link href="/games#amora" className="mpe-link mpe-link-solo">
          The whole Amora story <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Link>
      </div>
    </Waypoint>
  );
}

function ShipStop() {
  const offer = todayAt(gameById("ship"));
  return (
    <Waypoint id="ship" n="II" color="#2c6464" side="left" width={760} label="Waypoint two: the ReGen Ship">
      <StopHead title="The ReGen Ship" color="#2c6464" line="A regenerative pirate ship. Sail Cascadia, plant as you go." status={<Status>{gameById("ship").statusLabel}</Status>}>
        <Coord>42.2°N · 122.7°W · Cascadia, from Ashland, Oregon</Coord>
      </StopHead>
      <img
        src="/images/games/ship-crater-lake-day.webp"
        srcSet="/images/games/ship-crater-lake-day-sm.webp 640w, /images/games/ship-crater-lake-day.webp 1280w"
        sizes="(max-width: 859px) 92vw, 680px"
        alt="The ReGen Ship parked above Crater Lake on a clear summer day"
        className="hm-photo"
        style={{ objectPosition: "50% 96%" }}
        width={1280}
        height={960}
        loading="lazy"
        decoding="async"
      />
      <div className="hm-text">
        <p>
          The ReGen Ship regenerates landscapes wherever it goes. It's a 40-foot solar land yacht that carries seeds, spring
          water and compost to heal land across the Cascadia bioregion. Rent a voyage, from a week to a full lunar cycle, and
          spend it planting. She's built for a couple, with room for four aboard.
        </p>
        <p>
          She's also the flagship of a fleet: regenerative pirates who roll onto land projects together and leave a stronger
          village behind.
        </p>
      </div>
      <div className="hm-actions">
        <Ext href="https://regencivics.earth/ship" className="mpe-btn mpe-btn-gold">
          Board the ship
        </Ext>
        <Ext href="https://regencivics.earth/ship/quest" className="mpe-btn mpe-btn-ghost">
          The ReGen Ship Quest
        </Ext>
      </div>
      <div className="hm-foot">
        <p className="hm-aside">
          {offer && <b>{offer} </b>}
          Weeks and prices are on her own page.
        </p>
        <Link href="/games#ship" className="mpe-link mpe-link-solo">
          The whole ship story <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Link>
      </div>
    </Waypoint>
  );
}

function RestStop() {
  return (
    <Waypoint id="play" n="III" color="#7a5230" side="center" width={1120} label="Waypoint three: a rest stop, before and after">
      <div className="hm-rest-head">
        <Eyebrow>Rest stop · before and after</Eyebrow>
        <h2 className="mpe-display hm-h2 hm-lines">
          <span>One founder used to carry it all.</span>{" "}
          <span>
            Now the whole village <span className="mpe-gold-text">plays.</span>
          </span>
        </h2>
        <p>
          Here's the same village, run two ways. First, one founder writes everything down and answers every question. Then the
          village plays a Game that carries it for them.
        </p>
        <p className="mpe-hand hm-rest-hand">you can go fast and short alone, or far and joyful together.</p>
      </div>
      <BeforeAfter />
    </Waypoint>
  );
}

function BoardStop() {
  const g = gameById("regencivics");
  return (
    <Waypoint id="regencivics" n="IV" color="#4b6b3a" side="left" width={700} label="Waypoint four: ReGen Civics">
      <StopHead title="ReGen Civics" color="#4b6b3a" line={g.tagline} status={<Status>{g.statusLabel}</Status>}>
        <Coord>Online, everywhere · the civic game board</Coord>
      </StopHead>
      <Plate
        className="hm-plate"
        src="/images/book/ch3-game-board-w1280.webp"
        srcSet="/images/book/ch3-game-board-w640.webp 640w, /images/book/ch3-game-board-w1280.webp 1280w"
        sizes="(max-width: 860px) 92vw, 640px"
        alt="Watercolor of villagers gathered around a game board map of their village"
        width={2816}
        height={1536}
      />
      <div className="hm-text">
        <p>{g.blurb}</p>
        <LiveProjects className="hm-label" />
      </div>
      <div className="hm-actions">
        <Ext href={g.links[0].href} className="mpe-btn mpe-btn-gold">
          {g.links[0].label}
        </Ext>
        {g.links.slice(1, 3).map((l) => (
          <Ext key={l.href} href={l.href} className="mpe-btn mpe-btn-ghost">
            {l.label}
          </Ext>
        ))}
      </div>
    </Waypoint>
  );
}

function EngineStop() {
  const g = gameById("village-os");
  return (
    <Waypoint id="village-os" n="V" color="#7a5230" side="right" width={700} label="Waypoint five: Village OS">
      <StopHead title="Village OS" color="#7a5230" line="The engine underneath. Power you can always hand back." status={<Status>{g.statusLabel}</Status>}>
        <Coord>Free and open source · runs anywhere</Coord>
      </StopHead>
      {/* the middle of the living map, near enough to read on a phone */}
      <img
        src="/images/games/village-os-map.webp"
        srcSet="/images/games/village-os-map-sm.webp 640w, /images/games/village-os-map.webp 1224w"
        sizes="(max-width: 859px) 92vw, 620px"
        alt="The Living Map of Amora in Village OS: the village's districts drawn over satellite imagery of the land in Dominicalito"
        className="hm-photo is-screen"
        width={1224}
        height={689}
        loading="lazy"
        decoding="async"
      />
      <div className="hm-text">
        <p>{g.blurb}</p>
      </div>
      <div className="hm-actions">
        <Ext href={g.links[0].href} className="mpe-btn mpe-btn-gold">
          {g.links[0].label}
        </Ext>
        <Ext href={g.links[1].href} className="mpe-btn mpe-btn-ghost">
          {g.links[1].label}
        </Ext>
      </div>
    </Waypoint>
  );
}

/* off the main trail: the land design app */
function SidePath() {
  return (
    <section className="ex-card ex-off ex-stop ex-left hm-side" style={{ ["--ex-w" as string]: "51.25rem" }} aria-labelledby="space-title">
      <div>
        <p className="mpe-hand hm-side-hand">a side path: the wedding & land designer</p>
        <h2 id="space-title" className="mpe-display hm-h2">
          Space of Love
        </h2>
        <p className="mpe-serif-italic hm-stop-line">Design the land you will love for life, and marry it.</p>
        <div className="hm-text">
          <p>An app I built from the books I love most. Draw your land tree by tree, on your own or with the person you love.</p>
        </div>
        <div className="hm-actions">
          <Link href="/space" className="mpe-btn mpe-btn-gold">
            Open Space of Love
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
      <Link href="/games/wedding/sample/design" className="hm-land">
        <img
          src="/images/space/sample-land.webp"
          srcSet="/images/space/sample-land-sm.webp 640w, /images/space/sample-land.webp 1280w"
          sizes="(max-width: 699px) 92vw, 360px"
          alt="A hectare drawn from above in Space of Love: a pond, orchards, garden beds and a living fence of trees"
          width={1280}
          height={1012}
          loading="lazy"
          decoding="async"
        />
        <span>walk through a sample</span>
      </Link>
    </section>
  );
}

/* At the lookout: the cards fade away and the view drifts back up the trail,
   so you can see every plant you grew on the way down. */
function LookoutFlyover() {
  // how many of the 27 you've found, once something of yours stands on this land (every page is a garden of its own).
  // Read from the forest itself: on the way home from another page the land may speak before this card is here to hear it
  const [n, setN] = useState(() => (loadForest().plants.length ? forestSummary().n : 0));
  const [flying, setFlying] = useState(false);
  const stopRef = useRef<() => void>(() => {});
  const btnRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let first = forestSummary().n; // what earlier visits left, in every garden
    const on = (e: Event) => {
      const found = (e as CustomEvent<{ n: number }>).detail.n;
      if (!found) first = 0;
      setN(found > first || loadForest().plants.length ? found : 0);
    };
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
    if (!top) return;
    const back = window.scrollY;
    const from = top.getBoundingClientRect().top + window.scrollY - 80;
    let raf = 0;
    let timer = 0;
    let arm = 0;
    const hands = ["wheel", "touchstart", "keydown", "pointerdown"];
    const end = () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      clearTimeout(arm);
      root.classList.remove("lg-lookout");
      hands.forEach((t) => window.removeEventListener(t, end));
      window.scrollTo({ top: back, behavior: "instant" as ScrollBehavior });
      setFlying(false);
      stopRef.current = () => {};
      btnRef.current?.focus({ preventScroll: true });
    };
    stopRef.current = end;
    root.classList.add("lg-lookout");
    setFlying(true);
    // any touch, key or wheel brings the trail back
    arm = window.setTimeout(() => hands.forEach((t) => window.addEventListener(t, end, { passive: true })), 300);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      timer = window.setTimeout(end, 5000);
      return;
    }
    const dur = 9000;
    let t0 = 0;
    const step = (t: number) => {
      t0 ||= t;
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
  if (!n) return <p id="lookout" className="mpe-hand hm-look-hand">plant something on the way down, and you can look out over it from here.</p>;
  return (
    <div id="lookout" className="hm-look">
      <button ref={btnRef} type="button" className="mpe-btn mpe-btn-gold" onClick={fly} aria-disabled={flying}>
        Look out over the {n} {n === 1 ? "plant" : "plants"} you grew
      </button>
      <span>The cards step aside for a moment. Tap anywhere to bring them back.</span>
    </div>
  );
}

function Lookout() {
  return (
    <section className="ex-card ex-off ex-stop ex-center" style={{ ["--ex-w" as string]: "61.25rem" }} aria-labelledby="lookout-title">
      <p className="mpe-hand hm-side-hand">a lookout over the whole trail</p>
      <h2 id="lookout-title" className="mpe-display hm-h2">
        The most joyful way I know to build a <span className="mpe-gold-text">new civilization.</span>
      </h2>
      <p className="hm-look-lead">
        My ultimate passion is helping us build civilizations based on love, truth and freedom. Games are the most effective way
        I've found, especially games built on economics, governance and finance that hold up in the real world. When the rules are
        fair and the play is fun, people show up again tomorrow.
      </p>
      <ul className="hm-pillars">
        {PILLARS.map(({ Icon, title, body }) => (
          <li key={title}>
            <Icon className="w-5 h-5" aria-hidden="true" />
            <h3 className="jr-h3">{title}</h3>
            <p>{body}</p>
          </li>
        ))}
      </ul>
      <ul className="hm-triad">
        {TRIAD.map(({ Icon, word, line }) => (
          <li key={word}>
            <Icon className="w-5 h-5" aria-hidden="true" />
            <strong className="mpe-display">{word}</strong>
            <span className="mpe-serif-italic">{line}</span>
          </li>
        ))}
      </ul>
      <LookoutFlyover />
    </section>
  );
}

function GrownOnTheWay() {
  const [g, setG] = useState(() => {
    const { n, layers } = forestSummary();
    return { n, layers };
  });
  useEffect(() => {
    const on = (e: Event) => setG((e as CustomEvent<{ n: number; layers: number }>).detail);
    window.addEventListener("forest:change", on);
    return () => window.removeEventListener("forest:change", on);
  }, []);
  if (!g.n) return null;
  return (
    <p className="mpe-hand hm-grown">
      {g.n === 27
        ? "You've grown all 27. That's a whole food forest, and it's how every village I love began."
        : `You've grown ${g.n} of the 27 plants so far, across ${g.layers} of the 9 layers. That's how villages start: one planting at a time.`}
    </p>
  );
}

function YourPath() {
  const voices = useVoices();
  return (
    <Waypoint id="your-path" n="VI" color="#24261d" side="center" width={1080} label="Waypoint six: ways to work with me" className="hm-path">
      <Eyebrow>The last waypoint is yours</Eyebrow>
      <h2 className="mpe-display hm-h2">
        Choose the character you want <span className="mpe-gold-text">me to be.</span>
      </h2>
      <GrownOnTheWay />
      <p className="hm-path-lead">
        Each card is a version of me you can co-create with. Pick the one you want to play with, then talk it out with me by voice
        or in writing. I listen to every voice note myself.
      </p>
      <ul className="hm-cast">
        {characters.map((c) => (
          <li key={c.id}>
            <Link href={c.page ?? `/contact?path=${c.id}`} style={{ ["--c" as string]: c.accent }}>
              <span className="hm-cast-art">
                <img src={c.image.replace(/\.webp$/, "-sm.webp")} alt="" width={560} height={305} loading="lazy" decoding="async" />
              </span>
              <span className="hm-cast-words">
                <span className="hm-cast-as" aria-hidden="true">
                  {asWho(c)}
                </span>
                <span className="hm-cast-name">{c.name}</span>
                <span className="hm-cast-line">{c.calling}</span>
                {/* the price where there is one, else what kind of door it is */}
                <span className="hm-cast-tag">{whole(c.tags.find((t) => /\$/.test(t)) ?? c.tags[0])}</span>
              </span>
            </Link>
            {voices[c.id] && <VoiceButton voice={voices[c.id]} name={c.name} className="voice-on-card" />}
          </li>
        ))}
      </ul>
      <div className="hm-actions">
        <Link href="/work-with-me" className="mpe-btn mpe-btn-gold">
          How each one works
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Link>
        <Link href="/contact" className="mpe-btn mpe-btn-ghost">
          Write to me
        </Link>
      </div>
      <p className="hm-aside">
        Booking a stage?{" "}
        <Link href="/speaking" className="mpe-link">
          See my talks, formats and speaker kit
        </Link>
      </p>
      <p className="mpe-hand hm-end">end of the trail. base camp is just below.</p>
    </Waypoint>
  );
}

/* base camp: what you did on the way down, then where to take it next */
function TrailScore() {
  // the forest you left last time, so the score is right from the first paint
  const [boot] = useState(() => forestSummary());
  const [plants, setPlants] = useState({ n: boot.n, layers: boot.layers });
  const [ships, setShips] = useState(boot.ships.length);
  const [fungi, setFungi] = useState(boot.fungi.length);
  // buildings in every garden, not only this one
  const [village, setVillage] = useState(() => forestTally().buildings);
  const [films, setFilms] = useState(0);
  const [shared, setShared] = useState<{ plants: number; travelers: number } | null>(null);
  useEffect(() => {
    setFilms(filmsSeen().length);
    // the living ground tells the page what grew, each kind under its own name
    const heard: Array<[string, (detail: never) => void]> = [
      ["forest:change", (d: { n: number; layers: number }) => setPlants(d)],
      ["sky:change", (d: { n: number }) => setShips(d.n)],
      ["fungi:change", (d: { n: number }) => setFungi(d.n)],
      ["village:change", (d: { n: number }) => setVillage(d.n)],
      ["films:change", (d: string[]) => setFilms(d.length)],
      ["trail:stats", (d: { plants: number; travelers: number }) => setShared(d)],
    ];
    const on = heard.map(([name, use]) => {
      const listen = (e: Event) => use((e as CustomEvent).detail as never);
      window.addEventListener(name, listen);
      return () => window.removeEventListener(name, listen);
    });
    return () => on.forEach((off) => off());
  }, []);
  const tiles = [
    { k: `${plants.n}/27`, v: "plants grown", sub: plants.n === 27 ? "the whole food forest" : plants.n ? `${plants.layers} of 9 layers` : "tap the ground" },
    ...(LITE ? [] : [{ k: `${ships}/7`, v: "airships met", sub: ships >= 7 ? "the whole fleet" : ships ? "the sky is filling" : "tap the sky" }]),
    { k: `${films}/${FILM_COUNT}`, v: "films watched", sub: films >= FILM_COUNT ? "every film in the fleet" : films ? "from the airships" : "tap an airship's screen" },
    { k: `${fungi}/3`, v: "networks grown", sub: fungi >= 3 ? "the underground is talking" : fungi ? "the soil is waking" : "link two spots in the soil" },
    { k: `${village}`, v: village === 1 ? "building" : "buildings", sub: village ? "a village is taking root" : <button type="button" onClick={openGuide}>open your field guide</button> },
  ];
  // the first airship of a visit launches by itself: it is met, and nobody played it
  const did = plants.n + Math.max(0, ships - 1) + films + fungi + village;
  // some of it was played on another day
  const [before] = useState(did > 0);
  const title = !did ? "There's a whole trail left to play" : before ? "What you've played so far" : "What you played on the way down";
  const note = [
    "I walked the trail on multiplayer.earth.",
    plants.n ? `I grew ${plants.n} of the 27 plants.` : "",
    ships ? `I met ${ships} of the 7 airships.` : "",
    films ? `I watched ${films} of the airship films.` : "",
    fungi ? `I grew ${fungi} of the 3 networks in the soil.` : "",
    village ? `I built ${village} ${village === 1 ? "building" : "buildings"} in the village.` : "",
    "Here's what it stirred in me:",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <JournalCard width={980} className="hm-score" title={title} eyebrow="Base camp">
      <p className="hm-score-line">
        {did
          ? shared && shared.plants > 0
            ? `The forest is shared: ${shared.travelers > 1 ? `${shared.travelers.toLocaleString("en-US")} travelers have` : "travelers have"} planted ${shared.plants.toLocaleString("en-US")} plants along this trail.`
            : "It all stays here, and it'll be waiting when you come back."
          : "Nothing here is timed. Go back up and tap around."}
      </p>
      <ul className="hm-tiles">
        {tiles.map((t) => (
          <li key={t.v}>
            <span className="mpe-display">{t.k}</span>
            <span className="hm-label">{t.v}</span>
            <span>{t.sub}</span>
          </li>
        ))}
      </ul>
      <div className="hm-actions">
        <Link href={did ? `/contact?path=wildcard&note=${encodeURIComponent(note)}` : "/contact"} className="mpe-btn mpe-btn-gold">
          {did ? "Write to me about it" : "Write to me"}
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Link>
        <Ext href="https://regencivics.earth/quest" className="mpe-btn mpe-btn-ghost">
          More quests at ReGen Civics
        </Ext>
      </div>
    </JournalCard>
  );
}

function Guide() {
  const stats: Array<{ k: string; v: ReactNode }> = [
    { k: FACTS.seedsPeople, v: "people joined SEEDS" },
    { k: FACTS.moved, v: "of dollars moved toward regeneration" },
    { k: FACTS.orgsBuilt, v: <>organizations <span className="hm-keep">co-founded</span> or built</> },
  ];
  return (
    <JournalCard width={1080} side="right" className="hm-guide" aria-label="Your guide">
      <figure className="hm-guide-face">
        <img src="/images/rye-profile.webp" alt="Rye Cordon" width={288} height={288} loading="lazy" decoding="async" />
      </figure>
      <div>
        <Eyebrow>Your guide · Rye Cordon</Eyebrow>
        <h2 className="mpe-display hm-h2">
          What if healing ourselves and our Earth is actually a fun and <span className="mpe-gold-text">Infinite Game?</span>
        </h2>
        <div className="hm-text">
          <p>I'm a game designer for real life, and I've been chasing that one question for over a decade.</p>
          <p>
            I co-created SEEDS, helped build Hypha, took four years to raise my children, and came back to build ReGen Civics,
            Village OS, the Amora Game and the ReGen Ship. Right now most of my days go to Amora.
          </p>
        </div>
        <dl className="hm-stats">
          {stats.map((s) => (
            <div key={s.k}>
              <dt className="mpe-display">{s.k}</dt>
              <dd>{s.v}</dd>
            </div>
          ))}
        </dl>
        <p className="hm-links">
          <Link href="/journey" className="mpe-link mpe-link-solo">
            Read my full story <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
          <Link href="/sources" className="mpe-link mpe-link-solo">
            Where these numbers come from
          </Link>
        </p>
      </div>
    </JournalCard>
  );
}

/* Rye teaching, so people can see how he presents */
function Course() {
  return (
    <JournalCard
      id="course"
      width={1080}
      side="left"
      eyebrow="Watch me teach · a short course"
      title={
        <>
          Which organ is <span className="mpe-gold-text">your DAO?</span>
        </>
      }
      intro={
        <p>
          A DAO is an organization its members run together online, with the rules and the money where everyone can see them. I
          look at each one as an organ in a larger living body. Here are three workshops from my intro course, recorded with DAO
          Universe. Start with the role yours plays, then find out what its token is for.
        </p>
      }
    >
      <FeaturedCourse />
    </JournalCard>
  );
}

/** one piece to watch or read, the whole row a link */
function Piece({ href, thumb, video, meta, title, rank }: { href: string; thumb?: string; video: boolean; meta: string; title: string; rank?: number }) {
  const inside = (
    <>
      <span className="hm-piece-img">
        {thumb ? <img src={thumb} alt="" width={160} height={90} loading="lazy" decoding="async" /> : <FileText className="w-5 h-5" aria-hidden="true" />}
        {rank && <span className="hm-piece-rank">{rank}</span>}
      </span>
      <span className="hm-piece-words">
        <span className="hm-piece-meta">
          {video ? <Play className="w-3 h-3" fill="currentColor" aria-hidden="true" /> : <FileText className="w-3 h-3" aria-hidden="true" />}
          <span className="sr-only">{video ? "Video," : "Writing,"}</span>
          {meta}
        </span>
        <span className="hm-piece-title">{title}</span>
      </span>
    </>
  );
  return (
    <li>
      {href.startsWith("http") ? (
        <a href={href} target="_blank" rel="noopener noreferrer" className="hm-piece">
          {inside}
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : (
        <Link href={href} className="hm-piece">
          {inside}
        </Link>
      )}
    </li>
  );
}

function WatchAndRead() {
  const { items } = useReel();
  const [fresh, setFresh] = useState<Record<string, number>>({});
  // live view counts for the known top videos, when the server has a YouTube key
  useEffect(() => {
    const ids = TOP.map((t) => t.youtubeId).filter(Boolean).join(",");
    fetch(`/api/reel/views?ids=${ids}`)
      .then((r) => (r.ok ? r.json() : { views: {} }))
      .then((d: { views?: Record<string, number> }) => setFresh(d.views ?? {}))
      .catch(() => {});
  }, []);
  // most watched: the known top videos plus any newer piece that out-performs them
  const pool = new Map<string, Highlight>();
  for (const t of TOP) pool.set(t.id, { ...t, views: (t.youtubeId && fresh[t.youtubeId]) || t.views });
  for (const it of items) {
    if (!it.views || pool.has(it.id)) continue;
    pool.set(it.id, { id: it.id, title: it.title, url: it.url, youtubeId: it.youtubeId, thumbnail: it.thumbnail, platform: it.platform ?? "YouTube", views: it.views });
  }
  const top = Array.from(pool.values())
    .sort((a, b) => b.views - a.views)
    .slice(0, 4);
  // the two newest films and the two newest writings, without what this page already shows: the course above and the four beside it
  const shown = new Set([...top.map((t) => t.id), ...COURSE.map((c) => `yt:${c.youtubeId}`)]);
  const rest = items.filter((i) => !shown.has(i.id));
  const latest = [...rest.filter(isVideo).slice(0, 2), ...rest.filter((i) => !isVideo(i)).slice(0, 2)];
  return (
    <JournalCard id="read" width={1216} eyebrow="Watch and read" title="Something for the walk home">
      <div className="hm-shelf">
        <Link href="/book" className="hm-book">
          <Plate
            src="/images/book/v1-cover-neighborgood-w1280.webp"
            srcSet="/images/book/v1-cover-neighborgood-w640.webp 640w, /images/book/v1-cover-neighborgood-w1280.webp 1280w"
            sizes="(max-width: 859px) 92vw, 380px"
            alt=""
            width={2816}
            height={1536}
          />
          <span className="hm-label">The free book</span>
          <strong className="jr-h3">A Day in the Life of a ReGen NeighborGood</strong>
          <span className="hm-book-line">The clearest picture I can paint of the world these games build.</span>
          <span className="mpe-btn mpe-btn-gold">
            Read it free
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </span>
        </Link>
        <div>
          <h3 className="jr-h3">Most watched</h3>
          <ol className="hm-pieces">
            {top.map((h, i) => (
              <Piece key={h.id} href={h.url} thumb={h.thumbnail} video meta={`${compact(h.views)} views`} title={h.title} rank={i + 1} />
            ))}
          </ol>
          <Link href="/reel" className="mpe-link mpe-link-solo">
            See all my media <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
        <div>
          <h3 className="jr-h3">Latest</h3>
          <ul className="hm-pieces">
            {latest.map((p) => (
              <Piece
                key={p.id}
                href={p.kind === "writing" ? p.url : `/reel?item=${encodeURIComponent(p.id)}`}
                thumb={p.thumbnail && smallThumb(p.thumbnail)}
                video={isVideo(p)}
                meta={when(p.publishedAt)}
                title={p.title}
              />
            ))}
          </ul>
          <Link href="/blog" className="mpe-link mpe-link-solo">
            All my writings <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </JournalCard>
  );
}

export default function Home() {
  return (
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
          <VideoZeppelin z={zeppelin("regencivics")} />
          <BoardStop />
          <VideoZeppelin z={zeppelin("village-os")} />
          <EngineStop />
          <SidePath />
          <Lookout />
          <YourPath />
        </TrailMap>
      </div>
      <div id="base-camp" className="ex-wrap jr hm-camp">
        <TrailScore />
        <Guide />
        <Course />
        <WatchAndRead />
      </div>
    </div>
  );
}
