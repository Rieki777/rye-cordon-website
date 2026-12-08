// The Blender station's pure parts (stations/19-blender): the cost estimate,
// the hard stop and the take's cap, /blender's arguments and the card's
// buttons, the words a spec may draw, the spec checks beyond its shape, and
// the job Modal is handed.
import { describe, expect, test } from "vitest";
import { testConfig } from "../helpers/config.ts";
import { SMOKE_SPEC } from "../helpers/blender-specs.ts";
import { blenderButton, parseBlenderArgs, parseBlenderButton } from "../../stations/19-blender/command.ts";
import {
  L40S_RATE_PER_S,
  MIN_HARD_STOP_S,
  callBudget,
  capRefusal,
  chunkCount,
  estimateClip,
  estimateStill,
  hardStop,
  longestUnderCap,
  previewStepUsd,
  secondsPerFrame,
} from "../../stations/19-blender/cost.ts";
import { sceneProblem } from "../../stations/19-blender/scene.ts";
import { SceneSpec } from "../../stations/19-blender/spec.ts";
import { cardText, modalJob, sceneErrorOf, stillFrame } from "../../stations/19-blender/station.ts";
import type { Scene, Take } from "../../stations/19-blender/take.ts";
import { CURRENCY, moneyView, specTextProblems, textProblems } from "../../stations/19-blender/texts.ts";
import { DEFAULT_ROUTES, ROUTE_NAMES } from "../../shared/providers/routes.ts";

const config = testConfig();
const LOOK = { palette: { ivory: "#F4EDE1", ink: "#1E1A16", gold: "#B08D57", greige: "#DDD5C8" }, font: "Newsreader-VF.ttf" };
const spec = (over: Record<string, unknown> = {}) => ({ ...structuredClone(SMOKE_SPEC), ...over });
const text = (t: string) => ({ kind: "text", text: t, at: [0, 0, 1], size: 0.2, material: { type: "gold", tint: "gold" }, facing: "camera" });
const counter = (value = "11,111", start = 0) => ({ kind: "counter", value, at: [0, 0, 1.5], size: 0.3, tint: "gold", strength: 6, start, hold: 0.3 });

describe("the estimate and the hard stop", () => {
  test("17 s a frame at 4K, a quarter of that at 1080x1920, scaled by samples and size", () => {
    expect(secondsPerFrame("4k")).toBe(17);
    expect(secondsPerFrame("1080")).toBe(4.25);
    expect(secondsPerFrame("1080", 24, 50)).toBeCloseTo(4.25 * 0.25 * 0.25);
  });

  test("the measured test film: 240 frames at 4K comes to about the $2.63 it cost, plus the containers' starts", () => {
    const e = estimateClip("4k", 10);
    expect(e).toMatchObject({ frames: 240, chunks: 12, gpuSeconds: 240 * 17 + 12 * 30 });
    expect(e.usd).toBeGreaterThan(2.63);
    expect(e.usd).toBeLessThan(3);
  });

  test("a 6 s clip at 1080x1920 is about 44 cents; a preview still about 3", () => {
    expect(estimateClip("1080", 6)).toMatchObject({ frames: 144, chunks: 3 });
    expect(estimateClip("1080", 6).usd).toBeCloseTo(0.44, 2);
    expect(estimateStill().usd).toBeLessThan(0.05);
  });

  test("a call's max_usd is its estimate times 1.5 (at least 90 s), never the cap", () => {
    const clip = estimateClip("1080", 6);
    expect(hardStop(clip)).toEqual({ seconds: Math.ceil(clip.gpuSeconds * 1.5), usd: Math.ceil(Math.ceil(clip.gpuSeconds * 1.5) * L40S_RATE_PER_S * 1e4) / 1e4 });
    expect(hardStop(estimateStill()).seconds).toBe(MIN_HARD_STOP_S);
    expect(hardStop(estimateClip("4k", 10)).usd).toBeCloseTo(4440 * 1.5 * L40S_RATE_PER_S, 3);
  });

  test("chunks hold about six minutes of frames, 8 to 60 each, as modal/blender_render.py plans them", () => {
    expect(chunkCount(240, 17)).toBe(12);
    expect(chunkCount(144, 4.25)).toBe(3);
    expect(chunkCount(16, 0.01)).toBe(1);
  });

  test("the route's price is the L40S container rate, and it waits longer than clip()'s 60-minute timeout", () => {
    expect(ROUTE_NAMES).toContain("blender");
    expect(DEFAULT_ROUTES.blender).toMatchObject({ provider: "modal", model: "l40s", serves: ["gpu.run"] });
    expect(DEFAULT_ROUTES.blender.price.usd).toBeCloseTo(L40S_RATE_PER_S, 8);
    expect(DEFAULT_ROUTES.blender.maxWaitMs).toBeGreaterThan(60 * 60_000);
  });
});

