/*
 * 📽️ & 📜: an Instagram-style scroll through everything Rye publishes.
 * One piece per screen, snapping. Only the piece on screen loads its player
 * (muted autoplay, privacy-enhanced YouTube); the rest are still frames.
 * New Studio videos arrive through /api/reel/publish. Rye's voice. No em-dashes.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { ArrowUpRight, Play, Share2, ChevronUp, ChevronDown } from "lucide-react";
import ScrollPainting from "@/components/ScrollPainting";
import { useReel, isVideo, when, type ReelEntry } from "@/components/reel/useReel";

type Filter = "all" | "video" | "writing";

function Media({ item, active, reduce }: { item: ReelEntry; active: boolean; reduce: boolean }) {
  const [play, setPlay] = useState(false);
  useEffect(() => {
    if (!active) setPlay(false);
  }, [active]);
  const live = active && (play || !reduce);
  const thumb = item.thumbnail;
  if (item.youtubeId) {
    return (
      <div className="reel-media">
        {thumb && <img className="reel-blur" src={thumb} alt="" aria-hidden="true" loading="lazy" />}
        {live ? (
          <iframe
            className="reel-frame"
            src={`https://www.youtube-nocookie.com/embed/${item.youtubeId}?autoplay=1&mute=1&playsinline=1&rel=0&modestbranding=1&loop=1&playlist=${item.youtubeId}`}
            title={item.title}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        ) : (
          <button type="button" className="reel-poster" onClick={() => setPlay(true)} aria-label={`Play ${item.title}`}>
            {thumb && <img src={thumb} alt="" loading="lazy" />}
            <span className="reel-play">
              <Play className="w-7 h-7" fill="currentColor" />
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
  return (
    <div className="reel-media reel-page">
      {thumb ? <img className="reel-cover" src={thumb} alt="" loading="lazy" /> : <span className="reel-scroll-icon" aria-hidden="true">📜</span>}
    </div>
  );
}

export default function Reel() {
  const { items, loading } = useReel();
  const [filter, setFilter] = useState<Filter>("all");
  const [active, setActive] = useState(0);
  const feed = useRef<HTMLDivElement>(null);
  const reduce = useMemo(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches, []);

  useEffect(() => {
    document.title = "📽️ & 📜 · Rye Cordon | multiplayer.earth";
  }, []);

  const list = useMemo(
    () => items.filter((i) => (filter === "all" ? true : filter === "video" ? isVideo(i) : !isVideo(i))),
    [items, filter],
  );

  // which piece is on screen
  useEffect(() => {
    const root = feed.current;
    if (!root) return;
    const io = new IntersectionObserver(
      (es) => {
        for (const e of es) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i));
      },
      { root, threshold: 0.6 },
    );
    root.querySelectorAll("[data-i]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [list]);

  // deep link: /reel?item=<id>
  useEffect(() => {
    if (loading) return;
    const want = new URLSearchParams(window.location.search).get("item");
    const i = want ? list.findIndex((x) => x.id === want) : -1;
    const el = i > 0 ? feed.current?.querySelector<HTMLElement>(`[data-i="${i}"]`) : null;
    feed.current?.scrollTo({ top: el ? el.offsetTop : 0 });
  }, [loading, list]);

  const go = (d: number) => {
    const next = Math.max(0, Math.min(list.length - 1, active + d));
    const el = feed.current?.querySelector<HTMLElement>(`[data-i="${next}"]`);
    // scroll only the feed, never the page around it
    if (el) feed.current?.scrollTo({ top: el.offsetTop, behavior: reduce ? "auto" : "smooth" });
  };

  const share = async (it: ReelEntry) => {
    const link = `${window.location.origin}/reel?item=${encodeURIComponent(it.id)}`;
    try {
      if (navigator.share) await navigator.share({ title: it.title, url: link });
      else await navigator.clipboard.writeText(link);
    } catch {
      /* dismissed */
    }
  };

  const videos = items.filter(isVideo).length;

  return (
    <>
      <ScrollPainting painting="golden" />
      <div className="mpe reel-wrap">
        <aside className="reel-side">
          <p className="mpe-mono text-[0.68rem]" style={{ color: "var(--teal)" }}>
            Fresh from the studio
          </p>
          <h1 className="mpe-display text-5xl mt-2">
            <span aria-hidden="true">📽️ &amp; 📜</span>
            <span className="sr-only">Videos and writings</span>
          </h1>
          <p className="mpe-soft text-[0.98rem] leading-relaxed mt-3">
            Every video I publish lands here first, alongside everything I've written. Scroll like you would on your phone.
          </p>
          <p className="mpe-hand text-xl mt-3">
            {videos} videos · {items.length - videos} writings
          </p>
          <div className="reel-filters" role="group" aria-label="Show">
            {(
              [
                ["all", "Everything"],
                ["video", "📽️ Videos"],
                ["writing", "📜 Writings"],
              ] as Array<[Filter, string]>
            ).map(([f, label]) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => {
                  setFilter(f);
                  feed.current?.scrollTo({ top: 0 });
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="reel-nav">
            <button type="button" onClick={() => go(-1)} aria-label="Previous piece" disabled={active === 0}>
              <ChevronUp className="w-5 h-5" />
            </button>
            <button type="button" onClick={() => go(1)} aria-label="Next piece" disabled={active >= list.length - 1}>
              <ChevronDown className="w-5 h-5" />
            </button>
          </div>
        </aside>

        <div className="reel-mbar" role="group" aria-label="Show">
          {(
            [
              ["all", "All"],
              ["video", "📽️"],
              ["writing", "📜"],
            ] as Array<[Filter, string]>
          ).map(([f, label]) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              aria-label={f === "all" ? "Everything" : f === "video" ? "Videos" : "Writings"}
              onClick={() => {
                setFilter(f);
                feed.current?.scrollTo({ top: 0 });
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          ref={feed}
          className="reel-feed"
          tabIndex={0}
          aria-label="Reel. Use the up and down arrow keys to move between pieces."
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "j") {
              e.preventDefault();
              go(1);
            } else if (e.key === "ArrowUp" || e.key === "k") {
              e.preventDefault();
              go(-1);
            }
          }}
        >
          {list.map((it, i) => (
            <section key={it.id} data-i={i} className="reel-slide" aria-label={it.title}>
              <article className={`reel-card ${isVideo(it) ? "is-video" : "is-writing"}`}>
                <Media item={it} active={i === active} reduce={reduce} />
                <div className="reel-info">
                  <p className="reel-meta">
                    {it.lane && <span className="reel-lane">{it.lane}</span>}
                    <span>{isVideo(it) ? (it.kind === "short" ? "📽️ Short" : "📽️ Video") : `📜 ${it.minutes ?? 3} min read`}</span>
                    <span>{when(it.publishedAt)}</span>
                  </p>
                  <h2 className="reel-title">{it.title}</h2>
                  {it.caption && <p className="reel-caption">{it.caption}</p>}
                  <div className="reel-actions">
                    {isVideo(it) ? (
                      <a href={it.url} target="_blank" rel="noopener noreferrer" className="mpe-btn mpe-btn-gold !py-2.5 !px-4">
                        Watch on {it.platform ?? "YouTube"}
                        <ArrowUpRight className="w-4 h-4" />
                      </a>
                    ) : (
                      <Link href={it.url} className="mpe-btn mpe-btn-gold !py-2.5 !px-4">
                        Read it
                        <ArrowUpRight className="w-4 h-4" />
                      </Link>
                    )}
                    <button type="button" className="mpe-btn mpe-btn-ghost !py-2.5 !px-3" onClick={() => share(it)} aria-label={`Share ${it.title}`}>
                      <Share2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </article>
            </section>
          ))}
          {!list.length && <p className="reel-empty mpe-hand text-2xl">{loading ? "loading the reel..." : "nothing here yet"}</p>}
        </div>
      </div>
    </>
  );
}
