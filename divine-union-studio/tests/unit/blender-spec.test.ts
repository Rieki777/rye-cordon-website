// The Blender station's scene spec (stations/19-blender/spec.ts): the scene
// writer returns data from a fixed vocabulary, never code. The samples parse;
// every wrong shape is refused before anything is paid for. The container
// checks the same JSON schema (modal/blender_kit/scene.schema.json), which
// must be the one this zod schema exports.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { schemaText, SCHEMA_FILE } from "../../scripts/blender-schema.ts";
import { MAX_OBJECTS, SceneSpec, colorsIn, drawnInReadingOrder, drawnText, objectCount, sceneSchemaJson } from "../../stations/19-blender/spec.ts";
import { BAD_SPECS, GOOD_SPECS, SMOKE_SPEC, TOO_MANY_OBJECTS, TOUR_SPEC } from "../helpers/blender-specs.ts";

test("the container's scene.schema.json is this schema's export (run pnpm blender:schema when it isn't)", () => {
  expect(readFileSync(SCHEMA_FILE, "utf8").replace(/\r\n/g, "\n")).toBe(schemaText());
});

test("the smoke and tour samples are scene/1 specs", () => {
  expect(SceneSpec.safeParse(SMOKE_SPEC).success).toBe(true);
  const tour = SceneSpec.parse(TOUR_SPEC);
  // The tour uses every element kind.
  expect(new Set(tour.elements.map((e) => e.kind))).toEqual(new Set(["shape", "halo", "ring", "motes", "product", "text", "light"]));
  expect(new Set(SceneSpec.parse(SMOKE_SPEC).elements.map((e) => e.kind))).toEqual(new Set(["pedestal", "product", "glow", "flower_of_life", "counter"]));
});

describe("refused shapes", () => {
  test.each(BAD_SPECS)("%s", (_what, spec) => {
    expect(SceneSpec.safeParse(spec).success).toBe(false);
  });
});

test("a light's size is bounded by its type: AREA to 10, POINT and SPOT to 5 (the kit's own limit there)", () => {
  for (const [what, s] of GOOD_SPECS) expect(SceneSpec.safeParse(s).success, what).toBe(true);
});

test("the object budget: the samples are small, and 16 elements of 400 motes is over it", () => {
  expect(objectCount(SceneSpec.parse(SMOKE_SPEC))).toBe(2 + 2 + 3 + (3 + 5 + 2 + (19 + 2) + 1));
  expect(objectCount(SceneSpec.parse(TOUR_SPEC))).toBeLessThan(MAX_OBJECTS);
  expect(objectCount(SceneSpec.parse(TOO_MANY_OBJECTS))).toBe(2 + 2 + 3 + 16 * 407);
  expect(MAX_OBJECTS).toBeLessThan(3000);
  expect(KIT).toMatch(/if n > 3000:/);
});

// ---- The schema's bounds against the kit's own (kit.py _num ranges) -----------------------

