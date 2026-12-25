/*
 * The toolkit: a field kit to rummage in. One place to start, then a cabinet
 * with a drawer per shelf and an index card per guide. Each card says what it
 * is, how big it is and who wrote it. The words live in data/toolkit.ts, where a
 * new guide is one entry.
 * Rye's voice. No em-dashes.
 */

import { useRef, type CSSProperties } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { ArrowDown, ArrowRight, ArrowUpRight, Download } from "lucide-react";
import { Clearing, JournalCard, JournalHead, JournalPage, Plate, Polaroid } from "@/components/journal/Journal";
import { PLANT_SHEET, PLANTS } from "@/components/living/forest";
import Words from "@/components/journal/Words";
import { BLUEPRINT, CARDS, isFile, PDF, SHELVES, TOOLKIT, type Card, type ShelfId } from "@/data/toolkit";
import { bookSizes, bookSrcSet } from "@/lib/bookImage";
/* the painted plants on the cards: their sheet is named here, and the planting layer that also brings it arrives later */
import "@/styles/living.css";
import "@/styles/toolkit.css";

/** the Blueprint is No. 01, on its own card at the top; the cabinet counts on from there */
const specimen = (n: number) => `No. ${String(n).padStart(2, "0")}`;
const numberOf = (card: Card) => specimen(CARDS.indexOf(card) + 2);
const on = (shelf: ShelfId) => CARDS.filter((c) => c.shelf === shelf);

/** One plant from the food forest, pressed flat onto the paper (its sheet is loaded for planting anyway). The stylesheet can press it smaller with --k. */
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
        backgroundSize: `${px(PLANT_SHEET.w)} ${px(PLANT_SHEET.h)}`,
        backgroundPosition: `${px(-x)} ${px(-y)}`,
      }}
    />
  );
}

function IndexCard({ card, tab }: { card: Card; tab: number }) {
  const shelf = SHELVES.find((s) => s.id === card.shelf);
  // a file of ours is saved, under the name the server gives it; anything else is a page, here or on another site
  const file = isFile(card.href);
  const here = !file && card.href.startsWith("/");
  const Icon = file ? Download : ArrowUpRight;
  return (
    <li id={card.id} className="tk-card" style={{ ["--c" as string]: shelf?.color, ["--tab" as string]: tab } as CSSProperties}>
      <span className="tk-tab">{card.kind}</span>
      <p className="tk-line">
        <span>{numberOf(card)}</span>
        <span>{card.size}</span>
      </p>
      <div className="tk-face">
        <Pressed id={card.plant} w={86} h={96} />
        <h4 className="jr-h3">{card.title}</h4>
        <p className="tk-about">
          <Words link="tk-inline">{card.about}</Words>
        </p>
      </div>
      <div className="tk-do">
        {here ? (
          <Link href={card.href} className="mpe-btn mpe-btn-ghost">
            {card.action}
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        ) : (
          <a
            href={card.href}
            target="_blank"
            rel="noopener noreferrer"
            download={file || undefined}
            className="mpe-btn mpe-btn-ghost"
            aria-label={`${card.action}: ${card.title}${file ? "" : ", opens in a new tab"}`}
          >
            {card.action}
            <Icon className="w-4 h-4" aria-hidden="true" />
          </a>
        )}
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
            {TOOLKIT.title[0]} <span className="mpe-gold-text">{TOOLKIT.title[1]}</span>
          </>
        }
        lede={TOOLKIT.lede}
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
          <ul className="tk-fan" aria-label="The four drawers">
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
        <p>{TOOLKIT.intro}</p>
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
          <h2 className="mpe-display jr-h2">{BLUEPRINT.title}</h2>
          <p className="tk-about">{BLUEPRINT.about}</p>
          <div className="tk-do">
            {/* the page first: it reads well on a phone, and the PDF is a click away from both */}
            <Link href="/blog/neighbourgood-blueprint" className="mpe-btn mpe-btn-gold">
              Read the short version
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <div>
              <a href={`${PDF}/${BLUEPRINT.file}.pdf`} target="_blank" rel="noopener noreferrer" download className="mpe-link mpe-link-solo">
                Download the whole Blueprint
                <Download className="w-4 h-4" aria-hidden="true" />
              </a>
              <p className="tk-size">{BLUEPRINT.size}</p>
            </div>
          </div>
        </div>
      </JournalCard>

      <section id="cabinet" ref={cabinet} className="tk-cabinet scroll-mt-4" aria-labelledby="cabinet-title">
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
            {count === 1 ? "1 card" : `${count} cards`}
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
