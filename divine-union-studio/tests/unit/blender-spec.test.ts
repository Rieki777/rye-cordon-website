// The Blender station's scene spec (stations/19-blender/spec.ts): the scene
// writer returns data from a fixed vocabulary, never code. The samples parse;
// every wrong shape is refused before anything is paid for. The container
// checks the same JSON schema (modal/blender_kit/scene.schema.json), which
// must be the one this zod schema exports.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { schemaText, SCHEMA_FILE } from "../../scripts/blender-schema.ts";
import { SceneSpec, colorsIn, drawnText } from "../../stations/19-blender/spec.ts";
import { BAD_SPECS, SMOKE_SPEC, TOUR_SPEC } from "../helpers/blender-specs.ts";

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

test("the words it draws and the colors it names come straight from the JSON", () => {
  const spec = SceneSpec.parse(SMOKE_SPEC);
  expect(drawnText(spec)).toEqual({ texts: ["THE MOST DIVINE YOGURT™"], counters: ["11,111"] });
  expect(colorsIn(spec).sort()).toEqual(["gold", "ink", "ivory", "plum"]);
  expect(drawnText(SceneSpec.parse(TOUR_SPEC)).texts).toEqual(["ELIXIR OF ADJACENCY", "FIELD KIT", "11,111 LIFETIMES"]);
});
