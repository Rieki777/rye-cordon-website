/*
 * /games: every game in play, how Rye builds them, and the demo.
 * Rye's voice. No em-dashes.
 */

import { motion, useReducedMotion } from "framer-motion";
import ScrollPainting from "@/components/ScrollPainting";
import KnowledgeWeave from "@/components/games/KnowledgeWeave";
import WeddingFeature from "@/components/wedding/GamesCard";
import {
  AmoraFeature,
  BuildSteps,
  Eyebrow,
  FinalCTA,
  GamesGrid,
  PlaySection,
  QuestLog,
  ShipFeature,
} from "@/components/games/GameSections";

export default function Games() {
  const reduce = useReducedMotion();

  return (
    <>
    <ScrollPainting painting="golden" />
    <div className="mpe lg-cards">
      <section className="relative min-h-[80svh] flex items-center pt-28 pb-12">
        <div className="container">
          <motion.div
            initial={reduce ? false : { opacity: 1, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
            className="fj-page !mx-0 !w-full max-w-3xl fj-ruled"
          >
            <span className="fj-tape -top-3 left-10 -rotate-3" aria-hidden="true" />
            <Eyebrow>Field atlas · every game on the map</Eyebrow>
            <h1 className="mpe-display text-5xl sm:text-7xl md:text-[5.25rem]">
              Villages, ships and <span className="mpe-gold-text">the engine</span> underneath.
            </h1>
            <p className="mpe-soft text-lg md:text-xl leading-relaxed mt-6 max-w-2xl">
              Economic, governance and financial games that people play for real, to live in a civilization built on
              love, truth and freedom. Here is every game I'm in right now, and how I build them.
            </p>
          </motion.div>
        </div>
      </section>
      <GamesGrid />
      <AmoraFeature />
      <ShipFeature />
      <WeddingFeature />
      <BuildSteps />
      <QuestLog />
      <PlaySection>
        <KnowledgeWeave />
      </PlaySection>
      <FinalCTA />
    </div>
    </>
  );
}
