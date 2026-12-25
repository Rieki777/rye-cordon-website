/*
 * Media: everything Rye publishes, one piece to a screen. A stage talk leads,
 * then films and writings, newest first. On a wide screen it is a screening
 * room: the film at its own shape, what comes next beside it, and the lights
 * go down over the painting when you press play.
 * No player loads until a film is asked for. On a phone, one also starts (without
 * sound) for someone who has already touched the page and stays on it.
 * The piece on screen and the filter live in the address, so Back lands on the
 * same card. New films arrive through /api/reel. Rye's voice. No em-dashes.
 */

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { ArrowDown, ArrowRight, ArrowUp, ArrowUpRight, ChevronDown, ChevronUp, FileText, Play, Share2 } from "lucide-react";
import { Plate, Polaroid } from "@/components/journal/Journal";
import { bigStill, isVideo, PINNED, smallThumb, useReel, when, type ReelEntry } from "@/components/reel/useReel";
import { cover } from "@/data/covers";
import { openedHere } from "@/hooks/useScrollMemory";
import { LITE, SLOW } from "@/lib/lite";
import "@/styles/reel.css";

type Filter = "all" | "video" | "writing";
const FILTERS: Array<[Filter, string]> = [
  ["all", "All"],
  ["video", "Videos"],
  ["writing", "Writings"],
];

/** the closing card's place in the address */
const END = "end";
/** a very small window (a page at 400% zoom): the cards are laid out down the page, with nothing to snap to */
const LAID_OUT = "(max-width: 559px) and (max-height: 519px)";

const matches = (q: string) => typeof window !== "undefined" && !!window.matchMedia?.(q).matches;
/** where a film may start by itself: under a thumb, never at a desk (a player there swallows the wheel), nor for anyone who asked for less */
const mayStartAlone = () => matches("(pointer: coarse)") && !LITE && !SLOW && !matches("(prefers-reduced-motion: reduce)");

/** the platform's name as its owner writes it ("youtube" is how the feed spells it) */
const platformName = (p?: string) => (!p || p.toLowerCase() === "youtube" ? "YouTube" : p.charAt(0).toUpperCase() + p.slice(1));
const kindOf = (e: ReelEntry) => (e.kind === "short" ? "Short" : isVideo(e) ? "Video" : e.kind === "post" ? "Post" : "Writing");
/** a name that runs on is set smaller where the room is short, and one that never ends (some of YouTube's) everywhere, so the caption and the buttons keep their place */
const titleClass = (e: ReelEntry) => `reel-title${e.title.length > 64 ? " is-long" : ""}${e.title.length > 84 ? " is-longer" : ""}`;
const lengthOf = (e: ReelEntry) => (e.minutes ? `${e.minutes} min${isVideo(e) ? "" : " read"}` : "");

/** where a piece has no picture of its own: the desk from the first page of the book */
const DESK = "/images/book/v1-01-prelude.webp";
/** the book's paintings have torn white paper around them, which stays outside the frame */
const torn = (src?: string) => (src?.startsWith("/images/book/") ? "is-torn" : undefined);
/** YouTube answers for a picture it doesn't have with a grey stand-in 120 px wide, which loads all the same */
const isStandIn = (img: HTMLImageElement) => img.naturalWidth <= 120;

/** what the address asks for when the page opens */
function asked(): { show: Filter; item: string } {
  if (typeof window === "undefined") return { show: "all", item: "" };
  const q = new URLSearchParams(window.location.search);
  const show = q.get("show") ?? "";
  return { show: /^video/.test(show) ? "video" : /^writing/.test(show) ? "writing" : "all", item: q.get("item") ?? "" };
}

/** the same piece under either of its names: the Studio gives a film its own id, a link may still carry YouTube's */
const isPiece = (e: ReelEntry, id: string) => e.id === id || (!!e.youtubeId && id === `yt:${e.youtubeId}`);

/* ---------- has anyone touched the page yet ---------- */

// A film may start by itself (without sound) only for someone who has already
// tapped, typed or scrolled here, so a glance never loads a player.
const TOUCHES = ["pointerdown", "keydown", "wheel", "touchmove"] as const;
function useTouched() {
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (touched) return;
    const mark = () => setTouched(true);
    for (const t of TOUCHES) window.addEventListener(t, mark, { passive: true });
    return () => {
      for (const t of TOUCHES) window.removeEventListener(t, mark);
    };
  }, [touched]);
  return touched;
}

