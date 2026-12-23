/*
 * Rye teaching: his intro course on DAO design and tokenomics. One player,
 * and the three parts beside it; picking a part swaps the player. Nothing
 * loads from YouTube until someone presses play. Rye's voice, no dashes.
 */
import { useState } from "react";
import { Link } from "wouter";
import { ArrowRight, Play } from "lucide-react";
import YouTubeFacade from "@/components/YouTubeFacade";
import { COURSE } from "@/data/course";
import "@/styles/course.css";

export default function FeaturedCourse({ compact = false }: { compact?: boolean }) {
  const [cur, setCur] = useState(0);
  const v = COURSE[cur];
  return (
    <div className={compact ? "fc fc-compact" : "fc"}>
      <div className="fc-player">
        {/* a new key per part, so switching parts shows that part's thumbnail first */}
        <YouTubeFacade key={v.youtubeId} id={v.youtubeId} title={`${v.title} (${v.part})`} hd />
      </div>
      <ol className="fc-parts" aria-label="The three parts of the course">
        {COURSE.map((c, i) => (
          <li key={c.youtubeId}>
            <button type="button" className="fc-part" aria-current={i === cur ? "true" : undefined} onClick={() => setCur(i)}>
              <Play className="fc-part-icon" aria-hidden="true" />
              <span>
                <span className="fc-part-title">{c.title}</span>
                <span className="fc-part-meta mpe-mono">
                  {c.part} · {c.minutes} min
                </span>
              </span>
            </button>
          </li>
        ))}
      </ol>
      {!compact && (
        <div className="flex flex-wrap gap-3 mt-5">
          <Link href="/contact?path=stage" className="mpe-btn mpe-btn-gold">
            Bring a workshop to your village <ArrowRight className="w-4 h-4" />
          </Link>
          <Link href="/speaking" className="mpe-btn mpe-btn-ghost">
            My talks and formats
          </Link>
        </div>
      )}
    </div>
  );
}
