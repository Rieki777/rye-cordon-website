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

const COLORS = ["#e8c27a", "#5fe3c0", "#f2a07b", "#7cc4ff", "#d9a3ff", "#9be37a", "#ff9fb8", "#f6dfa8", "#6fd3e8", "#ffc46b", "#b7a6ff", "#8fe0b0"];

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

function polar(r: number, deg: number) {
  const rad = ((deg - 90) * Math.PI) / 180;
  return [100 + r * Math.cos(rad), 100 + r * Math.sin(rad)];
}

function Wheel({ options, rotation, spinning, duration }: { options: string[]; rotation: number; spinning: boolean; duration: number }) {
  const n = options.length;
  const slice = 360 / n;
  return (
    <div className="gift-wheel-wrap">
      <svg viewBox="0 0 200 200" className="gift-pointer" aria-hidden="true">
        <path d="M92 2 L108 2 L100 20 Z" fill="#fff" stroke="#1d1406" strokeWidth="1.5" strokeLinejoin="round" />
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
        <circle cx="100" cy="100" r="98" fill="#1d1406" />
        {options.map((label, i) => {
          const start = i * slice;
          const end = start + slice;
          const [x1, y1] = polar(94, start);
          const [x2, y2] = polar(94, end);
          const large = slice > 180 ? 1 : 0;
          const mid = start + slice / 2;
          const lines = twoLines(label);
          const longest = Math.max(...lines.map((l) => l.length));
          // fit the text along the radius (it runs in from the rim, about 66 units) and across the slice near the rim
          const size = Math.min(9, 66 / (longest * 0.56), ((slice / 360) * 2 * Math.PI * 70) / (lines.length * 1.35));
          return (
            <g key={i}>
              <path d={`M100 100 L${x1} ${y1} A94 94 0 ${large} 1 ${x2} ${y2} Z`} fill={COLORS[i % COLORS.length]} stroke="#1d1406" strokeWidth="0.8" />
              <g transform={`rotate(${mid} 100 100)`}>
                <text
                  x="100"
                  y="11"
                  transform="rotate(-90 100 11)"
                  textAnchor="end"
                  dominantBaseline="middle"
                  fontSize={size}
                  fontWeight={700}
                  fill="#1d1406"
                  style={{ fontFamily: "Inter, system-ui, sans-serif" }}
                >
                  {lines.map((l, k) => (
                    <tspan key={k} x="100" dy={k === 0 ? `${-(lines.length - 1) * 0.6}em` : "1.2em"}>
                      {l}
                    </tspan>
                  ))}
                </text>
              </g>
            </g>
          );
        })}
        <circle cx="100" cy="100" r="13" fill="#1d1406" />
        <circle cx="100" cy="100" r="9" fill="#e8c27a" />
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
        color: COLORS[i % COLORS.length],
        size: 6 + Math.random() * 6,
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
              height: b.size * 0.45,
              background: b.color,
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
      <button type="button" className="mpe-btn mpe-btn-gold mt-8 text-lg px-10 py-4" onClick={spin} disabled={spinning || used}>
        {spinning ? "Spinning..." : used ? "Spin used" : test ? "Test spin" : "Spin the wheel"}
      </button>
      <div aria-live="polite" className="mt-8 min-h-[7rem] text-center">
        {result && !spinning && (
          <div className="gift-reveal">
            <p className="mpe-mono text-[0.75rem]" style={{ color: "var(--teal)" }}>
              {test ? "Test result" : "The wheel has spoken"}
            </p>
            <p className="mpe-display text-4xl sm:text-5xl mt-3 mpe-gold-text">{result.label}</p>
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
    <div className="mpe min-h-screen">
      <style>{GIFT_CSS}</style>
      <div className="ex-wrap pt-28 md:pt-32 pb-24">
        {admin ? (
          <Admin />
        ) : (
          <div className="text-center">
            <p className="mpe-mono text-[0.75rem]" style={{ color: "var(--teal)" }}>
              A gift for you
            </p>
            <h1 className="mpe-display text-[2.6rem] sm:text-6xl mt-3">{gift.title}</h1>
            <p className="mpe-serif-italic text-2xl mt-4" style={{ color: "var(--sea)" }}>
              One spin. Whatever it lands on is yours.
            </p>
            <div className="mt-10">
              <Spinner gift={gift} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const GIFT_CSS = `
.gift-wheel-wrap { position: relative; width: min(88vw, 460px); aspect-ratio: 1; }
.gift-wheel { width: 100%; height: 100%; display: block; filter: drop-shadow(0 20px 50px rgba(232,194,122,0.25)); }
.gift-pointer { position: absolute; inset: -4% 0 auto 0; width: 100%; height: 100%; z-index: 2; pointer-events: none; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.5)); }
.gift-input { width: 100%; background: rgba(255,255,255,0.04); border: 1px solid var(--line); border-radius: 0.5rem; padding: 0.55rem 0.75rem; color: var(--ink); }
.gift-input:focus { outline: 2px solid var(--gold); outline-offset: 1px; }
.gift-radio { accent-color: #e8c27a; width: 1.1rem; height: 1.1rem; flex-shrink: 0; }
.mpe-btn:disabled { opacity: 0.5; cursor: not-allowed; transform: none; }
.gift-reveal { animation: gift-pop 0.6s cubic-bezier(0.2, 1.4, 0.4, 1) both; }
@keyframes gift-pop { from { opacity: 0; transform: scale(0.7); } to { opacity: 1; transform: scale(1); } }
.gift-confetti { position: fixed; inset: 0; pointer-events: none; overflow: hidden; z-index: 50; }
.gift-confetti span { position: absolute; top: -20px; border-radius: 2px; animation-name: gift-fall; animation-timing-function: cubic-bezier(0.3, 0.6, 0.5, 1); animation-fill-mode: forwards; }
@keyframes gift-fall { to { transform: translate(var(--drift), 110vh) rotate(var(--spin)); opacity: 0.8; } }
`;
