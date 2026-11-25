// The Blender station's second spec check, the container's own
// (modal/blender_kit/spec.py against scene.schema.json, plus the object
// budget), on the same specs as zod (tests/unit/blender-spec.test.ts): the
// good ones pass with the same object count, every wrong shape and the
// over-budget spec are refused, so a spec the Studio accepts is never a 400
// at Modal. Needs uv (Python 3.12); skipped without it, as on the image.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { MAX_OBJECTS, SceneSpec, objectCount } from "../../stations/19-blender/spec.ts";
import { BAD_SPECS, GOOD_SPECS, TOO_MANY_OBJECTS } from "../helpers/blender-specs.ts";

const SPEC_PY = path.join(import.meta.dirname, "..", "..", "modal", "blender_kit", "spec.py");
const hasUv = spawnSync("uv", ["--version"], { encoding: "utf8" }).status === 0;

type Found = { errors: string[]; objects: number | null };

describe.skipIf(!hasUv)("spec.py agrees with zod", () => {
  test("passes the good specs with the same object count, refuses every shape zod refuses and the spec over the budget", () => {
    const specs = [...GOOD_SPECS.map(([, s]) => s), TOO_MANY_OBJECTS, ...BAD_SPECS.map(([, s]) => s)];
    const r = spawnSync("uv", ["run", "--no-project", "--python", "3.12", "python", "-I", SPEC_PY], { input: JSON.stringify(specs), encoding: "utf8", timeout: 120_000 });
    expect(r.status, r.stderr).toBe(0);
    const found = JSON.parse(r.stdout) as Found[];
    const good = found.slice(0, GOOD_SPECS.length);
    expect(good.map((f) => f.errors)).toEqual(GOOD_SPECS.map(() => []));
    expect(good.map((f) => f.objects)).toEqual(GOOD_SPECS.map(([, s]) => objectCount(SceneSpec.parse(s))));
    const budget = found[GOOD_SPECS.length]!;
    expect(budget.objects).toBe(objectCount(SceneSpec.parse(TOO_MANY_OBJECTS)));
    expect(budget.objects).toBeGreaterThan(MAX_OBJECTS);
    expect(budget.errors).toEqual([`$: makes ${budget.objects} objects, over ${MAX_OBJECTS}`]);
    const bad = found.slice(GOOD_SPECS.length + 1);
    expect(BAD_SPECS.filter((_, i) => bad[i]!.errors.length === 0).map(([what]) => what)).toEqual([]);
    expect(BAD_SPECS.filter(([, s]) => SceneSpec.safeParse(s).success).map(([what]) => what)).toEqual([]);
  });
});
