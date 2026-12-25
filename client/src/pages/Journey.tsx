/*
 * Rye's story: a trail through the years. Seven chapters stand along it as
 * waypoints, the pins carry the year, and the compass walks through his decade
 * as you read. The words live in data/story.ts, so the server can print them
 * too. Rye's voice. No em-dashes.
 */

import { useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Link } from "wouter";
import { ArrowDown, ArrowRight, ArrowUpRight, Expand, Play } from "lucide-react";
import { TrailIndex, TrailMap, Waypoint } from "@/components/expedition/Trail";
import { Clearing, Eyebrow, JournalCard, JournalHead, JournalPage, Polaroid } from "@/components/journal/Journal";
import Lightbox from "@/components/Lightbox";
import YouTubeFacade from "@/components/YouTubeFacade";
import { CHAPTERS, KEEP_READING, SEEDS_ART, SEEDS_FILMS, SEEDS_FILMS_INTRO, STORY, STORY_END, type Chapter, type Paragraph, type StoryLink } from "@/data/story";
import { typeset } from "@/lib/blogHeadings";
import "@/styles/story.css";

/** where each chapter stands, and its pin's colour */
const PLACE: Record<string, { side: "left" | "right" | "center"; width: number; color: string; logo?: string }> = {
  awakening: { side: "left", width: 640, color: "#2c6464" },
  heart: { side: "right", width: 640, color: "#7a5230", logo: "/images/legacy/heart-logo-96.webp" },
  seeds: { side: "left", width: 1060, color: "#44702f", logo: "/images/legacy/seeds-icon-96.webp" },
  hypha: { side: "right", width: 660, color: "#7a5312", logo: "/images/legacy/hypha-icon-96.webp" },
  fatherhood: { side: "center", width: 540, color: "#5a4426" },
  return: { side: "left", width: 640, color: "#2f5236", logo: "/images/legacy/regencivics-logo-96.webp" },
  now: { side: "right", width: 740, color: "#7a5230" },
};

const STOPS = CHAPTERS.map((c) => ({ id: c.id, n: typeset(c.pin), name: c.title.split(":")[0] }));

const isOut = (href: string) => /^https?:/.test(href);

function Go({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return isOut(href) ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  ) : (
    <Link href={href} className={className}>
      {children}
    </Link>
  );
}

function Para({ words }: { words: Paragraph }) {
  if (typeof words === "string") return <p>{typeset(words)}</p>;
  return (
    <p>
      {words.map((w, i) =>
        typeof w === "string" ? (
          typeset(w)
        ) : (
          <Go key={i} href={w.href}>
            {typeset(w.text)}
          </Go>
        ),
      )}
    </p>
  );
}

function Doors({ links }: { links: StoryLink[] }) {
  if (!links.length) return null;
  return (
    <div className="sy-doors">
      {links.map((l) => (
        <Go key={l.href} href={l.href} className="mpe-link mpe-link-solo">
          {typeset(l.label)}
          {isOut(l.href) ? <ArrowUpRight className="w-4 h-4" aria-hidden="true" /> : <ArrowRight className="w-4 h-4" aria-hidden="true" />}
        </Go>
      ))}
    </div>
  );
}

