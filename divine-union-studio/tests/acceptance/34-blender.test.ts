// The Blender station (stations/19-blender, docs/plans/wp-blender.md), end to
// end on the fakes: /blender writes a scene (one capped Claude run on the
// lane's own files), checks it, renders a preview still on the `blender`
// route and sends the card; Render it renders the clip, keeps it under
// blender/<lane>/ and sends it back. Both paid calls are in the ledger. A
// body that breaks the rules or draws a word it can't is sent back once, then
// refused; a job over the cap is refused in one line, before and after the
// preview; Blender's own refusal gets one redraft; Redo and Drop; a take
// aimed at a piece's fill.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { getState } from "../../shared/app-state.ts";
import { jobs, pieces, spendLedger } from "../../shared/db/schema.ts";
import type { AdapterRequest, Done } from "../../shared/providers/adapter.ts";
import { DEFAULT_DOWNLOAD_CAPS } from "../../shared/providers/download.ts";
import { DEFAULT_ROUTES } from "../../shared/providers/routes.ts";
import { parseBlenderButton } from "../../stations/19-blender/command.ts";
import { L40S_RATE_PER_S } from "../../stations/19-blender/cost.ts";
import { NOT_READY } from "../../stations/19-blender/station.ts";
import { fillCandidateKey, getTake } from "../../stations/19-blender/take.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { button, command } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { madePieces } from "../helpers/resolve.ts";

const MODAL_KEYS = { tokenId: "tid", tokenSecret: "tsec", workspace: "studio", proxyTokenId: "pk-1234", proxyTokenSecret: "ps-5678" };
const PNG = Buffer.from("\x89PNG fake still");
const MP4 = Buffer.from("fake mp4 clip bytes");

const BODY = [
  'kit.room(floor="ink", wall="plum")',
  'top = kit.pedestal(location=(0, 0, 0), radius=0.4, height=0.7, drape="ivory")',
  'kit.product(kind="jar", label="THE MOST DIVINE YOGURT™", location=top, height=0.3)',
  'kit.glow(location=(0, 0.1, 1.15), radius=0.5, tint="gold", strength=4)',
  "kit.camera_push(start=(0, -3.6, 1.2), end=(0, -2.6, 1.0), target=(0, 0, 0.9), lens=50)",
].join("\n");
const scene = (over: Record<string, unknown> = {}) => success({ title: "Golden yogurt on velvet", seconds: 6, texts: ["THE MOST DIVINE YOGURT™"], body: BODY, ...over }, 0.05, 1);

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp({ config: { providers: { keys: { modal: MODAL_KEYS }, routes: DEFAULT_ROUTES, downloadCaps: DEFAULT_DOWNLOAD_CAPS } } });
  // Modal answers at once: a PNG for a still, an MP4 for a clip, with the GPU seconds it used.
  t.providers.adapters.modal.submitScript = [
    (req: AdapterRequest): Done => ({
      state: "done",
      providerJobId: `fc-${req.input.fn}`,
      outputs: [req.input.fn === "still" ? { data: PNG, contentType: "image/png" } : { data: MP4, contentType: "video/mp4" }],
      units: req.input.fn === "still" ? 41 : 690,
    }),
  ];
});
afterEach(() => t.cleanup());

const card = () => t.messenger.sent.filter((m) => m.kind === "photo").at(-1)!;
const tap = async (label: string) => {
  const b = card().opts.buttons!.flat().find((x) => x.text === label)!;
  await t.app.handle(button(b.data));
  return parseBlenderButton(b.data)!.takeId;
};

