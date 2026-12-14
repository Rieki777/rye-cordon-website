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
          blurb="Fly a bee across the meadow for 30 seconds. Open every bud you can while dragonflies hunt you."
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
/** flowers to open for two seeds and for three */
export const BEE_TWO = 18;
export const BEE_THREE = 30;
export const beeSeeds = (opened: number) => (opened >= BEE_THREE ? 3 : opened >= BEE_TWO ? 2 : 1);
const RESPAWN = 3; // seconds the bee is gone after a dragonfly catches it
const SHIELD = 2; // seconds of safety when it pops back

type Bud = { x: number; y: number; born: number; open: number; kind: number };
type Fly = { x: number; y: number; a: number; speed: number; phase: number; rest: number };
type Puff = { x: number; y: number; vx: number; vy: number; life: number; color: string; r: number };
const BLOOMS = ["🌸", "🌼", "🌺", "🌻", "🪻", "🌷"];

/** a dragonfly: a slim blue body with four glassy wings that beat */
function drawDragonfly(ctx: CanvasRenderingContext2D, f: Fly, u: number, now: number) {
  ctx.save();
  ctx.translate(f.x, f.y);
  ctx.rotate(f.a);
  ctx.scale(u, u);
  const beat = 0.35 + Math.abs(Math.sin(now / 28 + f.phase)) * 0.65;
  ctx.fillStyle = "rgba(220, 240, 255, 0.55)";
  ctx.strokeStyle = "rgba(90, 140, 170, 0.6)";
  ctx.lineWidth = 0.8;
  for (const [ox, len] of [
    [4, 17],
    [-3, 15],
  ] as const) {
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(ox, side * len * 0.5 * beat, 3.4, len * 0.5 * beat, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  const body = ctx.createLinearGradient(-20, 0, 12, 0);
  body.addColorStop(0, "#1d5f7a");
  body.addColorStop(1, "#3fb6c9");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(-7, 0, 15, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(6, 0, 4.2, 3.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#0f2f3d";
  ctx.beginPath();
  ctx.arc(10.5, -2, 1.8, 0, Math.PI * 2);
  ctx.arc(10.5, 2, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function PollinatorFlight({ onDone }: { onDone: (seeds: number, line: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [phase, setPhase] = useState<"ready" | "flying" | "done">("ready");
  const [left, setLeft] = useState(FLIGHT_SECONDS);
  const [opened, setOpened] = useState(0);
  const [caught, setCaught] = useState(0);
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
    // one unit: sizes and speeds follow the meadow, so a phone plays like a laptop
    const u = Math.min(W, H) / 400;

    const bee = { x: W / 2, y: H * 0.6, tx: W / 2, ty: H * 0.6, face: 1, alive: true, back: 0, shield: SHIELD };
    const buds: Bud[] = [];
    const flies: Fly[] = [];
    const puffs: Puff[] = [];
    let count = 0;
    let caughtCount = 0;
    let last = performance.now();
    const start = last;
    let nextBud = 0;
    let shownLeft = FLIGHT_SECONDS;
    let raf = 0;
    const keys = new Set<string>();
    if (import.meta.env.DEV) (window as unknown as { __bees: unknown }).__bees = { bee, buds, flies, W, H, u };

    const toLocal = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      bee.tx = ((e.clientX - r.left) / r.width) * W;
      // on a touch screen the bee flies just above the fingertip, where it can be seen
      bee.ty = ((e.clientY - r.top) / r.height) * H - (e.pointerType === "touch" ? 44 * u : 0);
    };
    const onKey = (e: KeyboardEvent) => {
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
        e.preventDefault();
        if (e.type === "keydown") keys.add(e.key);
        else keys.delete(e.key);
      }
    };
    canvas.addEventListener("pointermove", toLocal);
    canvas.addEventListener("pointerdown", toLocal);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    canvas.focus({ preventScroll: true });

    const spawnBud = (now: number) => {
      // never right under the bee, never on top of another bud
      for (let tries = 0; tries < 14; tries++) {
        const x = 26 * u + Math.random() * (W - 52 * u);
        const y = 34 * u + Math.random() * (H - 80 * u);
        if (Math.hypot(x - bee.x, y - bee.y) < 80 * u) continue;
        if (buds.some((b) => Math.hypot(b.x - x, b.y - y) < 46 * u)) continue;
        buds.push({ x, y, born: now, open: 0, kind: Math.floor(Math.random() * BLOOMS.length) });
        return;
      }
    };
    const spawnFly = () => {
      // in from an edge, away from the bee
      const edge = Math.floor(Math.random() * 4);
      const x = edge === 0 ? -20 : edge === 1 ? W + 20 : Math.random() * W;
      const y = edge === 2 ? -20 : edge === 3 ? H + 20 : Math.random() * H;
      flies.push({ x, y, a: Math.atan2(bee.y - y, bee.x - x), speed: 0, phase: Math.random() * 10, rest: 0 });
    };
    const burst = (x: number, y: number, colors: string[], n: number, speed: number) => {
      for (let s = 0; s < n; s++) {
        const a = Math.random() * Math.PI * 2;
        const v = speed * (0.4 + Math.random() * 0.8);
        puffs.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20 * u, life: 0.9, color: colors[s % colors.length], r: (2 + Math.random() * 2) * u });
      }
    };

    const frame = (now: number) => {
      const dt = Math.min(50, now - last) / 1000;
      last = now;
      const t = (now - start) / 1000;
      const remaining = Math.max(0, FLIGHT_SECONDS - t);
      if (Math.ceil(remaining) !== shownLeft) setLeft((shownLeft = Math.ceil(remaining)));

      // the meadow keeps budding, faster as the clock runs; a bud left alone withers
      if (now - start > nextBud) {
        if (buds.filter((b) => !b.open).length < 5) spawnBud(now);
        nextBud += 640 - Math.min(260, t * 9);
      }
      // more hunters as the clock runs: one at once, a second at 7 seconds, a third at 17
      const want = t < 7 ? 1 : t < 17 ? 2 : 3;
      if (flies.length < want) spawnFly();

      // the bee: follows the finger or the arrow keys, at a steady top speed
      const ks = 300 * u * dt;
      if (keys.has("ArrowLeft")) bee.tx -= ks;
      if (keys.has("ArrowRight")) bee.tx += ks;
      if (keys.has("ArrowUp")) bee.ty -= ks;
      if (keys.has("ArrowDown")) bee.ty += ks;
      bee.tx = Math.max(14 * u, Math.min(W - 14 * u, bee.tx));
      bee.ty = Math.max(14 * u, Math.min(H - 14 * u, bee.ty));
      if (bee.alive) {
        const dx = bee.tx - bee.x;
        const dy = bee.ty - bee.y;
        const d = Math.hypot(dx, dy);
        // a steady top speed: fast enough to dodge, slow enough that the dragonflies matter
        const step = Math.min(d, 360 * u * dt);
        if (d > 0.5) {
          bee.x += (dx / d) * step;
          bee.y += (dy / d) * step;
        }
        if (Math.abs(dx) > 2) bee.face = dx > 0 ? 1 : -1;
        bee.shield = Math.max(0, bee.shield - dt);
      } else {
        bee.back -= dt;
        if (bee.back <= 0) {
          // pops back where the finger is
          bee.alive = true;
          bee.x = bee.tx;
          bee.y = bee.ty;
          bee.shield = SHIELD;
          burst(bee.x, bee.y, ["#ffe680", "#ffffff"], 12, 90 * u);
        }
      }

      // the hunt: each dragonfly turns toward the bee a little slower than the bee can dodge
      for (const f of flies) {
        const top = (145 + Math.min(70, t * 3)) * u;
        f.rest = Math.max(0, f.rest - dt);
        f.speed = Math.min(top, f.speed + 200 * u * dt);
        let want = f.a;
        if (bee.alive && f.rest === 0) want = Math.atan2(bee.y - f.y, bee.x - f.x);
        else want = f.a + Math.sin(now / 600 + f.phase) * 0.8; // wander while the bee is gone, or while digesting
        let turn = want - f.a;
        while (turn > Math.PI) turn -= Math.PI * 2;
        while (turn < -Math.PI) turn += Math.PI * 2;
        f.a += Math.max(-2.4 * dt, Math.min(2.4 * dt, turn));
        f.x += Math.cos(f.a) * f.speed * dt;
        f.y += Math.sin(f.a) * f.speed * dt;
        // the meadow's edge turns them back
        if (f.x < -30 || f.x > W + 30 || f.y < -30 || f.y > H + 30) f.a = Math.atan2(H / 2 - f.y, W / 2 - f.x);
        if (bee.alive && bee.shield === 0 && Math.hypot(f.x - bee.x, f.y - bee.y) < 19 * u) {
          bee.alive = false;
          bee.back = RESPAWN;
          caughtCount++;
          setCaught(caughtCount);
          burst(bee.x, bee.y, ["#ffd23f", "#2b2b2b", "#ffffff"], 16, 120 * u);
          f.rest = RESPAWN + SHIELD + 1.5; // a dragonfly that has eaten wanders off to rest
        }
      }

      // pollinate
      if (bee.alive) {
        for (const b of buds) {
          if (!b.open && Math.hypot(b.x - bee.x, b.y - bee.y) < 24 * u) {
            b.open = now;
            count++;
            setOpened(count);
            burst(b.x, b.y, ["#ffe680", "#ffc2d6", "#ffffff"], 10, 80 * u);
          }
        }
      }
      for (let i = buds.length - 1; i >= 0; i--) {
        const b = buds[i];
        if ((!b.open && now - b.born > 4600) || (b.open && now - b.open > 2500)) buds.splice(i, 1);
      }

      // draw: the meadow
      ctx.clearRect(0, 0, W, H);
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, "#eaf6d8");
      sky.addColorStop(1, "#b9dc95");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = "rgba(95, 143, 74, 0.28)";
      ctx.lineWidth = 1.5;
      for (let gx = 6; gx < W; gx += 14) {
        const h = (18 + ((gx * 13) % 30)) * u;
        ctx.beginPath();
        ctx.moveTo(gx, H);
        ctx.quadraticCurveTo(gx + 4 + Math.sin(now / 900 + gx) * 3, H - h * 0.6, gx + 2 + Math.sin(now / 700 + gx) * 4, H - h);
        ctx.stroke();
      }

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const b of buds) {
        if (b.open) {
          const g = Math.min(1, (now - b.open) / 300);
          ctx.font = `${(22 + g * 12) * u}px serif`;
          ctx.globalAlpha = 1 - Math.max(0, (now - b.open - 1800) / 700);
          ctx.fillText(BLOOMS[b.kind], b.x, b.y);
          ctx.globalAlpha = 1;
        } else {
          const age = (now - b.born) / 4600;
          const pulse = 1 + Math.sin(now / 180 + b.x) * 0.08;
          ctx.fillStyle = "#4f8a3a";
          ctx.fillRect(b.x - 1, b.y, 2, 16 * u);
          ctx.beginPath();
          ctx.fillStyle = age > 0.7 ? "#b79a72" : "#ff9ec0";
          ctx.ellipse(b.x, b.y, 7 * u * pulse, 10 * u * pulse, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.fillStyle = "#6fae52";
          ctx.ellipse(b.x, b.y + 5 * u, 8 * u, 5 * u, 0, 0, Math.PI);
          ctx.fill();
        }
      }
      for (let i = puffs.length - 1; i >= 0; i--) {
        const s = puffs[i];
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vy += 60 * u * dt;
        s.life -= dt;
        if (s.life <= 0) {
          puffs.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = Math.min(1, s.life * 1.4);
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // the bee: always drawn while it lives
      if (bee.alive) {
        ctx.save();
        ctx.translate(bee.x, bee.y + Math.sin(now / 90) * 2 * u);
        if (bee.shield > 0) {
          ctx.beginPath();
          ctx.strokeStyle = `rgba(255, 236, 140, ${0.5 + 0.4 * Math.sin(now / 80)})`;
          ctx.lineWidth = 3 * u;
          ctx.arc(0, 0, 22 * u, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.scale(-bee.face, 1);
        ctx.font = `${30 * u}px serif`;
        ctx.fillText("🐝", 0, 0);
        ctx.restore();
      }
      for (const f of flies) drawDragonfly(ctx, f, u * 1.6, now);

      // the countdown while the bee is gone
      if (!bee.alive) {
        const n = Math.ceil(bee.back);
        const frac = bee.back - Math.floor(bee.back);
        ctx.fillStyle = "rgba(29, 31, 58, 0.18)";
        ctx.fillRect(0, 0, W, H);
        ctx.font = `700 ${(64 + frac * 30) * u}px 'Cinzel Decorative', Cinzel, serif`;
        ctx.fillStyle = `rgba(255, 255, 255, ${0.5 + frac * 0.5})`;
        ctx.strokeStyle = "rgba(29, 31, 58, 0.6)";
        ctx.lineWidth = 3 * u;
        ctx.strokeText(String(n), W / 2, H / 2);
        ctx.fillText(String(n), W / 2, H / 2);
        ctx.font = `600 ${15 * u}px Cinzel, serif`;
        ctx.fillStyle = "#1d1f3a";
        ctx.fillText("Caught by a dragonfly. A new bee is coming", W / 2, H / 2 + 52 * u);
      }

      if (remaining <= 0) {
        setPhase("done");
        const seeds = beeSeeds(count);
        const line =
          count >= BEE_THREE ? `${count} flowers opened. The whole meadow is humming.` : count >= BEE_TWO ? `${count} flowers opened. A busy, brave bee.` : `${count} flowers opened. A gentle first flight.`;
        window.setTimeout(() => doneRef.current(seeds, line), 1600);
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      canvas.removeEventListener("pointermove", toLocal);
      canvas.removeEventListener("pointerdown", toLocal);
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
        Steer the bee with your finger, your mouse or the arrow keys. Touch pink buds to open them. Dragonflies are hunting your bee: if one catches it, a new bee comes in three seconds. {BEE_TWO} flowers earn two seeds, {BEE_THREE} earn three.
      </p>
      <div className="flex justify-between items-center mt-4 mpe-mono text-[0.8rem]" aria-live="polite">
        <span>🌸 {opened} opened</span>
        {caught > 0 && <span>Caught {caught === 1 ? "once" : `${caught} times`}</span>}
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
