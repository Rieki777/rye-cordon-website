/*
 * Rye teaching: his intro course on DAO design and tokenomics. One player,
 * and the three parts beside it; pressing a part plays it. Nothing loads from
 * YouTube's player until someone presses play. Rye's voice, no dashes.
 */
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Link } from "wouter";
import { ArrowRight, Play } from "lucide-react";
import YouTubeFacade from "@/components/YouTubeFacade";
import { COURSE } from "@/data/course";
import "@/styles/course.css";

/** `compact`: a smaller player with no buttons under it, for a card that already has its own */
export default function FeaturedCourse({ compact = false }: { compact?: boolean }) {
  const [cur, setCur] = useState(0);
  const v = COURSE[cur];
  const player = useRef<HTMLDivElement>(null);
  // the part's still goes up first, then its own play button is pressed, inside the same tap so the browser allows the sound
  const play = (i: number) => {
    flushSync(() => setCur(i));
    player.current?.querySelector<HTMLButtonElement>("button")?.click();
    // on a phone the player stands above the list, sometimes out of sight
    player.current?.scrollIntoView({ block: "nearest" });
  };
  return (
    <div className={compact ? "fc fc-compact" : "fc"}>
      <div className="fc-player" ref={player}>
        {/* a new key per part, so each part starts from its own still */}
        <YouTubeFacade key={v.youtubeId} id={v.youtubeId} title={`${v.title} (${v.part})`} still={compact ? "sd" : "max"} />
      </div>
      <ol className="fc-parts" aria-label="The three parts of the course">
        {COURSE.map((c, i) => (
          <li key={c.youtubeId}>
            <button type="button" className="fc-part" aria-pressed={i === cur} onClick={() => play(i)}>
              <Play className="fc-part-icon" aria-hidden="true" />
              <span>
                <span className="fc-part-title">
                  <span className="sr-only">Play </span>
                  {c.title}
                </span>
                <span className="fc-part-meta">
                  <span>{c.part} ·</span> <span>{c.minutes} min</span>
                </span>
              </span>
            </button>
          </li>
        ))}
      </ol>
      {!compact && (
        <div className="fc-doors">
          <Link href="/contact?path=stage" className="mpe-btn mpe-btn-gold">
            Bring a workshop to your village
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
          <Link href="/speaking" className="mpe-btn mpe-btn-ghost">
            My talks and formats
          </Link>
        </div>
      )}
    </div>
  );
}
