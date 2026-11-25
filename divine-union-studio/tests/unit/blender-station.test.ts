// The Blender station's pure parts (stations/19-blender): the cost estimate
// and the cap's one-line refusal, /blender's arguments and the card's
// buttons, the words a scene may draw, and the job Modal is handed.
import { describe, expect, test } from "vitest";
import { testConfig } from "../helpers/config.ts";
import { blenderButton, parseBlenderArgs, parseBlenderButton } from "../../stations/19-blender/command.ts";
import { L40S_RATE_PER_S, capRefusal, chunkCount, estimateClip, estimateStill, longestUnderCap, secondsPerFrame } from "../../stations/19-blender/cost.ts";
import { sceneProblem } from "../../stations/19-blender/scene.ts";
import { cardText, modalJob, sceneErrorOf, stillFrame } from "../../stations/19-blender/station.ts";
import type { Take } from "../../stations/19-blender/take.ts";
import { textProblems } from "../../stations/19-blender/texts.ts";
import { ROUTE_NAMES, DEFAULT_ROUTES } from "../../shared/providers/routes.ts";

describe("the estimate", () => {
  test("17 s a frame at 4K, a quarter of that at 1080x1920, scaled by samples and size", () => {
    expect(secondsPerFrame("4k")).toBe(17);
    expect(secondsPerFrame("1080")).toBe(4.25);
    expect(secondsPerFrame("1080", 24, 50)).toBeCloseTo(4.25 * 0.25 * 0.25);
  });

  test("the measured test film: 240 frames at 4K comes to about the $2.63 it cost, plus the containers' starts", () => {
    const e = estimateClip("4k", 10);
    expect(e).toMatchObject({ frames: 240, chunks: 12, gpuSeconds: 240 * 17 + 12 * 30 });
    expect(e.usd).toBeCloseTo(4440 * L40S_RATE_PER_S, 4);
    expect(e.usd).toBeGreaterThan(2.63);
    expect(e.usd).toBeLessThan(3);
  });

  test("a 6 s clip at 1080x1920 is about 44 cents; a preview still about 3", () => {
    expect(estimateClip("1080", 6)).toMatchObject({ frames: 144, chunks: 3 });
    expect(estimateClip("1080", 6).usd).toBeCloseTo(0.44, 2);
    expect(estimateStill().usd).toBeLessThan(0.05);
  });

  test("chunks hold about six minutes of frames, 8 to 60 each, as modal/blender_render.py plans them", () => {
    expect(chunkCount(240, 17)).toBe(12);
    expect(chunkCount(144, 4.25)).toBe(3);
    expect(chunkCount(16, 0.01)).toBe(1);
  });

  test("the route's price is the same L40S container rate", () => {
    expect(ROUTE_NAMES).toContain("blender");
    expect(DEFAULT_ROUTES.blender).toMatchObject({ provider: "modal", model: "l40s", serves: ["gpu.run"] });
    expect(DEFAULT_ROUTES.blender.price.usd).toBeCloseTo(L40S_RATE_PER_S, 8);
  });
});

describe("the cap", () => {
  test("a job over it is refused in one line that names the variable", () => {
    expect(capRefusal(2.8, 3)).toBeNull();
    expect(capRefusal(3.4, 3)).toBe("Not rendering this clip: about $3.40, over the $3.00 cap (BLENDER_JOB_CAP_USD).");
    expect(capRefusal(3.4, 3)!.split("\n")).toHaveLength(1);
  });

  test("the longest length that fits", () => {
    expect(longestUnderCap("4k", 3)).toBe(10);
    expect(longestUnderCap("4k", 1.5)).toBe(5);
    expect(longestUnderCap("4k", 0.5)).toBeNull();
    expect(longestUnderCap("1080", 0.5)).toBe(6);
  });
});

