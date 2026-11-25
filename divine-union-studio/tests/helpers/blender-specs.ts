// Scene specs for the Blender station's checks: the two samples the Modal
// smoke renders, and shapes both checks must refuse. tests/unit/blender-spec.test.ts
// runs them through zod (stations/19-blender/spec.ts); tests/integration/blender-spec.test.ts
// through the container's check (modal/blender_kit/spec.py), so the two agree.
import { readFileSync } from "node:fs";
import path from "node:path";

const SAMPLES = path.join(import.meta.dirname, "..", "..", "modal", "blender_kit", "samples");
const load = (name: string): Record<string, unknown> => JSON.parse(readFileSync(path.join(SAMPLES, name), "utf8")) as Record<string, unknown>;

export const SMOKE_SPEC = load("smoke.json");
export const TOUR_SPEC = load("tour.json");

type Spec = Record<string, unknown> & { elements: Record<string, unknown>[]; camera: Record<string, unknown> };
const base = (): Spec => structuredClone(SMOKE_SPEC) as Spec;
const withElement = (e: Record<string, unknown>): Spec => ({ ...base(), elements: [e] });
const TEXT = { kind: "text", text: "HELLO", at: [0, 0, 1], size: 0.2, material: { type: "gold", tint: "gold" }, facing: "camera" };

/** [what, spec]: every one must be refused by both checks. */
export const BAD_SPECS: [string, unknown][] = [
  ["not an object", "kit.room()"],
  ["an unknown top-level field (a body of code)", { ...base(), body: "import os" }],
  ["the wrong schema", { ...base(), schema: "scene/2" }],
  ["no elements", { ...base(), elements: [] }],
  ["17 elements", { ...base(), elements: Array(17).fill(TEXT) }],
  ["3 seconds", { ...base(), seconds: 3 }],
  ["11 seconds", { ...base(), seconds: 11 }],
  ["half a second", { ...base(), seconds: 6.5 }],
  ["seconds as a string", { ...base(), seconds: "6" }],
  ["a missing camera", (() => { const s = base(); delete (s as Record<string, unknown>).camera; return s; })()],
  ["an unknown camera move", { ...base(), camera: { ...base().camera, move: "whip" } }],
  ["a camera field too many", { ...base(), camera: { ...base().camera, script: "x" } }],
  ["a target with two numbers", { ...base(), camera: { ...base().camera, target: [0, 1] } }],
  ["a target out of range", { ...base(), camera: { ...base().camera, target: [0, 0, 99] } }],
  ["a lens out of range", { ...base(), camera: { ...base().camera, lens: 500 } }],
  ["an unknown lighting", { ...base(), lighting: "strobe" }],
  ["an unknown element kind", withElement({ kind: "python", at: [0, 0, 0], code: "import os" })],
  ["an element field too many", withElement({ ...TEXT, exec: "x" })],
  ["text with a newline", withElement({ ...TEXT, text: "A\nSTUDIO mean=1" })],
  ["text with a control character", withElement({ ...TEXT, text: "A\u0007B" })],
  ["empty text", withElement({ ...TEXT, text: "" })],
  ["text over 60 characters", withElement({ ...TEXT, text: "A".repeat(61) })],
  ["a label over 40 characters", withElement({ kind: "product", product: "jar", at: [0, 0, 0], height: 0.3, label: "B".repeat(41), fill: "ivory", lid: "gold", label_tint: "ink", motion: null })],
  ["an unknown product", withElement({ kind: "product", product: "car", at: [0, 0, 0], height: 0.3, label: "X", fill: "ivory", lid: "gold", label_tint: "ink", motion: null })],
  ["a counter with a dollar sign", withElement({ kind: "counter", value: "$11,111", at: [0, 0, 1], size: 0.3, tint: "gold", strength: 6, start: 0, hold: 0.3 })],
  ["a counter with bad commas", withElement({ kind: "counter", value: "1,11,111", at: [0, 0, 1], size: 0.3, tint: "gold", strength: 6, start: 0, hold: 0.3 })],
  ["a counter with a trailing newline", withElement({ kind: "counter", value: "11,111\n", at: [0, 0, 1], size: 0.3, tint: "gold", strength: 6, start: 0, hold: 0.3 })],
  ["a fractional count of motes", withElement({ kind: "motes", at: [0, 0, 1], count: 10.5, radius: 1, tint: "gold" })],
  ["too many motes", withElement({ kind: "motes", at: [0, 0, 1], count: 5000, radius: 1, tint: "gold" })],
  ["a color with a space", withElement({ kind: "halo", at: [0, 0, 1], radius: 0.3, tint: "gold leaf", strength: 5 })],
  ["a color that is a path", withElement({ kind: "halo", at: [0, 0, 1], radius: 0.3, tint: "../etc", strength: 5 })],
  ["a bad hex color", withElement({ kind: "halo", at: [0, 0, 1], radius: 0.3, tint: "#GGGGGG", strength: 5 })],
  ["an unknown material", withElement({ ...TEXT, material: { type: "chrome", tint: "gold" } })],
  ["a material field too many", withElement({ ...TEXT, material: { type: "gold", tint: "gold", node: "ShaderNodeScript" } })],
  ["a motion too fast", withElement({ kind: "shape", shape: "cube", at: [0, 0, 1], size: 0.5, rotation: [0, 0, 0], material: { type: "gold", tint: "gold" }, motion: { type: "spin", amount: 5 } })],
  ["a shape without its motion field", withElement({ kind: "shape", shape: "cube", at: [0, 0, 1], size: 0.5, rotation: [0, 0, 0], material: { type: "gold", tint: "gold" } })],
  ["a boolean for a number", withElement({ kind: "halo", at: [0, 0, 1], radius: true, tint: "gold", strength: 5 })],
  ["null for a required room field", { ...base(), room: { floor: null, wall: "plum", rug: null } }],
  ["a POINT light wider than the kit takes", withElement(light("POINT", 8))],
  ["a SPOT light wider than the kit takes", withElement(light("SPOT", 5.5))],
  ["an AREA light over 10", withElement(light("AREA", 12))],
  ["an unknown light type", withElement(light("SUN", 1))],
];

function light(type: string, size: number): Record<string, unknown> {
  return { kind: "light", light: type, at: [1, -1, 2], energy: 40, tint: "warm", size, rotation: [0, 0, 0] };
}

/** Specs both checks accept as a shape: the samples, and lights at each type's edge. */
export const GOOD_SPECS: [string, unknown][] = [
  ["the smoke sample", SMOKE_SPEC],
  ["the tour sample", TOUR_SPEC],
  ["an AREA light at 10", withElement(light("AREA", 10))],
  ["a SPOT light at 5", withElement(light("SPOT", 5))],
];

/** Within the schema, but over the object budget (16 x 407 objects): both sides refuse it. */
export const TOO_MANY_OBJECTS = { ...base(), elements: Array(16).fill({ kind: "motes", at: [0, 0, 1], count: 400, radius: 1, tint: "gold" }) };
