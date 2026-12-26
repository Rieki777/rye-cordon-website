/*
 * The living ground. Move across the open land of the painting (or tap it on
 * a phone) and a food forest springs up: 27 watercolor plants, three for each
 * of the nine layers. Each one lands with a seed-of-life ripple, sends
 * mycelium threads underground to its nearest neighbors, and those threads
 * carry pulses of light. The pointer itself is a spore: nearby plants and
 * sleeping spores in the soil reach threads toward it.
 *
 * Every tap on the open painting gets an answer: meadow grows a plant, sky
 * calls an airship, soil wakes a spore, water rings, and everything else
 * (towers, trees, rock) warms for a moment.
 *
 * Speed: one fixed 2D canvas behind the cards, sprites from one lazy-loaded
 * atlas, and the loop only runs while something on screen is moving. Idle =
 * zero work, and it moves by elapsed time, so 60 and 120 Hz look the same.
 * Plants live in the painting's own coordinates, so they travel with it.
 * Reduced motion: plants appear without the bounce, no drifting motes.
 * Rye's voice in any copy. No em-dashes.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { canAvif } from "./avif";
import { BUILDINGS, LAYERS, PLANTS, PLANT_SHEET, SHIPS, VILLAGE_SHEET, paint, onPaint, type Building, type Plant, type Ship } from "./forest";
import { loadZones, nearestOf, settle, zoneOf, type Zone } from "./zones";
import { SHAPES, nearness, type PaintingId } from "./world";
import { CLEARED_KEY, FOREST_KEY, bareGardens, clearForest, forestKey, forestSummary, forestTally, keeps, loadForest, saveForest, type SavedNet } from "./forestStore";
import { FILM_COUNT, filmsSeen } from "./VideoZeppelin";
import { canForestSound, forestSoundOn, keepForestSound, netNotes, plantNote, setForestLayers, setForestSound } from "./forestSound";
import { LITE } from "@/lib/lite";
import { FUNGI, buildNet, drawNets, drawSpore, netBusy, type Fungus, type Net } from "./mycelium";
import "@/styles/living.css";

type Live = {
  id: number;
  p: Plant;
  u: number; // x / painting width
  v: number; // y / painting height (the soil point)
  /** where it was planted, when this window is too narrow to show that spot */
  was?: [number, number];
  size: number;
  flip: boolean;
  born: number;
  dying: number;
  sway: number;
  swayV: number;
  label: boolean;
  /** how far open land reaches to the left and right of its name: the land is behind the cards, and so is what is written on it */
  room?: [number, number];
};
type Hut = { key: number; b: Building; u: number; v: number; /** as with a plant */ was?: [number, number]; size: number; born: number; dying: number; label: boolean; /** when a light goes on inside */ lit?: number };
/** x = center, top = top of the sprite, base = the soil point, all on screen */
export type HutPick = { key: number; b: Building; x: number; top: number; base: number };
/** land = which of its points lie on meadow or soil: it dips out of sight under water and stone */
type Hypha = { a: Live; b: Live; pts: Array<[number, number]>; land: boolean[]; born: number; pulses: number[]; path?: Path2D; size?: number };
/** y is measured down the painting, so a speck stays over its ground while the page scrolls */
type Mote = { x: number; y: number; vx: number; vy: number; born: number; life: number; kind: 0 | 1; r: number };
type Ripple = { u: number; v: number; born: number; s: number };
/** the first of two taps in the soil, waiting for the second */
type Spore = { u: number; v: number; born: number };
/** the answer to a tap where nothing grows: rings on water, a warm glow on the rest */
type Glint = { u: number; v: number; born: number; ring: boolean };
type Airship = { el: HTMLDivElement; art: HTMLDivElement; tag: HTMLSpanElement; ship: Ship; born: number };
/** where on screen something was planted */
type Spot = { x: number; y: number };
type Fly = { u: number; v: number; stops: Live[]; i: number; leg: number; rest: number; born: number; hue: 0 | 1; fu: number; fv: number; gone: boolean };
const FLOWERS = new Set(["hibiscus", "comfrey", "tulsi", "nasturtium", "passionfruit", "lotus", "clover", "strawberry", "polebean", "coffee"]);

// where the land lies on the three tall paintings, if their mask never comes: the top is sky, then
// the sunset sea between two green hillsides. (The shorter ones have no such lines: there nothing grows without a mask)
const SKY = 0.17;
const isGround = (u: number, v: number, narrow = false) => v > (narrow ? 0.235 : 0.255) || (!narrow && v > SKY && (u < 0.2 || u > 0.8));
const CONTROLS = "a,button,input,textarea,select,label,summary,[role=button],[role=slider],[contenteditable]";
const SKIP =
  "a,button,input,textarea,select,label,summary,[role=button],[role=slider],[role=dialog],[contenteditable],p,h1,h2,h3,h4,h5,h6,li,dt,dd,blockquote,img,video,figure,iframe,svg,canvas,table,.ex-card,.mpe-card,header,nav,footer,[data-no-sprout],.zep-screen";

/*
 * A card, a panel or anything else with its own paper over the painting hides
 * the land under it, so a tap there is never a planting and the chip never
 * rests there. Every page names its cards differently, so this reads the
 * paint, not the class. Cached per element: hovering asks on every move.
 */
let paper = new WeakMap<Element, boolean>();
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

/** hold still: the device asks for less motion, or the visitor turned it off in the field guide */
const STILL = "mpe-still";
const calm = () => document.documentElement.classList.contains("lg-still") || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** open painting under this point: no card, no control, and clear of the site bar */
const isOpen = (target: EventTarget | null, y: number): target is Element =>
  y > 70 && target instanceof Element && !target.closest(SKIP) && !onPaper(target);

/** did the painting move? the page scrolled, or a page's own scroller did (Media's, marked data-journey); a row of tiles doesn't count */
const movesLand = (e: Event) => e.target === document || (e.target instanceof Element && e.target.matches("[data-journey]"));

export type ForestApi = {
  plantSomewhere: () => boolean;
  launchSomewhere: () => boolean;
  /** is there a real stretch of open painted sky on screen right now? */
  skyOpen: () => boolean;
  /** is there a real stretch of open meadow on screen right now? */
  landOpen: () => boolean;
  clear: () => void;
  setHover: (on: boolean) => void;
  /** low = the news stands at the bottom of the screen, clear of a last plant near the top */
  celebrate: (low: boolean) => void;
  /** see = the cards step aside and taps don't plant; build = taps place buildings */
  setMode: (m: ForestMode) => void;
  /** the building a tap will place, or null */
  pickBuilding: (id: string | null) => void;
  undoBuilding: () => void;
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
export type FungusNews = { ids: string[]; latest: Fungus | null; isNew: boolean; /** where the soil was touched */ at?: Spot; did: "spore" | "grown" | "restored" | "cleared" | "same-spot" };
/** canUndo = something was placed or removed that Undo can still turn back */
export type VillageNews = { n: number; b: Building | null; canUndo: boolean; /** which of the ten kinds stand here */ kinds: string[]; did: "full" | "placed" | "removed" | "restored" | "cleared" | "miss-pick" | "miss-land" | "no-undo" };

/** the whole list in a new order, to take from the end: what you haven't found yet comes first */
const mixed = <T extends { id: string }>(list: readonly T[], found: Set<string>): T[] => {
  const all = list.slice();
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  return [...all.filter((x) => found.has(x.id)), ...all.filter((x) => !found.has(x.id))];
};

/** every layer alive, or all 27: how long the cards stay away and the news stands */
const NEWS_MS = 5200;
/** how long a light stays on in a house, the moment all ten kinds stand */
const LIT_MS = 1500;

/** once a visit, one of the faint plants says whose it is */
let metOthers = false;

const backOut = (t: number) => {
  const c = 1.9;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
};
const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);

