/*
 * Before the wheel: each person plays one small game or both, and every seed
 * they gather is a spin. Nobody can lose: every gift comes with one spin.
 */

import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { GuildScene, MeadowScene } from "./art";
import { askOnce } from "@/lib/chunkReload";
import { GiftTitle, isLong, Present } from "./GiftHead";
import { gamesEach, playersOf, playsOf, readSeeds, seedsKey, turnsOf, vault, type GiftConfig, type SeedRecord } from "./giftLink";
import { capital, MAX_SEEDS, numWord, seedWord, spinWord, type GameId } from "./rules";
import { stepTitle, useArrive } from "./steps";

// the games (and the plant library one of them reads) arrive after the first screen, while the visitor is choosing
const loadGuild = askOnce(() => import("./GuildBuilder"));
const loadBees = askOnce(() => import("./PollinatorFlight"));
const GuildBuilder = lazy(loadGuild);
const PollinatorFlight = lazy(loadBees);

export type GameProps = {
  /** the moment the result is known: it is saved before anything shows, so a reload can't lose it or buy another try */
  onResult: (seeds: number, line: string) => void;
  /** the player has seen it and moves on */
  onDone: () => void;
};

export default function Gate({ gift, onSeeds }: { gift: GiftConfig; onSeeds: (spins: number) => void }) {
  const turns = turnsOf(gift);
  const each = gamesEach(gift);
  const people = playsOf(gift);
  const players = playersOf(gift);
  const [rec, setRec] = useState<SeedRecord | null>(() => readSeeds(gift.id));
  const [game, setGame] = useState<GameId | null>(null);
  // the harvest card shows after each turn, and again if the page was reloaded before it was put away
  const [harvest, setHarvest] = useState(() => !!rec?.open);
  // the first thing on the page is simply there; every step after it was asked for, and takes the focus
  const [moved, setMoved] = useState(false);
  const played = rec ? (rec.played ?? 1) : 0;

  const personOf = (turn: number) => Math.floor(turn / each);
  const whoAt = (turn: number) => players?.[personOf(turn)];
  const save = (next: SeedRecord) => {
    vault.set(seedsKey(gift.id), next);
    setRec(next);
  };

  const result = (seeds: number, line: string) => {
    const got = Math.max(0, Math.min(MAX_SEEDS, seeds));
    const rounds = [...(rec?.rounds ?? (rec ? [rec.seeds] : [])), got];
    save({ seeds: rounds.reduce((a, b) => a + b, 0), line, played: rounds.length, rounds, games: [...(rec?.games ?? []), game ?? "guild"], open: true });
  };
  const done = () => {
    setMoved(true);
    setGame(null);
    setHarvest(true);
  };
  const pick = (g: GameId) => {
    setMoved(true);
    setGame(g);
  };
  // every gift comes with at least one spin, even after a harvest of none
  const spins = Math.max(1, rec?.seeds ?? 0);
  // stop playing at any point: the games end for good, and the seeds so far go to the wheel
  const stop = () => {
    save({ ...(rec ?? { seeds: 0, line: "", rounds: [], games: [] }), played: turns, open: undefined });
    onSeeds(spins);
  };
  const stopping = { onStop: stop, stopLabel: `Go to the wheel now (${spins} spin${spins === 1 ? "" : "s"})` };

  if (game) {
    const Game = game === "guild" ? GuildBuilder : PollinatorFlight;
    return (
      <>
        <h1 className="sr-only">
          <GiftTitle gift={gift} />
        </h1>
        <Suspense fallback={<div className="ex-card gf-card gf-wait" aria-busy="true"><p className="mpe-soft">Setting out the garden.</p></div>}>
          <Game onResult={result} onDone={done} />
        </Suspense>
      </>
    );
  }

  if (harvest && rec) {
    const more = played < turns;
    const now = whoAt(played - 1);
    const then = whoAt(played);
    const samePerson = more && personOf(played) === personOf(played - 1);
    return (
      <>
        <h1 className="sr-only">
          <GiftTitle gift={gift} />
        </h1>
        <Harvest
          arriving={moved}
          seeds={rec.rounds?.[rec.rounds.length - 1] ?? rec.seeds}
          total={rec.seeds}
          slots={turns * MAX_SEEDS}
          who={now}
          line={rec.line}
          next={
            more
              ? samePerson
                ? { line: `${now ? `${now}, now` : "Now"} play the other game.`, button: "The other game" }
                : { line: `Now it's ${then ?? "the next player"}'s turn to play.`, button: `${then ?? "Next player"}'s turn` }
              : undefined
          }
          onGo={() => {
            save({ ...rec, open: undefined });
            setMoved(true);
            if (more) setHarvest(false);
            else onSeeds(spins);
          }}
          {...(more ? stopping : {})}
        />
      </>
    );
  }

  // a person who plays both games is offered only the one they have not played yet
  const theirs = each > 1 ? (rec?.games ?? []).slice(personOf(played) * each, played) : [];
  const who = whoAt(played);
  const turn = turns > 1 ? `${who ? `${who}'s turn` : `Game ${played + 1}`}${each > 1 && who ? ` · game\u00a0${(played % each) + 1}\u00a0of\u00a0${each}` : ""} · play\u00a0${played + 1}\u00a0of\u00a0${turns}` : undefined;
  const chooser = <GameChooser key={played} onPick={pick} people={people} each={each} played={theirs} turn={turn} arriving={moved} {...stopping} />;
  if (played > 0)
    return (
      <>
        <h1 className="sr-only">
          <GiftTitle gift={gift} />
        </h1>
        {chooser}
      </>
    );
  return (
    <div className="gf-gate">
      <Present title={<GiftTitle gift={gift} />} long={isLong(gift)} foot={<PickLink />}>
        <p>Play a little game, earn your spins, and see what the wheel has for you.</p>
      </Present>
      {chooser}
    </div>
  );
}

