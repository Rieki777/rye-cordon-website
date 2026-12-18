// Upgrades v2 item 8: the Divine Union launch kit's docs and the look swap.
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { bioHasTell, DEFAULT_BIO_TELL, EXTRA_TELL_CANDIDATES, setExtraTells, tellsIn } from "../../shared/absurdity.ts";
import { BrandKitFile, kitErrors, readBrandFile } from "../../shared/brand.ts";
import { REPO_DOCS_DIR } from "../../shared/config.ts";
import { hasTell, lintPackageFields } from "../../shared/kayfabe.ts";
import { laneDir, laneOf } from "../../shared/lanes.ts";
import { applyLook, LOOK_FIELDS, LOOK_IDS, LooksFile, missingFonts, restyleCss, swapLook } from "../../shared/look-swap.ts";
import { COMMENT_CLASSES, draftProblem, guideReplies, TO_RYE } from "../../stations/07-community/reply.ts";
import { testConfig } from "../helpers/config.ts";

const LANE = laneDir(REPO_DOCS_DIR, laneOf("divine-union"));
const LAUNCH = path.join(LANE, "launch");
const PROJECT = path.resolve(REPO_DOCS_DIR, "..");
const STYLE = path.join(PROJECT, "stations", "14-render", "graphics", "templates", "divine-union", "style.css");
const LIMITS: Record<string, number> = { youtube: 1000, tiktok: 80, instagram: 150 };

beforeEach(() => setExtraTells(EXTRA_TELL_CANDIDATES));
afterEach(() => setExtraTells([]));

const bios = async (): Promise<[string, string][]> => {
  const md = await readFile(path.join(LAUNCH, "bios.md"), "utf8");
  return [...md.matchAll(/```bio (\w+)\r?\n([\s\S]*?)\r?\n```/g)].map((m) => [m[1]!, m[2]!]);
};

describe("bios.md", () => {
  test("a bio per platform, each with the tell, nothing that names the bit, nothing that sells, and within its limit", async () => {
    const all = await bios();
    expect(all.map(([p]) => p).sort()).toEqual(["instagram", "tiktok", "youtube"]);
    for (const [platform, bio] of all) {
      expect([platform, bioHasTell(bio, DEFAULT_BIO_TELL)]).toEqual([platform, true]);
      expect([platform, tellsIn(bio)]).toEqual([platform, []]);
      expect([platform, hasTell(bio)]).toEqual([platform, false]);
      expect([platform, lintPackageFields({ bio }).refused]).toEqual([platform, []]);
      expect([platform, bio.length <= LIMITS[platform]!]).toEqual([platform, true]);
      expect(bio).not.toContain("—");
    }
  });
});