/** follows a media query, so a window that is resized or zoomed changes how the feed moves */
function useMatch(query: string) {
  const [on, setOn] = useState(() => matches(query));
  useEffect(() => {
    const mq = window.matchMedia(query);
    const look = () => setOn(mq.matches);
    look();
    mq.addEventListener("change", look);
    return () => mq.removeEventListener("change", look);
  }, [query]);
  return on;
}

/* ---------- a film ---------- */

function FilmScreen({ item, here, mayStart, near, onPlay }: { item: ReelEntry; here: boolean; mayStart: boolean; near: boolean; onPlay: () => void }) {
  /** "quiet" started by itself, without sound; "asked" is someone's own press */
  const [playing, setPlaying] = useState<"" | "quiet" | "asked">("");
  /** how many of its stills never came: the large one, then the small one, then the desk painting takes their place */
  const [missed, setMissed] = useState(0);
  const wide = useMemo(() => matches("(min-width: 560px)") && !SLOW && !LITE, []);
  /** one of its own stills is on the screen, so the place the film lives can be reached */
  const reached = useRef(false);
  const poster = useRef<HTMLButtonElement>(null);
  const player = useRef<HTMLElement | null>(null);
  const keepPlayer = (el: HTMLElement | null) => {
    player.current = el;
  };

  // moving on stops the film
  useEffect(() => {
    if (!here) setPlaying("");
  }, [here]);
  // a film that started by itself also stops when the page scrolls it away
  useEffect(() => {
    if (!mayStart) return setPlaying((p) => (p === "quiet" ? "" : p));
    // a piece that is only swiped past never loads its player: you have to stay a moment
    const t = window.setTimeout(() => {
      // never pull the Play button out from under a keyboard, nor swap the picture for a player that can't be reached
      if (reached.current && document.activeElement !== poster.current) setPlaying((p) => p || "quiet");
    }, 900);
    return () => window.clearTimeout(t);
  }, [mayStart]);
  // the button you pressed is gone: focus goes to the player that took its place
  useEffect(() => {
    if (playing === "asked") player.current?.focus({ preventScroll: true });
  }, [playing]);

  if (here && playing && item.youtubeId) {
    return (
      <iframe
        key={playing}
        ref={keepPlayer}
        src={`https://www.youtube-nocookie.com/embed/${item.youtubeId}?autoplay=1${playing === "quiet" ? "&mute=1" : ""}&playsinline=1&rel=0`}
        title={item.title}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
        allowFullScreen
      />
    );
  }
  if (here && playing && item.videoUrl) {
    return <video key={playing} ref={keepPlayer} src={item.videoUrl} poster={item.thumbnail} autoPlay muted={playing === "quiet"} playsInline controls />;
  }
  // each picture once: asking for the same address again would leave the screen empty for good
  const stills = Array.from(new Set([bigStill(item, wide), item.thumbnail])).filter(Boolean);
  const still = stills[missed] ?? cover(DESK).src;
  const nextStill = () => setMissed((n) => Math.min(stills.length, n + 1));
  const picture = (
    <img
      src={still}
      className={torn(still)}
      alt=""
      width={1280}
      height={720}
      loading={near ? "eager" : "lazy"}
      decoding={here ? "sync" : "async"}
      fetchPriority={here ? "high" : "auto"}
      onError={nextStill}
      onLoad={(e) => {
        if (isStandIn(e.currentTarget)) nextStill();
        else reached.current = missed < stills.length;
      }}
    />
  );
  // A film that can't play here (the Studio can send one that lives on Instagram) opens where it
  // lives. The button under it says where: that is the link a keyboard and a screen reader meet.
  if (!item.youtubeId && !item.videoUrl) {
    return (
      <a href={item.url} target="_blank" rel="noopener noreferrer" className="reel-poster" tabIndex={-1} aria-hidden="true">
        {picture}
        <span className="reel-play is-away">
          <ArrowUpRight aria-hidden="true" />
        </span>
      </a>
    );
  }
  return (
    <button
      ref={poster}
      type="button"
      className="reel-poster"
      onClick={() => {
        setPlaying("asked");
        onPlay();
      }}
      aria-label={`Play ${item.title}`}
    >
      {picture}
      <span className="reel-play">
        <Play fill="currentColor" aria-hidden="true" />
      </span>
    </button>
  );
}

/** the little picture in the list of what comes next */
function Thumb({ src }: { src?: string }) {
  const [gone, setGone] = useState(false);
  const pic = (!gone && src) || DESK;
  return (
    <img
      src={smallThumb(pic)}
      className={torn(pic)}
      alt=""
      width={320}
      height={180}
      loading="lazy"
      decoding="async"
      onError={() => setGone(true)}
      onLoad={(e) => {
        if (isStandIn(e.currentTarget)) setGone(true);
      }}
    />
  );
}

