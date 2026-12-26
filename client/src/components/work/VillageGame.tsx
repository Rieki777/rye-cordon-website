/*
 * The Village Game Designer: three moons from a first map to a working
 * platform, and what a village holds at the end of them. This card also
 * prints on its own, for a founder to hand to the other families.
 * Rye's voice. No em-dashes.
 */

import { useState, useSyncExternalStore } from "react";
import { Link } from "wouter";
import { ArrowRight, ArrowUpRight, Printer } from "lucide-react";
import { Eyebrow, Plate, Ticks } from "@/components/journal/Journal";
import SacredSeed from "@/components/living/SacredSeed";
import { Waypoint } from "@/components/expedition/Trail";
import { gameById } from "@/components/games/gamesData";
import { characterById } from "@/components/quest/questData";
import { OFFERS } from "@/data/facts";
import { MeAs, Moon, Next, PLAN_FIRST, PriceTag, Sheet, numeral, onPaper, srcSet } from "./bits";

const MOONS = [
  {
    n: "Moon I",
    weeks: "Weeks 1 to 4",
    phase: 0.22,
    title: "Map your people and your land",
    body: "We meet every week while I map who's playing, what each of them loves and is good at, what the land is asking for, and where the energy is stuck.",
    hold: "A clear map of your players, your land and where you're headed.",
  },
  {
    n: "Moon II",
    weeks: "Weeks 5 to 8",
    phase: 0.5,
    title: "Design the game",
    body: "How value flows, how decisions get made, how the land is held, how people join and leave, and how conflict turns into growth. Each week you see new pieces and we refine them together.",
    hold: "The rules of your game, written down and agreed.",
  },
  {
    n: "Moon III",
    weeks: "Weeks 9 to 12",
    phase: 1,
    title: "Launch the board",
    body: "I build a website where residents, contributors, investors and business owners each see how to get involved and where to add value. Then we open it to your first players.",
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

type Piece = {
  game: ReturnType<typeof gameById>;
  src: string;
  srcSet?: string;
  alt: string;
  width: number;
  height: number;
  /** a watercolor with torn paper edges, shown a little larger than its frame */
  painted?: boolean;
  /** the part of the list it shows */
  shows: string;
  title: string;
  body: string;
  href: string;
  link: string;
  note?: string;
};

/* pieces of games that already run, each under the part of the list it shows. The two screens are
   cropped close, so their words can be read at the size of a phone. */
const PIECES: Piece[] = [
  {
    game: gameById("amora"),
    src: "/images/games/amora-onboarding-roles-crop.webp",
    alt: "The Join the founding team page in the Amora Game, with 3 roles open and 9 filled",
    width: 920,
    height: 504,
    shows: "Member flows",
    title: "Where a new person finds their role",
    body: "The Amora Game's roles board: every role, its purpose, and what's open.",
    href: "https://amora.regencivics.earth/roles",
    link: "Open Amora's board",
    note: "It asks your name and email first.",
  },
  {
    game: gameById("regencivics"),
    src: "/images/games/regencivics-board.webp",
    srcSet: "/images/games/regencivics-board-sm.webp 640w, /images/games/regencivics-board.webp 1280w",
    alt: gameById("regencivics").imageAlt ?? "",
    width: 1280,
    height: 714,
    painted: true,
    shows: "Your village economy",
    title: "One board the whole table plays on",
    body: "ReGen Civics, where land projects design their village economies and play them for real.",
    href: "https://regencivics.earth",
    link: "Visit ReGen Civics",
    note: "A painting of the idea. The real board is at regencivics.earth.",
  },
  {
    game: gameById("village-os"),
    src: "/images/games/village-os-map.webp",
    srcSet: "/images/games/village-os-map-sm.webp 640w, /images/games/village-os-map.webp 1224w",
    alt: "Part of Amora's living map in Village OS: the Arrival, the Ponds, the Village Heart and the Ridge, drawn over the forest",
    width: 1224,
    height: 689,
    shows: "A working website",
    title: "A village you can see all at once",
    body: "Village OS, with Amora on its living map: quests, proposals and votes, and who holds which power.",
    href: "https://regencivics.earth/village-os",
    link: "See how Village OS works",
  },
];

const ROOMY = "(min-width: 960px)";
const onRoomy = (cb: () => void) => {
  const m = window.matchMedia(ROOMY);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};

/** print this card with how it begins and the questions, and leave the other four characters out */
async function printForFamilies() {
  const root = document.documentElement;
  delete root.dataset.wwPrint;
  // a picture you haven't scrolled to yet hasn't loaded: fetch it first, and wait two seconds at most
  const pictures = Array.from(document.querySelectorAll<HTMLImageElement>("#village img"));
  for (const img of pictures) img.loading = "eager";
  await Promise.race([Promise.allSettled(pictures.map((img) => img.decode())), new Promise((r) => setTimeout(r, 2000))]);
  root.dataset.wwPrint = "village";
  // the name a saved copy gets
  const title = document.title;
  document.title = "Design your village's game with Rye Cordon";
  // some browsers inside other apps never say when the printing is over: coming back to the page ends it too
  const done = () => {
    delete root.dataset.wwPrint;
    document.title = title;
    window.removeEventListener("afterprint", done);
    window.removeEventListener("focus", done);
  };
  window.addEventListener("afterprint", done);
  window.addEventListener("focus", done);
  window.print();
}

export default function VillageGame() {
  const c = characterById("village");
  // the seed draws with WebGL: a phone, which has no room beside the words, never starts it
  const roomy = useSyncExternalStore(onRoomy, () => window.matchMedia(ROOMY).matches);
  // on a phone the second and third pictures wait off to the side, where a browser won't fetch them: they follow the first
  const [first, setFirst] = useState(false);
  return (
    <Waypoint id="village" n={numeral("village")} color={c.accent} side="center" width={1140} label={c.name} className="ww-stop ww-village">
      {/* the families who get this sheet haven't met me yet: it opens with who "me" is */}
      <p className="ww-sheet-only ww-masthead">Rye (Rieki) Cordon · Game designer for real life · multiplayer.earth/work-with-me</p>
      <Plate src={c.image} srcSet={srcSet(c)} sizes="(min-width: 1180px) 1040px, 92vw" width={1100} height={600} alt={c.imageAlt} position="60% 60%" className="ww-plate-wide">
        <figcaption className="ww-plate-chip">
          <span className="mpe-dot" aria-hidden="true" />
          The game I love designing most
        </figcaption>
        <span className="ww-stamp is-left" aria-hidden="true">
          Very
          <br />
          limited
        </span>
      </Plate>

      <div className="ww-offer">
        <div className="ww-words">
          <Eyebrow>A few villages a year</Eyebrow>
          <MeAs c={c} />
          <p className="ww-calling">Design your village's infinite game with me.</p>
          <div className="jr-body">
            <p>
              I spent a decade co-creating SEEDS, Hypha and the NeighborGood framework. Now I design the game you'll play
              together, with your people and for your land. Three moons later you hold the whole thing, on a working website where a
              new person can find their place on day one.
            </p>
          </div>
          <p className="ww-for">
            <b>Made for</b> intentional communities, ecovillages, land projects, regenerative organizations, municipalities and
            impact investors.
          </p>
        </div>
        <aside className="ww-price" aria-label="What a village game costs">
          {roomy && (
            <>
              <SacredSeed className="ww-seed" />
              <p className="mpe-hand ww-seed-note" aria-hidden="true">
                every village starts as a seed
              </p>
            </>
          )}
          <PriceTag price={OFFERS.village.price} line={`for ${OFFERS.village.length}, ${OFFERS.village.pay}`} />
          <Link href="/contact?path=village" className="mpe-btn mpe-btn-gold">
            {c.cta}
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
          <Next>{PLAN_FIRST}</Next>
        </aside>
      </div>
      <Sheet
        stats={[
          { k: "Quest length", v: "3 moons" },
          { k: "Party", v: "Your whole village" },
          { k: "Your part", v: "2 to 3 hours a week" },
          { k: "Where", v: "Online, with visits" },
        ]}
      />

      {/* the three moons, on a night canopy: the one dark moment on the page */}
      <section className="ww-night" aria-labelledby="moons-title">
        <Eyebrow>The journey · twelve weeks</Eyebrow>
        <h3 id="moons-title" className="mpe-display ww-h3">
          Three moons, <em>one game.</em>
        </h3>
        <p className="ww-night-line">It grows the way the moon does: a sliver, a half, then full.</p>
        <ol className="ww-moons">
          {MOONS.map((m) => (
            <li key={m.n}>
              <Moon phase={m.phase} />
              <p className="ww-moon-when">
                <b>{m.n}</b> <span>{m.weeks}</span>
              </p>
              <h4>{m.title}</h4>
              <p className="ww-moon-body">{m.body}</p>
              <p className="ww-moon-hold">
                <b>You hold</b>
                {m.hold}
              </p>
            </li>
          ))}
        </ol>
      </section>

      <section className="ww-hold" aria-labelledby="hold-title">
        <h3 id="hold-title" className="mpe-display ww-h3">
          What you'd be holding.
        </h3>
        <p className="ww-hold-line">These three already run. Yours gets designed with your people.</p>
        <p className="ww-slide">Slide for all three</p>
        <ul className="ww-pieces">
          {PIECES.map((p, i) => (
            <li key={p.game.id}>
              <span className={`ww-piece-art${p.painted ? " is-painted" : ""}`}>
                <img src={p.src} srcSet={p.srcSet} sizes="(min-width: 860px) 330px, 285px" alt={p.alt} width={p.width} height={p.height} loading={first ? "eager" : "lazy"} decoding="async" onLoad={i === 0 ? () => setFirst(true) : undefined} />
              </span>
              <p className="ww-piece-shows">{p.shows}</p>
              <h4 className="jr-h3">{p.title}</h4>
              <p>{p.body}</p>
              {/* on paper it is its address, once: not again where the note already gives it */}
              <a href={p.href} target="_blank" rel="noopener noreferrer" className="mpe-link mpe-link-solo" data-paper={p.note?.includes(onPaper(p.href)) ? undefined : onPaper(p.href)}>
                {p.link}
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              {p.note && <p className="ww-piece-note">{p.note}</p>}
            </li>
          ))}
        </ul>
        {/* open where there's room for it, folded on a phone */}
        <details className="ww-all" open={roomy}>
          <summary>
            Everything in it
            <span className="ww-plus" aria-hidden="true" />
          </summary>
          <Ticks items={HOLD} className="ww-hold-list" />
        </details>
      </section>

      <div className="ww-foot">
        <Link href="/contact?path=village" className="mpe-link mpe-link-solo">
          Tell me about your land
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Link>
        <button type="button" className="mpe-btn mpe-btn-ghost" onClick={printForFamilies}>
          <Printer className="w-4 h-4" aria-hidden="true" />
          Print for your families
        </button>
      </div>
    </Waypoint>
  );
}
