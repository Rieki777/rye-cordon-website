// Acceptance test 31 (upgrades v2 item 6): music beds from Suno. An audio
// file sent with #bed becomes a bed in the lane's library, not an upload: its
// lane tag (else DEFAULT_LANE), moods and plan from the caption, measured with
// the media tools, and one line back. /beds lists the library, /beds sheet
// gives ten Suno prompts, /bed fav, off, on and tier change it, and the
// Eleven Music fallback stays off until BEDS_ELEVEN_MUSIC turns it on.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { beds, jobs, spendLedger, uploads } from "../../shared/db/schema.ts";
import { MediaTools } from "../../stations/09-normalize/tools.ts";
import { command, video } from "../helpers/events.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

let t: TestApp;
/** What the fake ffprobe says the file is. */
let probe: { durationSec: number; audio: boolean };
let loudness: string;

beforeEach(async () => {
  t = await makeTestApp();
  probe = { durationSec: 78.4, audio: true };
  loudness = "-19.24";
  t.app.ctx.deps.media = new MediaTools({
    run: async (cmd) => {
      if (cmd === "ffprobe") {
        const streams = probe.audio ? [{ codec_type: "audio", sample_rate: "48000", channels: 2, duration: String(probe.durationSec) }] : [];
        return { stdout: JSON.stringify({ streams, format: { duration: String(probe.durationSec) } }), stderr: "" };
      }
      return { stdout: "", stderr: `{\n"input_i" : "${loudness}",\n"input_tp" : "-4.10",\n"input_lra" : "3.20",\n"input_thresh" : "-29.70",\n"target_offset" : "0.10"\n}` };
    },
  });
  t.telegramFiles.files.set("bed-file", Buffer.from("fake mp3 bytes"));
});
afterEach(() => t.cleanup());

const bedFile = (caption: string, over = {}) => video({ fileId: "bed-file", fileUniqueId: "bed-uniq", mime: "audio/mpeg", fileName: "CIVICS-B01_hopeful_light_acoustic_folk.mp3", caption, ...over });
const allBeds = () => t.db.select().from(beds);

