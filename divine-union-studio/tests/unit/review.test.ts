import { asc, eq } from "drizzle-orm";
import { existsSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { briefs, clips, feedback, uploads } from "../../shared/db/schema.ts";
import { decideGate, getGate, latestGate, openGate } from "../../shared/gates.ts";
import { clipsOf, getClip, getUpload } from "../../shared/repo.ts";
import { transitionClip } from "../../shared/status.ts";
import { answerWhy, onButton, saturdayBatch, sendCards, setRedoNote } from "../../stations/05-review/review.ts";
import { createTestDb } from "../helpers/db.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { FakeMessenger } from "../helpers/fake-telegram.ts";
import { briefOf } from "../helpers/builders.ts";
import { seedBriefed, seedCut } from "../helpers/seed-brief.ts";
import { seedUpload } from "../helpers/seed.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

let messenger: FakeMessenger;
let blobs: MemoryBlobStore;
beforeEach(async () => {
  for (const table of [uploads, clips, briefs]) await db.delete(table);
  messenger = new FakeMessenger();
  blobs = new MemoryBlobStore();
});
const deps = () => ({ db, messenger, blobs });

/** A cut upload whose clip has a render in R2. bytes is the size the brief records. */
async function seedRendered(bytes?: number) {
  const body = Buffer.from("rendered short");
  const { sourceId } = await seedCut(db, blobs, (id) => {
    const brief = briefOf(id);
    const render = { path: `cuts/${id}/${id}-c01-r0.mp4`, duration_sec: 8.7, width: 1080, height: 1920, bytes: bytes ?? body.length, rendered_at: "2026-09-28T20:11:02Z" };
    return { ...brief, clips: brief.clips.map((c) => ({ ...c, render })) };
  });
  await blobs.put(`cuts/${sourceId}/${sourceId}-c01-r0.mp4`, body, "video/mp4");
  return { sourceId, seq: (await getUpload(db, sourceId)).seq };
}

test("sendCards sends each drafted card and moves it to in_review", async () => {
  const { sourceId } = await seedCut(db, blobs);
  expect(await sendCards(deps(), sourceId)).toBe(1);
  const [row] = await clipsOf(db, sourceId);
  expect([row?.state, row?.cardMessageId]).toEqual(["in_review", messenger.sent[0]?.id]);
  expect(await sendCards(deps(), sourceId)).toBe(0);
});

test("a rendered clip's card is the video itself, and its temp copy is deleted once sent", async () => {
  const { sourceId, seq } = await seedRendered();
  expect(await sendCards(deps(), sourceId)).toBe(1);
  const [card] = messenger.videos();
  expect(card?.file).toMatchObject({ filename: `divine-union-${seq}-1.mp4`, bytes: 14 });
  expect(existsSync(card?.file?.path ?? "")).toBe(false);
  expect(card?.video).toEqual({ width: 1080, height: 1920, durationSec: 8.7 });
  expect(card?.text.split("\n")[0]).toBe(`#${seq}-1  Divine Union  0:12.4 to 0:21.1 (8.7s), deadpan`);
  expect(card?.opts.buttons?.[0]?.map((b) => b.text)).toEqual(["Approve", "Redo", "Kill"]);
  expect((await getClip(db, `${sourceId}-c01`)).cardMessageId).toBe(card?.id);
});

test("a video Telegram refuses goes out as a text card with a 7-day link", async () => {
  const { sourceId } = await seedRendered();
  messenger.rejectNextVideo("Bad Request: file must be non-empty");
  await sendCards(deps(), sourceId);
  expect(messenger.videos()).toEqual([]);
  const [card] = messenger.cards();
  expect(card?.text.split("\n").at(-1)).toBe(
    `Telegram wouldn't take the video (Bad Request: file must be non-empty). Watch it here for 7 days: https://r2.test/cuts/${sourceId}/${sourceId}-c01-r0.mp4?ttl=604800`,
  );
  expect(card?.opts.buttons?.[0]?.map((b) => b.text)).toEqual(["Approve", "Redo", "Kill"]);
  expect((await getClip(db, `${sourceId}-c01`)).state).toBe("in_review");
});

test("a render too big for Telegram goes out as a text card with a 7-day link", async () => {
  const { sourceId } = await seedRendered(61_000_000);
  await sendCards(deps(), sourceId);
  expect(messenger.videos()).toEqual([]);
  const [card] = messenger.cards();
  const lines = card?.text.split("\n") ?? [];
  expect(lines.at(-1)).toBe(
    `Too big to send in Telegram (61 MB). Watch it here for 7 days: https://r2.test/cuts/${sourceId}/${sourceId}-c01-r0.mp4?ttl=604800`,
  );
  expect(lines.some((l) => l.startsWith("TikTok:"))).toBe(false);
  expect(card?.opts.buttons?.[0]?.map((b) => b.text)).toEqual(["Approve", "Redo", "Kill"]);
  expect((await getClip(db, `${sourceId}-c01`)).state).toBe("in_review");
});

test("an upload that is not cut yet has no cards to send", async () => {
  expect(await sendCards(deps(), await seedUpload(db, { status: "transcribed" }))).toBe(0);
  // Briefed: the cut is still running.
  expect(await sendCards(deps(), (await seedBriefed(db, blobs)).sourceId)).toBe(0);
});

test("Saturday sends every drafted card, then has none waiting", async () => {
  await seedCut(db, blobs);
  await seedCut(db, blobs);
  await seedBriefed(db, blobs);
  expect(await saturdayBatch(deps())).toBe(2);
  expect(messenger.texts()[0]).toBe("Review reel. One card per clip: Approve, Redo, or Kill.");
  expect(messenger.cards()).toHaveLength(2);
  messenger.clear();
  expect(await saturdayBatch(deps())).toBe(0);
  expect(messenger.texts()).toEqual(["Review reel: no cards waiting."]);
});

test("Approve on the long-form sends its titles and description bare, then thumbnail ideas", async () => {
  const longform = { worth_it: true, target_length_sec: 480, title_options: ["A", "B", "C"], description: "d. Field Adjacency from $111,111.", thumbnail_concepts: ["both faces, calm"], edit_notes: "e", risk_flags: [], flag_notes: [], segments: [], approve_odds: 0.5 };
  const { sourceId } = await seedCut(db, blobs, (id) => briefOf(id, { clips: [], longform }));
  const { seq } = await getUpload(db, sourceId);
  await sendCards(deps(), sourceId);
  messenger.clear();
  await onButton(deps(), "cb", `a:${sourceId}-long`);
  expect(messenger.texts()).toEqual([
    `Approved #${seq}-long. Copy-ready, one message each: title option 1, title option 2, title option 3, description. Then the thumbnail ideas.`,
    "A",
    "B",
    "C",
    "d. Field Adjacency from $111,111.",
    "Thumbnail ideas:\n- both faces, calm",
  ]);
});

test("Kill on a card kills that clip only", async () => {
  const { sourceId } = await seedCut(db, blobs);
  await sendCards(deps(), sourceId);
  await onButton(deps(), "cb", `k:${sourceId}-c01`);
  expect((await getClip(db, `${sourceId}-c01`)).state).toBe("killed");
  expect(messenger.answers).toEqual([{ callbackId: "cb", text: "Killed" }]);
});

test("Redo opens a reply box and waits for the note", async () => {
  const { sourceId } = await seedCut(db, blobs);
  const { seq } = await getUpload(db, sourceId);
  await sendCards(deps(), sourceId);
  await onButton(deps(), "cb", `r:${sourceId}-c01`);
  const prompt = messenger.sent.at(-1);
  expect([prompt?.text, prompt?.opts.forceReply]).toEqual([`One line for #${seq}-1: what should change?`, true]);
  const clip = await getClip(db, `${sourceId}-c01`);
  expect([clip.state, clip.redoPromptMessageId, clip.redoNote]).toEqual(["redo", prompt?.id, null]);
  expect(await setRedoNote(db, clip.clipId, "open on the price")).toBe(true);
  expect(await setRedoNote(db, "not-waiting", "x")).toBe(false);
});

test("unknown or out-of-turn buttons are answered, never ignored", async () => {
  const { sourceId } = await seedCut(db, blobs);
  const { seq } = await getUpload(db, sourceId);
  await onButton(deps(), "cb1", "zz");
  await onButton(deps(), "cb2", `a:${sourceId}-c01`);
  expect(messenger.answers.map((a) => a.text)).toEqual(["Unknown button", `#${seq}-1 is drafted; nothing changed.`]);
});

// WP 0.4: the buttons and the notes are a thin surface over decideGate.
describe("gates", () => {
  /** One clip's card out; its gate and the buttons it was sent with. */
  async function cardOut() {
    const { sourceId } = await seedCut(db, blobs);
    const { seq } = await getUpload(db, sourceId);
    await sendCards(deps(), sourceId);
    const gate = await latestGate(db, `${sourceId}-c01`);
    if (!gate) throw new Error("no gate");
    const card = messenger.cards()[0];
    const data = (text: string) => card?.opts.buttons?.[0]?.find((b) => b.text === text)?.data ?? "";
    return { sourceId, seq, gate, card, data };
  }
  const reviewsOf = (clipId: string) => db.select().from(feedback).where(eq(feedback.clipId, clipId)).orderBy(asc(feedback.id));

  test("a card's buttons carry its gate, and a tap decides it from Telegram", async () => {
    const { sourceId, gate, card, data } = await cardOut();
    expect(data("Approve")).toBe(`g:${gate.id}:a`);
    expect(gate.tgMessageId).toBe(card?.id);
    await onButton(deps(), "cb", data("Approve"));
    expect(messenger.answers).toEqual([{ callbackId: "cb", text: "Approved" }]);
    expect(await getGate(db, gate.id)).toMatchObject({ status: "approved", version: 1, decidedBy: "rye", decidedVia: "telegram" });
    expect(await reviewsOf(`${sourceId}-c01`)).toMatchObject([{ verdict: "approve", gateId: gate.id }]);
  });

  test("Redo, then the note, both through the gate", async () => {
    const { sourceId, seq, gate, data } = await cardOut();
    await onButton(deps(), "cb", data("Redo"));
    const prompt = messenger.sent.at(-1);
    expect([prompt?.text, prompt?.opts.forceReply]).toEqual([`One line for #${seq}-1: what should change?`, true]);
    expect(messenger.answers).toEqual([{ callbackId: "cb", text: "Redo" }]);
    expect((await getClip(db, `${sourceId}-c01`)).redoPromptMessageId).toBe(prompt?.id);
    expect(await setRedoNote(db, `${sourceId}-c01`, "open on the price")).toBe(true);
    expect(await getGate(db, gate.id)).toMatchObject({ status: "redo", version: 2, decisionNote: "open on the price" });
    expect(await reviewsOf(`${sourceId}-c01`)).toMatchObject([{ verdict: "redo", text: "open on the price", gateId: gate.id }]);
  });

  test("a Redo note for a card still in review is refused", async () => {
    const { sourceId } = await cardOut();
    expect(await setRedoNote(db, `${sourceId}-c01`, "open on the price")).toBe(false);
    expect((await getClip(db, `${sourceId}-c01`)).state).toBe("in_review");
  });

  test("Kill, then the why: each answer is added to the Kill", async () => {
    const { sourceId, seq, gate, data } = await cardOut();
    await onButton(deps(), "cb", data("Kill"));
    const ask = messenger.sent.at(-1);
    expect(ask?.text).toBe(`Killed #${seq}-1. Why? One line teaches the Studio. Or skip it.`);
    expect(await answerWhy(db, ask?.id ?? 0, "too long")).toBe(true);
    expect(await answerWhy(db, ask?.id ?? 0, "and flat")).toBe(true);
    expect(await answerWhy(db, 999_999, "not a why")).toBe(false);
    expect(await getGate(db, gate.id)).toMatchObject({ status: "killed", version: 3, decisionNote: "too long\nand flat" });
    expect(await reviewsOf(`${sourceId}-c01`)).toMatchObject([{ verdict: "kill", text: "too long\nand flat", promptMessageId: ask?.id }]);
  });

  test("a tap after the review room decided it changes nothing", async () => {
    const { seq, gate, data } = await cardOut();
    await decideGate(db, gate.id, "approve", null, "rye", "web", 0);
    await onButton(deps(), "cb", data("Kill"));
    expect(messenger.answers).toEqual([{ callbackId: "cb", text: `#${seq}-1 is approved; nothing changed.` }]);
  });

  test("a card a Redo has replaced is out of date", async () => {
    const { sourceId, seq, gate, data } = await cardOut();
    await decideGate(db, gate.id, "redo", "funnier", "rye", "web", 0);
    await transitionClip(db, `${sourceId}-c01`, "drafted", { redoNote: null, incrementRedo: true });
    await sendCards(deps(), sourceId);
    await onButton(deps(), "cb", data("Approve"));
    expect(messenger.answers).toEqual([{ callbackId: "cb", text: `That card is out of date. Use the newest card for #${seq}-1.` }]);
    expect((await getClip(db, `${sourceId}-c01`)).state).toBe("in_review");
  });

  test("an unknown gate is an unknown button", async () => {
    await onButton(deps(), "cb", "g:01J8X00000000000000000NONE:a");
    expect(messenger.answers).toEqual([{ callbackId: "cb", text: "Unknown button" }]);
  });

  test("a card from before gates still works: its tap makes the gate and decides it", async () => {
    const { sourceId } = await seedCut(db, blobs);
    await db.update(clips).set({ state: "in_review", cardMessageId: 7 }).where(eq(clips.clipId, `${sourceId}-c01`));
    await onButton(deps(), "cb", `k:${sourceId}-c01`);
    expect(messenger.answers).toEqual([{ callbackId: "cb", text: "Killed" }]);
    expect(await latestGate(db, `${sourceId}-c01`)).toMatchObject({ status: "killed", tgMessageId: 7, decidedVia: "telegram" });
  });
});

describe("gates, review fixes", () => {
  async function cardOut() {
    const { sourceId } = await seedCut(db, blobs);
    const { seq } = await getUpload(db, sourceId);
    await sendCards(deps(), sourceId);
    const gate = await latestGate(db, `${sourceId}-c01`);
    if (!gate) throw new Error("no gate");
    const card = messenger.cards()[0];
    const data = (text: string) => card?.opts.buttons?.[0]?.find((b) => b.text === text)?.data ?? "";
    return { sourceId, seq, gate, data };
  }

  test("a card is out of date only when a newer card actually went out", async () => {
    const { sourceId, seq, gate, data } = await cardOut();
    await decideGate(db, gate.id, "redo", "funnier", "rye", "web", 0);
    await transitionClip(db, `${sourceId}-c01`, "drafted", { redoNote: null, incrementRedo: true });
    // The redone card's gate opened, but its send hasn't happened (or failed).
    await openGate(db, { laneId: "divine-union", kind: "clip_review", subjectRef: `${sourceId}-c01` });
    await onButton(deps(), "cb", data("Approve"));
    expect(messenger.answers).toEqual([{ callbackId: "cb", text: `#${seq}-1 is drafted; nothing changed.` }]);
  });

  test("a gate tap brings the gate in line with the clip first: a card an older process put back still works", async () => {
    const { sourceId, gate, data } = await cardOut();
    await decideGate(db, gate.id, "redo", "funnier", "rye", "web", 0);
    // An older process's Redo failed and put the clip back without touching the gate.
    await transitionClip(db, `${sourceId}-c01`, "in_review", { redoNote: null, redoPromptMessageId: null });
    await onButton(deps(), "cb", data("Approve"));
    expect(messenger.answers).toEqual([{ callbackId: "cb", text: "Approved" }]);
    expect(await getGate(db, gate.id)).toMatchObject({ status: "approved", version: 3 });
  });

  test("Kill on a card waiting for its Redo note kills the clip", async () => {
    const { sourceId, data } = await cardOut();
    await onButton(deps(), "cb1", data("Redo"));
    await onButton(deps(), "cb2", data("Kill"));
    expect(messenger.answers.map((a) => a.text)).toEqual(["Redo", "Killed"]);
    expect((await getClip(db, `${sourceId}-c01`)).state).toBe("killed");
  });
});
