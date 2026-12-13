/*
 * The gift wheel's warm-up: a mini game that earns seeds, and each seed is a spin.
 * Two to choose from: Guild Builder (strategy) and Pollinator Flight (arcade).
 * Nobody can lose: every game earns at least one seed, and three at most.
 * Rye's voice. No em-dashes, no exclamation marks.
 */

import { useEffect, useMemo, useRef, useState } from "react";

export type GameId = "guild" | "bees";
export const MAX_SEEDS = 3;

/* ---------- the chooser ---------- */

export function GameChooser({ onPick }: { onPick: (g: GameId) => void }) {
  return (
    <section className="ex-card !p-6 sm:!p-8 max-w-[46rem] mx-auto text-center" aria-labelledby="gate-title">
      <p className="mpe-mono text-[0.75rem]" style={{ color: "var(--teal)" }}>
        Before the wheel
      </p>
      <h2 id="gate-title" className="gift-elven text-3xl sm:text-4xl mt-2">
        Earn your <span className="gift-iris">spins</span>
      </h2>
      <p className="mpe-soft mt-3 max-w-[34rem] mx-auto">
        Play one short game to gather seeds. Each seed is a spin of the wheel, up to three. After each spin, keep the prize or give it up to spin again. Your last spin is final. Everyone leaves with at least one spin.
      </p>
      <div className="grid sm:grid-cols-2 gap-5 mt-7 text-left">
        <GameCard
          kind="Strategy"
          title="Guild Builder"
          emoji="🌳"
          blurb="Plant four companions around an apple tree. Cover all seven jobs a healthy guild needs. Take your time."
          onPlay={() => onPick("guild")}
        />
        <GameCard
          kind="Arcade"
          title="Pollinator Flight"
          emoji="🐝"
          blurb="Fly a bee across the meadow for 30 seconds. Open every bud you can and steer clear of the spray."
          onPlay={() => onPick("bees")}
        />
      </div>
      <p className="mpe-faint text-sm mt-5">One try, so pick the one that calls to you.</p>
    </section>
  );
}

function GameCard({ kind, title, emoji, blurb, onPlay }: { kind: string; title: string; emoji: string; blurb: string; onPlay: () => void }) {
  return (
    <button type="button" onClick={onPlay} className="gift-gamecard">
      <span className="text-4xl" aria-hidden="true">
        {emoji}
      </span>
      <span className="mpe-mono text-[0.7rem] block mt-3" style={{ color: "var(--teal)" }}>
        {kind}
      </span>
      <span className="gift-elven text-2xl block mt-1">{title}</span>
      <span className="mpe-soft text-[0.95rem] block mt-2 leading-snug">{blurb}</span>
      <span className="mpe-btn mpe-btn-gold mt-4 px-5 py-2.5 inline-flex">Play</span>
    </button>
  );
}

/* ---------- the seeds you gathered ---------- */

export function SeedPouch({ seeds, line, onGo }: { seeds: number; line: string; onGo: () => void }) {
  return (
    <section className="ex-card !p-6 sm:!p-8 max-w-[34rem] mx-auto text-center gift-reveal" aria-live="polite">
      <p className="mpe-mono text-[0.75rem]" style={{ color: "var(--teal)" }}>
        Your harvest
      </p>
      <p className="gift-elven text-3xl sm:text-4xl mt-2">
        You gathered <span className="gift-iris">{seeds === 1 ? "one seed" : seeds === 2 ? "two seeds" : "three seeds"}</span>
      </p>
      <div className="flex justify-center gap-4 mt-5" aria-hidden="true">
        {Array.from({ length: MAX_SEEDS }, (_, i) => (
          <span key={i} className={`gift-seed${i < seeds ? " is-won" : ""}`} style={{ animationDelay: `${0.25 + i * 0.35}s` }} />
        ))}
      </div>
      <p className="mpe-serif-italic text-xl mt-5" style={{ color: "var(--sea)" }}>
        {line}
      </p>
      <p className="mpe-soft mt-2">
        {seeds === 1 ? "One spin, and it is yours." : `That is ${seeds === 2 ? "two" : "three"} spins. After each one, keep it or give it up to spin again. The last spin is final.`}
      </p>
      <button type="button" className="mpe-btn mpe-btn-gold mt-6 px-8 py-3.5 !text-base" onClick={onGo}>
        To the wheel
      </button>
    </section>
  );
}

