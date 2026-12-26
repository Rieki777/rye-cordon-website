/*
 * The reader. One chapter at a time on one sheet of paper, over the painted
 * world, which takes the light of the chapter's hour: turning pages walks you
 * from dawn to a night with stars. A phone shows little of that land, so the
 * sky of the hour also stands in a small round window beside the chapter's time.
 * The chapter lives in the address (?p=3) and in a bookmark on this device.
 * Buttons, arrow keys and a swipe turn the page.
 * Rye's words are untouched. No em-dashes.
 */

import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type TouchEvent } from "react";
import { Link, useParams } from "wouter";
import { ArrowLeft, ArrowRight, Leaf, List, X } from "lucide-react";
import { JournalPage } from "@/components/journal/Journal";
import ReadingTrail from "@/components/journal/ReadingTrail";
import { onPaint, paint } from "@/components/living/paint";
import { getEdition, readingMinutes, TERMS, type BookEdition } from "@/data/books";
import { daypartForHour, DAYPARTS, type Daypart } from "@/hooks/useDaypart";
import { typeset } from "@/lib/blogHeadings";
import { bookSizes, bookSrcSet, chapterOf, minutesFor, PAUSE, readPlace, shortName, wordsIn, writePlace, type BookPlace } from "@/lib/bookImage";
import { at, HEADINGS, hoursOf, linesOf, paintingFor, runsOf, sayingIn } from "@/lib/bookPages";
import { focusNew } from "@/lib/focusNew";
import { metaFor } from "@shared/pageMeta";
import NotFound from "./NotFound";
import "@/styles/shelf.css";

/** the same answer for the picture on the page and the one fetched ahead, or the browser fetches it twice */
const SIZES = bookSizes(800);

/** a paragraph of the book, line by line, with its links: its typed quotes are set as a printer sets them */
function BookText({ text }: { text: string }) {
  return (
    <>
      {linesOf(typeset(text)).map(({ mark, words }, li) => {
        const parts = words.map((w, i) =>
          typeof w === "string" ? (
            w
          ) : (
            <a key={i} href={w.href} target="_blank" rel="noopener noreferrer">
              {w.text}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ),
        );
        if (mark) {
          return (
            <span key={li} className={`bk-item${mark === "•" ? " is-dot" : ""}`}>
              <span>{mark} </span>
              <span>{parts}</span>
            </span>
          );
        }
        return (
          <span key={li} className={li ? "bk-line" : undefined}>
            {parts}
          </span>
        );
      })}
    </>
  );
}

/** one run of paragraphs, as it stands on the page. opens: it is the first of its chapter */
function Run({ run, opens }: { run: string[]; opens: boolean }) {
  const [text] = run;
  if (text === PAUSE) return <hr className="fj-sprig" />;
  if (HEADINGS.has(text)) return <h2 className="bk-sub">{text}</h2>;
  const saying = sayingIn(text);
  if (saying) {
    return (
      <blockquote>
        <p>
          <BookText text={saying} />
        </p>
      </blockquote>
    );
  }
  if (run.length > 1) {
    // a speech that runs on for several paragraphs is set apart, so it's clear who is talking
    return (
      <blockquote className="bk-said">
        {run.map((p) => (
          <p key={p}>
            <BookText text={p} />
          </p>
        ))}
      </blockquote>
    );
  }
  return (
    <p className={opens ? "has-cap" : undefined}>
      <BookText text={text} />
    </p>
  );
}

/* ---------- the light of the hour ---------- */

/** the part of the day in words, for a story that tells it and names no hour */
const IN_WORDS: Record<Daypart, string> = { dawn: "dawn", morning: "morning", midday: "midday", golden: "late day", dusk: "dusk", night: "night" };

/**
 * Lays the hour over the painted world: one wash per part of the day, faded
 * from one to the next, and stars that belong to the painted sky and travel
 * with it. It hangs on the body, behind the page and over the painting, so the
 * paper and its words never change.
 */
