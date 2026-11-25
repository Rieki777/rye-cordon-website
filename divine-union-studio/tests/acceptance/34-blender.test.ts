// The Blender station (stations/19-blender, docs/plans/wp-blender.md), end to
// end on the fakes: /blender writes a scene spec (one capped Claude run on the
// lane's own files; data, never code), checks it, renders a preview still on
// the `blender` route and sends the card; Render it renders the clip, keeps it
// under blender/<lane>/ and sends it back. Every paid call is in the ledger on
// the take's own subject, and BLENDER_JOB_CAP_USD holds the whole take. Each
// call's max_usd is its estimate times the hard-stop factor; a failed call
// settles at the GPU seconds Modal reports, or at max_usd when it reports none.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { getState } from "../../shared/app-state.ts";
import { jobs, pieces, spendLedger } from "../../shared/db/schema.ts";
import type { AdapterRequest, Done } from "../../shared/providers/adapter.ts";
import { DEFAULT_DOWNLOAD_CAPS } from "../../shared/providers/download.ts";
import { ProviderRefused } from "../../shared/providers/errors.ts";
import { DEFAULT_ROUTES } from "../../shared/providers/routes.ts";
import { blenderButton, parseBlenderButton } from "../../stations/19-blender/command.ts";
import { L40S_RATE_PER_S, SIZES, capRefusal, estimateClip, estimateStill, hardStop, longestUnderCap, previewStepUsd } from "../../stations/19-blender/cost.ts";
import { NOT_READY, takeSpent } from "../../stations/19-blender/station.ts";
import { fillCandidateKey, getTake } from "../../stations/19-blender/take.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { SMOKE_SPEC } from "../helpers/blender-specs.ts";
import { button, command } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { madePieces } from "../helpers/resolve.ts";

const MODAL_KEYS = { tokenId: "tid", tokenSecret: "tsec", workspace: "studio", proxyTokenId: "pk-1234", proxyTokenSecret: "ps-5678" };
const PNG = Buffer.from("\x89PNG fake still");
const MP4 = Buffer.from("fake mp4 clip bytes");
const RATE = 0.00062992;
const usd6 = (n: number) => Math.round(n * 1e6) / 1e6;

const SPEC = { ...structuredClone(SMOKE_SPEC), seconds: 6 };
const scene = (over: Record<string, unknown> = {}) => success({ ...structuredClone(SPEC), ...over }, 0.05, 1);
const text = (t: string) => ({ kind: "text", text: t, at: [0, 0, 1], size: 0.2, material: { type: "gold", tint: "gold" }, facing: "camera" });

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp({ config: { providers: { keys: { modal: MODAL_KEYS }, routes: DEFAULT_ROUTES, downloadCaps: DEFAULT_DOWNLOAD_CAPS } } });
  // Modal answers at once: a PNG for a still, an MP4 for a clip, with the GPU seconds it used.
  t.providers.adapters.modal.submitScript = [answer];
});
afterEach(() => t.cleanup());

function answer(req: AdapterRequest): Done {
  return {
    state: "done",
    providerJobId: `fc-${req.input.fn}`,
    outputs: [req.input.fn === "still" ? { data: PNG, contentType: "image/png" } : { data: MP4, contentType: "video/mp4" }],
    units: req.input.fn === "still" ? 41 : 690,
  };
}

const card = () => t.messenger.sent.filter((m) => m.kind === "photo").at(-1)!;
const tap = async (label: string) => {
  const b = card().opts.buttons!.flat().find((x) => x.text === label)!;
  await t.app.handle(button(b.data));
  return parseBlenderButton(b.data)!.takeId;
};
const takeIdOfJob = async (): Promise<string> => {
  const [job] = (await t.db.select().from(jobs)).filter((j) => j.kind === "blender_scene");
  return String(job!.payload.takeId);
};
const actuals = async (provider: string) =>
  (await t.db.select().from(spendLedger).where(eq(spendLedger.kind, "actual"))).filter((r) => r.provider === provider);

