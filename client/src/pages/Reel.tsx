/*
 * Media: an Instagram-style scroll through everything Rye publishes.
 * One piece per screen, snapping. Only the piece on screen loads its player
 * (muted autoplay, privacy-enhanced YouTube); the rest are still frames.
 * New Studio videos arrive through /api/reel/publish. Rye's voice. No em-dashes.
 */

import { useEffect, useMemo, useRef, useState, useLayoutEffect } from "react";
import { Link } from "wouter";
import { ArrowUpRight, Play, Share2, ChevronUp, ChevronDown } from "lucide-react";
import ScrollPainting from "@/components/ScrollPainting";
import { useReel, isVideo, when, PINNED, type ReelEntry } from "@/components/reel/useReel";
import { LITE, SLOW } from "@/lib/lite";
import "@/styles/reel.css";

type Filter = "all" | "video" | "writing";
const FILTERS: Array<[Filter, string, string]> = [
  ["all", "Everything", "All"],
  ["video", "Videos", "Videos"],
  ["writing", "Writings", "Writings"],
];
const FILTER_NAME: Record<Filter, string> = { all: "Everything", video: "Videos", writing: "Writings" };

/** the platform's name as its owner writes it ("youtube" is how the feed spells it) */
const platformName = (p?: string) => (!p || p.toLowerCase() === "youtube" ? "YouTube" : p.charAt(0).toUpperCase() + p.slice(1));

// The feed autoplays once you've engaged with it (any tap, key, wheel or
// swipe), so someone who only glances at the page never loads a player.
let engaged = false;
const engagedListeners = new Set<() => void>();
function useEngaged() {
  const [on, setOn] = useState(engaged);
  useEffect(() => {
    if (engaged) return setOn(true);
    const done = () => setOn(true);
    engagedListeners.add(done);
    const mark = () => {
      engaged = true;
      engagedListeners.forEach((f) => f());
      engagedListeners.clear();
      for (const t of ["pointerdown", "keydown", "wheel", "touchmove"] as const) window.removeEventListener(t, mark);
    };
    for (const t of ["pointerdown", "keydown", "wheel", "touchmove"] as const) window.addEventListener(t, mark, { passive: true });
    return () => {
      engagedListeners.delete(done);
      for (const t of ["pointerdown", "keydown", "wheel", "touchmove"] as const) window.removeEventListener(t, mark);
    };
  }, []);
  return on;
}

function Media({ item, active, reduce, eager }: { item: ReelEntry; active: boolean; reduce: boolean; eager: boolean }) {
  const [play, setPlay] = useState(false);
  useEffect(() => {
    if (!active) setPlay(false);
  }, [active]);
  // a slide that's only swiped past never loads its player: it has to stay a moment
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!active) return setSettled(false);
    const t = window.setTimeout(() => setSettled(true), 900);
    return () => clearTimeout(t);
  }, [active]);
  const engaged = useEngaged();
  // light mode, reduced motion and slow connections wait for a tap before loading the player
  const live = active && (play || (!reduce && !LITE && !SLOW && engaged && settled));
  const thumb = item.thumbnail;
  const load = eager ? "eager" : "lazy";
  if (item.youtubeId) {
    return (
      <div className="reel-media">
        {thumb && <img className="reel-blur" src={thumb.replace("hqdefault", "default")} alt="" aria-hidden="true" loading={load} decoding="async" />}
        {live ? (
          <iframe
            className="reel-frame"
            src={`https://www.youtube-nocookie.com/embed/${item.youtubeId}?autoplay=1&mute=1&playsinline=1&rel=0&modestbranding=1&loop=1&playlist=${item.youtubeId}`}
            title={item.title}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        ) : (
          <button type="button" className="reel-poster" onClick={() => setPlay(true)} aria-label={`Play ${item.title}${item.publishedAt ? `, ${when(item.publishedAt)}` : ""}`}>
            {thumb && <img src={thumb} alt="" loading={load} decoding="async" fetchPriority={eager ? "high" : "auto"} />}
            <span className="reel-play">
              <Play className="w-7 h-7" fill="currentColor" aria-hidden="true" />
            </span>
          </button>
        )}
      </div>
    );
  }
  if (item.videoUrl) {
    return (
      <div className="reel-media">
        <video
          className="reel-video"
          src={active ? item.videoUrl : undefined}
          poster={thumb}
          muted
          playsInline
          loop
          autoPlay={active && !reduce}
          controls={active}
          preload="none"
        />
      </div>
    );
  }
  // a writing: a page of the journal
  const small = thumb?.replace(/-960\.webp$/, "-480.webp");
  return (
    <div className="reel-media reel-page">
      {thumb ? (
        <img className="reel-cover" src={small} srcSet={small !== thumb ? `${small} 480w, ${thumb} 960w` : undefined} sizes="(min-width: 600px) 520px, 100vw" alt="" loading={load} decoding="async" />
      ) : (
        <span className="reel-scroll-icon" aria-hidden="true">📜</span>
      )}
    </div>
  );
}

