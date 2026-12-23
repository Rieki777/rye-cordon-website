/*
 * "The game that remembers": a small playable model of Rye's thesis. A village
 * needs six practices to keep playing. In people's heads, a practice lives
 * only as long as someone at the table knows it (and Rye knows most of them).
 * Woven together, each one is also written in a codex, one living book, so
 * people can come and go. Tap a player to send them away or bring them back.
 *
 * The board is HTML (real buttons, real text) with the threads drawn behind it
 * in the board's own pixels. Styles: games.css, prefix kw-. No em-dashes.
 */

import { useEffect, useLayoutEffect, useReducer, useRef, useState, type CSSProperties } from "react";
import { Link } from "wouter";
import { ArrowRight, RotateCcw, UserPlus } from "lucide-react";

type Mode = "heads" | "woven";
type Point = [number, number];
/** a thread: where it starts, its two handles, where it ends */
type Thread = [Point, Point, Point, Point];

interface Player {
  id: string;
  name: string;
  role: string;
  /** the wood it's cut from: the face and the side */
  wood: [string, string];
  knows: string[];
  present: boolean;
  isRye?: boolean;
  isNew?: boolean;
}

const PRACTICES = [
  { id: "decide", label: "How we decide", color: "#e8b04a" },
  { id: "treasury", label: "The treasury", color: "#a87646" },
  { id: "ledger", label: "The ledger", color: "#8b7fc0" },
  { id: "water", label: "Water and soil", color: "#3f8583" },
  { id: "welcome", label: "Welcoming newcomers", color: "#6b9a4a" },
  { id: "quests", label: "The quest board", color: "#d8879a" },
];
const ALL = PRACTICES.length;

const START: Player[] = [
  { id: "ana", name: "Ana", role: "gardener", wood: ["#8fa86a", "#5c7a3f"], knows: ["water"], present: true },
  { id: "kai", name: "Kai", role: "builder", wood: ["#a87646", "#6b4726"], knows: ["water", "quests"], present: true },
  { id: "rye", name: "Rye", role: "game designer", wood: ["#e8b04a", "#b57a22"], knows: ["decide", "treasury", "ledger", "welcome", "quests"], present: true, isRye: true },
  { id: "mira", name: "Mira", role: "steward", wood: ["#4f9a98", "#235553"], knows: ["welcome"], present: true },
  { id: "leo", name: "Leo", role: "bookkeeper", wood: ["#a79bd6", "#6a5ea0"], knows: ["ledger"], present: true },
];

const NEWCOMERS = [
  { id: "nia", name: "Nia" },
  { id: "tomas", name: "Tomás" },
];

const INTRO: Record<Mode, string> = {
  heads: "Right now the village's know-how lives in people's heads, and most of it in mine. Send me on sabbatical and see what happens.",
  woven:
    "Now everything the village knows gets woven into a codex, one living book anyone can read. Watch the threads flow into it, then send me away.",
};

interface State {
  mode: Mode;
  players: Player[];
  /** the practices written in the codex */
  codex: string[];
  story: string;
  /** how many practices were still alive when Rye left, each way of playing */
  left: Partial<Record<Mode, number>>;
}

type Move = { do: "tick" } | { do: "toggle"; id: string } | { do: "invite" } | { do: "mode"; mode: Mode } | { do: "reset" };

