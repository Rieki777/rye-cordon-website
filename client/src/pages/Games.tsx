/*
 * /games: every game in play, how Rye builds them, and the demo.
 * Rye's voice. No em-dashes.
 */

import { useEffect } from "react";
import { motion, useReducedMotion } from "framer-motion";
import WeaveCanvas from "@/components/games/WeaveCanvas";
import KnowledgeWeave from "@/components/games/KnowledgeWeave";
import {
  AmoraFeature,
  BuildSteps,
  Eyebrow,
  FinalCTA,
  GamesGrid,
  PlaySection,
  ShipFeature,
} from "@/components/games/GameSections";

export default function Games() {
  const reduce = useReducedMotion();
  useEffect(() => {
    const prev = document.title;
    document.title = "The games in play | multiplayer.earth";
    return () => {
      document.title = prev;
    };
  }, []);

  return (
    <div className="mpe mpe-grain">
      <section className="relative min-h-[72svh] flex items-end overflow-hidden">
        <div className="absolute inset-0 opacity-80">
          <WeaveCanvas />
        </div>
        <div className="relative z-10 container pt-32 pb-16 md:pb-20 pointer-events-none">
          <motion.div
            initial={reduce ? false : { opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
          >
            <Eyebrow>The games in play</Eyebrow>
            <h1 className="mpe-display text-5xl sm:text-7xl md:text-8xl max-w-4xl">
              Villages, ships and <span className="mpe-gold-text">the engine</span> underneath.
            </h1>
            <p className="mpe-soft text-lg md:text-xl leading-relaxed mt-6 max-w-2xl">
              Collaborative, economic and financial governance games, played for real by people who want to live in a
              civilization grounded in love, truth and freedom. Here's every game I'm in right now, and how I build them.
            </p>
          </motion.div>
        </div>
      </section>
      <GamesGrid id="all-games" />
      <AmoraFeature />
      <ShipFeature />
      <BuildSteps />
      <PlaySection>
        <KnowledgeWeave />
      </PlaySection>
      <FinalCTA />
    </div>
  );
}
