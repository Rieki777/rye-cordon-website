/*
 * The gift wheel. Someone is sent a link, spins once, and wins a gift.
 * The wheel can be rigged: it still spins the full show, then lands somewhere
 * inside the chosen slice (never dead center, so it reads as luck).
 *
 * No login on this site, so the settings travel in the link itself, in the
 * hash (#g=...), which never reaches the server. /gift with no hash uses the
 * defaults below. /gift?admin=1 opens the panel that edits them and makes a link.
 *
 * One spin per browser: the result is kept in localStorage under the gift's id.
 * Clearing site data spins again; it is a toy lock, not a vault.
 * Rye's voice. No em-dashes, no exclamation marks.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import ScrollPainting from "@/components/ScrollPainting";

type GiftConfig = {
  /** names the one-spin lock, so each gift link gets its own spin */
  id: string;
  title: string;
  options: string[];
  /** the slice the wheel always lands on, or null for a fair spin */
  rig: number | null;
};

type SpinRecord = { index: number; label: string; at: number };

const MIN_OPTIONS = 4;
const MAX_OPTIONS = 12;

const DEFAULT_GIFT: GiftConfig = {
  id: "glow-up-2026",
  title: "Spin for your gift",
  options: [
    "A friendly high five",
    "All expenses paid trip to Europe",
    "3 do this muggle thing tickets",
    "72 bananas",
    "Hair glow up",
    "One slightly used rubber duck",
    "A dramatic reading of your horoscope",
    "A lifetime supply of compliments",
  ],
  rig: 4,
};

// the painting's dawn: lavender, peach, sky, mint, butter, rose, sage, opal
const COLORS = ["#cdbdf0", "#f6c9a8", "#b8d6f2", "#bfe6d2", "#f4e3a1", "#f0c2d0", "#d3e0ad", "#d6eef2", "#e3c8f0", "#f7d6b8", "#c4dcf0", "#cfe9c0"];
const INK = "#24261d";
const BARK = "#7a5230";

/* ---------- the link ---------- */

function toBase64Url(bytes: Uint8Array) {
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string) {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/*
 * The link is scrambled so the recipient cannot read their gift (or the rig) out of it.
 * A random 4-byte salt seeds a keystream that is XORed over the settings, so the same
 * wheel gives a different-looking link every time, and a base64 decoder shows only noise.
 * It is a costume, not a lock: the key ships with the page. Plenty for a surprise.
 */
const SCRAMBLE_KEY = 0x9e3779b9;

function keystream(seed: number) {
  let a = seed >>> 0;
  return () => {
    // mulberry32
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) & 0xff;
  };
}

function scramble(data: Uint8Array, salt: Uint8Array) {
  const seed = (((salt[0] << 24) | (salt[1] << 16) | (salt[2] << 8) | salt[3]) ^ SCRAMBLE_KEY) >>> 0;
  const next = keystream(seed);
  return data.map((b) => b ^ next());
}

export function encodeGift(c: GiftConfig): string {
  const plain = new TextEncoder().encode(JSON.stringify({ i: c.id, t: c.title, o: c.options, r: c.rig }));
  const salt = crypto.getRandomValues(new Uint8Array(4));
  const out = new Uint8Array(4 + plain.length);
  out.set(salt);
  out.set(scramble(plain, salt), 4);
  return toBase64Url(out);
}

function unscramble(s: string): string {
  const bytes = fromBase64Url(s);
  return new TextDecoder().decode(scramble(bytes.slice(4), bytes.slice(0, 4)));
}

export function decodeGift(s: string): GiftConfig | null {
  try {
    const raw = JSON.parse(unscramble(s));
    const options = Array.isArray(raw.o) ? raw.o.filter((x: unknown) => typeof x === "string" && x.trim()).slice(0, MAX_OPTIONS) : [];
    if (options.length < MIN_OPTIONS) return null;
    const rig = Number.isInteger(raw.r) && raw.r >= 0 && raw.r < options.length ? raw.r : null;
    return {
      id: typeof raw.i === "string" && raw.i ? raw.i.slice(0, 40) : "gift",
      title: typeof raw.t === "string" && raw.t.trim() ? raw.t.slice(0, 80) : DEFAULT_GIFT.title,
      options: options.map((o: string) => o.slice(0, 60)),
      rig,
    };
  } catch {
    return null;
  }
}