function useHourLight(part: Daypart) {
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = document.createElement("div");
    el.className = "bk-hour";
    el.setAttribute("aria-hidden", "true");
    const wash = document.createElement("div");
    wash.className = "bk-wash";
    for (const p of DAYPARTS) wash.appendChild(document.createElement("i")).className = `is-${p}`;
    const stars = document.createElement("div");
    stars.className = "bk-stars";
    el.append(wash, stars);
    document.body.append(el);
    box.current = el;
    const travel = (offset: number, height: number) => {
      stars.style.height = `${Math.round(height * 0.055)}px`;
      stars.style.transform = `translate3d(0, ${-offset.toFixed(1)}px, 0)`;
    };
    travel(paint.offset, paint.height);
    const stop = onPaint(travel);
    void el.offsetHeight; // the first light fades in too
    return () => {
      stop();
      box.current = null;
      delete el.dataset.part;
      window.setTimeout(() => el.remove(), 1300);
    };
  }, []);
  useEffect(() => {
    if (box.current) box.current.dataset.part = part;
  }, [part]);
}

/**
 * Where the sun stands in the window, counted from its middle. In the book it
 * clears the mountains at 7:17 and its last sliver goes at 7:26, and so it does
 * here. The fire is lit under a full moon, which climbs from eight.
 */
function lightAt(hour: number) {
  const moon = hour >= 19.8;
  const way = Math.PI * (moon ? 0.2 + (hour - 20) * 0.16 : Math.min(1, Math.max(0, (hour - 7.16) / 12.35)));
  return { moon, x: -Math.cos(way) * 10, y: 12.5 - Math.max(0, Math.sin(way)) ** 0.4 * 20 };
}

/** The sky at this hour, through a round window. Turning a page moves its sun on from the hour you came from. */
function Sky({ hour, was, part }: { hour: number; was: number | null; part: Daypart }) {
  const now = lightAt(hour);
  const then = was === null ? null : lightAt(was);
  // from day into night (or back) the new light comes up from behind the hills
  const from = then && (then.moon === now.moon ? then : { x: now.x, y: 12.5 });
  const spot = { "--x": now.x.toFixed(1), "--y": now.y.toFixed(1), ...(from && { "--x0": from.x.toFixed(1), "--y0": from.y.toFixed(1) }) };
  return (
    <span className={`bk-sky is-${part}${from ? " is-moving" : ""}`} aria-hidden="true">
      <i style={spot as CSSProperties} />
    </span>
  );
}

/* ---------- the page in the address ---------- */

function pageInAddress(total: number) {
  const n = Number(new URLSearchParams(window.location.search).get("p"));
  return Number.isInteger(n) && n >= 1 && n <= total ? n - 1 : 0;
}

/** come from a marker in the village (?look=1): only visiting, so the bookmark stays where it is */
const justLooking = () => new URLSearchParams(window.location.search).has("look");

/** Send the chapter on: the phone's own share sheet, or the link on the clipboard. */
function Tools({ name }: { name: string }) {
  const [said, setSaid] = useState("");
  const send = async () => {
    const here = new URL(window.location.href);
    here.searchParams.delete("look");
    const url = here.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: name, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setSaid("Link copied");
    } catch (e) {
      // closing the share sheet is an answer, too
      if (!(e instanceof DOMException && e.name === "AbortError")) setSaid("Copy the link from the address bar");
    }
  };
  return (
    <p className="bk-tools">
      <button type="button" onClick={send}>
        Send this chapter to a friend
      </button>
      <button type="button" onClick={() => window.print()}>
        Print it
      </button>
      <span role="status">{said}</span>
    </p>
  );
}