describe("what a call may spend: its hard stop, but never past the cap", () => {
  const clip4k = estimateClip("4k", 10);

  test("a preview step counts each scene run at its $0.25 budget cap", () => {
    expect(previewStepUsd()).toBeCloseTo(0.5 + estimateStill().usd, 4);
  });

  test("with room to spare, max_usd is the full hard stop", () => {
    expect(callBudget(estimateClip("1080", 6), 3, 0.1)).toEqual(hardStop(estimateClip("1080", 6)));
  });

  test("near the cap, max_usd is what's left (a $2.80 clip on a $3 cap may spend $2.97, not $4.20)", () => {
    const b = callBudget(clip4k, 3, 0.03)!;
    expect(b.usd).toBeCloseTo(2.97, 4);
    expect(b.usd).toBeLessThan(hardStop(clip4k).usd);
    expect(b.seconds).toBe(Math.floor(2.97 / L40S_RATE_PER_S));
    // The take can never pass its cap: what was spent plus the most this call may cost.
    expect(0.03 + b.usd).toBeLessThanOrEqual(3);
  });

  test("refused when what's left is under the estimate; the same rule for a still", () => {
    expect(callBudget(clip4k, 3, 0.3)).toBeNull();
    expect(callBudget(estimateStill(), 1, 0.99)).toBeNull();
    expect(callBudget(estimateStill(), 1, 0.95)).toEqual({ seconds: Math.floor(0.05 / L40S_RATE_PER_S), usd: 0.05 });
  });
});

describe("the cap holds the whole take", () => {
  test("a step over what's left is refused in one line that names the variable and what the take has spent", () => {
    expect(capRefusal(2.8, 3)).toBeNull();
    expect(capRefusal(3.4, 3)).toBe("Not rendering this clip: about $3.40, over the $3.00 cap (BLENDER_JOB_CAP_USD).");
    expect(capRefusal(0.44, 3, 2.7)).toBe("Not rendering this clip: about $0.44, and this take has spent $2.70, over the $3.00 cap (BLENDER_JOB_CAP_USD).");
    expect(capRefusal(0.44, 3, 2.5)).toBeNull();
    expect(capRefusal(previewStepUsd(), 3, 2.9, "making another take")).toMatch(/^Not making another take: about \$0\.\d\d, and this take has spent \$2\.90/);
    expect(capRefusal(3.4, 3)!.split("\n")).toHaveLength(1);
  });

  test("the longest length that fits what's left", () => {
    expect(longestUnderCap("4k", 3)).toBe(10);
    expect(longestUnderCap("4k", 1.5)).toBe(5);
    expect(longestUnderCap("4k", 0.5)).toBeNull();
    expect(longestUnderCap("1080", 0.5)).toBe(6);
    expect(longestUnderCap("1080", 0.5, 0.1)).toBe(5);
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
    // Whole seconds only: a half second would be refused at Modal after the scene run was paid for.
    expect(parseBlenderArgs("du 4.5s a halo")).toEqual({ error: "A clip is a whole number of seconds, 4 to 10, not 4.5 s." });
    expect(parseBlenderArgs("du 6,5s a halo")).toEqual({ error: "A clip is a whole number of seconds, 4 to 10, not 6,5 s." });
    expect(parseBlenderArgs("du 6.0s a halo")).toMatchObject({ seconds: 6 });
    expect(parseBlenderArgs("du 4k")).toMatchObject({ error: expect.stringMatching(/^Usage/) });
    expect(parseBlenderArgs(`du ${"a ".repeat(400)}`)).toMatchObject({ error: expect.stringMatching(/keep it under 600/) });
  });

  test("the card's buttons carry the version, fit Telegram's 64 bytes and read back", () => {
    const id = "01JDBLENDERTAKE0000000000A";
    const data = blenderButton("go", id, 5);
    expect(data.length).toBeLessThanOrEqual(64);
    expect(parseBlenderButton(data)).toEqual({ action: "go", takeId: id, version: 5 });
    expect(parseBlenderButton(blenderButton("redo", id, 1))).toEqual({ action: "redo", takeId: id, version: 1 });
    expect(parseBlenderButton(`bl:go:${id}`)).toBeNull();
    expect(parseBlenderButton("bl:nuke:x")).toBeNull();
  });
});

