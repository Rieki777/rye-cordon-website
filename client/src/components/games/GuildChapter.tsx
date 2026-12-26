/*
 * Guild Builder on /games: a small puzzle among the big games. The chapter
 * stands quiet, a painting and one button. A press deals a tree right there:
 * the painting becomes the board, the words become the game. Its code, the plant
 * library behind it and the painted plants are asked for only then.
 *
 * An open game is a step in the history, as a film is: Back puts it away and
 * stays on the page. The step holds the round itself, so whoever comes back from
 * Space of Love, or reloads, finds the game as it was left.
 * Styles: styles/games.css (gg-). Rye's voice. No em-dashes.
 */

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import { X } from "lucide-react";
import { Eyebrow } from "@/components/journal/Journal";
import { askOnce, waiting, type Line } from "@/lib/chunkReload";
import { siteBar } from "@/lib/siteBar";
import type { Round } from "./guildRounds";
import { GUILD } from "./guildWords";
import "@/styles/games.css";

type Game = typeof import("./GuildRound");
const load = askOnce(() => import("./GuildRound"));
/** the game's code, once it has arrived in this visit */
let game: Game | null = null;
/** the round that was put away last: the next press deals another tree */
let last: Round | null = null;
/** what this step of the history says of the game: its round, when it is open here (`asked`: somebody has only asked for it so far, over a dead line) */
const held = () => (history.state as { guild?: Partial<Round> & { asked?: boolean } } | null)?.guild;
/** a round that a reload found again, but that couldn't open by itself: the next press takes it up as it was left */
let left: ReturnType<typeof held>;
const hold = (guild: unknown) => {
  try {
    history.replaceState({ ...history.state, guild }, "");
  } catch {
    /* Safari takes a hundred of these in half a minute, then none for a while: the game goes on without */
  }
};

/**
 * Around every change of the card. The second tap of a double tap belongs to the button that has just gone: it must not
 * press what took its place (`hush`), nor plant a flower where the game has just folded away, so the land between the cards
 * takes no taps for a moment. And the browser's own scroll anchoring holds on to what is being exchanged, and moves the page
 * by the height of it: it lets go meanwhile (each part brings itself into view where it has to).
 */
let changed = -Infinity;
let rest = 0;
const quietly = () => {
  changed = performance.now();
  const { style } = document.documentElement;
  const land = document.getElementById("guild")?.parentElement;
  land?.setAttribute("data-no-sprout", "");
  style.overflowAnchor = "none";
  window.clearTimeout(rest);
  rest = window.setTimeout(() => {
    land?.removeAttribute("data-no-sprout");
    style.overflowAnchor = "";
  }, 600);
};

/** (a press of the keyboard or a screen reader has no count, and is always meant) */
const hush = (e: MouseEvent) => {
  if (!e.detail || performance.now() - changed > 450) return;
  e.preventDefault();
  e.stopPropagation();
};

const inSight = (el: HTMLElement | null) => {
  const r = el?.getBoundingClientRect();
  return !!r && r.bottom > siteBar() && r.top < window.innerHeight;
};

/** what the card says while the game is on its way, and when it doesn't arrive */
const WAITS: Record<Line | "lost", string> = {
  asking: "Setting out the garden.",
  lost: "The garden didn't arrive. Try once more.",
  dead: "You're offline. I'll set it out as soon as you're back on the network.",
  still: "Still no signal. I'll set it out as soon as you're back on the network.",
};