/** After the last page: goodnight, the next book, and the doors into the real thing. */
function Goodnight({ slug }: { slug: string }) {
  const minutes = (of: string) => {
    const book = getEdition(of);
    return `${book ? readingMinutes(book) : 1}\u00a0minutes`;
  };
  const real = [
    { href: "/games", name: "See the games in play", note: "the villages and ships I'm playing" },
    { href: "/roles", name: "Explore open roles", note: "a seat at the table" },
    { href: "/work-with-me#village-title", name: "Design your village's Game with me", note: "how we'd work together" },
  ];
  const doors =
    slug === "neighborgood"
      ? [
          { href: "/book/long-table", name: "Read The Long Table at Ember Glen", note: `how this village decides together, ${minutes("long-table")}` },
          ...real,
          { href: "/book/neighborgood-illustrated", name: "Read it aloud to a child", note: `${minutes("neighborgood-illustrated")}, the same day told simply` },
        ]
      : slug === "long-table"
        ? [{ href: "/book/neighborgood", name: "Read A Day in the Life of a ReGen NeighborGood", note: `one full day in this village, ${minutes("neighborgood")}` }, ...real]
        : [...real, { href: "/book/neighborgood", name: "Read the complete edition", note: `the same day, all ${minutes("neighborgood")} of it` }];
  return (
    <section className="bk-night" aria-labelledby="bk-night-title">
      <figure>
        <img
          src={at("v1-15-wolf-howl-night")}
          srcSet={bookSrcSet(at("v1-15-wolf-howl-night"))}
          sizes={bookSizes(860)}
          width={2816}
          height={1536}
          loading="lazy"
          decoding="async"
          alt=""
        />
      </figure>
      <div className="bk-night-words">
        <h2 id="bk-night-title" className="mpe-display jr-h2">
          Goodnight, <em>neighbor.</em>
        </h2>
        <p>Thank you for spending the day here. I'm helping build places like this now, and the door is open.</p>
        <ul>
          {doors.map((d) => (
            <li key={d.href}>
              <Link href={d.href}>
                <span>
                  <b>{d.name}</b>
                  <small>{d.note}</small>
                </span>
                <ArrowRight className="w-5 h-5" aria-hidden="true" />
              </Link>
            </li>
          ))}
          <li>
            {/* the letters are in the footer, a thumb's length down: go there and put the cursor in the field */}
            <button type="button" onClick={() => document.querySelector<HTMLElement>("footer .letter input, footer .letter-said:not(:empty)")?.focus()}>
              <span>
                <b>Get my letters</b>
                <small>now and then, when I have something worth your time</small>
              </span>
              <ArrowRight className="w-5 h-5" aria-hidden="true" />
            </button>
          </li>
        </ul>
        <p className="bk-terms">{TERMS}</p>
        <Link href="/book" className="bk-night-back">
          Back to the shelf
        </Link>
      </div>
    </section>
  );
}

/* ---------- the reader ---------- */

