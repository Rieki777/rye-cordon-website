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
import { canAvif } from "./avif";
import { BUILDINGS, LAYERS, PLANTS, SHIPS, VILLAGE_SHEET, paint, onPaint, type Building, type Plant, type Ship } from "./forest";
import { loadZones, nearestOf, zoneOf, type Zone } from "./zones";
import { clearForest, forestSummary, forestTally, loadForest, saveForest } from "./forestStore";
import { FILM_COUNT, filmsSeen } from "./VideoZeppelin";
import { canForestSound, setForestLayers, setForestSound } from "./forestSound";
import { LITE } from "@/lib/lite";
import { FUNGI, buildNet, drawNets, drawSpore, netBusy, type Fungus, type Net } from "./mycelium";
import "@/styles/living.css";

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
type Hut = { key: number; b: Building; u: number; v: number; size: number; born: number; dying: number; label: boolean };
/** x = center, top = top of the sprite, base = the soil point, all on screen */
export type HutPick = { key: number; b: Building; x: number; top: number; base: number };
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
const CONTROLS = "a,button,input,textarea,select,label,summary,[role=button],[role=slider],[contenteditable]";
const SKIP =
  "a,button,input,textarea,select,label,summary,[role=button],[role=slider],[role=dialog],[contenteditable],p,h1,h2,h3,h4,h5,h6,li,dt,dd,blockquote,img,video,figure,iframe,svg,canvas,table,.ex-card,.mpe-card,header,nav,footer,[data-no-sprout],.zep-screen";

export type ForestApi = {
  plantSomewhere: () => boolean;
  launchSomewhere: () => boolean;
  /** is any open painted sky on screen right now? */
  skyOpen: () => boolean;
  clear: () => void;
  setHover: (on: boolean) => void;
  celebrate: () => void;
  /** see = the cards step aside and taps don't plant; build = taps place buildings */
  setMode: (m: ForestMode) => void;
  /** the building a tap will place, or null */
  pickBuilding: (id: string | null) => void;
  undoBuilding: () => boolean;
  /** keyboard: place the picked building on open land on screen */
  placeSomewhere: () => boolean;
  /** keyboard: select the next building on screen, opening its remove button */
  pickNextBuilding: () => boolean;
  /** how many plants and buildings are on screen right now */
  visible: () => number;
  removeBuilding: (key: number) => void;
  /** close the remove button without removing anything */
  closeHut: () => void;
};
export type ForestMode = "normal" | "see" | "build";
/** grown = a network grew between two taps; spore = the first tap waits for its second */
export type FungusNews = { ids: string[]; latest: Fungus | null; isNew: boolean; did: "spore" | "grown" | "restored" | "cleared" | "same-spot" };
export type VillageNews = { n: number; b: Building | null; did: "placed" | "removed" | "restored" | "cleared" | "miss-pick" | "miss-land" };

const backOut = (t: number) => {
  const c = 1.9;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
};
const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);

