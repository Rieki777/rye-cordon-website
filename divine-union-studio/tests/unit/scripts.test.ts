import { execFile } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { briefOf } from "../helpers/builders.ts";

const run = promisify(execFile);

async function validate(brief: unknown): Promise<{ code: number; out: string }> {
  const file = path.join(await mkdtemp(path.join(tmpdir(), "brief-")), "brief.json");
  await writeFile(file, JSON.stringify(brief));
  try {
    const { stdout } = await run("node", ["scripts/brief-validate.ts", file]);
    return { code: 0, out: stdout };
  } catch (err) {
    const e = err as { code: number; stderr: string };
    return { code: e.code, out: e.stderr };
  }
}

test("pnpm brief:validate passes a good brief and explains a bad one", async () => {
  const good = briefOf("01J8X0000000000000000000SC");
  expect((await validate(good)).code).toBe(0);
  const bad = await validate({ ...good, clips: [{ ...good.clips[0], title_options: ["one"] }] });
  expect(bad.code).toBe(1);
  expect(bad.out).toContain("- clips[0]: title_options must have exactly 3 entries");
});