describe("intake", () => {
  test("a #bed audio file becomes a bed, not an upload: lane, moods, plan, measured, one line back", async () => {
    await t.app.handle(bedFile("#bed #civics hopeful warm 84bpm pro"));
    // Nothing said yet: the one line comes once it is measured.
    expect(t.messenger.texts()).toEqual([]);
    await t.app.drain();
    expect(await t.db.select().from(uploads)).toEqual([]);
    const [b] = await allBeds();
    expect(b).toMatchObject({
      lane: "regen-civics",
      source: "suno",
      status: "ready",
      title: "CIVICS-B01 hopeful light acoustic folk",
      durationSec: 78.4,
      loudnessLufs: -19.2,
      bpm: 84,
      moods: ["hopeful", "warm"],
      licenceTier: "pro",
      favorite: false,
      active: true,
      useCount: 0,
    });
    expect(b!.r2Key).toBe(`beds/regen-civics/${b!.id}/CIVICS-B01_hopeful_light_acoustic_folk.mp3`);
    expect(t.blobs.objects.has(b!.r2Key)).toBe(true);
    expect(t.telegramFiles.released).toEqual(["bed-file"]);
    expect(t.messenger.texts()).toEqual([`Bed ${b!.id} added to Regen Civics: CIVICS-B01 hopeful light acoustic folk, 1:18, -19 LUFS, 84 BPM, hopeful, warm. Suno, Pro.`]);
    // The download is the api's, the measure render's.
    expect((await t.db.select().from(jobs)).map((j) => j.kind).filter((k) => k.startsWith("bed_")).sort()).toEqual(["bed_analyze", "bed_capture"]);
  });

  test("no lane tag is DEFAULT_LANE; no plan named is unknown, and the line says it is not for posting", async () => {
    await t.app.handle(bedFile("#bed serene"));
    await t.app.drain();
    const [b] = await allBeds();
    expect(b).toMatchObject({ lane: "divine-union", licenceTier: "unknown", moods: ["serene"] });
    expect(t.messenger.texts().at(-1)).toBe(`Bed ${b!.id} added to Divine Union: CIVICS-B01 hopeful light acoustic folk, 1:18, -19 LUFS, serene. Suno, plan unknown: not for posting until /bed tier ${b!.id} pro.`);
    expect(t.messenger.texts().at(-1)).not.toMatch(/—/);
  });

  test("the same file twice is one bed; a video with #bed is refused", async () => {
    await t.app.handle(bedFile("#bed #du"));
    await t.app.drain();
    await t.app.handle(bedFile("#bed #du"));
    const [b] = await allBeds();
    expect(t.messenger.texts().at(-1)).toBe(`Already have that bed: ${b!.id}.`);
    await t.app.handle(video({ caption: "#bed #du" }));
    expect(t.messenger.texts().at(-1)).toBe("A bed is an audio file: send the MP3 or WAV from Suno with #bed.");
    expect(await allBeds()).toHaveLength(1);
    expect(await t.db.select().from(uploads)).toEqual([]);
  });

  test("a file with no audio, or too short, fails loudly and is not retried; the same file can come again", async () => {
    probe = { durationSec: 0, audio: false };
    await t.app.handle(bedFile("#bed #du"));
    await t.app.drain();
    const [b] = await allBeds();
    expect(b).toMatchObject({ status: "failed", lastError: "there's no audio in that file" });
    expect(t.messenger.texts().at(-1)).toBe(`Bed ${b!.id} didn't take: there's no audio in that file. Send the file again with #bed.`);
    const [job] = await t.db.select().from(jobs).where(eq(jobs.kind, "bed_analyze"));
    expect(job).toMatchObject({ status: "done", attempts: 1 });
    // Sent again, the same row takes it.
    probe = { durationSec: 4, audio: true };
    await t.app.handle(bedFile("#bed #du"));
    await t.app.drain();
    expect(t.messenger.texts().at(-1)).toBe(`Bed ${b!.id} didn't take: it's 0:04 long; a bed is at least 10 seconds. Send the file again with #bed.`);
    expect(await allBeds()).toHaveLength(1);
  });

  test("a plain audio file without #bed is still an upload", async () => {
    await t.app.handle(bedFile("a voice memo about #bedrock"));
    expect(await allBeds()).toEqual([]);
    expect(await t.db.select().from(uploads)).toHaveLength(1);
  });
});