function giftFromLocation(): GiftConfig {
  const m = window.location.hash.match(/[#&]g=([A-Za-z0-9_-]+)/);
  return (m && decodeGift(m[1])) || DEFAULT_GIFT;
}

const lockKey = (id: string) => `gift-spin:${id}`;

function readSpin(id: string): SpinRecord | null {
  try {
    const v = JSON.parse(localStorage.getItem(lockKey(id)) ?? "null");
    return v && typeof v.label === "string" ? v : null;
  } catch {
    return null;
  }
}

/* ---------- the wheel ---------- */

/** split a label into at most two lines of about even length */
function twoLines(label: string): string[] {
  const words = label.split(/\s+/);
  if (label.length <= 14 || words.length === 1) return [label];
  let best = [label];
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" ");
    const b = words.slice(i).join(" ");
    const diff = Math.abs(a.length - b.length);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = [a, b];
    }
  }
  return best;
}

let measureCtx: CanvasRenderingContext2D | null = null;
/** the width of a label at font size 1, in the wheel's serif */
function textWidth(text: string): number {
  if (typeof document !== "undefined") {
    measureCtx ??= document.createElement("canvas").getContext("2d");
    if (measureCtx) {
      measureCtx.font = "500 100px Newsreader, 'DM Serif Display', serif";
      return measureCtx.measureText(text).width / 100;
    }
  }
  return text.length * 0.55;
}

function polar(r: number, deg: number) {
  const rad = ((deg - 90) * Math.PI) / 180;
  return [100 + r * Math.cos(rad), 100 + r * Math.sin(rad)];
}

