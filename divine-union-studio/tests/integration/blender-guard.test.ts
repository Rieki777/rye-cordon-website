// The Blender station's second check, Python's own (modal/blender_kit/guard.py),
// on the same bodies as the TypeScript one (tests/unit/blender-validate.test.ts):
// the good body passes and every way out is refused. Needs uv (Python 3.12);
// skipped without it, as on the image, which never runs scene code.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { GOOD, MALICIOUS } from "../helpers/blender-samples.ts";

const GUARD = path.join(import.meta.dirname, "..", "..", "modal", "blender_kit", "guard.py");
const hasUv = spawnSync("uv", ["--version"], { encoding: "utf8" }).status === 0;

describe.skipIf(!hasUv)("guard.py on Python's own AST", () => {
  test("passes the kit body and refuses every way out the TypeScript check refuses", () => {
    const bodies = [GOOD, ...MALICIOUS.map(([, b]) => b)];
    const r = spawnSync("uv", ["run", "--no-project", "--python", "3.12", "python", "-I", GUARD], { input: JSON.stringify(bodies), encoding: "utf8", timeout: 120_000 });
    expect(r.status, r.stderr).toBe(0);
    const found = JSON.parse(r.stdout) as string[][];
    expect(found[0]).toEqual([]);
    const missed = MALICIOUS.filter((_, i) => found[i + 1]!.length === 0).map(([what]) => what);
    expect(missed).toEqual([]);
  });
});
