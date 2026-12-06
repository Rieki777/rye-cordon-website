/*
 * 404 in the night world. Rye's voice. No em-dashes.
 */

import { Link } from "wouter";
import { ArrowRight } from "lucide-react";
import ScrollPainting from "@/components/ScrollPainting";

export default function NotFound() {
  return (
    <>
    <ScrollPainting painting="golden" />
    <div className="mpe lg-cards">
      <section className="relative min-h-[100svh] flex items-center">
        <div className="relative z-10 fj-page container fj-ruled my-32 pointer-events-none">
          <span className="fj-tape -top-3 left-10 -rotate-3" aria-hidden="true" />
          <p className="mpe-mono text-[0.75rem] mb-5 flex items-center gap-3" style={{ color: "var(--gold)" }}>
            <span className="h-px w-8" style={{ background: "currentColor", opacity: 0.6 }} />
            Off the map · 404
          </p>
          <h1 className="mpe-display text-5xl sm:text-7xl md:text-8xl max-w-4xl">
            You've wandered off the <span className="mpe-gold-text">map</span>.
          </h1>
          <p className="mpe-serif-italic text-2xl md:text-3xl mt-6 max-w-2xl mpe-soft">
            No waypoints out here. The trail is back the other way.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 mt-10 pointer-events-auto">
            <Link href="/" className="mpe-btn mpe-btn-gold">
              Back to the trailhead
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link href="/games" className="mpe-btn mpe-btn-ghost">
              See the games in play
            </Link>
          </div>
        </div>
      </section>
    </div>
    </>
  );
}
