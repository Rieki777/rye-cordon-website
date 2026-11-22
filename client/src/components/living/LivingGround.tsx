/*
 * The living ground. Move across the open land of the painting (or tap it on
 * a phone) and a food forest springs up: 27 watercolor plants, three for each
 * of the nine layers. Each one lands with a seed-of-life ripple, sends
 * mycelium threads underground to its nearest neighbors, and those threads
 * carry pulses of light. The pointer itself is a spore: nearby plants and
 * sleeping spores in the soil reach threads toward it.
 *
 * Speed: one fixed 2D canvas behind the cards, sprites from one lazy-loaded
 * atlas, and the loop only runs while something is moving. Idle = zero work.
 * Plants live in the painting's own coordinates, so they travel with it.
 * Reduced motion: plants appear without the bounce, no drifting motes.
 * Rye's voice in any copy. No em-dashes.
 */

import { useEffect, useRef, useState } from "react";
import { LAYERS, PLANTS, SHIPS, paint, onPaint, type Plant, type Ship } from "./forest";
import { FILM_COUNT, filmsSeen } from "./VideoZeppelin";
import { setForestLayers, setForestSound } from "./forestSound";
import { LITE } from "@/lib/lite";

type Live = {
  id: number;
  p: Plant;
  u: number; // x / painting width
  v: number; // y / painting height (the soil point)
  size: number;
  flip: boolean;
  born: number;
  dying: number;
  sway: number;
  swayV: number;
  label: boolean;
};
type Hypha = { a: Live; b: Live; pts: Array<[number, number]>; born: number; pulses: number[] };
type Mote = { x: number; y: number; vx: number; vy: number; born: number; life: number; kind: 0 | 1; r: number };
type Ripple = { u: number; v: number; born: number; s: number };
type Fly = { u: number; v: number; stops: Live[]; i: number; leg: number; rest: number; born: number; hue: 0 | 1; fu: number; fv: number; gone: boolean };
const FLOWERS = new Set(["hibiscus", "comfrey", "tulsi", "nasturtium", "passionfruit", "lotus", "clover", "strawberry", "polebean", "coffee"]);

// the top of the coastal painting is sky, then the sunset sea between two
// green hillsides: nothing grows on the sky or the water
const SKY = 0.17;
const isGround = (u: number, v: number, narrow = false) => v > (narrow ? 0.235 : 0.255) || (!narrow && v > SKY && (u < 0.2 || u > 0.8));
const SKY_END = 0.235; // airships fly above this line
const SKIP =
  "a,button,input,textarea,select,label,summary,[role=button],[role=slider],[role=dialog],[contenteditable],p,h1,h2,h3,h4,h5,h6,li,dt,dd,blockquote,img,video,figure,iframe,svg,canvas,table,.ex-card,.mpe-card,header,nav,footer,[data-no-sprout],.zep";

export type ForestApi = {
  plantSomewhere: () => boolean;
  launchSomewhere: () => boolean;
  clear: () => void;
  setHover: (on: boolean) => void;
  celebrate: () => void;
};

const backOut = (t: number) => {
  const c = 1.9;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
};
const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);