/** on a short phone the present fills the first screen, so it carries a way down to the games (gift.css hides it elsewhere) */
const PickLink = () => (
  <button
    type="button"
    className="mpe-link gf-link gf-pick"
    onClick={() => {
      const title = document.getElementById("gf-gate-title");
      title?.closest("section")?.scrollIntoView({ block: "start" });
      title?.focus({ preventScroll: true });
    }}
  >
    Pick your game
  </button>
);

/* ---------- the chooser ---------- */

function GameChooser({ onPick, turn, people, each, played, arriving, onStop, stopLabel }: { onPick: (g: GameId) => void; turn?: string; people: number; each: number; played: GameId[]; arriving: boolean; onStop: () => void; stopLabel: string }) {
  const turns = people * each;
  const title = useArrive<HTMLHeadingElement>(arriving);
  useEffect(() => {
    // a quiet word ahead to both games, so pressing Play never waits
    const t = window.setTimeout(() => {
      void loadGuild().catch(() => undefined);
      void loadBees().catch(() => undefined);
    }, 900);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <section className="ex-card gf-card gf-chooser" aria-labelledby="gf-gate-title">
      <p className="jr-eyebrow gf-eyebrow">{turn ?? "Before the wheel"}</p>
      <h2 ref={title} {...stepTitle} id="gf-gate-title" className="gf-elven gf-h2">
        Earn your <span className="gf-accent">spins</span>
      </h2>
      <p className="gf-say">
        {turns > 1
          ? `${people > 1 ? "You each play" : "Play"} ${each > 1 ? "both games" : "one short game"}, one turn after the other. Every seed you gather is a spin: ${numWord(turns)} plays, up to ${spinWord(turns * MAX_SEEDS)}, and always at least one.`
          : "Every gift comes with one spin. Gather two seeds in one short game and you earn a second."}
      </p>
      <ul className="gf-games">
        <GameCard kind="Strategy" title="Guild Builder" art={<GuildScene />} done={played.includes("guild")} onPlay={() => onPick("guild")}>
          A real fruit tree on real land. Choose the four plants that help it thrive, and take your time.
        </GameCard>
        <GameCard kind="Arcade" title="Pollinator Flight" art={<MeadowScene />} done={played.includes("bees")} onPlay={() => onPick("bees")}>
          Fly a bee across a meadow for 30 seconds. Open the buds, and keep away from the dragonflies.
        </GameCard>
      </ul>
      <p className="gf-small">
        {played.length ? "One game played. Now the other one." : each > 1 ? "One try at each. Pick which to play first." : people > 1 ? "One try each, and you can each choose either game." : "You get one try, so pick the one that calls to you."}
      </p>
      <StopButton label={stopLabel} onStop={onStop} />
    </section>
  );
}

function GameCard({ kind, title, art, onPlay, done, children }: { kind: string; title: string; art: ReactNode; onPlay: () => void; done: boolean; children: ReactNode }) {
  return (
    <li className={`gf-game${done ? " is-done" : ""}`}>
      <div className="gf-game-art">{art}</div>
      <div className="gf-game-words">
        <p className="gf-kind">{kind}</p>
        <h3 className="gf-elven gf-h3">{title}</h3>
        <p>{children}</p>
      </div>
      {done ? (
        <p className="gf-played">Played</p>
      ) : (
        <button type="button" className="mpe-btn mpe-btn-gold gf-play" onClick={onPlay} aria-label={`Play ${title}`}>
          Play
        </button>
      )}
    </li>
  );
}

/** leave the games and spin with what has been gathered; asks once, since there is no coming back */
function StopButton({ label, onStop }: { label: string; onStop: () => void }) {
  const [sure, setSure] = useState<boolean | null>(null);
  const ask = useRef<HTMLParagraphElement>(null);
  const link = useRef<HTMLButtonElement>(null);
  // each press swaps this for the other, so the keyboard's place goes along
  useEffect(() => {
    if (sure !== null) (sure ? ask : link).current?.focus({ preventScroll: true });
  }, [sure]);
  if (!sure)
    return (
      <button ref={link} type="button" className="mpe-link gf-link" onClick={() => setSure(true)}>
        {label}
      </button>
    );
  return (
    <div className="gf-sure">
      <p ref={ask} {...stepTitle}>
        This closes the games for good. Off to the wheel?
      </p>
      <div className="gf-sure-ways">
        <button type="button" className="mpe-btn mpe-btn-ghost" onClick={onStop}>
          Yes, to the wheel
        </button>
        <button type="button" className="mpe-link gf-link" onClick={() => setSure(false)}>
          Back to the games
        </button>
      </div>
    </div>
  );
}

/* ---------- the seeds you gathered ---------- */

function Harvest({
  arriving,
  seeds,
  total,
  slots,
  who,
  line,
  next,
  onGo,
  onStop,
  stopLabel = "",
}: {
  arriving: boolean;
  /** gathered this turn */
  seeds: number;
  /** gathered across every turn so far */
  total: number;
  /** how many seeds every turn could have earned */
  slots: number;
  who?: string;
  line: string;
  /** what comes next, when another turn does */
  next?: { line: string; button: string };
  onGo: () => void;
  onStop?: () => void;
  stopLabel?: string;
}) {
  const title = useArrive<HTMLHeadingElement>(arriving);
  return (
    <section className="ex-card gf-card gf-harvest" aria-labelledby="gf-harvest-title">
      <p className="jr-eyebrow gf-eyebrow">{who ? `${who}'s harvest` : "Your harvest"}</p>
      <h2 ref={title} {...stepTitle} id="gf-harvest-title" className="gf-elven gf-h2">
        {who ? `${who} gathered` : "You gathered"} <span className="gf-accent">{seedWord(seeds)}</span>
      </h2>
      <div className="gf-seeds is-big" aria-hidden="true">
        {Array.from({ length: slots }, (_, i) => (
          <span key={i} className={`gf-seed${i < total ? " is-won" : ""}${i < total && i >= total - seeds ? " is-new" : ""}`} style={{ animationDelay: `${0.25 + Math.max(0, i - (total - seeds)) * 0.35}s` }} />
        ))}
      </div>
      {line && <p className="mpe-serif-italic gf-harvest-line">{line}</p>}
      <p className="gf-say">
        {next
          ? `${total === seeds ? "" : `${capital(seedWord(total))} so far. `}${next.line}`
          : `${total === seeds ? "" : `Together that's ${seedWord(total)}. `}${
              total === 0
                ? "No seeds this time, but every gift comes with one spin, and it's yours."
                : total === 1
                  ? `One seed is one spin, and it's yours.${slots === MAX_SEEDS ? " Two would have made a second." : ""}`
                  : `That's ${spinWord(total)}. After each one, keep the prize or give it up to spin again. The last spin is final.`
            }`}
      </p>
      <button type="button" className="mpe-btn mpe-btn-gold gf-go" onClick={onGo}>
        {next ? next.button : "To the wheel"}
      </button>
      {onStop && <StopButton label={stopLabel} onStop={onStop} />}
    </section>
  );
}
