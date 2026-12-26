/*
 * One round of Guild Builder on /games: a tree on its land, a hand of plants,
 * and what became of the four you chose. It is the game from the gifts, made of
 * the same parts (gift/GuildBuilder.tsx), played for its own sake: no seeds, no
 * wheel, and another tree as often as you like.
 * GuildChapter.tsx asks for this file, and for the plant library behind it, when
 * somebody presses its button.
 * Styles: the parts in gift.css, and how they stand in the chapter in games.css
 * (gg-). Rye's voice. No em-dashes.
 */

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Link } from "wouter";
import { ArrowRight } from "lucide-react";
import { artFor, crownOf, GuildBoard, GuildHand, GuildRules, HandNote, JobsTold, LAYER_SHORT, SHORT, ThrivingGuild, useGuild } from "@/components/gift/GuildBuilder";
import { climateLabel, climateWord, GUILD_SPOTS, HELPER_LAYERS, JOBS, LAYERS_NEEDED, layerLabel, MAX_SCORE, missingLine, perfectLine, scoreGuild, scoreLine, type Deal } from "@/components/gift/guildPuzzle";
import { numWord } from "@/components/gift/rules";
import { stepTitle } from "@/components/gift/steps";
import { SPRITES } from "@/components/wedding/map/atlas";
import { siteBar } from "@/lib/siteBar";
import { dealRound, type Round } from "./guildRounds";
import "@/styles/gift.css";

export { nextRound, readRound, takeUp } from "./guildRounds";

/** the tree's crown, sharp enough for a board this large (scripts/guild-art.py) */
export const crownFile = (tree: Deal["tree"]) => `/images/games/crown-${crownOf(tree)?.replace(/\./g, "-")}.webp`;

/**
 * The pictures of a round, fetched ahead so that it is laid out whole. They don't hold the game up: a card that grows more than
 * half a second after its press is a jump, to the eye and to the browser that counts them, and from a quarter of a second on the
 * planting game is busy looking over the screen (LivingGround.tsx does after every click). So the late ones follow, each into its place.
 */
export function pictures(round: Round, pressed = performance.now()): Promise<unknown> {
  const { tree, hand } = dealRound(round);
  const sheets = new Set(hand.map(artFor).flatMap((name) => (name ? [`/images/space/${SPRITES[name].a}-sm.webp`] : [])));
  const drawn = [crownFile(tree), ...sheets].map((src) => {
    const img = new Image();
    img.src = src;
    return img.decode().catch(() => undefined);
  });
  return Promise.race([Promise.all(drawn), new Promise((done) => window.setTimeout(done, pressed + 230 - performance.now()))]);
}

/** scroll only when what has just changed starts out of sight: under the site bar, or lower than `low` of the window */
function bring(el: Element | null | undefined, low: number) {
  const top = el?.getBoundingClientRect().top ?? 0;
  if (top < siteBar() || top > window.innerHeight * low) el?.scrollIntoView({ behavior: "instant", block: "start" });
}