export default function Reel() {
  const { items, loading } = useReel();
  const [filter, setFilter] = useState<Filter>("all");
  const [active, setActive] = useState(0);
  const [toast, setToast] = useState("");
  const feed = useRef<HTMLDivElement>(null);
  const target = useRef(0);
  const linked = useRef(false);
  const reduce = useMemo(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches, []);

  const list = useMemo(
    () => {
      if (loading) return [];
      const rest = items.filter((i) => i.id !== PINNED.id && (filter === "all" ? true : filter === "video" ? isVideo(i) : !isVideo(i)));
      // a stage talk leads the reel
      return filter === "writing" ? rest : [PINNED, ...rest];
    },
    [items, filter, loading],
  );

  // which piece is on screen
  useEffect(() => {
    const root = feed.current;
    if (!root) return;
    const io = new IntersectionObserver(
      (es) => {
        for (const e of es)
          if (e.isIntersecting) {
            const i = Number((e.target as HTMLElement).dataset.i);
            setActive(i);
            target.current = i;
          }
      },
      { root, threshold: 0.6 },
    );
    root.querySelectorAll("[data-i]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [list]);

  const slideTo = (i: number, smooth: boolean) => {
    const el = feed.current?.querySelector<HTMLElement>(`[data-i="${i}"]`);
    // scroll only the feed, never the page around it
    if (el) feed.current?.scrollTo({ top: el.offsetTop, behavior: smooth && !reduce ? "smooth" : "auto" });
  };

  // a deep link (/reel?item=<id>) opens that piece once, then the address is cleaned up
  useEffect(() => {
    if (loading || linked.current) return;
    linked.current = true;
    const params = new URLSearchParams(window.location.search);
    const want = params.get("item");
    if (!want) return;
    const i = list.findIndex((x) => x.id === want);
    if (i > 0) requestAnimationFrame(() => slideTo(i, false));
    params.delete("item");
    const q = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${q ? `?${q}` : ""}`);
  }, [loading, list]);

  const go = (d: number) => {
    const total = list.length + 1; // the closing card counts too
    const next = Math.max(0, Math.min(total - 1, target.current + d));
    target.current = next;
    slideTo(next, true);
  };

  // arrow keys work as soon as the page opens, unless you're typing somewhere (the key
  // handler is on the window, so it needs no focus). Focus is NOT moved into the feed on
  // load: that made the first Tab stop the first tile and put the filters and the skip
  // link after the whole list. j and k count while focus is on the page or in the feed.
  const goRef = useRef(go);
  goRef.current = go;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable], iframe")) return;
      const inFeed = !!feed.current && (t === document.body || feed.current.contains(t));
      if (e.key === "ArrowDown" || e.key === "PageDown" || (e.key === "j" && inFeed)) {
        e.preventDefault();
        goRef.current(1);
      } else if (e.key === "ArrowUp" || e.key === "PageUp" || (e.key === "k" && inFeed)) {
        e.preventDefault();
        goRef.current(-1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const share = async (it: ReelEntry) => {
    const link = `${window.location.origin}/reel?item=${encodeURIComponent(it.id)}`;
    try {
      if (navigator.share) await navigator.share({ title: it.title, url: link });
      else {
        await navigator.clipboard.writeText(link);
        setToast("Link copied");
        window.setTimeout(() => setToast(""), 2200);
      }
    } catch {
      /* dismissed */
    }
  };

  // a new filter starts at the top, once the new list is on the page
  // (scrolling before it renders left the feed on whatever piece was in view)
  const picked = useRef(false);
  const pick = (f: Filter) => {
    picked.current = true;
    setFilter(f);
    target.current = 0;
  };
  useLayoutEffect(() => {
    if (!picked.current) return;
    picked.current = false;
    feed.current?.scrollTo({ top: 0 });
    setActive(0);
    requestAnimationFrame(() => feed.current?.scrollTo({ top: 0 }));
  }, [list]);

  const videos = items.filter(isVideo).length;
  const now = list[active];

  return (
    <>
      <ScrollPainting painting="golden" />
      <div className="mpe reel-wrap">
        {/* phones hide the side card, so the page keeps its heading here */}
        <h1 className="sr-only reel-h1-phone">Media</h1>
        {!loading && list.length > 3 && (
          <a
            href="#reel-end-card"
            className="skip-to-content"
            onClick={(e) => {
              e.preventDefault();
              document.getElementById("reel-end-card")?.focus();
              document.getElementById("reel-end-card")?.scrollIntoView({ block: "center" });
            }}
          >
            Skip the list of pieces
          </a>
        )}
        <aside className="reel-side">
          <p className="mpe-mono text-[0.75rem]" style={{ color: "var(--teal)" }}>
            Fresh from the studio
          </p>
          <h1 className="mpe-display text-5xl mt-2">Media</h1>
          <p className="mpe-soft text-[0.98rem] leading-relaxed mt-3">
            My latest videos land here, alongside everything I've written. Scroll like you would on your phone, or use the
            arrow keys.
          </p>
          <p className="mpe-hand text-xl mt-3">{loading ? "gathering the reel..." : `${videos} videos · ${items.length - videos} writings`}</p>
          <div className="reel-filters" role="group" aria-label="Show">
            {FILTERS.map(([f, label]) => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => pick(f)}>
                {label}
              </button>
            ))}
          </div>
          <div className="reel-nav">
            <button type="button" onClick={() => go(-1)} aria-label="Previous piece" disabled={active === 0}>
              <ChevronUp className="w-5 h-5" aria-hidden="true" />
            </button>
            <button type="button" onClick={() => go(1)} aria-label="Next piece" disabled={active >= list.length}>
              <ChevronDown className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </aside>

        <div className="reel-mbar" role="group" aria-label="Show">
          {FILTERS.map(([f, , short]) => (
            <button key={f} type="button" aria-pressed={filter === f} aria-label={FILTER_NAME[f]} onClick={() => pick(f)}>
              {short}
            </button>
          ))}
        </div>

        {/* what screen readers hear as the feed moves */}
        <p className="sr-only" aria-live="polite">
          {now ? `${active + 1} of ${list.length}: ${now.title}. ${isVideo(now) ? "Video" : "Writing"}, ${when(now.publishedAt)}.` : ""}
        </p>
        {toast && (
          <p className="reel-toast" role="status">
            {toast}
          </p>
        )}

        <div ref={feed} className="reel-feed" role="feed" aria-busy={loading} aria-label="Reel. Use the up and down arrow keys to move between pieces." tabIndex={-1}>
          {loading && (
            <div className="reel-slide" aria-hidden="true">
              <div className="reel-card reel-skeleton">
                <div className="reel-media" />
                <div className="reel-info">
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            </div>
          )}
          {list.map((it, i) => (
            <article key={it.id} data-i={i} className="reel-slide" aria-posinset={i + 1} aria-setsize={list.length} aria-labelledby={`reel-t-${i}`}>
              <div className={`reel-card ${isVideo(it) ? "is-video" : "is-writing"}`}>
                <Media item={it} active={i === active} reduce={reduce} eager={i < 2} />
                <div className="reel-info">
                  <p className="reel-meta">
                    {it.lane && <span className="reel-lane">{it.lane}</span>}
                    <span>
                      <span aria-hidden="true">{isVideo(it) ? "📽️ " : "📜 "}</span>
                      {isVideo(it) ? (it.kind === "short" ? "Short" : "Video") : `${it.minutes ?? 3} min read`}
                    </span>
                    <span>{when(it.publishedAt)}</span>
                  </p>
                  <h2 id={`reel-t-${i}`} className="reel-title">
                    {it.title}
                  </h2>
                  {it.caption && <p className="reel-caption">{it.caption}</p>}
                  <div className="reel-actions">
                    {isVideo(it) ? (
                      <a href={it.url} target="_blank" rel="noopener noreferrer" className="mpe-btn mpe-btn-gold !py-2.5 !px-4" aria-label={`Watch on ${platformName(it.platform)}: ${it.title}, ${when(it.publishedAt)}`}>
                        Watch on {platformName(it.platform)}
                        <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                      </a>
                    ) : (
                      <Link href={it.url} className="mpe-btn mpe-btn-gold !py-2.5 !px-4" aria-label={`Read it: ${it.title}, ${when(it.publishedAt)}`}>
                        Read it
                        <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                      </Link>
                    )}
                    <button type="button" className="mpe-btn mpe-btn-ghost !py-2.5 !px-3" onClick={() => share(it)} aria-label={`Share ${it.title}, ${when(it.publishedAt)}`}>
                      <Share2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
          {!loading && (
            <article id="reel-end-card" tabIndex={-1} data-i={list.length} className="reel-slide" aria-labelledby="reel-end">
              <div className="reel-card reel-end">
                <div className="reel-info">
                  <p className="mpe-hand text-2xl">that's the reel for now</p>
                  <h2 id="reel-end" className="reel-title !text-3xl">More is always on its way.</h2>
                  <p className="reel-caption !line-clamp-none">
                    Every new video from the studio shows up here. In the meantime, there's more to explore.
                  </p>
                  <div className="flex flex-wrap gap-2.5 mt-4">
                    <Link href="/blog" className="mpe-btn mpe-btn-ghost !py-2.5">All writings</Link>
                    <a href="https://www.youtube.com/@SEEDSRegenerativeEconomies" target="_blank" rel="noopener noreferrer" className="mpe-btn mpe-btn-ghost !py-2.5">
                      The YouTube channel <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                    </a>
                    <Link href="/roles" className="mpe-btn mpe-btn-gold !py-2.5">Explore open roles</Link>
                    <Link href="/" className="mpe-btn mpe-btn-ghost !py-2.5">Back to the trail</Link>
                  </div>
                </div>
              </div>
            </article>
          )}
        </div>
      </div>
    </>
  );
}
