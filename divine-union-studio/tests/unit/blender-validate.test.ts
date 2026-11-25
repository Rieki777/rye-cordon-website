// The Blender station's static check (stations/19-blender/validate.ts): a kit
// body passes and hands back its strings; every way out is refused before
// anything is paid for or run. The container checks again with Python's own
// AST (modal/blender_kit/guard.py); its lists must match these.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { BARE_ONLY, DENIED_NAMES, KIT_API } from "../../stations/19-blender/kit-api.ts";
import { validateScene } from "../../stations/19-blender/validate.ts";
import { GOOD, MALICIOUS } from "../helpers/blender-samples.ts";

const GUARD = readFileSync(path.join(import.meta.dirname, "..", "..", "modal", "blender_kit", "guard.py"), "utf8");
const KIT = readFileSync(path.join(import.meta.dirname, "..", "..", "modal", "blender_kit", "kit.py"), "utf8");

test("a kit body passes, and every string in it comes back for the lint", () => {
  const res = validateScene(GOOD);
  expect(res).toEqual({ ok: true, strings: ["11,111", "THE MOST DIVINE YOGURT\u2122", "gold", "ink", "jar", "plum", "trim"] });
});

describe("refused before anything runs", () => {
  test.each(MALICIOUS)("%s", (_what, body) => {
    const res = validateScene(body);
    expect(res.ok, JSON.stringify(res)).toBe(false);
  });
});

test("the reasons name what broke, once each", () => {
  const res = validateScene("import os\nimport os\nopen('x')\nkit.os");
  expect(res.ok).toBe(false);
  if (res.ok) return;
  expect(res.problems).toEqual(["import os isn't allowed", "line 3: 'open' isn't allowed", "line 4: 'kit.os' isn't a kit function", "line 4: 'os' isn't allowed"]);
});

test("allowed bpy chains pass; ** unpacking passes; a newline inside brackets is fine", () => {
  for (const body of [
    "for o in bpy.data.objects:\n    o.hide_render = False",
    "bpy.context.scene.world.color = (0, 0, 0)",
    "bpy.ops.object.light_add(type='AREA')",
    "o = kit.cube()\nif o.type == 'MESH':\n    kit.spin(o)",
    "kit.cube(**{'size': 1})",
    "x = (1 +\n  2) @ (3)",
    "s = kit.sphere()\nkit.place(s,\n  location=(0, 0, 1))",
  ]) {
    expect(validateScene(body), body).toMatchObject({ ok: true });
  }
});

/** A Python tuple of strings or a triple-quoted block of words, by name, out of guard.py. */
function pyWords(name: string): string[] {
  const tuple = new RegExp(`${name} = \\(([\\s\\S]*?)\\)\\n`).exec(GUARD);
  if (tuple) return [...tuple[1]!.matchAll(/"([^"]+)"/g)].map((m) => m[1]!);
  const block = new RegExp(`${name} = frozenset\\("""([\\s\\S]*?)"""`).exec(GUARD);
  return block ? block[1]!.split(/\s+/).filter(Boolean) : [];
}

test("guard.py holds the same kit names and denied words, so the two checks agree", () => {
  expect(pyWords("KIT_API")).toEqual([...KIT_API]);
  expect(new Set(pyWords("DENIED_NAMES"))).toEqual(new Set(DENIED_NAMES));
  expect(new Set(/BARE_ONLY = frozenset\("([^"]+)"/.exec(GUARD)![1]!.split(" "))).toEqual(new Set(BARE_ONLY));
});

test("kit.py defines every kit name", () => {
  for (const name of KIT_API) {
    const defined = new RegExp(`^(?:def ${name}\\(|${name} = )`, "m").test(KIT);
    expect(defined, name).toBe(true);
  }
});