function Reader({ edition }: { edition: BookEdition }) {
  const { slug, spreads } = edition;
  const total = spreads.length;
  /** the illustrated edition is a picture book: on a wide screen it opens as a spread */
  const picture = slug === "neighborgood-illustrated";
  const ids = useMemo(() => spreads.map((s) => s.id), [spreads]);
  const hours = useMemo(() => hoursOf(edition), [edition]);
  const parts = useMemo(() => hours.map(daypartForHour), [hours]);
  const chapters = useMemo(
    () =>
      spreads.map((s, i) => {
        const { name, clock } = chapterOf(s.title);
        // a chapter has its whole title on its own page, and its short name everywhere else
        return { id: s.id, title: name, name: shortName(name), clock: clock ?? (s.hour && IN_WORDS[parts[i]]), words: wordsIn(s.paragraphs) };
      }),
    [spreads, parts],
  );

  // which page, the one it was turned from (none: just opened, nothing slides), and whether the bookmark waits.
  // It waits on a visit from the village, and on the last page unless you read your way there.
  const [turn, setTurn] = useState<{ page: number; from: number | null; wait: boolean }>(() => {
    const first = pageInAddress(total);
    return { page: first, from: null, wait: justLooking() || first === total - 1 };
  });
  const [place, setPlace] = useState<BookPlace>(() => readPlace(slug, ids));
  const [peek, setPeek] = useState(false);
  const words = useRef<HTMLDivElement>(null);
  const contents = useRef<HTMLDialogElement>(null);
  const { page, from, wait } = turn;
  const spread = spreads[page];
  const chapter = chapters[page];
  const painting = paintingFor(spread);
  const last = page === total - 1;
  const markedAt = ids.indexOf(place.at ?? "");

  useHourLight(parts[page]);

  const show = (next: number) => {
    focusNew("[data-spread-title]");
    setTurn((t) => ({ page: next, from: t.page, wait: next === total - 1 && t.page !== next - 1 }));
  };
  const go = (next: number) => {
    if (next < 0 || next >= total || next === page) return;
    contents.current?.close();
    // turning past a chapter is having read it
    if (next === page + 1) setPlace((p) => (p.read.includes(ids[page]) ? p : { ...p, read: [...p.read, ids[page]] }));
    window.history.pushState(null, "", next ? `?p=${next + 1}` : window.location.pathname);
    show(next);
  };
  const latest = useRef({ go, show, page });
  latest.current = { go, show, page };

  // the bookmark: the first page leaves it where it was, turning to the last page takes it out (you've read the book)
  useEffect(() => {
    if (page === 0 || wait) return;
    setPlace((p) => (page === total - 1 ? { at: null, read: p.read.includes(ids[page]) ? p.read : [...p.read, ids[page]] } : { ...p, at: ids[page] }));
  }, [page, wait, total, ids]);
  useEffect(() => writePlace(slug, place), [slug, place]);

  // a new page starts at its top, before it is painted, so nothing jumps
  const opened = useRef(page);
  useLayoutEffect(() => {
    if (opened.current === page) return;
    opened.current = page;
    window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
    setPeek(false);
  }, [page]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      // never while someone is typing (the footer's email box) or using a shortcut
      const t = e.target instanceof HTMLElement ? e.target : null;
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (t && (t.isContentEditable || t.closest("input, textarea, select, header, footer, [role=dialog]"))) return;
      // nor behind something that lies over the page: contents, the menu, a film, the field guide, or the land with the pages put away
      if (document.querySelector('dialog[open], [aria-modal="true"], header button[aria-expanded="true"], .lg-chip[aria-expanded="true"], .lg-seeing, .lg-building')) return;
      if (e.key === "ArrowRight") latest.current.go(latest.current.page + 1);
      if (e.key === "ArrowLeft") latest.current.go(latest.current.page - 1);
    };
    // the browser's Back and Forward turn pages too
    const path = window.location.pathname;
    const onPop = () => {
      if (window.location.pathname !== path) return;
      const next = pageInAddress(total);
      if (next !== latest.current.page) latest.current.show(next);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("popstate", onPop);
    };
  }, [total]);

  // the reader bar looks in when you scroll back up, and leaves when you read on
  useEffect(() => {
    let raf = 0;
    let before = window.scrollY;
    const look = () => {
      raf = 0;
      const y = window.scrollY;
      if (y < 320 || y > before + 4) setPeek(false);
      else if (y < before - 4) setPeek(true);
      before = y;
    };
    const soon = () => {
      if (!raf) raf = requestAnimationFrame(look);
    };
    window.addEventListener("scroll", soon, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", soon);
    };
  }, []);

  // the next page has its picture ready before you turn; the one before is usually still at hand
  useEffect(() => {
    const p = page + 1 < spreads.length ? paintingFor(spreads[page + 1]) : null;
    if (!p) return;
    const t = window.setTimeout(() => {
      const img = new Image();
      img.fetchPriority = "low";
      img.sizes = SIZES;
      img.srcset = bookSrcSet(p.src) ?? "";
      img.src = p.src;
    }, 600);
    return () => window.clearTimeout(t);
  }, [page, spreads]);

  // in-app arrivals get the edition's own title (a direct load gets it from the server); a chapter puts its name first
  useEffect(() => {
    const title = metaFor(`/book/${slug}`, { bookEdition: getEdition }).title;
    document.title = page ? `${chapter.name} | ${edition.title}` : title;
  }, [slug, page, chapter.name, edition.title]);

  // a swipe turns the page when it is clearly sideways; a finger at the screen's edge is the phone's own Back,
  // and on a page someone has zoomed into, a finger only moves the page around
  const finger = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: TouchEvent) => {
    const t = e.touches[0];
    const edge = t.clientX < 24 || t.clientX > window.innerWidth - 24;
    const zoomed = (window.visualViewport?.scale ?? 1) > 1.05;
    finger.current = e.touches.length === 1 && !edge && !zoomed ? { x: t.clientX, y: t.clientY } : null;
  };
  const onTouchEnd = (e: TouchEvent) => {
    const down = finger.current;
    finger.current = null;
    if (!down || e.touches.length || window.getSelection()?.toString()) return;
    const dx = e.changedTouches[0].clientX - down.x;
    const dy = e.changedTouches[0].clientY - down.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 2) go(page + (dx < 0 ? 1 : -1));
  };

  const openContents = () => {
    contents.current?.showModal();
    contents.current?.querySelector<HTMLElement>("[aria-current]")?.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior });
  };

  const minutes = chapter.words > 150 ? minutesFor(chapter.words) : null;
  // the cover says which edition this is (and which volume, after the first), every other page where you are in it
  const when = (
    page
      ? [chapter.clock, minutes && `${minutes} min`, `${page + 1} of ${total}`]
      : [edition.volume !== "Volume I" && edition.volume, edition.subtitle, `${readingMinutes(edition)} min`]
  ).filter((w) => typeof w === "string");

  return (
    <JournalPage className={`bk-read${picture ? " is-picture" : ""}`}>
      <article
        key={spread.id}
        className={`ex-card bk-sheet${from === null ? "" : page > from ? " bk-on" : " bk-off"}`}
        aria-labelledby="bk-title"
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        onTouchCancel={() => (finger.current = null)}
      >
        <div className="bk-top">
          <Link href="/book">
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            The book
          </Link>
          <button type="button" onClick={openContents} aria-haspopup="dialog">
            <List className="w-4 h-4" aria-hidden="true" />
            Contents
          </button>
        </div>

        {page === 0 && markedAt > 0 && (
          <div className="bk-left">
            <p>
              You left off at <b>{chapters[markedAt].name}</b>
            </p>
            <div>
              <button type="button" className="mpe-btn mpe-btn-gold" onClick={() => go(markedAt)}>
                Keep reading
              </button>
              <button
                type="button"
                className="mpe-btn mpe-btn-ghost"
                onClick={() => {
                  setPlace({ at: null, read: [] });
                  document.getElementById("bk-title")?.focus({ preventScroll: true });
                }}
              >
                Start over
              </button>
            </div>
          </div>
        )}

        <div className={`bk-leaf${painting ? "" : " no-art"}`}>
          {painting && (
            <figure className={`bk-art${painting.detail ? " is-detail" : ""}`}>
              <img
                src={painting.src}
                srcSet={bookSrcSet(painting.src)}
                sizes={SIZES}
                width={2816}
                height={1536}
                alt={painting.alt}
                decoding="sync"
                fetchPriority="high"
                style={
                  painting.detail && {
                    transform: `scale(${painting.detail.zoom})`,
                    transformOrigin: `${painting.detail.x}% ${painting.detail.y}%`,
                  }
                }
              />
            </figure>
          )}
          <div className="bk-words">
            <p className="jr-eyebrow bk-when">
              <Sky hour={hours[page]} was={from === null ? null : hours[from]} part={parts[page]} />
              <span>
                {/* a line breaks after a dot, and between two dots only where the words are wider than the line */}
                {when.map((w, i) => (
                  <Fragment key={i}>
                    <span className={w.length < 25 ? "inline-block" : undefined}>
                      {w}
                      {i < when.length - 1 && " ·"}
                    </span>{" "}
                  </Fragment>
                ))}
              </span>
            </p>
            <h1 id="bk-title" data-spread-title="" tabIndex={-1} className="mpe-display bk-title">
              {chapter.title}
            </h1>
            <div className="fj-prose" ref={words}>
              {runsOf(spread.paragraphs).map((run, i) => (
                <Run key={i} run={run} opens={i === 0 && page > 0} />
              ))}
            </div>
            {page === 0 && (
              <p className="jr-hand bk-how">
                <span className="bk-how-touch">swipe to turn the page</span>
                <span className="bk-how-keys">the arrow keys turn the page too</span>
              </p>
            )}
          </div>
        </div>

        <nav className="bk-turn" aria-label="Turn the page">
          {page > 0 && (
            <button type="button" className="bk-prev" onClick={() => go(page - 1)} aria-label={`Back: ${chapters[page - 1].name}`}>
              <ArrowLeft className="w-5 h-5" aria-hidden="true" />
              <span>Back</span>
            </button>
          )}
          {last ? (
            <p className="bk-end">The end</p>
          ) : (
            <button type="button" className="bk-next" onClick={() => go(page + 1)}>
              <span>
                <small>{page ? "Next:" : "Begin:"}</small> <b>{chapters[page + 1].name}</b>
              </span>
              <ArrowRight className="w-5 h-5" aria-hidden="true" />
            </button>
          )}
        </nav>
        {page === 0 ? <p className="bk-terms">{TERMS}</p> : !picture && <Tools name={`${chapter.name}, from ${edition.title}`} />}
        {/* a printed chapter goes on without the site around it: it says where it's from, and what people may do with it */}
        <p className="bk-on-paper">
          From {edition.title}, by Rieki Cordon. {TERMS} multiplayer.earth/book/{slug}
        </p>
      </article>

      {last && <Goodnight slug={slug} />}

      {chapter.words > 300 && <ReadingTrail key={`trail-${spread.id}`} of={words} minutes={minutes ?? undefined} done={last ? "the end" : "end of the chapter"} />}

      <div className={`bk-bar${peek ? " is-in" : ""}`}>
        <Link href="/book">
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>The book</span>
        </Link>
        <p>{chapter.name}</p>
        <button type="button" onClick={openContents} aria-haspopup="dialog">
          <List className="w-4 h-4" aria-hidden="true" />
          <span>Contents</span>
        </button>
      </div>

      <dialog
        ref={contents}
        className="bk-contents"
        aria-labelledby="bk-contents-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        <div className="bk-contents-in">
          <div className="bk-contents-head">
            <h2 id="bk-contents-title" className="mpe-display">
              The day, hour by hour
            </h2>
            <button type="button" onClick={() => contents.current?.close()} aria-label="Close contents">
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
          <ol>
            {chapters.map((c, i) => (
              <li key={c.id} className={`is-${parts[i]}`}>
                <button type="button" onClick={() => (i === page ? contents.current?.close() : go(i))} aria-current={i === page ? "page" : undefined}>
                  <span className="bk-row-clock">{c.clock ?? ""}</span>
                  <span className="bk-row-name">{c.name}</span>
                  <span className="bk-row-read">
                    {place.read.includes(c.id) && <Leaf className="w-4 h-4" role="img" aria-label="read" />}
                  </span>
                  <span className="bk-row-min">{c.words > 150 ? `${minutesFor(c.words)} min` : ""}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      </dialog>
    </JournalPage>
  );
}

export default function BookReader() {
  const { slug = "" } = useParams<{ slug: string }>();
  const edition = getEdition(slug);

  useEffect(() => {
    if (edition?.status === "published") return;
    document.title = metaFor(edition ? `/book/${slug}` : "/__not-found__", { bookEdition: getEdition }).title;
  }, [edition, slug]);

  if (edition?.status === "published") return <Reader key={edition.slug} edition={edition} />;
  const way = { href: "/book", label: "Back to the book" };
  if (edition) {
    // "The Long Table" and "at Ember Glen"
    const [name, place] = edition.title.split(/ (?=at )/);
    return (
      <NotFound
        eyebrow={`${edition.volume} · Held back for now`}
        title={
          <>
            {name} {place && <span className="mpe-gold-text">{place}</span>}
          </>
        }
        line={edition.withheldNote ?? "This one isn't on the shelf yet."}
        way={way}
      />
    );
  }
  return (
    <NotFound
      eyebrow="Off the shelf · 404"
      title={
        <>
          That is not a book <span className="mpe-gold-text">here.</span>
        </>
      }
      line="The shelf has the ones you can read."
      way={way}
    />
  );
}
