/*
 * The newest pieces from the reel as a sideways strip on the home page.
 * Each card opens the full reel at that piece.
 */

import { Link } from "wouter";
import { ArrowRight, Play } from "lucide-react";
import { useReel, isVideo, when, smallThumb } from "./useReel";

export default function ReelStrip() {
  const { items } = useReel();
  // one tile per series: repeated titles (weekly open sessions) show once, newest first
  const seen = new Set<string>();
  const latest = items
    .filter((it) => {
      const k = it.title.trim().toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 12);
  return (
    <section className="mpe-section" aria-labelledby="reel-strip-title">
      <div className="container">
        <div className="ex-card !p-5 md:!p-8">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
            <div>
              <p className="mpe-mono text-[0.68rem]" style={{ color: "var(--teal)" }}>
                Fresh from the studio
              </p>
              <h2 id="reel-strip-title" className="mpe-display text-4xl md:text-5xl mt-1">
                <span aria-hidden="true">📽️ &amp; 📜</span>
                <span className="sr-only">Videos and writings</span>
              </h2>
              <p className="mpe-soft mt-2 max-w-xl">Every video I publish shows up here, next to everything I've written.</p>
            </div>
            <Link href="/reel" className="mpe-btn mpe-btn-gold">
              Open the reel
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          <ul className="reel-strip">
            {latest.map((it) => (
              <li key={it.id}>
                <Link href={`/reel?item=${encodeURIComponent(it.id)}`} className="reel-tile">
                  <span className="reel-tile-img">
                    {it.thumbnail ? <img src={smallThumb(it.thumbnail)} alt="" loading="lazy" decoding="async" /> : <span className="reel-tile-scroll" aria-hidden="true">📜</span>}
                    {isVideo(it) && (
                      <span className="reel-tile-play" aria-hidden="true">
                        <Play className="w-4 h-4" fill="currentColor" />
                      </span>
                    )}
                  </span>
                  <span className="reel-tile-meta">
                    <span aria-hidden="true">{isVideo(it) ? "📽️" : "📜"}</span>
                    <span className="sr-only">{isVideo(it) ? "Video," : "Writing,"}</span> {when(it.publishedAt)}
                  </span>
                  <span className="reel-tile-title">{it.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
