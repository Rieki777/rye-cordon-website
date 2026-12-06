/*
 * The featured character: the Village Game Designer. A three moon journey
 * from first map to a working platform. Rye's voice. No em-dashes.
 */

import { Link } from "wouter";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import SacredSeed from "@/components/living/SacredSeed";
import { Waypoint } from "@/components/expedition/Trail";
import { Reveal } from "@/components/games/GameSections";
import { MeAs, Moon, Plate, PriceTag, Sheet, Sprout } from "./bits";

const C = "#2f5236";

const MOONS = [
  {
    n: "Moon I",
    weeks: "Weeks 1 to 4",
    phase: 0.22,
    title: "Map your people and your land",
    body: "I gather everything: your land, your people, your vision and your limits. We meet every week while I map who's playing, what each of them loves and is good at, what the land is asking for, and where the energy is stuck.",
    hold: "A clear map of your players, your land and where you're headed.",
  },
  {
    n: "Moon II",
    weeks: "Weeks 5 to 8",
    phase: 0.5,
    title: "Design the game",
    body: "I design your economy, your governance, and your legal and land structure: how value flows, how decisions get made, how people join and leave, and how conflict turns into growth. Each week you see new pieces and we refine them together.",
    hold: "The rules of your game, written down and agreed.",
  },
  {
    n: "Moon III",
    weeks: "Weeks 9 to 12",
    phase: 1,
    title: "Launch the board",
    body: "I build the working platform: a website where residents, contributors, investors and business owners each see how to get involved, how to progress and where to add value. Then we open it to your first players.",
    hold: "A live platform where every player finds their place.",
  },
];

const HOLD = [
  "Your village economy and currency design",
  "Decentralized governance your people can actually run",
  "Legal and land structure, including community land trust and stewardship models",
  "Member flows: how people join, grow and leave well",
  "Conflict evolution processes",
  "The NeighborGood blueprint, fitted to your place",
  "A strategy and roadmap for the seasons ahead",
  "Facilitated sessions that get your stakeholders aligned",
  "A working website where every player finds their place",
];

