/*
 * Guild Builder, the strategy game: a fruit tree on a real piece of land, seen
 * from above, and a hand of plants to choose its four helpers from. The land,
 * the jobs and the layers stay in a bar at the top while the hand scrolls by.
 *
 * It is played in two places, made of the same parts: here in a gift, once, for
 * seeds (the page at the end of this file), and on /games for its own sake, as
 * often as somebody likes (components/games/GuildRound.tsx).
 */

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import { SPRITES } from "@/components/wedding/map/atlas";
import { thumbStyle } from "@/components/wedding/map/thumb";
import type { Layer } from "@shared/wedding/types";
import { INK } from "./flightArt";
import type { GameProps } from "./Gate";
import { climateLabel, climateWord, dealGuild, GUILD_SPOTS, guildSeeds, HELPER_LAYERS, JOBS, LAYERS_NEEDED, layerLabel, MAX_SCORE, missingLine, oneSwap, perfectLine, scoreGuild, scoreLine, type Card, type CoreJob, type Deal, type GuildResult, type Verdict } from "./guildPuzzle";
import { numWord, seedWord } from "./rules";
import { stepTitle, useArrive, useCalm } from "./steps";

/** the jobs in one word each, for the bar */
export const SHORT: Record<string, string> = { nitrogen: "Soil", mulch: "Mulch", "deep-roots": "Deep", pest: "Scent", pollinators: "Pollen", ground: "Cover" };
export const LAYER_SHORT: Partial<Record<Layer, string>> = { 3: "Shrub", 4: "Herb", 5: "Ground", 6: "Root" };

// the summer sheets only: the autumn crowns would dress a living tree in gold
const GREEN = Object.keys(SPRITES).filter((n) => ["leaf", "evergreen", "plants"].includes(SPRITES[n].a));
const HERBS = ["herb.basil", "herb.comfrey", "herb.sage", "herb.fern", "herb.mint"].filter((n) => n in SPRITES);
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
function nearest(kind: string, color: string): string | null {
  const want = rgb(color);
  const far = (n: string) => rgb(SPRITES[n].c).reduce((sum, v, i) => sum + (v - want[i]) ** 2, 0);
  return GREEN.filter((n) => SPRITES[n].k === kind).sort((a, b) => far(a) - far(b))[0] ?? null;
}
/** a plant's painting: its own when the sheet has one, else one that looks like its layer */
export function artFor({ id, layer, color }: Card): string | null {
  const words = id.split("-");
  const own = GREEN.find((n) => SPRITES[n].a === "plants" && words.includes(n.split(".")[1]));
  if (own) return own;
  // the herbs' paintings are close in color, so the name picks one: neighbors in the hand look different
  if (layer === 4 && HERBS.length) return HERBS[[...id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % HERBS.length];
  return nearest(layer < 3 ? "broad" : layer === 3 ? "shrub" : layer === 5 ? "cover" : "root", color);
}
/** the painted crown a tree wears, seen from above */
export const crownOf = (tree: Deal["tree"]) => nearest("broad", tree.colors.leaf);

function Sprite({ card, size }: { card: Card; size: number }) {
  const name = artFor(card);
  const style = name ? thumbStyle(name, size) : null;
  return (
    <span className="gf-sprite" style={{ width: size, height: size }} aria-hidden="true">
      {style ? <span style={style as CSSProperties} /> : <span className="gf-dot" style={{ background: card.color }} />}
    </span>
  );
}

// where the fruit hangs in the crown, from its middle, as a share of its width
const FRUIT = [
  [-0.24, -0.2],
  [0.06, -0.3],
  [0.27, -0.1],
  [-0.05, -0.02],
  [-0.31, 0.1],
  [0.2, 0.17],
  [-0.1, 0.27],
  [0.02, 0.13],
];

const REVEAL_MS = 520;

/* ---------- the parts both places are made of ---------- */

/** One round: the four chosen, what their cards claim, and what the land makes of them. `begun`: a round that is taken up again. */
export function useGuild({ land, hand }: Deal, begun?: { picked: string[]; planted: boolean }) {
  const calm = useCalm();
  const [picked, setPicked] = useState<string[]>(begun?.picked ?? []);
  const chosen = picked.flatMap((id) => hand.filter((c) => c.id === id));
  const full = chosen.length === GUILD_SPOTS;
  const [result, setResult] = useState<GuildResult | null>(() => (begun?.planted && full ? scoreGuild(chosen, land) : null));
  // the verdicts come one plant at a time, then the score
  const [told, setTold] = useState(result ? GUILD_SPOTS + 1 : 0);
  // what became of each plant the last time, for a guild that is changed and planted again
  const [known, setKnown] = useState<Verdict[]>([]);

  useEffect(() => {
    if (!result || told > GUILD_SPOTS) return;
    const t = window.setTimeout(() => setTold((k) => k + 1), told === 0 ? 700 : REVEAL_MS);
    return () => window.clearTimeout(t);
  }, [result, told]);

  return {
    picked,
    chosen,
    full,
    result,
    told,
    known,
    over: !!result && told > GUILD_SPOTS,
    // before planting, the bar counts every job and layer on the cards: whether each plant can live here is the player's to check
    claimed: new Set<CoreJob>(chosen.flatMap((c) => c.jobs)),
    claimedLayers: new Set<Layer>(chosen.filter((c) => HELPER_LAYERS.includes(c.layer)).map((c) => c.layer)),
    toggle(id: string) {
      if (result) return;
      setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < GUILD_SPOTS ? [...p, id] : p));
    },
    /** into the ground with them: what the land says, or null when there is nothing to plant */
    plant() {
      if (!full || result) return null;
      const r = scoreGuild(chosen, land);
      setResult(r);
      setTold(calm ? GUILD_SPOTS + 1 : 0);
      return r;
    },
    /** back to the hand with the same four, to trade some of them */
    again() {
      if (!result) return;
      setKnown(result.verdicts);
      setResult(null);
    },
  };
}
export type Guild = ReturnType<typeof useGuild>;