describe("/blender's arguments", () => {
  test("a lane tag and a brief: 1080x1920, the writer picks the length", () => {
    expect(parseBlenderArgs("du a jar of THE MOST DIVINE YOGURT on ivory velvet")).toEqual({
      lane: "divine-union",
      size: "1080",
      seconds: null,
      fill: null,
      brief: "a jar of THE MOST DIVINE YOGURT on ivory velvet",
    });
  });

  test("#du, 4k and a length in any order before the brief; civics is Regen Civics", () => {
    expect(parseBlenderArgs("#du 8s 4k a halo")).toMatchObject({ lane: "divine-union", size: "4k", seconds: 8, brief: "a halo" });
    expect(parseBlenderArgs("civics 4K 5sec a seed of life")).toMatchObject({ lane: "regen-civics", size: "4k", seconds: 5, brief: "a seed of life" });
  });

  test("for 14-2 f1 aims it at a fill, and the brief may then be empty; 'for' starting a brief is the brief", () => {
    expect(parseBlenderArgs("du for 14-2 f1")).toMatchObject({ fill: { ref: { seq: 14, code: "2" }, fillId: "f1" }, brief: "" });
    expect(parseBlenderArgs("du 4k for 14-2 f3 golden motes")).toMatchObject({ size: "4k", fill: { fillId: "f3" }, brief: "golden motes" });
    expect(parseBlenderArgs("du for the altar, a halo")).toMatchObject({ fill: null, brief: "for the altar, a halo" });
    expect(parseBlenderArgs("du for 14-2 a halo")).toEqual({ error: "Aim it at a fill like this: for 14-2 f1 (the piece, then its fill)." });
  });

  test("refusals: no lane, an unknown lane, a length outside 4 to 10 s, no brief, a brief too long", () => {
    expect(parseBlenderArgs("")).toMatchObject({ error: expect.stringMatching(/^Usage: \/blender du/) });
    expect(parseBlenderArgs("cats a halo")).toMatchObject({ error: expect.stringMatching(/^No lane "cats"/) });
    expect(parseBlenderArgs("du 12s a halo")).toEqual({ error: "A clip is 4 to 10 s, not 12 s." });
    expect(parseBlenderArgs("du 3s a halo")).toEqual({ error: "A clip is 4 to 10 s, not 3 s." });
    expect(parseBlenderArgs("du 4k")).toMatchObject({ error: expect.stringMatching(/^Usage/) });
    expect(parseBlenderArgs(`du ${"a ".repeat(400)}`)).toMatchObject({ error: expect.stringMatching(/keep it under 600/) });
  });

  test("the card's buttons fit Telegram's 64 bytes and read back", () => {
    const id = "01JDBLENDERTAKE0000000000A";
    const data = blenderButton("go", id, 5);
    expect(data.length).toBeLessThanOrEqual(64);
    expect(parseBlenderButton(data)).toEqual({ action: "go", takeId: id, version: 5 });
    expect(parseBlenderButton(blenderButton("redo", id, 1))).toEqual({ action: "redo", takeId: id, version: 1 });
    expect(parseBlenderButton(`bl:go:${id}`)).toBeNull();
    expect(parseBlenderButton("bl:nuke:x")).toBeNull();
    expect(parseBlenderButton("rx:abc")).toBeNull();
  });
});

