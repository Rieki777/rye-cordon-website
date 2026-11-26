/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The painted art: watercolor crowns, ponds, roofs and small plants, kept in
 * a few atlases under /images/space/ (see atlas.ts for where each one sits).
 * A map first paints itself with quick plain shapes, asks for the atlases its
 * season needs, and swaps the paintings in when they arrive. Each atlas is
 * downloaded once and cut into its paintings in the browser, so a map with a
 * thousand trees draws a thousand small pictures and never clips or turns a
 * large one. If an atlas never arrives, the map draws itself fully in shapes.
 * Print (ink) never uses the art, and a page rendered to a string has none,
 * so the drawn shapes are always the ground truth.
 */

import { useEffect, useMemo, useState } from "react";
import type { Season } from "@shared/wedding/types";
import { SPRITES, type AtlasKey, type Sprite } from "./atlas";
import { n2 } from "./palette";

const BASE = "/images/space/";

/** What a map has to paint with right now. A new object only when something has arrived. */
export interface Art {
  /** each painting that is ready, by name, as an address the browser can draw */
  cut: Record<string, string>;
  /** the meadow wash for this season, once it has loaded */
  ground?: string;
  /** more art is on its way: draw quick shapes for now, the paintings will replace them */
  wait: boolean;
}

type State = "loading" | "ok" | "bad";
/** every picture asked for so far, by file name without its extension */
const seen = new Map<string, State>();
/** the paintings cut from each atlas file */
const cuts = new Map<string, Record<string, string>>();
const waiting = new Set<() => void>();
const tell = () => waiting.forEach((f) => f());

function loadPicture(file: string): Promise<HTMLImageElement> {
  return new Promise((ok, bad) => {
    const im = new Image();
    im.decoding = "async";
    im.onload = () => ok(im);
    im.onerror = () => bad(new Error(file));
    im.src = `${BASE}${file}.webp`;
  });
}

/** Round things (crowns) are cut four ways, turned and mirrored, so a map never has to turn a picture as it draws. */
const ROUND = new Set(["broad", "shrub", "conifer", "bare", "blossom", "gate", "loghive"]);
/** Patches of garden and forest floor can lie any way round too. */
const turnsEveryWay = (kind: string) => ROUND.has(kind) || kind === "cover" || kind === "herb" || kind.startsWith("poly-") || kind.startsWith("annual-") || kind.startsWith("floor-");
export const TURNS = 4;

/** A needle tree is a star: a quarter turn leaves it looking the same. So its copies are turned by odd angles instead. */
const NEEDLE_TURNS = [0, 23, 47, 68];
/** How much wider the square is that holds a picture turned by `deg` degrees. */
/** Room round a needle tree for its shadow. */
const NEEDLE_PAD = 1.1;
const turnedGrow = (deg: number) => Math.abs(Math.cos((deg * Math.PI) / 180)) + Math.abs(Math.sin((deg * Math.PI) / 180));

function cutOne(im: HTMLImageElement, s: Sprite, k: number, turn: number): Promise<string> {
  const [x, y, w, h] = s.r;
  const sw = Math.round(w * k);
  const sh = Math.round(h * k);
  const canvas = document.createElement("canvas");
  if (s.k === "conifer") {
    const deg = NEEDLE_TURNS[turn % NEEDLE_TURNS.length];
    const side = Math.ceil(Math.max(sw, sh) * turnedGrow(deg) * NEEDLE_PAD);
    // the tree alone first: turned, and warmed from blue-green toward the forest green of its neighbors, so a wood of them is never a field of dark stars
    const tree = document.createElement("canvas");
    tree.width = side;
    tree.height = side;
    const tc = tree.getContext("2d");
    canvas.width = side;
    canvas.height = side;
    const ctx = canvas.getContext("2d");
    if (!tc || !ctx) return Promise.reject(new Error("no canvas"));
    tc.translate(side / 2, side / 2);
    tc.rotate((deg * Math.PI) / 180);
    tc.drawImage(im, x * k, y * k, w * k, h * k, -sw / 2, -sh / 2, sw, sh);
    tc.setTransform(1, 0, 0, 1, 0, 0);
    tc.globalCompositeOperation = "source-atop";
    tc.fillStyle = "rgba(104, 146, 84, 0.34)";
    tc.fillRect(0, 0, side, side);
    // then laid down with the same soft shadow the leafy crowns cast
    ctx.shadowColor = "rgba(46, 58, 34, 0.3)";
    ctx.shadowBlur = side * 0.035;
    ctx.shadowOffsetX = side * 0.028;
    ctx.shadowOffsetY = side * 0.038;
    ctx.drawImage(tree, 0, 0);
    return packed(canvas);
  }
  canvas.width = turn === 1 ? sh : sw;
  canvas.height = turn === 1 ? sw : sh;
  const pen = canvas.getContext("2d");
  if (!pen) return Promise.reject(new Error("no canvas"));
  if (turn === 1) pen.setTransform(0, 1, -1, 0, sh, 0);
  else if (turn === 2) pen.setTransform(-1, 0, 0, -1, sw, sh);
  else if (turn === 3) pen.setTransform(-1, 0, 0, 1, sw, 0);
  pen.drawImage(im, x * k, y * k, w * k, h * k, 0, 0, sw, sh);
  return packed(canvas);
}