const list = (items: string[], word: "and" | "or") =>
  items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} ${word} ${items[items.length - 1]}`;

const names = (ids: string[]) => PRACTICES.filter((p) => ids.includes(p.id)).map((p) => p.label.toLowerCase());

const COUNT = ["none", "one", "two", "three", "four"];

/** what nobody can do any more, kept short: the board already shows every name */
const nobody = (lost: string[]) =>
  lost.length === ALL ? "any of it" : lost.length > 3 ? `${lost[0]}, ${lost[1]} or ${COUNT[lost.length - 2]} more practices` : list(lost, "or");

/** what the village can still do: what the people here know, and what the codex holds */
const alive = (s: Pick<State, "mode" | "players" | "codex">) =>
  new Set([...(s.mode === "woven" ? s.codex : []), ...s.players.filter((p) => p.present).flatMap((p) => p.knows)]);

/** the next thing time brings: a practice woven into the codex, or something a newcomer learns */
function nextTick(s: State): State | null {
  if (s.mode === "woven") {
    const k = s.players.filter((p) => p.present).flatMap((p) => p.knows).find((x) => !s.codex.includes(x));
    if (k) {
      const codex = [...s.codex, k];
      if (codex.length < ALL) return { ...s, codex };
      const ryeHere = s.players.some((p) => p.isRye && p.present);
      return { ...s, codex, story: `Every practice is in the codex. Anyone can pick up any thread now.${ryeHere ? " Go on, send me away." : ""}` };
    }
  }
  const learner = s.players.find((p) => p.present && p.isNew && p.knows.length < 2);
  if (!learner) return null;
  // without a codex they learn from whoever is here and has time (I don't)
  const teachers = s.players.filter((p) => p.present && p.id !== learner.id && !p.isRye);
  const k = (s.mode === "woven" ? s.codex : teachers.flatMap((p) => p.knows)).find((x) => !learner.knows.includes(x));
  if (!k) return null;
  const from = s.mode === "woven" ? "the codex" : teachers.find((p) => p.knows.includes(k))?.name;
  return {
    ...s,
    players: s.players.map((p) => (p.id === learner.id ? { ...p, knows: [...p.knows, k] } : p)),
    story: `${learner.name} learned ${names([k])[0]} from ${from}.`,
  };
}

/** what nobody at the table remembers and the codex doesn't hold */
const missing = (s: Pick<State, "mode" | "players" | "codex">) => {
  const still = alive(s);
  return names(PRACTICES.filter((p) => !still.has(p.id)).map((p) => p.id));
};

/** every line is written from the board as it stands after the move, so the story never says what isn't so */
function toggle(s: State, id: string): State {
  const who = s.players.find((p) => p.id === id);
  if (!who) return s;
  // in a woven village nobody leaves with a practice still only in their head: whatever isn't written yet is written first
  const hurried = s.mode === "woven" && who.present && s.codex.length < ALL;
  const codex = hurried ? [...new Set([...s.codex, ...s.players.filter((p) => p.present).flatMap((p) => p.knows)])] : s.codex;
  const next: State = { ...s, codex, players: s.players.map((p) => (p.id === id ? { ...p, present: !p.present } : p)) };
  const before = missing(s);
  const lost = missing(next);

  if (!who.present) {
    const back = before.filter((x) => !lost.includes(x));
    if (!s.players.some((p) => p.present) && s.mode === "woven") {
      next.story = `${who.isRye ? "I open" : `${who.name} opens`} the codex and ${who.isRye ? "start" : "starts"} to play. The village wakes up.`;
    } else if (lost.length) {
      next.story = `${who.isRye ? "I'm back, and it helps." : `${who.name} comes back.`} Still, nobody here remembers ${nobody(lost)}.`;
    } else if (!who.isRye) {
      next.story = back.length ? `${who.name} is back, and so ${back.length > 1 ? "are" : "is"} ${list(back, "and")}.` : `${who.name} comes back to the table.`;
    } else {
      next.story =
        s.mode === "woven"
          ? "I'm back. In a woven game I come home to a village that kept playing."
          : back.length
            ? "I'm back, and the village can move again. Everything still runs through me."
            : "I'm back at the table.";
    }
    return next;
  }

  if (who.isRye) next.left = { ...s.left, [s.mode]: ALL - lost.length };
  if (!next.players.some((p) => p.present)) {
    next.story =
      s.mode === "woven"
        ? "Everyone has gone home. The codex remembers every practice, and it waits for someone to play."
        : "Everyone has gone home, and everything they knew went with them.";
  } else if (lost.length) {
    next.story = `${who.isRye ? "I step away" : `${who.name} steps away`}. Nobody left remembers ${nobody(lost)}. ${lost.length >= 2 ? "The game stalls." : "The game wobbles."}`;
  } else if (!who.isRye) {
    next.story = hurried
      ? `Everyone writes down the last of what they know, and ${who.name} steps away. Nothing is lost. The game keeps playing.`
      : `${who.name} steps away. Nothing is lost. The game keeps playing.`;
  } else if (hurried) {
    next.story = "I write down the last of what I know and step away. The codex holds all of it. Play continues without me.";
  } else {
    next.story =
      s.mode === "woven"
        ? "I step away for a season. The codex holds everything I knew. Play continues without me."
        : "I step away for a season. Someone else still knows every practice. Play continues without me.";
  }
  return next;
}

/** what a newcomer finds when they sit down */
function welcome(s: State, name: string) {
  const anyone = s.players.some((p) => p.present);
  if (s.mode === "woven") {
    return anyone ? `${name} joins and learns straight from the codex.` : `${name} opens the codex and starts to play. The village wakes up.`;
  }
  if (!anyone) return `${name} joins an empty table. There's nobody left to learn from.`;
  if (s.players.some((p) => p.isRye && p.present)) {
    return `${name} joins. They can only learn from whoever is here and has time to teach, and I'm too stretched to teach anyone.`;
  }
  const lost = missing(s);
  if (lost.length === ALL) return `${name} joins. Nobody at the table remembers how the village runs, so there's nothing to learn.`;
  return `${name} joins. The people here can teach what they know.${lost.length ? ` Nobody can teach ${nobody(lost)}.` : ""}`;
}