function Wheel({ options, rotation, spinning, duration }: { options: string[]; rotation: number; spinning: boolean; duration: number }) {
  const n = options.length;
  const slice = 360 / n;
  const R = 90; // the face
  // the labels are sized by measuring them, so measure again once the serif has arrived
  const [, setFontsReady] = useState(false);
  useEffect(() => {
    let alive = true;
    void document.fonts?.ready.then(() => alive && setFontsReady(true));
    return () => {
      alive = false;
    };
  }, []);
  return (
    <div className="gift-wheel-wrap">
      <div className="gift-halo" aria-hidden="true" />
      {/* the still ring: ticks, orbs and the spire that points */}
      <svg viewBox="0 0 240 240" className="gift-ring" aria-hidden="true">
        <circle cx="120" cy="120" r="114" fill="none" stroke={BARK} strokeWidth="0.6" opacity="0.7" />
        <circle cx="120" cy="120" r="108" fill="none" stroke={BARK} strokeWidth="0.4" opacity="0.5" />
        {Array.from({ length: 72 }, (_, i) => {
          const long = i % 6 === 0;
          const ang = ((i * 5 - 90) * Math.PI) / 180;
          const r1 = 108;
          const r2 = long ? 114 : 111;
          return (
            <line
              key={i}
              x1={120 + r1 * Math.cos(ang)}
              y1={120 + r1 * Math.sin(ang)}
              x2={120 + r2 * Math.cos(ang)}
              y2={120 + r2 * Math.sin(ang)}
              stroke={BARK}
              strokeWidth={long ? 0.7 : 0.4}
              opacity="0.75"
            />
          );
        })}
        {[30, 60, 120, 150, 210, 240, 300, 330].map((d) => {
          const ang = ((d - 90) * Math.PI) / 180;
          return <circle key={d} cx={120 + 114 * Math.cos(ang)} cy={120 + 114 * Math.sin(ang)} r="2.2" fill={BARK} opacity="0.85" />;
        })}
        {/* the spire: a long finial over the wheel's crown */}
        <line x1="120" y1="0" x2="120" y2="26" stroke={BARK} strokeWidth="0.8" />
        <path d="M120 2 L126 12 L120 30 L114 12 Z" fill="url(#gift-spire)" stroke={INK} strokeWidth="0.9" strokeLinejoin="round" />
        <circle cx="120" cy="12" r="1.6" fill="#fff8e1" />
        <defs>
          <linearGradient id="gift-spire" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f6e3b0" />
            <stop offset="0.55" stopColor="#c99a5b" />
            <stop offset="1" stopColor="#7a5230" />
          </linearGradient>
        </defs>
      </svg>
      <svg
        viewBox="0 0 200 200"
        className="gift-wheel"
        role="img"
        aria-label={`A wheel with ${n} gifts: ${options.join(", ")}`}
        style={{
          transform: `rotate(${rotation}deg)`,
          transition: spinning ? `transform ${duration}ms cubic-bezier(0.12, 0.7, 0.08, 1)` : "none",
        }}
      >
        <defs>
          {/* opal glass: each slice is lighter toward the heart */}
          {options.map((_, i) => (
            <radialGradient key={i} id={`gift-s${i}`} cx="100" cy="100" r={R} gradientUnits="userSpaceOnUse">
              <stop offset="0.15" stopColor="#fffaf0" />
              <stop offset="0.75" stopColor={COLORS[i % COLORS.length]} />
              <stop offset="1" stopColor={COLORS[i % COLORS.length]} stopOpacity="0.85" />
            </radialGradient>
          ))}
          <radialGradient id="gift-sheen" cx="70" cy="55" r="120" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.45" />
            <stop offset="0.5" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="100" cy="100" r={R + 4} fill="#f8f2e3" stroke={INK} strokeWidth="1.2" />
        {options.map((label, i) => {
          const start = i * slice;
          const end = start + slice;
          const [x1, y1] = polar(R, start);
          const [x2, y2] = polar(R, end);
          const large = slice > 180 ? 1 : 0;
          const mid = start + slice / 2;
          const lines = twoLines(label);
          const widest = Math.max(...lines.map(textWidth));
          // the text runs in from the rim (radius 82) and stops short of the heart (radius 20)
          const size = Math.min(9.5, 54 / widest, ((slice / 360) * 2 * Math.PI * 66) / (lines.length * 1.3));
          const [dx, dy] = polar(R - 3, mid);
          return (
            <g key={i}>
              <path d={`M100 100 L${x1} ${y1} A${R} ${R} 0 ${large} 1 ${x2} ${y2} Z`} fill={`url(#gift-s${i})`} stroke={BARK} strokeWidth="0.5" />
              <circle cx={dx} cy={dy} r="1" fill={BARK} opacity="0.7" />
              <g transform={`rotate(${mid} 100 100)`}>
                <text
                  x="100"
                  y="18"
                  transform="rotate(-90 100 18)"
                  textAnchor="end"
                  dominantBaseline="middle"
                  fontSize={size}
                  fontWeight={500}
                  fill={INK}
                  style={{ fontFamily: "Newsreader, 'DM Serif Display', serif" }}
                >
                  {lines.map((l, k) => (
                    <tspan key={k} x="100" dy={k === 0 ? `${-(lines.length - 1) * 0.55}em` : "1.1em"}>
                      {l}
                    </tspan>
                  ))}
                </text>
              </g>
            </g>
          );
        })}
        <circle cx="100" cy="100" r={R} fill="url(#gift-sheen)" pointerEvents="none" />
        <circle cx="100" cy="100" r={R - 6} fill="none" stroke={BARK} strokeWidth="0.3" strokeDasharray="0.6 2.4" opacity="0.8" />
        {/* the heart: a flower of life on paper */}
        <circle cx="100" cy="100" r="15" fill="#f8f2e3" stroke={INK} strokeWidth="1" />
        <g fill="none" stroke={BARK} strokeWidth="0.45" opacity="0.9">
          <circle cx="100" cy="100" r="4.5" />
          {Array.from({ length: 6 }, (_, k) => {
            const ang = (k * 60 * Math.PI) / 180;
            return <circle key={k} cx={100 + 4.5 * Math.cos(ang)} cy={100 + 4.5 * Math.sin(ang)} r="4.5" />;
          })}
          <circle cx="100" cy="100" r="9.2" />
        </g>
        <circle cx="100" cy="100" r="1.4" fill={BARK} />
      </svg>
    </div>
  );
}

/** the rotation that lands the pointer inside slice `index`, after a few full turns */
function landingRotation(current: number, index: number, n: number): number {
  const slice = 360 / n;
  // somewhere between 15% and 85% of the slice: close calls, never the exact middle
  const theta = index * slice + slice * (0.15 + Math.random() * 0.7);
  const want = (360 - theta) % 360;
  const now = ((current % 360) + 360) % 360;
  const extra = (want - now + 360) % 360;
  return current + 360 * (5 + Math.floor(Math.random() * 3)) + extra;
}

/* ---------- confetti ---------- */

