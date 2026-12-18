// The Resolve room, part 2 (stations/18-resolve/final.ts): a video sent with
// "#final 14-1a" becomes the piece's finished master. It is captured (api),
// probed and run through the existing technical QC (render), its packages
// point at it (ready again, the package lints run again), and Rye gets its
// card. Approve final: the packages are approved on the hand-finished file,
// and the post today zip carries it. Keep Studio cut: they go back to the
// Studio's render. Refusals change nothing.
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { feedbackEvents, packages, qcResults, renders } from "../../shared/db/schema.ts";
import { HAND_FINISHED, KEPT_STUDIO_CUT } from "../../shared/final-gate.ts";
import { latestGate } from "../../shared/gates.ts";
import { packagesOf } from "../../shared/packages.ts";
import { getPiece } from "../../shared/pieces.ts";
import type { MediaTools } from "../../stations/09-normalize/tools.ts";
import { rendersSource } from "../../stations/15-qc/renders-source.ts";
import { RendersTableSource } from "../../stations/16-package/renders.ts";
import { zipPackage } from "../../stations/16-package/station.ts";
import { FINAL_NOTE } from "../../stations/18-resolve/final.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { button, video } from "../helpers/events.ts";
import { fakeMediaTools } from "../helpers/fake-render.ts";
import { approvePiece, madePieces } from "../helpers/resolve.ts";
import { readZip } from "../helpers/unzip.ts";

let t: TestApp;
let ids: string[];
let codes: string[];
const FINAL_BYTES = Buffer.from("the finished mp4 from Resolve");

beforeEach(async () => {
  t = await makeTestApp();
  ({ ids, codes } = await madePieces(t));
  // From here on: a probe that reads the final, and QC on the renders table with a technical pass that measures nothing.
  t.app.ctx.deps.media = { ...fakeMediaTools(), probe: async () => ({ durationSec: 11.9, width: 1080, height: 1920, fps: 30 }) } as unknown as MediaTools;
  t.app.ctx.deps.qcRenders = rendersSource(t.db);
  t.app.ctx.deps.qcTechnical = async () => ({ pass: true, issues: [{ code: "loudness", class: "remaster", fail: false, at: null, message: "loudness -15.1 LUFS, wants -14" }] as never, metrics: {} });
  t.telegramFiles.files.set("final-1", FINAL_BYTES);
});
afterEach(() => t.cleanup());

const finalVideo = (caption: string, over: Partial<Parameters<typeof video>[0]> = {}) => video({ fileId: "final-1", fileUniqueId: "final-uniq-1", fileName: "final.mp4", caption, ...over });
const finals = () => t.db.select().from(renders).then((rs) => rs.filter((r) => (r.flags ?? []).includes(HAND_FINISHED)));