const fresh = (mode: Mode, left: State["left"] = {}): State => ({ mode, players: START, codex: [], story: INTRO[mode], left });

function play(s: State, move: Move): State {
  switch (move.do) {
    case "tick":
      return nextTick(s) ?? s;
    case "toggle":
      return toggle(s, move.id);
    case "invite": {
      const n = NEWCOMERS[s.players.length - START.length];
      if (!n) return { ...s, story: "The table is full for now." };
      return {
        ...s,
        players: [...s.players, { ...n, role: "newcomer", wood: ["#f3e6c8", "#c9b88f"], knows: [], present: true, isNew: true }],
        story: welcome(s, n.name),
      };
    }
    case "mode":
      return move.mode === s.mode ? s : fresh(move.mode, s.left);
    case "reset":
      return fresh("heads");
  }
}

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

const STATUS = { thriving: "Thriving", wobbling: "Wobbling", stalled: "Stalled", resting: "Resting" };

export default function KnowledgeWeave() {
  const [s, move] = useReducer(play, undefined, () => fresh("heads"));
  const { mode, players, codex, story, left } = s;
  const stage = useRef<HTMLDivElement>(null);
  const weaveBtn = useRef<HTMLButtonElement>(null);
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

  // time passes only while there's something left to weave or to learn
  const waiting = nextTick(s) !== null;
  useEffect(() => {
    if (!waiting) return;
    const t = window.setTimeout(() => move({ do: "tick" }), mode === "woven" && codex.length < ALL ? 720 : 1900);
    return () => window.clearTimeout(t);
  }, [waiting, mode, players, codex]);

  const has = alive(s);
  const n = has.size;
  const status = !players.some((p) => p.present) ? "resting" : n === ALL ? "thriving" : n === ALL - 1 ? "wobbling" : "stalled";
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

  /** the second half of the toy: switch over, and on a phone go back up to where it can be seen */
  const weaveNow = () => {
    move({ do: "mode", mode: "woven" });
    weaveBtn.current?.focus({ preventScroll: true });
    if (at.wide) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    weaveBtn.current?.parentElement?.scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" });
  };

  const both = left.heads !== undefined && left.woven !== undefined;

  return (
    <div className="kw">
      <div className="kw-board">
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
                    {!on && <em>lost</em>}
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
        <div className="kw-modes" role="group" aria-label="Where the village's knowledge lives">
          <button type="button" aria-pressed={mode === "heads"} onClick={() => move({ do: "mode", mode: "heads" })}>
            In people's heads
          </button>
          <button
            ref={weaveBtn}
            type="button"
            aria-pressed={mode === "woven"}
            className={left.heads !== undefined && left.woven === undefined && mode === "heads" ? "is-next" : ""}
            onClick={() => move({ do: "mode", mode: "woven" })}
          >
            Woven together
          </button>
        </div>
        {/* before the story, so on a phone it sits right under the board and the press and what it does are seen together */}
        <div className="kw-go">
          <button type="button" className="mpe-btn mpe-btn-gold" onClick={() => move({ do: "toggle", id: "rye" })}>
            {ryeHere ? "Send me on sabbatical" : "Bring me back"}
          </button>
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
        </div>

        {/* the two endings, side by side: this is what the toy is for */}
        <div className="kw-ends">
          <h3 className="kw-label">What was left when I left</h3>
          <dl>
            {(["heads", "woven"] as const).map((m) => {
              const kept = left[m];
              return (
                <div key={m} className={kept === undefined ? "is-open" : ""}>
                  <dt>{m === "heads" ? "In people's heads" : "Woven together"}</dt>
                  <dd>
                    <span className="kw-pips" aria-hidden="true">
                      {PRACTICES.map((p, i) => (
                        <i key={p.id} className={kept !== undefined && i < kept ? "is-on" : ""} />
                      ))}
                    </span>
                    {kept === undefined ? "not played yet" : `${kept} of 6 still alive`}
                  </dd>
                </div>
              );
            })}
          </dl>
          {both ? (
            <Link href="/work-with-me#village" className="mpe-link mpe-link-solo">
              Want this for your village?
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          ) : (
            left.heads !== undefined &&
            mode === "heads" && (
              <button type="button" className="kw-next" onClick={weaveNow}>
                Now try it woven together
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
}