/* ---------- a writing's first lines ---------- */

/** `lead` is false when the text says the lead itself, in its first lines: nobody should read it twice */
type Opening = { lead: boolean; lines: Array<{ text: string; as?: "head" | "item" }> };
const UNREAD: Opening = { lead: true, lines: [] };
let openings: Record<string, Opening> | null = null;
let opening: Promise<Record<string, Opening>> | null = null;

/** The writings' whole text is large, so it comes only when a writing is close by (Read it needs the same file next). */
function loadOpenings() {
  opening ??= Promise.all([import("@/data/blogPosts"), import("@/lib/blogHeadings")])
    .then(([{ blogPosts }, { inline, opensAlike, plain, readPiece, typeset }]) => {
      openings = Object.fromEntries(
        blogPosts.map((post) => {
          const lines: Opening["lines"] = [];
          let length = 0;
          for (const p of readPiece(post.content, post.title, !!post.note)) {
            // a line about our copy, one all in slant, a film, a table or a pause: not where a piece starts
            const said = p.kind === "heading" || (p.kind === "para" && p.opens !== "note" && !/^_[\s\S]*_$/.test(p.text)) ? [p.text] : p.kind === "quote" ? p.paras : p.kind === "list" ? p.items : [];
            for (const x of said) {
              const text = typeset(plain(inline(x)).trim());
              if (text) lines.push({ text, as: p.kind === "heading" ? "head" : p.kind === "list" ? "item" : undefined });
              length += text.length;
            }
            // as much as the tallest card can hold
            if (length > 1100) break;
          }
          return [post.slug, { lead: !opensAlike(post.excerpt, post.content), lines }];
        }),
      );
      return openings;
    })
    .catch((e) => {
      opening = null;
      throw e;
    });
  return opening;
}