describe("refusals change nothing", () => {
  test("an unknown piece, a piece not approved, the wrong lane, a platform it doesn't go to, a file that isn't a video, no piece", async () => {
    const say = async (caption: string, over = {}) => {
      await t.app.handle(finalVideo(caption, over));
      return t.messenger.texts().at(-1);
    };
    expect(await say("#final 99-1")).toBe("No piece 99-1. Nothing was changed.");
    // Still in review: the Studio cut is approved first.
    expect(await say(`#final ${codes[0]}`)).toBe(`Piece ${codes[0]} isn't approved yet (it's waiting in review). Approve its Studio cut first, then send the final again.`);
    await approvePiece(t, ids[0]!);
    expect(await say(`#final ${codes[0]} #civics`)).toBe(`Piece ${codes[0]} is Divine Union, not Regen Civics. Nothing was changed.`);
    expect(await say(`#final ${codes[0]} linkedin`)).toBe(`Piece ${codes[0]} doesn't go to LinkedIn. It goes to YouTube Shorts, TikTok and Instagram Reels. Nothing was changed.`);
    expect(await say(`#final ${codes[0]}`, { mime: "audio/mpeg" })).toMatch(/^A final is a video/);
    expect(await say("#final")).toMatch(/^Send the finished video with the caption #final 14-2/);
    expect(await finals()).toEqual([]);
    // And it was never taken as raw footage for a new upload.
    expect(t.messenger.texts().some((x) => /^Got it|^#\d+/.test(x))).toBe(false);
  });
});

describe("a final comes back", () => {
  test("default platforms, QC, the packages swapped, Approve final, and the post today zip carries it", async () => {
    await approvePiece(t, ids[0]!);
    const before = await packagesOf(t.db, ids[0]!, (await getPiece(t.db, ids[0]!))!.edlVersion);
    expect(before.map((p) => p.status)).toEqual(["approved", "approved", "approved"]);
    const studioRender = before[0]!.renderId;

    await t.app.handle(finalVideo(`Done! #final ${codes[0]}`));
    expect(t.messenger.texts().at(-1)).toBe(`Got the final for piece ${codes[0]} (YouTube Shorts, TikTok and Instagram Reels). Checking it now; its card comes here.`);
    await t.app.drain();

    // The record: a renders row flagged hand_finished, done, with the probe's numbers and the file in final/.
    const [fin] = await finals();
    expect(fin).toMatchObject({ status: "done", role: "variant", width: 1080, height: 1920, durationSec: 11.9, platforms: ["youtube_short", "tiktok", "instagram_reel"] });
    expect(fin!.flags).toEqual([HAND_FINISHED, "final_from:Rye"]);
    expect(fin!.finalKey).toMatch(/^final\//);
    expect((await t.blobs.get(fin!.finalKey!)).equals(FINAL_BYTES)).toBe(true);
    expect(t.telegramFiles.released).toContain("final-1");
    // The existing technical QC ran on it.
    const [qc] = await t.db.select().from(qcResults).where(eq(qcResults.renderId, fin!.id));
    expect(qc).toMatchObject({ layer: "technical", pass: true });
    // Its packages play it now, ready (off the post today list) until Rye's tap; the package lints ran again.
    const swapped = await packagesOf(t.db, ids[0]!, fin!.edlVersion);
    expect(swapped.map((p) => [p.renderId, p.status, p.zipKey])).toEqual(swapped.map(() => [fin!.id, "ready", null]));
    for (const p of swapped) expect(p.lint).toContain(FINAL_NOTE);
    // The card: the video itself, what QC said, and the two buttons.
    const card = t.messenger.videos().at(-1)!;
    expect(card.text).toContain(`Hand-finished final for piece ${codes[0]}: YouTube Shorts, TikTok and Instagram Reels. From Rye.`);
    expect(card.text).toContain("QC: passed, with notes.\nNote: loudness -15.1 LUFS, wants -14");
    const gate = await latestGate(t.db, fin!.id);
    expect(gate).toMatchObject({ kind: "fine_cut", status: "open", tgMessageId: card.id });
    expect(card.opts.buttons).toEqual([[{ text: "Approve final", data: `fc:${gate!.id}:a` }, { text: "Keep Studio cut", data: `fc:${gate!.id}:k` }]]);

    await t.app.handle(button(`fc:${gate!.id}:a`));
    expect(t.messenger.texts().at(-1)).toBe(`Approved the hand-finished final for piece ${codes[0]}. The post today list and its zip use it now.`);
    const approved = await packagesOf(t.db, ids[0]!, fin!.edlVersion);
    expect(approved.map((p) => [p.renderId, p.status])).toEqual(approved.map(() => [fin!.id, "approved"]));
    expect(approved[0]!.renderId).not.toBe(studioRender);
    // Rye's call is in the memory, against the final's render.
    const notes = await t.db.select().from(feedbackEvents).where(eq(feedbackEvents.target, `render:${fin!.id}`));
    expect(notes.map((n) => [n.kind, n.stage, n.text])).toEqual([["taste", "edit", "Rye approved a hand-finished final (finished by hand in DaVinci Resolve) in place of the Studio's cut."]]);
    // The zip the post today list links carries the hand-finished file.
    const tools = t.app.ctx.deps.media!;
    const key = await zipPackage({ db: t.db, blobs: t.blobs, renders: new RendersTableSource({ db: t.db, blobs: t.blobs, tools }) }, approved[1]!.id);
    const zipped = readZip(await t.blobs.get(key));
    expect(zipped.find((f) => f.name === `${approved[1]!.platform}.mp4`)!.data.equals(FINAL_BYTES)).toBe(true);
    // A second tap is already decided; the same file again is refused.
    await t.app.handle(button(`fc:${gate!.id}:k`));
    expect(t.messenger.answers.at(-1)!.text).toBe("Already decided.");
    await t.app.handle(finalVideo(`#final ${codes[0]}`));
    expect(t.messenger.texts().at(-1)).toBe(`Already have that final for piece ${codes[0]}.`);
  });

  test("one platform named; Keep Studio cut puts the Studio's render back and sets the final aside", async () => {
    await approvePiece(t, ids[0]!);
    const v = (await getPiece(t.db, ids[0]!))!.edlVersion;
    const before = await packagesOf(t.db, ids[0]!, v);
    await t.app.handle(finalVideo(`#final ${codes[0]} tiktok`));
    await t.app.drain();
    const [fin] = await finals();
    expect(fin!.platforms).toEqual(["tiktok"]);
    expect(fin!.variantKey).toBe("final-tiktok");
    const mid = await packagesOf(t.db, ids[0]!, v);
    expect(mid.map((p) => [p.platform, p.renderId === fin!.id, p.status])).toEqual([
      ["youtube_short", false, "approved"],
      ["tiktok", true, "ready"],
      ["instagram_reel", false, "approved"],
    ]);
    const gate = await latestGate(t.db, fin!.id);
    await t.app.handle(button(`fc:${gate!.id}:k`));
    expect(t.messenger.texts().at(-1)).toBe(`Kept the Studio cut for piece ${codes[0]}. The hand-finished final is set aside.`);
    const after = await packagesOf(t.db, ids[0]!, v);
    expect(after.map((p) => [p.renderId, p.status])).toEqual(before.map((p) => [p.renderId, "approved"]));
    const [set] = await t.db.select().from(renders).where(eq(renders.id, fin!.id));
    expect([set!.status, set!.error]).toEqual(["failed", KEPT_STUDIO_CUT]);
  });

  test("from Rye's partner: she gets the receipt, Rye hears it came and gets the card", async () => {
    await approvePiece(t, ids[0]!);
    await t.app.handle({ ...finalVideo(`#final ${codes[0]} reels`), from: { chatId: 777, name: "Mira" } } as never);
    expect(t.messenger.sentTo.at(-1)).toEqual({ chatId: 777, text: `Got it: the final for piece ${codes[0]}. Rye gets the card.` });
    expect(t.messenger.texts().at(-1)).toBe(`Mira sent a final for piece ${codes[0]}. Its card comes here once it's checked.`);
    await t.app.drain();
    expect(t.messenger.videos().at(-1)!.text).toContain("From Mira.");
    // Her refusals go to her, not to Rye.
    await t.app.handle({ ...finalVideo("#final 99-9", { fileUniqueId: "other" }), from: { chatId: 777, name: "Mira" } } as never);
    expect(t.messenger.sentTo.at(-1)).toEqual({ chatId: 777, text: "No piece 99-9. Nothing was changed." });
    const pkg = await t.db.select().from(packages).where(and(eq(packages.pieceId, ids[0]!), eq(packages.platform, "instagram_reel")));
    expect(pkg[0]!.status).toBe("ready");
  });

  test("a file that doesn't read as a video fails, says so, and leaves the packages as they were", async () => {
    await approvePiece(t, ids[0]!);
    t.app.ctx.deps.media = { ...fakeMediaTools(), probe: async () => { throw new Error("Invalid data found when processing input"); } } as unknown as MediaTools;
    const v = (await getPiece(t.db, ids[0]!))!.edlVersion;
    const before = await packagesOf(t.db, ids[0]!, v);
    await t.app.handle(finalVideo(`#final ${codes[0]}`));
    await t.app.drain();
    expect(t.messenger.texts().at(-1)).toMatch(new RegExp(`^The final for piece ${codes[0]} didn't take: it didn't read as a video`));
    expect((await packagesOf(t.db, ids[0]!, v)).map((p) => [p.renderId, p.status])).toEqual(before.map((p) => [p.renderId, p.status]));
    expect((await finals())[0]!.status).toBe("failed");
  });
});