export default function LivingGround({
  onFound,
  onShip,
  apiRef,
}: {
  onFound: (ids: string[], latest: Plant | null, isNew: boolean) => void;
  onShip: (ids: string[], latest: Ship | null, isNew: boolean, quiet?: boolean) => void;
  apiRef: React.MutableRefObject<ForestApi | null>;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const skyRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const shipRef = useRef(onShip);
  shipRef.current = onShip;
  const foundRef = useRef(onFound);
  foundRef.current = onFound;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fine = window.matchMedia("(pointer: fine)").matches;

    let W = 0;
    let H = 0;
    let dpr = 1;
    let k = 1; // plant scale for this screen
    let raf = 0;
    let seq = 0;
    let hover = fine;
    try {
      if (localStorage.getItem("mpe-forest-hover") === "off") hover = false;
    } catch {
      /* storage blocked */
    }

    const plants: Live[] = [];
    const hyphae: Hypha[] = [];
    const motes: Mote[] = [];
    const ripples: Ripple[] = [];
    const flies: Fly[] = [];
    const found = new Set<string>();
    let bag: Plant[] = [];
    const ptr = { x: -1e4, y: -1e4, vx: 0, last: 0, over: false, down: false, sx: -1e4, sy: -1e4, st: 0 };
    let lastSpawn = { x: -1e4, y: -1e4, t: 0 };
    let travel = 0;

    // sleeping spores in the soil: they only show near the pointer
    const spores: Array<[number, number]> = [];
    while (spores.length < 70) {
      const u = Math.random();
      const v = SKY + Math.random() * (0.98 - SKY);
      if (isGround(u, v)) spores.push([u, v]);
    }

    // ---------- the atlas, loaded only when someone might plant ----------
    let atlas: HTMLImageElement | null = null;
    let atlasScale = 1;
    let atlasReady = false;
    const loadAtlas = () => {
      if (atlas) return;
      const small = window.innerWidth < 760;
      atlasScale = small ? 5 / 8 : 1;
      atlas = new Image();
      atlas.decoding = "async";
      atlas.onload = () => {
        atlasReady = true;
        kick();
      };
      atlas.src = small ? "/images/plants/food-forest-v2-sm.webp" : "/images/plants/food-forest-v2.webp";
    };
    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: object) => number }).requestIdleCallback;
    const idleId = idle ? idle(loadAtlas, { timeout: 4000 }) : window.setTimeout(loadAtlas, 2500);

    // cached glow sprites (radial gradients are costly to build per frame)
    const glow = (rgb: string, r: number) => {
      const c = document.createElement("canvas");
      c.width = c.height = r * 2;
      const g = c.getContext("2d")!;
      const grad = g.createRadialGradient(r, r, 0, r, r, r);
      grad.addColorStop(0, `rgba(${rgb},0.95)`);
      grad.addColorStop(0.28, `rgba(${rgb},0.38)`);
      grad.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = grad;
      g.fillRect(0, 0, r * 2, r * 2);
      return c;
    };
    const goldGlow = glow("246,206,128", 40);
    const pulseGlow = glow("255,236,180", 16);
    const sporeGlow = glow("232,190,110", 10);
    const shade = (() => {
      const c = document.createElement("canvas");
      c.width = c.height = 64;
      const g = c.getContext("2d")!;
      const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, "rgba(70,52,30,0.55)");
      grad.addColorStop(0.55, "rgba(70,52,30,0.22)");
      grad.addColorStop(1, "rgba(70,52,30,0)");
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 64);
      return c;
    })();

    // ---------- coordinates ----------
    const ph = () => paint.height || H;
    const pw = () => paint.width || W;
    const toWorld = (x: number, y: number): [number, number] => [x / pw(), (y + paint.offset) / ph()];
    const sx = (u: number) => u * pw();
    const sy = (v: number) => v * ph() - paint.offset;

    const resize = () => {
      track?.querySelectorAll<HTMLElement>(".lg-ship").forEach((el) => {
        const v = Number(el.dataset.v);
        if (Number.isFinite(v)) el.style.top = `${(v * ph()).toFixed(1)}px`;
      });
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      k = Math.max(0.62, Math.min(1, W / 1440));
      kick();
    };

    const deep = () => W < 760 && window.scrollY > window.innerHeight * 1.2;
    const isLand = (target: EventTarget | null, x: number, y: number) => {
      if (!(target instanceof Element)) return false;
      if (target.closest(SKIP)) return false;
      if (y <= 70) return false; // not under the header
      if (deep()) return true;
      const [u, v] = toWorld(x, y);
      return isGround(u, v, W < 760); // not the sky or sea
    };

    // ---------- the sky fleet (DOM + CSS, so floating costs no JS) ----------
    const sky = skyRef.current!;
    const track = trackRef.current!;
    const fleet: Array<{ el: HTMLDivElement; born: number }> = [];
    const shipsFound = new Set<string>();
    let shipBag: Ship[] = [];
    let lastShip = 0;
    let shipTravel = 0;
    let skyArmed = false;
    const isSky = (target: Element | null, x: number, y: number) => {
      if (!target) return false;
      if (target.closest(SKIP)) return false;
      if (deep()) return false;
      const [u, v] = toWorld(x, y);
      return !isGround(u, v, W < 760) && v < SKY_END && y > 70;
    };
    const armSky = () => {
      if (skyArmed) return;
      skyArmed = true;
      const img = new Image();
      img.src = "/images/plants/airships.webp";
    };
    const launch = (x0: number, y0: number, chosen?: Ship, quiet = false) => {
      if (LITE) return; // light mode: the sky rests
      armSky();
      let x = x0;
      let y = y0;
      const now = performance.now();
      if (!shipBag.length) {
        shipBag = SHIPS.slice();
        for (let i = shipBag.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [shipBag[i], shipBag[j]] = [shipBag[j], shipBag[i]];
        }
      }
      let s0: Ship;
      if (chosen) {
        s0 = chosen;
        shipBag = shipBag.filter((b) => b.id !== chosen.id);
      } else s0 = shipBag.pop()!;
      const h = s0.h * k * (0.92 + Math.random() * 0.16);
      const [rx, ry, rw, rh] = s0.rect;
      const w = (rw / rh) * h;
      // keep the hull below the header and off the sacred seed
      y = Math.max(y, 92 + h * 0.5);
      for (const sel of [".seed", ".ex-seed-note"]) {
      const seedEl = document.querySelector(sel);
      if (seedEl) {
        const r = seedEl.getBoundingClientRect();
        if (x > r.left - w * 0.3 && x < r.right + w * 0.3 && y > r.top - h * 0.3 && y < r.bottom + h * 0.3) {
          x = r.left > w + 24 ? r.left - w * 0.55 : r.right + w * 0.55;
        }
      }
      }
      x = Math.max(w * 0.5 + 8, Math.min(W - w * 0.5 - 8, x));
      const [u, v] = toWorld(x, y);
      const scale = h / rh;
      const el = document.createElement("div");
      el.className = "lg-ship";
      el.style.left = `${(u * 100).toFixed(3)}%`;
      el.style.top = `${(v * ph()).toFixed(1)}px`;
      el.dataset.v = String(v);
      el.style.setProperty("--h", `${h.toFixed(1)}px`);
      el.style.setProperty("--drift", `${Math.random() < 0.5 ? -1 : 1}`);
      el.style.setProperty("--dur", `${(34 + Math.random() * 26).toFixed(1)}s`);
      el.style.setProperty("--bob", `${(5 + Math.random() * 3).toFixed(1)}s`);
      const art = document.createElement("div");
      art.className = "lg-ship-art";
      art.style.width = `${w.toFixed(1)}px`;
      art.style.height = `${h.toFixed(1)}px`;
      art.style.backgroundSize = `${(2776 * scale).toFixed(1)}px ${(220 * scale).toFixed(1)}px`;
      art.style.backgroundPosition = `${(-rx * scale).toFixed(1)}px ${(-ry * scale).toFixed(1)}px`;
      const tag = document.createElement("span");
      tag.className = "lg-ship-tag";
      tag.textContent = s0.name;
      // keep the name on screen near the edges
      const half = s0.name.length * 5.5 + 8;
      if (x - half < 8) tag.style.marginLeft = `${(8 - (x - half)).toFixed(0)}px`;
      else if (x + half > W - 8) tag.style.marginLeft = `${(W - 8 - (x + half)).toFixed(0)}px`;
      el.append(art, tag);
      // only the newest airship wears its name, so names never pile up
      for (const f of fleet) f.el.classList.add("is-quiet");
      track.appendChild(el);
      fleet.push({ el, born: now });
      // the oldest airship sails off when the sky gets crowded
      const cap = W < 760 ? 5 : 9;
      while (fleet.length > cap) {
        const old = fleet.shift()!;
        old.el.classList.add("is-leaving");
        window.setTimeout(() => old.el.remove(), 1800);
      }
      lastShip = now;
      shipTravel = 0;
      const isNew = !shipsFound.has(s0.id);
      shipsFound.add(s0.id);
      shipRef.current(Array.from(shipsFound), s0, isNew, quiet);
      if (e_touch) navigator.vibrate?.(8);
    };
    const placeSky = () => {
      track.style.transform = `translate3d(0, ${(-paint.offset).toFixed(1)}px, 0)`;
      // the fleet rests once the sky has scrolled away
      sky.classList.toggle("is-away", paint.offset > ph() * SKY_END + 60);
    };

    // ---------- planting ----------
    const nextPlant = () => {
      if (!bag.length) {
        bag = PLANTS.slice();
        for (let i = bag.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [bag[i], bag[j]] = [bag[j], bag[i]];
        }
      }
      return bag.pop()!;
    };

    const growHypha = (a: Live, b: Live, now: number) => {
      const ax = sx(a.u);
      const ay = sy(a.v);
      const bx = sx(b.u);
      const by = sy(b.v);
      const d = Math.hypot(bx - ax, by - ay);
      const n = Math.max(6, Math.round(d / 16));
      const nx = -(by - ay) / (d || 1);
      const ny = (bx - ax) / (d || 1);
      const pts: Array<[number, number]> = [];
      let wob = 0;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        wob += (Math.random() - 0.5) * 7;
        wob *= 0.86;
        const bend = Math.sin(t * Math.PI) * (d * 0.1 + 10) ; // sag below the surface
        const x = ax + (bx - ax) * t + nx * wob;
        const y = ay + (by - ay) * t + ny * wob + bend * 0.6 + 6;
        pts.push(toWorld(x, y));
      }
      hyphae.push({ a, b, pts, born: now, pulses: reduce ? [] : [now + 500] });
    };

    let e_touch = false;
    const spawn = (x: number, y: number, chosen?: Plant) => {
      const now = performance.now();
      const p = chosen ?? nextPlant();
      const [u, v] = toWorld(x, y);
      const live: Live = {
        id: ++seq,
        p,
        u,
        v,
        size: k * (0.9 + Math.random() * 0.22),
        flip: Math.random() < 0.5,
        born: now,
        dying: 0,
        sway: 0,
        swayV: 0,
        label: true,
      };
      // only the newest two plants wear a label
      let labels = 0;
      for (let i = plants.length - 1; i >= 0; i--) if (plants[i].label && ++labels >= 2) plants[i].label = false;
      // thread to the nearest neighbors
      const near = plants
        .filter((q) => !q.dying)
        .map((q) => ({ q, d: Math.hypot(sx(q.u) - x, sy(q.v) - y) }))
        .filter((o) => o.d < 430 * k && o.d > 8)
        .sort((m, n) => m.d - n.d)
        .slice(0, 2);
      plants.push(live);
      near.forEach((o) => growHypha(o.q, live, now));
      ripples.push({ u, v, born: now, s: live.size });
      if (!reduce) {
        for (let i = 0; i < 9; i++) {
          const a = -Math.PI * (0.15 + Math.random() * 0.7);
          const sp = 0.9 + Math.random() * 2.2;
          motes.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, born: now, life: 700 + Math.random() * 300, kind: 0, r: 1 + Math.random() * 1.6 });
        }
        for (let i = 0; i < 6; i++) {
          motes.push({
            x: x + (Math.random() - 0.5) * 30 * k,
            y: y - Math.random() * 40 * k,
            vx: (Math.random() - 0.5) * 0.4,
            vy: -0.3 - Math.random() * 0.6,
            born: now + Math.random() * 300,
            life: 1400 + Math.random() * 900,
            kind: 1,
            r: 1.2 + Math.random() * 1.4,
          });
        }
      }
      // keep the land breathing: the oldest plants return to the soil
      const cap = W < 760 ? 34 : 72;
      const alive = plants.filter((q) => !q.dying);
      if (alive.length > cap) alive.slice(0, alive.length - cap).forEach((q) => (q.dying = now));
      if (!reduce && FLOWERS.has(p.id) && flies.length < 2 && Math.random() < 0.7) {
        const blooms = plants.filter((q) => FLOWERS.has(q.p.id) && !q.dying);
        const stops = blooms
          .map((q) => ({ q, d: Math.hypot(sx(q.u) - x, sy(q.v) - y) }))
          .filter((o) => o.d < 520 * k)
          .sort((m, n) => m.d - n.d)
          .slice(0, 3)
          .map((o) => o.q)
          .reverse();
        const fromLeft = x > W / 2 ? 1 : -1;
        const [fu, fv] = toWorld(x + fromLeft * (260 + Math.random() * 120) * k, y - (160 + Math.random() * 80) * k);
        flies.push({ u: fu, v: fv, fu, fv, stops, i: 0, leg: now + 500, rest: 0, born: now, hue: Math.random() < 0.6 ? 0 : 1, gone: false });
      }
      if (e_touch) navigator.vibrate?.(8);
      lastSpawn = { x, y, t: now };
      travel = 0;
      const isNew = !found.has(p.id);
      found.add(p.id);
      foundRef.current(Array.from(found), p, isNew);
      loadAtlas();
      kick();
    };

    // ---------- the loop ----------
    const busy = (now: number) =>
      plants.some((q) => now - q.born < 1300 || q.dying || Math.abs(q.sway) > 0.002 || Math.abs(q.swayV) > 0.0005 || (q.label && now - q.born < 3600)) ||
      hyphae.some((h) => now - h.born < 1300 || h.pulses.length) ||
      motes.length > 0 ||
      ripples.length > 0 ||
      flies.length > 0 ||
      now - ptr.last < 1100;

    const drawSprout = (s: number) => {
      ctx.strokeStyle = "rgba(75,107,58,0.9)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-2 * s, -10 * s, 0, -18 * s);
      ctx.stroke();
      ctx.fillStyle = "rgba(99,140,70,0.9)";
      ctx.beginPath();
      ctx.ellipse(-5 * s, -15 * s, 6 * s, 3 * s, -0.5, 0, Math.PI * 2);
      ctx.ellipse(5 * s, -17 * s, 6 * s, 3 * s, 0.5, 0, Math.PI * 2);
      ctx.fill();
    };

    const polyAt = (pts: Array<[number, number]>, t: number): [number, number] => {
      const f = t * (pts.length - 1);
      const i = Math.min(pts.length - 2, Math.floor(f));
      const r = f - i;
      return [sx(pts[i][0] + (pts[i + 1][0] - pts[i][0]) * r), sy(pts[i][1] + (pts[i + 1][1] - pts[i][1]) * r)];
    };

    const draw = (now: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const top = -260;
      const bottom = H + 120;

      // mycelium threads, under everything
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (let i = hyphae.length - 1; i >= 0; i--) {
        const h = hyphae[i];
        if (!plants.includes(h.a) || !plants.includes(h.b)) {
          hyphae.splice(i, 1);
          continue;
        }
        const fade = Math.min(h.a.dying ? 1 - clamp01((now - h.a.dying) / 700) : 1, h.b.dying ? 1 - clamp01((now - h.b.dying) / 700) : 1);
        const g = reduce ? 1 : clamp01((now - h.born) / 1100);
        const n = Math.max(1, Math.round(g * (h.pts.length - 1)));
        const y0 = sy(h.pts[0][1]);
        const y1 = sy(h.pts[h.pts.length - 1][1]);
        if (Math.max(y0, y1) < top || Math.min(y0, y1) > bottom) continue;
        ctx.beginPath();
        ctx.moveTo(sx(h.pts[0][0]), y0);
        for (let j = 1; j <= n; j++) ctx.lineTo(sx(h.pts[j][0]), sy(h.pts[j][1]));
        ctx.strokeStyle = `rgba(250,243,224,${0.42 * fade})`;
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.strokeStyle = `rgba(140,92,42,${0.62 * fade})`;
        ctx.lineWidth = 0.9;
        ctx.stroke();
        // pulses of light along the thread
        for (let j = h.pulses.length - 1; j >= 0; j--) {
          const t = (now - h.pulses[j]) / 1400;
          if (t < 0) continue;
          if (t > 1) {
            h.pulses.splice(j, 1);
            continue;
          }
          const [px, py] = polyAt(h.pts, t);
          ctx.globalAlpha = Math.sin(t * Math.PI) * fade;
          ctx.drawImage(pulseGlow, px - 16, py - 16);
          ctx.globalAlpha = 1;
        }
      }

      // seed-of-life ripples on the ground
      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i];
        const t = (now - r.born) / 1300;
        if (t > 1 || reduce) {
          ripples.splice(i, 1);
          continue;
        }
        const x = sx(r.u);
        const y = sy(r.v);
        const R = (10 + 26 * Math.sqrt(t)) * r.s;
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(1, 0.36);
        ctx.strokeStyle = `rgba(122, 82, 48,${0.75 * (1 - t)})`;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(0, 0, R, 0, Math.PI * 2);
        for (let j = 0; j < 6; j++) {
          const a = (j / 6) * Math.PI * 2 + t * 0.6;
          ctx.moveTo(Math.cos(a) * R + R, Math.sin(a) * R);
          ctx.arc(Math.cos(a) * R, Math.sin(a) * R, R, 0, Math.PI * 2);
        }
        ctx.stroke();
        ctx.strokeStyle = `rgba(214,170,90,${0.6 * (1 - t)})`;
        ctx.beginPath();
        ctx.arc(0, 0, R * 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // plants, back to front
      const order = plants.slice().sort((a, b) => a.v - b.v);
      for (const q of order) {
        const x = sx(q.u);
        const y = sy(q.v);
        const hh = q.p.h * q.size;
        if (y - hh > bottom || y + hh < top) continue;
        let g = reduce ? 1 : clamp01((now - q.born) / 950);
        let alpha = reduce ? clamp01((now - q.born) / 250) : clamp01(g * 5);
        let s = 1;
        if (q.dying) {
          const d = clamp01((now - q.dying) / 700);
          alpha *= 1 - d;
          s = 1 - d * 0.5;
          if (d >= 1) {
            plants.splice(plants.indexOf(q), 1);
            continue;
          }
        }
        // a soft contact shadow grounds the plant in the painting
        if (q.p.ground > 0.7) {
          const sw = Math.min(90, q.p.h * 0.32) * q.size * s * (0.4 + 0.6 * g);
          ctx.globalAlpha = alpha * 0.7;
          ctx.drawImage(shade, x - sw, y + 1 - sw * 0.26, sw * 2, sw * 0.52);
          ctx.globalAlpha = 1;
        }
        const syS = (reduce ? 1 : backOut(g)) * s;
        const sxS = (reduce ? 1 : 0.72 + 0.28 * backOut(clamp01(g * 1.25))) * s;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(q.sway + (reduce ? 0 : Math.sin(g * Math.PI * 2.2) * (1 - g) * 0.07));
        ctx.globalAlpha = alpha;
        if (atlasReady && atlas) {
          const [rx, ry, rw, rh] = q.p.rect;
          const w = (rw / rh) * hh;
          ctx.scale(q.flip ? -sxS : sxS, syS);
          ctx.drawImage(atlas, rx * atlasScale, ry * atlasScale, rw * atlasScale, rh * atlasScale, -w / 2, -hh * q.p.ground, w, hh);
        } else {
          ctx.scale(sxS, syS);
          drawSprout(q.size);
        }
        ctx.restore();
        // a little name tag in Rye's handwriting
        if (q.label && !q.dying) {
          const age = now - q.born;
          const la = age < 400 ? age / 400 : age > 3000 ? 1 - (age - 3000) / 600 : 1;
          if (la > 0) {
            const ty = y - hh * q.p.ground - 14 - (reduce ? 0 : (1 - clamp01(age / 600)) * 8);
            ctx.globalAlpha = la;
            ctx.textAlign = "center";
            ctx.lineJoin = "round";
            ctx.font = `600 ${Math.round(22 * Math.max(0.85, k))}px Caveat, cursive`;
            ctx.strokeStyle = "rgba(248,242,227,0.95)";
            ctx.lineWidth = 5;
            const nm = q.p.name.replace(/­/g, "");
            // keep the tag on screen near the edges of a phone
            const half = ctx.measureText(nm).width / 2 + 8;
            const lx = Math.max(half, Math.min(W - half, x));
            ctx.strokeText(nm, lx, ty);
            ctx.fillStyle = "#2c6464";
            ctx.fillText(nm, lx, ty);
            ctx.font = `500 ${Math.round(10 * Math.max(0.9, k))}px "IBM Plex Mono", monospace`;
            const tag = `${LAYERS[q.p.layer - 1].toUpperCase()} LAYER`;
            ctx.lineWidth = 4;
            const half2 = ctx.measureText(tag).width / 2 + 8;
            const tx = Math.max(half2, Math.min(W - half2, x));
            ctx.strokeText(tag, tx, ty + 15);
            ctx.fillStyle = "#6b4a2a";
            ctx.fillText(tag, tx, ty + 15);
            ctx.globalAlpha = 1;
          }
        }
        // the pointer's wind
        if (!reduce && now - ptr.last < 120 && Math.abs(ptr.x - x) < 110 * k && ptr.y < y + 10 && ptr.y > y - hh) {
          q.swayV += ptr.vx * 0.0009 * (1.4 - q.p.h / 230);
        }
        q.swayV += -q.sway * 0.07;
        q.swayV *= 0.9;
        q.sway += q.swayV;
      }

      // blue morphos and monarchs visit the flowers
      for (let i = flies.length - 1; i >= 0; i--) {
        const f = flies[i];
        if (now < f.leg) continue;
        const stop = f.stops[f.i];
        let tu: number;
        let tv: number;
        if (stop && plants.includes(stop) && !stop.dying && !f.gone) {
          tu = stop.u;
          tv = stop.v - ((stop.p.h * stop.size * stop.p.ground) * 0.72) / ph();
        } else {
          f.gone = true;
          tu = f.fu + (f.u > f.fu ? 0.3 : -0.3);
          tv = f.fv - 0.03;
        }
        const du = tu - f.u;
        const dv = tv - f.v;
        const dist = Math.hypot(du * pw(), dv * ph());
        if (f.rest) {
          if (now - f.rest > 900) {
            f.rest = 0;
            f.i++;
          }
        } else if (dist < 3 && !f.gone) {
          f.rest = now;
        } else {
          const sp = Math.min(dist, 2.4 + Math.sin(now / 140 + i) * 0.8);
          // du, dv are in painting units; dist is in pixels
          f.u += (du / (dist || 1)) * sp;
          f.v += (dv / (dist || 1)) * sp;
        }
        const x = sx(f.u) + (f.rest ? 0 : Math.sin(now / 210 + i * 3) * 6);
        const y = sy(f.v) + (f.rest ? 0 : Math.cos(now / 170 + i) * 5);
        if (f.gone && (now - f.born > 16000 || x < -60 || x > W + 60 || y < -60)) {
          flies.splice(i, 1);
          continue;
        }
        const flap = f.rest ? 0.35 + 0.25 * Math.sin(now / 260) : Math.abs(Math.sin(now / 55 + i));
        const dir = du >= 0 ? 1 : -1;
        const sc = 0.9 * Math.max(0.8, k);
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(dir * sc, sc);
        ctx.rotate(-0.25);
        const wing = f.hue === 0 ? "rgba(58,123,213,0.92)" : "rgba(222,128,40,0.92)";
        const edge = "rgba(36,38,29,0.85)";
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.scale(1, side * (0.25 + 0.75 * flap));
          ctx.fillStyle = wing;
          ctx.strokeStyle = edge;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.ellipse(-2, -7, 6.5, 8.5, -0.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.ellipse(3, -5, 4, 5.5, 0.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
        ctx.strokeStyle = edge;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-5, 0);
        ctx.lineTo(6, 0);
        ctx.stroke();
        ctx.restore();
      }

      // the pointer is a spore: threads reach toward it
      if (ptr.over && now - ptr.last < 1100) {
        const fadeP = 1 - clamp01((now - ptr.last - 500) / 600);
        const R = 250 * Math.max(0.8, k);
        ctx.lineWidth = 1;
        const reach = (x: number, y: number, strength: number) => {
          const d = Math.hypot(x - ptr.x, y - ptr.y);
          if (d > R || d < 4) return;
          const a = (1 - d / R) * strength * fadeP;
          const mx = (x + ptr.x) / 2 + (y - ptr.y) * 0.18;
          const my = (y + ptr.y) / 2 - (x - ptr.x) * 0.18;
          ctx.strokeStyle = `rgba(170,112,44,${a})`;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(mx, my, ptr.x, ptr.y);
          ctx.stroke();
        };
        for (const [u, v] of spores) {
          const x = sx(u);
          const y = sy(v);
          if (Math.abs(y - ptr.y) > R || Math.abs(x - ptr.x) > R) continue;
          const d = Math.hypot(x - ptr.x, y - ptr.y);
          if (d > R) continue;
          reach(x, y, 0.55);
          ctx.globalAlpha = (1 - d / R) * fadeP;
          ctx.drawImage(sporeGlow, x - 10, y - 10);
          ctx.globalAlpha = 1;
        }
        for (const q of plants) if (!q.dying) reach(sx(q.u), sy(q.v), 0.85);
        ctx.globalAlpha = 0.55 * fadeP;
        ctx.drawImage(goldGlow, ptr.x - 40, ptr.y - 40);
        ctx.globalAlpha = 1;
      }

      // soil specks fall, seed sparks float
      for (let i = motes.length - 1; i >= 0; i--) {
        const m = motes[i];
        const t = (now - m.born) / m.life;
        if (t < 0) continue;
        if (t > 1) {
          motes.splice(i, 1);
          continue;
        }
        m.x += m.vx;
        m.y += m.vy;
        if (m.kind === 0) m.vy += 0.12;
        else m.vx += Math.sin(now / 300 + i) * 0.02;
        if (m.kind === 0) {
          ctx.fillStyle = `rgba(110,74,40,${1 - t})`;
          ctx.beginPath();
          ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.globalAlpha = Math.sin(t * Math.PI);
          ctx.drawImage(pulseGlow, m.x - 8 * m.r, m.y - 8 * m.r, 16 * m.r, 16 * m.r);
          ctx.globalAlpha = 1;
        }
      }
    };

    const frame = (now: number) => {
      raf = 0;
      draw(now);
      if (busy(now) && !document.hidden) raf = requestAnimationFrame(frame);
    };
    function kick() {
      if (!raf) raf = requestAnimationFrame(frame);
    }

    // ---------- input ----------
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
      const now = performance.now();
      const dx = e.clientX - (ptr.x < -1e3 ? e.clientX : ptr.x);
      ptr.vx = dx;
      travel += Math.hypot(dx, e.clientY - (ptr.y < -1e3 ? e.clientY : ptr.y));
      ptr.x = e.clientX;
      ptr.y = e.clientY;
      ptr.last = now;
      const over = isLand(e.target, e.clientX, e.clientY);
      if (over !== ptr.over) document.documentElement.classList.toggle("lg-plantable", over && hover);
      ptr.over = over;
      shipTravel += Math.abs(dx);
      if (!over && hover && isSky(e.target as Element, e.clientX, e.clientY)) {
        armSky();
        if (shipTravel > 280 * k && now - lastShip > 900) launch(e.clientX, e.clientY);
      }
      if (ptr.over) {
        loadAtlas();
        const gap = ptr.down ? 64 * k : 150 * k;
        const wait = ptr.down ? 70 : 240;
        if ((hover || ptr.down) && travel > gap && now - lastSpawn.t > wait) spawn(e.clientX, e.clientY);
      }
      kick();
    };
    const onDown = (e: PointerEvent) => {
      ptr.sx = e.clientX;
      ptr.sy = e.clientY;
      ptr.st = performance.now();
      if (e.pointerType === "mouse" && e.button === 0 && isLand(e.target, e.clientX, e.clientY)) {
        ptr.down = true;
        document.documentElement.classList.add("lg-dragging");
        spawn(e.clientX, e.clientY);
      } else if (e.pointerType === "mouse" && e.button === 0 && isSky(e.target as Element, e.clientX, e.clientY)) {
        launch(e.clientX, e.clientY);
      }
    };
    const onUp = (e: PointerEvent) => {
      if (ptr.down) {
        document.documentElement.classList.remove("lg-dragging");
        window.getSelection()?.removeAllRanges();
      }
      ptr.down = false;
      if (e.pointerType === "mouse") return;
      // a tap that stops a fling is not a planting
      if (performance.now() - lastScrollT < 320) return;
      const moved = Math.hypot(e.clientX - ptr.sx, e.clientY - ptr.sy);
      if (moved < 12 && performance.now() - ptr.st < 500 && isLand(e.target, e.clientX, e.clientY)) {
        e_touch = true;
        spawn(e.clientX, e.clientY);
        e_touch = false;
      } else if (moved < 12 && performance.now() - ptr.st < 500 && isSky(e.target as Element, e.clientX, e.clientY)) {
        e_touch = true;
        launch(e.clientX, e.clientY);
        e_touch = false;
      }
    };
    const onLeave = () => {
      document.documentElement.classList.remove("lg-plantable");
      ptr.over = false;
      ptr.down = false;
    };

    let lastScrollT = 0;
    const onScroll = () => (lastScrollT = performance.now());
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    window.addEventListener("resize", resize);
    // scrolling is wind: plants lean, and the soil answers with pulses
    let lastOff = paint.offset;
    let lastPulse = 0;
    const offPaint = onPaint((off) => {
      const dv = off - lastOff;
      lastOff = off;
      placeSky();
      if (!reduce && plants.length && Math.abs(dv) > 0.6) {
        const gust = Math.max(-6, Math.min(6, dv)) * 0.0011;
        for (const q of plants) q.swayV += gust * (1.3 - q.p.h / 260);
        const now = performance.now();
        if (hyphae.length && now - lastPulse > 420) {
          lastPulse = now;
          const vis = hyphae.filter((h) => {
            const y = sy(h.pts[0][1]);
            return y > -50 && y < H + 50;
          });
          const h = vis[Math.floor(Math.random() * vis.length)];
          if (h && h.pulses.length < 2) h.pulses.push(now);
        }
      }
      kick();
    });
    const onVis = () => !document.hidden && kick();
    document.addEventListener("visibilitychange", onVis);
    resize();
    placeSky();
    // the first airship arrives on its own, so the sky invites a touch
    const firstShip = window.setTimeout(() => {
      if (window.scrollY > 200 || fleet.length) return;
      const spots: Array<[number, number]> = [
        [W * 0.92, H * 0.88],
        [W * 0.6, H * 0.94],
        [W * 0.06, H * 0.32],
        [W * 0.5, 112],
      ];
      for (const [x, y] of spots) {
        if (isSky(document.elementFromPoint(x, y), x, y)) {
          launch(x, y, SHIPS[0], true);
          return;
        }
      }
    }, 2200);

    apiRef.current = {
      launchSomewhere: () => {
        for (let i = 0; i < 40; i++) {
          const x = W * (0.04 + Math.random() * 0.92);
          const y = H * (0.12 + Math.random() * 0.8);
          if (isSky(document.elementFromPoint(x, y), x, y)) {
            launch(x, y);
            return true;
          }
        }
        return false;
      },
      plantSomewhere: () => {
        for (let i = 0; i < 120; i++) {
          const x = i < 40 && W < 760 ? (Math.random() < 0.5 ? 2 + Math.random() * 12 : W - 2 - Math.random() * 12) : W * (0.01 + Math.random() * 0.98);
          const y = H * (0.15 + Math.random() * 0.8);
          if (isLand(document.elementFromPoint(x, y), x, y)) {
            spawn(x, y);
            return true;
          }
        }
        return false;
      },
      clear: () => {
        const now = performance.now();
        plants.forEach((q) => (q.dying = q.dying || now));
        found.clear();
        bag = [];
        foundRef.current([], null, false);
        kick();
      },
      setHover: (on) => {
        hover = on;
        if (!on) document.documentElement.classList.remove("lg-plantable");
        try {
          localStorage.setItem("mpe-forest-hover", on ? "on" : "off");
        } catch {
          /* storage blocked */
        }
      },
      celebrate: () => {
        const now = performance.now();
        const root = document.documentElement;
        if (!root.classList.contains("lg-lookout")) {
          root.classList.add("lg-lookout");
          window.setTimeout(() => root.classList.remove("lg-lookout"), 3600);
        }
        hyphae.forEach((h, i) => h.pulses.push(now + i * 60, now + 900 + i * 60));
        plants.forEach((q) => ripples.push({ u: q.u, v: q.v, born: now + Math.random() * 600, s: q.size }));
        kick();
      },
    };

    return () => {
      clearTimeout(firstShip);
      track.replaceChildren();
      cancelAnimationFrame(raf);
      if (idle) (window as unknown as { cancelIdleCallback?: (n: number) => void }).cancelIdleCallback?.(idleId);
      else clearTimeout(idleId);
      window.removeEventListener("scroll", onScroll);
      document.documentElement.classList.remove("lg-dragging");
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVis);
      offPaint();
      document.documentElement.classList.remove("lg-plantable");
      apiRef.current = null;
    };
  }, [apiRef]);

  return (
    <>
      <div ref={skyRef} className="lg-sky" aria-hidden="true">
        <div ref={trackRef} className="lg-sky-track" />
      </div>
      <canvas ref={ref} className="lg-canvas" aria-hidden="true" />
    </>
  );
}

