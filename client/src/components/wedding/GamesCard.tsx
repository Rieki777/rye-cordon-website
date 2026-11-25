/*
 * The wedding rite's card on /games. It sits with the games but says plainly
 * that it is a rite to live, with no score. Rye's voice. No em-dashes.
 */

import { Link } from "wouter";
import { Eyebrow, Reveal } from "@/components/games/GameSections";
import { DOOR } from "@shared/wedding/copy";

export default function WeddingFeature() {
  return (
    <section id="wedding-rite" className="mpe-section scroll-mt-20">
      <div className="fj-page container">
        <Reveal>
          <Eyebrow>A rite to live, with no score to win</Eyebrow>
          <h2 className="mpe-display text-4xl sm:text-5xl max-w-3xl">{DOOR.title}</h2>
          <p className="mpe-soft text-lg leading-relaxed mt-5 max-w-2xl">
            Two people design their land together, tree by tree. Everyone they love brings a piece of it, and at dawn they all plant at
            once. I built a companion for that year, drawn from the books I love most.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/games/wedding" className="mpe-btn mpe-btn-gold whitespace-nowrap">
              Open the wedding rite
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
