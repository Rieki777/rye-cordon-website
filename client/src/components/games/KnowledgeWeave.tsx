/*
 * "The game that remembers": a small playable model of Rye's thesis. A village
 * needs six practices to keep playing. In people's heads, a practice lives
 * only as long as someone at the table knows it (and Rye knows most of them).
 * Woven together, each one is also written in a codex, one living book, so
 * people can come and go. Tap a player to send them away or bring them back.
 *
 * What happens and what is said lives in weave.ts; this is the board. It is
 * HTML (real buttons, real text) with the threads drawn behind it in the
 * board's own pixels. Styles: games.css, prefix kw-. No em-dashes.
 */

import { useEffect, useLayoutEffect, useReducer, useRef, useState, type CSSProperties } from "react";
import { Link } from "wouter";
import { RotateCcw, UserPlus } from "lucide-react";
import { ALL, PRACTICES, alive, fresh, list, names, nextTick, other, play, type Mode } from "./weave";

type Point = [number, number];
/** a thread: where it starts, its two handles, where it ends */
type Thread = [Point, Point, Point, Point];

/* ---------- where everything stands on the board, in its own pixels ---------- */

function plan(w: number) {
  const wide = w >= 560;
  // how wide a practice's label may grow without touching the next one, and the room it keeps from the board's edge
  const label = wide ? Math.min(112, (w - 44) / ALL - 4) : Math.min(98, (0.4 * w - 10.4) / 1.4);
  const edge = 8 + label / 2;
  return {
    wide,
    label,
    h: wide ? 440 : 420,
    // under the players' names
    from: wide ? 124 : 104,
    // a wide board sets the practices in one row, a phone in two
    bead: (i: number): Point =>
      wide ? [22 + ((i + 0.5) / ALL) * (w - 44), 200 + (i % 2) * 32] : [edge + (i / (ALL - 1)) * (w - 2 * edge), i % 2 ? 236 : 160],
    // under the lowest practice's name, where every thread turns toward the book
    turn: wide ? 290 : 284,
    book: wide ? 312 : 324,
    page: (i: number) => w / 2 + (i - 2.5) * (wide ? 34 : 27),
  };
}

const curve = ([a, b, c, d]: Thread) => `M${a.join(" ")}C${b.join(" ")} ${c.join(" ")} ${d.join(" ")}`;

