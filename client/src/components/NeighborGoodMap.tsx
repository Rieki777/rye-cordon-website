/*
 * Ember Glen, to wander. The book's cover painting with a marker on seven
 * things you can see in it. A marker opens a note from the chapter it belongs
 * to, and the note opens the chapter. The note lies under the picture, so it
 * never hides the village; on a phone the picture is wider than the screen and
 * slides under your thumb. Tab, Enter and Escape work, and the note is read out.
 * Every note says only what the book says. Styles: styles/shelf.css.
 */

import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { ArrowRight, Castle, Grape, Home, PawPrint, Soup, Users, Waves } from "lucide-react";
import { getEdition } from "@/data/books";
import { bookSizes, bookSrcSet, chapterOf } from "@/lib/bookImage";

interface Spot {
  id: string;
  /** percent across and down the painting */
  x: number;
  y: number;
  icon: typeof Home;
  name: string;
  note: string;
  /** the chapter of the complete edition it comes from */
  chapter: string;
}

const BOOK = "neighborgood";
const VILLAGE = "/images/book/v1-cover-neighborgood.webp";

const SPOTS: Spot[] = [
  {
    id: "homes",
    x: 18,
    y: 41,
    icon: Home,
    name: "The homes",
    note: "Passively heated and cooled, with a greenhouse that shares its air with the bedroom. It's like breathing in a rainforest every night.",
    chapter: "spread-4",
  },
  {
    id: "forest",
    x: 35,
    y: 51,
    icon: Grape,
    name: "The food forest",
    note: "Apple trees woven with grapes and beans, a rainbow of color overhead. Reach up and pick yourself a bunch.",
    chapter: "spread-5",
  },
  {
    id: "pond",
    x: 10.5,
    y: 83,
    icon: Waves,
    name: "The pond",
    note: "A fresh spring river weaves through every homestead, and plants keep the water clean. You can drink it while you swim.",
    chapter: "spread-7",
  },
  {
    id: "tower",
    x: 62.5,
    y: 12,
    icon: Castle,
    name: "The stone tower",
    note: "It stands on a small hill. Climb it early, and you'll catch the first rays coming over the distant mountains.",
    chapter: "spread-6",
  },
  {
    id: "family",
    x: 60.5,
    y: 55,
    icon: Users,
    name: "The family",
    note: "A mother, a father and their little boy. You'll spend the day with them, and with the bear who grew up beside him.",
    chapter: "spread-8",
  },
  {
    id: "meal",
    x: 78,
    y: 44.5,
    icon: Soup,
    name: "The shared meal",
    note: "Everyone who comes brings a gift to share. About half of them pick it on the walk over.",
    chapter: "spread-13",
  },
  {
    id: "animals",
    x: 92.3,
    y: 66,
    icon: PawPrint,
    name: "The animals",
    note: "The walkways are planted with what the alpacas love most, so the paths get mowed by whoever stops for lunch.",
    chapter: "spread-11",
  },
];

/** where a note's chapter is in the book, and what it's called ("look" tells the reader you're only visiting, so your bookmark stays put) */
function chapterFor(id: string) {
  const spreads = getEdition(BOOK)?.spreads ?? [];
  const i = spreads.findIndex((s) => s.id === id);
  return i < 0 ? null : { href: `/book/${BOOK}?p=${i + 1}&look=1`, ...chapterOf(spreads[i].title) };
}

export default function NeighborGoodMap() {
  const [active, setActive] = useState<string | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const said = useRef<HTMLDivElement>(null);
  const at = SPOTS.findIndex((s) => s.id === active);
  const spot = at < 0 ? null : SPOTS[at];
  const next = SPOTS[(at + 1) % SPOTS.length];
  const chapter = spot && chapterFor(spot.chapter);

  // an opened marker comes to the middle of a phone's picture, and its note onto the screen if it's below the edge
  useEffect(() => {
    const el = frame.current;
    if (!spot || !el) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const behavior: ScrollBehavior = still ? "auto" : "smooth";
    if (el.scrollWidth > el.clientWidth) el.scrollTo({ left: (spot.x / 100) * el.scrollWidth - el.clientWidth / 2, behavior });
    said.current?.scrollIntoView({ block: "nearest", behavior });
  }, [spot]);

  return (
    <div
      className="bk-map"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !spot) return;
        // the note's own link goes away with it, so the keyboard returns to the marker
        frame.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
        setActive(null);
      }}
    >
      <div className="bk-map-frame" ref={frame}>
        <div className="bk-map-land">
          <img
            src={VILLAGE}
            srcSet={bookSrcSet(VILLAGE)}
            sizes={bookSizes(970)}
            width={2816}
            height={1536}
            loading="lazy"
            decoding="async"
            alt="Watercolor of the village at sunrise: homes with living roofs, a vine arbor, children swimming in a pond, a stone tower on the hill, and neighbors cooking together under one big roof"
          />
          <ul>
            {SPOTS.map((s) => {
              const Icon = s.icon;
              return (
                <li key={s.id} style={{ left: `${s.x}%`, top: `${s.y}%` }}>
                  <button type="button" className="bk-spot" aria-pressed={s.id === active} onClick={() => setActive(s.id === active ? null : s.id)}>
                    <span className="bk-spot-disc">
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span className="bk-spot-name">{s.name}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <div className="bk-map-note" ref={said}>
        <button type="button" className="mpe-btn mpe-btn-ghost" onClick={() => setActive(next.id)}>
          {spot ? "Wander on" : "Start at the homes"}
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
        <div aria-live="polite">
          {spot ? (
            <div key={spot.id} className="bk-map-words">
              <h3 className="jr-h3">{spot.name}</h3>
              <p>{spot.note}</p>
              {chapter && (
                <Link href={chapter.href} className="mpe-link mpe-link-solo">
                  Read “{chapter.name}”
                </Link>
              )}
            </div>
          ) : (
            <div className="bk-map-words">
              <h3 className="jr-h3">Where to first?</h3>
              <p>Pick a marker. Each one opens a note from the book, and the chapter it comes from.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