/** the tree from above, and the four spots at its foot */
export function GuildBoard({
  ref,
  tree,
  guild,
  crown,
  children,
}: {
  ref?: Ref<HTMLDivElement>;
  tree: Deal["tree"];
  guild: Guild;
  /** a sharper painting of the tree than the map's small one */
  crown?: ReactNode;
  /** what else is about */
  children?: ReactNode;
}) {
  const { chosen, result, told, known, over, toggle } = guild;
  const name = crown ? null : crownOf(tree);
  const crownStyle = name ? thumbStyle(name, 128) : null;
  return (
    <div ref={ref} className="gf-board" role="group" aria-label={`The ${tree.name.toLowerCase()}, with ${chosen.length} of ${GUILD_SPOTS} helpers at its foot`}>
      <span className={`gf-crown${over && result && result.score >= 5 ? " is-thriving" : ""}`} aria-hidden="true">
        {crown ?? (crownStyle ? <span style={crownStyle as CSSProperties} /> : null)}
        <svg viewBox="-50 -50 100 100">
          {FRUIT.map(([x, y]) => (
            <circle key={`${x}${y}`} cx={x * 100} cy={y * 100} r="5" fill={tree.colors.fruit ?? "#d9593f"} stroke={INK} strokeWidth="1.3" />
          ))}
        </svg>
      </span>
      {Array.from({ length: GUILD_SPOTS }, (_, k) => {
        const c = chosen[k];
        const v = result ? (told > k ? result.verdicts[k] : undefined) : known.find((x) => x.card.id === c?.id);
        return (
          <button
            key={k}
            type="button"
            className={`gf-spot is-${k}${c ? " is-full" : ""}${v ? (v.lives ? " is-lives" : " is-dies") : ""}`}
            onClick={() => c && toggle(c.id)}
            disabled={!c || !!result}
            aria-label={c ? (result ? c.name : `Take out ${c.name}${v ? (v.lives ? ", which thrived" : ", which did not thrive") : ""}`) : `Empty spot ${k + 1}`}
          >
            {c ? (
              <>
                <Sprite card={c} size={34} />
                <span className="gf-spot-name">{c.name}</span>
                {v && (
                  <span className="gf-spot-mark" aria-hidden="true">
                    {v.lives ? "✓" : "✕"}
                  </span>
                )}
              </>
            ) : (
              <span className="gf-spot-n" aria-hidden="true">
                {k + 1}
              </span>
            )}
          </button>
        );
      })}
      {children}
    </div>
  );
}

/** what makes a good guild */
export const GuildRules = () => (
  <ol className="gf-rules">
    <li>
      <strong>They have to live here.</strong> Check each one's zones and climate. A plant that dies does nothing.
    </li>
    <li>
      <strong>Cover all six jobs</strong> a guild does for its tree.
    </li>
    <li>
      <strong>Stack {numWord(LAYERS_NEEDED)} layers:</strong> shrub, herb, ground cover or root.
    </li>
  </ol>
);

