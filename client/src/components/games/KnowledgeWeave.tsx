/*
 * "The game that remembers": a small playable model of Rye's thesis.
 * A village needs six practices to keep playing. In "heads" mode each
 * practice lives only in the people who know it (most of it in Rye). In
 * "woven" mode every practice is woven into a shared codex, so players can
 * come and go and newcomers learn from the codex. Click a player to send
 * them away or bring them back. Rye's voice. No em-dashes.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, RotateCcw, UserPlus, Brain, Network } from "lucide-react";

type Mode = "heads" | "woven";

interface Practice {
  id: string;
  label: string;
  color: string;
}

interface Player {
  id: string;
  name: string;
  role: string;
  knows: string[];
  present: boolean;
  isRye?: boolean;
}

const PRACTICES: Practice[] = [
  { id: "decide", label: "How we decide", color: "#e8c27a" },
  { id: "treasury", label: "The treasury", color: "#f2a07b" },
  { id: "ledger", label: "The ledger", color: "#c9a7ff" },
  { id: "water", label: "Water and soil", color: "#7cc4ff" },
  { id: "welcome", label: "Welcoming newcomers", color: "#8fe3b0" },
  { id: "quests", label: "The quest board", color: "#ff9fc4" },
];

const START: Player[] = [
  { id: "rye", name: "Rye", role: "Game designer", knows: ["decide", "treasury", "ledger", "welcome", "quests"], present: true, isRye: true },
  { id: "ana", name: "Ana", role: "Gardener", knows: ["water"], present: true },
  { id: "kai", name: "Kai", role: "Builder", knows: ["water", "quests"], present: true },
  { id: "mira", name: "Mira", role: "Steward", knows: ["welcome"], present: true },
  { id: "leo", name: "Leo", role: "Bookkeeper", knows: ["ledger"], present: true },
];

const NEWCOMERS = ["Nia", "Tomás", "Ira", "Bea", "Jun"];
const MAX_PLAYERS = 9;

const VB = 600;
const C = VB / 2;
const RUNE_R = 118;
const PLAYER_R = 222;

const practiceById = Object.fromEntries(PRACTICES.map((p) => [p.id, p]));

function runePos(i: number) {
  const a = ((i * 60 - 90) * Math.PI) / 180;
  return { x: C + RUNE_R * Math.cos(a), y: C + RUNE_R * Math.sin(a) };
}

function playerPos(i: number, total: number) {
  const a = ((i * (360 / total) - 90) * Math.PI) / 180;
  return { x: C + PLAYER_R * Math.cos(a), y: C + PLAYER_R * Math.sin(a) };
}

function andList(items: string[]) {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function orList(items: string[]) {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} or ${items[items.length - 1]}`;
}

const INTRO: Record<Mode, string> = {
  heads:
    "Right now the village's know-how lives in people's heads, and most of it in mine. Tap Rye to send me on sabbatical and see what happens.",
  woven:
    "Now every practice gets woven into a shared codex as people play. Watch the threads flow to the center, then send Rye away.",
};

export default function KnowledgeWeave() {
  const [mode, setMode] = useState<Mode>("heads");
  const [players, setPlayers] = useState<Player[]>(START);
  const [codex, setCodex] = useState<string[]>([]);
  const [story, setStory] = useState(INTRO.heads);
  const [justWoven, setJustWoven] = useState<string | null>(null);
  // SVG text is in viewBox units; on a phone-width board scale it up so it stays legible.
  const boardRef = useRef<SVGSVGElement>(null);
  const [fs, setFs] = useState(1);
  useEffect(() => {
    const el = boardRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const w = e.contentRect.width;
      setFs(w < 380 ? 1.6 : w < 480 ? 1.35 : 1);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const present = players.filter((p) => p.present);
  const available = useMemo(() => {
    const s = new Set<string>(mode === "woven" ? codex : []);
    present.forEach((p) => p.knows.forEach((k) => s.add(k)));
    return s;
  }, [present, codex, mode]);

  const alive = available.size;
  const status = alive === 6 ? "thriving" : alive === 5 ? "wobbling" : "stalled";

  // The clock: weave practices into the codex, and teach newcomers.
  useEffect(() => {
    const id = window.setInterval(() => {
      if (mode === "woven") {
        // weave one practice that someone present knows but the codex lacks
        const holder = present.find((p) => p.knows.some((k) => !codex.includes(k)));
        if (holder) {
          const k = holder.knows.find((x) => !codex.includes(x))!;
          setCodex((c) => (c.includes(k) ? c : [...c, k]));
          setJustWoven(`${holder.id}:${k}`);
          if (codex.length + 1 === 6) {
            setStory("Every practice is woven into the codex. Anyone can pick up any thread now.");
          }
          return;
        }
      }
      // teach one newcomer one practice
      setPlayers((ps) => {
        const learner = ps.find((p) => p.present && p.knows.length < 2 && !p.isRye && !START.some((s) => s.id === p.id));
        if (!learner) return ps;
        const source =
          mode === "woven"
            ? codex
            : Array.from(
                new Set(ps.filter((p) => p.present && p.id !== learner.id && !p.isRye).flatMap((p) => p.knows)),
              );
        const next = source.find((k) => !learner.knows.includes(k));
        if (!next) return ps;
        return ps.map((p) => (p.id === learner.id ? { ...p, knows: [...p.knows, next] } : p));
      });
    }, mode === "woven" ? 750 : 1500);
    return () => window.clearInterval(id);
  }, [mode, present, codex]);

  const toggle = useCallback(
    (id: string) => {
      setPlayers((ps) => {
        const target = ps.find((p) => p.id === id)!;
        const next = ps.map((p) => (p.id === id ? { ...p, present: !p.present } : p));
        const nextAvail = new Set<string>(mode === "woven" ? codex : []);
        next.filter((p) => p.present).forEach((p) => p.knows.forEach((k) => nextAvail.add(k)));
        const lost = PRACTICES.filter((pr) => !nextAvail.has(pr.id)).map((pr) => pr.label.toLowerCase());

        if (target.present) {
          if (lost.length === 0) {
            const held = PRACTICES.filter((pr) => codex.includes(pr.id) && target.knows.includes(pr.id)).map((pr) =>
              pr.label.toLowerCase(),
            );
            setStory(
              target.isRye
                ? mode === "woven" && held.length
                  ? `I step away for a season. The codex still holds ${andList(held)}. Play continues without me.`
                  : "I step away for a season. Someone else still knows every practice. Play continues without me."
                : `${target.name} steps away. Nothing is lost. The game keeps playing.`,
            );
          } else {
            setStory(
              `${target.isRye ? "I step away" : `${target.name} steps away`}. Nobody left remembers ${orList(lost)}. ${
                lost.length >= 2 ? "The game stalls." : "The game wobbles."
              }`,
            );
          }
        } else {
          setStory(
            target.isRye
              ? mode === "woven"
                ? "I'm back. In a woven game I come home to a village that kept playing."
                : "I'm back, and the village can move again. Everything still runs through me."
              : `${target.name} comes back to the table.`,
          );
        }
        return next;
      });
    },
    [mode, codex],
  );

  const invite = () => {
    if (players.length >= MAX_PLAYERS) return;
    const name = NEWCOMERS[players.length - START.length] ?? `Player ${players.length + 1}`;
    setPlayers((ps) => [...ps, { id: name.toLowerCase(), name, role: "Newcomer", knows: [], present: true }]);
    setStory(
      mode === "woven"
        ? `${name} joins and learns straight from the codex.`
        : `${name} joins. They can only learn from whoever is here and has time to teach, and I'm too stretched to teach anyone.`,
    );
  };

  const switchMode = (m: Mode) => {
    if (m === mode) return;
    setMode(m);
    setPlayers(START);
    setCodex([]);
    setJustWoven(null);
    setStory(INTRO[m]);
  };

  const reset = () => {
    setPlayers(START);
    setCodex([]);
    setJustWoven(null);
    setStory(INTRO[mode]);
  };

  const statusCopy = {
    thriving: { label: "Thriving", color: "#2f6b45" },
    wobbling: { label: "Wobbling", color: "#8a5a1c" },
    stalled: { label: "Stalled", color: "#7a3a22" },
  }[status];

  return (
    <div className="grid lg:grid-cols-[1.15fr_1fr] gap-8 lg:gap-12 items-center">
      {/* Board */}
      <div className="relative mpe-card p-3 sm:p-5 overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-1 pb-3">
          <span className="mpe-mono text-[0.75rem] mpe-faint">Village vitality</span>
          <span className="mpe-chip mpe-mono" style={{ color: statusCopy.color }}>
            <span className="mpe-dot" />
            {statusCopy.label} {alive}/6
          </span>
        </div>
        <div className="flex gap-1 px-1 pb-4" aria-hidden="true">
          {PRACTICES.map((p) => (
            <div
              key={p.id}
              className="h-1.5 flex-1 rounded-full transition-all duration-500"
              style={{ background: available.has(p.id) ? p.color : "rgba(255,255,255,0.08)" }}
            />
          ))}
        </div>

        <svg ref={boardRef} viewBox={`0 0 ${VB} ${VB}`} className="w-full h-auto select-none" role="group" aria-label="Village board. Players around the edge, practices in the middle ring, the codex at the center.">
          <defs>
            <radialGradient id="kw-codex" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={status === "stalled" ? "#f3d9cf" : "#fbf3dc"} />
              <stop offset="100%" stopColor="#efe4cc" />
            </radialGradient>
          </defs>

          {/* orbit rings */}
          <circle cx={C} cy={C} r={PLAYER_R} fill="none" stroke="rgba(36,38,29,0.25)" strokeDasharray="2 6" />
          <circle cx={C} cy={C} r={RUNE_R} fill="none" stroke="rgba(36,38,29,0.15)" />

          {/* player to practice threads */}
          {players.map((pl, i) => {
            const pp = playerPos(i, Math.max(players.length, 5));
            return pl.knows.map((k) => {
              const ri = PRACTICES.findIndex((x) => x.id === k);
              const rp = runePos(ri);
              return (
                <line
                  key={`${pl.id}-${k}`}
                  x1={pp.x}
                  y1={pp.y}
                  x2={rp.x}
                  y2={rp.y}
                  stroke={practiceById[k].color}
                  strokeOpacity={pl.present ? 0.55 : 0.08}
                  strokeWidth={pl.isRye ? 1.6 : 1.2}
                  style={{ transition: "stroke-opacity .5s" }}
                />
              );
            });
          })}

          {/* practice to codex threads (woven) */}
          {mode === "woven" &&
            codex.map((k) => {
              const rp = runePos(PRACTICES.findIndex((x) => x.id === k));
              return (
                <line
                  key={`codex-${k}`}
                  x1={rp.x}
                  y1={rp.y}
                  x2={C}
                  y2={C}
                  stroke="#7a5230"
                  strokeOpacity={justWoven?.endsWith(k) ? 1 : 0.7}
                  strokeWidth={2}
                  className="mpe-flow"
                />
              );
            })}

          {/* codex */}
          <circle cx={C} cy={C} r={64} fill="url(#kw-codex)" stroke={mode === "woven" ? "#7a5230" : "rgba(36,38,29,0.5)"} strokeWidth={mode === "woven" ? 2 : 1} />
          {mode === "woven" && <circle cx={C} cy={C} r={74} fill="none" stroke="#7a5230" strokeOpacity={0.3} className="mpe-breathe" />}
          <text x={C} y={C - 6} textAnchor="middle" fill="#24261d" fontSize={15 * fs} fontFamily="JetBrains Mono, monospace" letterSpacing="3">
            {status === "stalled" ? "STALLED" : "CODEX"}
          </text>
          <text x={C} y={C + 6 + 14 * fs} textAnchor="middle" fill="rgba(36,38,29,0.7)" fontSize={13 * fs} fontFamily="JetBrains Mono, monospace">
            {mode === "woven" ? `${codex.length}/6 woven` : "empty"}
          </text>

          {/* practice runes */}
          {PRACTICES.map((p, i) => {
            const { x, y } = runePos(i);
            const on = available.has(p.id);
            return (
              <g key={p.id}>
                <circle cx={x} cy={y} r={on ? 15 : 12} fill={on ? p.color : "#f8f2e3"} stroke={p.color} strokeOpacity={on ? 1 : 0.35} strokeWidth={1.5} style={{ transition: "all .5s" }} />
                {on && <circle cx={x} cy={y} r={24} fill={p.color} opacity={0.14} />}
              </g>
            );
          })}

          {/* players */}
          {players.map((pl, i) => {
            const { x, y } = playerPos(i, Math.max(players.length, 5));
            const ring = pl.isRye ? "#7a5230" : "#24261d";
            return (
              <g
                key={pl.id}
                role="button"
                tabIndex={0}
                aria-label={`${pl.present ? pl.name : `${pl.name} (away)`}, ${pl.role}. ${pl.present ? "Press to send away." : "Press to bring back."}`}
                onClick={() => toggle(pl.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    toggle(pl.id);
                  }
                }}
                className="cursor-pointer outline-none [&:focus-visible>circle:first-child]:stroke-[3]"
                style={{ opacity: pl.present ? 1 : 0.62, transition: "opacity .4s" }}
              >
                <circle cx={x} cy={y} r={pl.isRye ? 31 : 26} fill={pl.isRye ? "#f6e3c4" : "#fbf7ec"} stroke={ring} strokeWidth={pl.isRye ? 2.5 : 1.5} strokeDasharray={pl.present ? undefined : "4 4"} />
                {pl.isRye && pl.present && <circle cx={x} cy={y} r={40} fill="#c9902f" fillOpacity={0.18} className="mpe-breathe" />}
                <text aria-hidden="true" x={x} y={y + 6} textAnchor="middle" fill={ring} fontSize={(pl.isRye ? 19 : 17) * Math.min(fs, 1.3)} fontFamily="DM Serif Display, serif">
                  {pl.name[0]}
                </text>
                <text x={x} y={y + (y > C ? 36 + 16 * fs : -(30 + 10 * fs))} textAnchor="middle" fill="#24261d" fontSize={16 * fs} fontFamily="DM Sans, sans-serif">
                  {pl.present ? pl.name : `${pl.name} (away)`}
                </text>
                {/* a finger-sized hit area (about 48px across on a phone), drawn in nothing */}
                <circle cx={x} cy={y} r={48} fill="transparent" aria-hidden="true" />
              </g>
            );
          })}
        </svg>
      </div>

      {/* Controls and story */}
      <div>
        <div role="group" aria-label="Where the knowledge lives" className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl border-[1.5px] border-[color:var(--ink)] bg-[color:var(--paper)] mb-6">
          {([
            { m: "heads" as Mode, label: "In heads", Icon: Brain },
            { m: "woven" as Mode, label: "Woven", Icon: Network },
          ]).map(({ m, label, Icon }) => (
            <button
              key={m}
              aria-pressed={mode === m}
              onClick={() => switchMode(m)}
              className={`flex items-center justify-center gap-2 min-h-[48px] rounded-xl text-sm font-semibold transition-all ${
                mode === m ? "bg-[color:var(--ink)] text-[color:var(--paper)]" : "text-[color:var(--ink-soft)] hover:text-[color:var(--ink)]"
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>

        <div className="mpe-card p-5 md:p-6 mb-6 min-h-[132px]">
          <p className="mpe-mono text-[0.75rem] mpe-gold mb-3">What's happening</p>
          <p className="text-lg leading-relaxed" aria-live="polite">
            {story}
          </p>
        </div>

        <ul className="grid grid-cols-2 gap-x-4 gap-y-2.5 mb-7 text-sm">
          {PRACTICES.map((p) => {
            const on = available.has(p.id);
            return (
              <li key={p.id} className="flex items-center gap-2.5" style={{ opacity: on ? 1 : 0.62 }}>
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: on ? p.color : "transparent", border: `1.5px solid ${p.color}` }} />
                <span className={on ? "" : "line-through"}>{p.label}</span>
                {mode === "woven" && codex.includes(p.id) && <BookOpen className="w-3.5 h-3.5 mpe-gold shrink-0" aria-label="woven" />}
              </li>
            );
          })}
        </ul>

        <div className="flex flex-wrap gap-3">
          <button onClick={() => toggle("rye")} className="mpe-btn mpe-btn-gold">
            {players.find((p) => p.id === "rye")?.present ? "Send Rye on sabbatical" : "Bring Rye back"}
          </button>
          <button
            onClick={invite}
            aria-disabled={players.length >= MAX_PLAYERS}
            className="mpe-btn mpe-btn-ghost aria-disabled:opacity-40 aria-disabled:cursor-not-allowed"
          >
            <UserPlus className="w-4 h-4" />
            Invite a player
          </button>
          <button onClick={reset} className="mpe-btn mpe-btn-ghost" aria-label="Reset the board">
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
