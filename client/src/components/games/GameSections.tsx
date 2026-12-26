/*
 * The chapters of /games: the board on the title card, the hand of cards, each
 * game's own story, how I build them, the years behind it, and your move.
 * Rye's voice, first person. No em-dashes.
 */

import type { CSSProperties, ReactNode } from "react";
import { Link } from "wouter";
import { ArrowDown, ArrowRight, ArrowUpRight } from "lucide-react";
import { Eyebrow as Label, JournalCard, Plate } from "@/components/journal/Journal";
import { FACTS } from "@/data/facts";
import { gameById, games, todayAt } from "./gamesData";
import { AMORA_FACTS, DECK, LiveProjects, ROLES, YEARS_OF_GAMES } from "./gamesCopy";
import "@/styles/games.css";

/* ---------- small building blocks ---------- */

function ExtLink({ href, children, className = "mpe-link mpe-link-solo" }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
      <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

type PieceName = "amora" | "ship" | "regencivics" | "village-os" | "space" | "book" | "you";

/** A wooden game piece. Its name is always written beside it, so the picture itself stays quiet. */
function Piece({ name, className = "", eager = false }: { name: PieceName; className?: string; eager?: boolean }) {
  return <img src={`/images/games/piece-${name}.svg`} alt="" width={132} height={140} loading={eager ? "eager" : "lazy"} decoding="async" className={`gm-piece ${className}`} />;
}

type ShotProps = {
  src: string;
  /** a phone-sized copy and how wide it is, for a picture worth having twice */
  sm?: string;
  smW?: number;
  w: number;
  h: number;
  sizes?: string;
  alt: string;
  position?: string;
  className?: string;
  /** a closer cut for phones, where the whole picture would be too small to read */
  phone?: { src: string; w: number; h: number };
};

/** A photo in a plain ink frame. */
function Shot({ src, sm, smW, w, h, sizes, alt, position, className = "", phone }: ShotProps) {
  const img = (
    <img
      src={src}
      srcSet={sm && `${sm} ${smW}w, ${src} ${w}w`}
      sizes={sizes}
      alt={alt}
      width={w}
      height={h}
      loading="lazy"
      decoding="async"
      className={`gm-shot ${className}`}
      style={position ? { objectPosition: position } : undefined}
    />
  );
  if (!phone) return img;
  return (
    <picture>
      <source media="(max-width: 639px)" srcSet={phone.src} width={phone.w} height={phone.h} />
      {img}
    </picture>
  );
}

/* ---------- the board on the title card ---------- */

const SPACES: { to: string; piece: PieceName; name: string }[] = [
  { to: "amora", piece: "amora", name: "Amora" },
  { to: "ship", piece: "ship", name: "The ReGen Ship" },
  { to: "regencivics", piece: "regencivics", name: "ReGen Civics" },
  { to: "village-os", piece: "village-os", name: "Village OS" },
  { to: "wedding-rite", piece: "space", name: "Space of Love" },
  { to: "how", piece: "book", name: "How I build them" },
];

/** Six spaces on a painted board, a game's piece standing on each. Press one to walk to its story. */
export function Board() {
  return (
    <nav className="gm-board" aria-label="The board: every game on this page">
      {/* the way across: along the first row, round the bend, back along the second */}
      <svg className="gm-board-way" viewBox="0 0 300 200" preserveAspectRatio="none" aria-hidden="true">
        <path d="M50 52H232C292 52 292 148 232 148H50" />
        <path d="M50 52H232C292 52 292 148 232 148H50" />
        <path d="M50 52H232C292 52 292 148 232 148H50" />
      </svg>
      <ol>
        {SPACES.map((s, i) => (
          <li key={s.to} style={{ "--i": i } as CSSProperties}>
            <a href={`#${s.to}`}>
              <span className="gm-space">
                <Piece name={s.piece} eager />
              </span>
              <span className="gm-tag">{s.name}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/* ---------- the hand of cards ---------- */

const SPACE_COLOR = "#3d6429";

const HAND: { to: string; piece: PieceName; name: string; kind: string; line: string; status: string; color: string }[] = [
  ...games.map((g) => ({ to: g.id, piece: g.id as PieceName, name: g.name, kind: g.kind, line: g.tagline, status: g.statusLabel, color: g.accent })),
  {
    to: "wedding-rite",
    piece: "space",
    name: "Space of Love",
    kind: "An app, with no score",
    line: "Design the land you will love for life, and marry it.",
    status: "Private by default",
    color: SPACE_COLOR,
  },
];

export function GamesHand() {
  return (
    <section id="games" className="gm-hand" aria-labelledby="gm-hand-title">
      <div className="ex-card gm-hand-head">
        <Label>Pick a card</Label>
        <h2 id="gm-hand-title" className="mpe-display jr-h2">
          Games I'm playing right now
        </h2>
        <p>Regenerative village games are my favorite games of all. These are the ones I wake up inside of every day.</p>
      </div>
      <ul className="gm-cards">
        {HAND.map((g) => (
          <li key={g.to} style={{ "--c": g.color } as CSSProperties}>
            <a href={`#${g.to}`} className="gm-card">
              <span className="gm-card-art">
                <Piece name={g.piece} />
              </span>
              <span className="gm-card-words">
                <span className="gm-card-kind">{g.kind}</span>
                <span className="gm-card-name">{g.name}</span>
                <span className="gm-card-line">{g.line}</span>
                <span className="gm-card-status">
                  {g.status}
                  <ArrowDown aria-hidden="true" />
                </span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- a chapter: a card with its game's piece standing on the edge ---------- */

function Chapter({
  id,
  piece,
  side,
  width,
  color,
  eyebrow,
  title,
  status,
  line,
  children,
}: {
  id: string;
  piece: PieceName;
  side: "left" | "right" | "center";
  width: number;
  color: string;
  eyebrow: ReactNode;
  title: string;
  status?: ReactNode;
  line: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className={`ex-card jr-card ex-${side} gm-ch`}
      style={{ "--ex-w": `${width / 16}rem`, "--c": color } as CSSProperties}
    >
      {/* the spaces you step across from the card before, and the one this game stands on */}
      <span className="gm-walk" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span className="gm-stand" aria-hidden="true">
        <Piece name={piece} />
      </span>
      <header>
        <Label>{eyebrow}</Label>
        <div className="gm-ch-title">
          <h2 id={`${id}-title`} className="mpe-display">
            {title}
          </h2>
          {status && <span className="mpe-chip mpe-mono gm-status">{status}</span>}
        </div>
        <p className="mpe-serif-italic gm-ch-line">{line}</p>
      </header>
      {children}
    </section>
  );
}

/* ---------- Amora ---------- */

const TURN = [
  { title: "Find your place", body: "Where what you love, what you're good at and what the village needs all meet." },
  { title: "Take up a role", body: "You join a circle, take up a role and take quests. There are no bosses." },
  { title: "Plan the season", body: "Every season, each person plans their part." },
  { title: "Decide together", body: "Decisions move by proposal and consent, and every member can read the ledger." },
];

export function AmoraStory() {
  return (
    <Chapter
      id="amora"
      piece="amora"
      side="right"
      width={1080}
      color="#3d6429"
      eyebrow="Dominicalito, Costa Rica"
      title="Amora"
      status="Hiring now"
      line="A regenerative village on the South Pacific coast of Costa Rica, organized as one infinite game."
    >
      <figure className="gm-trio">
        <Shot src="/images/games/amora-sunset-1.webp" sm="/images/games/amora-sunset-1-sm.webp" smW={480} w={800} h={1000} sizes="(min-width: 860px) 320px, 60vw" alt="Acro yoga silhouetted against the sun setting over the ocean at Amora" position="50% 46%" />
        <Shot src="/images/games/amora-sunset-2.webp" sm="/images/games/amora-sunset-2-sm.webp" smW={480} w={800} h={1000} sizes="(min-width: 860px) 320px, 32vw" alt="A child on a parent's shoulders under a pink sunset sky at Amora" position="50% 60%" />
        <Shot src="/images/games/amora-sunset-3.webp" sm="/images/games/amora-sunset-3-sm.webp" smW={480} w={800} h={1000} sizes="(min-width: 860px) 320px, 32vw" alt="Two acro yoga poses silhouetted on the ridge at dusk at Amora" position="50% 48%" />
        <figcaption className="jr-hand">sunsets on the ridge at Amora</figcaption>
      </figure>

      <div className="gm-two">
        <div className="gm-text">
          <p>
            Amora is a multigenerational village we're building in Dominicalito, a ten-minute walk from the beach. The first
            lots are open now, at{" "}
            <a href="https://amora.cr/lots-and-homes/" target="_blank" rel="noopener noreferrer">
              amora.cr<span className="sr-only"> (opens in a new tab)</span>
            </a>
            . Homes come next, so families join the waitlist there. They'll own their homes, and every resident will be a
            co-steward of the land, which we hold as a whole.
          </p>
          <p>
            This is my active role right now. I hold three roles at Amora, and my whole job is to build the human structures and
            the interfaces so Amora runs without any one of us holding all the threads.
          </p>
          <p>Come and see it first. There are land tours and potlucks, and they're free.</p>
          <div className="jr-actions">
            <ExtLink href="https://amora.cr/events/" className="mpe-btn mpe-btn-ghost">
              Come and meet the village
            </ExtLink>
          </div>
        </div>
        <div className="gm-inset">
          <h3 className="gm-label">Roles I hold (filled)</h3>
          <ul className="gm-roles">
            {ROLES.map(({ Icon, title, body }) => (
              <li key={title}>
                <Icon aria-hidden="true" />
                <p>
                  <strong>{title}</strong>
                  {body}
                </p>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <dl className="gm-facts">
        {AMORA_FACTS.map((f) => (
          <div key={f.v}>
            <dt className="mpe-display">{f.k}</dt>
            <dd>{f.v}</dd>
          </div>
        ))}
      </dl>

      <div className="gm-turn">
        <div>
          <h3 className="mpe-display gm-h3">How the Amora Game works</h3>
          <ol>
            {TURN.map((t, i) => (
              <li key={t.title}>
                <span className="gm-num" aria-hidden="true">
                  {i + 1}
                </span>
                <p>
                  <strong>{t.title}</strong>
                  {t.body}
                </p>
              </li>
            ))}
          </ol>
        </div>
        <figure>
          <Shot src="/images/games/amora-onboarding-roles-crop.webp" w={920} h={504} alt="The Join the founding team page in the Amora Game, with its count of open and filled roles" />
          <figcaption>
            I designed and built how people find their place at Amora: every role written down with its purpose and powers, open
            roles shown live, and a path from curious visitor to founding team.
          </figcaption>
        </figure>
      </div>

      <div className="gm-hire">
        <Shot src="/images/games/amora-ridge.webp" sm="/images/games/amora-ridge-sm.webp" smW={480} w={800} h={1000} sizes="(min-width: 860px) 400px, 92vw" alt="Two people sitting on the ridge at Amora, looking out over the forest to the ocean" position="50% 82%" />
        <div>
          <h3 className="mpe-display gm-h3">Come build with us.</h3>
          <p>
            We're growing the team for amora.cr and for the Amora Game. If you're a builder, a grower, a steward, a finance mind
            or a game designer, and you want your work to become a living village, I want to hear from you.
          </p>
          <div className="jr-actions">
            <ExtLink href="https://amora.regencivics.earth/roles" className="mpe-btn mpe-btn-gold">
              See Amora's open roles
            </ExtLink>
            <Link href="/contact?path=crew" className="mpe-btn mpe-btn-ghost">
              Write to me
            </Link>
          </div>
          <p className="gm-note">
            Amora asks your name and email at the door, then the roles board opens. I built that board, and the whole{" "}
            <a href="https://amora.regencivics.earth" target="_blank" rel="noopener noreferrer">
              Amora Game<span className="sr-only"> (opens in a new tab)</span>
            </a>{" "}
            it lives in, as part of my work there.
          </p>
        </div>
      </div>
    </Chapter>
  );
}

/* ---------- the ReGen Ship ---------- */

const PAPERS = [
  { k: "Length", v: "40 feet, solar powered" },
  { k: "Aboard", v: "Built for a couple, room for four" },
  { k: "Voyages", v: "A week to a full lunar cycle" },
  { k: "Home port", v: "Ashland, Oregon" },
];

export function ShipStory() {
  const g = gameById("ship");
  const offer = todayAt(g);
  return (
    <Chapter
      id="ship"
      piece="ship"
      side="left"
      width={1000}
      color="#235a59"
      eyebrow={g.where}
      title="The ReGen Ship"
      status={g.statusLabel}
      line="Rent a voyage and come plant with us."
    >
      <Shot src="/images/games/ship-crater-lake-day.webp" sm="/images/games/ship-crater-lake-day-sm.webp" smW={640} w={1280} h={960} sizes="(min-width: 1000px) 900px, 92vw" alt="The ReGen Ship parked above Crater Lake on a clear summer day" position="50% 97%" className="gm-wide" />
      <div className="gm-two">
        <div className="gm-text">
          <p>
            The ReGen Ship regenerates landscapes wherever it goes. She's a solar land yacht that carries seeds, spring water and
            compost across the Cascadia bioregion, where she does most of her voyaging.
          </p>
          <p>
            She's also the flagship of a fleet: regenerative pirates who roll onto land projects together, help raise the first
            gardens and structures, and leave a stronger village behind.
          </p>
          <div className="jr-actions">
            <ExtLink href={g.home} className="mpe-btn mpe-btn-gold">
              Board the ship
            </ExtLink>
            <ExtLink href="https://regencivics.earth/ship/quest" className="mpe-btn mpe-btn-ghost">
              The ReGen Ship Quest
            </ExtLink>
          </div>
          <p className="gm-note">
            {offer && <b>{offer} </b>}
            Weeks and prices are on her own page. Or read{" "}
            <a href="https://regencivics.earth/blog/the-regen-ship" target="_blank" rel="noopener noreferrer">
              the ship's story<span className="sr-only"> (opens in a new tab)</span>
            </a>
            .
          </p>
        </div>
        <div className="gm-papers">
          <h3 className="gm-label">Ship's papers</h3>
          <dl>
            {PAPERS.map((p) => (
              <div key={p.k}>
                <dt>{p.k}</dt>
                <dd>{p.v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      <h3 className="mpe-display gm-h3 gm-deck-title">On deck</h3>
      <ul className="gm-deck">
        {DECK.map(({ Icon, title, body }) => (
          <li key={title}>
            <Icon aria-hidden="true" />
            <h4 className="jr-h3">{title}</h4>
            <p>{body}</p>
          </li>
        ))}
      </ul>
      <figure className="gm-pan">
        <Shot src="/images/games/ship-panorama.webp" sm="/images/games/ship-panorama-sm.webp" smW={800} w={1280} h={366} sizes="(min-width: 1000px) 900px, 160vw" alt="The ReGen Ship on the road around Crater Lake under a blue sky" position="52% 50%" />
        <figcaption>Crater Lake, Oregon · July 2026</figcaption>
      </figure>
    </Chapter>
  );
}

/* ---------- ReGen Civics ---------- */

export function CivicsStory() {
  const g = gameById("regencivics");
  const [home, quest, ...more] = g.links;
  return (
    <Chapter id="regencivics" piece="regencivics" side="right" width={820} color="#43612f" eyebrow="The civic game board" title={g.name} status={g.statusLabel} line="The campaign I came back for.">
      <Plate className="gm-plate" src="/images/games/regencivics-board.webp" srcSet="/images/games/regencivics-board-sm.webp 640w, /images/games/regencivics-board.webp 1280w" sizes="(min-width: 860px) 720px, 92vw" alt={g.imageAlt ?? ""} width={1280} height={714} />
      <div className="gm-text">
        <p>Seasons, quests and a shared game board that helps land projects find their people, their money and their governance.</p>
        <LiveProjects className="gm-label gm-live" />
      </div>
      <div className="jr-actions">
        <ExtLink href={home.href} className="mpe-btn mpe-btn-gold">
          {home.label}
        </ExtLink>
        <ExtLink href={quest.href} className="mpe-btn mpe-btn-ghost">
          {quest.label}
        </ExtLink>
      </div>
      <p className="gm-links">
        {more.map((l) => (
          <ExtLink key={l.href} href={l.href}>
            {l.label}
          </ExtLink>
        ))}
      </p>
    </Chapter>
  );
}

/* ---------- Village OS ---------- */

export function EngineStory() {
  const g = gameById("village-os");
  const [code, about, map] = g.links;
  return (
    <Chapter id="village-os" piece="village-os" side="left" width={860} color="#6b4726" eyebrow="The engine underneath" title={g.name} status={g.statusLabel} line="Amora runs on it today.">
      <figure className="gm-screen">
        <Shot src="/images/games/village-os-living-map.webp" sm="/images/games/village-os-living-map-sm.webp" smW={800} w={1600} h={900} sizes="(min-width: 860px) 760px, 92vw" alt="The Living Map of Amora in Village OS: the village's districts drawn over satellite imagery of the land in Dominicalito" phone={{ src: "/images/games/village-os-living-map-crop.webp", w: 713, h: 535 }} />
        <figcaption>
          Amora's Living Map, running on Village OS.{" "}
          <a href={map.href} target="_blank" rel="noopener noreferrer">
            Open the map<span className="sr-only"> (opens in a new tab)</span>
          </a>{" "}
          (it asks your name and email first).
        </figcaption>
      </figure>
      <div className="gm-text">
        <p>
          Open source software for running a village: quests, visible gratitude, proposals and votes, a living map of the land, and
          a clear record of who holds which power and how to hand it back. The ReGen Ship's crew is setting up its own village on
          it. It's AGPL licensed, so any village can run its own.
        </p>
      </div>
      <div className="jr-actions">
        <ExtLink href={code.href} className="mpe-btn mpe-btn-gold">
          {code.label}
        </ExtLink>
        <ExtLink href={about.href} className="mpe-btn mpe-btn-ghost">
          {about.label}
        </ExtLink>
      </div>
    </Chapter>
  );
}

/* ---------- Space of Love, and the wedding rite inside it ---------- */

export function SpaceStory() {
  return (
    <Chapter id="wedding-rite" piece="space" side="right" width={1080} color={SPACE_COLOR} eyebrow="Private by default" title="Space of Love" line="An app to live in, with no score to win.">
      <div className="gm-land">
        <figure>
          <Link href="/games/wedding/sample/design" aria-label="Walk the sample land, drawn to scale">
            <img
              src="/images/space/sample-land.webp"
              srcSet="/images/space/sample-land-sm.webp 640w, /images/space/sample-land.webp 1280w"
              sizes="(min-width: 960px) 560px, 92vw"
              alt="A sample land from above: a living fence of trees in the shape of a heart, with a pond, a stream, orchards and garden beds inside"
              width={1280}
              height={1012}
              loading="lazy"
              decoding="async"
            />
          </Link>
          <figcaption className="jr-hand">a sample land, drawn to scale. walk in.</figcaption>
        </figure>
        <div className="gm-text">
          <p>
            Plan a wedding where everyone you love comes at dawn and plants your land with you, marry a land with the person you
            already love, or design a piece of land on your own.
          </p>
          <p>I built it from the books I love most.</p>
          <div className="jr-actions">
            <Link href="/space" className="mpe-btn mpe-btn-gold">
              Open Space of Love
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link href="/games/wedding/sample" className="mpe-btn mpe-btn-ghost">
              Walk through a sample
            </Link>
          </div>
        </div>
      </div>
    </Chapter>
  );
}

/* ---------- how I build a game ---------- */

const STEPS = [
  { title: "Find the purpose", body: "What is this village for? We start where each player's purpose meets what the land and the people need." },
  { title: "Design the economy", body: "What counts as a contribution, how it's recognized, and how money and value flow back to the land." },
  { title: "Set the governance", body: "Circles, roles, terms and proposals. Who holds which power, and exactly how to hand it back." },
  { title: "Weave the knowledge", body: "Every rule, role card, decision and lesson goes into a living knowledge base the whole village can read." },
  { title: "Play in seasons", body: "Moons and seasons give the game a rhythm. Everyone re-chooses their part. The game learns and gets better." },
];

export function BuildSteps() {
  return (
    <Chapter id="how" piece="book" side="center" width={1216} color="#2f5236" eyebrow="The rule book" title="How I build them" line="From a piece of land to a game that plays itself.">
      <ol className="gm-steps">
        {STEPS.map((s, i) => (
          <li key={s.title}>
            <span className="gm-num" aria-hidden="true">
              {i + 1}
            </span>
            <h3 className="jr-h3">{s.title}</h3>
            <p>{s.body}</p>
          </li>
        ))}
      </ol>
    </Chapter>
  );
}

/* ---------- the quest log: the years behind it ---------- */

const QUESTS = [
  { year: "2014", title: "The Heart Collaborative", body: "The first campaign. A holistic cooperative where the rules of every later game got their first playtest." },
  { year: "2017", title: "SEEDS", body: `A regenerative currency played by ${FACTS.seedsPeople} people around the world. Money redesigned to reward healing.` },
  { year: FACTS.hyphaStart, title: "Hypha", body: "Coordination tools for organizations that run without bosses: proposals, roles and consent." },
  { year: "2022", title: "The fatherhood quest", body: "Four years raising my children. I came back with more clarity than I left with." },
  { year: FACTS.civicsSeason2, title: "ReGen Civics and Village OS", body: `The first season of ReGen Civics was in ${FACTS.civicsSeason1}. In ${FACTS.civicsSeason2} I came back for the second, and for the open engine villages run on.` },
  { year: "Now", title: "Amora and the ReGen Ship", body: "A village in Costa Rica and a pirate fleet in Cascadia. The games I'm inside every day." },
];

export function QuestLog() {
  return (
    <JournalCard id="quest-log" side="left" width={900} eyebrow="Quest log" title={`${YEARS_OF_GAMES} years of games for Earth.`}>
      <ol className="gm-log">
        {QUESTS.map((q) => (
          <li key={q.title}>
            <span className="gm-year">{q.year}</span>
            <h3 className="jr-h3">{q.title}</h3>
            <p>{q.body}</p>
          </li>
        ))}
      </ol>
      <Link href="/journey" className="mpe-link mpe-link-solo">
        Read the full story
        <ArrowRight className="w-4 h-4" aria-hidden="true" />
      </Link>
    </JournalCard>
  );
}

/* ---------- your move: the last space on the board is empty ---------- */

export function YourMove() {
  return (
    <section className="gm-end" aria-labelledby="gm-end-title">
      <div>
        <Label>Your move</Label>
        <h2 id="gm-end-title" className="mpe-display jr-h2">
          Pull up a chair. <em>There's a role for you.</em>
        </h2>
        <p>
          Take a role in any of my games, or if you steward land and want a village economy that works, let's design your own. Tell
          me what you're playing for.
        </p>
        <div className="jr-actions">
          <Link href="/roles" className="mpe-btn gm-end-btn">
            Explore open roles
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
          <Link href="/work-with-me#village-title" className="mpe-btn gm-end-btn is-ghost">
            Design your village's Game with me
          </Link>
          <Link href="/contact" className="gm-end-link">
            or write to me
          </Link>
        </div>
      </div>
      <div className="gm-table" aria-hidden="true">
        {(["amora", "ship", "regencivics", "village-os", "space"] as const).map((n) => (
          <span key={n} className="gm-space">
            <Piece name={n} />
          </span>
        ))}
        <span className="gm-space is-yours">
          <Piece name="you" />
        </span>
        <p>this one's you</p>
      </div>
    </section>
  );
}