/** a small light that travels a thread into the book, over and over. It only ever moves by transform. */
function Spark({ thread: [a, b, c, d], color, delay }: { thread: Thread; color: string; delay: number }) {
  const ref = useRef<HTMLElement>(null);
  const key = [a, b, c, d].join();
  useEffect(() => {
    const el = ref.current;
    if (!el?.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const at = (t: number, k: 0 | 1) => (1 - t) ** 3 * a[k] + 3 * (1 - t) ** 2 * t * b[k] + 3 * (1 - t) * t * t * c[k] + t ** 3 * d[k];
    const frames = Array.from({ length: 15 }, (_, i) => {
      const t = i / 14;
      return { transform: `translate(${at(t, 0).toFixed(1)}px, ${at(t, 1).toFixed(1)}px)`, opacity: i === 0 || i === 14 ? 0 : 1 };
    });
    const run = el.animate(frames, { duration: 2300, delay, iterations: Infinity, easing: "linear" });
    return () => run.cancel();
    // the thread is a new array on every render; its numbers are what count
  }, [key, delay]);
  return <i ref={ref} className="kw-spark" style={{ background: color }} />;
}

const MEEPLE =
  "M32 3.500c6 0 10.500 4.500 10.500 10.500 0 3-1 5-2.500 7 8 2 18 6 20 11 1 3-1 5-4 5H46c1 6 6 14 9 20 1 3 0 5-3 5H40c-2 0-3-1-4-3l-4-7-4 7c-1 2-2 3-4 3H12c-3 0-4-2-3-5 3-6 8-14 9-20H8c-3 0-5-2-4-5 2-5 12-9 20-11-1.500-2-2.500-4-2.500-7C21.500 8 26 3.500 32 3.500Z";

function Meeple({ wood: [face, side] }: { wood: [string, string] }) {
  return (
    <svg viewBox="0 0 70 72" aria-hidden="true">
      <path className="kw-gone" d={MEEPLE} />
      <g className="kw-body" strokeLinejoin="round">
        <path d={MEEPLE} transform="translate(4 6)" fill={side} stroke="#24261d" strokeWidth="2.600" />
        <path d={MEEPLE} transform="translate(2 3)" fill={side} />
        <path d={MEEPLE} fill={face} stroke="#24261d" strokeWidth="2.200" />
        <path d="M27 12c.500-2 2-3.500 4.500-4M12 31c3-2 7-4 11-5" fill="none" stroke="#fffdf6" strokeOpacity=".7" strokeWidth="2.600" strokeLinecap="round" />
      </g>
    </svg>
  );
}

/** the codex: an open book, with one line written for every practice woven in */
function Book({ codex }: { codex: string[] }) {
  return (
    <svg viewBox="0 0 240 92" aria-hidden="true" className="kw-book-art">
      <path d="M6 14h108l6 5 6-5h108v70H128l-8 5-8-5H6Z" fill="#2f5236" stroke="#24261d" strokeWidth="2" strokeLinejoin="round" />
      <path d="M14 9c36-7 78-6 106 7v66C92 71 50 70 14 77Z" fill="#fffdf6" stroke="#24261d" strokeWidth="1.600" strokeLinejoin="round" />
      <path d="M226 9c-36-7-78-6-106 7v66c28-11 70-12 106-5Z" fill="#fffdf6" stroke="#24261d" strokeWidth="1.600" strokeLinejoin="round" />
      {PRACTICES.map((p, i) => {
        const right = i > 2;
        const y = 25 + (i % 3) * 17;
        return (
          <g key={p.id} fill="none" strokeLinecap="round" strokeWidth="4.500">
            <path d={right ? `M134 ${y + 3}c24-6 52-8 80-6` : `M26 ${y - 3}c28-2 56 0 80 6`} stroke="#e4d9bd" strokeWidth="1.400" />
            <path className={`kw-line${codex.includes(p.id) ? " is-on" : ""}`} pathLength={1} d={right ? `M134 ${y + 3}c24-6 52-8 80-6` : `M26 ${y - 3}c28-2 56 0 80 6`} stroke={p.color} />
          </g>
        );
      })}
    </svg>
  );
}

const WAYS: Record<Mode, string> = { heads: "In people's heads", woven: "Woven together" };
const STATUS = { thriving: "Thriving", wobbling: "Wobbling", stalled: "Stalled", resting: "Resting" };

export default function KnowledgeWeave() {
  const [s, move] = useReducer(play, undefined, () => fresh("heads"));
  const { mode, players, codex, story, left } = s;
  const board = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const rye = useRef<HTMLButtonElement>(null);
  const [w, setW] = useState(340);
  const [seen, setSeen] = useState(false);

  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    setW(el.clientWidth);
    const size = new ResizeObserver(() => setW(el.clientWidth));
    size.observe(el);
    // the lights travel only while the board is on screen
    const sight = new IntersectionObserver(([e]) => setSeen(e.isIntersecting));
    sight.observe(el);
    return () => {
      size.disconnect();
      sight.disconnect();
    };
  }, []);

  // time passes only while there's something left to weave, to learn or to say
  const after = nextTick(s)?.after;
  useEffect(() => {
    if (after === undefined) return;
    const t = window.setTimeout(() => move({ do: "tick" }), after);
    return () => window.clearTimeout(t);
  }, [after, mode, players, codex]);

  const has = alive(s);
  const n = has.size;
  // an empty table rests when the codex kept the game. In people's heads nothing is left of it, and it stalls
  const status = !players.some((p) => p.present) && n ? "resting" : n === ALL ? "thriving" : n === ALL - 1 ? "wobbling" : "stalled";
  const ryeHere = players.some((p) => p.isRye && p.present);
  const at = plan(w);
  const px = (i: number) => ((i + 0.5) / players.length) * w;

  const known = players.flatMap((p, i) =>
    p.knows.map((k) => {
      const j = PRACTICES.findIndex((x) => x.id === k);
      const [x, y] = at.bead(j);
      const t: Thread = [[px(i), at.from], [px(i), at.from + (y - at.from) * 0.5], [x, y - (y - at.from) * 0.55], [x, y]];
      return { key: `${p.id}-${k}`, d: curve(t), color: PRACTICES[j].color, here: p.present };
    }),
  );
  const woven = PRACTICES.flatMap((p, i) => {
    if (mode !== "woven") return [];
    const [x, y] = at.bead(i);
    const to: Point = [at.page(i), at.book + 14];
    const t: Thread = [[x, y], [x, at.turn], [to[0], at.turn - 6], to];
    return [{ id: p.id, color: p.color, t, d: curve(t), on: codex.includes(p.id) }];
  });

  // one next step at a time, always beside the button you just pressed: the other way of playing, then your own village
  const both = left.heads !== undefined && left.woven !== undefined;
  const untried = !both && left[mode] !== undefined ? other(mode) : null;
  const tryOther = () => {
    move({ do: "mode", mode: other(mode) });
    // this button is gone now: the keyboard goes to the one beside it, and the board comes back if any of it is out of sight
    rye.current?.focus({ preventScroll: true });
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    board.current?.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
  };
  const next = both || (untried && !ryeHere);

  return (
    <div className="kw">
      {/* how to play comes before the board, for the eye on a phone and for the Tab key everywhere */}
      <div className="kw-modes" role="group" aria-label="Where the village's knowledge lives">
        {(["heads", "woven"] as const).map((m) => (
          <button key={m} type="button" aria-pressed={mode === m} className={untried === m ? "is-next" : ""} onClick={() => move({ do: "mode", mode: m })}>
            {WAYS[m]}
          </button>
        ))}
      </div>
      <div ref={board} className="kw-board">
        <div className="kw-well">
          <p className="kw-doing">How the village is doing</p>
          <p className={`kw-status is-${status}`}>
            {STATUS[status]} <span>{n} of 6</span>
          </p>
          <div className="kw-bar" aria-hidden="true">
            {PRACTICES.map((p) => (
              <i key={p.id} className={has.has(p.id) ? "is-on" : ""} style={{ "--c": p.color } as CSSProperties} />
            ))}
          </div>
        </div>

        <div ref={stage} className={`kw-stage is-${status}${at.wide ? " is-wide" : ""}`} style={{ height: at.h, "--label": `${at.label.toFixed(1)}px` } as CSSProperties}>
          <svg className="kw-threads" viewBox={`0 0 ${w} ${at.h}`} aria-hidden="true">
            {known.map((t) => (
              <path key={t.key} d={t.d} stroke={t.color} className={t.here ? "" : "is-cut"} />
            ))}
            {woven.map((t) => (
              <path key={t.id} d={t.d} stroke={t.color} pathLength={1} className={`kw-weave${t.on ? " is-on" : ""}`} />
            ))}
          </svg>
          {seen && woven.map((t, i) => t.on && <Spark key={t.id} thread={t.t} color={t.color} delay={700 + i * 260} />)}

          <ul className="kw-players" aria-label="At the table">
            {players.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className={`kw-player${p.present ? "" : " is-away"}${p.isRye ? " is-rye" : ""}`}
                  onClick={() => move({ do: "toggle", id: p.id })}
                  aria-label={`${p.name}, ${p.role}. ${p.knows.length ? `Knows ${list(names(p.knows), "and")}. ` : ""}${p.present ? "Send away" : "Away. Bring back"}`}
                >
                  <Meeple wood={p.wood} />
                  <span className="kw-name">{p.name}</span>
                  {!p.present && <span className="kw-away">away</span>}
                </button>
              </li>
            ))}
          </ul>

          <ul className="kw-practices" aria-label="The six practices the village runs on">
            {PRACTICES.map((p, i) => {
              const [x, y] = at.bead(i);
              const on = has.has(p.id);
              return (
                <li key={p.id} className={on ? "" : "is-lost"} style={{ left: x, top: y, "--c": p.color } as CSSProperties}>
                  <i aria-hidden="true" />
                  <span>
                    {p.label}
                    {!on && <em> lost</em>}
                  </span>
                  {mode === "woven" && codex.includes(p.id) && <span className="sr-only">, written in the codex</span>}
                </li>
              );
            })}
          </ul>

          <div className="kw-book" style={{ top: at.book }}>
            <Book codex={mode === "woven" ? codex : []} />
            <p>
              <span>Codex</span> {codex.length === 0 ? "nothing written yet" : `${codex.length} of 6 written`}
            </p>
          </div>
        </div>
      </div>

      <div className="kw-side">
        {/* before the story, so on a phone it sits right under the board and the press and what it does are seen together */}
        <div className="kw-go">
          <button ref={rye} type="button" className={`mpe-btn ${next ? "mpe-btn-ghost" : "mpe-btn-gold"}`} onClick={() => move({ do: "toggle", id: "rye" })}>
            {ryeHere ? "Send me on sabbatical" : "Bring me back"}
          </button>
          {both ? (
            <Link href="/work-with-me#village-title" className="kw-next">
              Want this for your village?
            </Link>
          ) : (
            next && (
              <button type="button" className="kw-next" onClick={tryOther}>
                {untried === "woven" ? "Now try it woven together" : "Now without the codex"}
              </button>
            )
          )}
        </div>
        <p className="kw-story" role="status">
          {story}
        </p>
        <div className="kw-acts">
          <button type="button" className="kw-small" onClick={() => move({ do: "invite" })}>
            <UserPlus aria-hidden="true" />
            Invite a player
          </button>
          <button type="button" className="kw-small" onClick={() => move({ do: "reset" })}>
            <RotateCcw aria-hidden="true" />
            Start over
          </button>
          <p>Tap any player to send them away.</p>
        </div>

        {/* the two endings, side by side: this is what the toy is for */}
        <div className="kw-ends">
          <h3 className="kw-label">What was left when I left</h3>
          <dl>
            {(["heads", "woven"] as const).map((m) => {
              const kept = left[m];
              return (
                <div key={m}>
                  <dt>{WAYS[m]}</dt>
                  <dd>
                    <span className="kw-pips" aria-hidden="true">
                      {PRACTICES.map((p, i) => (
                        <i key={p.id} className={kept !== undefined && i < kept ? "is-on" : ""} style={{ "--i": i } as CSSProperties} />
                      ))}
                    </span>
                    {kept === undefined ? "not played yet" : `${kept} of 6 still alive`}
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>
      </div>
    </div>
  );
}
