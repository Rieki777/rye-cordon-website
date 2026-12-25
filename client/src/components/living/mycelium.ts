/*
 * Mycelium you grow by hand. Tap the soil to wake a spore, tap a second spot
 * in the soil, and a network grows between them, branching as it goes.
 * There are three to find, one for each way fungi weave the underground,
 * and like the plants and the airships they're found once, in any garden.
 *
 * Geometry comes from a seed, so a saved network grows back exactly as it
 * was. Everything lives in painting coordinates (u, v in 0..1) and travels
 * with the painting. Drawn on the living ground's canvas, under the plants.
 * And a grown network does what real ones do: it fruits. Three small mushrooms
 * come up through the grass over one of its spores.
 */

export type Fungus = {
  id: string;
  name: string;
  note: string;
  /** trunk and branch widths at full size (px), how often it branches, how deep */
  trunk: number;
  twig: number;
  every: number;
  depth: number;
  reach: [number, number];
  wobble: number;
  strands: number;
};

export const FUNGI: Fungus[] = [
  {
    id: "mycorrhiza",
    name: "Golden mycorrhiza",
    note: "fine threads that reach into roots and trade water and minerals for the plant's sugars",
    trunk: 1.9,
    twig: 0.85,
    every: 16,
    depth: 3,
    reach: [18, 58],
    wobble: 6,
    strands: 1,
  },
  {
    id: "cords",
    name: "Wood wide web",
    note: "cream cords that link the roots of many trees into one network",
    trunk: 2.8,
    twig: 1.2,
    every: 46,
    depth: 2,
    reach: [30, 96],
    wobble: 3.5,
    strands: 3,
  },
  {
    id: "foxfire",
    name: "Foxfire",
    note: "some fungi glow in the dark, and old woodcutters called the light on rotting logs foxfire",
    trunk: 1.7,
    twig: 0.9,
    every: 28,
    depth: 2,
    reach: [22, 74],
    wobble: 8,
    strands: 1,
  },
];

/** cap = the mushrooms' lit side, their own colour and their stem */
const STYLE: Record<string, { under: string; line: string; tip: string; underW: number; cap: [string, string, string] }> = {
  mycorrhiza: { under: "255,246,214", line: "255,196,64", tip: "255,240,190", underW: 3.2, cap: ["#ffe3a3", "#cf8226", "#fbeecb"] },
  cords: { under: "70,48,24", line: "244,232,206", tip: "255,250,236", underW: 2.2, cap: ["#f0cda0", "#96592c", "#fbf1dd"] },
  foxfire: { under: "110,255,200", line: "176,255,226", tip: "210,255,240", underW: 6, cap: ["#ecfff7", "#5fbf9f", "#f1fff8"] },
};

/** a polyline that starts growing at t0 and is fully grown at t1 (0..1 of the whole network) */
type Seg = { pts: Array<[number, number]>; t0: number; t1: number; w: number };
export type Net = {
  f: Fungus;
  a: [number, number];
  b: [number, number];
  seed: number;
  segs: Seg[];
  trunk: Array<[number, number]>;
  vMin: number;
  vMax: number;
  born: number;
  dying: number;
  pulses: number[];
  /** where its mushrooms come up: open grass over one of its spores (none where there isn't any) */
  fruit?: [number, number] | null;
  /** once grown: its threads as paths in painting pixels, one per width, for a painting `size` px tall */
  grown?: { size: number; paths: Array<{ w: number; path: Path2D }> };
};

/** small and fast: the same seed always draws the same network */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Grow a network from a to b (painting coords). `pw`/`ph` are the painting's
 * size in px, so branches have the same length on every screen. `soil` keeps
 * the side branches underground.
 */