export default function VillageGame() {
  return (
    <Waypoint id="village" n="I" color={C} side="center" width={1140} label="The Village Game Designer" className="ww-village">
      <Plate src="/images/quest/village.webp" alt="Watercolor of a regenerative village at golden hour with living roofs, a stone tower and a river" className="ww-plate-hero">
        <figcaption className="ww-plate-chip mpe-mono">
          <span className="mpe-dot mpe-breathe" style={{ color: "#e8b04a" }} />
          The game I love designing most
        </figcaption>
        <span className="ww-stamp mpe-mono" aria-hidden="true">
          Very
          <br />
          limited
        </span>
      </Plate>

      <div className="ww-village-head">
        <div>
          <p className="mpe-mono text-[0.75rem] mb-3" style={{ color: C }}>
            Character I · a few villages a year
          </p>
          <MeAs name="The Village Game Designer" color={C} id="village-title" />
          <p className="mpe-serif-italic text-[1.55rem] sm:text-[1.8rem] leading-snug mt-4" style={{ color: "#4b6b3a" }}>
            Design your village's infinite game with me.
          </p>
          <div className="space-y-4 mpe-soft text-[1.05rem] leading-relaxed mt-5">
            <p>
              I spent a decade co-creating SEEDS, Hypha and the NeighborGood framework. Now I sit down with your people and
              your land and design the game you'll play together: how value flows, how decisions get made, how the land is
              held, and how a new person finds their place on day one.
            </p>
            <p>
              Three moons (3 months) later you hold the whole game. The economic, legal, organizational and governance design, plus a
              working website where you and every incoming player can find a place and start contributing. Everything you
              need to coordinate as a team.
            </p>
          </div>
          <Sheet
            color={C}
            stats={[
              { k: "Quest length", v: "3 moons" },
              { k: "Party", v: "Your whole village" },
              { k: "Your part", v: "2 to 3 hrs a week" },
              { k: "Openings", v: "A few a year" },
            ]}
          />
        </div>
        <aside className="ww-village-aside" aria-label="Investment">
          <SacredSeed className="ww-seed" />
          <p className="mpe-hand ww-seed-note" aria-hidden="true">
            every village starts as a seed
          </p>
          <PriceTag price="US$21,000+" line="3-month engagement" className="ww-tag-village" />
          <Link href="/contact?path=village" className="mpe-btn mpe-btn-gold w-full mt-6">
            Design my village's game
            <ArrowRight className="w-4 h-4" />
          </Link>
        </aside>
      </div>

      {/* the three moons */}
      <section className="ww-moons-wrap" aria-labelledby="moons-title">
        <div className="text-center max-w-2xl mx-auto">
          <p className="mpe-mono text-[0.75rem] mb-3 ww-moons-eyebrow">The journey · twelve weeks</p>
          <h3 id="moons-title" className="mpe-display text-4xl sm:text-5xl ww-moons-title">
            Three moons, <span className="mpe-gold-text">one game.</span>
          </h3>
          <p className="mpe-hand text-[1.55rem] leading-tight mt-2 ww-moons-hand">it grows the way the moon does: a sliver, a half, then full.</p>
        </div>
        <ol className="ww-moons">
          {MOONS.map((m, i) => (
            <li key={m.n}>
              <Reveal delay={i * 0.12} className="ww-moon-card">
                <div className="ww-moon-top">
                  <Moon phase={m.phase} size={64} className={i === 2 ? "ww-moon-full" : ""} />
                  <div>
                    <p className="mpe-mono text-[0.75rem]" style={{ color: "#7a5230" }}>
                      {m.n} · {m.weeks}
                    </p>
                    <h4 className="mpe-display text-[1.6rem] leading-tight mt-1">{m.title}</h4>
                  </div>
                </div>
                <p className="mpe-soft leading-relaxed mt-3">{m.body}</p>
                <p className="ww-moon-hold">
                  <span className="mpe-mono">You hold</span>
                  {m.hold}
                </p>
              </Reveal>
            </li>
          ))}
        </ol>
      </section>

      {/* what you hold */}
      <div className="ww-hold">
        <div>
          <p className="mpe-mono text-[0.75rem] mb-3" style={{ color: C }}>
            At the full moon
          </p>
          <h3 className="mpe-display text-3xl sm:text-4xl">Everything you need for your game.</h3>
          <ul className="ww-ticks mt-5">
            {HOLD.map((h) => (
              <li key={h}>
                <Sprout />
                <span>{h}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="ww-hold-side">
          <div className="ww-note">
            <p className="mpe-mono text-[0.75rem] mb-2" style={{ color: C }}>
              Made for
            </p>
            <p className="leading-relaxed">
              Intentional communities, ecovillages, land projects, regenerative organizations, municipalities exploring
              regenerative economics, and impact investors.
            </p>
          </div>
          <a href="https://amora.regencivics.earth/roles" target="_blank" rel="noopener noreferrer" className="ww-proof group">
            <img src="/images/games/amora-onboarding-roles.webp" alt="The Join the founding team page in the Amora Game, showing open and filled roles" loading="lazy" />
            <span>
              <span className="mpe-mono text-[0.75rem] block mb-1" style={{ color: "#44702f" }}>
                See one being played
              </span>
              <span className="mpe-display text-xl block leading-tight">The Amora Game</span>
              <span className="mpe-soft text-sm inline-flex items-center gap-1">
                Every role, its purpose, open roles live <ArrowUpRight className="w-3.5 h-3.5" />
              </span>
            </span>
          </a>
        </div>
      </div>

      <div className="ww-cta-row">
        <Link href="/contact?path=village" className="mpe-btn mpe-btn-gold">
          Design my village's game
          <ArrowRight className="w-4 h-4" />
        </Link>
        <Link href="/roles" className="mpe-btn mpe-btn-ghost">
          Explore open roles
        </Link>
        <p className="mpe-hand text-[1.45rem] leading-tight ww-cta-note">tell me about your land and your people. I'll read every word.</p>
      </div>
    </Waypoint>
  );
}