test("/blender du <brief>: a spec on the lane's own files, a preview still on the card, Render it, the clip in blender/<lane>/ and back, every paid call in the ledger on the take", async () => {
  t.agent.enqueue(scene());
  await t.app.handle(command("blender", "du a jar of THE MOST DIVINE YOGURT on ivory velvet in golden light"));
  expect(t.messenger.sent.at(-1)!.text).toBe("Writing a Divine Union scene. The preview still comes here in a minute or two, about $0.03.");
  await t.app.drain();

  // The scene writer: one capped run, Divine Union's files only, the brief as data, a JSON spec as its answer.
  const run = t.agent.requests[0]!;
  expect(run).toMatchObject({ purpose: "blender_scene", lane: "divine-union", model: "test-blender-model", maxTurns: 3, maxBudgetUsd: 0.25 });
  expect(run.systemPrompt).toContain("You never write code");
  expect(run.systemPrompt).toContain("docs/lanes/divine-union/kayfabe.md");
  expect(run.systemPrompt).not.toContain("docs/lanes/regen-civics");
  expect(run.prompt).toContain('"a jar of THE MOST DIVINE YOGURT on ivory velvet in golden light"');
  expect(run.jsonSchema).toMatchObject({ type: "object", required: expect.arrayContaining(["schema", "elements"]) });

  // The still: the spec as data, half of 1080x1920 at 24 samples, max_usd from its estimate, the ledger reserving that.
  const [still] = t.providers.adapters.modal.submits;
  const stillStop = hardStop(estimateStill());
  expect(still!.model).toBe("l40s");
  expect(still!.input).toMatchObject({ app: "blender-render", fn: "still", estimateSec: stillStop.seconds, input: { frame: 86, max_usd: stillStop.usd, job: { width: 1080, height: 1920, scale: 50, samples: 24, frames: 144, fps: 24, font: "Newsreader-VF.ttf" } } });
  const job = (still!.input.input as { job: Record<string, unknown> }).job;
  expect(job.spec).toEqual(SPEC);
  expect(job).not.toHaveProperty("body");

  // The card: the still, what it is, its estimate, the take's spend against the cap, the words, three buttons.
  const id = await takeIdOfJob();
  const spentAtCard = await takeSpent(t.db, { id });
  const c = card();
  expect(c.file!.bytes).toBe(PNG.length);
  expect(c.text).toBe(
    [
      "Divine Union take 1: Golden yogurt on velvet",
      `6 s at 1080x1920, about $0.44 to render. This take so far: $${spentAtCard.toFixed(2)} of its $3.00 cap.`,
      'Draws: "THE MOST DIVINE YOGURT™", "11,111".',
    ].join("\n"),
  );
  expect(c.opts.buttons!.flat().map((b) => b.text)).toEqual(["Render it", "Redo", "Drop"]);

  // Render it: the clip at the take's size, 96 samples, max_usd from the clip's own estimate (not the cap).
  await tap("Render it");
  expect(t.messenger.answers.at(-1)).toEqual({ callbackId: "cb-1", text: "Rendering." });
  expect(t.messenger.sent.at(-1)!.text).toBe("Rendering Divine Union take 1: 6 s at 1080x1920, about $0.44. It comes here in a few minutes.");
  await tap("Render it");
  expect(t.messenger.answers.at(-1)).toEqual({ callbackId: "cb-1", text: "Already rendering." });
  await t.app.drain();
  const clipStop = hardStop(estimateClip("1080", 6));
  expect(t.providers.adapters.modal.submits).toHaveLength(2);
  expect(t.providers.adapters.modal.submits[1]!.input).toMatchObject({ fn: "clip", estimateSec: clipStop.seconds, input: { max_usd: clipStop.usd, job: { width: 1080, height: 1920, scale: 100, samples: 96, frames: 144 } } });

  // The clip: in R2 under the lane's prefix, sent back with what it cost.
  const key = `blender/divine-union/${id}/clip-v1-1080.mp4`;
  expect(await t.blobs.get(key)).toEqual(MP4);
  const sent = t.messenger.videos().at(-1)!;
  expect(sent.text).toBe(["Divine Union take 1: Golden yogurt on velvet", `6 s at 1080x1920, $${(690 * L40S_RATE_PER_S).toFixed(2)} (estimated $0.44). In R2: ${key}`].join("\n"));
  expect(sent.video).toEqual({ width: 1080, height: 1920, durationSec: 6 });
  expect(await getTake(t.db, id)).toMatchObject({ status: "done", clipKey: key, version: 1 });

  // The ledger: the still and the clip settled at Modal's GPU seconds, the scene run as Claude's, all on the take's subject.
  expect((await actuals("modal")).map((r) => [r.amountUsd, r.subject]).sort()).toEqual([
    [usd6(41 * RATE), id],
    [usd6(690 * RATE), id],
  ]);
  expect((await actuals("anthropic")).map((r) => r.subject)).toEqual([id]);
  expect(await takeSpent(t.db, { id })).toBeCloseTo(0.05 + usd6(41 * RATE) + usd6(690 * RATE), 6);

  const made = (await t.db.select().from(jobs)).filter((j) => j.kind.startsWith("blender_"));
  expect(made.map((j) => [j.kind, j.status, j.recipe?.station])).toEqual([
    ["blender_scene", "done", "blender"],
    ["blender_render", "done", "blender"],
  ]);
});