function useOpening(item: ReelEntry, near: boolean): Opening {
  const slug = item.kind === "writing" ? item.id.slice(2) : "";
  const [read, setRead] = useState<Opening>(openings?.[slug] ?? UNREAD);
  // laid out down the page, a card that grows would push the one you came for out of the window: there the lead says enough
  const wanted = near && !!slug && !read.lines.length && !LITE && !SLOW && !matches(LAID_OUT);
  useEffect(() => {
    if (!wanted) return;
    let alive = true;
    loadOpenings().then(
      (all) => alive && setRead(all[slug] ?? UNREAD),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [wanted, slug]);
  return read;
}

/* ---------- one piece ---------- */

type CardProps = {
  item: ReelEntry;
  n: number;
  of: number;
  here: boolean;
  near: boolean;
  mayStart: boolean;
  onPlay: () => void;
  onShare: (it: ReelEntry) => void;
  onLeave: () => void;
};

function Meta({ item, n, of }: Pick<CardProps, "item" | "n" | "of">) {
  const Icon = isVideo(item) ? Play : FileText;
  return (
    <p className="reel-meta">
      {isVideo(item) && item.lane && <span className="reel-lane">{item.lane}</span>}
      <span className="reel-kind">
        <Icon aria-hidden="true" />
        {/* the icon says video or writing; the word is there for who can't see it, or when there is no length to print */}
        <span className={lengthOf(item) ? "sr-only" : undefined}>{kindOf(item)} </span>
        {lengthOf(item)}
      </span>
      <time dateTime={item.publishedAt.slice(0, 10)}>{when(item.publishedAt)}</time>
      <span className="reel-n">
        <span className="sr-only">Piece </span>
        {n} / {of}
      </span>
    </p>
  );
}

function Actions({ item, onShare, onLeave }: Pick<CardProps, "item" | "onShare" | "onLeave">) {
  const verb = isVideo(item) ? `Watch on ${platformName(item.platform)}` : item.kind === "post" ? `See it on ${platformName(item.platform)}` : "Read it";
  return (
    <div className="reel-actions">
      {item.url.startsWith("/") ? (
        <Link href={item.url} className="mpe-btn mpe-btn-gold" aria-label={`${verb}: ${item.title}`} onClick={onLeave}>
          {verb}
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Link>
      ) : (
        <a href={item.url} target="_blank" rel="noopener noreferrer" className="mpe-btn mpe-btn-gold" aria-label={`${verb}: ${item.title}, opens in a new tab`}>
          {verb}
          <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
        </a>
      )}
      <button type="button" className="mpe-btn mpe-btn-ghost reel-share" onClick={() => onShare(item)} aria-label={`Share ${item.title}`}>
        <Share2 className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
}

function FilmCard({ item, n, of, here, near, mayStart, onPlay, onShare, onLeave }: CardProps) {
  return (
    <div className={`reel-card is-film${item.kind === "short" ? " is-tall" : ""}`}>
      <div className="reel-screen">
        <FilmScreen item={item} here={here} near={near} mayStart={mayStart} onPlay={onPlay} />
      </div>
      <div className="reel-words">
        <Meta item={item} n={n} of={of} />
        <h2 id={`reel-t-${n}`} className={titleClass(item)}>
          {item.title}
        </h2>
        {item.caption && <p className="reel-line">{item.caption}</p>}
        {/* someone who has just watched him speak is the one to ask. A line of its own: where the caption is cut short, this never is */}
        {item.id === PINNED.id && (
          <p className="reel-ask">
            <Link href="/speaking" className="mpe-link mpe-link-solo" onClick={onLeave}>
              Bring me to your stage
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </p>
        )}
        <Actions item={item} onShare={onShare} onLeave={onLeave} />
      </div>
    </div>
  );
}

function WritingCard({ item, n, of, near, onShare, onLeave }: CardProps) {
  const { lead, lines } = useOpening(item, near);
  const [gone, setGone] = useState(false);
  const pic = (!gone && item.thumbnail) || DESK;
  const art = <Plate {...(pic.startsWith("/") ? cover(pic) : { src: pic, width: 960, height: 536 })} className={torn(pic)} sizes="(min-width: 1024px) 420px, (min-width: 700px) 640px, 92vw" alt="" eager={near} />;
  return (
    <div className={`reel-card is-page${item.kind === "writing" ? "" : " is-brief"}`}>
      {/* a picture that never comes gives its place to the desk */}
      <div className="reel-page" onErrorCapture={() => setGone(true)}>
        {/* the picture opens the piece too; Read it is the link a keyboard and a screen reader meet */}
        {item.url.startsWith("/") ? (
          <Link href={item.url} className="reel-cover" tabIndex={-1} aria-hidden="true" onClick={onLeave}>
            {art}
          </Link>
        ) : (
          <div className="reel-cover">{art}</div>
        )}
        <Meta item={item} n={n} of={of} />
        <h2 id={`reel-t-${n}`} className={titleClass(item)}>
          {item.title}
        </h2>
        {item.lane && <p className="reel-first">{item.lane}</p>}
      </div>
      <div className="reel-page reel-page-b">
        {item.caption && lead && <p className="reel-lead">{item.caption}</p>}
        {item.kind === "writing" && (
          <div className={`reel-opening${lines.length ? " is-in" : ""}`}>
            {lines.map((l, i) => (
              <p key={i} className={l.as && `reel-opening-${l.as}`}>
                {l.text}
              </p>
            ))}
          </div>
        )}
      </div>
      <Actions item={item} onShare={onShare} onLeave={onLeave} />
    </div>
  );
}

/* ---------- the page ---------- */

export default function Reel() {
  const { items, loading } = useReel();
  const first = useMemo(asked, []);
  const [filter, setFilter] = useState<Filter>(first.show);
  const [active, setActive] = useState(0);
  /** the piece the lights went down for, by name: Play can be pressed while the feed is still settling on it */
  const [darkFor, setDarkFor] = useState("");
  const [onScreen, setOnScreen] = useState(true);
  const [note, setNote] = useState<{ text: string; link?: string } | null>(null);
  const touched = useTouched();
  const laidOut = useMatch(LAID_OUT);

  const room = useRef<HTMLDivElement>(null);
  const feed = useRef<HTMLDivElement>(null);
  /** where a press of an arrow leads from: ahead of `active` while the feed is still gliding there */
  const target = useRef(0);
  const gliding = useRef(0);
  /** the piece on screen, by name: the list can grow around it */
  const at = useRef<{ id: string; i: number }>({ id: "", i: 0 });
  /** what the address asked for, until it is found or given up on */
  const wanted = useRef(first.item);
  const noteTimer = useRef(0);

  // a stage talk leads
  const all = useMemo(() => [PINNED, ...items.filter((i) => !isPiece(i, PINNED.id))], [items]);
  const list = useMemo(() => (filter === "all" ? all : all.filter((i) => isVideo(i) === (filter === "video"))), [all, filter]);
  const videos = all.filter(isVideo).length;
  // New pieces can slip in above the one on screen. It takes its new number in the same breath, so a film that is playing plays on.
  const [drawn, setDrawn] = useState(list);
  if (drawn !== list) {
    setDrawn(list);
    const was = drawn[active] as ReelEntry | undefined;
    const i = was ? list.findIndex((x) => isPiece(x, was.id)) : list.length;
    if (i >= 0 && i !== active) setActive(i);
  }
  const now = list[active] as ReelEntry | undefined;

  const say = useCallback((text: string, { link, stay = 4000 }: { link?: string; stay?: number } = {}) => {
    window.clearTimeout(noteTimer.current);
    setNote({ text, link });
    noteTimer.current = window.setTimeout(() => setNote(null), stay);
  }, []);
  useEffect(() => () => window.clearTimeout(noteTimer.current), []);

  /* ---------- moving ---------- */

  const slide = (i: number) => feed.current?.children[i] as HTMLElement | undefined;

  const show = useCallback((i: number, how: "glide" | "cut") => {
    const el = slide(i);
    const box = room.current;
    if (!el || !box) return;
    target.current = i;
    const smooth = how === "glide" && !matches("(prefers-reduced-motion: reduce)");
    const behavior = (smooth ? "smooth" : "instant") as ScrollBehavior;
    if (smooth) gliding.current = performance.now() + 700;
    if (matches(LAID_OUT)) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 80, behavior });
    else box.scrollTo({ top: el.offsetTop - (slide(0)?.offsetTop ?? 0), behavior });
    if (!smooth) setActive(i);
  }, []);

  /** one piece on or back; false when there is nowhere left to go. The closing card counts too. */
  const step = (d: number) => {
    const next = Math.max(0, Math.min(list.length, target.current + d));
    if (next === target.current) return false;
    show(next, "glide");
    return true;
  };

  // which piece is on screen: every screen of the feed is as tall as the next, so the distance says it
  useEffect(() => {
    const box = room.current;
    const root = feed.current;
    if (!box || !root) return;
    let raf = 0;
    // a tablet that is turned, or a window that takes a new shape: every screen gets a new height, so the old distance points
    // at another piece. The one you were on is put back before anything is read from it, and a film that is playing plays on.
    const one = root.children[0] as HTMLElement;
    let tall = one.offsetHeight;
    const reshaped = () => {
      if (laidOut || one.offsetHeight === tall) return false;
      tall = one.offsetHeight;
      show(performance.now() < gliding.current ? target.current : at.current.i, "cut");
      return true;
    };
    const look = () => {
      raf = 0;
      if (reshaped()) return;
      const middle = window.innerHeight / 2;
      const i = laidOut
        ? Array.from(root.children).findIndex((el) => el.getBoundingClientRect().bottom > middle)
        : Math.round(box.scrollTop / Math.max(1, (root.children[0] as HTMLElement).offsetHeight));
      if (i < 0) return;
      const now = Math.min(i, root.children.length - 1);
      setActive(now);
      if (performance.now() > gliding.current) target.current = now;
    };
    const kick = () => {
      raf ||= requestAnimationFrame(look);
    };
    const mover = laidOut ? window : box;
    mover.addEventListener("scroll", kick, { passive: true });
    const ro = new ResizeObserver(reshaped);
    ro.observe(one);
    return () => {
      cancelAnimationFrame(raf);
      mover.removeEventListener("scroll", kick);
      ro.disconnect();
    };
  }, [list, laidOut, show]);
  // and when a very low window lays the feed out down the page, or takes it back into its room
  const layout = useRef(laidOut);
  useEffect(() => {
    if (layout.current === laidOut) return;
    layout.current = laidOut;
    // back in its room, the page around it starts at its top (laid out, it was the page that had been scrolled); somebody
    // down at the footer stays there
    if (!laidOut && onScreen) window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    show(at.current.i, "cut");
  }, [laidOut, onScreen, show]);

  // is the feed itself in view, or has the page moved on to the footer
  useEffect(() => {
    const box = room.current;
    if (!box) return;
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting), { rootMargin: "-40% 0px -40% 0px" });
    io.observe(box);
    return () => io.disconnect();
  }, []);

  // The list changed. A linked piece is found and shown; otherwise the piece on
  // screen stays exactly where it is while new ones slip in above it.
  const picked = useRef(false);
  const lastList = useRef(list);
  useLayoutEffect(() => {
    const before = lastList.current;
    lastList.current = list;
    if (wanted.current) {
      const id = wanted.current;
      const i = id === END ? list.length : list.findIndex((x) => isPiece(x, id));
      if (i >= 0) {
        wanted.current = "";
        setNote(null);
        if (matches(LAID_OUT)) openedHere(); // the window itself goes to the piece
        show(i, "cut");
        return;
      }
      if (filter !== "all" && all.some((x) => isPiece(x, id))) {
        setFilter("all");
        return;
      }
      if (loading) return;
      wanted.current = "";
      // it arrives while the page is still drawing, so it stays a while
      say("I couldn't find that piece. Here's everything else.", { stay: 8000 });
    }
    if (picked.current) {
      picked.current = false;
      show(0, "cut");
      return;
    }
    // halfway through a glide, the piece you asked for is the one to keep, not the one you were leaving
    const goal = target.current;
    const was = performance.now() < gliding.current ? { id: (before[goal] as ReelEntry | undefined)?.id ?? END, i: goal } : at.current;
    const i = was.id === END ? list.length : list.findIndex((x) => isPiece(x, was.id));
    if (i < 0 || i === was.i) return;
    if (!matches(LAID_OUT)) return show(i, "cut"); // to its own place, not by a distance: some browsers have already followed it there
    // laid out down the page, a browser holds your place by itself; Safari has to be told how far
    if (!CSS.supports("overflow-anchor", "auto")) window.scrollBy({ top: (slide(i)?.offsetTop ?? 0) - (slide(was.i)?.offsetTop ?? 0), behavior: "instant" as ScrollBehavior });
    target.current = i;
    setActive(i);
  }, [list, all, filter, loading, say, show]);

  // a linked piece this page doesn't know yet can take a moment to come: say so when it does
  useEffect(() => {
    if (!loading) return;
    const t = window.setTimeout(() => {
      if (wanted.current) say("One moment, I'm finding that piece.", { stay: 8000 });
    }, 1200);
    return () => window.clearTimeout(t);
  }, [loading, say]);

  useEffect(() => {
    const e = list[active] as ReelEntry | undefined;
    at.current = { id: e?.id ?? END, i: active };
  }, [active, list]);

  // moving on, or scrolling away to the footer, brings the lights back up
  const nowId = now?.id;
  useEffect(() => setDarkFor((id) => (onScreen && id === nowId ? id : "")), [nowId, filter, onScreen]);
  const dark = !!darkFor && darkFor === nowId;

  const pick = (f: Filter) => {
    if (f === filter) return show(0, "glide");
    wanted.current = "";
    picked.current = true;
    setFilter(f);
  };

  /* ---------- the address ---------- */

  // the very first card with nothing filtered is plain /reel
  const place = active >= list.length ? END : active > 0 ? (now?.id ?? "") : "";
  const writePlace = useCallback(() => {
    // a linked piece we are still waiting for keeps its place in the address
    if (wanted.current || window.location.pathname.replace(/\/+$/, "") !== "/reel") return;
    const q = new URLSearchParams(window.location.search);
    if (filter === "all") q.delete("show");
    else q.set("show", filter);
    if (place) q.set("item", place);
    else q.delete("item");
    const s = q.toString();
    const next = `${window.location.pathname}${s ? `?${s}` : ""}`;
    if (next !== window.location.pathname + window.location.search) window.history.replaceState(window.history.state, "", next);
  }, [filter, place]);
  // browsers count how often an address is rewritten, so it waits until you have settled
  useEffect(() => {
    const t = window.setTimeout(writePlace, 300);
    return () => window.clearTimeout(t);
  }, [writePlace, loading]);

  const share = async (it: ReelEntry) => {
    const link = `${window.location.origin}/reel?item=${encodeURIComponent(it.id)}`;
    // a phone has a share sheet worth opening; at a desk, the link itself is what you want
    if (typeof navigator.share === "function" && matches("(pointer: coarse)")) {
      try {
        await navigator.share({ title: it.title, url: link });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(link);
      say("The link is copied.");
    } catch {
      say("Your browser didn't let me copy it. Here's the link:", { link, stay: 12000 });
    }
  };

  /* ---------- keys ---------- */

  // The arrows and the page keys work as soon as the page opens. At either end, down at the
  // footer, with a modifier held or in a control that uses them, they stay the browser's own.
  // j and k count only while focus is in the feed.
  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || matches(LAID_OUT)) return;
    const t = e.target instanceof HTMLElement ? e.target : document.body;
    if (t.closest("input, textarea, select, video, iframe, [contenteditable], [role=dialog]")) return;
    const inFeed = !!feed.current?.contains(t);
    // the panel beside the film counts too: a press on a filter should not switch the arrows off
    const inRoom = !!room.current?.contains(t);
    const onPage = t === document.body || t === document.documentElement || t.id === "main-content";
    if (!inRoom && !onPage) return;
    const onControl = !!t.closest("a, button");
    const d =
      e.key === "ArrowDown" || e.key === "PageDown" || (e.key === "j" && inFeed) || (e.key === " " && !onControl)
        ? 1
        : e.key === "ArrowUp" || e.key === "PageUp" || (e.key === "k" && inFeed)
          ? -1
          : 0;
    if (!d) return;
    if (window.scrollY <= 8 && step(d)) {
      e.preventDefault();
      // focus that was on a card moves along with you
      if (inFeed) slide(target.current)?.focus({ preventScroll: true });
    } else if (inRoom && (d > 0 || window.scrollY > 0)) {
      // with focus in the room the browser would try the room again; the page is what should move
      e.preventDefault();
      const far = e.key.startsWith("Arrow") ? 80 : window.innerHeight * 0.85;
      window.scrollBy({ top: d * far, behavior: matches("(prefers-reduced-motion: reduce)") ? ("instant" as ScrollBehavior) : "smooth" });
    }
  };
  const keyRef = useRef(onKey);
  keyRef.current = onKey;
  useEffect(() => {
    const go = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", go);
    return () => window.removeEventListener("keydown", go);
  }, []);

  // One click of a mouse wheel is a fraction of a screen, and the snap would pull it straight
  // back: so a click is one piece, too. A trackpad and a finger follow the hand by themselves.
  const wheel = useRef({ last: 0, clicks: false, moved: 0 });
  const onWheel = (e: WheelEvent) => {
    const w = wheel.current;
    const quiet = e.timeStamp - w.last > 180;
    w.last = e.timeStamp;
    // a wheel starts at full size, a trackpad starts small
    if (quiet) w.clicks = e.deltaX === 0 && (e.deltaMode !== 0 || Math.abs(e.deltaY) >= 60);
    if (!w.clicks || e.ctrlKey || e.shiftKey || !e.deltaY || matches(LAID_OUT)) return;
    if (window.scrollY > 8) {
      // the page has moved on to the footer: it comes back before the feed does
      e.preventDefault();
      window.scrollBy({ top: e.deltaMode === 0 ? e.deltaY : e.deltaY * 34, behavior: "instant" as ScrollBehavior });
      return;
    }
    if (e.timeStamp - w.moved < 420) return e.preventDefault();
    if (!step(Math.sign(e.deltaY))) return;
    w.moved = e.timeStamp;
    e.preventDefault();
  };
  const wheelRef = useRef(onWheel);
  wheelRef.current = onWheel;
  useEffect(() => {
    const box = room.current;
    const turn = (e: WheelEvent) => wheelRef.current(e);
    box?.addEventListener("wheel", turn, { passive: false });
    return () => box?.removeEventListener("wheel", turn);
  }, []);

  /** a piece chosen from the list beside the film: a keyboard goes there too, a mouse stays where it is */
  const choose = (i: number, byKeyboard: boolean) => {
    show(i, "glide");
    if (byKeyboard) slide(i)?.focus({ preventScroll: true });
  };

  const next = list.slice(active + 1, active + 7);
  const alone = useMemo(mayStartAlone, []);

  return (
    <div className={`mpe reel${dark ? " is-dark" : ""}`}>
      <div className="reel-dusk" aria-hidden="true" />
      {/* `data-journey`: the painting can travel with this scroller, see PaintedWorld */}
      <div ref={room} className="reel-room" data-journey="">
        <header className="reel-top">
          <div className="reel-panel">
            <p className="jr-eyebrow reel-wide">Watch and read</p>
            <h1 className="mpe-display reel-h1">Media</h1>
            <p className="reel-intro reel-wide">My latest videos land here, alongside everything I've written. Scroll, or use the arrow keys.</p>
            <p className="jr-hand reel-count reel-wide">
              {videos} videos, {all.length - videos} writings
            </p>
            <div className="reel-filters" role="group" aria-label="Show">
              {FILTERS.map(([f, label]) => (
                <button key={f} type="button" aria-pressed={filter === f} onClick={() => pick(f)}>
                  {label}
                </button>
              ))}
            </div>
            <span className="reel-way" aria-hidden="true">
              <i style={{ transform: `scaleX(${Math.min(1, (active + 1) / Math.max(1, list.length))})` }} />
            </span>
            <div className="reel-next reel-wide">
              <div className="reel-next-head">
                <h2>{next.length ? "Up next" : "The last card"}</h2>
                <button type="button" onClick={() => step(-1)} aria-label="Previous piece" aria-disabled={active === 0}>
                  <ChevronUp aria-hidden="true" />
                </button>
                <button type="button" onClick={() => step(1)} aria-label="Next piece" aria-disabled={active >= list.length}>
                  <ChevronDown aria-hidden="true" />
                </button>
              </div>
              <ol>
                {next.map((p, i) => (
                  <li key={i}>
                    <button type="button" onClick={(e) => choose(active + 1 + i, e.detail === 0)}>
                      <span className="reel-thumb">
                        <Thumb key={p.id} src={p.thumbnail} />
                      </span>
                      <span className="reel-next-words">
                        <span className="reel-next-title">{p.title}</span>
                        <span className="reel-next-kind">{[kindOf(p), lengthOf(p)].filter(Boolean).join(" · ")}</span>
                      </span>
                    </button>
                  </li>
                ))}
                {!next.length && (
                  <li>
                    <button type="button" className="reel-again" onClick={(e) => choose(0, e.detail === 0)}>
                      <span className="reel-again-mark">
                        <ArrowUp aria-hidden="true" />
                      </span>
                      <span className="reel-next-title">Back to the first piece</span>
                    </button>
                  </li>
                )}
              </ol>
            </div>
          </div>
          {/* a way past forty cards, for a keyboard. It stands in the still part, so reaching it never moves the feed */}
          <button
            type="button"
            className="skip-to-content reel-skip"
            onClick={() => {
              show(list.length, "cut");
              slide(list.length)?.focus({ preventScroll: true });
            }}
          >
            Skip the list of pieces
          </button>
        </header>

        <div ref={feed} className="reel-feed" role="feed" aria-label="Media, newest first after the stage talk">
          {list.map((it, i) => {
            const card: CardProps = {
              item: it,
              n: i + 1,
              of: list.length,
              here: i === active,
              near: Math.abs(i - active) <= 1,
              mayStart: i === active && touched && onScreen && alone,
              onPlay: () => setDarkFor(it.id),
              onShare: share,
              onLeave: writePlace,
            };
            return (
              <article key={it.id} className="reel-slide" tabIndex={-1} aria-posinset={i + 1} aria-setsize={list.length} aria-labelledby={`reel-t-${i + 1}`}>
                {isVideo(it) ? <FilmCard {...card} /> : <WritingCard {...card} />}
                {i === 0 && (
                  <button type="button" className="reel-more" onClick={() => step(1)}>
                    keep going, there's more
                    <ArrowDown aria-hidden="true" />
                  </button>
                )}
              </article>
            );
          })}
          <article className="reel-slide" tabIndex={-1} aria-labelledby="reel-end">
            <div className="reel-card is-end">
              <div className="reel-end-words">
                <p className="jr-hand">that's everything for now</p>
                <h2 id="reel-end" className="mpe-display jr-h2">
                  More is always <span className="mpe-gold-text">on its way.</span>
                </h2>
                <p className="reel-line">Every new video I publish shows up here. Until then, there's more to explore.</p>
                <div className="reel-actions">
                  <Link href="/speaking" className="mpe-btn mpe-btn-gold" onClick={writePlace}>
                    Bring me to your stage
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Link>
                  <Link href="/roles" className="mpe-btn mpe-btn-ghost" onClick={writePlace}>
                    Explore open roles
                  </Link>
                </div>
                <p className="reel-end-links">
                  <Link href="/blog" className="mpe-link mpe-link-solo" onClick={writePlace}>
                    All my writings
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Link>
                  <a href="https://www.youtube.com/@SEEDSRegenerativeEconomies" target="_blank" rel="noopener noreferrer" className="mpe-link mpe-link-solo">
                    The YouTube channel
                    <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </p>
              </div>
              <Polaroid
                src="/images/rye-speaking-sm.webp"
                width={720}
                height={483}
                tilt={1.6}
                alt="Rye on stage with a microphone, beside a slide about how our systems meet our needs"
              />
            </div>
          </article>
        </div>
      </div>

      {/* what a screen reader hears as the feed moves */}
      <p className="sr-only" aria-live="polite">
        {now && active > 0 ? `${active + 1} of ${list.length}: ${now.title}. ${kindOf(now)}, ${when(now.publishedAt)}.` : ""}
      </p>
      <div className="reel-note" role="status">
        {note && (
          <Fragment>
            <span>{note.text}</span>
            {note.link && <a href={note.link}>{note.link}</a>}
          </Fragment>
        )}
      </div>
    </div>
  );
}