test("/blender du <brief>: a scene on the lane's own files, a preview still on the card, Render it, the clip in blender/<lane>/ and back to Rye, both paid calls in the ledger", async () => {
  t.agent.enqueue(scene());
  await t.app.handle(command("blender", "du a jar of THE MOST DIVINE YOGURT on ivory velvet in golden light"));
  expect(t.messenger.sent.at(-1)!.text).toBe("Writing a Divine Union scene. The preview still comes here in a minute or two, about $0.03.");
  await t.app.drain();

  // The scene writer: one capped run, Divine Union's files only, the brief as data.
  const run = t.agent.requests[0]!;
  expect(run).toMatchObject({ purpose: "blender_scene", lane: "divine-union", model: "test-blender-model", maxTurns: 3, maxBudgetUsd: 0.4 });
  expect(run.systemPrompt).toContain("# Blender scene writer");
  expect(run.systemPrompt).toContain("docs/lanes/divine-union/kayfabe.md");
  expect(run.systemPrompt).not.toContain("docs/lanes/regen-civics");
  expect(run.prompt).toContain('"a jar of THE MOST DIVINE YOGURT on ivory velvet in golden light"');
  expect(run.prompt).toMatch(/- gold: #[0-9A-F]{6}/i);

  // The still: the blender-render app on the `blender` route, half of 1080x1920 at 24 samples, the linted words only.
  const [still] = t.providers.adapters.modal.submits;
  expect(still!.model).toBe("l40s");
  expect(still!.input).toMatchObject({ app: "blender-render", fn: "still", input: { frame: 86, max_usd: 0.5, job: { width: 1080, height: 1920, scale: 50, samples: 24, frames: 144, fps: 24, body: BODY } } });
  const job = (still!.input.input as { job: { texts: string[]; font: string } }).job;
  expect(job.texts).toContain("THE MOST DIVINE YOGURT™");
  expect(job.font).toBe("Newsreader-VF.ttf");

  // The card: the still, what it is, its estimate and the cap, the words, three buttons.
  const c = card();
  expect(c.file!.bytes).toBe(PNG.length);
  expect(c.text).toBe(
    [
      "Divine Union, take 1: Golden yogurt on velvet",
      `6 s at 1080x1920, about $0.44 to render (cap $3.00). This still: $${(41 * L40S_RATE_PER_S).toFixed(2)}.`,
      'Draws: "THE MOST DIVINE YOGURT™".',
    ].join("\n"),
  );
  expect(c.opts.buttons!.flat().map((b) => b.text)).toEqual(["Render it", "Redo", "Drop"]);
  expect(c.text).not.toMatch(/—/);

  // Render it: the clip at the take's size, 96 samples, held to 1.25 times the cap on Modal.
  const id = await tap("Render it");
  expect(t.messenger.answers.at(-1)).toEqual({ callbackId: "cb-1", text: "Rendering." });
  expect(t.messenger.sent.at(-1)!.text).toBe("Rendering Divine Union take 1: 6 s at 1080x1920, about $0.44. It comes here in a few minutes.");
  // A second tap doesn't render twice.
  await tap("Render it");
  expect(t.messenger.answers.at(-1)).toEqual({ callbackId: "cb-1", text: "Already rendering." });
  await t.app.drain();
  const clip = t.providers.adapters.modal.submits[1]!;
  expect(t.providers.adapters.modal.submits).toHaveLength(2);
  expect(clip.input).toMatchObject({ fn: "clip", estimateSec: 702, input: { max_usd: 3.75, job: { width: 1080, height: 1920, scale: 100, samples: 96, frames: 144 } } });

  // The clip: in R2 under the lane's prefix, sent back with what it cost.
  const key = `blender/divine-union/${id}/clip-v1-1080.mp4`;
  expect(await t.blobs.get(key)).toEqual(MP4);
  const sent = t.messenger.videos().at(-1)!;
  expect(sent.text).toBe(["Divine Union, take 1: Golden yogurt on velvet", `6 s at 1080x1920, $${(690 * L40S_RATE_PER_S).toFixed(2)} (estimated $0.44). In R2: ${key}`].join("\n"));
  expect(sent.video).toEqual({ width: 1080, height: 1920, durationSec: 6 });
  expect(await getTake(t.db, id)).toMatchObject({ status: "done", clipKey: key, version: 1 });

  // The ledger: the still and the clip settled at Modal's GPU seconds, the scene run as Claude's.
  const rows = await t.db.select().from(spendLedger).where(eq(spendLedger.kind, "actual"));
  const modal = rows.filter((r) => r.provider === "modal").map((r) => r.amountUsd).sort((a, b) => a - b);
  expect(modal).toEqual([Math.round(41 * 0.00062992 * 1e6) / 1e6, Math.round(690 * 0.00062992 * 1e6) / 1e6]);
  expect(rows.some((r) => r.provider === "anthropic" && r.laneId === "divine-union")).toBe(true);

  // Each run recorded the station's recipe.
  const made = (await t.db.select().from(jobs)).filter((j) => j.kind.startsWith("blender_"));
  expect(made.map((j) => [j.kind, j.status, j.recipe?.station])).toEqual([
    ["blender_scene", "done", "blender"],
    ["blender_render", "done", "blender"],
  ]);
});

test("a body that breaks the rules is sent back once with the reason, then refused in one line; nothing reaches Modal", async () => {
  t.agent.enqueue(scene({ body: "import os\nos.system('id')" }), scene({ body: "kit.text.__globals__" }));
  await t.app.handle(command("blender", "du a halo"));
  await t.app.drain();
  expect(t.agent.requests).toHaveLength(2);
  expect(t.agent.requests[1]!.prompt).toContain("# Your last body was sent back\n\nthe body broke the rules: import os isn't allowed");
  expect(t.providers.adapters.modal.submits).toHaveLength(0);
  expect(t.messenger.sent.at(-1)!.text).toMatch(/^No scene for Divine Union take 1: the body broke the rules: line 1: '__globals__': no dunder names\. Tap Redo, or send \/blender again with a different brief\.$/);
});

test("a word Divine Union can't show (#satire, a cheap price) is sent back; the redraft renders", async () => {
  t.agent.enqueue(
    scene({ body: 'kit.text("YOGURT #satire")\nkit.text("only $40")', texts: ["YOGURT #satire", "only $40"] }),
    scene(),
  );
  await t.app.handle(command("blender", "du a jar"));
  await t.app.drain();
  const sentBack = t.agent.requests[1]!.prompt;
  expect(sentBack).toContain("its words can't be drawn:");
  expect(sentBack).toContain('"YOGURT #satire": says "satire"');
  expect(sentBack).toContain("price_too_plausible");
  expect(t.providers.adapters.modal.submits).toHaveLength(1);
  expect(card().text).toContain("Golden yogurt on velvet");
});

test("the cap: a size and length that can't fit is refused in one line before anything is paid; Render it over the cap is refused too", async () => {
  t.config.blender.jobCapUsd = 1.5;
  await t.app.handle(command("blender", "du 4k 8s a halo"));
  expect(t.messenger.sent.at(-1)!.text).toBe("Not rendering 8 s at 2160x3840: about $2.25, over the $1.50 cap (BLENDER_JOB_CAP_USD). Try 5s.");
  t.config.blender.jobCapUsd = 1;
  await t.app.handle(command("blender", "du 4k a halo"));
  expect(t.messenger.sent.at(-1)!.text).toBe("Not rendering 4 s at 2160x3840: about $1.12, over the $1.00 cap (BLENDER_JOB_CAP_USD). Try it without 4k.");
  expect(t.agent.requests).toHaveLength(0);
  expect(await t.db.select().from(jobs)).toHaveLength(0);

  // Under the cap when asked; the cap comes down before Rye taps Render it.
  t.config.blender.jobCapUsd = 3;
  t.agent.enqueue(scene());
  await t.app.handle(command("blender", "du 4k 10s a halo"));
  await t.app.drain();
  expect(card().text).toContain("10 s at 2160x3840, about $2.80 to render (cap $3.00).");
  t.config.blender.jobCapUsd = 2;
  await tap("Render it");
  expect(t.messenger.answers.at(-1)).toEqual({ callbackId: "cb-1", text: "Over the cap." });
  expect(t.messenger.sent.at(-1)!.text).toBe("Not rendering this clip: about $2.80, over the $2.00 cap (BLENDER_JOB_CAP_USD).");
  await t.app.drain();
  expect(t.providers.adapters.modal.submits.map((s) => s.input.fn)).toEqual(["still"]);
});

test("without Modal's endpoint keys, /blender says what to set and does nothing", async () => {
  t.config.providers.keys = {};
  await t.app.handle(command("blender", "du a halo"));
  expect(t.messenger.sent.at(-1)!.text).toBe(NOT_READY);
  expect(await t.db.select().from(jobs)).toHaveLength(0);
});

test("a scene Blender refuses is written again once with Blender's error, and that one previews", async () => {
  const modal = t.providers.adapters.modal;
  const answer = modal.submitScript[0]!;
  modal.submitScript = [{ state: "running", providerJobId: "fc-bad", handle: { app: "blender-render", callId: "fc-bad" } }, answer];
  modal.pollScript = [{ state: "failed", message: "Modal: scene error: NameError: name 'jar' is not defined (line 3)" }];
  t.agent.enqueue(scene({ body: "kit.room()\nkit.spin(jar)" }), scene());
  await t.app.handle(command("blender", "du a jar"));
  await t.app.drain();
  expect(t.agent.requests[1]!.prompt).toContain("Blender refused the last body: NameError: name 'jar' is not defined (line 3)");
  expect(modal.submits).toHaveLength(2);
  expect(card().text).toMatch(/^Divine Union, take 1: Golden yogurt on velvet/);
});

test("Redo writes the next take of the same brief, told to change the idea; an older card can't act on it; Drop ends it", async () => {
  t.agent.enqueue(scene(), scene({ title: "A halo over the jar" }));
  await t.app.handle(command("blender", "du a jar"));
  await t.app.drain();
  const first = card();
  const id = await tap("Redo");
  expect(t.messenger.sent.at(-1)!.text).toBe("Writing Divine Union take 2. Its preview comes here in a minute or two.");
  await t.app.drain();
  expect(t.agent.requests[1]!.prompt).toContain('Rye asked for a different take than "Golden yogurt on velvet"');
  expect(card().text).toMatch(/^Divine Union, take 2: A halo over the jar/);
  await t.app.handle(button(first.opts.buttons![0]![0]!.data));
  expect(t.messenger.answers.at(-1)).toEqual({ callbackId: "cb-1", text: "That's take 1; take 2 is the newest. Use its card." });
  expect(t.providers.adapters.modal.submits.map((s) => s.input.fn)).toEqual(["still", "still"]);
  await tap("Drop");
  expect(t.messenger.sent.at(-1)!.text).toBe("Dropped Divine Union take 2.");
  expect(await getTake(t.db, id)).toMatchObject({ status: "dropped", version: 2 });
  await tap("Render it");
  expect(t.messenger.answers.at(-1)).toEqual({ callbackId: "cb-1", text: "That take is dropped." });
});

test("for 14-2 f1: a take aimed at a piece's fill, its brief from the fill, and the clip saved as that fill's candidate", async () => {
  await t.app.handle(command("blender", "du for 99-1 f1"));
  expect(t.messenger.sent.at(-1)!.text).toBe("No piece 99-1.");

  const { ids, codes } = await madePieces(t);
  const [row] = await t.db.select().from(pieces).where(eq(pieces.id, ids[0]!));
  const fill = { anchor: null, kind: "overlay", show: "a halo above the chair", why: "it lands the line", sources: ["graphic", "ai_video"], est_usd: 0.5 };
  await t.db.update(pieces).set({ spec: { ...(row!.spec as Record<string, unknown>), fills: [fill] } }).where(eq(pieces.id, ids[0]!));
  await t.app.handle(command("blender", `du for ${codes[0]} f2`));
  expect(t.messenger.sent.at(-1)!.text).toBe(`Piece ${codes[0]} has no fill f2.`);
  await t.app.handle(command("blender", `civics for ${codes[0]} f1`));
  expect(t.messenger.sent.at(-1)!.text).toBe(`Piece ${codes[0]} is Divine Union, not Regen Civics.`);

  t.agent.enqueue(scene());
  await t.app.handle(command("blender", `du for ${codes[0]} f1`));
  expect(t.messenger.sent.at(-1)!.text).toBe(`Writing a Divine Union scene for piece ${codes[0]}'s f1. The preview still comes here in a minute or two, about $0.03.`);
  await t.app.drain();
  const run = t.agent.requests.at(-1)!;
  expect(run.prompt).toContain('"a halo above the chair"');
  expect(run.prompt).toContain(`Piece ${codes[0]}, f1 (overlay): a halo above the chair`);
  expect(card().text).toContain(`For piece ${codes[0]}'s FILL f1 (overlay): a halo above the chair`);
  const id = await tap("Render it");
  await t.app.drain();
  expect(t.messenger.videos().at(-1)!.text).toContain(`Saved as the candidate for piece ${codes[0]}'s FILL f1.`);
  expect(JSON.parse((await getState(t.db, fillCandidateKey(ids[0]!, "f1")))!)).toMatchObject({ takeId: id, version: 1, key: `blender/divine-union/${id}/clip-v1-1080.mp4` });
});