export default function GuildChapter() {
  const card = useRef<HTMLElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const painting = useRef<HTMLImageElement>(null);
  // `asked`: where somebody pressed for it, so the focus goes along. A game that is only found again moves nothing
  const [open, setOpen] = useState<{ round: Round; asked: "card" | "round" | null; was?: string } | null>(() => {
    const round = game && game.readRound(held());
    return round && { round, asked: null };
  });
  /** the round as it stands while it is played (the step in the history follows it) */
  const now = useRef<Round | null>(open?.round ?? null);
  /** the address it was opened at: any other one is another place, and none of the game's business */
  const address = useRef("");
  const [line, setLine] = useState<Line | "lost">();
  const [wait] = useState(() => waiting(setLine));
  const here = useRef(true);
  const closing = useRef(false);
  const closed = useRef(false);

  const show = (round: Round, asked: "card" | "round" | null) => {
    quietly();
    now.current = round;
    address.current = window.location.href;
    setOpen({ round, asked, was: painting.current?.currentSrc });
  };

  const deal = async () => {
    if (line === "asking") return;
    if (line) {
      // its files were lost: the page is loaded fresh as soon as the site answers, and the game opens on it
      if (!held()) history.pushState({ ...history.state, guild: { ...left, asked: true } }, "");
      return wait.begin(true);
    }
    const pressed = performance.now();
    // (somebody quick with the keyboard presses it while the page still glides there)
    const seen = inSight(button.current);
    setLine("asking");
    try {
      game = await load();
      const round = game.takeUp(held() ?? left, last);
      await game.pictures(round, pressed);
      if (!here.current) return;
      setLine(undefined);
      // whoever has walked on along the page meanwhile is left in peace: the next press deals at once
      if (seen && !inSight(button.current)) return;
      if (held()) hold(round);
      else history.pushState({ ...history.state, guild: round }, "");
      left = undefined;
      show(round, "card");
    } catch {
      if (here.current) setLine("lost");
    }
  };

  const putAway = () => {
    last = now.current;
    now.current = null;
    closing.current = false;
    closed.current = true;
    quietly();
    setOpen(null);
  };
  const close = () => {
    if (closing.current) return; // a second press must not go back a page
    if (!held()) return putAway(); // a link to another place on this page has added a step of its own since
    closing.current = true;
    history.back();
    // a browser that doesn't take the step back: the button does what it says all the same
    window.setTimeout(() => {
      if (!closing.current || !here.current) return;
      hold(undefined);
      putAway();
    }, 700);
  };

  useEffect(() => {
    here.current = true;
    address.current = window.location.href;
    const onPop = () => {
      if (now.current) {
        if (window.location.href !== address.current) return;
        if (held() && !closing.current) hold(now.current);
        else putAway();
      } else if (game) {
        // Forward, onto the step it was open on
        const round = game.readRound(held());
        if (round) show(round, null);
      }
    };
    window.addEventListener("popstate", onPop);
    return () => {
      here.current = false;
      last = now.current ?? last;
      wait.end();
      window.removeEventListener("popstate", onPop);
    };
    // (it only touches refs, and what is said is said once)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // the step says that the game is open, and its code has yet to come: the page was loaded anew
  useEffect(() => {
    if (now.current || !held()) return;
    let moved = false;
    const hands = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
    const onHand = () => void (moved = true);
    for (const e of hands) window.addEventListener(e, onHand, { passive: true });
    /** not now: this step lets go of the round, and the button takes it up */
    const later = () => {
      left = held() ?? left;
      hold(undefined);
    };
    void (async () => {
      try {
        game = await load();
        const round = game.readRound(held()) ?? game.nextRound();
        await game.pictures(round);
        if (!here.current || now.current) return;
        // a reader who moves first wins, and nothing opens over what they read: a game that was only asked for may have a reader by now who has walked on
        if (moved || !held() || (held()?.asked && !inSight(button.current))) return later();
        hold(round);
        // the page is back where it was left. The game grows above and around that place, so it is held
        const y = window.scrollY;
        flushSync(() => show(round, null));
        window.scrollTo({ top: y, behavior: "instant" });
      } catch {
        later();
      }
    })().finally(() => hands.forEach((e) => window.removeEventListener(e, onHand)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // put away: the focus goes back to the button it came from, and the card stands where it can be seen
  useLayoutEffect(() => {
    const back = button.current;
    if (open || !closed.current || !back) return;
    closed.current = false;
    back.focus({ preventScroll: true });
    const top = card.current?.getBoundingClientRect().top ?? 0;
    if (top < siteBar() || top > window.innerHeight / 2) card.current?.scrollIntoView({ behavior: "instant", block: "start" });
    // whoever plays with the keyboard has to see where they are, even in a window lower than the card
    if (back.matches(":focus-visible") && back.getBoundingClientRect().bottom > window.innerHeight) back.scrollIntoView({ behavior: "instant", block: "center" });
  }, [open]);

  const Play = open && game ? game.default : null;
  return (
    <section
      ref={card}
      id="guild"
      aria-labelledby="guild-title"
      className={`ex-card jr-card ex-center gm-ch gg${open ? " is-open" : ""}`}
      style={{ "--ex-w": "72.5rem", "--c": "#3d6429", "--was": open?.was && `url("${open.was}")` } as CSSProperties}
      onClickCapture={hush}
    >
      {/* the way here from the card before, and the piece: as every chapter has them (GameSections.tsx) */}
      <span className="gm-walk" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span className="gm-stand" aria-hidden="true">
        <img src="/images/games/piece-guild.svg" alt="" width={132} height={140} loading="lazy" decoding="async" className="gm-piece" />
      </span>
      <div className="gg-in">
        <header>
          <Eyebrow>{GUILD.eyebrow}</Eyebrow>
          <div className="gm-ch-title">
            <h2 id="guild-title" className="mpe-display">
              {GUILD.name}
            </h2>
          </div>
          <p className="mpe-serif-italic gm-ch-line">{GUILD.line}</p>
        </header>
        {open && (
          <button type="button" className="gg-close" onClick={close} aria-label="Put the game away">
            <X aria-hidden="true" />
          </button>
        )}
        {Play && open ? (
          <Play
            key={open.round.seed}
            round={open.round}
            asked={open.asked}
            onChange={(round) => {
              now.current = round;
              if (held()) hold(round);
            }}
            onAnother={() => {
              const round = game!.nextRound(now.current);
              if (held()) hold(round);
              show(round, "round");
            }}
            onFold={quietly}
          />
        ) : (
          <>
            <img
              ref={painting}
              className="gg-painting"
              src="/images/games/guild-tree.webp"
              srcSet="/images/games/guild-tree-sm.webp 480w, /images/games/guild-tree.webp 880w"
              sizes="(min-width: 960px) 400px, 336px"
              alt="An apple tree from above on a green meadow, with chives, nasturtiums, comfrey and clover around its foot and a straw hive close by"
              width={880}
              height={880}
              loading="lazy"
              decoding="async"
            />
            <div className="gg-words gm-text">
              <p>{GUILD.about}</p>
              <div className="jr-actions">
                <button ref={button} type="button" className="mpe-btn mpe-btn-gold gg-deal" onClick={() => void deal()} aria-disabled={line === "asking" || undefined}>
                  {line && line !== "asking" ? "Try again" : GUILD.start}
                </button>
              </div>
              <p className="gg-line" role="status">
                {line && <span key={line}>{WAITS[line]}</span>}
              </p>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