/** what he wrote in those years, on this site */
function Then({ posts }: { posts: Chapter["posts"] }) {
  if (!posts.length) return null;
  return (
    <div className="sy-then">
      <h3 className="sy-label">From that time</h3>
      <ul>
        {posts.map((p) => (
          <li key={p.href}>
            <Link href={p.href}>
              <span className="sy-then-year">{p.later ? `${p.year}, looking back` : p.year}</span>
              <span className="sy-then-title">{typeset(p.title)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One chapter: its year standing in the open land, and its card on the trail. The chapters are the levels the end asks about. */
function Stop({ chapter: c, children }: { chapter: Chapter; children?: ReactNode }) {
  const level = CHAPTERS.indexOf(c) + 1;
  const { side, width, color, logo } = PLACE[c.id];
  return (
    <div className={`sy-stop sy-${c.id} sy-at-${side}`} style={{ ["--ex-w" as string]: `${width / 16}rem` }}>
      <p className="sy-year" aria-hidden="true">
        {c.yearNote && <small>{c.yearNote}</small>}
        {c.year}
      </p>
      <Waypoint id={c.id} n={typeset(c.pin)} color={color} side={side} width={width} label={`${c.period}: ${c.title}`}>
        <header className="sy-head">
          <div>
            <Eyebrow>
              <span>
                Level {level} · {c.era}
              </span>{" "}
              <span>{c.period}</span>
            </Eyebrow>
            <h2 className="mpe-display jr-h2">{c.title}</h2>
          </div>
          {logo && (
            <span className="sy-seal">
              <img src={logo} alt="" width={96} height={96} loading="lazy" decoding="async" />
            </span>
          )}
        </header>
        <div className="fj-prose sy-prose">
          {c.paragraphs.map((p, i) => (
            <Para key={i} words={p} />
          ))}
        </div>
        {(c.links.length > 0 || c.posts.length > 0) && (
          <div className="sy-side">
            <Doors links={c.links} />
            <Then posts={c.posts} />
          </div>
        )}
        {children}
      </Waypoint>
    </div>
  );
}

/** The SEEDS concept art: five taped prints. Each one opens the full-screen viewer. */
function Prints() {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div className="sy-prints">
      <h3 className="jr-h3">What we dreamed it would look like</h3>
      <ul>
        {SEEDS_ART.map((art, i) => (
          <li key={art.src}>
            <button
              type="button"
              className="sy-print"
              onClick={(e) => {
                // Safari doesn't focus a pressed button, and the viewer gives focus back to whatever had it
                e.currentTarget.focus({ preventScroll: true });
                setOpen(i);
              }}
              aria-label={`Open picture ${i + 1} of ${SEEDS_ART.length}. ${art.alt}`}
            >
              <img src={art.thumb} alt="" width={480} height={480} loading="lazy" decoding="async" />
              <Expand aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {open !== null && <Lightbox images={SEEDS_ART} initialIndex={open} onClose={() => setOpen(null)} label="SEEDS concept art" />}
    </div>
  );
}

/** Eight films, one player: pressing a title plays that film. Nothing is asked of YouTube's player until one is pressed. */
function Films() {
  const [cur, setCur] = useState(0);
  const screen = useRef<HTMLDivElement>(null);
  const film = SEEDS_FILMS[cur];
  const pick = (i: number) => {
    // the film's own play button has to be there before it can be pressed, and the browser wants both inside this one press
    flushSync(() => setCur(i));
    screen.current?.querySelector<HTMLButtonElement>("button.yt")?.click();
    // on a phone the screen can be out of sight above the list
    screen.current?.scrollIntoView({ block: "nearest" });
  };
  return (
    <div className="sy-films">
      <h3 className="jr-h3">Watch some of it</h3>
      <p className="sy-films-intro">{SEEDS_FILMS_INTRO}</p>
      <div className="sy-films-in">
        <div className="sy-screen" ref={screen}>
          <div className="jr-film-screen">
            {/* a new key per film, so the last one stops and this one shows its own picture */}
            <YouTubeFacade key={film.id} id={film.id} title={film.title} still={film.still} />
          </div>
          {/* the marked row shows which film is on: this says it */}
          <p className="sr-only" aria-live="polite">
            On the screen: {film.title}
          </p>
        </div>
        <ol className="sy-reel" aria-label="The eight films">
          {SEEDS_FILMS.map((f, i) => (
            <li key={f.id}>
              <button type="button" aria-current={i === cur ? "true" : undefined} onClick={() => pick(i)}>
                <Play aria-hidden="true" />
                <span>
                  {f.title}
                  {f.note && <small>{f.note}</small>}
                </span>
                <span className="sy-min">{f.minutes} min</span>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

/** Where he is now, in two taped photos. */
function NowPhotos() {
  return (
    <div className="sy-photos">
      <Polaroid
        src="/images/games/amora-sunset-2.webp"
        srcSet="/images/games/amora-sunset-2-sm.webp 480w, /images/games/amora-sunset-2.webp 800w"
        sizes="(min-width: 860px) 250px, (min-width: 640px) 34vw, 42vw"
        width={800}
        height={1000}
        tilt={-2}
        alt="A child on a parent's shoulders under a pink sunset sky at Amora"
      />
      <Polaroid
        src="/images/games/ship-crater-lake-day.webp"
        srcSet="/images/games/ship-crater-lake-day-sm.webp 640w, /images/games/ship-crater-lake-day.webp 1280w"
        sizes="(min-width: 860px) 420px, (min-width: 640px) 56vw, 62vw"
        width={1280}
        height={960}
        tilt={1.6}
        alt="The ReGen Ship parked above Crater Lake on a clear summer day"
      />
    </div>
  );
}

const EXTRAS: Record<string, ReactNode> = {
  seeds: (
    <>
      <Prints />
      <Films />
    </>
  ),
  now: <NowPhotos />,
};

export default function Journey() {
  return (
    <JournalPage className="sy">
      <TrailMap>
        <JournalHead
          className="sy-title"
          eyebrow={
            <>
              <span>{STORY.span[0]}</span> <span>{STORY.span[1]}</span>
            </>
          }
          title={
            <>
              {STORY.title[0]} <span className="mpe-gold-text">{STORY.title[1]}</span>
            </>
          }
          lede={typeset(STORY.lede)}
          actions={
            <>
              <a href="#awakening" className="mpe-btn mpe-btn-gold">
                Start in 2014
                <ArrowDown className="w-4 h-4" aria-hidden="true" />
              </a>
              <Link href="/games" className="mpe-btn mpe-btn-ghost">
                See the games I play now
              </Link>
            </>
          }
          art={
            <figure className="sy-face">
              <span>
                <img src="/images/rye-portrait.webp" alt="Rye Cordon, with long hair and a short beard, looking straight at you" width={480} height={893} fetchPriority="high" decoding="async" />
              </span>
              <figcaption className="jr-hand">still playing</figcaption>
            </figure>
          }
        >
          <p>{typeset(STORY.intro)}</p>
          <span className="sy-start" data-pin="center" aria-hidden="true" />
        </JournalHead>

        {CHAPTERS.slice(0, 3).map((c) => (
          <Stop key={c.id} chapter={c}>
            {EXTRAS[c.id]}
          </Stop>
        ))}
        <Clearing />
        {CHAPTERS.slice(3).map((c) => (
          <Stop key={c.id} chapter={c}>
            {EXTRAS[c.id]}
          </Stop>
        ))}

        <section className="sy-end" aria-labelledby="sy-end-title">
          <span className="sy-end-pin" data-pin="center" aria-hidden="true" />
          <p className="jr-eyebrow">Your turn</p>
          <h2 id="sy-end-title" className="mpe-display jr-h2">
            {STORY_END.title[0]} <em>{STORY_END.title[1]}</em>
          </h2>
          <p className="sy-end-line">{STORY_END.line}</p>
          <div className="jr-actions">
            <Link href="/contact" className="mpe-btn sy-end-btn">
              Write to me
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link href="/work-with-me" className="mpe-btn sy-end-btn is-line">
              Work with me
            </Link>
          </div>
        </section>
      </TrailMap>

      <JournalCard width={980} title="Keep reading" className="sy-keep">
        <ul>
          {KEEP_READING.map((k) => (
            <li key={k.href}>
              <Link href={k.href}>
                <img src={k.image} alt="" width={k.width} height={k.height} loading="lazy" decoding="async" />
                <span>
                  <strong className="jr-h3">{k.title}</strong>
                  <span>{k.line}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </JournalCard>
      {/* the years, on the edge of a wide screen */}
      <TrailIndex stops={STOPS} />
    </JournalPage>
  );
}