function Confetti() {
  const bits = useMemo(
    () =>
      Array.from({ length: 90 }, (_, i) => ({
        left: Math.random() * 100,
        delay: Math.random() * 0.6,
        dur: 2.2 + Math.random() * 1.8,
        color: i % 5 === 0 ? "#c99a5b" : COLORS[i % COLORS.length],
        size: 6 + Math.random() * 7,
        round: i % 3 === 0,
        drift: (Math.random() - 0.5) * 200,
        spin: Math.random() * 720,
      })),
    [],
  );
  return (
    <div className="gift-confetti" aria-hidden="true">
      {bits.map((b, i) => (
        <span
          key={i}
          style={
            {
              left: `${b.left}%`,
              width: b.size,
              height: b.round ? b.size * 0.6 : b.size * 0.45,
              borderRadius: b.round ? "50% 0 50% 0" : 2,
              background: b.color,
              boxShadow: "0 0 0 0.5px rgba(36,38,29,0.35)",
              animationDelay: `${b.delay}s`,
              animationDuration: `${b.dur}s`,
              "--drift": `${b.drift}px`,
              "--spin": `${b.spin}deg`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

/* ---------- the page ---------- */

function useReducedMotion() {
  const [r, setR] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    setR(m.matches);
  }, []);
  return r;
}

function Spinner({ gift, test = false }: { gift: GiftConfig; test?: boolean }) {
  const reduced = useReducedMotion();
  const duration = reduced ? 1200 : 6200;
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<SpinRecord | null>(null);
  const timer = useRef<number | undefined>(undefined);

  // a gift already spun in this browser shows what was won, and the wheel sits on it
  useEffect(() => {
    setResult(null);
    setRotation(0);
    if (test) return;
    const done = readSpin(gift.id);
    if (done && done.index < gift.options.length) {
      setResult(done);
      setRotation(landingRotation(0, done.index, gift.options.length) % 360);
    }
  }, [gift, test]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const spin = () => {
    if (spinning || (result && !test)) return;
    const n = gift.options.length;
    const index = gift.rig ?? Math.floor(Math.random() * n);
    const record: SpinRecord = { index, label: gift.options[index], at: Date.now() };
    // lock first, so a reload mid-spin cannot buy a second try
    if (!test) localStorage.setItem(lockKey(gift.id), JSON.stringify(record));
    setResult(null);
    setSpinning(true);
    setRotation((r) => landingRotation(r, index, n));
    timer.current = window.setTimeout(() => {
      setSpinning(false);
      setResult(record);
    }, duration + 150);
  };

  const used = !!result && !test;

  return (
    <div className="flex flex-col items-center">
      <Wheel options={gift.options} rotation={rotation} spinning={spinning} duration={duration} />
      <button type="button" className="mpe-btn mpe-btn-gold mt-14 !text-base px-10 py-4" onClick={spin} disabled={spinning || used}>
        {spinning ? "Spinning..." : used ? "Spin used" : test ? "Test spin" : "Spin the wheel"}
      </button>
      <div aria-live="polite" className="mt-10 min-h-[9rem] text-center">
        {result && !spinning && (
          <div className="gift-reveal ex-card !w-auto inline-block !px-8 !py-6">
            <p className="mpe-mono text-[0.75rem]" style={{ color: "var(--teal)" }}>
              {test ? "Test result" : "The wheel has spoken"}
            </p>
            <p className="mpe-display text-4xl sm:text-5xl mt-3">
              <span className="mpe-gold-text">{result.label}</span>
            </p>
            {!test && <p className="mpe-soft mt-3">One spin per gift. This one is yours.</p>}
          </div>
        )}
      </div>
      {result && !spinning && !reduced && <Confetti key={result.at} />}
    </div>
  );
}

function Admin() {
  const [draft, setDraft] = useState<GiftConfig>(() => {
    const g = giftFromLocation();
    return { ...g, options: [...g.options] };
  });
  const [copied, setCopied] = useState("");
  const [preview, setPreview] = useState<GiftConfig>(draft);

  const valid = draft.options.filter((o) => o.trim()).length === draft.options.length && draft.options.length >= MIN_OPTIONS;
  const clean = (): GiftConfig => ({ ...draft, title: draft.title.trim() || DEFAULT_GIFT.title, options: draft.options.map((o) => o.trim()) });
  // one scrambled link per version of the settings, so the box and the copy button agree
  const link = useMemo(() => `${window.location.origin}/gift#g=${encodeGift(clean())}`, [draft]); // eslint-disable-line react-hooks/exhaustive-deps

  const setOption = (i: number, v: string) => setDraft((d) => ({ ...d, options: d.options.map((o, k) => (k === i ? v : o)) }));
  const removeOption = (i: number) =>
    setDraft((d) => ({
      ...d,
      options: d.options.filter((_, k) => k !== i),
      rig: d.rig === null ? null : d.rig === i ? null : d.rig > i ? d.rig - 1 : d.rig,
    }));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied("Link copied.");
    } catch {
      setCopied("Copy blocked by the browser. Select the link below and copy it.");
    }
  };

  const resetHere = () => {
    localStorage.removeItem(lockKey(draft.id));
    setCopied(`Spin lock cleared on this browser for "${draft.id}".`);
  };

  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-10 items-start">
      <section className="ex-card !p-6 sm:!p-8" aria-labelledby="admin-title">
        <p className="mpe-mono text-[0.75rem]" style={{ color: "var(--teal)" }}>
          Admin
        </p>
        <h1 id="admin-title" className="mpe-display text-4xl mt-2">
          Build a gift wheel
        </h1>
        <p className="mpe-soft mt-3">
          Settings live in the link you send. Change anything, then copy the link. Plain <code>/gift</code> always uses the built-in defaults.
        </p>

        <label className="block mt-6">
          <span className="mpe-mono text-[0.7rem] mpe-faint">Heading</span>
          <input className="gift-input mt-1" value={draft.title} maxLength={80} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        </label>

        <label className="block mt-4">
          <span className="mpe-mono text-[0.7rem] mpe-faint">Gift id (one spin per browser, per id)</span>
          <div className="flex gap-2 mt-1">
            <input
              className="gift-input"
              value={draft.id}
              maxLength={40}
              onChange={(e) => setDraft({ ...draft, id: e.target.value.replace(/[^A-Za-z0-9_-]/g, "") || "gift" })}
            />
            <button type="button" className="mpe-btn mpe-btn-ghost px-4 py-2 text-sm whitespace-nowrap" onClick={() => setDraft({ ...draft, id: `gift-${Math.random().toString(36).slice(2, 8)}` })}>
              New id
            </button>
          </div>
        </label>

        <fieldset className="mt-6">
          <legend className="mpe-mono text-[0.7rem] mpe-faint">
            Options ({draft.options.length} of {MIN_OPTIONS} to {MAX_OPTIONS}). The filled dot is the rigged winner.
          </legend>
          <ol className="mt-2 space-y-2">
            {draft.options.map((o, i) => (
              <li key={i} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="rig"
                  className="gift-radio"
                  aria-label={`Rig the wheel to land on option ${i + 1}`}
                  checked={draft.rig === i}
                  onChange={() => setDraft({ ...draft, rig: i })}
                />
                <span className="w-4 h-4 rounded-full shrink-0" style={{ background: COLORS[i % COLORS.length] }} aria-hidden="true" />
                <input className="gift-input" value={o} maxLength={60} aria-label={`Option ${i + 1}`} onChange={(e) => setOption(i, e.target.value)} />
                <button
                  type="button"
                  className="mpe-btn mpe-btn-ghost px-3 py-2 text-sm"
                  onClick={() => removeOption(i)}
                  disabled={draft.options.length <= MIN_OPTIONS}
                  aria-label={`Remove option ${i + 1}`}
                >
                  ✕
                </button>
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap gap-3 mt-3">
            <button
              type="button"
              className="mpe-btn mpe-btn-ghost px-4 py-2 text-sm"
              disabled={draft.options.length >= MAX_OPTIONS}
              onClick={() => setDraft({ ...draft, options: [...draft.options, ""] })}
            >
              Add option
            </button>
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name="rig" className="gift-radio" checked={draft.rig === null} onChange={() => setDraft({ ...draft, rig: null })} />
              Fair spin (not rigged)
            </label>
          </div>
        </fieldset>

        <div className="mt-6 p-3 rounded-lg text-sm" style={{ background: "rgba(232,194,122,0.08)", border: "1px solid var(--line)" }}>
          {draft.rig === null ? "Fair: every option has the same chance." : <>Rigged: always lands on <b className="mpe-gold">{draft.options[draft.rig] || `option ${draft.rig + 1}`}</b>.</>}
        </div>

        <div className="flex flex-wrap gap-3 mt-6">
          <button type="button" className="mpe-btn mpe-btn-gold px-6 py-3" onClick={copy} disabled={!valid}>
            Copy share link
          </button>
          <button type="button" className="mpe-btn mpe-btn-ghost px-6 py-3" onClick={() => setPreview(clean())} disabled={!valid}>
            Update preview
          </button>
          <button type="button" className="mpe-btn mpe-btn-ghost px-6 py-3" onClick={resetHere}>
            Reset my spin here
          </button>
        </div>
        {!valid && <p className="text-sm mt-3" style={{ color: "var(--coral)" }}>Fill in every option (at least {MIN_OPTIONS}).</p>}
        <p aria-live="polite" className="text-sm mt-3 mpe-soft">{copied}</p>
        <input className="gift-input mt-2 text-xs" readOnly value={valid ? link : ""} aria-label="Share link" onFocus={(e) => e.target.select()} />
      </section>

      <section aria-label="Preview">
        <p className="mpe-mono text-[0.75rem] text-center mb-4 mpe-faint">Preview (test spins are not saved)</p>
        <Spinner gift={preview} test />
      </section>
    </div>
  );
}

export default function Gift() {
  const admin = useMemo(() => new URLSearchParams(window.location.search).has("admin"), []);
  const [gift, setGift] = useState<GiftConfig>(() => giftFromLocation());

  useEffect(() => {
    document.title = "A gift for you | multiplayer.earth";
    const onHash = () => setGift(giftFromLocation());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  return (
    <>
      <ScrollPainting painting="golden" garden={false} />
      <div className="mpe">
        <style>{GIFT_CSS}</style>
        <div className="ex-wrap pt-28 md:pt-32 pb-24">
          {admin ? (
            <Admin />
          ) : (
            <div className="flex flex-col items-center text-center">
              <header className="ex-card fj-ruled md:max-w-[640px] !pt-8">
                <span className="fj-tape -top-3 left-8 -rotate-3" aria-hidden="true" />
                <p className="mpe-mono text-[0.75rem]" style={{ color: "var(--teal)" }}>
                  A gift for you · one spin
                </p>
                <h1 className="mpe-display text-[2.6rem] sm:text-6xl mt-3">
                  {gift.title.replace(/\s*\S+$/, "")} <span className="mpe-gold-text">{gift.title.match(/\S+$/)?.[0]}</span>
                </h1>
                <p className="mpe-serif-italic text-xl sm:text-2xl mt-4" style={{ color: "var(--sea)" }}>
                  The wheel knows. Whatever it lands on is yours.
                </p>
              </header>
              <div className="mt-12">
                <Spinner gift={gift} />
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

const GIFT_CSS = `
.gift-wheel-wrap { position: relative; width: min(76vw, 480px); aspect-ratio: 1; margin-top: 8%; }
.gift-halo { position: absolute; inset: -8%; border-radius: 50%; pointer-events: none;
  background: radial-gradient(circle, rgba(255,246,196,0.95) 0%, rgba(255,232,150,0.55) 38%, rgba(214,238,242,0.35) 58%, rgba(255,255,255,0) 72%);
  filter: blur(6px); animation: gift-breathe 6s ease-in-out infinite; }
@keyframes gift-breathe { 50% { transform: scale(1.04); opacity: 0.85; } }
.gift-ring { position: absolute; inset: -10%; width: 120%; height: 120%; z-index: 2; pointer-events: none; overflow: visible; }
.gift-wheel { position: absolute; inset: 0; width: 100%; height: 100%; display: block; z-index: 1;
  filter: drop-shadow(6px 9px 0 rgba(201,184,143,0.9)); }
.gift-input { width: 100%; background: rgba(251,247,236,0.95); border: 1.5px solid var(--line); border-radius: 6px; padding: 0.55rem 0.75rem; color: var(--ink); }
.gift-input:focus { outline: 2px solid var(--sea); outline-offset: 1px; border-color: var(--ink); }
.gift-radio { accent-color: #2f5236; width: 1.1rem; height: 1.1rem; flex-shrink: 0; }
.mpe-btn:disabled { opacity: 0.55; cursor: not-allowed; transform: none; }
.gift-reveal { animation: gift-pop 0.7s cubic-bezier(0.2, 1.4, 0.4, 1) both; }
@keyframes gift-pop { from { opacity: 0; transform: translateY(10px) scale(0.85); } to { opacity: 1; transform: none; } }
.gift-confetti { position: fixed; inset: 0; pointer-events: none; overflow: hidden; z-index: 50; }
.gift-confetti span { position: absolute; top: -20px; animation-name: gift-fall; animation-timing-function: cubic-bezier(0.3, 0.6, 0.5, 1); animation-fill-mode: forwards; }
@keyframes gift-fall { to { transform: translate(var(--drift), 110vh) rotate(var(--spin)); opacity: 0.8; } }
@media (prefers-reduced-motion: reduce) { .gift-halo { animation: none; } }
`;