export function buildNet(
  f: Fungus,
  a: [number, number],
  b: [number, number],
  seed: number,
  pw: number,
  ph: number,
  soil: (u: number, v: number) => boolean,
  now = 0,
): Net {
  const r = rng(seed);
  const ax = a[0] * pw;
  const ay = a[1] * ph;
  const bx = b[0] * pw;
  const by = b[1] * ph;
  const d = Math.hypot(bx - ax, by - ay) || 1;
  const ux = (bx - ax) / d;
  const uy = (by - ay) / d;
  const nx = -uy;
  const ny = ux;
  const segs: Seg[] = [];
  const toUV = (x: number, y: number): [number, number] => [x / pw, y / ph];
  const TRUNK_END = 0.72; // the trunk reaches b at 72% of the growth; branches finish after

  // the trunk: a wandering thread that dips a little deeper in the middle
  const n = Math.max(8, Math.round(d / 12));
  const trunkPx: Array<[number, number]> = [];
  let wob = 0;
  const sag = Math.min(60, d * 0.12) * (r() < 0.5 ? 1 : 0.6);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    wob += (r() - 0.5) * f.wobble;
    wob *= 0.88;
    const bend = Math.sin(t * Math.PI) * sag;
    trunkPx.push([ax + (bx - ax) * t + nx * wob, ay + (by - ay) * t + ny * wob + bend]);
  }
  const trunk = trunkPx.map(([x, y]) => toUV(x, y));
  for (let s = 0; s < f.strands; s++) {
    // cords are braided from a few strands around the same path
    const off = f.strands > 1 ? (s - (f.strands - 1) / 2) * 1.6 : 0;
    const ph0 = r() * Math.PI * 2;
    const pts = trunkPx.map(([x, y], i) => {
      const k = off * Math.sin(i * 0.9 + ph0);
      return toUV(x + nx * k, y + ny * k);
    });
    segs.push({ pts, t0: 0, t1: TRUNK_END, w: f.trunk * (s === 0 ? 1 : 0.7) });
  }

  // branches: from the trunk, then from branches, each one a little finer
  const grow = (x: number, y: number, ang: number, len: number, level: number, t0: number) => {
    const steps = Math.max(3, Math.round(len / 7));
    const pts: Array<[number, number]> = [toUV(x, y)];
    let cx = x;
    let cy = y;
    let a0 = ang;
    for (let i = 1; i <= steps; i++) {
      a0 += (r() - 0.5) * 0.5;
      cx += Math.cos(a0) * (len / steps);
      cy += Math.sin(a0) * (len / steps);
      if (!soil(cx / pw, cy / ph)) break;
      pts.push(toUV(cx, cy));
    }
    if (pts.length < 2) return;
    const t1 = Math.min(1, t0 + 0.06 + (len / 400) * 0.5);
    segs.push({ pts, t0, t1, w: Math.max(0.45, f.twig * (1 - (level - 1) * 0.28)) });
    if (level >= f.depth) return;
    const kids = level === 1 ? 2 : 1;
    for (let k = 0; k < kids; k++) {
      if (r() < 0.35) continue;
      const j = 1 + Math.floor(r() * (pts.length - 1));
      const [px, py] = pts[j];
      const side = r() < 0.5 ? -1 : 1;
      grow(px * pw, py * ph, a0 + side * (0.5 + r() * 0.7), len * (0.45 + r() * 0.3), level + 1, t0 + ((t1 - t0) * j) / pts.length);
    }
  };
  const along = Math.max(1, Math.floor(d / f.every));
  for (let i = 1; i < along; i++) {
    if (r() < 0.22) continue;
    const t = (i + (r() - 0.5) * 0.6) / along;
    const j = Math.min(n, Math.max(0, Math.round(t * n)));
    const [px, py] = trunkPx[j];
    const side = i % 2 === 0 ? 1 : -1;
    const dir = Math.atan2(uy, ux) + side * (0.7 + r() * 0.8);
    const len = f.reach[0] + r() * (f.reach[1] - f.reach[0]);
    grow(px, py, dir, len, 1, (j / n) * TRUNK_END);
  }
  // a little fan at each end, where the threads first found each other
  for (const [ex, ey, base] of [
    [ax, ay, Math.atan2(-uy, -ux)],
    [bx, by, Math.atan2(uy, ux)],
  ] as Array<[number, number, number]>) {
    for (let k = 0; k < 3; k++) grow(ex, ey, base + (k - 1) * 0.8 + (r() - 0.5) * 0.4, f.reach[0] * 0.8, 2, ex === ax ? 0.02 : TRUNK_END);
  }

  let vMin = 1;
  let vMax = 0;
  for (const s of segs)
    for (const [, v] of s.pts) {
      if (v < vMin) vMin = v;
      if (v > vMax) vMax = v;
    }
  return { f, a, b, seed, segs, trunk, vMin, vMax, born: now, dying: 0, pulses: [] };
}

