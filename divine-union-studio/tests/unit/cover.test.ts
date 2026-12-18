// WP 1.6b: cover moments (word gaps, scored stills), the lane cover templates, the HyperFrames adapter.
import { readFile, readdir, writeFile, mkdir } from "node:fs/promises";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import { EXPLICIT_TELL } from "../../shared/absurdity.ts";
import { LANE_IDS } from "../../shared/lanes.ts";
import { TEMPLATES_DIR, buildCoverProject, coverTemplate, coverTitle, hyperframesCovers, momentOn, pickMoments, scoreFrame, spread, wordGaps } from "../../stations/16-package/cover.ts";
import { edlFixture, sixBySix, wordsOf } from "../helpers/edl.ts";

const words = wordsOf(sixBySix());
const edl = edlFixture(words);
const tall = { width: 1080, height: 1920 };

test("moments are word gaps, never mid-word, on the version's own timeline", () => {
  const gaps = wordGaps(edl, words);
  expect(gaps.length).toBeGreaterThan(10);
  for (const g of gaps) {
    const w = words.get(g.afterWord)!;
    const next = words.next(g.afterWord);
    // The gap's middle on the source is after this word and before the next.
    expect(g.timeSec).toBeGreaterThanOrEqual(0);
    if (next && next.id <= "s1:w18") expect(next.start - w.end).toBeGreaterThanOrEqual(0.08);
  }
  // A cold-open hook moves the same moment later on that version's timeline.
  const cold = { ...edl, variants: { ...edl.variants, hooks: [...edl.variants.hooks, { id: "h2", hook_card: null, open_segment: "g2" }] } };
  const m = gaps[0]!;
  expect(momentOn(cold, words, m, { hook: "h2" })).toBeGreaterThan(m.timeSec);
  expect(momentOn(cold, words, m, {})).toBe(m.timeSec);
  expect(spread(Array.from({ length: 100 }, (_, i) => i), 5)).toEqual([0, 25, 50, 74, 99]);
});

test("a sharp still with a readable face near the middle beats a soft one, a tiny face, or a face off the grid", () => {
  const face = { x: 0.38, y: 0.3, w: 0.25, h: 0.25 };
  const best = scoreFrame({ sharpness: 1, face }, tall);
  expect(best).toBeGreaterThan(scoreFrame({ sharpness: 0.3, face }, tall));
  expect(best).toBeGreaterThan(scoreFrame({ sharpness: 1, face: { x: 0.48, y: 0.3, w: 0.05, h: 0.05 } }, tall));
  expect(best).toBeGreaterThan(scoreFrame({ sharpness: 1, face: { ...face, y: 0.02 } }, tall));
  expect(best).toBeGreaterThan(scoreFrame({ sharpness: 1, face: { ...face, x: 0.75 } }, tall));
  expect(scoreFrame({ sharpness: 1, face: null }, tall)).toBe(0.4);
});

test("three moments, best first, at least 2 s apart", () => {
  const s = (t: number, score: number) => ({ moment: { afterWord: `s1:w${t}`, timeSec: t }, score });
  expect(pickMoments([s(1, 0.9), s(1.5, 0.95), s(4, 0.5), s(9, 0.7), s(10, 0.6)]).map((x) => x.moment.timeSec)).toEqual([1.5, 9, 4]);
});

test("every lane has a cover look, none says the joke, and the Divine Union look stays in its folder", () => {
  for (const lane of LANE_IDS) expect(() => coverTemplate(lane)).not.toThrow();
  expect(() => coverTemplate("seeds")).toThrow(/no cover template/);
  const files = [path.join(TEMPLATES_DIR, "shared", "cover", "index.html"), ...LANE_IDS.map((l) => path.join(TEMPLATES_DIR, l, "cover", "style.css"))];
  for (const f of files) expect(readFileSync(f, "utf8")).not.toMatch(EXPLICIT_TELL);
  // The Ministry's gold and ivory appear only in Divine Union's cover.
  const others = [path.join(TEMPLATES_DIR, "shared", "cover", "index.html"), ...LANE_IDS.filter((l) => l !== "divine-union").map((l) => path.join(TEMPLATES_DIR, l, "cover", "style.css"))];
  for (const f of others) expect(readFileSync(f, "utf8")).not.toMatch(/#B08D57|#F4EDE1|Ministry/i);
  expect(readdirSync(path.join(TEMPLATES_DIR, "divine-union", "cover"))).toEqual(["style.css"]);
});

test("the cover project: the skeleton stamped with the size and the lane's look, the still, the variables", async () => {
  const dir = path.join(process.env.TMPDIR ?? process.env.TEMP ?? "/tmp", `cover-test-${process.pid}`);
  await buildCoverProject(dir, { lane: "regen-civics", kind: "cover", width: 1080, height: 1920, still: Buffer.from("jpeg"), title: "Living fence", face: { x: 0.4, y: 0.3, w: 0.2, h: 0.2 } });
  const html = await readFile(path.join(dir, "index.html"), "utf8");
  expect(html).toContain('data-width="1080" data-height="1920"');
  expect(html).toContain('class="tall"');
  expect(html).toContain("--green: #2F5D4A");
  expect(html).not.toMatch(/\{\{[A-Z]+\}\}/);
  expect(JSON.parse(await readFile(path.join(dir, "vars.json"), "utf8"))).toEqual({ title: "Living fence", face: JSON.stringify({ x: 0.4, y: 0.3, w: 0.2, h: 0.2 }) });
  expect((await readFile(path.join(dir, "still.jpg"))).toString()).toBe("jpeg");
});

test("hyperframesCovers renders one frame of the project through 1.5's renderWindow and returns the PNG", async () => {
  const seen: { frames: number; html: string }[] = [];
  const fake = {
    async renderWindow(projectDir: string, outDir: string, opts: { frames: number }) {
      seen.push({ frames: opts.frames, html: await readFile(path.join(projectDir, "index.html"), "utf8") });
      await mkdir(outDir, { recursive: true });
      await writeFile(path.join(outDir, "frame_0001.png"), Buffer.from("png-bytes"));
      return (await readdir(outDir)).map((f) => path.join(outDir, f));
    },
  };
  const png = await hyperframesCovers(fake).renderCover({ lane: "divine-union", kind: "thumb", width: 1280, height: 720, still: Buffer.from("x"), title: "The aura tax", face: null });
  expect(png.toString()).toBe("png-bytes");
  expect(seen).toEqual([{ frames: 1, html: expect.stringContaining('class="wide"') }]);
});

test("the cover's words: the title, else the caption's first sentence, on whole words", () => {
  expect(coverTitle("The aura tax", "x")).toBe("The aura tax");
  expect(coverTitle(null, "Your aura is overdue. Pay it.")).toBe("Your aura is overdue.");
  expect(coverTitle("word ".repeat(20), "")).toBe("word word word word word word word word word word word word");
});