test("a spec of the wrong shape is sent back once with the reason, then refused in one line; nothing reaches Modal", async () => {
  t.agent.enqueue(success({ body: "import os\nos.system('id')" }, 0.05, 1), scene({ elements: [{ kind: "python", code: "x" }] }));
  await t.app.handle(command("blender", "du a halo"));
  await t.app.drain();
  expect(t.agent.requests).toHaveLength(2);
  expect(t.agent.requests[1]!.prompt).toMatch(/# Your last spec was sent back\n\nthe spec isn't a scene\/1: /);
  expect(t.providers.adapters.modal.submits).toHaveLength(0);
  expect(t.messenger.sent.at(-1)!.text).toMatch(/^No scene for Divine Union take 1: the spec isn't a scene\/1: elements\.0/);
});

test("words Divine Union can't show (#satire, a cheap price, a tell split across labels) are sent back; the redraft renders", async () => {
  t.agent.enqueue(scene({ elements: [text("YOGURT #satire"), text("only $40"), text("COM"), text("EDY")] }), scene());
  await t.app.handle(command("blender", "du a jar"));
  await t.app.drain();
  const sentBack = t.agent.requests[1]!.prompt;
  expect(sentBack).toContain("its words can't be drawn:");
  expect(sentBack).toContain('"YOGURT #satire": says "satire"');
  expect(sentBack).toContain("price_too_plausible");
  expect(t.providers.adapters.modal.submits).toHaveLength(1);
  expect(card().text).toContain("Golden yogurt on velvet");

  // Joined: COM and EDY pass alone and not together; then a bare "$" beside a counter.
  t.agent.enqueue(scene({ elements: [text("COM"), text("EDY")] }), scene({ elements: [text("$"), { kind: "counter", value: "11,111", at: [0, 0, 1.5], size: 0.3, tint: "gold", strength: 6, start: 0, hold: 0.3 }] }));
  await t.app.handle(command("blender", "du two labels"));
  await t.app.drain();
  expect(t.agent.requests[3]!.prompt).toContain('the words read together: says "comedy"');
  expect(t.messenger.sent.at(-1)!.text).toMatch(/^No scene for Divine Union take 1: its words can't be drawn: "\$" is only symbols; draw words or nothing; a counter can't share the scene with "\$"/);
});

test("the cap holds the whole take: refused before anything is paid, then across versions on Redo and Render it", async () => {
  const step = previewStepUsd();
  t.config.blender.jobCapUsd = 2;
  await t.app.handle(command("blender", "du 4k 8s a halo"));
  const fits = longestUnderCap("4k", 2, step);
  expect(t.messenger.sent.at(-1)!.text).toBe(`${capRefusal(step + estimateClip("4k", 8).usd, 2, 0, `starting 8 s at ${SIZES["4k"].label}`)} Try ${fits}s.`);
  t.config.blender.jobCapUsd = 1;
  await t.app.handle(command("blender", "du 4k a halo"));
  expect(t.messenger.sent.at(-1)!.text).toMatch(/^Not starting 4 s at 2160x3840: about \$1\.\d\d, over the \$1\.00 cap \(BLENDER_JOB_CAP_USD\)\. Try it without 4k\.$/);
  expect(t.agent.requests).toHaveLength(0);
  expect(await t.db.select().from(jobs)).toHaveLength(0);

  // Two versions under a $1 cap; the take's spend counts both.
  t.agent.enqueue(scene(), scene({ title: "A halo instead" }));
  await t.app.handle(command("blender", "du a halo"));
  await t.app.drain();
  const id = await tap("Redo");
  await t.app.drain();
  const both = await takeSpent(t.db, { id });
  expect(both).toBeCloseTo(2 * (0.05 + usd6(41 * RATE)), 6);
  expect(card().text).toContain(`This take so far: $${both.toFixed(2)} of its $1.00 cap.`);

  // The cap comes down: another Redo and Render it are each refused in one line, and nothing is paid.
  t.config.blender.jobCapUsd = 0.3;
  await tap("Redo");
  expect(t.messenger.answers.at(-1)).toEqual({ callbackId: "cb-1", text: "Over the cap." });
  expect(t.messenger.sent.at(-1)!.text).toBe(capRefusal(step, 0.3, both, "making another take"));
  await tap("Render it");
  expect(t.messenger.sent.at(-1)!.text).toBe(capRefusal(estimateClip("1080", 6).usd, 0.3, both));
  await t.app.drain();
  expect(t.providers.adapters.modal.submits.map((s) => s.input.fn)).toEqual(["still", "still"]);
  expect(await getTake(t.db, id)).toMatchObject({ version: 2, status: "previewed" });
});

test("near the cap, the clip's max_usd is what's left of it, not its full hard stop, so the take can't pass the cap", async () => {
  t.config.blender.jobCapUsd = 1;
  t.agent.enqueue(scene());
  await t.app.handle(command("blender", "du a jar"));
  await t.app.drain();
  const id = await takeIdOfJob();
  const spent = await takeSpent(t.db, { id });
  t.config.blender.jobCapUsd = 0.6;
  const est = estimateClip("1080", 6);
  expect(spent + est.usd).toBeLessThan(0.6);
  expect(spent + hardStop(est).usd).toBeGreaterThan(0.6);
  await tap("Render it");
  await t.app.drain();
  const clip = t.providers.adapters.modal.submits[1]!;
  const left = Math.floor((0.6 - spent) * 1e4) / 1e4;
  expect(clip.input).toMatchObject({ fn: "clip", estimateSec: Math.floor(left / L40S_RATE_PER_S), input: { max_usd: left } });
  expect(spent + left).toBeLessThanOrEqual(0.6);
});

test("Drop while the card is going out sticks: the take stays dropped", async () => {
  t.agent.enqueue(scene());
  await t.app.handle(command("blender", "du a jar"));
  const id = await takeIdOfJob();
  const send = t.messenger.sendPhoto.bind(t.messenger);
  t.messenger.sendPhoto = async (file, opts) => {
    const sent = await send(file, opts);
    await t.app.handle(button(blenderButton("drop", id, 1)));
    return sent;
  };
  await t.app.drain();
  expect(t.messenger.sent.filter((m) => m.kind === "photo")).toHaveLength(1);
  expect(await getTake(t.db, id)).toMatchObject({ status: "dropped" });
  await tap("Render it");
  expect(t.messenger.answers.at(-1)).toEqual({ callbackId: "cb-1", text: "That take is dropped." });
});

test("without Modal's endpoint keys, /blender says what to set and does nothing", async () => {
  t.config.providers.keys = {};
  await t.app.handle(command("blender", "du a halo"));
  expect(t.messenger.sent.at(-1)!.text).toBe(NOT_READY);
  expect(await t.db.select().from(jobs)).toHaveLength(0);
});

test("a scene Blender refuses is written again once with its error, and the failed still settles at the GPU seconds Modal reported", async () => {
  const modal = t.providers.adapters.modal;
  modal.submitScript = [{ state: "running", providerJobId: "fc-bad", handle: { app: "blender-render", callId: "fc-bad" } }, answer];
  modal.pollScript = [{ state: "failed", message: "Modal: scene error: no color 'teal'", units: 12 }];
  t.agent.enqueue(scene(), scene({ title: "Second try" }));
  await t.app.handle(command("blender", "du a jar"));
  await t.app.drain();
  expect(t.agent.requests[1]!.prompt).toContain("Blender refused the last spec: no color 'teal'");
  expect(modal.submits).toHaveLength(2);
  expect(card().text).toMatch(/^Divine Union take 1: Second try/);
  expect((await actuals("modal")).map((r) => r.amountUsd).sort()).toEqual([usd6(12 * RATE), usd6(41 * RATE)].sort());
});

test("a failed call that reports nothing settles at its max_usd (the reservation), never the bare estimate", async () => {
  const modal = t.providers.adapters.modal;
  modal.submitScript = [{ state: "running", providerJobId: "fc-lost", handle: { app: "blender-render", callId: "fc-lost" } }];
  modal.pollScript = [{ state: "failed", message: "Modal: the container was lost" }];
  t.agent.enqueue(scene());
  await t.app.handle(command("blender", "du a jar"));
  await t.app.drain();
  expect(t.messenger.sent.at(-1)!.text).toMatch(/^No preview for Divine Union take 1: modal: blender still failed at the provider .*the container was lost\. Tap Redo to try a new scene\.$/);
  const stop = hardStop(estimateStill());
  expect((await actuals("modal")).map((r) => r.amountUsd)).toEqual([usd6(stop.seconds * RATE)]);
  expect(usd6(stop.seconds * RATE)).toBeGreaterThan(estimateStill().usd);
});

test("a spec Modal refuses at submit (the two checks disagree) is not redrafted and costs nothing", async () => {
  t.providers.adapters.modal.submitScript = [new ProviderRefused("modal", "Modal 400: spec refused: $.elements[0].at: over 20", 400)];
  t.agent.enqueue(scene());
  await t.app.handle(command("blender", "du a jar"));
  await t.app.drain();
  expect(t.agent.requests).toHaveLength(1);
  expect(t.messenger.sent.at(-1)!.text).toMatch(/^No preview for Divine Union take 1: Modal 400: spec refused/);
  expect(await actuals("modal")).toEqual([]);
});

test("Drop while the scene is being written: the job stops, no still is paid for, no card goes out", async () => {
  await t.app.handle(command("blender", "du a jar"));
  const id = await takeIdOfJob();
  t.agent.enqueue(async () => {
    await t.app.handle(button(blenderButton("drop", id, 1)));
    return scene();
  });
  await t.app.drain();
  expect(t.messenger.sent.find((m) => m.text === "Dropped Divine Union take 1.")).toBeDefined();
  expect(t.providers.adapters.modal.submits).toHaveLength(0);
  expect(t.messenger.sent.filter((m) => m.kind === "photo")).toHaveLength(0);
  expect(await getTake(t.db, id)).toMatchObject({ status: "dropped" });
});

test("a take left writing with no job to finish it can still be redone or dropped; one with a live job can't be redone", async () => {
  await t.app.handle(command("blender", "du a jar"));
  const id = await takeIdOfJob();
  await t.app.handle(button(blenderButton("redo", id, 1)));
  expect(t.messenger.answers.at(-1)).toEqual({ callbackId: "cb-1", text: "Still writing it." });
  // The job died (a crash between saving and finishing).
  await t.db.update(jobs).set({ status: "dead" }).where(eq(jobs.kind, "blender_scene"));
  await t.app.handle(button(blenderButton("redo", id, 1)));
  expect(t.messenger.sent.at(-1)!.text).toBe("Writing Divine Union take 2. Its preview comes here in a minute or two.");
  expect(await getTake(t.db, id)).toMatchObject({ version: 2, status: "writing" });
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
  expect(card().text).toMatch(/^Divine Union take 2: A halo over the jar/);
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
