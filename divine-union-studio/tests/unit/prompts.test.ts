// W10 (docs/BUILD.md): fixed test cases for every prompt file. Each file in
// prompts/ has a case here naming the sections it must keep, the lane
// placeholders it must (or must never) carry, and the words that tie it to
// code (the critic's dimensions and fix ops, the Director's EDL ops). A
// prompt edit that drops one fails here, and a new prompt file fails until
// it has its case.
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { EdlOp } from "../../shared/edl.ts";
import { lanePrompt } from "../../shared/learning-docs.ts";
import { LANES } from "../../shared/lanes.ts";
import { CRITIC_CHECKS, CRITIC_DIMENSIONS } from "../../stations/15-qc/critic.ts";
import { CRITIC_FIX_OPS } from "../../stations/15-qc/fixes.ts";

const PROMPTS = path.join(import.meta.dirname, "..", "..", "prompts");
const PLACEHOLDERS = ["lane_name", "lane_tone", "lane_rules"] as const;
type Placeholder = (typeof PLACEHOLDERS)[number];

type Case = {
  /** The headings it keeps, in order. */
  sections: string[];
  /** Exactly these lane placeholders. */
  placeholders: Placeholder[];
  /** Words it must hold. */
  mentions?: string[];
};

const EDL_OP_NAMES = EdlOp.options.map((o) => o.shape.op.value);

const CASES: Record<string, Case> = {
  // The Blender station (stations/19-blender): the scene writer names the answer's fields and the kit's word functions.
  "blender-scene.md": {
    sections: ["# Blender scene writer", "## Inputs", "## What to return", "## The spec", "## Elements", "## Rules"],
    placeholders: ["lane_name", "lane_tone"],
    mentions: ['"schema": "scene/1"', '"elements"', '"kind": "text"', '"kind": "counter"', '"kind": "product"', "You never write code", "never a real brand", "never prices"],
  },
  "analytics.md": { sections: ["# Analytics"], placeholders: [], mentions: ["what-works.md", "Never report a metric you did not receive"] },
  "community.md": { sections: ["# Community bot"], placeholders: [], mentions: ["kayfabe.md", "real-offers.md", "sincere_belief", "money_intent", "distress"] },
  "critic.md": {
    sections: ["# Critic", "## Inputs", "## The rubric", "## Checks", "## Fix ops", "## What to return", "## Rules"],
    placeholders: ["lane_name", "lane_tone", "lane_rules"],
    mentions: [...CRITIC_DIMENSIONS, ...CRITIC_CHECKS, ...CRITIC_FIX_OPS].map((x) => `\`${x}\``).concat(["at_sec", "one concrete fix", "Reject by default"]),
  },
  "direct-revise.md": { sections: ["# Director: revise", "## Inputs", "## What to return", "## Rules"], placeholders: ["lane_name", "lane_tone", "lane_rules"], mentions: EDL_OP_NAMES.map((x) => `\`${x}\``) },
  "direct.md": { sections: ["# Director", "## Live spine, AI fills (Rye's core rule)", "## Inputs", "## What to return", "## Rules"], placeholders: ["lane_name", "lane_tone", "lane_rules"] },
  "lessons.md": { sections: ["# Lessons", "## Inputs you will be given", "## What you return", "## How to think", "## Output"], placeholders: ["lane_name", "lane_tone"] },
  "mine-chunk.md": { sections: ["# Miner: one chunk", "## Inputs", "## What to return", "## Rules"], placeholders: ["lane_name", "lane_tone", "lane_rules"] },
  "mine-judge.md": { sections: ["# Mining judge", "## Inputs", "## What to return", "## Rules"], placeholders: ["lane_name", "lane_tone"] },
  "mine-select.md": { sections: ["# Mining select", "## Inputs", "## What to return", "## Rules"], placeholders: ["lane_name", "lane_tone", "lane_rules"] },
  "order-plan.md": { sections: ["# Order planner", "## Inputs", "## What to return", "## Rules"], placeholders: ["lane_name", "lane_tone"] },
  // The router is the one cross-lane run: it never takes a lane's text.
  "order-route.md": { sections: ["# Order router", "## Inputs", "## What to return", "## Rules"], placeholders: [] },
  // M1 1.6b: the packager names every field of its answer (stations/16-package/copy.ts CopyOutput) and takes the lint retry.
  "package.md": {
    sections: ["# Packager", "## Inputs", "## How to write", "## What to return"],
    placeholders: ["lane_name", "lane_tone", "lane_rules"],
    mentions: ["`search_phrase`", "`platforms`", "`platform`", "`title`", "`description`", "`hashtags`", "`first_comment`", "`alt_text`", "first 50 characters", "lint errors"],
  },
  "shoot-sheet.md": { sections: ["# Shoot sheet"], placeholders: [], mentions: ["under 900 characters"] },
  "sort.md": { sections: ["# Sort", "## Inputs you will be given", "## What each note is", "## Stage and platform", "## Summary", "## Output"], placeholders: ["lane_name", "lane_tone"], mentions: ["taste", "process", "bug"] },
  "story-brain.md": {
    sections: ["# Story brain", "## Inputs you will be given", "## How to think", "## This lane's rules", "## Flags", "## Output", "## Canon and gaps", "## Edit decisions", "## Long-form rough cut", "## Rye's taste", "## Failure"],
    placeholders: ["lane_name", "lane_tone", "lane_rules"],
  },
};

const read = (file: string) => readFile(path.join(PROMPTS, file), "utf8");

test("every prompt file has its fixed test case, and every case its file", async () => {
  const files = (await readdir(PROMPTS)).filter((f) => f.endsWith(".md")).sort();
  expect(files).toEqual(Object.keys(CASES).sort());
});

describe.each(Object.entries(CASES))("%s", (file, c) => {
  test("keeps its sections, in order", async () => {
    const headings = (await read(file)).split(/\r?\n/).filter((l) => /^#{1,2} /.test(l));
    const found = c.sections.map((s) => headings.indexOf(s));
    expect(found.filter((i) => i < 0).length, `missing: ${c.sections.filter((_, i) => found[i]! < 0).join(", ")}`).toBe(0);
    expect([...found].sort((a, b) => a - b)).toEqual(found);
  });

  test("carries exactly its lane placeholders", async () => {
    const text = await read(file);
    const used = [...new Set([...text.matchAll(/\{\{([a-z_]+)\}\}/g)].map((m) => m[1]!))].sort();
    expect(used).toEqual([...c.placeholders].sort());
  });

  test.runIf(c.mentions?.length)("names what code depends on", async () => {
    const text = await read(file);
    for (const m of c.mentions ?? []) expect(text, m).toContain(m);
  });

  test("fills for every lane with nothing left over, and holds no em-dash", async () => {
    const text = await read(file);
    expect(text).not.toContain("—");
    if (c.placeholders.length === 0) return;
    for (const lane of LANES) {
      const filled = lanePrompt(text, { lane, rules: "" });
      expect(filled).not.toMatch(/\{\{[a-z_]+\}\}/);
      expect(filled).toContain(lane.name);
    }
  });
});