/** the hand of plants. Each card says what a nursery label would, and no more */
export function GuildHand({ tree, hand, guild: { picked, full, toggle } }: Pick<Deal, "tree" | "hand"> & { guild: Guild }) {
  return (
    <ul className="gf-hand">
      {hand.map((c) => {
        const on = picked.includes(c.id);
        return (
          <li key={c.id}>
            <button type="button" className={`gf-plant${on ? " is-on" : ""}`} aria-pressed={on} onClick={() => toggle(c.id)} disabled={!on && full}>
              <Sprite card={c} size={44} />
              <span className="gf-plant-words">
                <span className="gf-plant-name">
                  {c.name}
                  {c.favorite && (
                    <span className="gf-fav">
                      <span aria-hidden="true"> ★</span>
                      <span className="sr-only">, a favorite with the {tree.name.toLowerCase()}</span>
                    </span>
                  )}
                </span>
                <span className="gf-plant-facts">
                  {layerLabel(c.layer)}, zones {c.zones[0]} to {c.zones[1]}
                  {c.annual ? ", sown each year" : ""}
                </span>
                <span className="gf-plant-facts">{c.climates.map(climateLabel).join(", ")}</span>
                <span className="gf-plant-jobs">{[jobNames(c), c.tell].filter(Boolean).join(" · ")}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
/** what the star and the plants of one year mean, for under the hand */
export const HandNote = ({ tree, hand }: Pick<Deal, "tree" | "hand">) => (
  <p className="gf-small">{hand.some((c) => c.favorite) ? `★ growers often plant this one with the ${tree.name.toLowerCase()}. ` : ""}Plants sown each year count too: they carry a guild while the others settle in.</p>
);

/** the six jobs, and how well the claim behind each is backed */
export const JobsTold = () => (
  <details className="gf-more">
    <summary>What each job does, and how sure growers are</summary>
    <dl>
      {JOBS.map((j) => (
        <div key={j.job}>
          <dt>
            {j.title} <span className="gf-strength">{j.strength}</span>
          </dt>
          <dd>{j.why}</dd>
        </div>
      ))}
    </dl>
  </details>
);

/** after a near miss: the one trade that was missing, and a guild that would have thrived. `trade` lists the chosen plants in the order they are tried for that trade */
export function ThrivingGuild({ land, hand, answer, guild: { picked, chosen }, trade = chosen }: Pick<Deal, "land" | "hand" | "answer"> & { guild: Guild; trade?: Card[] }) {
  const swap = useMemo(() => oneSwap(trade, hand, land), [picked]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <details className="gf-more">
      <summary>See a guild that thrives here</summary>
      {swap && (
        <p>
          You were one swap away: trade {swap.out.name.toLowerCase()} for {swap.into.name.toLowerCase()}, and it's perfect.
        </p>
      )}
      <ul className="gf-answer">
        {hand
          .filter((c) => answer.includes(c.id))
          .map((c) => (
            <li key={c.id}>
              <Sprite card={c} size={40} />
              <span>
                <strong>{c.name}</strong>
                {picked.includes(c.id) ? ", you found this one" : ""}
                {c.latin && <em className="gf-latin">{c.latin}</em>}
                <span className="gf-plant-facts">
                  {layerLabel(c.layer)}: {jobNames(c)}
                </span>
              </span>
            </li>
          ))}
      </ul>
    </details>
  );
}

const jobNames = (c: Card) => c.jobs.map((j) => JOBS.find((x) => x.job === j)!.title).join(" · ");

/* ---------- the game inside a gift ---------- */

export default function GuildBuilder({ onResult, onDone }: GameProps) {
  const title = useArrive<HTMLHeadingElement>(true);
  // one puzzle per visit: a real tree on a real piece of land, with a perfect answer hidden in the hand
  const deal = useMemo(() => dealGuild(), []);
  const { land, tree, hand } = deal;
  const treeName = tree.name.toLowerCase();
  const guild = useGuild(deal);
  const { chosen, full, result, told, over, claimed, claimedLayers } = guild;
  const board = useRef<HTMLDivElement>(null);
  const verdict = useRef<HTMLHeadingElement>(null);

  const plant = () => {
    const r = guild.plant();
    if (r) onResult(guildSeeds(r.score), r.score >= MAX_SCORE ? perfectLine(tree) : scoreLine(r));
  };

  // the hand folds away under the pressed button, so bring the tree back into view before anything is said
  useEffect(() => {
    if (!result) return;
    board.current?.scrollIntoView({ behavior: "instant", block: "start" });
    verdict.current?.focus({ preventScroll: true });
  }, [result]);

  return (
    <section className={`ex-card gf-card gf-guild${result ? " is-planted" : ""}`} aria-labelledby="gf-guild-title">
      <p className="jr-eyebrow gf-eyebrow">Strategy · Guild Builder</p>
      <h2 ref={title} {...stepTitle} id="gf-guild-title" className="gf-elven gf-h2">
        A guild for the <span className="gf-accent">{treeName}</span>
      </h2>
      {!result && (
        <>
          <p className="gf-say">
            This {treeName} stands on <strong>{climateWord(land.climate)} land, zone {land.zone}</strong>. Choose {numWord(GUILD_SPOTS)} plants for its foot.
          </p>
          <GuildRules />
          <p className="gf-small">
            A job or a layer is a point. Five points earn one seed, and a perfect {numWord(MAX_SCORE)} earns two. A few of these plants would harm the tree, and their cards won't say so.
          </p>
        </>
      )}

      <GuildBoard ref={board} tree={tree} guild={guild} />

      {result ? (
        <div className="gf-verdict">
          <h3 ref={verdict} {...stepTitle} className="gf-elven gf-h3">
            {over ? `${result.score} of ${MAX_SCORE}` : "In the ground"}
          </h3>
          <div aria-live="polite">
            <ul className="gf-verdicts">
              {result.verdicts.slice(0, told).map((v) => (
                <li key={v.card.id} className={v.lives ? "is-lives" : "is-dies"}>
                  <span aria-hidden="true">{v.lives ? "✓" : "✕"}</span>
                  <span>{v.line}</span>
                </li>
              ))}
            </ul>
            {over && (
              <p className="gf-say">
                {scoreLine(result)} {result.jobs.size < JOBS.length && `${missingLine(result)} `}
                {guildSeeds(result.score) ? `That's ${seedWord(guildSeeds(result.score))}.` : ""}
              </p>
            )}
          </div>
          {over && (
            <>
              <button type="button" className="mpe-btn mpe-btn-gold gf-go" onClick={onDone}>
                {guildSeeds(result.score) ? "Gather your seeds" : "On to the harvest"}
              </button>
              {result.score < MAX_SCORE && <ThrivingGuild {...deal} guild={guild} />}
            </>
          )}
        </div>
      ) : (
        <>
          <div className="gf-bar">
            <p className="gf-bar-land">
              <strong>{tree.name}</strong>
              <span>{climateLabel(land.climate)}</span>
              <span>zone {land.zone}</span>
              <span className="gf-bar-count" role="status">
                {chosen.length} of {GUILD_SPOTS}
                <span className="sr-only">
                  {" "}
                  chosen. The cards claim {claimed.size} of {JOBS.length} jobs and {Math.min(LAYERS_NEEDED, claimedLayers.size)} of {LAYERS_NEEDED} layers.
                </span>
              </span>
            </p>
            <p className="gf-bar-say">What your cards say they do</p>
            <ul className="gf-pips" aria-label="Jobs the chosen cards claim">
              {JOBS.map((j) => (
                <li key={j.job} className={claimed.has(j.job) ? "is-on" : undefined}>
                  {SHORT[j.job] ?? j.title}
                  <span className="sr-only">{claimed.has(j.job) ? ", covered" : ", open"}</span>
                </li>
              ))}
            </ul>
            <ul className="gf-pips is-layers" aria-label="Layers">
              {HELPER_LAYERS.map((l) => (
                <li key={l} className={claimedLayers.has(l) ? "is-on" : undefined}>
                  {LAYER_SHORT[l] ?? layerLabel(l)}
                  <span className="sr-only">{claimedLayers.has(l) ? ", covered" : ", open"}</span>
                </li>
              ))}
            </ul>
            {full && (
              <button type="button" className="mpe-btn mpe-btn-gold gf-plant-it" onClick={plant}>
                Plant the guild
              </button>
            )}
          </div>

          <GuildHand tree={tree} hand={hand} guild={guild} />
          <HandNote tree={tree} hand={hand} />
          <JobsTold />
        </>
      )}
    </section>
  );
}
