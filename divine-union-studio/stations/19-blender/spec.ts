// The Blender station's scene spec, `scene/1` (docs/plans/wp-blender.md).
// The scene writer returns this JSON and nothing else: a fixed vocabulary of
// kit elements with typed, bounded params. No model-written code runs
// anywhere. The container checks the same shape against
// modal/blender_kit/scene.schema.json (generated from this file by
// `pnpm blender:schema`; a unit test fails when the two differ), then
// modal/blender_kit/build.py turns it into kit calls.
import { z } from "zod";

const num = (min: number, max: number) => z.number().min(min).max(max);
const int = (min: number, max: number) => z.number().int().min(min).max(max);
/** A point in meters: x across, y away from the camera, z up. */
const Vec = z.array(num(-20, 20)).length(3);
/** Turns in degrees about x, y, z. */
const Angles = z.array(num(-360, 360)).length(3);
/** A palette name from the lane's brand.json (or the kit's few fallbacks), or "#RRGGBB". */
export const ColorKey = z.string().regex(/^(#[0-9A-Fa-f]{6}|[a-z][a-z0-9_]{0,23})$/);
/** Words on screen: printable, no control characters. */
const Words = (max: number) => z.string().min(1).max(max).regex(/^[^\u0000-\u001f\u007f]+$/);

export const MATERIALS = ["velvet", "gold", "glass", "emissive", "matte", "marble"] as const;
export const Material = z
  .object({ type: z.enum(MATERIALS), tint: ColorKey, strength: num(0, 100).optional(), roughness: num(0, 1).optional() })
  .strict();
export const Motion = z.object({ type: z.enum(["spin", "bob", "breathe"]), amount: num(0, 0.5), period: num(0.5, 30).optional() }).strict();

const at = { at: Vec };
export const Element = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("glow"), ...at, radius: num(0.05, 5), tint: ColorKey, strength: num(0, 50), breathe: num(0, 0.3) }).strict(),
  z.object({ kind: z.literal("ring"), ...at, radius: num(0.05, 5), thickness: num(0.001, 0.2), tint: ColorKey, strength: num(0, 50), tilt: num(-180, 180), spin: num(-0.1, 0.1) }).strict(),
  z.object({ kind: z.literal("halo"), ...at, radius: num(0.05, 3), tint: ColorKey, strength: num(0, 50) }).strict(),
  z
    .object({ kind: z.literal("flower_of_life"), ...at, radius: num(0.02, 2), rings: int(0, 3), tint: ColorKey, strength: num(0, 50), facing: z.enum(["camera", "up"]), spin: num(-0.05, 0.05) })
    .strict(),
  z.object({ kind: z.literal("motes"), ...at, count: int(1, 400), radius: num(0.1, 6), tint: ColorKey }).strict(),
  z
    .object({ kind: z.literal("shape"), shape: z.enum(["cube", "sphere", "cylinder", "torus", "plane"]), ...at, size: num(0.01, 10), rotation: Angles, material: Material, motion: Motion.nullable() })
    .strict(),
  z.object({ kind: z.literal("pedestal"), ...at, radius: num(0.1, 2), height: num(0.1, 2), drape: ColorKey, stone: ColorKey }).strict(),
  z
    .object({ kind: z.literal("product"), product: z.enum(["jar", "bottle", "box"]), ...at, height: num(0.05, 1.5), label: Words(40), fill: ColorKey, lid: ColorKey, label_tint: ColorKey, motion: Motion.nullable() })
    .strict(),
  z.object({ kind: z.literal("text"), text: Words(60), ...at, size: num(0.02, 2), material: Material, facing: z.enum(["camera", "up"]) }).strict(),
  z
    .object({
      kind: z.literal("counter"),
      value: z.string().regex(/^([0-9]{1,9}|[0-9]{1,3}(,[0-9]{3}){1,2})$/),
      ...at,
      size: num(0.05, 2),
      tint: ColorKey,
      strength: num(0, 50),
      start: int(0, 999999999),
      hold: num(0, 0.9),
    })
    .strict(),
  // A light's size is its panel's edge for AREA, and its bulb's spread for POINT and SPOT (the kit takes up to 5 there).
  z.discriminatedUnion("light", [
    z.object({ kind: z.literal("light"), light: z.literal("AREA"), ...at, energy: num(0, 2000), tint: ColorKey, size: num(0.01, 10), rotation: Angles }).strict(),
    z.object({ kind: z.literal("light"), light: z.enum(["POINT", "SPOT"]), ...at, energy: num(0, 2000), tint: ColorKey, size: num(0.01, 5), rotation: Angles }).strict(),
  ]),
]);
export type Element = z.infer<typeof Element>;