export const GROW_MS = 2600;

const glowCache = new Map<string, HTMLCanvasElement>();
function glow(rgb: string, r: number) {
  const key = `${rgb}/${r}`;
  const hit = glowCache.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = c.height = r * 2;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, `rgba(${rgb},0.95)`);
  grad.addColorStop(0.3, `rgba(${rgb},0.4)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, r * 2, r * 2);
  glowCache.set(key, c);
  return c;
}

export function pointAlong(pts: Array<[number, number]>, t: number): [number, number] {
  const f = Math.max(0, Math.min(0.9999, t)) * (pts.length - 1);
  const i = Math.floor(f);
  const k = f - i;
  const [x0, y0] = pts[i];
  const [x1, y1] = pts[Math.min(pts.length - 1, i + 1)];
  return [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k];
}

const FRUIT_MS = 1100; // from the last thread to the last mushroom

/** is this network still growing, fruiting, fading or carrying a pulse? */
export const netBusy = (n: Net, now: number) => now - n.born < GROW_MS + FRUIT_MS + 100 || n.dying > 0 || n.pulses.length > 0;

const CAP = 64;
const capCache = new Map<string, HTMLCanvasElement>();
/** a mushroom in the ink and wash of the plants, CAP px tall, its foot at the bottom middle: painted once, then only stamped */
function mushroom(id: string) {
  const hit = capCache.get(id);
  if (hit) return hit;
  const [light, cap, stem] = STYLE[id].cap;
  const h = CAP;
  const c = document.createElement("canvas");
  c.width = h * 1.2;
  c.height = h * 1.2;
  const g = c.getContext("2d")!;
  g.translate(c.width / 2, h * 1.08);
  const wash = (x0: number, x1: number, from: string, to: string) => {
    const w = g.createLinearGradient(x0 * h, 0, x1 * h, 0);
    w.addColorStop(0.2, from);
    w.addColorStop(1, to);
    return w;
  };
  g.lineJoin = "round";
  g.lineCap = "round";
  g.fillStyle = "rgba(60,44,24,.22)";
  g.beginPath();
  g.ellipse(0, 0, 0.34 * h, 0.09 * h, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "rgba(84,58,32,.75)";
  g.lineWidth = 0.028 * h;
  // the stem, a little swollen at the foot
  g.beginPath();
  g.moveTo(-0.12 * h, 0);
  g.bezierCurveTo(-0.1 * h, -0.16 * h, -0.03 * h, -0.34 * h, -0.075 * h, -0.64 * h);
  g.lineTo(0.075 * h, -0.64 * h);
  g.bezierCurveTo(0.05 * h, -0.34 * h, 0.1 * h, -0.16 * h, 0.13 * h, 0);
  g.quadraticCurveTo(0, 0.05 * h, -0.12 * h, 0);
  g.fillStyle = wash(-0.14, 0.16, stem, cap);
  g.fill();
  g.stroke();
  // the gills in the shade of the cap
  g.beginPath();
  g.ellipse(0, -0.585 * h, 0.4 * h, 0.085 * h, 0, 0, Math.PI * 2);
  g.fillStyle = "rgba(88,58,34,.62)";
  g.fill();
  // the cap: a wash that pools at its right edge, and the light where the sun lies on it
  g.beginPath();
  g.moveTo(-0.47 * h, -0.56 * h);
  g.bezierCurveTo(-0.47 * h, -0.86 * h, -0.2 * h, -1.02 * h, 0.03 * h, -h);
  g.bezierCurveTo(0.28 * h, -0.98 * h, 0.47 * h, -0.82 * h, 0.46 * h, -0.55 * h);
  g.bezierCurveTo(0.28 * h, -0.66 * h, -0.26 * h, -0.67 * h, -0.47 * h, -0.56 * h);
  g.fillStyle = wash(-0.5, 0.5, light, cap);
  g.fill();
  g.stroke();
  g.beginPath();
  g.ellipse(-0.15 * h, -0.86 * h, 0.13 * h, 0.05 * h, -0.42, 0, Math.PI * 2);
  g.fillStyle = "rgba(255,252,236,.6)";
  g.fill();
  // and the grass it came up through
  g.strokeStyle = "rgba(92,124,58,.9)";
  g.lineWidth = 0.034 * h;
  g.beginPath();
  for (const [x, tip, tall] of [[-0.2, -0.27, 0.15], [-0.1, -0.12, 0.2], [0.02, 0.05, 0.13], [0.12, 0.17, 0.21], [0.21, 0.31, 0.14]]) {
    g.moveTo(x * h, 0.04 * h);
    g.quadraticCurveTo(x * h, -tall * 0.6 * h, tip * h, -tall * h);
  }
  g.stroke();
  capCache.set(id, c);
  return c;
}

/**
 * Draw every network on screen. sx/sy turn painting coords into screen px;
 * top/bottom are the visible band (a little padded).
 */
export function drawNets(
  ctx: CanvasRenderingContext2D,
  nets: Net[],
  now: number,
  sx: (u: number) => number,
  sy: (v: number) => number,
  top: number,
  bottom: number,
  k: number,
  reduce: boolean,
) {
  for (let i = nets.length - 1; i >= 0; i--) {
    const net = nets[i];
    const fade = net.dying ? 1 - Math.min(1, (now - net.dying) / 900) : 1;
    if (fade <= 0) {
      nets.splice(i, 1);
      continue;
    }
    // spent pulses go first, on screen or off, so the loop can rest
    for (let j = net.pulses.length - 1; j >= 0; j--) if (now - net.pulses[j] > 1800) net.pulses.splice(j, 1);
    if (sy(net.vMax) < top || sy(Math.min(net.vMin, net.fruit?.[1] ?? 1)) > bottom) continue;
    const p = reduce ? 1 : Math.min(1, (now - net.born) / GROW_MS);
    const st = STYLE[net.f.id];
    const fox = net.f.id === "foxfire";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    // two passes: a soft halo, then the thread itself
    const stroke = (w: number, line: () => void) => {
      ctx.strokeStyle = `rgba(${st.under},${(fox ? 0.22 : 0.3) * fade})`;
      ctx.lineWidth = w + st.underW * k;
      line();
      ctx.strokeStyle = `rgba(${st.line},${0.92 * fade})`;
      ctx.lineWidth = w;
      line();
    };
    /** where each thread ends right now, for the glowing tips */
    const tips: Array<{ x: number; y: number; growing: boolean }> = [];
    if (p >= 1) {
      // grown: traced once, then only carried along as the painting moves
      const size = sy(1) - sy(0);
      if (net.grown?.size !== size) {
        const byWidth = new Map<number, Path2D>();
        for (const s of net.segs) {
          const path = byWidth.get(s.w) ?? new Path2D();
          byWidth.set(s.w, path);
          s.pts.forEach(([u, v], j) => (j ? path.lineTo(sx(u) - sx(0), sy(v) - sy(0)) : path.moveTo(sx(u) - sx(0), sy(v) - sy(0))));
        }
        net.grown = { size, paths: Array.from(byWidth, ([w, path]) => ({ w, path })) };
      }
      ctx.save();
      ctx.translate(sx(0), sy(0));
      for (const { w, path } of net.grown.paths) stroke(w * k, () => ctx.stroke(path));
      ctx.restore();
      if (fox) for (const s of net.segs) tips.push({ x: sx(s.pts[s.pts.length - 1][0]), y: sy(s.pts[s.pts.length - 1][1]), growing: false });
    } else {
      for (const s of net.segs) {
        if (p <= s.t0) continue;
        // each segment, cut to how far it has grown
        const g = Math.min(1, (p - s.t0) / (s.t1 - s.t0 || 1));
        const m = g * (s.pts.length - 1);
        const whole = Math.floor(m);
        const pts = s.pts.slice(0, whole + 1).map(([u, v]) => [sx(u), sy(v)] as [number, number]);
        if (g < 1 && whole + 1 < s.pts.length) {
          const [u0, v0] = s.pts[whole];
          const [u1, v1] = s.pts[whole + 1];
          const f = m - whole;
          pts.push([sx(u0 + (u1 - u0) * f), sy(v0 + (v1 - v0) * f)]);
        }
        if (pts.length < 2) continue;
        const [x, y] = pts[pts.length - 1];
        if (g < 1 || fox) tips.push({ x, y, growing: g < 1 });
        stroke(s.w * k, () => {
          ctx.beginPath();
          pts.forEach(([x, y], j) => (j ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
          ctx.stroke();
        });
      }
    }
    // growing tips glow; foxfire glows at every tip, always
    const tipGlow = glow(st.tip, fox ? 9 : 6);
    for (const { x, y, growing } of tips) {
      ctx.globalAlpha = (growing ? 0.95 : 0.55 + 0.25 * Math.sin(now / 700 + x)) * fade;
      ctx.drawImage(tipGlow, x - tipGlow.width / 2, y - tipGlow.height / 2);
    }
    // the two spores it grew between
    const spore = glow(st.tip, 12);
    for (const [u, v] of [net.a, net.b]) {
      ctx.globalAlpha = 0.85 * fade;
      ctx.drawImage(spore, sx(u) - 12, sy(v) - 12);
    }
    // and what comes of it: three mushrooms in the grass above, one after another (over the newest eight: enough for one meadow)
    if (net.fruit && i >= nets.length - 8) {
      const r = rng(net.seed ^ 0x3f);
      const big = 40 * Math.max(0.72, k);
      const x = sx(net.fruit[0]);
      const y = sy(net.fruit[1]);
      [-0.62, 0.58, 0].forEach((off, j) => {
        const h = big * [0.62, 0.76, 1][j] * (0.92 + r() * 0.16);
        const lean = off * 0.26 + (r() - 0.5) * 0.12;
        const px = x + off * big;
        const py = y + (j === 2 ? 3 : -r() * 3);
        const t = reduce ? 1 : (now - net.born - GROW_MS + 150 - j * 170) / 700;
        if (t <= 0) return;
        const up = t >= 1 ? 1 : 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;
        if (fox) {
          const lit = glow(st.tip, 34);
          ctx.globalAlpha = 0.4 * Math.min(1, t) * fade;
          ctx.drawImage(lit, px - h * 0.95, py - h * 1.6, h * 1.9, h * 1.9);
        }
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(px, py);
        ctx.rotate(lean);
        ctx.scale((h / CAP) * (0.6 + 0.4 * Math.min(1, up)), (h / CAP) * up);
        ctx.drawImage(mushroom(net.f.id), -CAP * 0.6, -CAP * 1.08);
        ctx.restore();
      });
    }
    // pulses of light carried along the trunk
    const pulse = glow(st.tip, 14);
    for (let j = net.pulses.length - 1; j >= 0; j--) {
      const t = (now - net.pulses[j]) / 1800;
      if (t < 0) continue;
      const [u, v] = pointAlong(net.trunk, t);
      ctx.globalAlpha = Math.sin(t * Math.PI) * fade;
      ctx.drawImage(pulse, sx(u) - 14, sy(v) - 14);
    }
    ctx.globalAlpha = 1;
  }
}

/** the spore waiting for its second tap: a slow breath of light */
export function drawSpore(ctx: CanvasRenderingContext2D, x: number, y: number, now: number, born: number) {
  const g = glow("255,232,170", 22);
  const t = (now - born) / 1000;
  const s = 0.75 + 0.25 * Math.sin(t * 3);
  ctx.globalAlpha = Math.min(1, t * 3) * 0.9;
  ctx.drawImage(g, x - 22 * s, y - 22 * s, 44 * s, 44 * s);
  ctx.strokeStyle = `rgba(255,236,190,${0.55 * Math.max(0, 1 - ((t * 0.8) % 1))})`;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(x, y, 8 + ((t * 0.8) % 1) * 22, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
}
