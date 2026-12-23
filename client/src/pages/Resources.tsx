/*
 * The toolkit: a field kit to rummage in. One place to start, then a cabinet
 * with a drawer per shelf and an index card per guide. Each card says what it
 * is, how big it is and who wrote it. A new guide is one entry in CARDS.
 * Rye's voice. No em-dashes.
 */

import { useRef, type CSSProperties, type ReactNode } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { ArrowDown, ArrowRight, ArrowUpRight, Download } from "lucide-react";
import { Clearing, JournalCard, JournalHead, JournalPage, Plate, Polaroid } from "@/components/journal/Journal";
import { PLANTS } from "@/components/living/forest";
import { FACTS } from "@/data/facts";
import { bookSizes, bookSrcSet } from "@/lib/bookImage";
/* the painted plants on the cards: their sheet is named here, and the planting layer that also brings it arrives later */
import "@/styles/living.css";
import "@/styles/toolkit.css";

type ShelfId = "economies" | "health" | "how-i-work";

/** the drawers, in order. The id is what the address says: /resources?shelf=health */
const SHELVES: Array<{ id: ShelfId; name: string; color: string; plant: string; note: string }> = [
  {
    id: "economies",
    name: "Village economies",
    color: "#2f5236",
    plant: "cacao",
    note: "How people who share a village can share its money, roles and decisions too.",
  },
  {
    id: "health",
    name: "Health",
    color: "#2c6464",
    plant: "tulsi",
    note: "I'm a coach, not a doctor. Nothing in this drawer is medical advice, so keep your own doctor in the loop.",
  },
  {
    id: "how-i-work",
    name: "How I work",
    color: "#7a5230",
    plant: "hibiscus",
    note: "How I make a choice when there's too much to know.",
  },
];

type Card = {
  shelf: ShelfId;
  title: string;
  /** what it is, on the card's coloured tab */
  kind: string;
  /** how big, which version, or where it lives: typed beside the number */
  size: string;
  /** the plant pressed onto the card, by its id in the food forest */
  plant: string;
  about: ReactNode;
  action: string;
  href: string;
  /** a file of ours: what it is called once it is saved */
  saveAs?: string;
  /** another way into it, here or on another site */
  also?: { href: string; label: string };
};

const PDF = "/storage/multiplayer/legacy";

const CARDS: Card[] = [
  {
    shelf: "economies",
    title: "The SEEDS Guide",
    kind: "Web guide",
    size: "V0.8.5",
    plant: "clover",
    about: "How we designed money to flow toward regeneration. I wrote it with feedback from hundreds of community members. Start here for the economics.",
    action: "Read the guide",
    href: "https://explore.joinseeds.earth/1.-seeds-foundations-start-here/2.-the-seeds-guide/",
  },
  {
    shelf: "economies",
    title: "The SEEDS Constitution",
    kind: "PDF",
    size: "V1.0 · 3.5 MB",
    plant: "grape",
    about: "The agreements SEEDS citizens ratified by vote in July 2021. I led the drafting, with hundreds of citizens weighing in. Useful if you're writing your own.",
    action: "Read the constitution",
    href: "https://joinseeds.earth/pdf/Official_SEEDS_Constitution_V_1_July_10_2021.pdf",
    also: {
      href: "https://explore.joinseeds.earth/1.-seeds-foundations-start-here/watch-the-constitution-come-to-life/co-creation-process",
      label: "See how it was written",
    },
  },
  {
    shelf: "economies",
    title: "The Hypha Handbook",
    kind: "Google Doc",
    size: "V0.3",
    plant: "oyster",
    about: "How we ran Hypha day to day: proposals, roles, pay and decisions, with no bosses. Borrow whatever helps.",
    action: "Read the handbook",
    href: "https://docs.google.com/document/d/1hFJPe1N0yyntJ9g-iQFvhtf9j2pDsxmmG-ufxqnAt5g/edit?usp=sharing",
  },
  {
    shelf: "economies",
    title: "ReGen Civics",
    kind: "Civic game board",
    size: "regencivics.earth",
    plant: "passionfruit",
    about: "Land projects design their village economies here and play them for real, with seasons, quests and a shared board. It's the campaign I came back for.",
    action: "Visit the board",
    href: "https://regencivics.earth",
  },
  {
    shelf: "health",
    title: "Operation Life Hack",
    kind: "PDF",
    size: "12 pages · 1.3 MB",
    plant: "comfrey",
    about: (
      <>
        The year I take my coaching clients through: whole foods, fasting, breath and daily habits. For how it works today, see{" "}
        <Link href="/work-with-me#seeker" className="tk-inline">
          Work with me
        </Link>
        .
      </>
    ),
    action: "Download the PDF",
    href: `${PDF}/tJDipmbuNVGCXHdm.pdf`,
    saveAs: "operation-life-hack.pdf",
  },
  {
    shelf: "health",
    title: "Getting Started with the Terrain Model Diet",
    kind: "PDF",
    size: "9 pages · 0.3 MB",
    plant: "papaya",
    about: (
      <>
        Written by Lauren Whiteman of{" "}
        <a href="https://www.therawkey.com/" target="_blank" rel="noopener noreferrer" className="tk-inline">
          The Raw Key
        </a>
        . A first introduction to the terrain model and natural hygiene: how food, rest and the way you live set your body up to heal.
      </>
    ),
    action: "Download the PDF",
    href: `${PDF}/KGuZbIegxKFTRAhi.pdf`,
    saveAs: "terrain-model-diet-lauren-whiteman.pdf",
  },
  {
    shelf: "how-i-work",
    title: "Lead with Heart, Manage with Mind, Know with Gut",
    kind: "PDF",
    size: "3 pages · 0.2 MB",
    plant: "strawberry",
    about: "Three centers for making sense of the world: heart, mind and gut, and how I use each one to decide. For the days when you feel lost.",
    action: "Download the PDF",
    href: `${PDF}/ahfdIElWoYHzPtyh.pdf`,
    saveAs: "lead-with-heart.pdf",
    also: { href: "/blog/lead-with-heart", label: "Read my first essay on it" },
  },
];