const KIT = readFileSync(path.join(import.meta.dirname, "..", "..", "modal", "blender_kit", "kit.py"), "utf8");
/** Each kit function's _num(value, "name", lo, hi) ranges with numeric bounds, in order. */
const KIT_RANGES = new Map<string, [string, number, number][]>(
  KIT.split(/^def /m)
    .slice(1)
    .map((chunk) => [chunk.slice(0, chunk.indexOf("(")), [...chunk.matchAll(/_num\([^,]+, ["'](\w+)["'], (-?[\d.]+), (-?[\d.]+)\)/g)].map((m) => [m[1]!, Number(m[2]), Number(m[3])] as [string, number, number])]),
);
const kitRange = (fn: string, name: string, nth = 0): [number, number] => {
  const r = (KIT_RANGES.get(fn) ?? []).filter(([n]) => n === name)[nth];
  if (!r) throw new Error(`kit.py ${fn} has no _num for ${name}`);
  return [r[1], r[2]];
};

type Node = { properties?: Record<string, Node>; oneOf?: Node[]; anyOf?: Node[]; items?: Node; minimum?: number; maximum?: number; const?: unknown; enum?: unknown[] };
const SCHEMA = sceneSchemaJson() as Node;
/** The variants under a union, nested ones flattened. */
const variants = (n: Node): Node[] => [...(n.oneOf ?? []), ...(n.anyOf ?? [])].flatMap((v) => (v.oneOf || v.anyOf ? variants(v) : [v]));
const element = (kind: string, light?: string): Node =>
  variants(SCHEMA.properties!.elements!.items!).find((v) => v.properties?.kind?.const === kind && (!light || v.properties?.light?.const === light || v.properties?.light?.enum?.includes(light)))!;
const range = (n: Node): [number, number] => [n.minimum!, n.maximum!];
const field = (kind: string, name: string, light?: string): [number, number] => range(element(kind, light).properties![name]!);
const top = (obj: string, name: string): [number, number] => range(variants(SCHEMA.properties![obj]!).find((v) => v.properties)?.properties![name] ?? SCHEMA.properties![obj]!.properties![name]!);
const material = (name: string): [number, number] => range(element("text").properties!.material!.properties![name]!);
const motion = (name: string): [number, number] => range(variants(element("shape").properties!.motion!).find((v) => v.properties)!.properties![name]!);

/** [what, the schema's range after build.py's transform, the kit's range]. The schema's must sit inside the kit's. */
const scale = ([lo, hi]: [number, number], k: number): [number, number] => [lo * k, hi * k];
const PAIRS: [string, [number, number], [number, number]][] = [
  ["glow radius", field("glow", "radius"), kitRange("glow", "radius")],
  ["glow strength", field("glow", "strength"), kitRange("glow", "strength")],
  ["glow breathe", field("glow", "breathe"), kitRange("glow", "breathe")],
  ["ring radius", field("ring", "radius"), kitRange("torus", "radius")],
  ["ring thickness", field("ring", "thickness"), kitRange("torus", "thickness")],
  ["ring strength", field("ring", "strength"), kitRange("emissive", "strength")],
  ["ring spin", field("ring", "spin"), kitRange("ring", "spin")],
  ["halo radius", field("halo", "radius"), kitRange("torus", "radius")],
  ["halo glow radius", scale(field("halo", "radius"), 1.4), kitRange("glow", "radius")],
  ["flower radius", field("flower_of_life", "radius"), kitRange("flower_of_life", "radius")],
  ["flower rings", field("flower_of_life", "rings"), kitRange("flower_of_life", "rings")],
  ["flower spin", field("flower_of_life", "spin"), kitRange("flower_of_life", "spin")],
  ["motes count", field("motes", "count"), kitRange("motes", "count")],
  ["motes radius", field("motes", "radius"), kitRange("motes", "radius")],
  ["cube size", field("shape", "size"), kitRange("cube", "size")],
  ["sphere radius", scale(field("shape", "size"), 0.5), kitRange("sphere", "radius")],
  ["cylinder radius", scale(field("shape", "size"), 0.5), kitRange("cylinder", "radius")],
  ["cylinder depth", field("shape", "size"), kitRange("cylinder", "depth")],
  ["torus thickness", scale(field("shape", "size"), 0.05), kitRange("torus", "thickness")],
  ["plane size", field("shape", "size"), kitRange("plane", "size")],
  ["pedestal radius", field("pedestal", "radius"), kitRange("pedestal", "radius")],
  ["pedestal height", field("pedestal", "height"), kitRange("pedestal", "height")],
  ["product height", field("product", "height"), kitRange("product", "height")],
  ["text size", field("text", "size"), kitRange("text", "size")],
  ["counter size", field("counter", "size"), kitRange("text", "size")],
  ["counter hold", field("counter", "hold"), kitRange("counter", "hold")],
  ["light energy", field("light", "energy", "AREA"), kitRange("light", "energy")],
  ["AREA light size", field("light", "size", "AREA"), kitRange("light", "size", 0)],
  ["POINT light size", field("light", "size", "POINT"), kitRange("light", "size", 1)],
  ["SPOT light size", field("light", "size", "SPOT"), kitRange("light", "size", 1)],
  ["candles count", top("candles", "count"), kitRange("candles", "count")],
  ["candles radius", top("candles", "radius"), kitRange("candles", "radius")],
  ["candles y", top("candles", "y"), kitRange("candles", "y")],
  ["camera lens", top("camera", "lens"), kitRange("camera_push", "lens")],
  ["camera fstop", top("camera", "fstop"), kitRange("camera_push", "fstop")],
  ["orbit distance", top("camera", "distance"), kitRange("camera_orbit", "distance")],
  ["orbit height", top("camera", "height"), kitRange("camera_orbit", "height")],
  ["material strength", material("strength"), kitRange("emissive", "strength")],
  ["material roughness", material("roughness"), kitRange("gold", "roughness")],
  ["spin motion", scale(motion("amount"), 0.05), kitRange("spin", "speed")],
  ["bob amount", motion("amount"), kitRange("bob", "amount")],
  ["bob period", motion("period"), kitRange("bob", "period")],
  ["breathe amount", motion("amount"), kitRange("breathe", "amount")],
];

describe("every schema bound sits inside the kit's own range, so a spec zod passes never makes the kit refuse", () => {
  test.each(PAIRS)("%s", (_what, [lo, hi], [kitLo, kitHi]) => {
    expect(lo).toBeGreaterThanOrEqual(kitLo);
    expect(hi).toBeLessThanOrEqual(kitHi);
  });
});

test("the words it draws and the colors it names come straight from the JSON", () => {
  const spec = SceneSpec.parse(SMOKE_SPEC);
  expect(drawnText(spec)).toEqual({ texts: ["THE MOST DIVINE YOGURT™"], counters: ["11,111"] });
  expect(colorsIn(spec).sort()).toEqual(["gold", "ink", "ivory", "plum"]);
  expect(drawnText(SceneSpec.parse(TOUR_SPEC)).texts).toEqual(["ELIXIR OF ADJACENCY", "FIELD KIT", "11,111 LIFETIMES"]);
  // On screen, top to bottom then left to right: the 11,111 LIFETIMES line is highest; the box (x -0.3) before the bottle.
  expect(drawnInReadingOrder(SceneSpec.parse(TOUR_SPEC))).toEqual(["11,111 LIFETIMES", "ELIXIR OF ADJACENCY", "FIELD KIT"]);
});