describe("commands", () => {
  async function addBed(caption: string, n: number) {
    t.telegramFiles.files.set(`f${n}`, Buffer.from(`bytes ${n}`));
    await t.app.handle(bedFile(caption, { fileId: `f${n}`, fileUniqueId: `u${n}`, fileName: `Bed ${n}.mp3` }));
    await t.app.drain();
    return (await allBeds()).at(-1)!.id;
  }

  test("/beds lists the lane's library; an empty lane says how to fill it", async () => {
    await t.app.handle(command("beds", "civics"));
    expect(t.messenger.texts().at(-1)).toBe("No Regen Civics beds yet. /beds sheet civics gives you 10 Suno prompts; send each back with #bed #civics.");
    const a = await addBed("#bed #du serene pro", 1);
    const b = await addBed("#bed #du calm", 2);
    await t.app.handle(command("beds"));
    expect(t.messenger.texts().at(-1)!.split("\n")).toEqual([
      "Divine Union beds (2), silent unless you ask for music:",
      `${a} Bed 1, 1:18, -19 LUFS, serene. Suno, Pro. Used 0x.`,
      `${b} Bed 2, 1:18, -19 LUFS, calm. Suno, plan unknown (not for posting). Used 0x.`,
      "* is a favorite. /bed fav 12, /bed off 12, /bed tier 12 pro.",
    ]);
  });

  test("/bed fav, off, on and tier", async () => {
    const id = await addBed("#bed #civics", 1);
    await t.app.handle(command("bed", `fav ${id}`));
    expect(t.messenger.texts().at(-1)).toBe(`Bed ${id} is a favorite now. New edits pick it first.`);
    await t.app.handle(command("bed", `off bed-${id}`));
    expect(t.messenger.texts().at(-1)).toBe(`Bed ${id} is off. New edits won't pick it; pieces that have it keep it. /bed on ${id} brings it back.`);
    await t.app.handle(command("bed", `tier ${id} premier`));
    expect(t.messenger.texts().at(-1)).toBe(`Bed ${id}: Premier, fine for posting. A Redo picks that up on pieces that have it.`);
    const [b] = await allBeds();
    expect(b).toMatchObject({ favorite: true, active: false, licenceTier: "premier" });
    await t.app.handle(command("bed", `on ${id}`));
    await t.app.handle(command("bed", `fav ${id}`));
    expect((await allBeds())[0]).toMatchObject({ favorite: false, active: true });
    await t.app.handle(command("bed", "fav 999"));
    expect(t.messenger.texts().at(-1)).toBe("No bed 999 in the library. /beds lists them.");
    await t.app.handle(command("bed", "shuffle"));
    expect(t.messenger.texts().at(-1)).toBe("Usage: /bed fav 12, /bed off 12, /bed on 12, or /bed tier 12 pro");
  });

  test("/beds sheet du: ten Suno-ready instrumental prompts", async () => {
    await t.app.handle(command("beds", "sheet du"));
    const text = t.messenger.texts().at(-1)!;
    expect(text.split("\n")[0]).toBe("Divine Union bed sheet. In Suno: Custom, Instrumental on, paste one style each.");
    expect(text.split("\n").filter((l) => /^\d+\. instrumental, no vocals, /.test(l))).toHaveLength(10);
    expect(text.length).toBeLessThan(4096);
  });

  test("/beds make: the Eleven Music fallback is off by default, and costs nothing", async () => {
    await t.app.handle(command("beds", "make civics 2"));
    expect(t.messenger.texts().at(-1)).toBe("Eleven Music beds are off; Suno is the source. /beds sheet civics gives you the prompts.");
    expect((await t.db.select().from(jobs)).filter((j) => j.kind === "bed_compose")).toEqual([]);
    expect(await t.db.select().from(spendLedger)).toEqual([]);
  });

  test("with BEDS_ELEVEN_MUSIC on, /beds make composes from the sheet: each call reserved in the ledger, each bed measured", async () => {
    await t.cleanup();
    t = await makeTestApp({ config: { beds: { elevenMusic: true } } });
    t.app.ctx.deps.media = new MediaTools({
      run: async (cmd) =>
        cmd === "ffprobe"
          ? { stdout: JSON.stringify({ streams: [{ codec_type: "audio", sample_rate: "44100", channels: 2, duration: "75" }], format: { duration: "75" } }), stderr: "" }
          : { stdout: "", stderr: '{"input_i" : "-16.00", "input_tp" : "-2.00", "input_lra" : "3.00", "input_thresh" : "-26.00", "target_offset" : "0.00"}' },
    });
    const done = { state: "done" as const, providerJobId: "m", outputs: [{ data: Buffer.from("mp3"), contentType: "audio/mpeg" }] };
    t.providers.adapters.elevenlabs.submitScript = [done, { ...done, providerJobId: "m2" }];
    await t.app.handle(command("beds", "make civics 2"));
    expect(t.messenger.texts().at(-1)).toBe("Making 2 Eleven Music beds for Regen Civics, about $0.40.");
    await t.app.drain();
    const made = await allBeds();
    expect(made.map((b) => [b.source, b.licenceTier, b.status, b.lane])).toEqual([
      ["eleven_music", "paid", "ready", "regen-civics"],
      ["eleven_music", "paid", "ready", "regen-civics"],
    ]);
    // Each prompt is the sheet's, instrumental, at its length.
    const sent = t.providers.adapters.elevenlabs.submits.map((s) => s.input);
    expect(sent.map((i) => [i.instrumental, i.durationSec])).toEqual([[true, 60], [true, 75]]);
    expect(sent[0]!.prompt).toMatch(/^instrumental, no vocals, /);
    // Reserved in the ledger and settled, one row per call.
    expect((await t.db.select().from(spendLedger)).length).toBeGreaterThanOrEqual(2);
    expect(t.messenger.texts().some((m) => m === "Made 2 Eleven Music beds for Regen Civics. Each says when it's in the library.")).toBe(true);
    expect(t.messenger.texts().filter((m) => /^Bed \d+ added to Regen Civics: .*Eleven Music, paid plan\.$/.test(m))).toHaveLength(2);
  });
});