export default function LivingGround({
  onFound,
  onShip,
  onGreet,
  onFull,
  onVillage,
  onPickHut,
  onFungus,
  apiRef,
  painting = "coastal",
  garden = "home",
}: {
  /** `at` = where on screen it was planted */
  onFound: (ids: string[], latest: Plant | null, isNew: boolean, quiet?: boolean, at?: Spot) => void;
  onShip: (ids: string[], latest: Ship | null, isNew: boolean, quiet?: boolean) => void;
  /** a floating airship was touched */
  onGreet: (ship: Ship) => void;
  /** this garden holds more than the screen draws: said once */
  onFull: () => void;
  onVillage: (news: VillageNews) => void;
  onPickHut: (pick: HutPick | null) => void;
  /** the mycelium: a spore waiting, a network grown */
  onFungus?: (news: FungusNews) => void;
  apiRef: React.MutableRefObject<ForestApi | null>;
  /** which scroll painting is behind the page; its zone mask says what a tap does */
  painting?: PaintingId;
  /** which page's garden this is: where it's saved, and whose trail it draws */
  garden?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const skyRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const shipRef = useRef(onShip);
  shipRef.current = onShip;
  const greetRef = useRef(onGreet);
  greetRef.current = onGreet;
  const fullRef = useRef(onFull);
  fullRef.current = onFull;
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
    let reduce = calm();
    const onCalm = () => (reduce = calm());
    window.addEventListener("motion:change", onCalm);

    let W = 0; // the screen you see and touch
    let H = 0;
    let tall = 0; // the canvas: as tall as the screen ever gets
    let dpr = 1;
    let k = 1; // plant scale for this screen
    let raf = 0;
    let seq = 0;
    let hover = true; // plant as a mouse or a pen moves; a finger never does (onMove)
    try {
      if (localStorage.getItem("mpe-forest-hover") === "off") hover = false;
    } catch {
      /* storage blocked */
    }

    let alive = true; // until this garden is left
    const plants: Live[] = [];
    const hyphae: Hypha[] = [];
    const motes: Mote[] = [];
    const ripples: Ripple[] = [];
    const glints: Glint[] = [];
    let answers = 0; // taps answered without planting or launching, for the tap map
    const flies: Fly[] = [];
    const found = new Set<string>();
    let bag: Plant[] = [];
    const ptr = { x: -1e4, y: -1e4, vx: 0, last: 0, over: false, down: false, sx: -1e4, sy: -1e4, st: 0, stopping: false };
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
    let spore: Spore | null = null;
    const SPORE_WAIT = 20000;

    const shape = SHAPES[painting];
    const scroll = !shape.near; // the three full scrolls
    // sleeping spores in the soil: they only show near the pointer
    const spores: Array<[number, number]> = [];
    while (spores.length < 70) {
      const u = Math.random();
      const v = SKY + Math.random() * (0.98 - SKY);
      if (!scroll || isGround(u, v)) spores.push([u, v]);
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
          // Planted when this page still had another painting: they stand on its open ground too, never on a roof or in a river
          if (!scroll) {
            const stand: Array<[number, number]> = [];
            others = others.flatMap((o) => {
              const at = settle(painting, o.u, o.v, [0.01, 0.99], true, stand);
              if (at) stand.push(at);
              return at ? [{ ...o, u: at[0], v: at[1] }] : [];
            });
          }
          // a phone's meadow is small: the newest 40 on it (they come last), none standing in another
          if (W < 760) {
            const kept: typeof others = [];
            for (const o of others.reverse()) if (kept.length < 40 && sx(o.u) > 8 && sx(o.u) < W - 8 && !kept.some((q) => Math.hypot((q.u - o.u) * pw(), (q.v - o.v) * ph()) < 26)) kept.push(o);
            others = kept;
          }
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
      // the names on the land are written in the site's own hands: a canvas doesn't wait for a font
      for (const hand of ["600 22px Caveat", '500 12px "IBM Plex Mono"']) void document.fonts?.load(hand).catch(() => {});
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
      const sheet = small ? "/images/plants/food-forest-v3-sm" : "/images/plants/food-forest-v3";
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
      const mine = villageImg;
      mine.onerror = () => {
        if (mine.src.endsWith(".avif")) mine.src = `${VILLAGE_SHEET.src}.webp`;
      };
      void canAvif().then((ok) => {
        mine.src = `${VILLAGE_SHEET.src}.${ok ? "avif" : "webp"}`;
      });
    };

    // ---------- memory: the land is kept between visits ----------
    let saveT = 0;
    // saved plants this screen doesn't draw (a phone draws fewer): kept, and written back
    let held: Array<{ id: string; u: number; v: number; s: number; f: boolean }> = [];
    // and networks with no soil near enough on this painting: not drawn, never thrown away
    let heldNets: SavedNet[] = [];
    let full = false; // some plants are resting, because this screen draws only so many
    let toldFull = false;
    const r5 = (n: number) => Math.round(n * 1e5) / 1e5;
    // (what a narrow window only brought into sight is saved where it was planted)
    const asSaved = (q: Live) => ({ id: q.p.id, u: r5(q.was?.[0] ?? q.u), v: r5(q.was?.[1] ?? q.v), s: r5(q.size), f: q.flip });
    const writeSave = () => {
      saveT = 0;
      // never write over the saved land before it has come back
      if (!restored) {
        saveT = window.setTimeout(writeSave, 300);
        return;
      }
      saveForest({
        v: 1,
        plants: [...held, ...plants.filter((q) => !q.dying).map(asSaved)].slice(-200),
        found: Array.from(found),
        ships: Array.from(shipsFound),
        village: village.filter((h) => !h.dying).map((h) => ({ id: h.b.id, u: r5(h.was?.[0] ?? h.u), v: r5(h.was?.[1] ?? h.v), s: r5(h.size) })),
        nets: [
          ...heldNets,
          ...nets
            .filter((n) => !n.dying)
            .map((n) => ({ k: n.f.id, a: [r5(n.a[0]), r5(n.a[1])] as [number, number], b: [r5(n.b[0]), r5(n.b[1])] as [number, number], s: n.seed })),
        ],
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
    const toWorld = (x: number, y: number): [number, number] => [(x + paint.left) / pw(), (y + paint.offset) / ph()];
    const sx = (u: number) => u * pw() - paint.left;
    const sy = (v: number) => v * ph() - paint.offset;

    // what a point on the painting is: its zone mask, or the old lines if the mask never comes
    // (nothing grows until the mask is here, or has failed to come: a guess would plant trees on the palace)
    let mapped = false;
    const zonesReady = Promise.race([loadZones(painting), new Promise<void>((done) => window.setTimeout(done, 12000))]).then(() => {
      mapped = true;
    });
    const zoneAtWorld = (u: number, v: number): Zone => {
      const z = zoneOf(painting, u, v);
      if (z) return z;
      if (!mapped || !scroll) return "blocked";
      if (v > 0.7) return "soil";
      return isGround(u, v, W < 760) ? "meadow" : v < shape.sky ? "sky" : "blocked";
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
        return isLand(t, x, y) ? "plant" : isSky(t, x, y) && !greets(x, y) ? "ship" : "none";
      },
      stats: () => ({ plants: plants.length + held.length, ships: launches, nets: nets.filter((n) => !n.dying).length, spore: !!spore, answers }),
      open: (x: number, y: number) => isOpen(document.elementFromPoint(x, y), y),
      busy: () => raf !== 0,
      soil: (x: number, y: number) => isSoil(document.elementFromPoint(x, y), x, y),
    };

    const resize = () => {
      // The drawing takes its size from the canvas's own box (living.css), so the two can't disagree. The box is as
      // tall as the screen ever gets: a phone's address bar comes and goes over it, and nothing is stretched, cut
      // off at the bottom or made again.
      const sharp = Math.min(window.devicePixelRatio || 1, 1.5);
      const { clientWidth: w, clientHeight: h } = canvas;
      if (w && h && (w !== W || h !== tall || sharp !== dpr)) {
        W = w;
        tall = h;
        dpr = sharp;
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      H = window.innerHeight;
      paper = new WeakMap(); // a card can lose or gain its paper at another width
      k = Math.max(0.62, Math.min(1, W / 1440));
      kick();
    };

    // plants grow only on open meadow: never in the sky, the water or the roots
    // (the zone is a lookup and the page is not, so the zone is asked first)
    const isLand = (target: EventTarget | null, x: number, y: number) => zoneAt(x, y) === "meadow" && isOpen(target, y);

    // the soil under the meadows: two taps here grow a network between them
    const isSoil = (target: EventTarget | null, x: number, y: number) => zoneAt(x, y) === "soil" && isOpen(target, y);
    const soilWorld = (u: number, v: number) => {
      const z = zoneAtWorld(u, v);
      return z === "soil" || z === "water";
    };
    // Straight up from a spore: where the soil ends, if grass is what grows there. (The map calls a strip along that
    // edge neither the one nor the other.)
    const grassOver = ([u, v]: [number, number]): [number, number] | null => {
      let edge = 0;
      for (let y = v; y > v - 0.3 && (!edge || y > edge - 0.036); y -= 0.002) {
        const z = zoneAtWorld(u, y);
        if (z !== "soil" && z !== "water") edge ||= y;
        if (z === "meadow") return [u, edge - 0.013];
        if (z === "sky") break;
      }
      return null;
    };
    const grow = (f: Fungus, a: [number, number], b: [number, number], seed: number, born: number) => {
      const net = buildNet(f, a, b, seed, pw(), ph(), soilWorld, born);
      net.fruit = grassOver(b) ?? grassOver(a);
      return net;
    };
    let fungusBag: Fungus[] = [];
    // while a spore waits for its partner, the sign that says how it's done makes room for it
    const setSpore = (s: Spore | null) => {
      spore = s;
      document.documentElement.classList.toggle("lg-spored", !!s);
    };
    const soilTap = (x: number, y: number) => {
      const now = performance.now();
      answers++;
      const [u, v] = toWorld(x, y);
      if (!spore || now - spore.born > SPORE_WAIT) {
        setSpore({ u, v, born: now });
        fungusRef.current?.({ ids: Array.from(fungiFound), latest: null, isNew: false, did: "spore", at: { x, y } });
        if (e_touch) navigator.vibrate?.(6);
        kick();
        return;
      }
      if (Math.hypot(sx(spore.u) - x, sy(spore.v) - y) < 28) {
        fungusRef.current?.({ ids: Array.from(fungiFound), latest: null, isNew: false, did: "same-spot", at: { x, y } });
        return;
      }
      if (!fungusBag.length) fungusBag = mixed(FUNGI, fungiFound);
      const f = fungusBag.pop()!;
      const seed = Math.floor(Math.random() * 4294967295);
      const net = grow(f, [spore.u, spore.v], [u, v], seed, now);
      if (!reduce) net.pulses.push(now + 2200);
      netNotes(f.id);
      nets.push(net);
      setSpore(null);
      const alive = nets.filter((n) => !n.dying);
      if (alive.length > 24) alive.slice(0, alive.length - 24).forEach((n) => (n.dying = now));
      const isNew = !fungiFound.has(f.id);
      fungiFound.add(f.id);
      if (e_touch) navigator.vibrate?.(10);
      persist();
      document.documentElement.classList.add("lg-netted");
      fungusRef.current?.({ ids: Array.from(fungiFound), latest: f, isNew, did: "grown", at: { x, y } });
      kick();
    };

    // water, a tower, a tree, a rock: nothing grows there, but the land still answers
    const answer = (target: EventTarget | null, x: number, y: number) => {
      if (!isOpen(target, y)) return;
      const now = performance.now();
      const [u, v] = toWorld(x, y);
      const ring = zoneAt(x, y) === "water";
      answers++;
      if (glints.length > 7) glints.shift();
      glints.push({ u, v, born: now, ring });
      if (!ring && !reduce) {
        for (let i = 0; i < 6; i++) {
          motes.push({
            x: x + (Math.random() - 0.5) * 26,
            y: y - Math.random() * 12 + paint.offset,
            vx: (Math.random() - 0.5) * 0.5,
            vy: -0.35 - Math.random() * 0.6,
            born: now + Math.random() * 180,
            life: 900 + Math.random() * 500,
            kind: 1,
            r: 0.9 + Math.random() * 0.9,
          });
        }
      }
      if (e_touch) navigator.vibrate?.(6);
      kick();
    };

    // ---------- the sky fleet (DOM + CSS, so floating costs no JS) ----------
    const sky = skyRef.current!;
    const track = trackRef.current!;
    const fleet: Airship[] = [];
    const shipsFound = new Set<string>();
    let shipBag: Ship[] = [];
    let lastShip = 0;
    let shipTravel = 0;
    let skyArmed = false;
    // wherever the painted sky shows, at any depth of the page
    const isSky = (target: EventTarget | null, x: number, y: number) => zoneAt(x, y) === "sky" && isOpen(target, y);
    const armSky = () => {
      if (skyArmed) return;
      skyArmed = true;
      // warm the cache with the file the CSS will draw: the AVIF where this browser can read one, else the WebP
      void canAvif().then((ok) => {
        const img = new Image();
        img.src = `/images/plants/airships-2.${ok ? "avif" : "webp"}`;
      });
    };
    // an airship keeps its place on the painting, whatever size the painting is now (a phone turned on its side)
    const moor = (el: HTMLElement) => {
      el.style.left = `${(Number(el.dataset.u) * pw()).toFixed(1)}px`;
      el.style.top = `${(Number(el.dataset.v) * ph()).toFixed(1)}px`;
    };
    let launches = 0;
    const launch = (x0: number, y0: number, chosen?: Ship, quiet = false) => {
      if (LITE) return; // light mode: the sky rests
      launches++;
      armSky();
      let x = x0;
      let y = y0;
      const now = performance.now();
      if (!shipBag.length) shipBag = mixed(SHIPS, shipsFound);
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
      x = Math.max(w * 0.5 + 8, Math.min(W - w * 0.5 - 8, x));
      const [u, v] = toWorld(x, y);
      const scale = h / rh;
      const el = document.createElement("div");
      el.className = "lg-ship";
      el.dataset.u = String(u);
      el.dataset.v = String(v);
      moor(el);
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
      const half = s0.name.length * 5.5 + 18;
      if (x - half < 8) tag.style.marginLeft = `${(8 - (x - half)).toFixed(0)}px`;
      else if (x + half > W - 8) tag.style.marginLeft = `${(W - 8 - (x + half)).toFixed(0)}px`;
      el.append(art, tag);
      // only the newest airship wears its name, so names never pile up
      for (const f of fleet) f.el.classList.add("is-quiet");
      // the sky asks which sheet this browser reads before it draws one, so it only ever fetches one
      void canAvif().then(() => alive && track.appendChild(el));
      fleet.push({ el, art, tag, ship: s0, born: now });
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
    // the airship under this point, if one floats there (newest on top)
    const shipAt = (x: number, y: number) => {
      for (let i = fleet.length - 1; i >= 0; i--) {
        const r = fleet[i].art.getBoundingClientRect();
        // the hull, not the corners of its box
        const dx = (x - (r.left + r.width / 2)) / (r.width / 2 || 1);
        const dy = (y - (r.top + r.height / 2)) / (r.height / 2 || 1);
        if (dx * dx + dy * dy <= 0.66) return fleet[i];
      }
      return null;
    };
    // The one touched last. Touch it again and the sky sends another, so a phone's small sky never runs out of room
    let greeted: Airship | null = null;
    const greets = (x: number, y: number) => {
      const f = shipAt(x, y);
      return f === greeted ? null : f;
    };
    // touch an airship and it says its name again, with a dip of the bow
    const greet = (f: Airship) => {
      answers++;
      for (const o of fleet) o.el.classList.toggle("is-quiet", o !== f);
      f.tag.style.animation = "none";
      void f.tag.offsetWidth; // so the name's fade starts over
      f.tag.style.animation = "";
      if (!reduce) {
        f.art.animate?.(
          [
            { translate: "-50% -50%", rotate: "0deg", easing: "ease-out" },
            { translate: "-50% calc(-50% + 14px)", rotate: "5deg", offset: 0.35, easing: "ease-in-out" },
            { translate: "-50% calc(-50% - 4px)", rotate: "-2deg", offset: 0.72, easing: "ease-in-out" },
            { translate: "-50% -50%", rotate: "0deg" },
          ],
          { duration: 1100 },
        );
      }
      if (e_touch) navigator.vibrate?.(6);
      greetRef.current(f.ship);
    };
    // an airship that comes on its own arrives where all of it shows, its name too: never half behind a card
    // (fractions of the screen, the wide sky on the right first; 0 = right under the site bar, for a tablet held upright)
    const skySpots = [[0.8, 0.24], [0.2, 0.18], [0.92, 0.42], [0.66, 0.2], [0.92, 0.7], [0.08, 0.34], [0.5, 0.16], [0.78, 0], [0.22, 0], [0.5, 0], [0.92, 0.88], [0.6, 0.94], [0.08, 0.8]];
    const roomFor = (ship: Ship, [u, v]: number[]): Spot | null => {
      const h = ship.h * k * 1.08;
      const half = Math.max(((ship.rect[2] / ship.rect[3]) * h) / 2, ship.name.length * 5.5 + 10) + 8;
      const x = Math.max(half, Math.min(W - half, W * u));
      const y = Math.max(92 + h / 2, H * v);
      return isSky(document.elementFromPoint(x, y), x, y) && openBox(sky, x - half, y - h / 2, x + half, y + h / 2 + 36) ? { x, y } : null;
    };
    const skyTap = (x: number, y: number) => {
      const f = greets(x, y);
      if (f) greet(f);
      else launch(x, y);
      greeted = f;
    };
    const placeSky = () => {
      track.style.transform = `translate3d(${-paint.left}px, ${(-paint.offset).toFixed(1)}px, 0)`;
      // the fleet rests once the sky has scrolled away
      sky.classList.toggle("is-away", paint.offset > ph() * shape.sky + 60);
    };

    // ---------- planting ----------
    const nextPlant = () => {
      if (!bag.length) bag = mixed(PLANTS, found);
      return bag.pop()!;
    };

    // the open land to the left and right of a name written at x, y (as far as the longest name needs)
    const roomAt = (x: number, y: number): [number, number] => {
      const reach = (dir: number) => {
        let d = 0;
        while (d < 150 && isOpen(document.elementFromPoint(x + dir * (d + 10), y), y)) d += 10;
        return dir * d;
      };
      return [reach(-1), reach(1)];
    };

    // the faint plants are other travelers'. The first time you plant with one in sight, the nearest says so
    let other: { o: (typeof others)[number]; born: number } | null = null;
    const meetOther = (mine: Live, now: number) => {
      const x = sx(mine.u);
      const y = sy(mine.v);
      const name = y - mine.p.h * mine.size * mine.p.ground;
      const near = others
        .map((o) => ({ o, x: sx(o.u), y: sy(o.v), name: sy(o.v) - o.p.h * k * 0.5 * nearness(painting, o.v) * o.p.ground }))
        // on screen, with open land where its name will stand, and clear of the name that has just come up
        .filter((q) => q.name > 130 && q.y < H - 30 && zoneAt(q.x, q.y) === "meadow" && (Math.abs(q.x - x) > 150 || Math.abs(q.name - name) > 50))
        .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))
        .find((q) => [q.name - 34, q.name - 6, q.y].every((at) => [-72, 0, 72].every((dx) => isOpen(document.elementFromPoint(q.x + dx, at), at))));
      if (!near) return;
      metOthers = true;
      other = { o: near.o, born: now + 1500 };
    };

    /** false when most of the way is water or stone: there the thread finds another neighbor */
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
      const land = pts.map(([u, v]) => {
        const z = zoneAtWorld(u, v);
        return z === "meadow" || z === "soil";
      });
      if (land.filter(Boolean).length < land.length * 0.55) return false;
      hyphae.push({ a, b, pts, land, born: now, pulses: reduce || settled ? [] : [now + 500] });
      return true;
    };
    /** thread q to its two nearest neighbors in reach */
    const thread = (q: Live, among: Live[], now: number, settled = false) => {
      const x = sx(q.u);
      const y = sy(q.v);
      const near = among
        .filter((o) => !o.dying && o !== q)
        .map((o) => ({ o, d: Math.hypot(sx(o.u) - x, sy(o.v) - y) }))
        .filter((o) => o.d < 430 * k && o.d > 8)
        .sort((m, n) => m.d - n.d);
      let grown = 0;
      for (let i = 0; i < near.length && i < 5 && grown < 2; i++) if (growHypha(near[i].o, q, now, settled)) grown++;
    };

    let e_touch = false;
    /** meant = planted by a tap, a click or the button, and not by a mouse on its way somewhere */
    const spawn = (x: number, y: number, meant = true) => {
      const now = performance.now();
      const p = nextPlant();
      const [u, v] = toWorld(x, y);
      const live: Live = {
        id: ++seq,
        p,
        u,
        v,
        size: k * (0.9 + Math.random() * 0.22) * nearness(painting, v),
        flip: Math.random() < 0.5,
        born: now,
        dying: 0,
        sway: 0,
        swayV: 0,
        label: true,
      };
      // only the newest two plants wear a label
      let labels = 0;
      const topOf = (q: Live) => sy(q.v) - q.p.h * q.size * q.p.ground;
      for (let i = plants.length - 1; i >= 0; i--) {
        const q = plants[i];
        // and not where the new name would print over the older one
        if (q.label && (++labels >= 2 || (Math.abs(sx(q.u) - x) < 116 && Math.abs(topOf(q) - topOf(live)) < 42))) q.label = false;
      }
      live.room = roomAt(x, topOf(live) - 12);
      plants.push(live);
      thread(live, plants, now);
      ripples.push({ u, v, born: now, s: live.size });
      if (!reduce) {
        for (let i = 0; i < 9; i++) {
          const a = -Math.PI * (0.15 + Math.random() * 0.7);
          const sp = 0.9 + Math.random() * 2.2;
          motes.push({ x, y: y + paint.offset, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, born: now, life: 700 + Math.random() * 300, kind: 0, r: 1 + Math.random() * 1.6 });
        }
        for (let i = 0; i < 6; i++) {
          motes.push({
            x: x + (Math.random() - 0.5) * 30 * k,
            y: y - Math.random() * 40 * k + paint.offset,
            vx: (Math.random() - 0.5) * 0.4,
            vy: -0.3 - Math.random() * 0.6,
            born: now + Math.random() * 300,
            life: 1400 + Math.random() * 900,
            kind: 1,
            r: 1.2 + Math.random() * 1.4,
          });
        }
      }
      // keep the land breathing: past what this screen can draw, the oldest plants rest under the soil
      // (still saved, and a wider screen draws them)
      const cap = W < 760 ? 34 : 72;
      const alive = plants.filter((q) => !q.dying);
      for (const q of alive.slice(0, Math.max(0, alive.length - cap))) {
        q.dying = now;
        held.push(asSaved(q));
        full = true;
      }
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
      plantNote(p.layer);
      foundRef.current(Array.from(found), p, isNew, false, { x, y });
      // said once, to a hand that planted on purpose, and never over the news of a whole forest
      if (full && !toldFull && meant && !document.documentElement.classList.contains("lg-lookout")) {
        toldFull = true;
        fullRef.current();
      }
      if (meant && !metOthers && others.length) meetOther(live, now);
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
    // the cards are out of the way while you build, so the land under them is open to build on
    const landAt = (x: number, y: number) => isLand(document.elementFromPoint(x, y), x, y);
    const pickHut = (h: Hut | null) => {
      hutSel = h ? h.key : 0;
      pickRef.current(h ? { key: h.key, b: h.b, x: sx(h.u), top: sy(h.v) - h.b.h * h.size * h.b.ground, base: sy(h.v) } : null);
      kick();
    };
    // what Undo reverses: the last building placed or removed
    const history: Array<{ did: "place" | "remove"; hut: Hut }> = [];
    const kindsHere = () => Array.from(new Set(village.filter((h) => !h.dying).map((h) => h.b.id)));
    const tellVillage = (did: VillageNews["did"], b: Building | null = null) => villageRef.current({ n: aliveHuts(), b, did, canUndo: history.length > 0, kinds: kindsHere() });
    const place = (x: number, y: number, b: Building) => {
      if (aliveHuts() >= 40) return tellVillage("full", b);
      const now = performance.now();
      const [u, v] = toWorld(x, y);
      for (const h of village) h.label = false;
      const hut: Hut = { key: ++seq, b, u, v, size: k * (0.95 + Math.random() * 0.1) * nearness(painting, v), born: now, dying: 0, label: true };
      const kinds = kindsHere().length;
      village.push(hut);
      // the tenth of the ten kinds: one after another the whole village lights up
      if (kinds < BUILDINGS.length && kindsHere().length === BUILDINGS.length) {
        village
          .filter((h) => !h.dying)
          .sort((a, b) => a.u - b.u)
          .forEach((h, i) => {
            h.lit = now + 700 + i * 130;
            ripples.push({ u: h.u, v: h.v, born: h.lit, s: k * 1.7 });
          });
      }
      history.push({ did: "place", hut });
      ripples.push({ u, v, born: now, s: k * 1.3 });
      if (!reduce) {
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI * (0.05 + Math.random() * 0.9);
          const sp = 0.8 + Math.random() * 1.8;
          motes.push({ x: x + (Math.random() - 0.5) * 40 * k, y: y + paint.offset, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.6, born: now, life: 600 + Math.random() * 300, kind: 0, r: 1 + Math.random() * 1.5 });
        }
      }
      if (e_touch) navigator.vibrate?.(10);
      loadVillage();
      persist();
      tellVillage("placed", b);
      kick();
    };
    const removeHut = (h: Hut, undoing = false) => {
      if (h.dying) return;
      if (!undoing) history.push({ did: "remove", hut: { ...h } });
      h.dying = performance.now();
      if (hutSel === h.key) pickHut(null);
      persist();
      tellVillage("removed", h.b);
      kick();
    };
    const buildTap = (target: EventTarget | null, x: number, y: number) => {
      if (target instanceof Element && target.closest("[data-no-sprout],a,button,input,select,textarea,label,[role=dialog]")) return;
      const hit = hutAt(x, y);
      if (hit) return pickHut(hit);
      if (hutSel) return pickHut(null);
      if (!picked) return tellVillage("miss-pick");
      if (!landAt(x, y)) return tellVillage("miss-land", picked);
      place(x, y, picked);
    };

    // ---------- the loop ----------
    const busy = (now: number) =>
      plants.some((q) => now - q.born < 1300 || q.dying || Math.abs(q.sway) > 0.002 || Math.abs(q.swayV) > 0.0005 || (q.label && now - q.born < 3600)) ||
      hyphae.some((h) => now - h.born < 1300 || h.pulses.length) ||
      nets.some((n) => netBusy(n, now)) ||
      (spore !== null && now - spore.born < SPORE_WAIT) ||
      village.some((h) => now - h.born < 1000 || h.dying || (h.lit && now - h.lit < LIT_MS) || (h.label && now - h.born < 3600)) ||
      motes.length > 0 ||
      ripples.length > 0 ||
      glints.length > 0 ||
      flies.length > 0 ||
      other !== null ||
      (ptr.over && now - ptr.last < 1100);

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

    const nameTag = (age: number, x: number, topY: number, nm: string, tag: string, room: [number, number] = [-1e4, 1e4]) => {
      const la = age < 400 ? age / 400 : age > 3000 ? 1 - (age - 3000) / 600 : 1;
      if (la <= 0) return;
      const ty = topY - 14 - (reduce ? 0 : (1 - clamp01(age / 600)) * 8);
      ctx.globalAlpha = la;
      ctx.textAlign = "center";
      ctx.lineJoin = "round";
      ctx.font = `600 ${Math.round(22 * Math.max(0.85, k))}px Caveat, cursive`;
      ctx.strokeStyle = "rgba(248,242,227,0.95)";
      ctx.lineWidth = 5;
      // it keeps to the screen and to the open land: beside a card it moves over, so no word ends under the paper
      const fit = (words: string) => {
        const half = ctx.measureText(words).width / 2 + 6;
        const from = Math.max(0, x + room[0]) + half;
        const to = Math.min(W, x + room[1]) - half;
        return from > to ? (from + to) / 2 : Math.max(from, Math.min(to, x));
      };
      const lx = fit(nm);
      ctx.strokeText(nm, lx, ty);
      ctx.fillStyle = "#2c6464";
      ctx.fillText(nm, lx, ty);
      ctx.font = '500 12px "IBM Plex Mono", monospace';
      ctx.lineWidth = 4;
      const tx = fit(tag);
      ctx.strokeText(tag, tx, ty + 15);
      ctx.fillStyle = "#6b4a2a";
      ctx.fillText(tag, tx, ty + 15);
      ctx.globalAlpha = 1;
    };

    // the names wait here until everything has been drawn, so no leaf ever covers one
    const tags: Array<() => void> = [];
    const drawHut = (h: Hut, now: number, top: number, bottom: number) => {
      const x = sx(h.u);
      const y = sy(h.v);
      const hh = h.b.h * h.size;
      const d = h.dying ? clamp01((now - h.dying) / 500) : 0;
      if (d >= 1) {
        village.splice(village.indexOf(h), 1);
        return;
      }
      if (y - hh > bottom || y + hh < top) return;
      const g = reduce ? 1 : clamp01((now - h.born) / 800);
      const alpha = (reduce ? clamp01((now - h.born) / 250) : clamp01(g * 4)) * (1 - d);
      const s = 1 - d * 0.25;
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
      const t = h.lit ? (now - h.lit) / LIT_MS : 0;
      if (t > 0 && t < 1) {
        ctx.save();
        ctx.globalCompositeOperation = "overlay"; // it warms the walls and the glass, and washes nothing out
        ctx.globalAlpha = Math.sin(Math.pow(t, 0.6) * Math.PI);
        for (const R of [Math.max(w, hh) * 0.72, Math.max(w, hh) * 0.43]) ctx.drawImage(goldGlow, x - R, y - hh * h.b.ground * 0.42 - R, R * 2, R * 2);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      if (h.label && !h.dying && now - h.born < 3600) tags.push(() => nameTag(now - h.born, x, y - hh * h.b.ground, h.b.name, "VILLAGE"));
    };

    // f = how many 60 Hz frames went by since the last one, so everything keeps its pace on any screen
    const draw = (now: number, f: number) => {
      ctx.setTransform(canvas.width / W, 0, 0, canvas.height / tall, 0, 0);
      ctx.clearRect(0, 0, W, tall);
      const top = -260;
      const bottom = tall + 120;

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
        // a grown thread is one path, traced once per size of the painting and carried along by the scroll
        let path = h.size === ph() ? h.path : undefined;
        if (!path) {
          path = new Path2D();
          const n = Math.max(1, Math.round(g * (h.pts.length - 1)));
          for (let j = 0; j <= n; j++) {
            if (!h.land[j]) continue;
            const x = sx(h.pts[j][0]);
            const y = h.pts[j][1] * ph();
            if (j > 0 && h.land[j - 1]) path.lineTo(x, y);
            else path.moveTo(x, y);
          }
          if (g >= 1) {
            h.path = path;
            h.size = ph();
          }
        }
        ctx.save();
        ctx.translate(0, -paint.offset);
        ctx.strokeStyle = `rgba(250,243,224,${0.42 * fade})`;
        ctx.lineWidth = 2.4;
        ctx.stroke(path);
        ctx.strokeStyle = `rgba(140,92,42,${0.62 * fade})`;
        ctx.lineWidth = 0.9;
        ctx.stroke(path);
        ctx.restore();
        // pulses of light along the thread
        for (let j = h.pulses.length - 1; j >= 0; j--) {
          const t = (now - h.pulses[j]) / 1400;
          if (t < 0) continue;
          // spent, on screen or off: it goes, or it would keep the loop awake for good
          if (t > 1) {
            h.pulses.splice(j, 1);
            continue;
          }
          const [px, py] = polyAt(h.pts, t);
          // it dims where the thread dips under water or stone, and comes up again on the other side
          const at = t * (h.pts.length - 1);
          const i0 = Math.min(h.pts.length - 2, Math.floor(at));
          const lit = (h.land[i0] ? 1 - (at - i0) : 0) + (h.land[i0 + 1] ? at - i0 : 0);
          if (!lit) continue;
          ctx.globalAlpha = Math.sin(t * Math.PI) * fade * lit;
          ctx.drawImage(pulseGlow, px - 16, py - 16);
          ctx.globalAlpha = 1;
        }
      }

      // the networks you grew, and a spore waiting for its partner
      if (nets.length) drawNets(ctx, nets, now, sx, sy, top, bottom, k, reduce);
      if (spore && now - spore.born < SPORE_WAIT) drawSpore(ctx, sx(spore.u), sy(spore.v), now, spore.born);
      else if (spore) setSpore(null);

      // seed-of-life ripples on the ground
      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i];
        const t = (now - r.born) / 1300;
        if (t > 1 || reduce) {
          ripples.splice(i, 1);
          continue;
        }
        if (t < 0) continue;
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

      // the land's answer where nothing grows: rings on water, a warm glow on towers, trees and rock
      for (let i = glints.length - 1; i >= 0; i--) {
        const q = glints[i];
        const t = (now - q.born) / (q.ring ? 1200 : 1000);
        if (t > 1) {
          glints.splice(i, 1);
          continue;
        }
        const x = sx(q.u);
        const y = sy(q.v);
        if (!q.ring) {
          // as if a window lit up: a small bright heart in a wide warm halo
          const R = reduce ? 60 : 44 + 26 * Math.sqrt(t);
          ctx.globalAlpha = Math.sin(Math.pow(t, 0.55) * Math.PI);
          ctx.drawImage(goldGlow, x - R, y - R, R * 2, R * 2);
          ctx.drawImage(pulseGlow, x - R * 0.45, y - R * 0.45, R * 0.9, R * 0.9);
          ctx.globalAlpha = 1;
          continue;
        }
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(1, 0.38);
        for (let j = 0; j < (reduce ? 1 : 3); j++) {
          const r = reduce ? 0.5 : t * 1.35 - j * 0.17;
          if (r <= 0 || r >= 1) continue;
          const a = reduce ? 1 - t : (1 - r) * (1 - t * 0.5);
          ctx.beginPath();
          ctx.arc(0, 0, 7 + 43 * r, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(44,100,100,${0.35 * a})`;
          ctx.lineWidth = 4.4;
          ctx.stroke();
          ctx.strokeStyle = `rgba(255,255,255,${0.95 * a})`;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        ctx.restore();
      }

      // other travelers' plants: small, faint, still, so yours always lead
      if (other && now - other.born > 3600) other = null;
      if (atlasReady && atlas && others.length) {
        for (const o of others) {
          if (zoneAtWorld(o.u, o.v) !== "meadow") continue;
          const x = sx(o.u);
          const y = sy(o.v);
          const hh = o.p.h * k * 0.5 * nearness(painting, o.v);
          if (y - hh > bottom || y + hh < top) continue;
          const [rx, ry, rw, rh] = o.p.rect;
          const w = (rw / rh) * hh;
          ctx.save();
          ctx.translate(x, y);
          if (o.flip) ctx.scale(-1, 1);
          // the one that says whose it is comes forward while it speaks
          const age = other?.o === o ? now - other.born : -1;
          ctx.globalAlpha = 0.55 + (age > 0 ? 0.4 * Math.sin((age / 3600) * Math.PI) : 0);
          ctx.drawImage(atlas, rx * atlasScale, ry * atlasScale, rw * atlasScale, rh * atlasScale, -w / 2, -hh * o.p.ground, w, hh);
          ctx.restore();
          if (age > 0) tags.push(() => nameTag(age, x, y - hh * o.p.ground, o.p.name, "BY ANOTHER TRAVELER"));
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
        const d = q.dying ? clamp01((now - q.dying) / 700) : 0;
        if (d >= 1) {
          plants.splice(plants.indexOf(q), 1);
          continue;
        }
        if (y - hh > bottom || y + hh < top) {
          // out of sight the wind has no hold on it (a sway nobody sees would keep the loop awake)
          q.sway = q.swayV = 0;
          continue;
        }
        const g = reduce ? 1 : clamp01((now - q.born) / 950);
        const alpha = (reduce ? clamp01((now - q.born) / 250) : clamp01(g * 5)) * (1 - d);
        const s = 1 - d * 0.5;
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
        if (q.label && !q.dying && now - q.born < 3600) tags.push(() => nameTag(now - q.born, x, y - hh * q.p.ground, q.p.name, `${LAYERS[q.p.layer - 1].toUpperCase()} LAYER`, q.room));
        // the pointer's wind
        if (!reduce && now - ptr.last < 120 && Math.abs(ptr.x - x) < 110 * k && ptr.y < y + 10 && ptr.y > y - hh) {
          q.swayV += ptr.vx * 0.0009 * (1.4 - q.p.h / 230) * f;
        }
        q.swayV = (q.swayV - q.sway * 0.07 * f) * Math.pow(0.9, f);
        q.sway += q.swayV * f;
      }

      for (const tag of tags.splice(0)) tag();

      // blue morphos and monarchs visit the flowers
      for (let i = flies.length - 1; i >= 0; i--) {
        const fly = flies[i];
        if (now < fly.leg) continue;
        const stop = fly.stops[fly.i];
        let tu: number;
        let tv: number;
        if (stop && plants.includes(stop) && !stop.dying && !fly.gone) {
          tu = stop.u;
          tv = stop.v - ((stop.p.h * stop.size * stop.p.ground) * 0.72) / ph();
        } else {
          fly.gone = true;
          tu = fly.fu + (fly.u > fly.fu ? 0.3 : -0.3);
          tv = fly.fv - 0.03;
        }
        const du = tu - fly.u;
        const dv = tv - fly.v;
        const dist = Math.hypot(du * pw(), dv * ph());
        if (fly.rest) {
          if (now - fly.rest > 900) {
            fly.rest = 0;
            fly.i++;
          }
        } else if (dist < 3 && !fly.gone) {
          fly.rest = now;
        } else {
          const sp = Math.min(dist, (2.4 + Math.sin(now / 140 + i) * 0.8) * f);
          // du, dv are in painting units; dist is in pixels
          fly.u += (du / (dist || 1)) * sp;
          fly.v += (dv / (dist || 1)) * sp;
        }
        const x = sx(fly.u) + (fly.rest ? 0 : Math.sin(now / 210 + i * 3) * 6);
        const y = sy(fly.v) + (fly.rest ? 0 : Math.cos(now / 170 + i) * 5);
        if (fly.gone && (now - fly.born > 16000 || x < -60 || x > W + 60 || y < -60)) {
          flies.splice(i, 1);
          continue;
        }
        const flap = fly.rest ? 0.35 + 0.25 * Math.sin(now / 260) : Math.abs(Math.sin(now / 55 + i));
        const dir = du >= 0 ? 1 : -1;
        const sc = 0.9 * Math.max(0.8, k);
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(dir * sc, sc);
        ctx.rotate(-0.25);
        const wing = fly.hue === 0 ? "rgba(58,123,213,0.92)" : "rgba(222,128,40,0.92)";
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
          if (d > R || (!scroll && zoneAtWorld(u, v) !== "meadow")) continue;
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
        m.x += m.vx * f;
        m.y += m.vy * f;
        if (m.kind === 0) m.vy += 0.12 * f;
        else m.vx += Math.sin(now / 300 + i) * 0.02 * f;
        const y = m.y - paint.offset;
        if (m.kind === 0) {
          ctx.fillStyle = `rgba(110,74,40,${1 - t})`;
          ctx.beginPath();
          ctx.arc(m.x, y, m.r, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.globalAlpha = Math.sin(t * Math.PI);
          ctx.drawImage(pulseGlow, m.x - 8 * m.r, y - 8 * m.r, 16 * m.r, 16 * m.r);
          ctx.globalAlpha = 1;
        }
      }
    };

    let then = 0;
    let glided = false; // the painting has moved since the last frame
    const step = (now: number) => {
      // after a rest the first frame counts as one; a slow phone never leaps more than three
      const f = then ? Math.min(3, Math.max(0.1, (now - then) / 16.67)) : 1;
      then = now;
      draw(now, f);
      if (busy(now) && !document.hidden) kick();
      else then = 0;
    };
    const frame = (now: number) => {
      raf = 0;
      // While the painting glides, the land is drawn as it moves (onPaint below), in the same frame. Drawn here it
      // would be a frame late, and on a quick scroll every plant would slide over its own ground.
      if (!glided) return step(now);
      glided = false;
      kick();
    };
    function kick() {
      if (!raf) raf = requestAnimationFrame(frame);
    }

    // ---------- input ----------
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
      const now = performance.now();
      const dx = e.clientX - (ptr.x < -1e3 ? e.clientX : ptr.x);
      const far = Math.hypot(dx, e.clientY - (ptr.y < -1e3 ? e.clientY : ptr.y));
      ptr.vx = dx;
      travel += far;
      ptr.x = e.clientX;
      ptr.y = e.clientY;
      const over = mode === "normal" && isLand(e.target, e.clientX, e.clientY);
      document.documentElement.classList.toggle("lg-soil", mode === "normal" && !over && isSoil(e.target, e.clientX, e.clientY));
      if (over !== ptr.over) document.documentElement.classList.toggle("lg-plantable", over && hover);
      // over a card there is nothing to draw, so the loop stays asleep (one last frame lets the threads go)
      // A browser also reports a "move" when the page slides under a still mouse: that is no reason to wake.
      if (over && far > 0) ptr.last = now;
      if ((over && far > 0) || (!over && ptr.over)) kick();
      ptr.over = over;
      shipTravel += Math.abs(dx);
      if (mode === "normal" && !over && hover && isSky(e.target, e.clientX, e.clientY)) {
        armSky();
        if (shipTravel > 280 * k && now - lastShip > 900 && !shipAt(e.clientX, e.clientY)) launch(e.clientX, e.clientY);
      }
      if (ptr.over) {
        loadAtlas();
        const gap = ptr.down ? 64 * k : 150 * k;
        const wait = ptr.down ? 70 : 240;
        if ((hover || ptr.down) && travel > gap && now - lastSpawn.t > wait) spawn(e.clientX, e.clientY, ptr.down);
      }
    };
    // what a tap on the open painting does (a card, a link or a button keeps its own)
    const tapLand = (target: EventTarget | null, x: number, y: number) => {
      if (isLand(target, x, y)) spawn(x, y);
      else if (!LITE && isSky(target, x, y)) skyTap(x, y);
      else if (isSoil(target, x, y)) soilTap(x, y);
      else answer(target, x, y);
    };
    const onDown = (e: PointerEvent) => {
      ptr.sx = e.clientX;
      ptr.sy = e.clientY;
      // timed by when the finger came down, not by when a busy phone gets round to it: a late tap is still a tap
      ptr.st = e.timeStamp;
      ptr.stopping = e.timeStamp - lastScrollT < 120;
      if (mode === "build") {
        if (e.pointerType === "mouse" && e.button === 0) buildTap(e.target, e.clientX, e.clientY);
        return;
      }
      if (mode === "see") return;
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      if (isLand(e.target, e.clientX, e.clientY)) {
        ptr.down = true;
        document.documentElement.classList.add("lg-dragging");
      }
      tapLand(e.target, e.clientX, e.clientY);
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
      // a tap that stops a fling is not a planting: the page was still moving when the finger came down, or has since
      if (ptr.stopping || lastScrollT > ptr.st) return;
      // the tap that brings the cards back is not a planting either
      if (mode === "see" || (mode === "normal" && performance.now() - modeT < 700)) return;
      const moved = Math.hypot(e.clientX - ptr.sx, e.clientY - ptr.sy);
      if (mode === "build") {
        if (moved < 12 && e.timeStamp - ptr.st < 600) {
          e_touch = true;
          buildTap(hit, e.clientX, e.clientY);
          e_touch = false;
        }
        return;
      }
      if (moved < 12 && e.timeStamp - ptr.st < 500) {
        e_touch = true;
        tapLand(hit, e.clientX, e.clientY);
        e_touch = false;
      }
    };
    const onLeave = () => {
      document.documentElement.classList.remove("lg-plantable");
      ptr.over = false;
      ptr.down = false;
    };

    let lastScrollT = 0;
    const onScroll = (e: Event) => {
      if (movesLand(e)) lastScrollT = performance.now();
    };
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    window.addEventListener("resize", resize);
    // the "tap the ground to plant" signs between a phone's cards stand only where meadow is truly
    // behind them. The painting moves under them, so they are asked again while it does. In a
    // clearing the sign walks to the meadow nearest its middle; elsewhere it keeps its one place.
    let nudgeT = 0;
    const onMeadow = (cx: number, cy: number, w: number, h: number) => {
      if (cy - h / 2 < 76 || cy + h / 2 > H) return false;
      for (let i = 0; i < 9; i++) if (zoneAt(cx + (w / 2) * ((i % 3) - 1), cy + (h / 2) * (Math.floor(i / 3) - 1)) !== "meadow") return false;
      return true;
    };
    const nudge = () => {
      nudgeT = 0;
      if (document.documentElement.classList.contains("lg-planted")) return;
      document.querySelectorAll<HTMLElement>(".ex-plant-hint").forEach((el) => {
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        if (!w) return; // a wide screen has no signs
        const was = el.classList.contains("is-on");
        const r = el.getBoundingClientRect();
        let on = onMeadow(r.left + r.width / 2, r.top + r.height / 2, w, h);
        const field = el.closest(".lg-clearing")?.getBoundingClientRect();
        if (!on && !was && field && field.bottom > 76 && field.top < H) {
          const mx = field.left + field.width / 2;
          const my = field.top + field.height / 2;
          let near = Infinity;
          for (let dy = -(field.height - h) / 2; dy <= (field.height - h) / 2; dy += 14)
            for (let dx = -(W - w) / 2 + 12; dx <= (W - w) / 2 - 12; dx += 14) {
              const d = Math.hypot(dx, dy);
              if (d >= near || !onMeadow(mx + dx, my + dy, w, h)) continue;
              near = d;
              el.style.translate = `${dx.toFixed(0)}px ${dy.toFixed(0)}px`;
            }
          on = near < Infinity;
        }
        el.classList.toggle("is-on", on);
        // it lost its meadow: let it fade first, then look for another place
        if (was && !on) nudgeT = nudgeT || window.setTimeout(nudge, 320);
      });
    };
    const nudgeSoon = () => {
      if (!nudgeT) nudgeT = window.setTimeout(nudge, 120);
    };
    void zonesReady.then(nudgeSoon);
    // scrolling is wind: plants lean, and the soil answers with pulses
    let lastOff = paint.offset;
    let lastPulse = 0;
    let moored = "";
    const offPaint = onPaint((off) => {
      const dv = off - lastOff;
      lastOff = off;
      const size = `${paint.width} ${paint.height}`;
      if (size !== moored) {
        moored = size;
        track.querySelectorAll<HTMLElement>(".lg-ship").forEach(moor);
      }
      placeSky();
      nudgeSoon();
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
      glided = true;
      step(performance.now());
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
      // On a phone the painting is wider than the screen, so a spot past its edge comes in to the nearest meadow in sight.
      const inSight: [number, number] = [(paint.left + 12) / pw(), (paint.left + W - 12) / pw()];
      // where a saved plant or building goes now (zones.ts)
      const standing: Array<[number, number]> = [];
      const home = (u: number, v: number): [number, number] | null => {
        const at = settle(painting, u, v, inSight, !scroll, standing);
        if (at) standing.push(at);
        return at;
      };
      // on a painting with near and far land, what stands far off is no bigger than what is planted there
      const fit = (size: number, v: number) => (scroll ? size : Math.min(size, 1.12 * nearness(painting, v)));
      // still good meadow, only out of this window's sight: that spot is where it lives
      const lives = (u: number, v: number): [number, number] | undefined => (zoneOf(painting, u, v) === "meadow" && (u < inSight[0] || u > inSight[1]) ? [u, v] : undefined);
      for (const sp of s.plants.slice(-drawn)) {
        const at = home(sp.u, sp.v);
        const p = PLANTS.find((x) => x.id === sp.id);
        if (at && p) plants.push({ id: ++seq, p, u: at[0], v: at[1], was: lives(sp.u, sp.v), size: fit(sp.s, at[1]), flip: sp.f, born: old, dying: 0, sway: 0, swayV: 0, label: false });
      }
      // the mycelium finds its way back between neighbors, already grown and quiet
      plants.forEach((q, i) => thread(q, plants.slice(0, i), old, true));
      s.found.forEach((id) => found.add(id));
      bag = []; // the next plants are the ones you haven't met
      for (const sb of s.village) {
        const at = home(sb.u, sb.v);
        const b = BUILDINGS.find((x) => x.id === sb.id);
        if (at && b) village.push({ key: ++seq, b, u: at[0], v: at[1], was: lives(sb.u, sb.v), size: fit(sb.s, at[1]), born: old, dying: 0, label: false });
      }
      s.ships.forEach((id) => shipsFound.add(id));
      s.fungi.forEach((id) => fungiFound.add(id));
      // the networks grow back from their seeds, already grown. Where the painting changed under one, its end goes to the
      // nearest soil, as a plant goes to the nearest meadow (and with no mask, everything stays where you left it)
      const under = (p: [number, number]) => {
        const z = zoneOf(painting, p[0], p[1]);
        return !z || z === "soil" ? p : nearestOf(painting, p[0], p[1], "soil");
      };
      heldNets = [];
      for (const sn of s.nets) {
        const f = FUNGI.find((x) => x.id === sn.k);
        const a = under(sn.a);
        const b = under(sn.b);
        if (f && a && b) nets.push(grow(f, a, b, sn.s, old));
        else heldNets.push(sn);
      }
      document.documentElement.classList.toggle("lg-netted", nets.length > 0);
      fungusRef.current?.({ ids: Array.from(fungiFound), latest: null, isNew: false, did: "restored" });
      // tell the field guide and base camp, without a toast or a chime
      foundRef.current(Array.from(found), null, false, true);
      shipRef.current(Array.from(shipsFound), null, false, true);
      tellVillage("restored");
      if (plants.length) loadAtlas();
      if (village.length) loadVillage();
      kick();
      // two of the airships you met float back in; the rest wait in the field guide
      if (shipsFound.size && !fleet.length) {
        floatT = window.setTimeout(() => {
          if (window.scrollY > 200 || fleet.length) return;
          const met = SHIPS.filter((sh) => shipsFound.has(sh.id)).sort(() => Math.random() - 0.5);
          let n = 0;
          let lastX = -1e4;
          for (const s of skySpots) {
            if (n >= Math.min(2, met.length)) break;
            const at = roomFor(met[n], s);
            if (!at || Math.abs(at.x - lastX) < W * 0.3) continue;
            launch(at.x, at.y, met[n], true);
            lastX = at.x;
            n++;
          }
        }, 1100);
      }
    };
    // another tab planted in this garden, or cleared the whole forest: take the land as it is now, so the two never write over each other
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === forestKey(garden) || e.key === CLEARED_KEY) reread();
    };
    // Back to a page the browser had put to sleep: it slept through what other tabs did
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) reread();
    };
    const reread = () => {
      if (!restored) return;
      clearTimeout(saveT);
      saveT = 0;
      for (const list of [plants, hyphae, village, nets, history]) list.length = 0;
      for (const set of [found, shipsFound, fungiFound]) set.clear();
      if (hutSel) pickHut(null);
      restore();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", onShow);
    const doRestore = () => {
      restoreWaiting = false;
      if (restored) return;
      restored = true;
      restore();
    };
    // after every effect on the page has run (so base camp is listening), and
    // once the painting knows its size, so the threads land in the right place
    let restoreT = 0;
    void zonesReady.then(() => {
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
      for (const s of skySpots) {
        const at = roomFor(SHIPS[0], s);
        if (at) return launch(at.x, at.y, SHIPS[0], true);
      }
    }, 2200);

    // look over the screen for the points that pass (`enough` ends the search early)
    type Test = (t: EventTarget | null, x: number, y: number) => boolean;
    const spotsWhere = (ok: Test, enough?: (all: Spot[]) => boolean) => {
      const all: Spot[] = [];
      for (let y = 84; y < H - 30; y += 28)
        for (let x = 10; x < W - 8; x += 28) {
          if (!ok(document.elementFromPoint(x, y), x, y)) continue;
          all.push({ x, y });
          if (enough?.(all)) return all;
        }
      return all;
    };
    const anySpot = (ok: Test): Spot | null => {
      const all = spotsWhere(ok);
      return all.length ? all[Math.floor(Math.random() * all.length)] : null;
    };
    // a stretch you can see, and not a sliver beside a card: eight points, three of them clear of the screen's edge
    const patch = (ok: Test) => {
      const wide = (all: Spot[]) => all.length >= 8 && all.filter((p) => p.x > 30 && p.x < W - 30 && p.y < H - 30).length >= 3;
      return wide(spotsWhere(ok, wide));
    };

    let endNews = () => {}; // brings the cards back while the news is up
    apiRef.current = {
      skyOpen: () => patch(isSky),
      landOpen: () => patch(isLand),
      launchSomewhere: () => {
        // as far as it can be from the airships already up, in the wider sky first
        const open = (t: EventTarget | null, x: number, y: number) => isSky(t, x, y) && !shipAt(x, y);
        // most of a ship should show there, not only its middle
        const around = [[-90, 0], [90, 0], [0, -55], [0, 60]].map(([dx, dy]) => [dx * k, dy * k]);
        const wide = spotsWhere((t, x, y) => y > 92 + 55 * k && open(t, x, y) && around.every(([dx, dy]) => isOpen(document.elementFromPoint(x + dx, y + dy), y + dy)));
        const up = fleet.map((f) => {
          const r = f.art.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        });
        const room = (p: Spot) => Math.min(...up.map((f) => Math.hypot(f.x - p.x, f.y - p.y)));
        const farthest = (all: Spot[]) => (up.length ? all.sort((a, b) => room(b) - room(a))[0] : all[Math.floor(Math.random() * all.length)]);
        // when the wide sky is taken, a corner of its own beats a place on top of another ship
        let at = farthest(wide);
        if (!at || (up.length && room(at) < 200 * k)) at = farthest(spotsWhere(open)) ?? at;
        if (at) launch(at.x, at.y);
        return !!at;
      },
      plantSomewhere: () => {
        // a little in from the edge first, so all of the plant is on screen
        const at = anySpot((t, x, y) => x > 34 && x < W - 34 && y > 130 && isLand(t, x, y)) ?? anySpot(isLand);
        if (at) spawn(at.x, at.y);
        return !!at;
      },
      clear: () => {
        const now = performance.now();
        plants.forEach((q) => (q.dying = q.dying || now));
        village.forEach((h) => (h.dying = h.dying || now));
        // the networks go back to the soil too; the fungi you found stay in the field guide
        nets.forEach((n) => (n.dying = n.dying || now));
        setSpore(null);
        document.documentElement.classList.remove("lg-netted");
        fungusRef.current?.({ ids: Array.from(fungiFound), latest: null, isNew: false, did: "cleared" });
        if (hutSel) pickHut(null);
        found.clear();
        bag = [];
        foundRef.current([], null, false);
        history.length = 0;
        tellVillage("cleared");
        // the land goes back to the soil, and so does its memory; only the
        // airships you met stay in the sky
        clearTimeout(saveT);
        // the plants a phone keeps saved but doesn't draw go back to the soil too
        held = [];
        heldNets = [];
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
        // an entry can point at a building that has since returned to the soil on its own: skip past those
        for (let last = history.pop(); last; last = history.pop()) {
          const { did, hut } = last;
          const h = village.find((x) => x.key === hut.key && !x.dying);
          if (did === "place") {
            if (!h) continue;
            return removeHut(h, true);
          }
          // bring back the building that was removed, where it stood, under the name it had,
          // so an earlier "place" can still find it (the old one may still be fading out)
          village.splice(0, village.length, ...village.filter((x) => x.key !== hut.key), { ...hut, born: performance.now() - 60000, dying: 0, label: false });
          persist();
          kick();
          return tellVillage("placed", hut.b);
        }
        tellVillage("no-undo");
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
      celebrate: (low) => {
        const now = performance.now();
        const root = document.documentElement;
        root.classList.toggle("lg-news-low", low);
        if (!root.classList.contains("lg-lookout")) {
          root.classList.add("lg-lookout");
          // the cards come back on their own, or as soon as you move on
          const back = () => {
            clearTimeout(t);
            endNews = () => {};
            root.classList.remove("lg-lookout", "lg-news-low");
            for (const e of ["wheel", "touchmove", "keydown"]) window.removeEventListener(e, back);
            // the paper is back: the round buttons look again at where they may stand
            window.dispatchEvent(new Event("land:back"));
          };
          endNews = back;
          const t = window.setTimeout(back, NEWS_MS);
          for (const e of ["wheel", "touchmove", "keydown"]) window.addEventListener(e, back, { passive: true });
        }
        if (!reduce) {
          hyphae.forEach((h, i) => h.pulses.push(now + i * 60, now + 900 + i * 60));
          nets.forEach((n, i) => n.pulses.push(now + i * 90));
          plants.forEach((q) => ripples.push({ u: q.u, v: q.v, born: now + Math.random() * 600, s: q.size }));
        }
        kick();
      },
    };

    return () => {
      endNews(); // the next page keeps its cards
      clearTimeout(nudgeT);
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
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", onShow);
      window.removeEventListener("motion:change", onCalm);
      track.replaceChildren();
      cancelAnimationFrame(raf);
      if (idle) (window as unknown as { cancelIdleCallback?: (n: number) => void }).cancelIdleCallback?.(idleId);
      else clearTimeout(idleId);
      window.removeEventListener("scroll", onScroll, true);
      document.documentElement.classList.remove("lg-dragging");
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVis);
      offPaint();
      document.documentElement.classList.remove("lg-plantable", "lg-soil", "lg-netted", "lg-spored");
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

/* ---------- the field guide's plates ---------- */
const SHIP_SHEET = { cls: "lg-art-ships", w: 2776, h: 220 };
const HUT_SHEET = { cls: "lg-tile-art", w: VILLAGE_SHEET.w, h: VILLAGE_SHEET.h };

/** one painted sprite out of its sheet, fitted into w by h CSS px */
function Sprite({ sheet, rect, w, h }: { sheet: typeof PLANT_SHEET; rect: readonly [number, number, number, number]; w: number; h: number }) {
  const [rx, ry, rw, rh] = rect;
  const sc = Math.min(w / rw, h / rh);
  return (
    <span
      className={`lg-art ${sheet.cls}`}
      aria-hidden="true"
      style={{
        width: rw * sc,
        height: rh * sc,
        backgroundSize: `${sheet.w * sc}px ${sheet.h * sc}px`,
        backgroundPosition: `${-rx * sc}px ${-ry * sc}px`,
      }}
    />
  );
}

/** a small cut through the soil, with this fungus grown across it */
function FungusArt({ f }: { f: Fungus }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    const w = 92;
    const h = 48;
    const net = buildNet(f, [0.1, 0.42], [0.9, 0.5], 7, w * 2.2, h * 2.2, () => true, -1e6);
    g.setTransform(c.width / w, 0, 0, c.height / h, 0, 0);
    g.clearRect(0, 0, w, h);
    drawNets(g, [net], 0, (u) => u * w, (v) => v * h, -40, h + 40, 0.62, true);
  }, [f]);
  return <canvas ref={ref} className="lg-art lg-art-soil" width={184} height={96} aria-hidden="true" />;
}

/** a plate in the guide: a silhouette until it's found, then in full colour, named, and pressed for its note */
function Plate({ name, found, fresh, picked, onPick, not = "Not found yet", children }: { name: string; found: boolean; fresh?: boolean; picked: boolean; onPick: () => void; not?: string; children: ReactNode }) {
  return (
    <li>
      {found ? (
        <button type="button" className={`lg-plate is-found${fresh ? " is-fresh" : ""}`} aria-expanded={picked} onClick={onPick}>
          <span className="lg-plate-art">{children}</span>
          <span className="lg-plate-name">{name}</span>
        </button>
      ) : (
        <span className="lg-plate">
          <span className="lg-plate-art">{children}</span>
          <span className="sr-only">{not}</span>
        </span>
      )}
    </li>
  );
}

/** a plate at the bottom edge opens its note below it: bring the note up (once, as it opens) */
const showNote = (el: HTMLElement | null) => el?.scrollIntoView({ block: "nearest" });

/** up over your forest to the sun: the cards stay out of the way until you arrive */
const flyToSun = () => {
  if (calm()) return window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  const root = document.documentElement;
  root.classList.add("lg-lookout");
  window.scrollTo({ top: 0, behavior: "smooth" });
  const from = performance.now();
  const arrive = () => {
    if (window.scrollY > 8 && performance.now() - from < 2500) {
      requestAnimationFrame(arrive);
      return;
    }
    root.classList.remove("lg-lookout", "lg-news-low");
    window.dispatchEvent(new Event("land:back"));
  };
  arrive();
};

/** the home page's sun has a tick for every plant: once all 27 are lit, this is the way to it */
function SunWay({ garden, onGo }: { garden: string; onGo: () => void }) {
  const words = "See the sun, all 27 lit";
  if (garden !== "home")
    return (
      <Link href="/" className="lg-btn lg-btn-ink lg-sunway" onClick={onGo}>
        {words}
      </Link>
    );
  const up = () => {
    onGo();
    flyToSun();
  };
  return (
    <button type="button" className="lg-btn lg-btn-ink lg-sunway" onClick={up}>
      {words}
    </button>
  );
}

function Switch({ on, set, children }: { on: boolean; set: (on: boolean) => void; children: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="lg-switch" onClick={() => set(!on)}>
      {children}
      <i aria-hidden="true" />
    </button>
  );
}

/* ---------- where the chip may rest ---------- */
const CHIP = 48; // the round buttons, and
const CHIP_GAP = 12; // the space between them
const AIR = 6; // and around them
/** a tap goes through these, but the eye doesn't: the signs on the land, and the film airships */
const SIGNS = ".lg-soil-hint, .ex-plant-hint.is-on, .zep";

/**
 * A film airship's berth beside its section, its caption included. It is kept clear from the start, because the ship may
 * still be on its way; until it has landed it can cross anywhere at that height.
 */
function berth(zep: Element) {
  const z = zep.getBoundingClientRect();
  const flight = zep.querySelector<HTMLElement>(".zep-flight");
  const craft = zep.querySelector(".zep-craft")?.getBoundingClientRect();
  if (!flight || !craft) return z;
  const left = z.left + flight.offsetLeft;
  const top = z.top + flight.offsetTop;
  const landed = Math.abs(craft.left + craft.width / 2 - left - flight.offsetWidth / 2) < 24;
  return {
    left: landed ? left : -Infinity,
    right: landed ? left + flight.offsetWidth : Infinity,
    top: top - 12, // it bobs
    bottom: top + flight.offsetHeight + (zep.querySelector<HTMLElement>(".zep-caption")?.offsetHeight ?? 0) + 10,
  };
}

/** is there nothing but open painting in this box? (what belongs to the guide itself doesn't count) */
function openBox(guide: Element, l: number, t: number, r: number, b: number) {
  if (l < 0 || t < 0 || r > window.innerWidth || b > window.innerHeight) return false;
  const nx = Math.ceil((r - l) / 16);
  const ny = Math.ceil((b - t) / 16);
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const top = document.elementsFromPoint(l + ((r - l - 1) * i) / nx, t + ((b - t - 1) * j) / ny).find((e) => !guide.contains(e));
      if (!top || top.closest(SKIP) || onPaper(top)) return false;
    }
  return !Array.from(document.querySelectorAll(SIGNS)).some((e) => {
    const s = e.matches(".zep") ? berth(e) : e.getBoundingClientRect();
    return s.right > s.left && s.left < r && s.right > l && s.top < b && s.bottom > t;
  });
}

const HINT_MS = 7000;
const HINTS_PER_VISIT = 3;
/** how many times this visit has seen the hint; kept for the tab, so a reload doesn't start over */
const hints = {
  n: 0,
  seen() {
    try {
      this.n = Math.max(this.n, Number(sessionStorage.getItem("mpe-hints")) || 0);
    } catch {
      /* storage blocked: this page load's own count */
    }
    return this.n;
  },
  add() {
    this.n = this.seen() + 1;
    try {
      sessionStorage.setItem("mpe-hints", String(this.n));
    } catch {
      /* storage blocked */
    }
  },
};

const layersOf = (ids: string[]) => new Set(ids.map((id) => PLANTS.find((p) => p.id === id)!.layer)).size;
const plural = (k: number, one: string, many: string) => `${k.toLocaleString("en-US")} ${k === 1 ? one : many}`;
const NOTHING: ReturnType<typeof forestTally> = { plants: 0, buildings: 0, networks: 0, gardens: 0, kinds: [] };

/*
 * The field guide: a round paper button that counts what you've grown, and the
 * guide it opens. The button rests only where open painting is behind it, so it
 * never covers a word: it steps away while you scroll and wherever a card, a
 * button or the footer is under it. A keyboard that reaches it always sees it.
 */
export function FieldGuide({ painting = "coastal", garden = "home" }: { painting?: PaintingId; garden?: string }) {
  const api = useRef<ForestApi | null>(null);
  // what you grew last time, so the count is right from the first paint
  const [boot] = useState(() => forestSummary(loadForest(garden)));
  // every other page's garden, so the guide counts the whole forest (nothing, once it's all been cleared)
  const [elsewhere, setElsewhere] = useState(() => forestTally(garden));
  const elsewhereRef = useRef(elsewhere);
  elsewhereRef.current = elsewhere;
  const [here, setHere] = useState(() => loadForest(garden).plants.length);
  const [found, setFound] = useState<string[]>(boot.ids);
  const foundRef = useRef(found);
  foundRef.current = found;
  // what the button shows: a new find counts when its sprite lands there
  const [lit, setLit] = useState<string[]>(boot.ids);
  const [films, setFilms] = useState<string[]>([]);
  useEffect(() => {
    setFilms(filmsSeen());
    const on = (e: Event) => setFilms((e as CustomEvent<string[]>).detail);
    window.addEventListener("films:change", on);
    return () => window.removeEventListener("films:change", on);
  }, []);
  // the forest's sound follows the layers you've planted, and you from page to page
  const [sound, setSound] = useState(forestSoundOn);
  // it plays only where its switch can be reached: a page can hide the guide on a phone (Media does, for its films)
  useEffect(() => {
    const el = guideRef.current;
    if (!el) return;
    let leave: (() => void) | null = null;
    const look = () => {
      const here = el.getClientRects().length > 0;
      if (here) leave ??= keepForestSound();
      else {
        leave?.();
        leave = null;
      }
    };
    const ro = new ResizeObserver(look);
    ro.observe(el);
    look();
    return () => {
      ro.disconnect();
      leave?.();
    };
  }, []);
  useEffect(() => {
    setForestLayers(found.map((id) => PLANTS.find((p) => p.id === id)!.layer));
  }, [found]);
  const [ships, setShips] = useState<string[]>(boot.ships);
  const [fungi, setFungi] = useState<string[]>(boot.fungi);
  const [nets, setNets] = useState(boot.nets);
  const [open, setOpen] = useState(false);
  // what's growing in this garden, read fresh whenever the guide opens
  useEffect(() => {
    if (!open) return;
    setHere(loadForest(garden).plants.length);
    setSound(forestSoundOn());
  }, [open, garden]);
  // another tab planted somewhere, or cleared it all: the whole forest is counted again
  useEffect(() => {
    const on = (e: StorageEvent) => {
      if (e.key !== null && e.key !== CLEARED_KEY && !e.key.startsWith(FOREST_KEY)) return;
      setElsewhere(forestTally(garden));
      setHere(loadForest(garden).plants.length);
    };
    window.addEventListener("storage", on);
    return () => window.removeEventListener("storage", on);
  }, [garden]);
  // see = the cards step aside; build = the village builder is open
  const [view, setView] = useState<ForestMode>("normal");
  const [seeHere, setSeeHere] = useState(0);
  const [village, setVillage] = useState(boot.village);
  const [kinds, setKinds] = useState(boot.kinds);
  const [canUndo, setCanUndo] = useState(false);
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
  // the plate whose note is open, and whether the guide is asking before it clears everything
  const [note, setNote] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  // found since the guide was last open: those plates arrive when it opens
  const [fresh, setFresh] = useState<string[]>([]);
  const shown = useRef<Set<string>>(new Set([...boot.ids, ...boot.ships, ...boot.fungi, ...boot.kinds]));
  const seeStartBtn = useRef<HTMLButtonElement>(null);
  const seeBar = useRef<HTMLDivElement>(null);
  const tilesRef = useRef<HTMLDivElement>(null);
  const removeBtn = useRef<HTMLButtonElement>(null);
  const selectBtn = useRef<HTMLButtonElement>(null);
  const undoBtn = useRef<HTMLButtonElement>(null);
  const plantBtn = useRef<HTMLButtonElement>(null);
  const clearBtn = useRef<HTMLButtonElement>(null);
  const keepBtn = useRef<HTMLButtonElement>(null);
  const guideRef = useRef<HTMLDivElement>(null);
  const chipRef = useRef<HTMLButtonElement>(null);
  const badgeRef = useRef<HTMLSpanElement>(null);
  const hintRef = useRef<HTMLSpanElement>(null);
  const skyway = useRef<HTMLSpanElement>(null);
  /** high = it stands under the site bar, because the hand is at work where it usually lies; sun = with the way to the sun */
  const [toast, setToast] = useState<{ msg: string; high: boolean; sun: boolean } | null>(null);
  // what a screen reader hears: emptied for a frame first, so the same words can be said twice
  const [heard, setHeard] = useState("");
  const announce = (msg: string) => {
    setHeard("");
    requestAnimationFrame(() => setHeard(msg));
  };
  const [hover, setHoverState] = useState(true);
  const [touch, setTouch] = useState(false);
  const layersDone = useRef(false);
  const allDone = useRef(false);
  const toastTimer = useRef(0);

  useEffect(() => {
    setTouch(!window.matchMedia("(pointer: fine)").matches);
    // a laptop with a touch screen has both: the words follow the hand you last used
    // (once the press is over: the guide's switches change with it, and must not move under a finger).
    // With no mouse or pen on the device it is always a tap, whatever the press calls itself
    const mouse = window.matchMedia("(any-pointer: fine)");
    let handT = 0;
    const onHand = (e: PointerEvent) => {
      const byTouch = e.pointerType === "touch" || !mouse.matches;
      clearTimeout(handT);
      handT = window.setTimeout(() => setTouch(byTouch), 80);
    };
    window.addEventListener("pointerup", onHand, { passive: true });
    try {
      setHoverState(localStorage.getItem("mpe-forest-hover") !== "off");
    } catch {
      /* storage blocked */
    }
    return () => {
      clearTimeout(handT);
      window.removeEventListener("pointerup", onHand);
    };
  }, []);

  // everything that moves on its own can be told to rest (and rests already where the device asks for it)
  const [deviceCalm, setDeviceCalm] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => {
      setDeviceCalm(q.matches);
      window.dispatchEvent(new CustomEvent("motion:change"));
    };
    setDeviceCalm(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  const [still, setStill] = useState(false);
  useEffect(() => {
    try {
      const on = localStorage.getItem(STILL) === "on";
      document.documentElement.classList.toggle("lg-still", on);
      setStill(on);
      if (on) window.dispatchEvent(new CustomEvent("motion:change"));
    } catch {
      /* storage blocked */
    }
  }, []);
  const holdStill = (on: boolean) => {
    setStill(on);
    document.documentElement.classList.toggle("lg-still", on);
    window.dispatchEvent(new CustomEvent("motion:change"));
    try {
      localStorage.setItem(STILL, on ? "on" : "off");
    } catch {
      /* storage blocked */
    }
  };

  const n = found.length;
  const layerCount = layersOf(found);
  // the builder is open from the start (in the guide); its own button waits for your first planting
  const showBuild = n > 0 || village > 0;

  // ---------- the button's place, and the hint beside it ----------
  const [spot, setSpot] = useState({ chip: false, build: false });
  const [hintOn, setHintOn] = useState(false);
  const live = useRef({ open, view, showBuild, touch, hover, ships: ships.length });
  live.current = { open, view, showBuild, touch, hover, ships: ships.length };
  const recheck = useRef<() => void>(() => {});
  const endHint = useRef<() => void>(() => {});
  useEffect(() => {
    let raf = 0;
    let t = 0;
    let late = 0;
    let hintT = 0;
    let hintAt = 0; // when the hint came up, or 0
    let hinted = false; // it has had its turn at this resting place
    let moving = false;

    const stopHint = () => {
      clearTimeout(hintT);
      if (!hintAt) return;
      // a glimpse on the way past is not a showing
      if (performance.now() - hintAt > 1200) hints.add();
      hintAt = 0;
      setHintOn(false);
    };
    endHint.current = stopHint;
    const hintWords = () => {
      const { touch, hover, ships } = live.current;
      const land = api.current?.landOpen() ?? false;
      // looking for open sky takes a moment, so it is only asked for where the words depend on it
      const sky = !LITE && (touch ? !ships : hover && !land) && (api.current?.skyOpen() ?? false);
      if (touch) return sky && !ships ? "Tap the sky, then the land" : land ? "Tap the land to plant" : null;
      if (hover) return land || sky ? "Move your mouse and things grow" : null;
      return land ? "Click the land to plant" : null;
    };
    // the slip of paper leans a little, and a card can still be rising into place: leave it some air
    const hintClear = (guide: HTMLElement, r: DOMRect) => {
      const el = hintRef.current;
      if (!el) return false;
      const l = r.left + CHIP + 6;
      const mid = r.bottom - CHIP / 2;
      const h = el.offsetHeight / 2;
      return openBox(guide, l, mid - h - 24, l + el.offsetWidth + 14, Math.min(window.innerHeight, mid + h + 24));
    };
    const tryHint = (guide: HTMLElement, r: DOMRect) => {
      const el = hintRef.current;
      // a sign on the land already says it
      if (document.querySelector(".ex-plant-hint.is-on")) return;
      if (!el || hintAt || hinted || live.current.open || live.current.showBuild || hints.seen() >= HINTS_PER_VISIT) return;
      const words = hintWords();
      if (!words) return;
      el.textContent = words;
      // on one line, or on two where the land is narrow
      const fits = ["", "true"].some((two) => {
        el.dataset.two = two;
        return hintClear(guide, r);
      });
      if (!fits) return;
      hinted = true;
      hintAt = performance.now();
      setHintOn(true);
      hintT = window.setTimeout(stopHint, HINT_MS);
    };
    const look = () => {
      raf = 0;
      const guide = guideRef.current;
      if (!guide || moving || document.hidden || live.current.view !== "normal") return;
      // a page is still arriving, or opening out of the emblem (lib/portal.ts), when nothing on it can be touched: look once it stands
      if (document.querySelector(".page-wait") || document.documentElement.classList.contains("through-portal")) return settle(200);
      // the cards are stepping aside for the news: what looks open now is paper again in a moment
      if (document.documentElement.classList.contains("lg-lookout")) return setSpot({ chip: false, build: false });
      const r = guide.getBoundingClientRect();
      const chip = openBox(guide, r.left - AIR, r.bottom - CHIP - AIR, r.left + CHIP + AIR, r.bottom + AIR);
      const build = chip && live.current.showBuild && openBox(guide, r.left - AIR, r.bottom - CHIP * 2 - CHIP_GAP - AIR, r.left + CHIP + AIR, r.bottom - CHIP - CHIP_GAP);
      setSpot((p) => (p.chip === chip && p.build === build ? p : { chip, build }));
      if (!chip || (hintAt && !hintClear(guide, r))) stopHint();
      else tryHint(guide, r);
    };
    const soon = () => {
      if (!raf) raf = requestAnimationFrame(look);
    };
    const settle = (ms: number) => {
      clearTimeout(t);
      clearTimeout(late);
      t = window.setTimeout(() => {
        moving = false;
        soon();
        // a card or a film airship can still be on its way in, so it looks twice more
        late = window.setTimeout(() => {
          soon();
          if (guideRef.current) guideRef.current.dataset.rest = "true"; // for scripts/phone-pages.mjs: it has settled
          late = window.setTimeout(soon, 1300);
        }, 450);
      }, ms);
    };
    recheck.current = soon;
    const onScroll = (e: Event) => {
      if (!movesLand(e)) return;
      if (!moving) {
        moving = true;
        delete guideRef.current?.dataset.rest;
        hinted = false;
        stopHint();
        setSpot((p) => (p.chip || p.build ? { chip: false, build: false } : p));
      }
      settle(700);
    };
    // the page changed under it: another width, a part that opened, a page that arrived
    const onChange = () => {
      if (!moving) settle(250);
    };
    const ro = new ResizeObserver(onChange);
    ro.observe(document.body);
    settle(1300);
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    // a film airship has landed: its height is clear again
    const onLanding = (e: TransitionEvent) => {
      if (e.propertyName === "transform" && e.target instanceof Element && e.target.matches(".zep-flight")) onChange();
    };
    document.addEventListener("transitionend", onLanding);
    window.addEventListener("resize", onChange);
    window.addEventListener("land:back", onChange);
    document.addEventListener("click", onChange);
    document.addEventListener("visibilitychange", onChange);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
      clearTimeout(late);
      clearTimeout(hintT);
      ro.disconnect();
      window.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("transitionend", onLanding);
      window.removeEventListener("resize", onChange);
      window.removeEventListener("land:back", onChange);
      document.removeEventListener("click", onChange);
      document.removeEventListener("visibilitychange", onChange);
    };
  }, []);
  useEffect(() => {
    if (open || showBuild) endHint.current();
    recheck.current();
  }, [open, view, showBuild]);
  // the "tap the ground" signs go once something has grown, and come back with bare land
  useEffect(() => {
    document.documentElement.classList.toggle("lg-planted", n > 0);
  }, [n]);

  // ---------- a new find flies to the button and is counted there ----------
  const [counting, setCounting] = useState(false);
  const countT = useRef(0);
  const count = () => {
    setLit(foundRef.current);
    badgeRef.current?.animate?.([{ transform: "scale(1)" }, { transform: "scale(1.45)", offset: 0.4 }, { transform: "scale(1)" }], { duration: 320, easing: "cubic-bezier(.2,1.4,.4,1)" });
  };
  const flyHome = (p: Plant, at: Spot) => {
    const layer = skyway.current;
    const guide = guideRef.current?.getBoundingClientRect();
    if (!layer?.animate || !guide) return count();
    const [rx, ry, rw, rh] = p.rect;
    const sc = 58 / Math.max(rw, rh);
    const el = document.createElement("i");
    el.className = "lg-art lg-art-plants";
    el.style.width = `${rw * sc}px`;
    el.style.height = `${rh * sc}px`;
    el.style.backgroundSize = `${PLANT_SHEET.w * sc}px ${PLANT_SHEET.h * sc}px`;
    el.style.backgroundPosition = `${-rx * sc}px ${-ry * sc}px`;
    layer.appendChild(el);
    const x0 = at.x - (rw * sc) / 2;
    const y0 = at.y - rh * sc;
    const x1 = guide.left + CHIP / 2 - (rw * sc) / 2;
    const y1 = guide.bottom - CHIP / 2 - (rh * sc) / 2;
    const to = (x: number, y: number, s: number) => `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${s})`;
    el.animate(
      [
        { transform: to(x0, y0, 0.5), opacity: 0, easing: "cubic-bezier(.2,.8,.4,1)" },
        { transform: to(x0 + (x1 - x0) * 0.16, y0 - 46, 1.12), opacity: 1, offset: 0.34, easing: "cubic-bezier(.5,0,.8,.6)" },
        { transform: to(x1, y1, 0.4), opacity: 0.9 },
      ],
      { duration: 760, fill: "forwards" },
    ).onfinish = () => {
      el.remove();
      count();
    };
  };
  useEffect(() => () => clearTimeout(countT.current), []);

  // the village's sheet of pictures (130 KB) is fetched when its row comes near, well down the guide
  const villageRow = useRef<HTMLDivElement>(null);
  const [nearVillage, setNearVillage] = useState(false);
  useEffect(() => {
    const row = villageRow.current;
    if (!row || nearVillage) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setNearVillage(true), { root: row.parentElement, rootMargin: "400px 0px" });
    io.observe(row);
    return () => io.disconnect();
  }, [open, nearVillage]);

  /** the button on the page the guide was opened from (base camp has one): closing it gives the focus back there */
  const cameFrom = useRef<HTMLElement | null>(null);
  // the panel closes on Escape or a click anywhere else
  useEffect(() => {
    if (!open) {
      cameFrom.current = null; // closed some other way: the next opening starts afresh
      setNote(null);
      setAsking(false);
      return;
    }
    const ids = [...foundRef.current, ...ships, ...fungi, ...kinds].filter((id) => !shown.current.has(id));
    ids.forEach((id) => shown.current.add(id));
    setFresh(ids);
    const onDown = (e: PointerEvent) => {
      if (guideRef.current && !guideRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
    // what was found is read once, as the guide opens
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (asking) return dontClear();
      closeGuide();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, asking]);
  // the phone's menu has a row for the guide, for a page where the round button finds no place to rest
  useEffect(() => {
    const on = (e?: Event) => {
      e?.preventDefault(); // heard: the menu needn't leave word for later
      backToTrail(); // opened from the menu while building: the builder closes first
      cameFrom.current = document.activeElement?.closest<HTMLElement>("main button") ?? null;
      setOpen(true);
      // once the menu has closed and let go of the focus
      window.setTimeout(() => chipRef.current?.focus({ preventScroll: true }), 60);
    };
    window.addEventListener("guide:open", on);
    // the row was pressed before this code had arrived (Layout.tsx leaves word)
    if (document.documentElement.dataset.guide) {
      delete document.documentElement.dataset.guide;
      on();
    }
    return () => window.removeEventListener("guide:open", on);
  }, []);
  const closeGuide = () => {
    setOpen(false);
    if (cameFrom.current?.isConnected) return cameFrom.current.focus({ preventScroll: true });
    chipRef.current?.focus({ preventScroll: true });
    // where a page hides the button on a phone, the guide came from the menu: focus goes back there
    requestAnimationFrame(() => {
      if (!chipRef.current?.getClientRects().length) document.querySelector<HTMLElement>(".bar-menu")?.focus({ preventScroll: true });
    });
  };

  /** a note on paper for a moment, and the same words (or fuller ones) for a screen reader */
  const say = (msg: string, ms = 4200, spoken = msg, high = false, sun = false) => {
    announce(spoken);
    setToast({ msg, high, sun });
    clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), ms);
  };
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  /** does a slip in the bottom left corner lie over what this hand just did, from `from` px down? */
  const under = (at: Spot | undefined, from: number) => !!at && at.x < 400 && at.y > from;

  const onFound = (ids: string[], latest: Plant | null, isNew: boolean, quiet = false, at?: Spot) => {
    setFound(ids);
    foundRef.current = ids;
    const layers = layersOf(ids);
    window.dispatchEvent(new CustomEvent("forest:change", { detail: { ids, n: ids.length, layers } }));
    // the forest came back from last time, or was cleared: count it, celebrate nothing
    if (quiet || !latest) {
      setLit(ids);
      allDone.current = ids.length === PLANTS.length;
      layersDone.current = layers === LAYERS.length;
      return;
    }
    const line = `${isNew ? "Planted" : "Planted another"} ${latest.name}, ${LAYERS[latest.layer - 1].toLowerCase()} layer${isNew ? `: ${latest.note}` : ""}. ${ids.length} of 27 found.`;
    if (!isNew) return announce(line);
    // the news stands as long as the cards stay away for it (celebrate)
    const tell = (msg: string, sun = false) => say(msg, NEWS_MS, `${line} ${msg}`, false, sun);
    // the slip of paper lies in the bottom corner, or up under the bar when the plant grew right there
    const high = under(at, window.innerHeight - 190);
    const low = !!at && at.y < window.innerHeight * 0.55;
    endHint.current();
    const still = calm();
    // the button may stand over a card for a moment, to count
    setCounting(true);
    clearTimeout(countT.current);
    countT.current = window.setTimeout(() => setCounting(false), 2600);
    if (still || !at) count();
    else flyHome(latest, at);
    if (!allDone.current && ids.length === PLANTS.length) {
      allDone.current = true;
      layersDone.current = true;
      tell("All 27. The whole forest, from the canopy down to the mycelium.", true);
      api.current?.celebrate(low);
    } else if (!layersDone.current && layers === LAYERS.length) {
      layersDone.current = true;
      tell("Every layer is alive. That's a food forest, and the land is ready for a village.");
      api.current?.celebrate(low);
    } else if (ids.length === 1) say(`${latest.name}: ${latest.note}.`, 5000, line, high);
    // on a phone the plant can stand behind a card, so its name is said here too
    else if (touch || still) say(`${latest.name}, ${LAYERS[latest.layer - 1].toLowerCase()}`, 1900, line, high);
    else announce(line);
  };

  const onShip = (ids: string[], latest: Ship | null, isNew: boolean, quiet = false) => {
    setShips(ids);
    window.dispatchEvent(new CustomEvent("sky:change", { detail: { n: ids.length } }));
    if (quiet || !latest) return;
    endHint.current();
    const line = `${latest.name} launched${isNew ? `: ${latest.note}` : ""}. ${ids.length} of 7 airships seen.`;
    if (ids.length === SHIPS.length && isNew) say("You've met all seven airships. The sky is full of villages.", 5200, `${line} You've met all seven.`);
    else if (isNew && ids.length <= 2) say(`${latest.name}: ${latest.note}.`, 5000, line);
    else announce(line);
  };
  const onFull = () => say("This garden is full, so your oldest plants are resting under the soil. My other pages have open land.", 6500);
  const onGreet = (ship: Ship) => say(`${ship.name}: ${ship.note}.`, 3200);

  const onFungus = ({ ids, latest, isNew, did, at }: FungusNews) => {
    setFungi(ids);
    // a phone's soil is a low strip: the words go up, so the threads can be seen growing
    const high = under(at, window.innerHeight * 0.55);
    if (did === "spore") {
      endHint.current();
      return say(`A spore wakes. ${touch ? "Tap" : "Click"} another spot in the soil.`, 4200, undefined, high);
    }
    if (did === "same-spot") return say(`${touch ? "Tap" : "Click"} a second spot a little farther away in the soil.`, 2600, undefined, high);
    // base camp counts the networks, the way it counts the airships
    window.dispatchEvent(new CustomEvent("fungi:change", { detail: { n: ids.length } }));
    if (did === "cleared") return setNets(0);
    if (did === "restored") return setNets(loadForest(garden).nets.length);
    if (!latest) return;
    setNets((x) => x + 1);
    const line = `${latest.name} grew between your two spores${isNew ? `: ${latest.note}` : ""}. ${ids.length} of 3 networks found.`;
    if (isNew && ids.length === FUNGI.length) say(`${latest.name}. All three networks: the underground is talking.`, 5200, `${line} The underground is talking.`, high);
    else if (isNew) say(`${latest.name}: ${latest.note}.`, 6000, line, high);
    else announce(line);
  };

  // ---------- the village ----------
  const tapWord = touch ? "tap" : "click";
  const allKinds = useRef(false);
  const onVillage = ({ n, b, did, canUndo, kinds }: VillageNews) => {
    setVillage(n);
    setCanUndo(canUndo);
    if (did === "placed" || did === "removed" || did === "restored" || did === "cleared") {
      // base camp counts every garden's buildings
      window.dispatchEvent(new CustomEvent("village:change", { detail: { n: (did === "cleared" ? 0 : elsewhereRef.current.buildings) + n } }));
    }
    const count = plural(n, "building", "buildings");
    const wasAll = allKinds.current;
    allKinds.current = kinds.length === BUILDINGS.length;
    setKinds(kinds);
    if (did === "placed" && allKinds.current && !wasAll) setBuildMsg(`All ten kinds, ${count}. That's a village.`);
    else if (did === "placed" && b) setBuildMsg(`Placed ${b.a} ${b.name.toLowerCase()}. ${count}.`);
    else if (did === "removed" && b) setBuildMsg(`Took away the ${b.name.toLowerCase()}. ${count}.`);
    else if (did === "miss-pick") setBuildMsg(`Pick a building first, then ${tapWord} open ground.`);
    else if (did === "miss-land" && b) setBuildMsg(`The ${b.name.toLowerCase()} needs open meadow. Try the grass.`);
    else if (did === "full") setBuildMsg("Forty buildings. That's a whole village. Take one away to make room.");
    else if (did === "no-undo") setBuildMsg("Nothing left to undo.");
  };
  const root = () => document.documentElement;
  const [built, setBuilt] = useState(false); // see my forest, straight from the builder
  const seeForest = (fromBuilder = false) => {
    setOpen(false);
    setBuilt(fromBuilder);
    root().classList.remove("lg-building");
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
  };
  // the writings share one garden, and so do the book and its reader: another page of it opens with its cards in place
  const [path] = useLocation();
  const cameBy = useRef(path);
  useEffect(() => {
    if (cameBy.current === path) return;
    cameBy.current = path;
    setOpen(false);
    backToTrail();
  }, [path]);
  // Done: the village first, with the cards still out of the way
  const doneBuilding = () => {
    setPick(null);
    setHutPick(null);
    if (village) seeForest(true);
    else backToTrail();
  };
  const buildNow = () => {
    setOpen(false);
    root().classList.remove("lg-seeing");
    root().classList.add("lg-building");
    api.current?.setMode("build");
    setView("build");
    setBuildMsg(pickFirst());
    // over the sea or the sky there's nowhere to build: say where the land is (once the cards let go of the screen)
    requestAnimationFrame(() => {
      if (api.current && !api.current.landOpen()) setBuildMsg("Scroll to some green land, then pick a building.");
    });
  };
  const pickFirst = () => `Pick one, then ${tapWord} open ground.`;
  const choose = (id: string) => {
    const next = pick === id ? null : id;
    setPick(next);
    setHutPick(null);
    api.current?.pickBuilding(next);
    const b = BUILDINGS.find((x) => x.id === id)!;
    if (!next) return setBuildMsg(pickFirst());
    setBuildMsg(`${b.name}: ${b.note}. ${api.current?.landOpen() ? `Now ${tapWord} open ground.` : "Scroll to some green land for it."}`);
  };
  // the same building, placed and chosen without a pointer
  const placeForMe = () => {
    if (!pick) return setBuildMsg("Pick a building first.");
    if (!api.current?.placeSomewhere()) setBuildMsg("No open ground on screen right now. Scroll to some open land and try again.");
  };
  const selectNext = () => {
    if (!api.current?.pickNextBuilding()) setBuildMsg("No buildings on screen right now. Scroll to where you built.");
  };
  // focus follows you: into the bar, into the palette, and back to the round button you started from
  const viewed = useRef<ForestMode>("normal");
  useEffect(() => {
    if (view === "see") seeStartBtn.current?.focus({ preventScroll: true });
    else if (view === "build") tilesRef.current?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
    else if (viewed.current !== "normal") chipRef.current?.focus({ preventScroll: true });
    viewed.current = view;
  }, [view]);
  useEffect(() => {
    if (hutPick) removeBtn.current?.focus({ preventScroll: true });
  }, [hutPick]);
  // see my forest: any tap, key or scroll brings the cards back
  useEffect(() => {
    if (view !== "see") return;
    const inBar = (t: EventTarget | null) => t instanceof Node && !!seeBar.current?.contains(t);
    const onDown = (e: PointerEvent) => {
      if (inBar(e.target)) return;
      // the site bar and the footer were never hidden: a press on one of their links is meant for it
      if (e.target instanceof Element && e.target.closest("header.bar, footer")) return backToTrail();
      // the cards are back before this tap ends: its click belongs to nothing that was hidden under it
      const eat = (ev: MouseEvent) => {
        ev.preventDefault();
        ev.stopPropagation();
      };
      const over = () => window.setTimeout(() => window.removeEventListener("click", eat, true), 400);
      window.addEventListener("click", eat, { capture: true, once: true });
      window.addEventListener("pointerup", over, { once: true });
      window.addEventListener("pointercancel", over, { once: true });
      backToTrail();
    };
    const onKey = (e: KeyboardEvent) => {
      if (inBar(e.target) && ["Tab", "Shift", "Enter", " "].includes(e.key)) return;
      backToTrail();
    };
    const onScroll = (e: Event) => {
      if (e.type === "wheel" || movesLand(e)) backToTrail();
    };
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
      if (hutPick) return keepHut();
      backToTrail();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [view, hutPick]);
  const keepHut = () => {
    api.current?.closeHut();
    setHutPick(null);
    selectBtn.current?.focus({ preventScroll: true });
  };
  // the cards are out of the Tab order while they're hidden (living.css), and the site bar goes on working:
  // only the arrow back up rests, because the builder's sheet lies over it
  useEffect(() => {
    if (view === "normal") return;
    const up = document.querySelector<HTMLElement>(".to-top");
    if (!up) return;
    up.inert = true;
    return () => {
      up.inert = false;
    };
  }, [view]);
  // leaving the page never leaves the cards hidden
  useEffect(() => () => document.documentElement.classList.remove("lg-seeing", "lg-building"), []);

  // close the panel first, so it isn't covering the land it looks for; if no land
  // is on screen, walk down to the first waypoint and plant there
  const plantForMe = () => {
    closeGuide();
    requestAnimationFrame(() => {
      if (api.current?.plantSomewhere()) return;
      // the next gap between cards below where you are (the plant nudges sit in them), else the first waypoint
      const gaps = Array.from(document.querySelectorAll<HTMLElement>(".lg-clearing, .ex-plant-hint, .zep")).filter((g) => g.offsetHeight > 0 || g.classList.contains("zep"));
      const next = gaps.find((g) => g.getBoundingClientRect().top > 80);
      const target = window.scrollY < window.innerHeight ? (document.getElementById("amora") ?? next) : next;
      if (!target) return say("Scroll to a gap between the cards and tap the ground.");
      target.scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "center" });
      window.setTimeout(() => api.current?.plantSomewhere() || say("Scroll to some open land and try again."), 900);
    });
  };

  // ---------- back to the soil ----------
  const ask = () => {
    setAsking(true);
    requestAnimationFrame(() => {
      keepBtn.current?.focus({ preventScroll: true });
      // the question is the last thing in the guide: bring all of it up
      keepBtn.current?.closest(".lg-panel")?.scrollTo({ top: 1e6 });
    });
  };
  const dontClear = () => {
    setAsking(false);
    requestAnimationFrame(() => clearBtn.current?.focus({ preventScroll: true }));
  };
  const clearAll = () => {
    setElsewhere(NOTHING);
    elsewhereRef.current = NOTHING;
    api.current?.clear();
    setHere(0);
    setNote(null);
    setAsking(false);
    PLANTS.forEach((p) => shown.current.delete(p.id));
    announce("Your whole forest went back to the soil. 0 of 27 found.");
    requestAnimationFrame(() => plantBtn.current?.focus());
  };

  // the whole forest: this garden live, every other garden as it was saved
  const allPlants = elsewhere.plants + here;
  const allBuildings = elsewhere.buildings + village;
  const allNets = elsewhere.networks + nets;
  const allGardens = elsewhere.gardens + (here || village || nets ? 1 : 0);
  const kindsBuilt = new Set([...elsewhere.kinds, ...kinds]);
  const bare = open && n === PLANTS.length ? bareGardens(here || village || nets ? garden : undefined) : 0;
  const nothing = !n && !allPlants && !allBuildings && !allNets;
  // "12 plants, 2 buildings and 1 network", leaving out what there is none of
  const grown = [allPlants && plural(allPlants, "plant", "plants"), allBuildings && plural(allBuildings, "building", "buildings"), allNets && plural(allNets, "network", "networks")]
    .filter((x): x is string => !!x)
    .reduce((all, x, i, a) => (i === 0 ? x : `${all}${i === a.length - 1 ? " and " : ", "}${x}`), "");
  const up = open || counting || spot.chip;
  const noteFor = (id: string, words: string) =>
    note === id && (
      <p key={id} ref={showNote} className="lg-note" role="status">
        {words}
      </p>
    );
  const pressed = (id: string) => () => setNote((x) => (x === id ? null : id));

  return (
    <>
      <LivingGround painting={painting} garden={garden} onFound={onFound} onShip={onShip} onGreet={onGreet} onFull={onFull} onVillage={onVillage} onPickHut={setHutPick} onFungus={onFungus} apiRef={api} />
      <div ref={guideRef} className={`lg-guide${showBuild && spot.build && !open && view === "normal" ? " has-build" : ""}`} data-no-sprout>
        {/* the round buttons come first, so Tab moves from them straight into the open guide */}
        <div className="lg-dock" hidden={view !== "normal"}>
          <div className={`lg-pin${up ? "" : " is-away"}`}>
            <button
              ref={chipRef}
              type="button"
              className="lg-chip"
              aria-expanded={open}
              aria-controls="lg-panel"
              aria-label={`Food forest, ${n} of 27 plants found`}
              onClick={() => setOpen((o) => !o)}
            >
              {/* the sun of the home page, small: one ray for each of the 27 plants */}
              <svg className="lg-rays" viewBox="-24 -24 48 48" aria-hidden="true">
                {PLANTS.map((p, i) => (
                  <path key={p.id} className={lit.includes(p.id) ? "is-lit" : undefined} d="M0-20.6V-17.4" transform={`rotate(${((i * 360) / PLANTS.length).toFixed(2)})`} />
                ))}
              </svg>
              <svg className="lg-sprout" viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                <path d="M12 21v-9" />
                <path d="M12 12c0-4 3-6.5 7-6.5 0 4-3 6.5-7 6.5Z" fill="rgba(143,168,106,.45)" />
                <path d="M12 14.5c0-3-2.4-5-5.5-5 0 3 2.4 5 5.5 5Z" fill="rgba(143,168,106,.45)" />
                <path d="M7.5 21h9" />
              </svg>
              <span ref={badgeRef} className="lg-chip-n" aria-hidden="true" hidden={!lit.length}>
                {lit.length}
              </span>
            </button>
            <span className={`lg-tag lg-label${hintOn || open ? " is-off" : ""}`} aria-hidden="true">
              Food forest
            </span>
            {/* its words are set by the check above, which measures them before they show */}
            <span ref={hintRef} className={`lg-tag lg-hint${hintOn && !open ? " is-on" : ""}`} aria-hidden="true" />
          </div>
          {showBuild && !open && (
            <div className={`lg-pin lg-pin-build${spot.build ? "" : " is-away"}`}>
              <button type="button" className="lg-chip lg-build-chip" aria-label="Build a village" onClick={buildNow}>
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 11 12 4l9 7" />
                  <path d="M5 10v10h14V10" fill="rgba(143,168,106,.35)" />
                  <path d="M10 20v-5h4v5" />
                </svg>
              </button>
              <span className="lg-tag lg-label" aria-hidden="true">
                Build a village
              </span>
            </div>
          )}
        </div>
        {open && (
          <div id="lg-panel" className="lg-panel" role="region" aria-label="Your food forest">
            <div className="lg-panel-head">
              <div>
                <p className="lg-eyebrow">
                  {n} of 27 plants · {layerCount} of 9 layers
                </p>
                <p className="mpe-display lg-panel-title">Your food forest</p>
              </div>
              <button type="button" className="lg-close" onClick={closeGuide} aria-label="Close the field guide">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            </div>
            <p className="lg-say">
              {n === PLANTS.length
                ? `You found all 27. ${bare ? `Every painted page is a garden of its own, and ${bare === 1 ? "one of them is" : `${bare} of them are`} still bare.` : "Press any of them for its note."}`
                : "A food forest grows in nine layers, from tall trees down to the fungi and the wet ground. Each new plant you grow fills its place here."}
            </p>
            <div className="lg-grow" role="group" aria-label="Grow">
              {n === PLANTS.length && <SunWay garden={garden} onGo={() => setOpen(false)} />}
              <button ref={plantBtn} type="button" className={`lg-btn${n === PLANTS.length ? "" : " lg-btn-ink"}`} onClick={plantForMe}>
                Plant one for me
              </button>
              <button type="button" className="lg-btn" hidden={LITE} onClick={() => api.current?.launchSomewhere() || say("The airships fly in the sky at the top of the page.")}>
                Launch an airship
              </button>
              <button type="button" className="lg-btn" onClick={() => seeForest()}>
                See my forest
              </button>
              <button type="button" className="lg-btn" onClick={buildNow}>
                Build a village
              </button>
            </div>

            {LITE && <p className="lg-row lg-small">Light mode is on for this phone, so the sky and the sound are resting.</p>}
            <div className="lg-row lg-settings" role="group" aria-label="Settings">
              {!touch && (
                <Switch
                  on={hover}
                  set={(on) => {
                    api.current?.setHover(on);
                    setHoverState(on);
                  }}
                >
                  Plant as I move
                </Switch>
              )}
              {!LITE && canForestSound() && (
                <Switch
                  on={sound}
                  set={(on) => {
                    setForestSound(on);
                    setSound(on);
                  }}
                >
                  <span>
                    Forest sound
                    <small>each layer you plant adds a voice</small>
                  </span>
                </Switch>
              )}
              {deviceCalm ? (
                <p className="lg-small lg-calm">Your device asks for less motion, so the land holds still.</p>
              ) : (
                <Switch on={!still} set={(on) => holdStill(!on)}>
                  Drifting and swaying
                </Switch>
              )}
            </div>

            <ol className="lg-layers">
              {LAYERS.map((name, i) => {
                const mine = PLANTS.filter((p) => p.layer === i + 1);
                const has = mine.filter((p) => found.includes(p.id)).length;
                return (
                  <li key={name}>
                    <p className="lg-layer-name">
                      <b>{i + 1}</b> {name}
                      <span className={has === mine.length ? "is-full" : undefined}>
                        {has} of {mine.length}
                      </span>
                    </p>
                    <ul className="lg-plates">
                      {mine.map((p) => (
                        <Plate key={p.id} name={p.name} found={found.includes(p.id)} fresh={fresh.includes(p.id)} picked={note === p.id} onPick={pressed(p.id)}>
                          <Sprite sheet={PLANT_SHEET} rect={p.rect} w={76} h={62} />
                        </Plate>
                      ))}
                    </ul>
                    {mine.map((p) => noteFor(p.id, `${p.name}: ${p.note}.`))}
                  </li>
                );
              })}
            </ol>

            <div className="lg-row" hidden={LITE}>
              <p className="lg-layer-name">
                Sky
                <span className={ships.length === SHIPS.length ? "is-full" : undefined}>{ships.length} of 7 airships</span>
              </p>
              <ul className="lg-plates lg-plates-sky">
                {SHIPS.map((sh) => (
                  <Plate key={sh.id} name={sh.name} found={ships.includes(sh.id)} fresh={fresh.includes(sh.id)} picked={note === sh.id} onPick={pressed(sh.id)}>
                    <Sprite sheet={SHIP_SHEET} rect={sh.rect} w={66} h={46} />
                  </Plate>
                ))}
              </ul>
              {SHIPS.map((sh) => noteFor(sh.id, `${sh.name}: ${sh.note}.`))}
            </div>
            <div className="lg-row">
              <p className="lg-layer-name">
                Underground
                <span className={fungi.length === FUNGI.length ? "is-full" : undefined}>{fungi.length} of 3 networks</span>
              </p>
              <ul className="lg-plates">
                {FUNGI.map((f) => (
                  <Plate key={f.id} name={f.name} found={fungi.includes(f.id)} fresh={fresh.includes(f.id)} picked={note === f.id} onPick={pressed(f.id)}>
                    <FungusArt f={f} />
                  </Plate>
                ))}
              </ul>
              {FUNGI.map((f) => noteFor(f.id, `${f.name}: ${f.note}.`))}
              <p className="lg-small">
                {fungi.length >= FUNGI.length ? (
                  "All three. Keep linking spots in the soil, and the networks pulse as you scroll."
                ) : SHAPES[painting].soil ? (
                  `${touch ? "Tap" : "Click"} two spots in the soil at the bottom of the page, and a network grows between them.`
                ) : (
                  <>
                    This page ends at the water. The soil is at the end of{" "}
                    <Link href="/journey" className="mpe-link" onClick={() => setOpen(false)}>
                      my story
                    </Link>
                    : {tapWord} two spots there, and a network grows between them.
                  </>
                )}
              </p>
            </div>
            <div ref={villageRow} className={`lg-row lg-village${nearVillage ? " is-near" : ""}`}>
              <p className="lg-layer-name">
                Village
                <span className={kindsBuilt.size === BUILDINGS.length ? "is-full" : undefined}>{kindsBuilt.size} of 10 kinds built</span>
              </p>
              <ul className="lg-plates lg-plates-village">
                {BUILDINGS.map((b) => (
                  <Plate key={b.id} name={b.name} found={kindsBuilt.has(b.id)} fresh={fresh.includes(b.id)} picked={note === b.id} onPick={pressed(b.id)} not="Not built yet">
                    <Sprite sheet={HUT_SHEET} rect={b.rect} w={62} h={46} />
                  </Plate>
                ))}
              </ul>
              {BUILDINGS.map((b) => noteFor(b.id, `${b.name}: ${b.note}.`))}
              {!kindsBuilt.size && <p className="lg-small">Press Build a village, pick a building, then {tapWord} open ground.</p>}
            </div>
            <div className="lg-row">
              <p className="lg-layer-name">
                Films
                <span className={films.length >= FILM_COUNT ? "is-full" : undefined}>
                  {Math.min(films.length, FILM_COUNT)} of {FILM_COUNT} seen
                </span>
              </p>
              <p className="lg-small">
                {films.length >= FILM_COUNT ? "Every film in the fleet. You've seen them all." : `On the home page, ${tapWord} the screen on any airship to watch its film.`}
              </p>
            </div>
            <div className="lg-row">
              <p className="lg-layer-name">The whole forest</p>
              <p className="lg-small">
                {grown && n === PLANTS.length
                  ? `Growing right now: ${grown} in ${plural(allGardens, "garden", "gardens")}.`
                  : grown
                  ? `Every painted page is its own garden, and this guide counts them as one forest: ${grown} in ${plural(allGardens, "garden", "gardens")}.`
                  : "Every painted page is its own garden, and this guide counts them all as one forest."}
              </p>
              {trail && trail.plants > 0 && (
                <p className="lg-small lg-trail">
                  The faint plants are other travelers'. {trail.travelers > 1 ? `${trail.travelers.toLocaleString("en-US")} travelers have` : "Travelers have"} planted{" "}
                  {trail.plants.toLocaleString("en-US")} across the site so far.
                </p>
              )}
            </div>

            {!nothing && (
              <div className="lg-row lg-clear" role="group" aria-label="Clear my forest">
                {asking ? (
                  <>
                    <p className="lg-clear-q">
                      Clear {grown || "everything you found"} from every page? It all goes back to the soil for good, and the 27 start over.
                    </p>
                    <div className="lg-see-btns">
                      <button ref={keepBtn} type="button" className="lg-btn lg-btn-ink" onClick={dontClear}>
                        Keep growing
                      </button>
                      <button type="button" className="lg-btn lg-btn-bark" onClick={clearAll}>
                        Clear it all
                      </button>
                    </div>
                  </>
                ) : (
                  <button ref={clearBtn} type="button" className="lg-btn lg-btn-quiet" onClick={ask}>
                    Clear my whole forest
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        {toast && (
          <div key={toast.msg} className={`lg-toast${toast.high ? " is-high" : ""}`}>
            <p aria-hidden="true">{toast.msg}</p>
            {toast.sun && <SunWay garden={garden} onGo={() => setToast(null)} />}
          </div>
        )}
        <span ref={skyway} className="lg-skyway" aria-hidden="true" />
        <p className="sr-only" role="status" aria-live="polite">
          {heard}
        </p>
      </div>
      {view === "see" && (
        <div ref={seeBar} className="lg-see" role="region" aria-label="Your forest" data-no-sprout>
          <p className="lg-see-t">{built ? `Your village: ${plural(village, "building", "buildings")}.${keeps() ? " It'll be here when you come back." : ""}` : seeHere ? "Here's what you grew, right where you are." : "Nothing grown right here yet. This land is open."}</p>
          <p className="lg-see-s">{touch ? "Tap" : "Click"} anywhere to bring the cards back.</p>
          <div className="lg-see-btns">
            <button ref={seeStartBtn} type="button" className="lg-btn lg-btn-ink" onClick={buildNow}>
              {built ? "Keep building" : "Build here"}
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
              <p className="lg-eyebrow">{allBuildings > village ? `${village} here, ${allBuildings} in all` : plural(village, "building", "buildings")}</p>
              <p id="lg-build-title" className="mpe-display lg-build-title">
                Build the village with me
              </p>
            </div>
            <button type="button" className="lg-btn lg-btn-ink" onClick={doneBuilding}>
              Done
            </button>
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
          <div className="lg-build-actions">
            <button type="button" className="lg-btn" onClick={placeForMe} disabled={!pick}>
              Place it for me
            </button>
            <button ref={selectBtn} type="button" className="lg-btn" onClick={selectNext} disabled={!village}>
              Select a building
            </button>
            {/* never `disabled`: the last undo would drop a keyboard's focus */}
            <button ref={undoBtn} type="button" className="lg-btn" onClick={() => api.current?.undoBuilding()} aria-disabled={!canUndo}>
              Undo
            </button>
          </div>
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
            <button
              ref={removeBtn}
              type="button"
              className="lg-btn lg-btn-ink"
              onClick={() => {
                api.current?.removeBuilding(hutPick.key);
                undoBtn.current?.focus({ preventScroll: true });
              }}
            >
              Remove
            </button>
            <button type="button" className="lg-btn" onClick={keepHut}>
              Keep it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