describe("the launch docs", () => {
  test("every paragraph names a tell only to ban it, and none has an em-dash", async () => {
    for (const f of ["bios.md", "reply-guide.md", "first-nine.md", "look-swap.md"]) {
      const md = await readFile(path.join(LAUNCH, f), "utf8");
      expect([f, md.includes("—")]).toEqual([f, false]);
      for (const para of md.split(/\r?\n\s*\r?\n/)) {
        const tells = tellsIn(para).filter((t) => t !== "kayfabe");
        if (tells.length) expect([f, para.trim().slice(0, 60), /\b(?:no|never|not)\b/i.test(para)]).toEqual([f, para.trim().slice(0, 60), true]);
      }
    }
  });

  test("the reply guide's examples pass the reply lint, and its routing table covers every class that goes to Rye", async () => {
    const md = await readFile(path.join(LAUNCH, "reply-guide.md"), "utf8");
    const examples = [...md.matchAll(/\*\*Reply:\*\* "([^"]+)"/g)].map((m) => m[1]!);
    expect(examples.length).toBeGreaterThanOrEqual(5);
    for (const r of examples) expect([r, draftProblem(r, testConfig())]).toEqual([r, null]);
    const table = guideReplies(md);
    for (const cls of TO_RYE) expect([cls, table.has(cls)]).toEqual([cls, true]);
    expect(table.get("money_intent")).toBe("Nothing in our videos is for sale.");
    expect(table.get("distress")).toMatch(/988/);
    expect(table.get("minor")).toBeNull();
    // Rye's plain replies are held to the same refusals as any Divine Union field.
    for (const [cls, reply] of table) if (reply) expect([cls, lintPackageFields({ reply }).refused]).toEqual([cls, []]);
    expect([...table.keys()].every((c) => (COMMENT_CLASSES as readonly string[]).includes(c))).toBe(true);
  });

  test("the first nine: nine posts, three approved hashtags each, prices over the floor", async () => {
    const md = await readFile(path.join(LAUNCH, "first-nine.md"), "utf8");
    const posts = md.split(/\r?\n### /).slice(1);
    expect(posts).toHaveLength(9);
    const approved = ["#purewisdom", "#divineguidance", "#fieldtransmission", "#abundancebyproximity", "#11111lifetimes", "#auraeconomics", "#supremelydivine", "#sacredproximity"];
    for (const p of posts) {
      const tags = /\*\*Hashtags:\*\* (.*)/.exec(p)?.[1]?.trim().split(/\s+/) ?? [];
      expect([p.split("\n")[0], tags.length]).toEqual([p.split("\n")[0], 3]);
      for (const t of tags) expect(approved).toContain(t);
      expect(p).toMatch(/\*\*Hook:\*\*/);
      expect(p).toMatch(/\*\*Shoot:\*\*/);
      expect(lintPackageFields({ post: p }).flags.filter((f) => f.startsWith("price_too_plausible"))).toEqual([]);
    }
  });
});

describe("the look swap", () => {
  const load = async () => ({
    looks: LooksFile.parse(JSON.parse(await readFile(path.join(LAUNCH, "looks.json"), "utf8"))),
    kit: BrandKitFile.parse(JSON.parse(await readFile(path.join(LANE, "brand.json"), "utf8"))),
  });

  test("brand.json is still DRAFT", async () => {
    expect((await load()).kit.status).toBe("draft");
  });

  test("each of C, D and E makes a sound kit that changes only the look's fields and stays DRAFT", async () => {
    const { looks, kit } = await load();
    const pick = (k: BrandKitFile, f: string): unknown => f.split(".").reduce<unknown>((o, p) => (o as Record<string, unknown>)[p], k);
    const strip = (k: BrandKitFile) => {
      const c = structuredClone(k) as Record<string, unknown> & { captions: Record<string, unknown> };
      for (const f of LOOK_FIELDS) {
        if (f.startsWith("captions.")) delete c.captions[f.slice("captions.".length)];
        else delete c[f];
      }
      return c;
    };
    for (const id of LOOK_IDS) {
      const next = applyLook(kit, looks.looks[id]);
      expect(kitErrors(next)).toEqual([]);
      expect(next.status).toBe("draft");
      expect(next.version).toBe(kit.version + 1);
      expect(next.direction).toMatch(new RegExp(`^${id}-`));
      expect(next.end_card.text).toBe("The Field is at capacity. Remain adjacent.");
      expect(strip(next)).toEqual(strip(kit));
      expect(pick(next, "captions.font")).toBe(looks.looks[id].captions.font);
      expect(next.assets.filter((a) => a.kind === "font").map((a) => a.id)).toEqual(next.fonts.map((f) => f.id));
    }
  });

  test("the style sheet takes the look's families and colors", async () => {
    const { looks, kit } = await load();
    const css = restyleCss(await readFile(STYLE, "utf8"), kit, looks.looks.C);
    expect(css).toContain('"Libre Caslon Display"');
    expect(css).toContain('"DM Mono"');
    expect(css).not.toContain('"Newsreader"');
    expect(css).not.toContain('"Schibsted Grotesk"');
    expect(css).toContain("--ivory: #F3ECDF");
    expect(css).toContain("--ivory-2: rgba(243, 236, 223, 0.86)");
    expect(css).toContain("--ink-2: rgba(29, 27, 24, 0.72)");
  });

  test("swapLook refuses until the fonts are in, then writes brand.json and style.css in one step", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "du-look-"));
    try {
      const docs = path.join(tmp, "docs");
      const lane = laneDir(docs, laneOf("divine-union"));
      await mkdir(path.join(lane, "launch"), { recursive: true });
      await copyFile(path.join(LANE, "brand.json"), path.join(lane, "brand.json"));
      await copyFile(path.join(LAUNCH, "looks.json"), path.join(lane, "launch", "looks.json"));
      const style = path.join(tmp, "style.css");
      await copyFile(STYLE, style);
      const paths = { projectDir: tmp, laneDir: lane, styleCss: style };
      const before = await readFile(path.join(lane, "brand.json"), "utf8");

      const refused = await swapLook(paths, "E");
      expect(refused.ok).toBe(false);
      expect(refused.ok ? "" : refused.reason).toContain("assets/fonts/InstrumentSerif-Regular.ttf");
      expect(await readFile(path.join(lane, "brand.json"), "utf8")).toBe(before);

      const { looks } = await load();
      await mkdir(path.join(tmp, "assets", "fonts"), { recursive: true });
      for (const f of looks.looks.E.fonts) await writeFile(path.join(tmp, f.file), "font");
      expect(missingFonts(looks.looks.E, tmp)).toEqual([]);

      const dry = await swapLook(paths, "E", { dryRun: true });
      expect(dry).toMatchObject({ ok: true, wrote: false });
      expect(await readFile(path.join(lane, "brand.json"), "utf8")).toBe(before);

      const done = await swapLook(paths, "E");
      expect(done).toMatchObject({ ok: true, wrote: true, label: "The Documentary" });
      expect(done.ok && done.changed).toEqual(expect.arrayContaining(["direction", "fonts", "colors", "captions.font", "grade", "version"]));
      const kit = await readBrandFile(docs, "divine-union");
      expect(kit.direction).toMatch(/^E-documentary/);
      expect(kit.status).toBe("draft");
      expect(await readFile(style, "utf8")).toContain('"Instrument Serif"');
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});