export const SceneSpec = z
  .object({
    schema: z.literal("scene/1"),
    title: z.string().min(1).max(60),
    seconds: int(4, 10),
    room: z.object({ floor: ColorKey, wall: ColorKey, rug: ColorKey.nullable() }).strict().nullable(),
    candles: z.object({ count: int(1, 12), radius: num(0.3, 4), y: num(0.5, 6) }).strict().nullable(),
    lighting: z.enum(["three_point", "candlelit", "hero_spot", "dim"]),
    camera: z
      .object({ move: z.enum(["push_in", "slow_push", "drift", "static", "orbit"]), target: Vec, distance: num(1.5, 10), height: num(0, 4), lens: num(18, 135), fstop: num(1, 16) })
      .strict(),
    elements: z.array(Element).min(1).max(16),
  })
  .strict();
export type SceneSpec = z.infer<typeof SceneSpec>;

/** The JSON schema the container checks with (modal/blender_kit/scene.schema.json). */
export const sceneSchemaJson = (): Record<string, unknown> => z.toJSONSchema(SceneSpec) as Record<string, unknown>;

/** Colors the kit knows without a palette (modal/blender_kit/kit.py _FALLBACK). */
export const FALLBACK_COLORS = ["ivory", "ink", "gold", "greige", "white", "black", "plum", "oxblood", "warm", "cool", "candle"] as const;

/** Every color key a spec names. */
export function colorsIn(spec: SceneSpec): string[] {
  const out = new Set<string>();
  const walk = (v: unknown, key = "") => {
    if (Array.isArray(v)) return v.forEach((x) => walk(x));
    if (v && typeof v === "object") return Object.entries(v).forEach(([k, x]) => walk(x, k));
    if (typeof v === "string" && ["tint", "floor", "wall", "rug", "drape", "stone", "fill", "lid", "label_tint"].includes(key)) out.add(v);
  };
  walk(spec);
  return [...out];
}

/**
 * The most Blender objects a spec may make. The kit refuses a scene over
 * 3,000 (kit.py _finish); this stays well under it. spec.py counts the same
 * way, so a spec over it is refused before anything is paid for.
 */
export const MAX_OBJECTS = 2000;

/** Flower of life circles at 0 to 3 rings: 1, 7, 19, 37 (3r(r+1)+1). */
const circles = (rings: number): number => 3 * rings * (rings + 1) + 1;

/** How many Blender objects the kit makes for each element (modal/blender_kit/kit.py and build.py). */
export function objectCount(spec: SceneSpec): number {
  let n = 0;
  if (spec.room) n += spec.room.rug ? 3 : 2;
  if (spec.candles) n += 3 * spec.candles.count;
  n += 2; // the camera and the empty it looks at (or turns on)
  n += { three_point: 3, candlelit: 3, hero_spot: 2, dim: 2 }[spec.lighting];
  for (const e of spec.elements) {
    switch (e.kind) {
      case "glow":
      case "halo":
        n += 2;
        break;
      case "flower_of_life":
        n += circles(e.rings) + 2;
        break;
      case "motes":
        n += 7 + e.count;
        break;
      case "pedestal":
        n += 3;
        break;
      case "product":
        n += e.product === "box" ? 3 : 5;
        break;
      default:
        n += 1;
    }
  }
  return n;
}

/** The words a spec draws: text, product labels and counters, in order. */
export function drawnText(spec: SceneSpec): { texts: string[]; counters: string[] } {
  const texts: string[] = [];
  const counters: string[] = [];
  for (const e of spec.elements) {
    if (e.kind === "text") texts.push(e.text);
    if (e.kind === "product") texts.push(e.label);
    if (e.kind === "counter") counters.push(e.value);
  }
  return { texts, counters };
}

/** Every drawn string with where it sits, in screen reading order: top to bottom, then left to right. */
export function drawnInReadingOrder(spec: SceneSpec): string[] {
  const placed: { s: string; x: number; z: number }[] = [];
  for (const e of spec.elements) {
    if (e.kind === "text") placed.push({ s: e.text, x: e.at[0]!, z: e.at[2]! });
    // A label sits a little under halfway up its product.
    if (e.kind === "product") placed.push({ s: e.label, x: e.at[0]!, z: e.at[2]! + e.height * 0.45 });
    if (e.kind === "counter") placed.push({ s: e.value, x: e.at[0]!, z: e.at[2]! });
  }
  return placed.sort((a, b) => b.z - a.z || a.x - b.x).map((p) => p.s);
}