/** the Blueprint is No. 01, on its own card at the top; the cabinet counts on from there */
const specimen = (n: number) => `No. ${String(n).padStart(2, "0")}`;
const numberOf = (card: Card) => specimen(CARDS.indexOf(card) + 2);
const on = (shelf: ShelfId) => CARDS.filter((c) => c.shelf === shelf);

/** the size of the food forest's sheet; the site has already loaded it for planting, so a pressed plant costs nothing */
const SHEET = { w: 1024, h: 1668 };

/** One plant from the food forest, pressed flat onto the paper. The stylesheet can press it smaller with --k. */
function Pressed({ id, w, h }: { id: string; w: number; h: number }) {
  const plant = PLANTS.find((p) => p.id === id);
  if (!plant) return null;
  const [x, y, rw, rh] = plant.rect;
  const s = Math.min(w / rw, h / rh);
  const px = (n: number) => `calc(${(n * s).toFixed(2)}px * var(--k, 1))`;
  return (
    <span
      className="tk-pressed lg-art lg-art-plants"
      aria-hidden="true"
      style={{
        width: px(rw),
        height: px(rh),
        backgroundSize: `${px(SHEET.w)} ${px(SHEET.h)}`,
        backgroundPosition: `${px(-x)} ${px(-y)}`,
      }}
    />
  );
}