/* The field guide: a small chip that counts what you've grown. */
export function FieldGuide() {
  const api = useRef<ForestApi | null>(null);
  const [found, setFound] = useState<string[]>([]);
  const [films, setFilms] = useState<string[]>([]);
  const [sound, setSound] = useState(false);
  useEffect(() => {
    setFilms(filmsSeen());
    const on = (e: Event) => setFilms((e as CustomEvent<string[]>).detail);
    window.addEventListener("films:change", on);
    return () => window.removeEventListener("films:change", on);
  }, []);
  // the forest's sound follows the layers you've planted
  useEffect(() => {
    setForestLayers(found.map((id) => PLANTS.find((p) => p.id === id)!.layer));
  }, [found]);
  const [ships, setShips] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [hover, setHoverState] = useState(true);
  const [touch, setTouch] = useState(false);
  const [hint, setHint] = useState(false);
  const layersDone = useRef(false);
  const allDone = useRef(false);
  const toastTimer = useRef(0);
  const [heard, setHeard] = useState("");
  const [tucked, setTucked] = useState(false);
  // on phones the chip waits until you've scrolled past the hello card
  const [atTop, setAtTop] = useState(true);
  useEffect(() => {
    const on = () => setAtTop(window.scrollY < 380);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  const plantBtn = useRef<HTMLButtonElement>(null);

  // on phones the chip tucks away while you scroll down, and comes back when you stop
  useEffect(() => {
    let lastY = window.scrollY;
    let t = 0;
    const onScroll = () => {
      const y = window.scrollY;
      if (window.innerWidth < 768 && y > lastY + 4) setTucked(true);
      lastY = y;
      clearTimeout(t);
      t = window.setTimeout(() => setTucked(false), 900);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      clearTimeout(t);
    };
  }, []);

  useEffect(() => {
    setTouch(!window.matchMedia("(pointer: fine)").matches);
    try {
      setHoverState(localStorage.getItem("mpe-forest-hover") !== "off");
    } catch {
      /* storage blocked */
    }
    let t = 0;
    let t2 = 0;
    const show = () => {
      setHint(true);
      t2 = window.setTimeout(() => setHint(false), 14000);
    };
    // phones: the hint waits until you've read the hello card and scrolled past it
    const phone = window.innerWidth < 768;
    const onScroll = () => {
      if (window.scrollY < window.innerHeight * 0.85) return;
      window.removeEventListener("scroll", onScroll);
      show();
    };
    if (phone) window.addEventListener("scroll", onScroll, { passive: true });
    else t = window.setTimeout(show, 1800);
    return () => {
      window.removeEventListener("scroll", onScroll);
      clearTimeout(t);
      clearTimeout(t2);
    };
  }, []);

  const guideRef = useRef<HTMLDivElement>(null);
  const chipRef = useRef<HTMLButtonElement>(null);
  // the panel closes on Escape or a click anywhere else
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        chipRef.current?.focus();
      }
    };
    const onDown = (e: PointerEvent) => {
      if (guideRef.current && !guideRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  const say = (msg: string, ms = 4200) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), ms);
  };

  const onFound = (ids: string[], latest: Plant | null, isNew: boolean) => {
    setFound(ids);
    // once someone has planted, the tap-here nudges between the cards go away
    if (ids.length) document.documentElement.classList.add("lg-planted");
    if (latest) {
      const name = latest.name.replace(/\u00AD/g, "");
      setHeard(`${isNew ? "Planted" : "Planted another"} ${name}, ${LAYERS[latest.layer - 1].toLowerCase()} layer. ${ids.length} of 27 found.`);
    }
    window.dispatchEvent(
      new CustomEvent("forest:change", { detail: { ids, n: ids.length, layers: new Set(ids.map((id) => PLANTS.find((p) => p.id === id)!.layer)).size } }),
    );
    if (ids.length) setHint(false);
    if (!ids.length) {
      layersDone.current = false;
      allDone.current = false;
      return;
    }
    const layers = new Set(ids.map((id) => PLANTS.find((p) => p.id === id)!.layer));
    if (!allDone.current && ids.length === PLANTS.length) {
      allDone.current = true;
      say("All 27. The whole forest, from the canopy down to the mycelium.", 6000);
      api.current?.celebrate();
    } else if (!layersDone.current && layers.size === 9) {
      layersDone.current = true;
      say("Every layer is alive. That's a food forest.", 5200);
      api.current?.celebrate();
    } else if (latest && isNew && ids.length === 1) {
      say(`${latest.name}: ${latest.note}.`, 3600);
    }
  };

  const onShip = (ids: string[], latest: Ship | null, isNew: boolean, quiet = false) => {
    setShips(ids);
    window.dispatchEvent(new CustomEvent("sky:change", { detail: { n: ids.length } }));
    if (quiet || !latest) return;
    setHint(false);
    setHeard(`${latest.name} launched. ${ids.length} of 7 airships seen.`);
    if (ids.length === SHIPS.length && isNew) say("You've met all seven airships. The sky is full of villages.", 5200);
    else if (isNew && ids.length <= 2) say(`${latest.name}: ${latest.note}.`, 3800);
  };

  // close the panel first, so it isn't covering the land it looks for; if no land
  // is on screen, walk down to the first waypoint and plant there
  const plantForMe = () => {
    setOpen(false);
    chipRef.current?.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      if (api.current?.plantSomewhere()) return;
      // the next gap between cards below where you are (the plant nudges sit in them), else the first waypoint
      const gaps = Array.from(document.querySelectorAll<HTMLElement>(".ex-plant-hint, .zep"));
      const next = gaps.find((g) => g.getBoundingClientRect().top > 80);
      const target = window.scrollY < window.innerHeight ? document.getElementById("amora") : next;
      if (!target) return say("Scroll to a gap between the cards and tap the ground.");
      target.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
      window.setTimeout(() => api.current?.plantSomewhere() || say("Scroll to some open land and try again."), 900);
    });
  };

  const n = found.length;
  const layerCount = new Set(found.map((id) => PLANTS.find((p) => p.id === id)!.layer)).size;

  return (
    <>
      <LivingGround onFound={onFound} onShip={onShip} apiRef={api} />
      {/* the chip comes first, so Tab moves from it straight into the open panel */}
      <div ref={guideRef} className={`lg-guide${atTop && !open ? " is-top" : ""}`} data-no-sprout>
        <button
          ref={chipRef}
          type="button"
          className={`lg-chip ${n === 0 ? "is-empty" : ""} ${n === 0 && hint ? "is-hint" : ""} ${tucked && !open ? "is-tucked" : ""}`}
          aria-expanded={open}
          aria-controls="lg-panel"
          onClick={() => setOpen((o) => !o)}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
            <path d="M12 21v-9" />
            <path d="M12 12c0-4 3-6.5 7-6.5 0 4-3 6.5-7 6.5Z" />
            <path d="M12 14.5c0-3-2.4-5-5.5-5 0 3 2.4 5 5.5 5Z" />
            <path d="M7 21h10" />
          </svg>
          <span className="lg-chip-t">{n === 0 && hint ? (touch ? "Tap the sky, then the land" : "Move over the sky and the land") : "Food forest"}</span>
          <span className="lg-chip-n">
            {n}
            <span aria-hidden="true">/</span>
            <span className="sr-only"> of </span>27
          </span>
        </button>
        {open && (
          <div id="lg-panel" className="lg-panel" role="region" aria-label="Your food forest">
            <p className="mpe-mono text-[0.68rem] mb-1" style={{ color: "#4b6b3a" }}>
              Field guide · {layerCount} of 9 layers
            </p>
            <p className="mpe-display text-[1.45rem] leading-tight">Your food forest</p>
            <p className="text-[0.88rem] leading-snug mt-1.5 mb-3" style={{ color: "rgba(36,38,29,.8)" }}>
              A food forest grows in nine layers, from tall trees down to the fungi. Find all 27 plants.
            </p>
            {LITE && (
              <p className="text-[0.8rem] leading-snug mb-2" style={{ color: "rgba(36,38,29,.75)" }}>
                Light mode is on for this phone, so the sky and the sound are resting.
              </p>
            )}
            <div className="lg-sky-row" hidden={LITE}>
              <span className="lg-layer-name">Sky · {ships.length} of 7 airships</span>
              <span className="lg-ships">
                {SHIPS.map((sh) => (
                  <span key={sh.id} className={ships.includes(sh.id) ? "lg-slot is-found" : "lg-slot"} title={ships.includes(sh.id) ? sh.name : "not seen yet"}>
                    {ships.includes(sh.id) ? sh.name : <><span aria-hidden="true">?</span><span className="sr-only">not seen yet</span></>}
                  </span>
                ))}
              </span>
            </div>
            <div className="lg-sky-row">
              <span className="lg-layer-name">
                Films · {Math.min(films.length, FILM_COUNT)} of {FILM_COUNT} seen
              </span>
              <span className="text-[0.8rem] leading-snug" style={{ color: "rgba(36,38,29,.75)" }}>
                {films.length >= FILM_COUNT ? "Every zeppelin's film. You've seen the whole fleet." : "Tap the screen on any zeppelin to watch its film."}
              </span>
            </div>
            <ol className="lg-layers">
              {LAYERS.map((name, i) => (
                <li key={name}>
                  <span className="lg-layer-n">{i + 1}</span>
                  <span className="lg-layer-name">{name}</span>
                  <span className="lg-slots">
                    {PLANTS.filter((p) => p.layer === i + 1).map((p) => (
                      <span key={p.id} className={found.includes(p.id) ? "lg-slot is-found" : "lg-slot"} title={found.includes(p.id) ? p.name : "not found yet"}>
                        {found.includes(p.id) ? p.name : <><span aria-hidden="true">?</span><span className="sr-only">not found yet</span></>}
                      </span>
                    ))}
                  </span>
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap gap-2 mt-3">
              <button ref={plantBtn} type="button" className="lg-btn lg-btn-ink" onClick={plantForMe}>
                Plant one for me
              </button>
              <button type="button" className="lg-btn" hidden={LITE} onClick={() => api.current?.launchSomewhere() || say("The airships fly in the sky at the top of the page.")}>
                Launch an airship
              </button>
              {!touch && (
                <button
                  type="button"
                  className="lg-btn"
                  aria-pressed={hover}
                  onClick={() => {
                    api.current?.setHover(!hover);
                    setHoverState(!hover);
                  }}
                >
                  {hover ? "Plant as I move: on" : "Plant as I move: off"}
                </button>
              )}
              <button
                type="button"
                className="lg-btn"
                hidden={LITE}
                aria-pressed={sound}
                onClick={() => {
                  setForestSound(!sound);
                  setSound(!sound);
                }}
              >
                {sound ? "Forest sound: on" : "Forest sound: off"}
              </button>
              <button
                type="button"
                className="lg-btn"
                onClick={() => {
                  api.current?.clear();
                  plantBtn.current?.focus();
                }}
                disabled={n === 0}
              >
                Return it to the soil
              </button>
            </div>
          </div>
        )}
        {toast && (
          <p className="lg-toast" aria-hidden="true">
            {toast}
          </p>
        )}
        <p className="sr-only" role="status" aria-live="polite">
          {heard || toast || ""}
        </p>
      </div>
    </>
  );
}