describe("the words a scene may draw", () => {
  const config = testConfig();

  test("Divine Union: no word that names the joke, no #satire, no cheap price, nothing of Rye, no link; made-up products pass", () => {
    expect(textProblems(["THE MOST DIVINE YOGURT™", "11,111", "gold", "Field Adjacency from $111,111"], "divine-union", config)).toEqual([]);
    const bad = textProblems(["a parody of yogurt", "#satire", "only $40", "by Rye Cordon", "bradgardens.tv", "COMEDY"], "divine-union", config);
    expect(bad.some((p) => /parody/.test(p))).toBe(true);
    expect(bad.some((p) => /satire/.test(p))).toBe(true);
    expect(bad.some((p) => /price_too_plausible/.test(p))).toBe(true);
    expect(bad.some((p) => /Rye's real identity/.test(p))).toBe(true);
    expect(bad.some((p) => /link/.test(p))).toBe(true);
    expect(bad.some((p) => /comedy/i.test(p))).toBe(true);
  });

  test("every lane: no real brand or person", () => {
    expect(textProblems(["CHOBANI GOLD"], "regen-civics", config)).toEqual([expect.stringMatching(/real brand or person \("CHOBANI"\)/)]);
    expect(textProblems(["Oprah's favorite"], "divine-union", config)[0]).toMatch(/real brand/);
    // A sincere lane isn't held to kayfabe's words.
    expect(textProblems(["a satire of nothing"], "regen-civics", config)).toEqual([]);
  });

  test("a scene is checked by the validator first, then its words", () => {
    const ok = { title: "t", seconds: 6, texts: ["THE MOST DIVINE YOGURT™"], body: 'kit.product(label="THE MOST DIVINE YOGURT™")' };
    expect(sceneProblem(ok, { lane: "divine-union" }, config)).toEqual({ strings: ["THE MOST DIVINE YOGURT™"] });
    expect(sceneProblem({ ...ok, body: "import os" }, { lane: "divine-union" }, config)).toEqual({ problem: "the body broke the rules: import os isn't allowed" });
    expect(sceneProblem({ ...ok, body: 'kit.text("a #satire")' }, { lane: "divine-union" }, config)).toMatchObject({ problem: expect.stringMatching(/^its words can't be drawn: "a #satire"/) });
    // A word the writer says it draws is linted too, even when it isn't in the body.
    expect(sceneProblem({ ...ok, texts: ["only $9"] }, { lane: "divine-union" }, config)).toMatchObject({ problem: expect.stringMatching(/price_too_plausible/) });
  });
});

describe("what Modal is handed, and the card", () => {
  const take: Take = {
    id: "01JDBLENDERTAKE0000000000A",
    lane: "divine-union",
    brief: "a jar",
    size: "4k",
    seconds: null,
    fill: null,
    version: 1,
    status: "previewed",
    scene: null,
    previewKey: null,
    clipKey: null,
    stillUsd: 0.03,
    clipUsd: null,
    note: null,
    createdAt: "2026-11-24T00:00:00Z",
  };
  const scene = { title: "Golden yogurt", seconds: 6, texts: ["THE MOST DIVINE YOGURT™"], body: "kit.room()", strings: ["THE MOST DIVINE YOGURT™"] };
  const look = { palette: { gold: "#B08D57" }, font: "Newsreader-VF.ttf" };

  test("the preview is half of 1080x1920 at 24 samples; the clip is the take's size at 96, 24 fps", () => {
    expect(modalJob(take, scene, look, "preview")).toMatchObject({ width: 1080, height: 1920, scale: 50, samples: 24, frames: 144, fps: 24, texts: scene.strings, palette: look.palette });
    expect(modalJob(take, scene, look, "clip")).toMatchObject({ width: 2160, height: 3840, scale: 100, samples: 96, frames: 144 });
    expect(stillFrame(144)).toBe(86);
  });

  test("the card: what it is, length, size, estimate, cap, still cost, the words; over the cap it says Render it will refuse", () => {
    expect(cardText(take, scene, 3)).toBe(
      [
        "Divine Union, take 1: Golden yogurt",
        "6 s at 2160x3840, about $1.69 to render (cap $3.00). This still: $0.03.",
        'Draws: "THE MOST DIVINE YOGURT™".',
      ].join("\n"),
    );
    expect(cardText(take, scene, 1)).toMatch(/\nThat's over the cap, so Render it will refuse\. Redo, or ask again shorter or without 4k\.$/);
    expect(cardText(take, scene, 3)).not.toMatch(/—/);
  });

  test("Blender's own refusal is read back for one redraft", () => {
    expect(sceneErrorOf(new Error("modal: blender still failed at the provider (job fc-1): Modal: scene error: NameError: name 'x' is not defined (line 3)"))).toBe("NameError: name 'x' is not defined (line 3)");
    expect(sceneErrorOf(new Error("Modal 400: scene refused: import os isn't allowed"))).toBe("import os isn't allowed");
    expect(sceneErrorOf(new Error("Modal 500: oops"))).toBeNull();
  });
});
