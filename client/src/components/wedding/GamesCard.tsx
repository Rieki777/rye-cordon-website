/*
 * Space of Love's card on /games. It sits with the games but says plainly
 * that it is an app for the land you will love for life, with no score. It
 * points to /space, where the wedding rite and the design map both live.
 * Rye's voice. No em-dashes.
 */

import { Link } from "wouter";
import { Eyebrow, Reveal } from "@/components/games/GameSections";
import { DOOR, SPACE } from "@shared/wedding/copy";

export default function WeddingFeature() {
  return (
    <section id="wedding-rite" className="mpe-section scroll-mt-20">
      <div className="fj-page container">
        <Reveal>
          <Eyebrow>An app to live in, with no score to win</Eyebrow>
          <h2 className="mpe-display text-4xl sm:text-5xl max-w-3xl">{SPACE.title}</h2>
          <p className="mpe-soft text-lg leading-relaxed mt-5 max-w-2xl">
            Design the land you will love for life, and marry it. Plan a wedding that ends with everyone you love planting it at dawn, marry a
            land with the person you already love, or begin a homestead design on your own. I built it from the books I love most.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/space" className="mpe-btn mpe-btn-gold whitespace-nowrap">
              Open Space of Love
            </Link>
            <Link href="/games/wedding/sample" className="mpe-btn mpe-btn-ghost whitespace-nowrap">
              {DOOR.sample}
            </Link>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