export default function GuildRound({
  round,
  asked,
  onChange,
  onAnother,
  onFold,
}: {
  round: Round;
  /** where somebody pressed for this round, so the focus comes along: on the quiet card, or after the round before. One that is only found again moves nothing */
  asked: "card" | "round" | null;
  onChange: (round: Round) => void;
  onAnother: () => void;
  /** the hand is about to fold away, or to come back, under the finger */
  onFold: () => void;
}) {
  const deal = useMemo(() => dealRound(round), []); // eslint-disable-line react-hooks/exhaustive-deps -- a new round is a new game (its key)
  const { land, tree, hand } = deal;
  const treeName = tree.name.toLowerCase();
  const guild = useGuild(deal, round);
  const { picked, chosen, full, result, told, over, claimed, claimedLayers } = guild;
  const board = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const planted = !!result;
  // nine points can be had with three good plants and one that froze: then the game counts, and doesn't say that all are at home
  const perfect = result?.score === MAX_SCORE;
  const atHome = !!result?.verdicts.every((v) => v.lives);
  // what the plants told so far have earned together
  const points = result ? scoreGuild(chosen.slice(0, told), land).score : 0;

  // the step in the history follows every choice
  const kept = useRef(onChange);
  kept.current = onChange;
  useEffect(() => kept.current({ ...round, picked, planted }), [picked, planted]); // eslint-disable-line react-hooks/exhaustive-deps

  // each part starts at its title, for the eye, the keyboard and a screen reader
  const from = useRef(asked);
  useLayoutEffect(() => {
    const pressed = from.current;
    from.current = "round";
    if (!pressed) return;
    title.current?.focus({ preventScroll: true });
    // dealt from the card, it stands where the pressed button stood. After that the tree comes back into view with it
    if (pressed === "card") return bring(title.current, 0.85);
    const stage = board.current?.parentElement;
    bring(stage && getComputedStyle(stage).display === "grid" ? stage : board.current, 0.25);
  }, [planted]);

  const left = GUILD_SPOTS - chosen.length;
  const words = !result ? "" : perfect && atHome ? perfectLine(tree) : `${scoreLine(result)}${result.jobs.size < JOBS.length ? ` ${missingLine(result)}` : ""}`;
  // what a screen reader hears as it happens
  const said = !result
    ? `${chosen.length} of ${GUILD_SPOTS} chosen. The cards claim ${claimed.size} of ${JOBS.length} jobs and ${Math.min(LAYERS_NEEDED, claimedLayers.size)} of ${LAYERS_NEEDED} layers.`
    : over
      ? words
      : told > 0
        ? result.verdicts[told - 1].line
        : "";

  return (
    <>
      <GuildBoard
        ref={board}
        tree={tree}
        guild={guild}
        crown={<img src={crownFile(tree)} alt="" width={256} height={256} decoding="async" />}
      >
        {over && result?.jobs.has("pollinators") && <Bees />}
      </GuildBoard>
      <p className="sr-only" role="status">
        {said}
      </p>

      {result ? (
        <>
          <div key="told" className="gg-words">
            <h3 ref={title} {...stepTitle} className="mpe-display gm-h3">
              {over ? `${result.score} of ${MAX_SCORE}` : "In the ground"}
            </h3>
            <span className={`gg-points${points === MAX_SCORE ? " is-full" : ""}`} aria-hidden="true">
              {Array.from({ length: MAX_SCORE }, (_, k) => (
                <i key={k} className={k < points ? "is-on" : undefined} />
              ))}
            </span>
            {/* every line has its place from the first moment, so nothing moves while they are told one by one */}
            <ul className="gf-verdicts">
              {result.verdicts.map((v, k) => (
                <li key={v.card.id} className={`${v.lives ? "is-lives" : "is-dies"}${told > k ? " is-told" : ""}`}>
                  <span aria-hidden="true">{v.lives ? "✓" : "✕"}</span>
                  <span>{v.line}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className={`gg-end${over ? " is-told" : ""}`}>
            <p className="gg-score">{words}</p>
            <div className="jr-actions">
              <button type="button" className="mpe-btn mpe-btn-gold" onClick={onAnother}>
                Deal me another tree
              </button>
              {!perfect && (
                <button
                  type="button"
                  className="mpe-btn mpe-btn-ghost"
                  onClick={() => {
                    onFold();
                    guild.again();
                  }}
                >
                  Try this one again
                </button>
              )}
            </div>
            {/* what failed is what to trade first: somebody who learns from it keeps the plants that thrived */}
            {!perfect && <ThrivingGuild {...deal} guild={guild} trade={[...result.verdicts].sort((a, b) => Number(a.lives) - Number(b.lives)).map((v) => v.card)} />}
            <p className="gg-on">
              In Space of Love you can plant guilds like these on land of your own.{" "}
              <Link href="/space" className="mpe-link mpe-link-solo">
                Open Space of Love
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </p>
          </div>
        </>
      ) : (
        <>
          <div key="dealt" className="gg-words">
            <h3 ref={title} {...stepTitle} className="mpe-display gm-h3">
              A guild for the <span className="mpe-gold-text">{treeName}</span>
            </h3>
            <p className="gf-say">
              This {treeName} stands on{" "}
              <strong>
                {climateWord(land.climate)} land, zone {land.zone}
              </strong>
              . Choose {numWord(GUILD_SPOTS)} plants for its foot.
            </p>
            {round.turn === 1 && !guild.known.length ? (
              <Rules />
            ) : (
              <details className="gf-more">
                <summary>How it works</summary>
                <Rules />
              </details>
            )}
            <JobsTold />
          </div>
          <div className="gg-table">
            <div className="gg-hand">
              <GuildHand tree={tree} hand={hand} guild={guild} />
              <HandNote tree={tree} hand={hand} />
            </div>
            <div className="gg-bar">
              <p className="gg-land">
                {tree.name}{" "}
                <strong>
                  {climateLabel(land.climate)}, zone {land.zone}
                </strong>
              </p>
              <p className="gf-bar-say">What your cards say they do</p>
              <ul className="gf-pips gg-jobs" aria-label="Jobs the chosen cards claim">
                {JOBS.map((j) => (
                  <li key={j.job} className={claimed.has(j.job) ? "is-on" : undefined}>
                    <span className="gg-short">{SHORT[j.job]}</span>
                    <span className="gg-long">{j.title}</span>
                    <span className="sr-only">{claimed.has(j.job) ? ", covered" : ", open"}</span>
                  </li>
                ))}
              </ul>
              <ul className="gf-pips is-layers" aria-label="Layers">
                {HELPER_LAYERS.map((l) => (
                  <li key={l} className={claimedLayers.has(l) ? "is-on" : undefined}>
                    <span className="gg-short">{LAYER_SHORT[l]}</span>
                    <span className="gg-long">{layerLabel(l)}</span>
                    <span className="sr-only">{claimedLayers.has(l) ? ", covered" : ", open"}</span>
                  </li>
                ))}
              </ul>
              {/* always in its place, saying what comes next: the hand never moves under a finger when the fourth is chosen */}
              <button
                type="button"
                className={`mpe-btn gg-go ${full ? "mpe-btn-gold" : "is-waiting"}`}
                aria-disabled={!full || undefined}
                onClick={() => {
                  if (!full) return;
                  onFold();
                  guild.plant();
                }}
              >
                {full ? "Plant the guild" : `Choose ${numWord(left)}${left < GUILD_SPOTS ? " more" : ""}`}
              </button>
            </div>
          </div>
        </>
      )}
    </>
  );
}

/** a guild that calls the pollinators is heard: they fly a few times around the tree, and settle */
const Bees = () => (
  <span className="gg-bees" aria-hidden="true">
    {[0, 1, 2].map((i) => (
      <i key={i}>
        <svg viewBox="-14 -12 28 24">
          <g fill="#fffdf6" fillOpacity=".85" stroke="#3c3c32" strokeWidth=".8">
            <ellipse cx="1" cy="-6.500" rx="3.400" ry="5.600" transform="rotate(24 1 -6.500)" />
            <ellipse cx="1" cy="6.500" rx="3.400" ry="5.600" transform="rotate(-24 1 6.500)" />
          </g>
          <ellipse cx="-2" rx="9" ry="4.900" fill="#ecb23e" stroke="#24261d" strokeWidth="1.100" />
          <path d="M-7-3.900V3.900M-3-4.800V4.800M1-4.700V4.700" stroke="#2e261c" strokeWidth="1.900" />
          <circle cx="8" r="3.600" fill="#2e261c" />
        </svg>
      </i>
    ))}
  </span>
);

const Rules = () => (
  <>
    <GuildRules />
    <p className="gf-small">
      A job or a layer is a point, and {numWord(MAX_SCORE)} is a perfect guild. A few of these plants would harm the tree, and their cards won't say so.
    </p>
  </>
);