function IndexCard({ card, tab }: { card: Card; tab: number }) {
  const shelf = SHELVES.find((s) => s.id === card.shelf);
  const Icon = card.saveAs ? Download : ArrowUpRight;
  return (
    <li className="tk-card" style={{ ["--c" as string]: shelf?.color, ["--tab" as string]: tab } as CSSProperties}>
      <span className="tk-tab">{card.kind}</span>
      <p className="tk-line">
        <span>{numberOf(card)}</span>
        <span>{card.size}</span>
      </p>
      <div className="tk-face">
        <Pressed id={card.plant} w={86} h={96} />
        <h4 className="jr-h3">{card.title}</h4>
        <p className="tk-about">{card.about}</p>
      </div>
      <div className="tk-do">
        <a
          href={card.href}
          target="_blank"
          rel="noopener noreferrer"
          download={card.saveAs}
          className="mpe-btn mpe-btn-ghost"
          aria-label={`${card.action}: ${card.title}${card.saveAs ? "" : ", opens in a new tab"}`}
        >
          {card.action}
          <Icon className="w-4 h-4" aria-hidden="true" />
        </a>
        {card.also &&
          (card.also.href.startsWith("http") ? (
            <a href={card.also.href} target="_blank" rel="noopener noreferrer" className="mpe-link mpe-link-solo">
              {card.also.label}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : (
            <Link href={card.also.href} className="mpe-link mpe-link-solo">
              {card.also.label}
            </Link>
          ))}
      </div>
    </li>
  );
}

export default function Resources() {
  const [, go] = useLocation();
  const asked = new URLSearchParams(useSearch()).get("shelf");
  const open = SHELVES.find((s) => s.id === asked)?.id ?? null;
  const cabinet = useRef<HTMLElement>(null);
  const shown = SHELVES.filter((s) => !open || s.id === open);
  const count = open ? on(open).length : CARDS.length;

  // the drawer lives in the address, so a link to one shelf works and Back finds it as it was left
  const pull = (id: ShelfId | null) => go(id ? `/resources?shelf=${id}` : "/resources", { replace: true });
  const pullFromAbove = (id: ShelfId) => {
    pull(id);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    cabinet.current?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
    // the keyboard comes along: the next Tab is in the drawer that just opened
    requestAnimationFrame(() => document.getElementById(`shelf-${id}`)?.focus({ preventScroll: true }));
  };

  return (
    <JournalPage className="tk">
      <JournalHead
        className="tk-head"
        eyebrow="Toolkit · take what helps"
        title={
          <>
            Game manuals and <span className="mpe-gold-text">blueprints.</span>
          </>
        }
        lede="Guides, frameworks and handbooks from a decade of designing Games for Earth."
        actions={
          <>
            <a href="#start" className="mpe-btn mpe-btn-gold">
              Start with the Blueprint
              <ArrowDown className="w-4 h-4" aria-hidden="true" />
            </a>
            <a href="#cabinet" className="mpe-btn mpe-btn-ghost">
              Open the cabinet
            </a>
          </>
        }
        art={
          <ul className="tk-fan" aria-label="The three drawers">
            {SHELVES.map((s) => (
              <li key={s.id} style={{ ["--c" as string]: s.color } as CSSProperties}>
                <button type="button" onClick={() => pullFromAbove(s.id)} aria-label={`Open the drawer: ${s.name}`}>
                  <span className="tk-fan-name">{s.name}</span>
                  <Pressed id={s.plant} w={132} h={168} />
                </button>
              </li>
            ))}
          </ul>
        }
      >
        <p>Everything here is free. I'd start with the one that started it all.</p>
      </JournalHead>

      <JournalCard id="start" side="left" width={1060} className="tk-start">
        <Polaroid
          src="/images/covers/owvbnOxfSkHvULCu-960.webp"
          srcSet="/images/covers/owvbnOxfSkHvULCu-480.webp 480w, /images/covers/owvbnOxfSkHvULCu-960.webp 960w"
          sizes="(min-width: 860px) 470px, 88vw"
          width={960}
          height={536}
          tilt={-1.6}
          alt="Watercolor of a village from above: round homes with living roofs and gardens, circled around a shared fire"
          caption="this is where it all started"
        />
        <div>
          <p className="jr-eyebrow">Start here · {specimen(1)}</p>
          <h2 className="mpe-display jr-h2">Our NeighbourGood: A Blueprint</h2>
          <p className="tk-about">
            My original blueprint for co-creating societies designed for the 21st century and beyond, first published in {FACTS.blueprintYear}. It
            became the foundation for everything I've built since.
          </p>
          <p className="tk-size">PDF · 24 pages · 3.4 MB</p>
          <div className="tk-do">
            <a
              href={`${PDF}/RkIIOGRbRQxLbRuC.pdf`}
              target="_blank"
              rel="noopener noreferrer"
              download="our-neighbourgood-blueprint.pdf"
              className="mpe-btn mpe-btn-gold"
            >
              Download the Blueprint
              <Download className="w-4 h-4" aria-hidden="true" />
            </a>
            <Link href="/blog/neighbourgood-blueprint" className="mpe-link mpe-link-solo">
              Read the short version here
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </JournalCard>

      <section id="cabinet" ref={cabinet} className="tk-cabinet scroll-mt-28" aria-labelledby="cabinet-title">
        <div className="ex-card tk-top">
          <h2 id="cabinet-title" className="mpe-display jr-h2">
            Open a <em>drawer.</em>
          </h2>
          <div className="tk-filter" role="group" aria-label="Show one drawer">
            <button type="button" aria-pressed={!open} onClick={() => pull(null)}>
              All <span>{CARDS.length}</span>
            </button>
            {SHELVES.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={open === s.id}
                onClick={() => pull(s.id)}
                style={{ ["--c" as string]: s.color } as CSSProperties}
              >
                <i aria-hidden="true" />
                {s.name} <span>{on(s.id).length}</span>
              </button>
            ))}
          </div>
          <p className="sr-only" role="status">
            {count === 1 ? "1 guide" : `${count} guides`}
          </p>
        </div>

        {shown.map((s) => (
          <section key={s.id} className="tk-shelf" aria-labelledby={`shelf-${s.id}`}>
            <div className="tk-drawer">
              <div className="tk-label">
                <h3 id={`shelf-${s.id}`} tabIndex={-1} className="mpe-display">
                  {s.name}
                </h3>
                <p>{s.note}</p>
              </div>
              <span className="tk-pull" aria-hidden="true" />
            </div>
            <ul className="tk-cards">
              {on(s.id).map((c, i) => (
                <IndexCard key={c.title} card={c} tab={i % 3} />
              ))}
            </ul>
          </section>
        ))}
      </section>

      <Clearing />

      <JournalCard side="right" width={1040} className="tk-book">
        <div>
          <p className="jr-eyebrow">The free book</p>
          <h2 className="mpe-display jr-h2">
            Rather have <em>a story?</em>
          </h2>
          <p className="tk-about">
            Spend one day inside a neighborhood designed for life. Sunrise garden walks, a school that looks like a forest, a market that runs on
            gratitude, a fire ceremony under the stars.
          </p>
          <div className="tk-do">
            <Link href="/book" className="mpe-btn mpe-btn-gold">
              Read the book free
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
        <Plate
          src="/images/book/v1-cover-neighborgood-w1280.webp"
          srcSet={bookSrcSet("/images/book/v1-cover-neighborgood.webp")}
          sizes={bookSizes(500)}
          width={2816}
          height={1536}
          alt="Watercolor of a village at sunrise: a stone tower, homes with living roofs, neighbors swimming in a pond and sharing a meal under a big open roof"
        />
      </JournalCard>
    </JournalPage>
  );
}
