// The Blender station's second spec check, the container's own
// (modal/blender_kit/spec.py against scene.schema.json), on the same specs as
// zod (tests/unit/blender-spec.test.ts): the samples pass and every wrong
// shape is refused, so a spec the Studio accepts is never a 400 at Modal.
// Needs uv (Python 3.12); skipped without it, as on the image.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { SceneSpec } from "../../stations/19-blender/spec.ts";
import { BAD_SPECS, SMOKE_SPEC, TOUR_SPEC } from "../helpers/blender-specs.ts";

const SPEC_PY = path.join(import.meta.dirname, "..", "..", "modal", "blender_kit", "spec.py");
const hasUv = spawnSync("uv", ["--version"], { encoding: "utf8" }).status === 0;

describe.skipIf(!hasUv)("spec.py agrees with zod", () => {
  test("passes the samples, refuses every shape zod refuses", () => {
    const specs = [SMOKE_SPEC, TOUR_SPEC, ...BAD_SPECS.map(([, s]) => s)];
    const r = spawnSync("uv", ["run", "--no-project", "--python", "3.12", "python", "-I", SPEC_PY], { input: JSON.stringify(specs), encoding: "utf8", timeout: 120_000 });
    expect(r.status, r.stderr).toBe(0);
    const found = JSON.parse(r.stdout) as string[][];
    expect(found.slice(0, 2)).toEqual([[], []]);
    const missed = BAD_SPECS.filter((_, i) => found[i + 2]!.length === 0).map(([what]) => what);
    expect(missed).toEqual([]);
    // And zod agrees on every one.
    expect(specs.map((s) => SceneSpec.safeParse(s).success)).toEqual(found.map((f) => f.length === 0));
  });
});
