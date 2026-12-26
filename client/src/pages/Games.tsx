/*
 * /games: the board. Every game I'm in is a wooden piece standing on it: press
 * one on the title card to walk to its story, or play one of the two small ones
 * that live right here: 60 seconds of a village, or a guild for a fruit tree.
 * Home is the trailer; this page is each game's whole story, how Rye builds
 * them, and the years behind it. The pieces are pictures in images/games.
 * Styles: styles/games.css. Rye's voice. No em-dashes.
 */

import { ArrowDown } from "lucide-react";
import { Clearing, JournalCard, JournalHead, JournalPage } from "@/components/journal/Journal";
import GuildChapter from "@/components/games/GuildChapter";
import KnowledgeWeave from "@/components/games/KnowledgeWeave";
import {
  AmoraStory,
  Board,
  BuildSteps,
  CivicsStory,
  EngineStory,
  GamesHand,
  QuestLog,
  ShipStory,
  SpaceStory,
  YourMove,
} from "@/components/games/GameSections";

export default function Games() {
  return (
    <JournalPage className="gm">
      <JournalHead
        className="gm-head"
        eyebrow="The games in play"
        title={
          <>
            Villages, ships and <span className="mpe-gold-text">the engine</span> underneath.
          </>
        }
        lede="Economic, governance and financial games that people play for real, to live in a civilization built on love, truth and freedom."
        actions={
          <>
            <a href="#play" className="mpe-btn mpe-btn-gold">
              Play the 60-second game
              <ArrowDown className="w-4 h-4" aria-hidden="true" />
            </a>
            <a href="#guild" className="mpe-link mpe-link-solo">
              Or plant a guild for a fruit tree
              <ArrowDown className="w-4 h-4" aria-hidden="true" />
            </a>
          </>
        }
        art={<Board />}
      />

      <JournalCard
        id="play"
        width={1160}
        className="gm-play"
        eyebrow="Play it · 60 seconds"
        title={
          <>
            The game that <span className="mpe-gold-text">remembers.</span>
          </>
        }
        intro={
          <p>
            My latest obsession is weaving games on top of living knowledge bases. Most communities quietly depend on one or two
            people who hold everything in their heads. When they burn out or move on, the game collapses. Try it both ways.
          </p>
        }
      >
        <KnowledgeWeave />
      </JournalCard>

      <GamesHand />
      <AmoraStory />
      <ShipStory />
      <Clearing />
      <CivicsStory />
      <EngineStory />
      <GuildChapter />
      <SpaceStory />
      <BuildSteps />
      <QuestLog />
      <YourMove />
    </JournalPage>
  );
}