export default function LivingGround({
  onFound,
  onShip,
  onVillage,
  onPickHut,
  onFungus,
  apiRef,
  painting = "coastal",
  garden = "home",
}: {
  onFound: (ids: string[], latest: Plant | null, isNew: boolean, quiet?: boolean) => void;
  onShip: (ids: string[], latest: Ship | null, isNew: boolean, quiet?: boolean) => void;
  onVillage: (news: VillageNews) => void;
  onPickHut: (pick: HutPick | null) => void;
  /** the mycelium: a spore waiting, a network grown */
  onFungus?: (news: FungusNews) => void;
  apiRef: React.MutableRefObject<ForestApi | null>;
  /** which scroll painting is behind the page; its zone mask says what a tap does */
  painting?: string;
  /** which page's garden this is: where it's saved, and whose trail it draws */
  garden?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const skyRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const shipRef = useRef(onShip);
  shipRef.current = onShip;
  const foundRef = useRef(onFound);
  foundRef.current = onFound;
  const villageRef = useRef(onVillage);
  villageRef.current = onVillage;
  const pickRef = useRef(onPickHut);
  pickRef.current = onPickHut;
  const fungusRef = useRef(onFungus);
  fungusRef.current = onFungus;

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
    // the village: buildings placed on open land, drawn with the plants
    const village: Hut[] = [];
    let mode: ForestMode = "normal";
    let modeT = 0;
    let picked: Building | null = null;
    let hutSel = 0; // the building whose remove button is showing
    const aliveHuts = () => village.filter((h) => !h.dying).length;

    // the mycelium you grow by hand: tap the soil twice
    const nets: Net[] = [];
    const fungiFound = new Set<string>();
    let spore: { u: number; v: number; born: number } | null = null;
    const SPORE_WAIT = 20000;

    // sleeping spores in the soil: they only show near the pointer
    const spores: Array<[number, number]> = [];
    while (spores.length < 70) {
      const u = Math.random();
      const v = SKY + Math.random() * (0.98 - SKY);
      if (isGround(u, v)) spores.push([u, v]);
    }

    // ---------- the atlas, loaded only when someone might plant ----------
    // other travelers' plants, from /api/trail: drawn small and faint, never touched
    let others: Array<{ p: Plant; u: number; v: number; flip: boolean }> = [];
    // your new plantings, sent in small batches
    const outbox: Array<{ id: string; u: number; v: number }> = [];
    let sendT = 0;
    const sendTrail = () => {
      sendT = 0;
      const batch = outbox.splice(0, 10);
      if (!batch.length) return;
      let first = false;
      try {
        first = !localStorage.getItem("mpe-trail");
        localStorage.setItem("mpe-trail", "1");
      } catch {
        /* storage blocked: counted as a returning traveler */
      }
      fetch("/api/trail", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plants: batch, first, p: garden }), keepalive: true })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && window.dispatchEvent(new CustomEvent("trail:stats", { detail: { plants: d.plants, travelers: d.travelers } })))
        .catch(() => {});
      if (outbox.length) sendT = window.setTimeout(sendTrail, 4000);
    };
    // leaving the page cancels the trail request cleanly (Safari otherwise logs it as an error)
    const trailAbort = new AbortController();
    const stopTrail = () => trailAbort.abort();
    window.addEventListener("pagehide", stopTrail);
    const loadOthers = () => {
      // the home page asks plainly, so its cached answer is shared with older pages
      fetch(garden === "home" ? "/api/trail" : `/api/trail?p=${garden}`, { signal: trailAbort.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { plants: number; travelers: number; recent: Array<{ id: string; u: number; v: number }> } | null) => {
          if (!d) return;
          window.dispatchEvent(new CustomEvent("trail:stats", { detail: { plants: d.plants, travelers: d.travelers } }));
          others = d.recent
            .map((o) => ({ p: PLANTS.find((x) => x.id === o.id)!, u: o.u, v: o.v, flip: Math.random() < 0.5 }))
            .filter((o) => o.p);
          if (others.length) {
            loadAtlas();
            kick();
          }
        })
        .catch(() => {});
    };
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
      // AVIF is about 40% smaller than the WebP with the same sprites. A browser that cannot decode
      // one (asked first, so it never fetches the AVIF) gets the WebP, and if the AVIF still fails
      // to load it is retried once as the WebP.
      const sheet = small ? "/images/plants/food-forest-v2-sm" : "/images/plants/food-forest-v2";
      const mine = atlas;
      mine.onerror = () => {
        if (mine.src.endsWith(".avif")) mine.src = `${sheet}.webp`;
      };
      void canAvif().then((ok) => {
        mine.src = `${sheet}.${ok ? "avif" : "webp"}`;
      });
    };
    // the village sheet loads when someone builds, or when a saved village comes back
    let villageImg: HTMLImageElement | null = null;
    let villageReady = false;
    const loadVillage = () => {
      if (villageImg) return;
      villageImg = new Image();
      villageImg.decoding = "async";
      villageImg.onload = () => {
        villageReady = true;
        kick();
      };
      villageImg.src = VILLAGE_SHEET.src;
    };

    // ---------- memory: the land is kept between visits ----------
    let saveT = 0;
    // saved plants this screen doesn't draw (a phone draws fewer): kept, and written back
    let held: Array<{ id: string; u: number; v: number; s: number; f: boolean }> = [];
    const r5 = (n: number) => Math.round(n * 1e5) / 1e5;
    const writeSave = () => {
      saveT = 0;
      // never write over the saved land before it has come back
      if (!restored) {
        saveT = window.setTimeout(writeSave, 300);
        return;
      }
      saveForest({
        v: 1,
        plants: [...held, ...plants.filter((q) => !q.dying).map((q) => ({ id: q.p.id, u: r5(q.u), v: r5(q.v), s: r5(q.size), f: q.flip }))].slice(-200),
        found: Array.from(found),
        ships: Array.from(shipsFound),
        village: village.filter((h) => !h.dying).map((h) => ({ id: h.b.id, u: r5(h.u), v: r5(h.v), s: r5(h.size) })),
        nets: nets
          .filter((n) => !n.dying)
          .map((n) => ({ k: n.f.id, a: [r5(n.a[0]), r5(n.a[1])] as [number, number], b: [r5(n.b[0]), r5(n.b[1])] as [number, number], s: n.seed })),
        fungi: Array.from(fungiFound),
      }, garden);
    };
    const persist = () => {
      clearTimeout(saveT);
      saveT = window.setTimeout(writeSave, 250);
    };
    const flushSave = () => {
      if (saveT) {
        clearTimeout(saveT);
        writeSave();
      }
    };
    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: object) => number }).requestIdleCallback;
    const idleId = idle ? idle(loadAtlas, { timeout: 4000 }) : window.setTimeout(loadAtlas, 2500);
    const othersT = window.setTimeout(loadOthers, 3000);
    const flushTrail = () => {
      if (outbox.length) sendTrail();
    };
    window.addEventListener("pagehide", flushTrail);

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

    // what a point on the painting is: the zone mask once it loads, the old lines until then
    const zonesReady = loadZones(painting);
    const zoneAtWorld = (u: number, v: number): Zone => {
      const z = zoneOf(painting, u, v);
      if (z) return z;
      if (v > 0.7) return "soil";
      return isGround(u, v, W < 760) ? "meadow" : v < SKY_END ? "sky" : "blocked";
    };
    const zoneAt = (x: number, y: number) => {
      const [u, v] = toWorld(x, y);
      return zoneAtWorld(u, v);
    };
    // for the tap-map test: what the page thinks is under a point
    (window as unknown as { __lg?: object }).__lg = {
      zoneAt,
      zoneAtWorld,
      would: (x: number, y: number) => {
        const t = document.elementFromPoint(x, y);
        return isLand(t, x, y) ? "plant" : isSky(t, x, y) ? "ship" : "none";
      },
      stats: () => ({ plants: plants.length + held.length, ships: launches, nets: nets.filter((n) => !n.dying).length, spore: !!spore }),
      soil: (x: number, y: number) => isSoil(document.elementFromPoint(x, y), x, y),
    };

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

    // a card, a panel or anything else with its own paper over the painting
    // hides the land under it, so a tap there is never a planting. Every page
    // names its cards differently, so this reads the paint, not the class.
    // Cached per element: hovering asks on every move.
    const paper = new WeakMap<Element, boolean>();
    const onPaper = (el: Element): boolean => {
      const known = paper.get(el);
      if (known !== undefined) return known;
      let hit = false;
      if (el !== document.body && el !== document.documentElement) {
        const cs = getComputedStyle(el);
        const ch = cs.backgroundColor.match(/[\d.]+/g);
        const alpha = ch && ch.length >= 3 ? (ch.length > 3 ? Number(ch[3]) : 1) : 0;
        hit = alpha >= 0.35 || cs.backgroundImage !== "none";
        if (!hit && el.parentElement) hit = onPaper(el.parentElement);
      }
      paper.set(el, hit);
      return hit;
    };

    // plants grow only on open meadow: never in the sky, the water or the roots
    const isLand = (target: EventTarget | null, x: number, y: number) => {
      if (!(target instanceof Element)) return false;
      if (target.closest(SKIP) || onPaper(target)) return false;
      if (y <= 70) return false; // not under the header
      return zoneAt(x, y) === "meadow";
    };

    // the soil under the meadows: two taps here grow a network between them
    const isSoil = (target: EventTarget | null, x: number, y: number) => {
      if (!(target instanceof Element)) return false;
      if (target.closest(SKIP) || onPaper(target)) return false;
      if (y <= 70) return false;
      return zoneAt(x, y) === "soil";
    };
    const soilWorld = (u: number, v: number) => {
      const z = zoneAtWorld(u, v);
      return z === "soil" || z === "water";
    };
    let fungusBag: Fungus[] = [];
    const nextFungus = () => {
      // the ones you haven't found come first, so the first three are all different
      const fresh = FUNGI.filter((f) => !fungiFound.has(f.id));
      if (fresh.length) return fresh[Math.floor(Math.random() * fresh.length)];
      if (!fungusBag.length) fungusBag = FUNGI.slice().sort(() => Math.random() - 0.5);
      return fungusBag.pop()!;
    };
    const soilTap = (x: number, y: number) => {
      const now = performance.now();
      const [u, v] = toWorld(x, y);
      if (!spore || now - spore.born > SPORE_WAIT) {
        spore = { u, v, born: now };
        fungusRef.current?.({ ids: Array.from(fungiFound), latest: null, isNew: false, did: "spore" });
        if (e_touch) navigator.vibrate?.(6);
        kick();
        return;
      }
      if (Math.hypot(sx(spore.u) - x, sy(spore.v) - y) < 28) {
        fungusRef.current?.({ ids: Array.from(fungiFound), latest: null, isNew: false, did: "same-spot" });
        return;
      }
      const f = nextFungus();
      const seed = Math.floor(Math.random() * 4294967295);
      const net = buildNet(f, [spore.u, spore.v], [u, v], seed, pw(), ph(), soilWorld, now);
      net.pulses.push(now + 2200);
      nets.push(net);
      spore = null;
      const alive = nets.filter((n) => !n.dying);
      if (alive.length > 24) alive.slice(0, alive.length - 24).forEach((n) => (n.dying = now));
      const isNew = !fungiFound.has(f.id);
      fungiFound.add(f.id);
      if (e_touch) navigator.vibrate?.(10);
      persist();
      document.documentElement.classList.add("lg-netted");
      fungusRef.current?.({ ids: Array.from(fungiFound), latest: f, isNew, did: "grown" });
      kick();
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
      if (target.closest(SKIP) || onPaper(target)) return false;
      // wherever the painted sky shows, at any depth of the page
      return y > 70 && zoneAt(x, y) === "sky";
    };
    const armSky = () => {
      if (skyArmed) return;
      skyArmed = true;
      // warm the cache with the file the CSS will draw: the AVIF where this browser can read one, else the WebP
      void canAvif().then((ok) => {
        const img = new Image();
        img.src = ok ? "/images/plants/airships.avif" : "/images/plants/airships.webp";
      });
    };
    let launches = 0;
    const launch = (x0: number, y0: number, chosen?: Ship, quiet = false) => {
      if (LITE) return; // light mode: the sky rests
      launches++;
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
      // keep the hull below the header; it launches right where you tapped,
      // and the sacred seed sits behind the sky so airships sail across it
      y = Math.max(y, 92 + h * 0.5);
      x =Math.max(w * 0.5 + 8, Math.min(W - w * 0.5 - 8, x));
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
      if (isNew) persist();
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

    const growHypha = (a: Live, b: Live, now: number, settled = false) => {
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
      hyphae.push({ a, b, pts, born: now, pulses: reduce || settled ? [] : [now + 500] });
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
      persist();
      outbox.push({ id: p.id, u: Math.round(u * 1e4) / 1e4, v: Math.round(v * 1e4) / 1e4 });
      if (!sendT) sendT = window.setTimeout(sendTrail, 2500);
      foundRef.current(Array.from(found), p, isNew);
      loadAtlas();
      kick();
    };

    // ---------- the village ----------
    const hutAt = (x: number, y: number) => {
      const near = village.filter((h) => !h.dying).sort((a, b) => b.v - a.v);
      for (const h of near) {
        const hx = sx(h.u);
        const hy = sy(h.v);
        const hh = h.b.h * h.size;
        const w = (h.b.rect[2] / h.b.rect[3]) * hh;
        if (Math.abs(x - hx) < w * 0.42 && y < hy + hh * (1 - h.b.ground) + 4 && y > hy - hh * h.b.ground * 0.92) return h;
      }
      return null;
    };
    // the faded cards still count as cards: look under them for a moment.
    // Phones are the exception: the cards cover almost the whole width there,
    // so while you're building, the land under them is open to build on.
    const landAt = (x: number, y: number) => {
      const root = document.documentElement;
      if (W < 760) return isLand(document.elementFromPoint(x, y), x, y);
      root.classList.add("lg-hittest");
      const el = document.elementFromPoint(x, y);
      root.classList.remove("lg-hittest");
      return isLand(el, x, y);
    };
    const pickHut = (h: Hut | null) => {
      hutSel = h ? h.key : 0;
      pickRef.current(h ? { key: h.key, b: h.b, x: sx(h.u), top: sy(h.v) - h.b.h * h.size * h.b.ground, base: sy(h.v) } : null);
      kick();
    };
    // what Undo reverses: the last building placed or removed
    const history: Array<{ did: "place" | "remove"; hut: Hut }> = [];
    const place = (x: number, y: number, b: Building) => {
      const now = performance.now();
      const [u, v] = toWorld(x, y);
      for (const h of village) h.label = false;
      const hut: Hut = { key: ++seq, b, u, v, size: k * (0.95 + Math.random() * 0.1), born: now, dying: 0, label: true };
      village.push(hut);
      history.push({ did: "place", hut });
      ripples.push({ u, v, born: now, s: k * 1.3 });
      if (!reduce) {
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI * (0.05 + Math.random() * 0.9);
          const sp = 0.8 + Math.random() * 1.8;
          motes.push({ x: x + (Math.random() - 0.5) * 40 * k, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.6, born: now, life: 600 + Math.random() * 300, kind: 0, r: 1 + Math.random() * 1.5 });
        }
      }
      const alive = village.filter((h) => !h.dying);
      if (alive.length > 40) alive.slice(0, alive.length - 40).forEach((h) => (h.dying = now));
      if (e_touch) navigator.vibrate?.(10);
      loadVillage();
      persist();
      villageRef.current({ n: aliveHuts(), b, did: "placed" });
      kick();
    };
    const removeHut = (h: Hut, undoing = false) => {
      if (h.dying) return;
      if (!undoing) history.push({ did: "remove", hut: { ...h } });
      h.dying = performance.now();
      if (hutSel === h.key) pickHut(null);
      persist();
      villageRef.current({ n: aliveHuts(), b: h.b, did: "removed" });
      kick();
    };
    const buildTap = (target: EventTarget | null, x: number, y: number) => {
      if (target instanceof Element && target.closest("[data-no-sprout],a,button,input,select,textarea,label,[role=dialog]")) return;
      const hit = hutAt(x, y);
      if (hit) return pickHut(hit);
      if (hutSel) return pickHut(null);
      if (!picked) return villageRef.current({ n: aliveHuts(), b: null, did: "miss-pick" });
      if (y <= 70 || !landAt(x, y)) return villageRef.current({ n: aliveHuts(), b: picked, did: "miss-land" });
      place(x, y, picked);
    };

    // ---------- the loop ----------
    const busy = (now: number) =>
      plants.some((q) => now - q.born < 1300 || q.dying || Math.abs(q.sway) > 0.002 || Math.abs(q.swayV) > 0.0005 || (q.label && now - q.born < 3600)) ||
      hyphae.some((h) => now - h.born < 1300 || h.pulses.length) ||
      nets.some((n) => netBusy(n, now)) ||
      (spore !== null && now - spore.born < SPORE_WAIT) ||
      village.some((h) => now - h.born < 1000 || h.dying || (h.label && now - h.born < 3600)) ||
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

    const nameTag = (age: number, x: number, topY: number, nm: string, tag: string) => {
      const la = age < 400 ? age / 400 : age > 3000 ? 1 - (age - 3000) / 600 : 1;
      if (la <= 0) return;
      const ty = topY - 14 - (reduce ? 0 : (1 - clamp01(age / 600)) * 8);
      ctx.globalAlpha = la;
      ctx.textAlign = "center";
      ctx.lineJoin = "round";
      ctx.font = `600 ${Math.round(22 * Math.max(0.85, k))}px Caveat, cursive`;
      ctx.strokeStyle = "rgba(248,242,227,0.95)";
      ctx.lineWidth = 5;
      // keep the tag on screen near the edges of a phone
      const half = ctx.measureText(nm).width / 2 + 8;
      const lx = Math.max(half, Math.min(W - half, x));
      ctx.strokeText(nm, lx, ty);
      ctx.fillStyle = "#2c6464";
      ctx.fillText(nm, lx, ty);
      ctx.font = `500 ${Math.round(10 * Math.max(0.9, k))}px "IBM Plex Mono", monospace`;
      ctx.lineWidth = 4;
      const half2 = ctx.measureText(tag).width / 2 + 8;
      const tx = Math.max(half2, Math.min(W - half2, x));
      ctx.strokeText(tag, tx, ty + 15);
      ctx.fillStyle = "#6b4a2a";
      ctx.fillText(tag, tx, ty + 15);
      ctx.globalAlpha = 1;
    };

    const drawHut = (h: Hut, now: number, top: number, bottom: number) => {
      const x = sx(h.u);
      const y = sy(h.v);
      const hh = h.b.h * h.size;
      if (y - hh > bottom || y + hh < top) return;
      const g = reduce ? 1 : clamp01((now - h.born) / 800);
      let alpha = reduce ? clamp01((now - h.born) / 250) : clamp01(g * 4);
      let s = 1;
      if (h.dying) {
        const d = clamp01((now - h.dying) / 500);
        alpha *= 1 - d;
        s = 1 - d * 0.25;
        if (d >= 1) {
          village.splice(village.indexOf(h), 1);
          return;
        }
      }
      const [rx, ry, rw, rh] = h.b.rect;
      const w = (rw / rh) * hh;
      // a soft contact shadow settles it into the land
      const sw = w * 0.4 * s;
      ctx.globalAlpha = alpha * 0.5;
      ctx.drawImage(shade, x - sw, y + 2 - sw * 0.16, sw * 2, sw * 0.32);
      if (h.key === hutSel) {
        ctx.save();
        ctx.translate(x, y + 2);
        ctx.scale(1, 0.28);
        ctx.setLineDash([7, 6]);
        ctx.globalAlpha = 0.95;
        ctx.strokeStyle = "#2c6464";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, w * 0.52, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.save();
      ctx.translate(x, y);
      ctx.globalAlpha = alpha;
      // it rises out of the ground with a little settle; reduced motion just fades in
      ctx.scale((reduce ? 1 : 0.85 + 0.15 * clamp01(g * 1.4)) * s, (reduce ? 1 : backOut(g)) * s);
      if (villageReady && villageImg) {
        ctx.drawImage(villageImg, rx, ry, rw, rh, -w / 2, -hh * h.b.ground, w, hh);
      } else {
        ctx.fillStyle = "rgba(122,82,48,0.7)";
        ctx.fillRect(-1.5, -20 * h.size, 3, 20 * h.size);
      }
      ctx.restore();
      ctx.globalAlpha = 1;
      if (h.label && !h.dying) nameTag(now - h.born, x, y - hh * h.b.ground, h.b.name, "VILLAGE");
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

      // the networks you grew, and a spore waiting for its partner
      if (nets.length) drawNets(ctx, nets, now, sx, sy, top, bottom, k, reduce);
      if (spore && now - spore.born < SPORE_WAIT) drawSpore(ctx, sx(spore.u), sy(spore.v), now, spore.born);
      else spore = null;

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

      // other travelers' plants: small, faint, still, so yours always lead
      if (atlasReady && atlas && others.length) {
        ctx.globalAlpha = 0.55;
        for (const o of others) {
          if (zoneAtWorld(o.u, o.v) !== "meadow") continue;
          const x = sx(o.u);
          const y = sy(o.v);
          const hh = o.p.h * k * 0.5;
          if (y - hh > bottom || y + hh < top) continue;
          const [rx, ry, rw, rh] = o.p.rect;
          const w = (rw / rh) * hh;
          ctx.save();
          ctx.translate(x, y);
          if (o.flip) ctx.scale(-1, 1);
          ctx.drawImage(atlas, rx * atlasScale, ry * atlasScale, rw * atlasScale, rh * atlasScale, -w / 2, -hh * o.p.ground, w, hh);
          ctx.restore();
        }
        ctx.globalAlpha = 1;
      }

      // plants and buildings, back to front, so nearer things overlap farther things
      const order: Array<Live | Hut> = [...plants, ...village].sort((a, b) => a.v - b.v);
      for (const q of order) {
        if ("key" in q) {
          drawHut(q, now, top, bottom);
          continue;
        }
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
        if (q.label && !q.dying) nameTag(now - q.born, x, y - hh * q.p.ground, q.p.name.replace(/­/g, ""), `${LAYERS[q.p.layer - 1].toUpperCase()} LAYER`);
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
      const over = mode === "normal" && isLand(e.target, e.clientX, e.clientY);
      document.documentElement.classList.toggle("lg-soil", mode === "normal" && !over && isSoil(e.target, e.clientX, e.clientY));
      if (over !== ptr.over) document.documentElement.classList.toggle("lg-plantable", over && hover);
      ptr.over = over;
      shipTravel += Math.abs(dx);
      if (mode === "normal" && !over && hover && isSky(e.target as Element, e.clientX, e.clientY)) {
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
      if (mode === "build") {
        if (e.pointerType === "mouse" && e.button === 0) buildTap(e.target, e.clientX, e.clientY);
        return;
      }
      if (mode === "see") return;
      if (e.pointerType === "mouse" && e.button === 0 && isLand(e.target, e.clientX, e.clientY)) {
        ptr.down = true;
        document.documentElement.classList.add("lg-dragging");
        spawn(e.clientX, e.clientY);
      } else if (e.pointerType === "mouse" && e.button === 0 && isSky(e.target as Element, e.clientX, e.clientY)) {
        launch(e.clientX, e.clientY);
      } else if (e.pointerType === "mouse" && e.button === 0 && isSoil(e.target, e.clientX, e.clientY)) {
        soilTap(e.clientX, e.clientY);
      }
    };
    const onUp = (e: PointerEvent) => {
      if (ptr.down) {
        document.documentElement.classList.remove("lg-dragging");
        window.getSelection()?.removeAllRanges();
      }
      ptr.down = false;
      if (e.pointerType === "mouse") return;
      // a phone snaps a tap onto whatever is near the finger (a card's picture
      // beside a thin strip of land, say). What counts is what's under the
      // finger, unless the tap really went to a link or a button.
      const hit = e.target instanceof Element && e.target.closest(CONTROLS) ? e.target : document.elementFromPoint(e.clientX, e.clientY);
      // a tap that stops a fling is not a planting
      if (performance.now() - lastScrollT < 320) return;
      // the tap that brings the cards back is not a planting either
      if (mode === "see" || (mode === "normal" && performance.now() - modeT < 700)) return;
      const moved = Math.hypot(e.clientX - ptr.sx, e.clientY - ptr.sy);
      if (mode === "build") {
        if (moved < 12 && performance.now() - ptr.st < 600) {
          e_touch = true;
          buildTap(hit, e.clientX, e.clientY);
          e_touch = false;
        }
        return;
      }
      if (moved < 12 && performance.now() - ptr.st < 500 && isLand(hit, e.clientX, e.clientY)) {
        e_touch = true;
        spawn(e.clientX, e.clientY);
        e_touch = false;
      } else if (moved < 12 && performance.now() - ptr.st < 500 && isSky(hit as Element | null, e.clientX, e.clientY)) {
        e_touch = true;
        launch(e.clientX, e.clientY);
        e_touch = false;
      } else if (moved < 12 && performance.now() - ptr.st < 500 && isSoil(hit, e.clientX, e.clientY)) {
        e_touch = true;
        soilTap(e.clientX, e.clientY);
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
      if (restoreWaiting) doRestore();
      // the remove button would drift off its building, so a scroll closes it
      if (hutSel && Math.abs(dv) > 2) pickHut(null);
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
          const nv = nets.filter((n) => !n.dying && sy(n.vMax) > -50 && sy(n.vMin) < H + 50);
          const nn = nv[Math.floor(Math.random() * nv.length)];
          if (nn && nn.pulses.length < 2 && Math.random() < 0.5) nn.pulses.push(now);
        }
      }
      kick();
    });
    const onVis = () => {
      if (document.hidden) flushSave();
      else kick();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", flushSave);

    // ---------- coming back: the land as you left it, quietly ----------
    let restored = false;
    let restoreWaiting = false;
    let floatT = 0;
    let restoreT2 = 0;
    const restore = () => {
      const s = loadForest(garden);
      const old = performance.now() - 60000; // long since grown: no bounce, no ripple
      const drawn = W < 760 ? 34 : 72;
      held = s.plants.slice(0, Math.max(0, s.plants.length - drawn)) as typeof held;
      // where a saved plant or building goes now: its own spot on the meadow;
      // if the painting changed under it (a city or a grove where a meadow was),
      // the nearest meadow. Anything that was in the sky or the roots, which
      // earlier versions allowed on phones, quietly returns to the soil.
      const home = (u: number, v: number): [number, number] | null => {
        const z = zoneAtWorld(u, v);
        if (z === "meadow") return [u, v];
        if (z === "sky" || z === "soil") return null;
        return nearestOf(painting, u, v, "meadow");
      };
      for (const sp of s.plants.slice(-drawn)) {
        const at = home(sp.u, sp.v);
        const p = PLANTS.find((x) => x.id === sp.id);
        if (at && p) plants.push({ id: ++seq, p, u: at[0], v: at[1], size: sp.s, flip: sp.f, born: old, dying: 0, sway: 0, swayV: 0, label: false });
      }
      // the mycelium finds its way back between neighbors, already grown and quiet
      plants.forEach((q, i) => {
        plants
          .slice(0, i)
          .map((o) => ({ o, d: Math.hypot(sx(o.u) - sx(q.u), sy(o.v) - sy(q.v)) }))
          .filter((o) => o.d < 430 * k && o.d > 8)
          .sort((m, n) => m.d - n.d)
          .slice(0, 2)
          .forEach((o) => growHypha(o.o, q, old, true));
      });
      s.found.forEach((id) => found.add(id));
      for (const sb of s.village) {
        const at = home(sb.u, sb.v);
        const b = BUILDINGS.find((x) => x.id === sb.id);
        if (at && b) village.push({ key: ++seq, b, u: at[0], v: at[1], size: sb.s, born: old, dying: 0, label: false });
      }
      s.ships.forEach((id) => shipsFound.add(id));
      s.fungi.forEach((id) => fungiFound.add(id));
      // the networks grow back from their seeds, already grown, wherever the soil still is
      for (const sn of s.nets) {
        const f = FUNGI.find((x) => x.id === sn.k);
        if (f && zoneAtWorld(sn.a[0], sn.a[1]) === "soil" && zoneAtWorld(sn.b[0], sn.b[1]) === "soil") {
          nets.push(buildNet(f, sn.a, sn.b, sn.s, pw(), ph(), soilWorld, old));
        }
      }
      document.documentElement.classList.toggle("lg-netted", nets.length > 0);
      fungusRef.current?.({ ids: Array.from(fungiFound), latest: null, isNew: false, did: "restored" });
      // tell the field guide and base camp, without a toast or a chime
      foundRef.current(Array.from(found), null, false, true);
      shipRef.current(Array.from(shipsFound), null, false, true);
      villageRef.current({ n: village.length, b: null, did: "restored" });
      if (plants.length) loadAtlas();
      if (village.length) loadVillage();
      kick();
      // two of the airships you met float back in; the rest wait in the field guide
      if (shipsFound.size) {
        floatT = window.setTimeout(() => {
          if (window.scrollY > 200 || fleet.length) return;
          const met = SHIPS.filter((sh) => shipsFound.has(sh.id)).sort(() => Math.random() - 0.5);
          const spots: Array<[number, number]> = [
            [W * 0.2, 130],
            [W * 0.78, 150],
            [W * 0.92, H * 0.86],
            [W * 0.08, H * 0.34],
            [W * 0.5, 112],
          ];
          let n = 0;
          let lastX = -1e4;
          for (const [x, y] of spots) {
            if (n >= Math.min(2, met.length)) break;
            if (Math.abs(x - lastX) < W * 0.3) continue;
            if (!isSky(document.elementFromPoint(x, y), x, y)) continue;
            launch(x, y, met[n], true);
            lastX = x;
            n++;
          }
        }, 1100);
      }
    };
    const doRestore = () => {
      restoreWaiting = false;
      if (restored) return;
      restored = true;
      restore();
    };
    // after every effect on the page has run (so base camp is listening), and
    // once the painting knows its size, so the threads land in the right place
    let alive = true;
    let restoreT = 0;
    const zonesOrTimeout = Promise.race([zonesReady, new Promise((r) => window.setTimeout(r, 1500))]);
    zonesOrTimeout.then(() => {
      if (!alive) return;
      restoreT = window.setTimeout(() => {
        if (paint.height) doRestore();
        else {
          restoreWaiting = true;
          restoreT2 = window.setTimeout(doRestore, 1200);
        }
      }, 0);
    });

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
      skyOpen: () => {
        for (let y = 80; y < H - 40; y += 28)
          for (let x = 12; x < W - 12; x += 28) if (isSky(document.elementFromPoint(x, y), x, y)) return true;
        return false;
      },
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
        village.forEach((h) => (h.dying = h.dying || now));
        // the networks go back to the soil too; the fungi you found stay in the field guide
        nets.forEach((n) => (n.dying = n.dying || now));
        spore = null;
        document.documentElement.classList.remove("lg-netted");
        fungusRef.current?.({ ids: Array.from(fungiFound), latest: null, isNew: false, did: "cleared" });
        if (hutSel) pickHut(null);
        found.clear();
        bag = [];
        foundRef.current([], null, false);
        villageRef.current({ n: 0, b: null, did: "cleared" });
        // the land goes back to the soil, and so does its memory; only the
        // airships you met stay in the sky
        clearTimeout(saveT);
        // the plants a phone keeps saved but doesn't draw go back to the soil too
        held = [];
        clearForest();
        writeSave();
        kick();
      },
      setMode: (m) => {
        mode = m;
        modeT = performance.now();
        if (m !== "build") {
          picked = null;
          if (hutSel) pickHut(null);
        } else loadVillage();
        if (m !== "normal") {
          document.documentElement.classList.remove("lg-plantable");
          ptr.over = false;
          ptr.down = false;
        }
        kick();
      },
      pickBuilding: (id) => {
        picked = BUILDINGS.find((b) => b.id === id) ?? null;
        if (hutSel) pickHut(null);
        loadVillage();
      },
      placeSomewhere: () => {
        if (!picked) return false;
        for (let i = 0; i < 160; i++) {
          const x = W * (0.06 + Math.random() * 0.88);
          const y = H * (0.2 + Math.random() * 0.72);
          if (landAt(x, y)) {
            place(x, y, picked);
            return true;
          }
        }
        return false;
      },
      pickNextBuilding: () => {
        const seen = village
          .filter((h) => !h.dying)
          .filter((h) => {
            const x = sx(h.u);
            const y = sy(h.v);
            return x > -20 && x < W + 20 && y > 80 && y < H + 20;
          })
          .sort((a, b) => sx(a.u) - sx(b.u));
        if (!seen.length) return false;
        const at = seen.findIndex((h) => h.key === hutSel);
        pickHut(seen[(at + 1) % seen.length]);
        return true;
      },
      undoBuilding: () => {
        const last = history.pop();
        if (!last) return false;
        if (last.did === "place") {
          const h = village.find((x) => x.key === last.hut.key);
          if (h) removeHut(h, true);
          return true;
        }
        // bring back the building that was removed, where it stood
        const back: Hut = { ...last.hut, key: ++seq, born: performance.now() - 60000, dying: 0, label: false };
        village.push(back);
        persist();
        villageRef.current({ n: aliveHuts(), b: back.b, did: "placed" });
        kick();
        return true;
      },
      visible: () => {
        const on = (x: number, y: number) => x > -40 && x < W + 40 && y > 0 && y < H + 40;
        return (
          plants.filter((q) => !q.dying && on(sx(q.u), sy(q.v))).length + village.filter((h) => !h.dying && on(sx(h.u), sy(h.v))).length
        );
      },
      removeBuilding: (key) => {
        const h = village.find((x) => x.key === key);
        if (h) removeHut(h);
      },
      closeHut: () => {
        if (hutSel) pickHut(null);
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
        nets.forEach((n, i) => n.pulses.push(now + i * 90));
        plants.forEach((q) => ripples.push({ u: q.u, v: q.v, born: now + Math.random() * 600, s: q.size }));
        kick();
      },
    };

    return () => {
      clearTimeout(othersT);
      trailAbort.abort();
      window.removeEventListener("pagehide", stopTrail);
      clearTimeout(sendT);
      flushTrail();
      window.removeEventListener("pagehide", flushTrail);
      clearTimeout(firstShip);
      clearTimeout(restoreT);
      clearTimeout(restoreT2);
      clearTimeout(floatT);
      if (restored) flushSave();
      else clearTimeout(saveT);
      window.removeEventListener("pagehide", flushSave);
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
      document.documentElement.classList.remove("lg-plantable", "lg-soil", "lg-netted");
      apiRef.current = null;
      alive = false;
      delete (window as unknown as { __lg?: object }).__lg;
    };
  }, [apiRef, painting, garden]);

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
export function FieldGuide({ painting = "coastal", garden = "home" }: { painting?: string; garden?: string }) {
  const api = useRef<ForestApi | null>(null);
  // what you grew last time, so the chip is right from the first paint
  const [boot] = useState(() => forestSummary(loadForest(garden)));
  // every other page's garden, so the guide counts the whole forest
  const [elsewhere] = useState(() => forestTally(garden));
  const [here, setHere] = useState(() => loadForest(garden).plants.length);
  const [found, setFound] = useState<string[]>(boot.ids);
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
  const [ships, setShips] = useState<string[]>(boot.ships);
  const [fungi, setFungi] = useState<string[]>(boot.fungi);
  const [nets, setNets] = useState(boot.nets);
  const [wiped, setWiped] = useState(false);
  const [open, setOpen] = useState(false);
  // what's growing in this garden, read fresh whenever the guide opens
  useEffect(() => {
    if (open) setHere(loadForest(garden).plants.length);
  }, [open, garden]);
  // see = the cards step aside; build = the village builder is open
  const [view, setView] = useState<ForestMode>("normal");
  const [seeHere, setSeeHere] = useState(0);
  const [village, setVillage] = useState(boot.village);
  // the shared trail: how many travelers have planted here, all together
  const [trail, setTrail] = useState<{ plants: number; travelers: number } | null>(null);
  useEffect(() => {
    const on = (e: Event) => setTrail((e as CustomEvent<{ plants: number; travelers: number }>).detail);
    window.addEventListener("trail:stats", on);
    return () => window.removeEventListener("trail:stats", on);
  }, []);
  const [pick, setPick] = useState<string | null>(null);
  const [hutPick, setHutPick] = useState<HutPick | null>(null);
  const [buildMsg, setBuildMsg] = useState("");
  const seeBtn = useRef<HTMLButtonElement>(null);
  const buildBtn = useRef<HTMLButtonElement>(null);
  const seeBar = useRef<HTMLDivElement>(null);
  const tilesRef = useRef<HTMLDivElement>(null);
  const removeBtn = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);
  const [toast, setToast] = useState<string | null>(null);
  const [hover, setHoverState] = useState(true);
  const [touch, setTouch] = useState(false);
  const [hint, setHint] = useState(false);
  // phones: the hint mentions the sky only when some is open on screen
  const [skyHere, setSkyHere] = useState(true);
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
      setSkyHere(api.current?.skyOpen() ?? true);
      setHint(true);
      t2 = window.setTimeout(() => setHint(false), 14000);
    };
    // the home page's hello card (its buttons and "New here?" box): the hint waits until it has scrolled clear of
    // the chip's corner, on every width, so it never sits over its words. Other pages keep their own timing.
    const hello = () => document.getElementById("trailhead-title")?.closest(".ex-card") ?? null;
    const clear = () => {
      const h = hello();
      if (h) return h.getBoundingClientRect().bottom <= window.innerHeight - 110;
      // phones: elsewhere, after most of a screen of scrolling
      return window.innerWidth >= 768 || window.scrollY >= window.innerHeight * 0.85;
    };
    const onScroll = () => {
      if (!clear()) return;
      window.removeEventListener("scroll", onScroll);
      t = window.setTimeout(show, window.innerWidth >= 768 ? 600 : 0);
    };
    if (window.innerWidth >= 768 && !hello()) t = window.setTimeout(show, 1800);
    else window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      clearTimeout(t);
      clearTimeout(t2);
    };
  }, []);

  const guideRef = useRef<HTMLDivElement>(null);
  const chipRef = useRef<HTMLButtonElement>(null);
  // the home page's hello card: while its buttons or its "New here?" box sit in the chip's corner, the chip steps aside
  const [aside, setAside] = useState(false);
  useEffect(() => {
    let raf = 0;
    const check = () => {
      raf = 0;
      const card = document.getElementById("trailhead-title")?.closest(".ex-card");
      const chip = chipRef.current;
      const guide = guideRef.current;
      if (!card || !chip || !guide) return setAside(false);
      // where the chip sits in the layout, without the slide it makes while stepping aside (so it can't flicker at an edge)
      const gs = getComputedStyle(guide);
      const bottom = window.innerHeight - parseFloat(gs.bottom);
      const left = parseFloat(gs.left);
      const c = { left, right: left + chip.offsetWidth, top: bottom - chip.offsetHeight, bottom };
      const pad = 12;
      setAside(
        Array.from(card.querySelectorAll(".mpe-btn, .ex-new-box")).some((m) => {
          const r = m.getBoundingClientRect();
          return r.left < c.right + pad && r.right > c.left - pad && r.top < c.bottom + pad && r.bottom > c.top - pad;
        }),
      );
    };
    const soon = () => {
      if (!raf) raf = requestAnimationFrame(check);
    };
    check();
    // the card rises in and its painting loads after the first frame
    const late = window.setTimeout(check, 1200);
    window.addEventListener("scroll", soon, { passive: true });
    window.addEventListener("resize", soon);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(late);
      window.removeEventListener("scroll", soon);
      window.removeEventListener("resize", soon);
    };
  }, [hint]);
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

  const onFound = (ids: string[], latest: Plant | null, isNew: boolean, quiet = false) => {
    setFound(ids);
    // once someone has planted, the tap-here nudges between the cards go away
    if (ids.length) document.documentElement.classList.add("lg-planted");
    if (quiet) {
      // the forest came back from last time: tell base camp, celebrate nothing
      const layers = new Set(ids.map((id) => PLANTS.find((p) => p.id === id)!.layer)).size;
      window.dispatchEvent(new CustomEvent("forest:change", { detail: { ids, n: ids.length, layers } }));
      allDone.current = ids.length === PLANTS.length;
      layersDone.current = layers === 9;
      if (ids.length) setHint(false);
      return;
    }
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
      say("Every layer is alive. That's a food forest, and the land is ready for a village.", 6000);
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

  const onFungus = ({ ids, latest, isNew, did }: FungusNews) => {
    setFungi(ids);
    if (did === "restored") return;
    if (did === "cleared") {
      setNets(0);
      setWiped(true);
      return;
    }
    setHint(false);
    if (did === "spore") {
      setHeard("A spore wakes in the soil. Tap another spot in the soil to grow a network.");
      return say("A spore wakes. Tap another spot in the soil, and the mycelium grows between them.", 4200);
    }
    if (did === "same-spot") return say("Tap a second spot a little farther away in the soil.", 2600);
    if (!latest) return;
    setNets((x) => x + 1);
    setHeard(`${latest.name} grew between your two spores. ${ids.length} of 3 networks found.`);
    if (isNew && ids.length === FUNGI.length) say(`${latest.name}. All three networks: the underground is talking.`, 5200);
    else if (isNew) say(`${latest.name}: ${latest.note}.`, 4600);
  };

  // ---------- the village ----------
  const tapWord = touch ? "tap" : "click";
  const onVillage = ({ n, b, did }: VillageNews) => {
    setVillage(n);
    if (did === "placed" || did === "removed" || did === "restored" || did === "cleared") {
      // base camp counts every garden's buildings
      window.dispatchEvent(new CustomEvent("village:change", { detail: { n: (did === "cleared" ? 0 : elsewhere.buildings) + n } }));
    }
    const word = n === 1 ? "building" : "buildings";
    if (did === "placed" && b) setBuildMsg(`Placed ${b.a} ${b.name.toLowerCase()}. ${n} ${word}.`);
    else if (did === "removed" && b) setBuildMsg(`Removed the ${b.name.toLowerCase()}. ${n} ${word}.`);
    else if (did === "miss-pick") setBuildMsg(`Pick a building first, then ${tapWord} open ground.`);
    else if (did === "miss-land" && b) setBuildMsg(`The ${b.name.toLowerCase()} needs open ground, away from the cards and the sky.`);
  };
  const root = () => document.documentElement;
  const seeForest = () => {
    setOpen(false);
    setSeeHere(api.current?.visible() ?? 0);
    setView("see");
    api.current?.setMode("see");
    root().classList.add("lg-seeing");
  };
  const backToTrail = () => {
    root().classList.remove("lg-seeing", "lg-building");
    api.current?.setMode("normal");
    setView("normal");
    setPick(null);
    setHutPick(null);
    refocus.current = true;
    setOpen(true);
  };
  // straight from the trail (the Build chip or the field guide) into the builder
  const buildNow = () => {
    setOpen(false);
    setSeeHere(api.current?.visible() ?? 0);
    startBuild();
  };
  const startBuild = () => {
    root().classList.remove("lg-seeing");
    root().classList.add("lg-building");
    api.current?.setMode("build");
    setView("build");
    setBuildMsg(`Pick one, then ${tapWord} open ground.`);
  };
  const choose = (id: string) => {
    const next = pick === id ? null : id;
    setPick(next);
    setHutPick(null);
    api.current?.pickBuilding(next);
    const b = BUILDINGS.find((x) => x.id === id)!;
    setBuildMsg(next ? `${b.name}: ${b.note}. Now ${tapWord} open ground.` : `Pick one, then ${tapWord} open ground.`);
  };
  const undo = () => {
    if (!api.current?.undoBuilding()) setBuildMsg("Nothing to undo yet.");
  };
  // the same building, placed and chosen without a pointer
  const placeForMe = () => {
    if (!pick) return setBuildMsg("Pick a building first.");
    if (!api.current?.placeSomewhere()) setBuildMsg("No open ground on screen right now. Scroll to some open land and try again.");
  };
  const selectNext = () => {
    if (!api.current?.pickNextBuilding()) setBuildMsg("No buildings on screen right now. Scroll to where you built.");
  };
  // focus follows you: into the bar, into the palette, and back to the button
  useEffect(() => {
    if (view === "see") buildBtn.current?.focus({ preventScroll: true });
    if (view === "build") tilesRef.current?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
  }, [view]);
  useEffect(() => {
    if (open && refocus.current) {
      refocus.current = false;
      seeBtn.current?.focus({ preventScroll: true });
    }
  }, [open]);
  useEffect(() => {
    if (hutPick) removeBtn.current?.focus({ preventScroll: true });
  }, [hutPick]);
  // see my forest: any tap, key or scroll brings the cards back
  useEffect(() => {
    if (view !== "see") return;
    const inBar = (t: EventTarget | null) => t instanceof Node && !!seeBar.current?.contains(t);
    const onDown = (e: PointerEvent) => {
      if (!inBar(e.target)) backToTrail();
    };
    const onKey = (e: KeyboardEvent) => {
      if (inBar(e.target) && ["Tab", "Shift", "Enter", " "].includes(e.key)) return;
      backToTrail();
    };
    const onScroll = () => backToTrail();
    const t = window.setTimeout(() => {
      window.addEventListener("pointerdown", onDown);
      window.addEventListener("keydown", onKey);
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("wheel", onScroll, { passive: true });
    }, 250);
    return () => {
      clearTimeout(t);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("wheel", onScroll);
    };
    // backToTrail only touches refs and setters, so [view] is enough
  }, [view]);
  // build mode: Escape closes the remove button, then leaves
  useEffect(() => {
    if (view !== "build") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (hutPick) {
        api.current?.closeHut();
        setHutPick(null);
        return;
      }
      backToTrail();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [view, hutPick]);
  // leaving the page never leaves the cards hidden
  useEffect(() => () => document.documentElement.classList.remove("lg-seeing", "lg-building"), []);
  // a saved village or forest came back
  useEffect(() => {
    if (boot.n) document.documentElement.classList.add("lg-planted");
  }, [boot.n]);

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
  // the whole forest: this garden live, every other garden as it was saved
  const cleared = n === 0 && village === 0;
  const allPlants = (cleared ? 0 : elsewhere.plants) + here;
  const allBuildings = (cleared ? 0 : elsewhere.buildings) + village;
  const allGardens = (cleared ? 0 : elsewhere.gardens) + (here || village || nets ? 1 : 0);
  const allNets = (cleared || wiped ? 0 : elsewhere.networks) + nets;
  const plural = (k: number, one: string, many: string) => `${k.toLocaleString("en-US")} ${k === 1 ? one : many}`;
  // the builder is open from the start; the chip waits for your first planting so it isn't noise
  const showBuildChip = n > 0 || village > 0;
  // the hint: where to tap, and on a phone one plain line on what that does (each pair says one thing)
  const landOnly = LITE || (touch && !skyHere);
  const hintTitle = n === 0 && hint ? (landOnly ? "Tap the land to plant" : touch ? "Tap the sky, then the land" : "Move over the sky and the land") : null;
  const hintSub = hintTitle && touch ? (landOnly ? "Find all 27 plants of a food forest" : "The sky calls an airship, the land grows a plant") : null;

  return (
    <>
      <LivingGround painting={painting} garden={garden} onFound={onFound} onShip={onShip} onVillage={onVillage} onPickHut={setHutPick} onFungus={onFungus} apiRef={api} />
      {/* the chip comes first, so Tab moves from it straight into the open panel */}
      <div ref={guideRef} className={`lg-guide${atTop && !open ? " is-top" : ""}${aside && !open ? " is-aside" : ""}`} data-no-sprout>
        {showBuildChip && view === "normal" && !open && (
          <button
            type="button"
            className="lg-chip lg-build-chip"
            onClick={buildNow}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 11 12 4l9 7" />
              <path d="M5 10v10h14V10" />
              <path d="M10 20v-5h4v5" />
            </svg>
            <span>Build</span>
          </button>
        )}
        <button
          ref={chipRef}
          type="button"
          className={`lg-chip ${n === 0 ? "is-empty" : ""} ${n === 0 && hint ? "is-hint" : ""} ${tucked && !open ? "is-tucked" : ""}`}
          aria-expanded={open}
          aria-controls="lg-panel"
          aria-label={`${hintTitle ? `${hintTitle}${hintSub ? `. ${hintSub}` : ""}. ` : ""}Food forest, ${n} of 27`}
          onClick={() => (view !== "normal" ? backToTrail() : setOpen((o) => !o))}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
            <path d="M12 21v-9" />
            <path d="M12 12c0-4 3-6.5 7-6.5 0 4-3 6.5-7 6.5Z" />
            <path d="M12 14.5c0-3-2.4-5-5.5-5 0 3 2.4 5 5.5 5Z" />
            <path d="M7 21h10" />
          </svg>
          <span className="lg-chip-t">
            {hintTitle ?? "Food forest"}
            {/* phones: a first-timer reads what a tap does, not only where to tap (a wider screen keeps the one line) */}
            {hintSub && <span className="lg-chip-sub">{hintSub}</span>}
          </span>
          <span className="lg-chip-n">
            {n}
            <span aria-hidden="true">/</span>
            <span className="sr-only"> of </span>27
          </span>
        </button>
        {open && (
          <div id="lg-panel" className="lg-panel" role="region" aria-label="Your food forest">
            <p className="mpe-mono text-[0.75rem] mb-1" style={{ color: "#4b6b3a" }}>
              Field guide · {layerCount} of 9 layers
            </p>
            <p className="mpe-display text-[1.45rem] leading-tight">Your food forest</p>
            <p className="text-[0.88rem] leading-snug mt-1.5 mb-3" style={{ color: "rgba(36,38,29,.8)" }}>
              A food forest grows in nine layers, from tall trees down to the fungi. Find all 27 plants.
            </p>
            {allGardens > 0 && (
              <p className="text-[0.84rem] leading-snug mb-3" style={{ color: "rgba(36,38,29,.8)" }}>
                Every painted page is its own garden, and this guide counts them all as one forest:{" "}
                {plural(allPlants, "plant", "plants")}, {plural(allBuildings, "building", "buildings")}
                {allNets ? ` and ${plural(allNets, "network", "networks")}` : ""} in {plural(allGardens, "garden", "gardens")}.
              </p>
            )}
            {trail && trail.plants > 0 && (
              <p className="lg-trail text-[0.84rem] leading-snug mb-3">
                The faint plants are other travelers'. {trail.travelers > 1 ? `${trail.travelers.toLocaleString("en-US")} travelers have` : "Travelers have"} planted{" "}
                {trail.plants.toLocaleString("en-US")} across the site so far.
              </p>
            )}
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
            <div className="lg-sky-row">
              <span className="lg-layer-name">Underground · {fungi.length} of 3 networks</span>
              <span className="lg-ships">
                {FUNGI.map((f) => (
                  <span key={f.id} className={fungi.includes(f.id) ? "lg-slot is-found" : "lg-slot"} title={fungi.includes(f.id) ? f.name : "not found yet"}>
                    {fungi.includes(f.id) ? f.name : <><span aria-hidden="true">?</span><span className="sr-only">not found yet</span></>}
                  </span>
                ))}
              </span>
              <span className="text-[0.8rem] leading-snug" style={{ color: "rgba(36,38,29,.75)" }}>
                {fungi.length >= 3 ? "All three. Keep linking spots in the soil, and the networks pulse as you scroll." : `${touch ? "Tap" : "Click"} two spots in the soil at the bottom of the page, and a network grows between them.`}
              </span>
            </div>
            <div className="lg-sky-row">
              <span className="lg-layer-name">Village · {plural(allBuildings, "building", "buildings")}</span>
              <span className="text-[0.8rem] leading-snug" style={{ color: "rgba(36,38,29,.75)" }}>
                {village ? "Your village is growing. See your forest to add more." : "See your forest, then build a village on the open land."}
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
              <button ref={seeBtn} type="button" className="lg-btn" onClick={seeForest}>
                See my forest
              </button>
              <button type="button" className="lg-btn" onClick={buildNow}>
                Build a village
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
                hidden={LITE || !canForestSound()}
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
                disabled={n === 0 && village === 0 && nets === 0}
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
      {view === "see" && (
        <div ref={seeBar} className="lg-see" role="region" aria-label="Your forest" data-no-sprout>
          <p className="lg-see-t">{seeHere ? "Here's what you grew, right where you are." : "Nothing grown right here yet. This land is open."}</p>
          <p className="lg-see-s">{touch ? "Tap" : "Click"} anywhere to bring the cards back.</p>
          <div className="lg-see-btns">
            <button ref={buildBtn} type="button" className="lg-btn lg-btn-ink" onClick={startBuild}>
              Build here
            </button>
            <button type="button" className="lg-btn" onClick={backToTrail}>
              Back to the trail
            </button>
          </div>
        </div>
      )}
      {view === "build" && (
        <div className="lg-build" role="region" aria-labelledby="lg-build-title" data-no-sprout>
          <div className="lg-build-head">
            <div className="min-w-0">
              <p className="lg-layer-name" style={{ color: "#4b6b3a" }}>
                Village builder · {allBuildings > village ? `${village} here, ${allBuildings} in all` : plural(village, "building", "buildings")}
              </p>
              <p id="lg-build-title" className="mpe-display lg-build-title">
                Build the village with me
              </p>
            </div>
            <div className="lg-build-actions">
              <button type="button" className="lg-btn" onClick={placeForMe} disabled={!pick}>
                Place it for me
              </button>
              <button type="button" className="lg-btn" onClick={selectNext} disabled={!village}>
                Select a building
              </button>
              <button type="button" className="lg-btn" onClick={undo} disabled={!village}>
                Undo
              </button>
              <button type="button" className="lg-btn lg-btn-ink" onClick={backToTrail}>
                Done
              </button>
            </div>
          </div>
          <div ref={tilesRef} className="lg-tiles" role="group" aria-label="Buildings">
            {BUILDINGS.map((b) => {
              const [rx, ry, rw, rh] = b.rect;
              const sc = Math.min(58 / rw, 44 / rh);
              return (
                <button key={b.id} type="button" className="lg-tile" aria-pressed={pick === b.id} onClick={() => choose(b.id)}>
                  <span
                    className="lg-tile-art"
                    aria-hidden="true"
                    style={{
                      width: rw * sc,
                      height: rh * sc,
                      backgroundImage: `url(${VILLAGE_SHEET.src})`,
                      backgroundSize: `${VILLAGE_SHEET.w * sc}px ${VILLAGE_SHEET.h * sc}px`,
                      backgroundPosition: `${-rx * sc}px ${-ry * sc}px`,
                    }}
                  />
                  <span className="lg-tile-name">{b.name}</span>
                </button>
              );
            })}
          </div>
          <p className="lg-build-msg" role="status" aria-live="polite">
            {buildMsg}
          </p>
        </div>
      )}
      {view === "build" && hutPick && (
        <div
          className={`lg-hut-pop${hutPick.top < 240 ? " is-below" : ""}`}
          role="group"
          aria-label={hutPick.b.name}
          data-no-sprout
          // above the building, or below its base when it sits near the header
          style={{ left: Math.max(130, Math.min(window.innerWidth - 130, hutPick.x)), top: hutPick.top < 240 ? hutPick.base + 10 : hutPick.top - 6 }}
        >
          <p className="lg-hut-name">{hutPick.b.name}</p>
          <p className="lg-hut-note">{hutPick.b.note}</p>
          <div className="lg-see-btns">
            <button ref={removeBtn} type="button" className="lg-btn lg-btn-ink" onClick={() => api.current?.removeBuilding(hutPick.key)}>
              Remove
            </button>
            <button
              type="button"
              className="lg-btn"
              onClick={() => {
                api.current?.closeHut();
                setHutPick(null);
              }}
            >
              Keep it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