describe("the words a spec may draw", () => {
  test("Divine Union: no word that names the joke, no #satire, no cheap price, nothing of Rye, no link; made-up products pass", () => {
    expect(textProblems(["THE MOST DIVINE YOGURT™", "11,111", "Field Adjacency from $111,111"], "divine-union", config)).toEqual([]);
    const bad = textProblems(["a parody of yogurt", "#satire", "only $40", "by Rye Cordon", "bradgardens.tv", "COMEDY"], "divine-union", config);
    for (const word of [/parody/, /satire/, /price_too_plausible/, /Rye's real identity/, /link/, /comedy/i]) expect(bad.some((p) => word.test(p)), String(word)).toBe(true);
  });

  test("every lane: no real brand or person, and no string of only symbols or a currency sign", () => {
    expect(textProblems(["CHOBANI GOLD"], "regen-civics", config)).toEqual([expect.stringMatching(/real brand or person \("CHOBANI"\)/)]);
    expect(textProblems(["Oprah's favorite"], "divine-union", config)[0]).toMatch(/real brand/);
    expect(textProblems(["$"], "regen-civics", config)).toEqual(['"$" is only symbols; draw words or nothing']);
    expect(textProblems(["$$$"], "divine-union", config)).toEqual(['"$$$" is only symbols; draw words or nothing']);
    expect(textProblems(["™ • !"], "regen-civics", config)).toHaveLength(1);
    // A sincere lane isn't held to kayfabe's words.
    expect(textProblems(["a satire of nothing"], "regen-civics", config)).toEqual([]);
  });

  test("kayfabe: the words are linted joined too, so a tell split across two labels is caught", () => {
    const split = SceneSpec.parse(spec({ elements: [text("COM"), text("EDY")] }));
    expect(textProblems(["COM", "EDY"], "divine-union", config)).toEqual([]);
    expect(specTextProblems(split, "divine-union", config)).toEqual([expect.stringMatching(/^the words read together: says "comedy"/)]);
    const spaced = SceneSpec.parse(spec({ elements: [text("A HOLY"), text("PARODY")] }));
    expect(specTextProblems(spaced, "divine-union", config).length).toBeGreaterThan(0);
    // Not in a sincere lane.
    expect(specTextProblems(split, "regen-civics", config)).toEqual([]);
  });

  test("kayfabe: every order of the words is read, with and without spaces, plus the order on screen", () => {
    const at = (t: string, x: number, z: number) => ({ ...text(t), at: [x, 0, z] });
    const problems = (elements: unknown[]) => specTextProblems(SceneSpec.parse(spec({ elements })), "divine-union", config);
    // Listed in an order that reads clean; read another way, a tell or a price.
    expect(problems([text("IRE"), text("SAT")])).toEqual([expect.stringMatching(/the words read together: says "satire"/)]);
    expect(problems([text("RE"), text("TI"), text("SA")]).some((p) => /satire/.test(p))).toBe(true);
    expect(problems([text("USD"), text("ONLY 4.99")]).some((p) => /price_too_plausible/.test(p))).toBe(true);
    expect(problems([at("4.99", 0, 1), at("NOW ONLY $", 0, 1.5)]).some((p) => /price_too_plausible/.test(p))).toBe(true);
    // Fine words stay fine however they're read.
    expect(problems([text("THE MOST DIVINE"), text("YOGURT™"), counter()])).toEqual([]);
  });

  test("kayfabe: at most 3 drawn strings, counting texts, labels and counters", () => {
    const four = SceneSpec.parse(spec({ elements: [text("ONE"), text("TWO"), text("THREE"), counter()] }));
    expect(specTextProblems(four, "divine-union", config)).toEqual(["it draws 4 words or numbers; a Divine Union scene draws at most 3"]);
    // A sincere lane has no such limit.
    expect(specTextProblems(four, "regen-civics", config)).toEqual([]);
  });

  test("a price in any currency word is a price: singular and other units", () => {
    expect(moneyView("ONLY 4.99 BUCK")).toBe("ONLY 4.99 $");
    for (const s of ["ONLY 4.99 BUCK", "5 QUID", "500 RUPEES", "1 RUPEE", "20 PESOS", "3 FRANCS"]) {
      expect(textProblems([s], "divine-union", config).some((p) => /price_too_plausible/.test(p)), s).toBe(true);
    }
    for (const s of ["BUCK", "QUID", "RUPEE", "RUPEES", "yuan", "pence"]) expect(CURRENCY.test(s), s).toBe(true);
    // A price over the floor in any unit is fine.
    expect(textProblems(["111,111 RUPEES"], "divine-union", config)).toEqual([]);
  });

  test("a counter can't share the scene with a currency sign or word", () => {
    const priced = SceneSpec.parse(spec({ elements: [text("$"), counter()] }));
    expect(specTextProblems(priced, "regen-civics", config)).toContain('a counter can\'t share the scene with "$": a counting number beside a currency reads as a price');
    const usd = SceneSpec.parse(spec({ elements: [text("IN USD"), counter()] }));
    expect(specTextProblems(usd, "regen-civics", config).some((p) => /counter can't share/.test(p))).toBe(true);
    expect(specTextProblems(SceneSpec.parse(spec({ elements: [text("LIFETIMES"), counter()] })), "divine-union", config)).toEqual([]);
  });

  test("a spec is checked for shape, then colors, counters and words; Rye's length wins", () => {
    const take = { lane: "divine-union" as const, seconds: null };
    expect(sceneProblem(SMOKE_SPEC, take, LOOK, config)).toMatchObject({ scene: { title: "Golden yogurt on velvet", seconds: 4, texts: ["THE MOST DIVINE YOGURT™", "11,111"] } });
    expect(sceneProblem(SMOKE_SPEC, { ...take, seconds: 8 }, LOOK, config)).toMatchObject({ scene: { seconds: 8, spec: { seconds: 8 } } });
    expect(sceneProblem({ body: "import os" }, take, LOOK, config)).toMatchObject({ problem: expect.stringMatching(/^the spec isn't a scene\/1: /) });
    expect(sceneProblem(spec({ room: { floor: "chartreuse", wall: "plum", rug: null } }), take, LOOK, config)).toEqual({ problem: "it names colors the lane doesn't have: chartreuse" });
    expect(sceneProblem(spec({ elements: [counter("111", 500)] }), take, LOOK, config)).toEqual({ problem: "the counter starts at 500, past its value 111" });
    expect(sceneProblem(spec({ elements: [text("YOGURT #satire")] }), take, LOOK, config)).toMatchObject({ problem: expect.stringMatching(/^its words can't be drawn: "YOGURT #satire": says "satire"/) });
    // Over the object budget, though every field is in range.
    const motes = Array(16).fill({ kind: "motes", at: [0, 0, 1], count: 400, radius: 1, tint: "gold" });
    expect(sceneProblem(spec({ elements: motes }), take, LOOK, config)).toEqual({ problem: "it would make 6519 Blender objects, over 2000; use fewer motes or candles" });
    // Rye's length goes in before the check, so the spec Modal gets is the one zod passed.
    const half = sceneProblem(spec({ seconds: 4.5 }), { ...take, seconds: 6 }, LOOK, config);
    expect(half).toMatchObject({ scene: { seconds: 6, spec: { seconds: 6 } } });
    expect(sceneProblem(spec({ seconds: 4.5 }), take, LOOK, config)).toMatchObject({ problem: expect.stringMatching(/^the spec isn't a scene\/1: seconds/) });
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
  const parsed = SceneSpec.parse(spec({ seconds: 6 }));
  const scene: Scene = { spec: parsed, title: parsed.title, seconds: 6, texts: ["THE MOST DIVINE YOGURT™", "11,111"] };

  test("the spec as data, never code; the preview is half of 1080x1920 at 24 samples; the clip is the take's size at 96, 24 fps", () => {
    const preview = modalJob(take, scene, LOOK, "preview");
    expect(preview).toMatchObject({ width: 1080, height: 1920, scale: 50, samples: 24, frames: 144, fps: 24, palette: LOOK.palette, font: "Newsreader-VF.ttf" });
    expect(preview.spec).toEqual(parsed);
    expect(Object.keys(preview).sort()).toEqual(["font", "fps", "frames", "height", "palette", "samples", "scale", "seed", "spec", "width"]);
    expect(modalJob(take, scene, LOOK, "clip")).toMatchObject({ width: 2160, height: 3840, scale: 100, samples: 96, frames: 144 });
    expect(stillFrame(144)).toBe(86);
  });

  test("the card: what it is, length, size, estimate, the take's spend against the cap, the words; over the cap it says Render it will refuse", () => {
    expect(cardText(take, scene, 3, 0.12)).toBe(
      [
        "Divine Union take 1: Golden yogurt on velvet",
        "6 s at 2160x3840, about $1.69 to render. This take so far: $0.12 of its $3.00 cap.",
        'Draws: "THE MOST DIVINE YOGURT™", "11,111".',
      ].join("\n"),
    );
    expect(cardText(take, scene, 1.75, 0.12)).toMatch(/\nThat's over the cap, so Render it will refuse\. Ask again without 4k, or shorter\.$/);
    expect(cardText(take, scene, 3, 0)).not.toMatch(/—/);
  });

  test("Blender's refusal of a built scene is read back for one redraft; Modal's refusal of the spec at submit is not", () => {
    expect(sceneErrorOf(new Error("modal: blender still failed at the provider (job fc-1): Modal: scene error: no color 'x'"))).toBe("no color 'x'");
    expect(sceneErrorOf(new Error("Modal 400: spec refused: $.seconds: over 10"))).toBeNull();
    expect(sceneErrorOf(new Error("Modal 500: oops"))).toBeNull();
  });
});