function packed(canvas: HTMLCanvasElement): Promise<string> {
  // WebP is packed off the main thread where the browser can; one that cannot falls back to PNG by itself. A little under full quality keeps each picture small.
  // The picture is handed on as a data address, not a blob address: a thousand crowns changing their picture
  // at once (a new season) is far quicker that way, because the browser has nothing to fetch.
  return new Promise((ok, bad) =>
    canvas.toBlob(
      (blob) => {
        if (!blob) return bad(new Error("no picture"));
        const reader = new FileReader();
        reader.onload = () => ok(String(reader.result));
        reader.onerror = () => bad(new Error("no picture"));
        reader.readAsDataURL(blob);
      },
      "image/webp",
      0.9,
    ),
  );
}

/** Download one atlas and cut it into its paintings. */
async function fetchAtlas(key: AtlasKey, small: boolean) {
  const file = small ? `${key}-sm` : key;
  if (seen.has(file)) return;
  seen.set(file, "loading");
  try {
    const im = await loadPicture(file);
    const out: Record<string, string> = {};
    const jobs: Promise<void>[] = [];
    for (const name in SPRITES) {
      const s = SPRITES[name];
      if (s.a !== key) continue;
      const turns = turnsEveryWay(s.k) ? TURNS : 1;
      for (let t = 0; t < turns; t++) {
        jobs.push(
          cutOne(im, s, small ? 0.5 : 1, t).then((url) => {
            out[t ? `${name}~${t}` : name] = url;
          }),
        );
      }
    }
    await Promise.all(jobs);
    cuts.set(file, out);
    seen.set(file, "ok");
  } catch {
    seen.set(file, "bad");
  }
  tell();
}

function fetchGround(file: string) {
  if (seen.has(file)) return;
  seen.set(file, "loading");
  loadPicture(file).then(
    () => {
      seen.set(file, "ok");
      tell();
    },
    () => {
      seen.set(file, "bad");
      tell();
    },
  );
}

const SEASON_ATLASES: Record<Season, AtlasKey[]> = {
  spring: ["leaf", "evergreen", "blossom", "things", "plants", "homes", "garden-spring"],
  summer: ["leaf", "evergreen", "things", "plants", "homes", "garden-summer"],
  autumn: ["autumn", "evergreen", "things", "plants", "homes", "garden-autumn"],
  winter: ["winter", "evergreen", "things", "plants", "homes", "garden-winter"],
};

const canPaint = typeof document !== "undefined" && typeof Image !== "undefined";

/** The files one season needs at one size: its atlases, then its meadow. */
function filesFor(season: Season, big: boolean, dry: boolean): string[] {
  const size = big ? "" : "-sm";
  return [...SEASON_ATLASES[season].map((key) => `${key}${size}`), `meadow-${dry ? "dry-" : ""}${season}${size}`];
}
const settled = (files: string[]) => files.every((f) => seen.get(f) === "ok" || seen.get(f) === "bad");

/**
 * The art for one map. `screenPx` is how wide the map is on the glass, in
 * device pixels, counting zoom: a small map asks for the half-size atlases,
 * and the full ones come only when someone zooms in or has a large screen.
 * `dry` asks for the golden grass of a dry country in place of the green meadow.
 * The art arrives all at once, when every picture of the season is in, so a
 * large map repaints its plants once and not once per atlas.
 */