/* ---------- Guild Builder: strategy ---------- */

const ROLES = [
  { id: "n", label: "Feeds the soil", hint: "fixes nitrogen" },
  { id: "po", label: "Calls pollinators", hint: "bees and butterflies" },
  { id: "pe", label: "Guards from pests", hint: "repels or confuses" },
  { id: "g", label: "Covers the ground", hint: "a living mulch" },
  { id: "mu", label: "Makes mulch", hint: "chop and drop" },
  { id: "mi", label: "Mines minerals", hint: "deep roots" },
  { id: "f", label: "Feeds you", hint: "food for people" },
] as const;
type RoleId = (typeof ROLES)[number]["id"];

type Plant = { name: string; emoji: string; roles: RoleId[]; harm?: number; why?: string };

export const GUILD_PLANTS: Plant[] = [
  { name: "White clover", emoji: "🍀", roles: ["n", "g"] },
  { name: "Lupine", emoji: "🪻", roles: ["n", "po"] },
  { name: "Fava bean", emoji: "🫘", roles: ["n", "f"] },
  { name: "Comfrey", emoji: "🌿", roles: ["mu", "mi"] },
  { name: "Yarrow", emoji: "🏵️", roles: ["mi", "po"] },
  { name: "Borage", emoji: "💠", roles: ["po", "mu"] },
  { name: "Chives", emoji: "🧄", roles: ["pe", "f"] },
  { name: "Nasturtium", emoji: "🌺", roles: ["pe", "g"] },
  { name: "Strawberry", emoji: "🍓", roles: ["g", "f"] },
  { name: "Daffodil", emoji: "🌼", roles: ["pe"] },
  { name: "Lawn grass", emoji: "🌱", roles: [], harm: 1, why: "drinks the tree's water and nitrogen" },
  { name: "Black walnut", emoji: "🌰", roles: [], harm: 2, why: "its roots poison the neighbors" },
];
const SLOTS = 4;

/** how many of the seven jobs a set of plants covers, less what the harmful ones cost */
export function guildScore(plants: Plant[]): { covered: Set<RoleId>; score: number } {
  const covered = new Set<RoleId>();
  let harm = 0;
  for (const p of plants) {
    p.roles.forEach((r) => covered.add(r));
    harm += p.harm ?? 0;
  }
  return { covered, score: Math.max(0, covered.size - harm) };
}
export const guildSeeds = (score: number) => (score >= 7 ? 3 : score >= 5 ? 2 : 1);

export function GuildBuilder({ onDone }: { onDone: (seeds: number, line: string) => void }) {
  // the hand is shuffled once, so the answer is not always in the same place
  const hand = useMemo(() => [...GUILD_PLANTS].sort(() => Math.random() - 0.5), []);
  const [picked, setPicked] = useState<number[]>([]);
  const [planted, setPlanted] = useState(false);
  const chosen = picked.map((i) => hand[i]);
  const { covered, score } = guildScore(chosen);

  const toggle = (i: number) => {
    if (planted) return;
    setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : p.length < SLOTS ? [...p, i] : p));
  };

  const plant = () => {
    setPlanted(true);
    const seeds = guildSeeds(score);
    const line =
      score >= 7 ? "A perfect guild. Every job is done, and the apple tree will thrive for decades." : score >= 5 ? `A strong guild: ${score} of 7 jobs covered. The tree is grateful.` : `A start: ${score} of 7 jobs covered. Every guild begins somewhere.`;
    window.setTimeout(() => onDone(seeds, line), 2200);
  };

  return (
    <section className="ex-card !p-5 sm:!p-8 max-w-[52rem] mx-auto" aria-labelledby="guild-title">
      <div className="text-center">
        <p className="mpe-mono text-[0.75rem]" style={{ color: "var(--teal)" }}>
          Strategy · Guild Builder
        </p>
        <h2 id="guild-title" className="gift-elven text-2xl sm:text-3xl mt-1">
          Plant a guild for the <span className="gift-iris">apple tree</span>
        </h2>
        <p className="mpe-soft mt-2 max-w-[38rem] mx-auto">
          A guild is a team of plants that look after each other. Choose {SLOTS} companions to cover all seven jobs. Most plants do two jobs, a few do one, and two do harm.
        </p>
      </div>

      {/* the tree and its four spots */}
      <div className="gift-guild-ring mt-20 sm:mt-16 mb-12" aria-label={`The apple tree with ${chosen.length} of ${SLOTS} companions planted`}>
        <span className={`gift-guild-tree${planted ? " is-planted" : ""}`} aria-hidden="true">
          🌳
        </span>
        {Array.from({ length: SLOTS }, (_, k) => {
          const p = chosen[k];
          return (
            <button
              key={k}
              type="button"
              className={`gift-guild-spot s${k}${p ? " is-full" : ""}${p?.harm ? " is-harm" : ""}`}
              onClick={() => p && toggle(picked[k])}
              disabled={!p || planted}
              aria-label={p ? `Remove ${p.name}` : `Empty spot ${k + 1}`}
            >
              {p ? <span aria-hidden="true">{p.emoji}</span> : <span className="mpe-faint text-xs">spot</span>}
            </button>
          );
        })}
      </div>

      {/* the seven jobs */}
      <ul className="flex flex-wrap justify-center gap-2 mt-6" aria-label="Jobs covered">
        {ROLES.map((r) => (
          <li key={r.id} className={`gift-role${covered.has(r.id) ? " is-on" : ""}`}>
            {covered.has(r.id) ? "✓ " : ""}
            {r.label}
          </li>
        ))}
      </ul>

      {/* the hand */}
      <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 mt-6">
        {hand.map((p, i) => {
          const on = picked.includes(i);
          return (
            <li key={p.name}>
              <button
                type="button"
                className={`gift-plant${on ? " is-on" : ""}`}
                aria-pressed={on}
                onClick={() => toggle(i)}
                disabled={planted || (!on && picked.length >= SLOTS)}
              >
                <span className="text-2xl" aria-hidden="true">
                  {p.emoji}
                </span>
                <span className="block font-semibold mt-1">{p.name}</span>
                <span className="block text-[0.78rem] mt-0.5 leading-tight" style={{ color: p.harm ? "#9a3b2c" : "var(--ink-soft)" }}>
                  {p.harm ? p.why : p.roles.map((r) => ROLES.find((x) => x.id === r)!.label).join(" · ")}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="text-center mt-6">
        <p className="mpe-soft text-sm" aria-live="polite">
          {planted ? `${score} of 7 jobs covered.` : `${chosen.length} of ${SLOTS} chosen · ${score} of 7 jobs covered`}
          {covered.size > score && ` (the harmful plants cost ${covered.size - score})`}
        </p>
        <button type="button" className="mpe-btn mpe-btn-gold mt-3 px-8 py-3.5 !text-base" onClick={plant} disabled={planted || chosen.length < SLOTS}>
          {planted ? "Planting..." : "Plant the guild"}
        </button>
      </div>
    </section>
  );
}

/* ---------- Pollinator Flight: arcade ---------- */

const FLIGHT_SECONDS = 30;
export const beeSeeds = (opened: number) => (opened >= 22 ? 3 : opened >= 12 ? 2 : 1);

type Bud = { x: number; y: number; born: number; open: number; kind: number };
type Cloud = { x: number; y: number; r: number; vx: number; vy: number };
const BLOOMS = ["🌸", "🌼", "🌺", "🌻", "🪻", "🌷"];

export function PollinatorFlight({ onDone }: { onDone: (seeds: number, line: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [phase, setPhase] = useState<"ready" | "flying" | "done">("ready");
  const [left, setLeft] = useState(FLIGHT_SECONDS);
  const [opened, setOpened] = useState(0);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    if (phase !== "flying") return;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    // the meadow is drawn at its own size on screen, so a phone gets life-size flowers, not a shrunk picture
    const rect = canvas.getBoundingClientRect();
    const W = Math.round(rect.width);
    const H = Math.round(rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.scale(dpr, dpr);

    const bee = { x: W / 2, y: H / 2, tx: W / 2, ty: H / 2, stun: 0, face: 1 };
    const buds: Bud[] = [];
    const clouds: Cloud[] = [];
    const sparks: Array<{ x: number; y: number; vx: number; vy: number; life: number; color: string }> = [];
    let count = 0;
    let last = performance.now();
    const start = last;
    let nextBud = 0;
    let nextCloud = 2500;
    let raf = 0;
    const keys = new Set<string>();

    const toLocal = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      bee.tx = ((e.clientX - r.left) / r.width) * W;
      // on a touch screen the bee flies just above the fingertip, where it can be seen
      bee.ty = ((e.clientY - r.top) / r.height) * H - (e.pointerType === "touch" ? 44 : 0);
    };
    const onMove = (e: PointerEvent) => toLocal(e);
    const onKey = (e: KeyboardEvent) => {
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
        e.preventDefault();
        if (e.type === "keydown") keys.add(e.key);
        else keys.delete(e.key);
      }
    };
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerdown", onMove);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    canvas.focus();

    const spawnBud = (now: number) => {
      // never right under the bee, never on top of another bud
      for (let tries = 0; tries < 12; tries++) {
        const x = 30 + Math.random() * (W - 60);
        const y = 40 + Math.random() * (H - 90);
        if (Math.hypot(x - bee.x, y - bee.y) < 90) continue;
        if (buds.some((b) => Math.hypot(b.x - x, b.y - y) < 50)) continue;
        buds.push({ x, y, born: now, open: 0, kind: Math.floor(Math.random() * BLOOMS.length) });
        return;
      }
    };

    const frame = (now: number) => {
      const dt = Math.min(50, now - last) / 1000;
      last = now;
      const t = (now - start) / 1000;
      const remaining = Math.max(0, FLIGHT_SECONDS - t);
      setLeft(Math.ceil(remaining));

      // the meadow keeps budding, faster as the clock runs
      if (now - start > nextBud) {
        if (buds.filter((b) => !b.open).length < 7) spawnBud(now);
        nextBud += 700 - Math.min(350, t * 10);
      }
      if (now - start > nextCloud && t < FLIGHT_SECONDS - 3) {
        const fromLeft = Math.random() < 0.5;
        clouds.push({ x: fromLeft ? -60 : W + 60, y: 50 + Math.random() * (H - 100), r: 34 + Math.random() * 18, vx: (fromLeft ? 1 : -1) * (55 + Math.random() * 40), vy: (Math.random() - 0.5) * 20 });
        nextCloud += 3800 - Math.min(1600, t * 60);
      }

      // the bee: follows the finger, or the arrow keys
      const k = 260 * dt;
      if (keys.has("ArrowLeft")) bee.tx -= k;
      if (keys.has("ArrowRight")) bee.tx += k;
      if (keys.has("ArrowUp")) bee.ty -= k;
      if (keys.has("ArrowDown")) bee.ty += k;
      bee.tx = Math.max(16, Math.min(W - 16, bee.tx));
      bee.ty = Math.max(16, Math.min(H - 16, bee.ty));
      const ease = bee.stun > 0 ? 0.02 : 0.16;
      const dx = bee.tx - bee.x;
      if (Math.abs(dx) > 1) bee.face = dx > 0 ? 1 : -1;
      bee.x += dx * ease;
      bee.y += (bee.ty - bee.y) * ease;
      bee.stun = Math.max(0, bee.stun - dt);

      // pollinate
      for (const b of buds) {
        if (!b.open && bee.stun === 0 && Math.hypot(b.x - bee.x, b.y - bee.y) < 30) {
          b.open = now;
          count++;
          setOpened(count);
          for (let s = 0; s < 10; s++) {
            const a = Math.random() * Math.PI * 2;
            sparks.push({ x: b.x, y: b.y, vx: Math.cos(a) * 80, vy: Math.sin(a) * 80 - 30, life: 0.8, color: ["#ffe680", "#ffc2d6", "#ffffff"][s % 3] });
          }
        }
      }
      // a bud left alone too long withers and goes
      for (let i = buds.length - 1; i >= 0; i--) {
        const b = buds[i];
        if ((!b.open && now - b.born > 6500) || (b.open && now - b.open > 2500)) buds.splice(i, 1);
      }
      for (let i = clouds.length - 1; i >= 0; i--) {
        const c = clouds[i];
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        if (c.x < -120 || c.x > W + 120) clouds.splice(i, 1);
        else if (bee.stun === 0 && Math.hypot(c.x - bee.x, c.y - bee.y) < c.r * 0.85) bee.stun = 1.2;
      }

      // draw
      ctx.clearRect(0, 0, W, H);
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, "#eaf6d8");
      sky.addColorStop(1, "#b9dc95");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = "#5f8f4a";
      for (let gx = 0; gx < W; gx += 18) ctx.fillRect(gx + ((gx * 7) % 11), H - 30 - ((gx * 13) % 40), 2, 30 + ((gx * 13) % 40));
      ctx.globalAlpha = 1;

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const b of buds) {
        if (b.open) {
          const g = Math.min(1, (now - b.open) / 300);
          ctx.font = `${22 + g * 12}px serif`;
          ctx.globalAlpha = 1 - Math.max(0, (now - b.open - 1800) / 700);
          ctx.fillText(BLOOMS[b.kind], b.x, b.y);
          ctx.globalAlpha = 1;
        } else {
          const age = (now - b.born) / 6500;
          const pulse = 1 + Math.sin(now / 180 + b.x) * 0.08;
          ctx.fillStyle = "#4f8a3a";
          ctx.fillRect(b.x - 1, b.y, 2, 16);
          ctx.beginPath();
          ctx.fillStyle = age > 0.7 ? "#b79a72" : "#ff9ec0";
          ctx.ellipse(b.x, b.y, 7 * pulse, 10 * pulse, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.fillStyle = "#6fae52";
          ctx.ellipse(b.x, b.y + 5, 8, 5, 0, 0, Math.PI);
          ctx.fill();
        }
      }
      for (const c of clouds) {
        const grd = ctx.createRadialGradient(c.x, c.y, 4, c.x, c.y, c.r);
        grd.addColorStop(0, "rgba(120,120,110,0.75)");
        grd.addColorStop(1, "rgba(150,150,140,0)");
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vy += 60 * dt;
        s.life -= dt;
        if (s.life <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = s.life;
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      ctx.save();
      ctx.translate(bee.x, bee.y + Math.sin(now / 90) * 2);
      ctx.scale(-bee.face, 1);
      if (bee.stun > 0) ctx.rotate(Math.sin(now / 50) * 0.5);
      ctx.font = "30px serif";
      ctx.globalAlpha = bee.stun > 0 ? 0.55 : 1;
      ctx.fillText("🐝", 0, 0);
      ctx.restore();
      ctx.globalAlpha = 1;

      if (remaining <= 0) {
        setPhase("done");
        const seeds = beeSeeds(count);
        const line = count >= 22 ? `${count} flowers opened. The whole meadow is humming.` : count >= 12 ? `${count} flowers opened. A busy, happy bee.` : `${count} flowers opened. A gentle first flight.`;
        window.setTimeout(() => doneRef.current(seeds, line), 1600);
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerdown", onMove);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
    };
  }, [phase]);

  return (
    <section className="ex-card !p-5 sm:!p-8 max-w-[46rem] mx-auto text-center" aria-labelledby="bees-title">
      <p className="mpe-mono text-[0.75rem]" style={{ color: "var(--teal)" }}>
        Arcade · Pollinator Flight
      </p>
      <h2 id="bees-title" className="gift-elven text-2xl sm:text-3xl mt-1">
        Wake the <span className="gift-iris">meadow</span>
      </h2>
      <p className="mpe-soft mt-2">
        Steer the bee with your finger, your mouse or the arrow keys. Touch pink buds to open them. Grey spray slows you down. 12 flowers earn two seeds, 22 earn three.
      </p>
      <div className="flex justify-between items-center mt-4 mpe-mono text-[0.8rem]" aria-live="polite">
        <span>🌸 {opened} opened</span>
        <span>{phase === "flying" ? `${left}s` : phase === "done" ? "Time" : `${FLIGHT_SECONDS}s`}</span>
      </div>
      <div className="gift-meadow mt-2">
        <canvas ref={canvasRef} tabIndex={0} className="gift-meadow-canvas" aria-label="The meadow. Move the bee with the pointer or the arrow keys." />
        {phase === "ready" && (
          <div className="gift-meadow-cover">
            <span className="text-5xl" aria-hidden="true">
              🐝
            </span>
            <button
              type="button"
              className="mpe-btn mpe-btn-gold mt-4 px-8 py-3.5 !text-base"
              onClick={() => {
                canvasRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
                setPhase("flying");
              }}
            >
              Take flight
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

export const MINI_GAME_CSS = `
.gift-gamecard { display: flex; flex-direction: column; align-items: flex-start; text-align: left; padding: 1.4rem; border-radius: 10px;
  background: rgba(251,247,236,0.95); border: 1.5px solid var(--ink); box-shadow: 5px 7px 0 var(--tan); transition: transform .2s ease, box-shadow .2s ease; }
.gift-gamecard:hover { transform: translateY(-3px); box-shadow: 7px 10px 0 var(--tan); }
.gift-gamecard:focus-visible { outline: 2px solid var(--sea); outline-offset: 3px; }
.gift-seed { width: 26px; height: 34px; border-radius: 50% 50% 50% 50% / 60% 60% 40% 40%; background: rgba(36,38,29,0.12); border: 1.5px dashed rgba(36,38,29,0.3); }
.gift-seed.is-won { border: 1.5px solid #6b4a24; background: radial-gradient(circle at 35% 30%, #f3d595, #b07a3c 60%, #6b4a24);
  box-shadow: 0 0 18px rgba(255,214,120,0.8); animation: gift-seed-drop .7s cubic-bezier(.2,1.5,.4,1) both; }
.gift-seed.is-spent { border: 1.5px solid rgba(107,74,36,0.45); background: rgba(176,122,60,0.18); }
@keyframes gift-seed-drop { from { opacity: 0; transform: translateY(-40px) rotate(-30deg) scale(.6); } to { opacity: 1; transform: none; } }
.gift-guild-ring { position: relative; width: min(78vw, 300px); aspect-ratio: 1; margin-left: auto; margin-right: auto; border-radius: 50%;
  background: radial-gradient(circle, rgba(196,224,150,0.7), rgba(160,200,120,0.35) 60%, transparent 72%); }
.gift-guild-tree { position: absolute; left: 50%; top: 50%; transform: translate(-50%,-50%); font-size: min(22vw, 88px); transition: transform .8s cubic-bezier(.2,1.4,.4,1); }
.gift-guild-tree.is-planted { transform: translate(-50%,-50%) scale(1.25); filter: drop-shadow(0 0 18px rgba(255,236,150,0.9)); }
.gift-guild-spot { position: absolute; width: 27%; aspect-ratio: 1; border-radius: 50%; display: grid; place-items: center; font-size: min(9vw, 36px);
  border: 1.5px dashed rgba(36,38,29,0.35); background: rgba(251,247,236,0.7); transform: translate(-50%,-50%); transition: transform .3s ease, background .3s ease; }
.gift-guild-spot.s0 { left: 50%; top: 9%; } .gift-guild-spot.s1 { left: 91%; top: 50%; } .gift-guild-spot.s2 { left: 50%; top: 91%; } .gift-guild-spot.s3 { left: 9%; top: 50%; }
.gift-guild-spot.is-full { border-style: solid; border-color: #4b6b3a; background: rgba(236,246,220,0.95); }
.gift-guild-spot.is-harm { border-color: #9a3b2c; background: rgba(250,225,215,0.95); }
.gift-role { font-size: .8rem; padding: .3rem .65rem; border-radius: 999px; border: 1.5px solid rgba(36,38,29,0.25); color: var(--ink-soft); background: rgba(251,247,236,0.8); transition: all .3s ease; }
.gift-role.is-on { border-color: #4b6b3a; background: #2f5236; color: #f8f2e3; }
.gift-plant { width: 100%; height: 100%; text-align: left; padding: .7rem .8rem; border-radius: 8px; background: rgba(251,247,236,0.95);
  border: 1.5px solid rgba(36,38,29,0.3); transition: transform .15s ease, border-color .15s ease, background .15s ease; }
.gift-plant:not(:disabled):hover { transform: translateY(-2px); border-color: var(--ink); }
.gift-plant.is-on { border-color: #2f5236; background: rgba(214,236,196,0.95); box-shadow: 3px 4px 0 var(--tan); }
.gift-plant:disabled:not(.is-on) { opacity: .45; }
.gift-meadow { position: relative; border-radius: 10px; overflow: hidden; border: 1.5px solid var(--ink); box-shadow: 5px 7px 0 var(--tan); }
.gift-meadow-canvas { display: block; width: 100%; aspect-ratio: 3 / 2; touch-action: none; cursor: none; }
@media (max-width: 640px) { .gift-meadow-canvas { aspect-ratio: 4 / 5; } }
.gift-meadow-canvas:focus-visible { outline: 3px solid var(--sea); outline-offset: -3px; }
.gift-meadow-cover { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
  background: linear-gradient(rgba(234,246,216,0.85), rgba(185,220,149,0.85)); }
@media (prefers-reduced-motion: reduce) { .gift-seed.is-won, .gift-guild-tree { animation: none; transition: none; } }
`;