export function useArt(season: Season, ink: boolean, screenPx: number, dry = false): Art | null {
  const [, bump] = useState(0);
  const big = screenPx > 2000;
  const on = canPaint && !ink;
  useEffect(() => {
    if (!on) return;
    const wake = () => bump((n) => n + 1);
    waiting.add(wake);
    for (const key of SEASON_ATLASES[season]) void fetchAtlas(key, !big);
    fetchGround(`meadow-${dry ? "dry-" : ""}${season}${big ? "" : "-sm"}`);
    return () => {
      waiting.delete(wake);
    };
  }, [season, on, big, dry]);
  // the size asked for when it is all in, else the other size if that one is, else nothing yet
  const first = filesFor(season, big, dry);
  const second = filesFor(season, !big, dry);
  const files = !on ? null : settled(first) ? first : settled(second) && second.some((f) => seen.get(f) === "ok") ? second : null;
  const sig = !on ? "off" : files ? files.filter((f) => seen.get(f) === "ok").join("|") : "wait";
  return useMemo(() => {
    if (!on) return null;
    if (!files) return { cut: {}, wait: true };
    const cut: Record<string, string> = {};
    let ground: string | undefined;
    for (const file of files) {
      if (seen.get(file) !== "ok") continue;
      if (file.startsWith("meadow-")) ground = `${BASE}${file}.webp`;
      else Object.assign(cut, cuts.get(file));
    }
    return { cut, ground, wait: false };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
}

/* ---------------- choosing a painting ---------------- */

const rgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
interface Entry {
  name: string;
  s: Sprite;
  c: [number, number, number];
  /** the family it belongs to: its name without the last number */
  tone: string;
}
const BY_KIND = new Map<string, Entry[]>();
for (const name in SPRITES) {
  const s = SPRITES[name];
  const list = BY_KIND.get(s.k) ?? [];
  list.push({ name, s, c: rgb(s.c), tone: name.slice(0, name.lastIndexOf(".")) });
  BY_KIND.set(s.k, list);
}

/** The paintings of each kind that this art holds, worked out once per art. */
const READY = new WeakMap<Art, Map<string, Entry[]>>();
function listOf(art: Art, kind: string): Entry[] {
  let kinds = READY.get(art);
  if (!kinds) READY.set(art, (kinds = new Map()));
  let list = kinds.get(kind);
  if (!list) kinds.set(kind, (list = (BY_KIND.get(kind) ?? []).filter((e) => art.cut[e.name])));
  return list;
}

/** Is there a painting by this name, ready to draw? */
export function has(art: Art | null | undefined, name: string): art is Art {
  return !!art && !!art.cut[name];
}

/** Any painting of a kind, picked by the plant's own random stream. */
export function anyOf(art: Art | null | undefined, kind: string, rnd: () => number): string | null {
  if (!art) return null;
  const list = listOf(art, kind);
  return list.length ? list[Math.floor(rnd() * list.length)].name : null;
}

/**
 * The painting of a kind whose color is closest to `color`, then one of its
 * family by the plant's own random stream. Null when nothing is close enough,
 * so an odd-colored plant keeps its drawn shape in its own true color.
 */
export function nearest(art: Art | null | undefined, kind: string, color: string, rnd: () => number, far = 62): string | null {
  if (!art) return null;
  const list = listOf(art, kind);
  if (!list.length) return null;
  const [r, g, b] = rgb(color);
  let bestD = Infinity;
  let tone = "";
  let count = 0;
  for (const e of list) {
    const d = Math.hypot((e.c[0] - r) * 0.9, e.c[1] - g, (e.c[2] - b) * 0.8);
    if (d < bestD) {
      bestD = d;
      tone = e.tone;
    }
  }
  if (bestD > far) return null;
  for (const e of list) if (e.tone === tone) count++;
  let pick = Math.floor(rnd() * count);
  for (const e of list) if (e.tone === tone && pick-- === 0) return e.name;
  return null;
}

/** A painting whose name holds one of the words in `text`: the comfrey painting for a comfrey. */
export function named(art: Art | null | undefined, kind: string, text: string): string | null {
  if (!art) return null;
  const t = text.toLowerCase();
  for (const e of listOf(art, kind)) {
    const word = e.name.slice(e.name.indexOf(".") + 1);
    if (word.length > 2 && t.includes(word)) return e.name;
  }
  return null;
}

/** The shape of a painting: its width over its height. */
export const aspectOf = (name: string) => SPRITES[name].r[2] / SPRITES[name].r[3];

interface PaintedProps {
  /** the painting's longer side, in meters. Or give both sides with `w` and `h`. */
  size?: number;
  w?: number;
  h?: number;
  /** for a round painting: which of its four turned copies to use, 0 to 3 */
  turn?: number;
  opacity?: number;
  className?: string;
  "data-layer"?: number;
  "data-r"?: number;
}

/**
 * One painting on the map, centered on a point. A plain function, so a
 * thousand trees are a thousand elements and nothing more. Given only a
 * `size`, the painting sits in a square of that size and keeps its own
 * shape inside it, so when the season changes a crown's picture, nothing
 * about its place has to change with it.
 */
export function painted(art: Art, name: string, cx: number, cy: number, { size, w, h, turn = 0, ...rest }: PaintedProps, key?: string | number) {
  const t = turn && turnsEveryWay(SPRITES[name].k) ? turn % TURNS : 0;
  const href = art.cut[t ? `${name}~${t}` : name];
  if (w === undefined || h === undefined) {
    // a needle tree turned by an odd angle sits in a wider square: it is drawn that much larger, so the tree itself keeps its size
    const side = (size ?? 1) * (SPRITES[name].k === "conifer" ? turnedGrow(NEEDLE_TURNS[t]) * NEEDLE_PAD : 1);
    return <image key={key} href={href} x={n2(cx - side / 2)} y={n2(cy - side / 2)} width={n2(side)} height={n2(side)} {...rest} />;
  }
  return <image key={key} href={href} x={n2(cx - w / 2)} y={n2(cy - h / 2)} width={n2(w)} height={n2(h)} preserveAspectRatio="none" {...rest} />;
}
