// QA (2026-11-19, branch claude/qa-e2e): Rye's first real order as ONE
// continuous scenario, wired the way app/main.ts wires production (the
// renders review source with packages and QC, the renders table for QC, the
// real ffmpeg variant renderer and technical QC), with fakes only for paid
// services (Claude, Deepgram) and for HyperFrames (not installed here, so the
// libass fallback). Media is generated with real ffmpeg to match his test
// order: an HDR iPhone clip (10-bit HEVC HLG, rotated), two phones on the same
// moment (the second 2.5 s late, 44.1 kHz), a long clip, footage for two lanes,
// and a voice brief. Everything goes in through the drop page's API.
//
// The test records every seam it finds in `seams` and writes them to
// QA_REPORT (a JSON file) so a run shows them all at once; it fails if any
// hard seam (marked `blocker`) is hit. Skips without ffmpeg and libx265.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, asc, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { AgentRequest, AgentResult } from "../../shared/agent.ts";
import { getJson } from "../../shared/blob.ts";
import { edls, feedbackEvents, gates, jobs, orderFiles, orders, packages, pieces, qcResults, renders, sourceMedia, syncMembers, uploads } from "../../shared/db/schema.ts";
import { latestGate } from "../../shared/gates.ts";
import { orderJsonKey } from "../../shared/order-contract.ts";
import type { Transcript } from "../../shared/transcript.ts";
import type { TranscribeOptions, Transcriber } from "../../stations/02-transcribe/transcriber.ts";
import { RendersReviewSource } from "../../stations/14-render/review-source.ts";
import { downloadResolve } from "../../stations/14-render/station.ts";
import { rendersSource } from "../../stations/15-qc/renders-source.ts";
import { withQc } from "../../stations/15-qc/review.ts";
import { packageSource } from "../../stations/16-package/review.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { button, command, text } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { criticAnswer } from "../helpers/fake-qc.ts";
import { studioResponder } from "../helpers/fake-studio.ts";
import { mix, noise, resample, speechLike } from "../helpers/signals.ts";
import { makeSource, mediaTools, speechTranscript } from "../integration/media.ts";
import { modelPiece } from "../helpers/order-plans.ts";
import { CSRF_HEADER } from "../../app/web/auth.ts";
import { startWeb } from "../helpers/web.ts";

const tools = mediaTools();
const dir = mkdtempSync(path.join(tmpdir(), "qa-e2e-"));
const REPORT = process.env.QA_REPORT ?? path.join(dir, "..", "qa-e2e-report.json");
const LONG_SEC = Number(process.env.QA_LONG_SEC ?? 660);
/** The lane beside Rye's: Regen Civics by default; QA_LANE2=divine-union runs the repeat in Divine Union. */
const LANE2 = (process.env.QA_LANE2 ?? "regen-civics") as "regen-civics" | "divine-union";
const LANE_TAG = LANE2 === "divine-union" ? "du" : "civics";

/** Which object each local "presigned link" holds. */
const linkKeys = new Map<string, string>();
type Seam = { step: string; severity: "blocker" | "major" | "minor" | "info"; ok: boolean; detail: string };
const seams: Seam[] = [];
const log: string[] = [];
function seam(step: string, severity: Seam["severity"], ok: boolean, detail: string): boolean {
  seams.push({ step, severity, ok, detail });
  log.push(`${ok ? "ok  " : "FAIL"} [${severity}] ${step}: ${detail}`);
  return ok;
}
const note = (line: string) => log.push(`     ${line}`);

function wav(file: string, samples: Float32Array, rate: number): void {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((v, i) => data.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 32767))), i * 2));
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  writeFileSync(file, Buffer.concat([h, data]));
}
function ff(args: string[]): void {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostdin", "-v", "error", "-y", ...args], { encoding: "utf8", maxBuffer: 64 << 20 });
  if (r.status !== 0) throw new Error(r.stderr);
}
/** A phone clip: a test picture, the given sound, an iPhone creation time. */
function phone(name: string, audioFile: string, seconds: number, created: string, pattern: string, size = "1280x720"): string {
  const out = path.join(dir, `${name}.mov`);
  ff(["-f", "lavfi", "-i", `${pattern}=s=${size}:r=30:d=${seconds}`, "-i", audioFile, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "libx264", "-preset", "ultrafast", "-g", "30", "-c:a", "aac", "-b:a", "128k", "-shortest", "-metadata", `creation_time=${created}`, out]);
  return out;
}
/** Speech-paced words from `from` to `to` (0.35 s words, 0.1 s gaps, 0.9 s between 8-word sentences), shifted by `shift`. */
function paced(from: number, to: number, shift = 0): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  let t = from;
  for (let i = 0; t + 0.35 < to; i++) {
    out.push({ start: t + shift, end: t + 0.35 + shift });
    t += 0.35 + (i % 8 === 7 ? 0.9 : 0.1);
  }
  return out.filter((w) => w.start > 0);
}
/** Timed words as a transcript: one utterance per 8 words. */
function wordsTranscript(words: { start: number; end: number }[], seconds: number, vocab: string[]): Transcript {
  const ws = words.map((w, i) => ({ word: vocab[i % vocab.length]! + (i % 8 === 7 ? "." : ""), start: Math.round(w.start * 1000) / 1000, end: Math.round(w.end * 1000) / 1000 }));
  const utterances: Transcript["utterances"] = [];
  for (let i = 0; i < ws.length; i += 8) {
    const chunk = ws.slice(i, i + 8);
    utterances.push({ start: chunk[0]!.start, end: chunk.at(-1)!.end, speaker: 0, text: chunk.map((w) => w.word).join(" "), words: chunk });
  }
  return { engine: "deepgram", duration_sec: seconds, speakers: 1, utterances };
}

/** Deepgram's fake: answers per file, by the uploads row's filename. Never a paid call. */
class ByFileTranscriber implements Transcriber {
  readonly calls: { url: string; file: string | null; opts: TranscribeOptions }[] = [];
  private readonly t: () => TestApp;
  private readonly byName: Map<string, Transcript>;
  constructor(t: () => TestApp, byName: Map<string, Transcript>) {
    this.t = t;
    this.byName = byName;
  }
  async transcribeUrl(url: string, opts: TranscribeOptions = {}): Promise<Transcript> {
    const key = linkKeys.get(url) ?? decodeURIComponent(new URL(url).pathname.slice(1));
    const db = this.t().db;
    let file: string | null = null;
    const [byKey] = await db.select({ name: orderFiles.filename }).from(orderFiles).where(eq(orderFiles.r2Key, key));
    if (byKey) file = byKey.name;
    else {
      const [m] = await db.select({ sourceId: sourceMedia.sourceId }).from(sourceMedia).where(eq(sourceMedia.audioKey, key));
      const [f] = m ? await db.select({ name: orderFiles.filename }).from(orderFiles).where(eq(orderFiles.sourceId, m.sourceId)) : [];
      file = f?.name ?? null;
    }
    this.calls.push({ url, file, opts });
    const tr = file ? this.byName.get(file) : undefined;
    if (!tr) throw new Error(`fake transcriber: no transcript for ${url} (${file})`);
    return structuredClone(tr);
  }
}

type Browser = (p: string, init?: { method?: string; body?: unknown; raw?: Buffer }) => Promise<Response>;

describe.skipIf(!tools.ffmpeg || !tools.x265)("QA: Rye's first real order, end to end", () => {
  let t: TestApp;
  let web: { base: string; stop: () => Promise<void> };
  const transcripts = new Map<string, Transcript>();
  const files: { name: string; file: string; type: string; role?: "brief" }[] = [];

  beforeAll(async () => {
    // 1. The media.
    const R = 48_000;
    // a. The HDR iPhone clip, Rye's lane: 10-bit HEVC HLG, stored turned with a display matrix, iPhone tracks.
    // QA_HDR_4K=1: the size an iPhone records (2160 x 3840 as displayed), to measure memory.
    const big = process.env.QA_HDR_4K === "1";
    const hdr = makeSource(path.join(dir, "IMG_1001.MOV"), { width: big ? 2160 : 720, height: big ? 3840 : 1280, seconds: 24, speech: { from: 0.5, to: 23 }, hdr: "hlg", rotate: 90, phoneTracks: true });
    transcripts.set("IMG_1001.MOV", wordsTranscript(paced(0.5, 23), 24, "Arr the treasure is a jar of heirloom tomato seeds matey".split(" ")));
    // b, c. Two phones on the same moment, Regen Civics: B started 2.5 s later at 44.1 kHz.
    const scene = speechLike(48, R, 101);
    const a = mix(scene.samples.subarray(0, 45 * R), noise(45 * R, 0.01, 102));
    const bAt48 = mix(scene.samples.subarray(Math.round(2.5 * R), Math.round(2.5 * R) + 45 * R), noise(45 * R, 0.02, 103));
    wav(path.join(dir, "a.wav"), a, R);
    wav(path.join(dir, "b.wav"), resample(bAt48, R, 44_100), 44_100);
    const vocab = "The seed bank opened today and every neighbor brought one jar of beans to share".split(" ");
    transcripts.set("IMG_2001.MOV", wordsTranscript(paced(1, 44), 45, vocab));
    transcripts.set("IMG_7001.MOV", wordsTranscript(paced(1, 44, -2.5), 45, vocab));
    const pA = phone("IMG_2001", path.join(dir, "a.wav"), 45, "2026-11-12T16:00:00.000000Z", "testsrc2");
    const pB = phone("IMG_7001", path.join(dir, "b.wav"), 45, "2026-11-12T16:00:02.000000Z", "smptebars");
    // d. The long clip, Regen Civics.
    // Its own voice (speechLike, another seed), so it can't sync with the other clips by accident.
    const longScene = speechLike(LONG_SEC, R, 301);
    wav(path.join(dir, "long.wav"), mix(longScene.samples, noise(LONG_SEC * R, 0.01, 302)), R);
    const long = phone("IMG_3001", path.join(dir, "long.wav"), LONG_SEC, "2026-11-13T10:00:00.000000Z", "rgbtestsrc", "640x360");
    transcripts.set("IMG_3001.MOV", wordsTranscript(paced(1, LONG_SEC - 1), LONG_SEC, "Here is how the seed library works and why we keep the rare ones cold".split(" ")));
    // e. The voice brief (m4a), as the drop page records it.
    const brief = path.join(dir, "brief.m4a");
    ff(["-f", "lavfi", "-i", "sine=f=220:d=6", "-c:a", "aac", "-b:a", "64k", brief]);
    transcripts.set("brief.m4a", {
      engine: "deepgram",
      duration_sec: 6,
      speakers: 1,
      utterances: [{ start: 0.2, end: 5.8, speaker: 0, text: "A YouTube piece on the seed bank with my voice on the long one, shorts for Regen Civics and for me, and some pirate fun.", words: [{ word: "A", start: 0.2, end: 0.3 }] }],
    });
    files.push(
      { name: "IMG_1001.MOV", file: hdr, type: "video/quicktime" },
      { name: "IMG_2001.MOV", file: pA, type: "video/quicktime" },
      { name: "IMG_7001.MOV", file: pB, type: "video/quicktime" },
      { name: "IMG_3001.MOV", file: long, type: "video/quicktime" },
      { name: "brief.m4a", file: brief, type: "audio/mp4", role: "brief" },
    );

    // 2. The app, wired as app/main.ts wires production, with fakes only for paid services and HyperFrames.
    t = await makeTestApp();
    const transcriber = new ByFileTranscriber(() => t, transcripts);
    const notInstalled = { workers: 1, renderWindow: async () => { throw new Error("hyperframes is not installed on this machine (QA)"); } };
    Object.assign(t.app.ctx.deps, {
      transcriber,
      variantRenderer: undefined,
      renderTools: undefined,
      graphics: notInstalled,
      renderResolve: downloadResolve(t.blobs),
      qcRenders: rendersSource(t.db),
      qcTechnical: undefined,
      review: withQc(new RendersReviewSource({ blobs: t.blobs, packages: packageSource(t.config) }), () => t.app.ctx.deps.qcRenders),
    });
    // A presigned link that ffmpeg can open on this machine: the object written to a file (R2's links in production).
    const linkDir = mkdtempSync(path.join(dir, "links-"));
    let linkN = 0;
    t.blobs.presignGet = async (key: string) => {
      const file = path.join(linkDir, `${++linkN}-${key.replace(/[^A-Za-z0-9._-]+/g, "_")}`);
      writeFileSync(file, await t.blobs.get(key));
      linkKeys.set(file, key);
      return file;
    };
    web = await startWeb(t);
  }, 900_000);

  afterAll(async () => {
    writeFileSync(REPORT, JSON.stringify({ seams, log, messages: t?.messenger.sent.map((m) => ({ id: m.id, text: m.text, buttons: (m as { buttons?: unknown }).buttons ?? null })), edits: t?.messenger.edits }, null, 2));
    await web?.stop();
    await t?.cleanup();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  });

  /** The worker, as the live loops run it: ticks until idle, wakes deferred drivers (they look again every 30 to 60 s live). */
  async function settle(label: string, until: () => Promise<boolean>, rounds = 60): Promise<boolean> {
    for (let i = 0; i < rounds; i++) {
      if (await until()) return true;
      try {
        await t.app.drain(300);
      } catch (err) {
        note(`${label}: drain ${String(err)}`);
      }
      await t.db.update(jobs).set({ runAfter: new Date(0) }).where(inArray(jobs.status, ["queued", "failed"]));
    }
    return until();
  }

  /** Sign in through the one-time link /drop sends, as Safari does. */
  async function signInDrop(lane: string): Promise<Browser> {
    await t.app.handle(command("drop", lane));
    const msg = t.messenger.texts().at(-1) ?? "";
    note(`/drop answered: ${JSON.stringify(msg)}`);
    const link = /https:\/\/studio\.test\/enter\?t=\S+/.exec(msg)?.[0];
    if (!link) throw new Error("no drop link");
    const res = await fetch(link.replace("https://studio.test", web.base), { redirect: "manual" });
    const jar = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    const csrf = decodeURIComponent(/studio_csrf=([^;]+)/.exec(jar)?.[1] ?? "");
    return (p, init = {}) =>
      fetch(`${web.base}${p}`, {
        method: init.method ?? (init.body !== undefined ? "POST" : "GET"),
        headers: { cookie: jar, [CSRF_HEADER]: csrf, "content-type": "application/json" },
        ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      });
  }
  const json = async (r: Response) => {
    const body = await r.text();
    if (r.status >= 300) throw new Error(`${r.url} answered ${r.status}: ${body}`);
    return JSON.parse(body) as Record<string, any>;
  };

  /** The planner's fake runs: routing by lane, one plan per lane, and the replan. */
  function planner(route: unknown, perLane: Record<string, unknown[]>, replan: Record<string, unknown[]>): (req: AgentRequest) => AgentResult | null {
    return (req) => {
      if (req.purpose === "order_route") return success(route, 0.05, 1);
      if (req.purpose === "order_plan") return success({ pieces: perLane[req.lane ?? ""] ?? [], shoot_list: [], questions: [], deferred: [] }, 0.2, 2);
      if (req.purpose === "order_replan") return success({ pieces: replan[req.lane ?? ""] ?? [], shoot_list: [], questions: [], deferred: [] }, 0.2, 2);
      if (req.purpose === "critic") return success(criticAnswer(), 0.04, 1);
      if (req.purpose === "direct_revise") return success({ ops: [{ op: "set_captions", set: { max_words: 4 } }], approve_odds: 0.6 }, 0.05, 1);
      return null;
    };
  }

  let orderId = "";
  let seq = 0;

  test("drop: four videos and a voice brief through the drop page's API, multipart", { timeout: 900_000 }, async () => {
    const api = await signInDrop(LANE_TAG);
    const created = await json(await api("/api/orders", { body: { lane: LANE2, toggles: { shorts: true, longform: true, rush: false } } }));
    orderId = created.orderId;
    for (const f of files) {
      const body = readFileSync(f.file);
      const ticket = await json(await api(`/api/orders/${orderId}/files`, { body: { name: f.name, size: body.length, type: f.type, lastModified: 1_763_400_000_000, fingerprint: createHash("sha256").update(body).digest("hex"), ...(f.role ? { role: f.role } : {}) } }));
      if (ticket.role === "brief") {
        await t.s3.put(ticket.putUrl, body);
        await json(await api(`/api/files/${ticket.fileId}/complete`, { body: { parts: [] } }));
        continue;
      }
      const n = Math.ceil(body.length / ticket.partSize);
      const signed = await json(await api(`/api/files/${ticket.fileId}/parts`, { body: { parts: Array.from({ length: n }, (_, j) => j + 1) } }));
      const parts = [];
      for (const { n: pn, url } of signed.urls) parts.push({ n: pn, etag: await t.s3.put(url, body.subarray((pn - 1) * ticket.partSize, pn * ticket.partSize)) });
      const done = await json(await api(`/api/files/${ticket.fileId}/complete`, { body: { parts } }));
      seam("drop", "blocker", done.file.status === "complete", `${f.name}: ${body.length} bytes in ${n} part(s), file ${done.file.status}`);
    }
    const sent = await json(await api(`/api/orders/${orderId}/submit`, { method: "POST" }));
    note(`submit: ${JSON.stringify(sent)}`);
    const [o] = await t.db.select().from(orders).where(eq(orders.id, orderId));
    seq = o!.seq;
    seam("drop", "blocker", o!.status === "submitted", `order ${seq} is ${o!.status}`);
    const ups = await t.db.select().from(uploads).where(eq(uploads.orderId, orderId));
    for (const u of ups) seam("drop", "major", t.blobs.objects.get(u.r2Key)?.body.length === u.bytes, `${u.r2Key}: ${u.bytes} bytes stored ${t.blobs.objects.get(u.r2Key)?.body.length}`);
    const ack = t.messenger.texts().find((s) => s.startsWith(`Order ${seq}:`));
    seam("drop", "major", !!ack, `ack: ${JSON.stringify(ack)}`);
    // The ack is sent at submit; a voice brief is not yet transcribed, so the brief shows as "voice note".
  });

  test("understand, plan, G0: approve after one Edit with a note", { timeout: 1_800_000 }, async () => {
    expect(orderId).not.toBe("");
    const longform = modelPiece({ format: "longform", intent: "The seed bank day, start to finish", platforms: ["youtube_long"], length_sec: { min: Number(process.env.QA_LONGFORM_MIN ?? 20), max: 720 }, hook_variants: 1, videos: [{ video: 2, hint_lines: [] }, { video: 3, hint_lines: [] }, { video: 4, hint_lines: [] }], adds: { graphics: true, broll: false, voiceover: "Rye", music: false, ai_shots: false } });
    const angles = modelPiece({ intent: "The jar handoff, both angles", length_sec: { min: 3, max: 40 }, videos: [{ video: 2, hint_lines: [] }, { video: 3, hint_lines: [] }] });
    const civShorts = modelPiece({ intent: "Seed bank shorts", count: 2, length_sec: { min: 3, max: 40 }, videos: [{ video: 4, hint_lines: [] }] });
    const ryeShort = modelPiece({ intent: "Pirate fun with the HDR clip", platforms: ["instagram_reel", "linkedin"], length_sec: { min: 3, max: 20 }, videos: [{ video: 1, hint_lines: [] }] });
    // A Divine Union order can't send footage to another lane (shared/lanes.ts mayRoute): everything stays in Divine Union.
    const du = LANE2 === "divine-union";
    const duPirate = { ...ryeShort, platforms: ["youtube_short", "tiktok"] };
    const route = du
      ? { groups: [{ lane: LANE2, series: null, ask: "a YouTube piece, shorts, and some pirate fun", videos: [1, 2, 3, 4] }], deferred: [], clarify: [] }
      : { groups: [{ lane: LANE2, series: null, ask: "a YouTube piece with my voice on it, shorts", videos: [2, 3, 4] }, { lane: "rye", series: null, ask: "pirate fun shorts", videos: [1] }], deferred: [], clarify: [] };
    const plan = du
      ? planner(route, { [LANE2]: [longform, angles, civShorts, duPirate] }, { [LANE2]: [{ ...longform, keep: 1 }, { ...angles, keep: 2 }, { ...civShorts, keep: 3, count: 1, intent: "One seed bank short" }, { ...duPirate, keep: 4 }] })
      : planner(route, { [LANE2]: [longform, angles, civShorts], rye: [ryeShort] }, {
          [LANE2]: [{ ...longform, keep: 1 }, { ...angles, keep: 2 }, { ...civShorts, keep: 3, count: 1, intent: "One seed bank short" }],
          rye: [{ ...ryeShort, keep: 4 }],
        });
    const base = studioResponder();
    // The fake Director never writes an end card's text; a real one does (Check C25).
    const studio = (req: AgentRequest): AgentResult | null => {
      const res = base(req);
      if (req.purpose === "direct" && res?.outcome === "success") {
        const out = res.output as { versions: { ending: { kind: string; text: string | null } }[]; beats: unknown[] };
        for (const v of out.versions) if (v.ending.kind === "end_card") v.ending.text = "More at the seed bank.";
        // Divine Union's kit requires an end card beat on a version that ends on one.
        if (req.lane === "divine-union" && out.versions.some((v) => v.ending.kind === "end_card")) {
          out.beats.push({ id: "e1", kind: "end_card", at: null, text: "Now booking.", who: null, cta: null, motion: "fade", duration: 0.7, hold_sec: null });
        }
      }
      return res;
    };
    t.agent.otherwise((req) => plan(req) ?? studio(req));

    const t0 = Date.now();
    const reached = await settle("understand", async () => ["plan_review", "failed", "killed"].includes((await t.db.select().from(orders).where(eq(orders.id, orderId)))[0]!.status), 80);
    const [o] = await t.db.select().from(orders).where(eq(orders.id, orderId));
    seam("understand", "blocker", reached && o!.status === "plan_review", `order ${o!.status} after ${Math.round((Date.now() - t0) / 1000)} s; lastError ${o!.lastError ?? "none"}`);
    const media = await t.db.select().from(sourceMedia).where(eq(sourceMedia.orderId, orderId));
    seam("understand", "blocker", media.length === 4 && media.every((m) => m.proxyKey && m.audioKey && m.signalsKey), `source_media rows ${media.length}, each with proxy, FLAC, signals: ${media.map((m) => `${!!m.proxyKey}/${!!m.audioKey}/${!!m.signalsKey}`).join(" ")}`);
    const mem = await t.db.select().from(syncMembers);
    note(`sync members: ${JSON.stringify(mem.map((m) => ({ s: m.sourceId, off: m.offsetSec, conf: m.confidence, flagged: m.flagged })))}`);
    seam("understand", "major", mem.length === 2 && mem.every((m) => !m.flagged), `two phones synced: ${mem.length} members`);
    const sheet = (await getJson(t.blobs, orderJsonKey(orderId))) as Record<string, any>;
    note(`order.json brief: ${JSON.stringify(sheet.brief)}`);
    seam("understand", "major", /pirate/.test(sheet.brief?.transcript ?? "") || /pirate/.test(sheet.brief?.text ?? ""), `voice brief reached order.json: ${JSON.stringify(sheet.brief?.transcript ?? sheet.brief?.text)}`);
    const hdrSrc = sheet.sources.find((s: { filename: string }) => s.filename === "IMG_1001.MOV");
    note(`HDR source in order.json: ${JSON.stringify(hdrSrc)}`);
    const hdrMedia = media.find((m) => m.sourceId === hdrSrc?.source_id);
    note(`HDR probe: ${JSON.stringify(hdrMedia?.probe)} flags ${JSON.stringify((hdrMedia as { flags?: unknown })?.flags)}`);
    const routeReq = t.agent.requests.find((r) => r.purpose === "order_route");
    seam("plan", "major", !!routeReq && /pirate/.test(routeReq.prompt), "the router saw the voice brief's words");

    const card = t.messenger.sent.find((m) => m.text.startsWith(`Order ${seq} plan (v1)`));
    note(`G0 card v1:\n${card?.text}`);
    seam("G0", "blocker", !!card, "the plan card v1 was sent");
    seam("G0", "major", /Not yet:.*(voice|narration)/is.test(card?.text ?? ""), "the voiceover ask is listed under Not yet");

    // Edit, then the note as a reply to the prompt.
    const g1 = await latestGate(t.db, orderId);
    await t.app.handle(button(`g:${g1!.id}:r`));
    const prompt = t.messenger.sent.at(-1)!;
    note(`Edit prompt: ${JSON.stringify(prompt.text)}`);
    await t.app.handle(text("Only one seed bank short, keep the rest.", 900, prompt.id));
    note(`after note: ${JSON.stringify(t.messenger.texts().at(-1))}`);
    const replanned = await settle("replan", async () => (await t.db.select().from(orders).where(eq(orders.id, orderId)))[0]!.planVersion >= 2 && (await t.db.select().from(orders).where(eq(orders.id, orderId)))[0]!.status === "plan_review", 20);
    const card2 = t.messenger.sent.find((m) => m.text.startsWith(`Order ${seq} plan (v2)`));
    note(`G0 card v2:\n${card2?.text}`);
    seam("G0", "blocker", replanned && !!card2, `plan v2 card sent: ${!!card2}`);
    const replanLanes = t.agent.requests.filter((r) => r.purpose === "order_replan").map((r) => r.lane);
    note(`replan runs per lane: ${JSON.stringify(replanLanes)}`);

    const g2 = await latestGate(t.db, orderId);
    await t.app.handle(button(`g:${g2!.id}:a`));
    note(`after approve: ${JSON.stringify(t.messenger.texts().at(-1))}`);
    const ps = await t.db.select().from(pieces).where(eq(pieces.orderId, orderId)).orderBy(asc(pieces.id));
    note(`pieces: ${JSON.stringify(ps.map((p) => [p.id.slice(-4), p.lane, p.format, p.status]))}`);
    seam("G0", "blocker", ps.length > 0 && ps.every((p) => ["queued", "dropped"].includes(p.status)), `${ps.length} pieces queued`);
  });

  test("make: mine, direct, enhance, render, QC, critic, package, review", { timeout: 3_600_000 }, async () => {
    const t0 = Date.now();
    const live = async () => (await t.db.select().from(pieces).where(eq(pieces.orderId, orderId))).filter((p) => p.status !== "dropped");
    const allDone = await settle("make", async () => (await live()).every((p) => ["in_review", "failed", "killed"].includes(p.status)), 120);
    const ps = await live();
    note(`make took ${Math.round((Date.now() - t0) / 1000)} s`);
    for (const p of ps) note(`piece ${p.id.slice(-4)} ${p.lane} ${p.format}: ${p.status} step ${p.step} edl v${p.edlVersion} ${p.failedStage ?? ""} ${p.lastError ?? ""}`);
    seam("make", "blocker", allDone && ps.every((p) => p.status === "in_review"), `pieces: ${ps.map((p) => `${p.id.slice(-4)}=${p.status}${p.failedStage ? `@${p.failedStage}` : ""}`).join(", ")}`);
    const kinds = new Map<string, Record<string, number>>();
    for (const j of await t.db.select().from(jobs)) {
      const k = kinds.get(j.kind) ?? {};
      k[j.status] = (k[j.status] ?? 0) + 1;
      kinds.set(j.kind, k);
    }
    note(`jobs: ${JSON.stringify(Object.fromEntries(kinds))}`);
    const dead = await t.db.select().from(jobs).where(eq(jobs.status, "dead"));
    for (const d of dead) note(`dead ${d.kind} ${d.subject}: ${d.lastError}`);
    seam("make", "major", dead.length === 0, `${dead.length} dead jobs`);
    seam("enhance", "major", kinds.has("enhance_order") || kinds.has("enhance_voice") || kinds.has("enhance_picture"), `enhance jobs ran: ${["enhance_order", "enhance_voice", "enhance_picture"].map((k) => `${k}=${JSON.stringify(kinds.get(k) ?? {})}`).join(" ")}`);
    const rs = await t.db.select().from(renders).where(eq(renders.orderId, orderId));
    note(`renders: ${JSON.stringify(rs.map((r) => [r.pieceId.slice(-4), r.edlVersion, r.role, r.variantKey, r.status, r.graphics, r.platforms, r.flags]))}`);
    seam("render", "blocker", rs.length > 0 && rs.every((r) => r.status === "done"), `${rs.length} renders, ${rs.filter((r) => r.status === "done").length} done`);
    seam("render", "major", rs.every((r) => r.graphics !== "hyperframes" && r.flags.includes("graphics_libass_fallback")), "every render marks the libass fallback (HyperFrames is not installed here)");
    const enhancedFlag = rs.map((r) => (r as { enhanced?: boolean }).enhanced);
    note(`renders.enhanced: ${JSON.stringify(enhancedFlag)}`);
    seam("enhance", "major", rs.some((r) => !r.flags.some((f) => f.startsWith("picture_not_enhanced"))), `renders flagged picture_not_enhanced: ${rs.filter((r) => r.flags.some((f) => f.startsWith("picture_not_enhanced"))).length} of ${rs.length}`);
    const qc = await t.db.select().from(qcResults);
    note(`qc: ${JSON.stringify(qc.map((q) => [q.pieceId.slice(-4), q.edlVersion, q.role, q.layer, q.pass, (q as { issues?: unknown }).issues]))}`.slice(0, 6000));
    seam("qc", "major", qc.length > 0, `${qc.length} qc rows; ${qc.filter((q) => !q.pass).length} failing`);
    const pk = await t.db.select().from(packages);
    note(`packages: ${JSON.stringify(pk.map((p) => [p.pieceId.slice(-4), p.platform, p.status, p.lint]))}`);
    seam("package", "blocker", pk.length > 0 && pk.every((p) => p.status === "ready"), `${pk.length} packages, ${pk.filter((p) => p.status === "ready").length} ready`);
    for (const p of ps.filter((x) => x.format === "longform")) {
      const e = await t.db.select().from(edls).where(eq(edls.pieceId, p.id));
      note(`long-form EDLs: ${JSON.stringify(e.map((x) => [x.version, x.madeBy, x.checkOk]))}`);
    }
    const stitched = [];
    for (const p of ps) {
      const e = await t.db.select().from(edls).where(and(eq(edls.pieceId, p.id), eq(edls.version, p.edlVersion)));
      if (!e[0]) continue;
      const doc = (await getJson(t.blobs, e[0].r2Key)) as { sources: Record<string, { sync_group: string | null }>; segments: { src: string; audio_from: string }[]; made_by: string };
      note(`EDL ${p.id.slice(-4)} v${p.edlVersion} ${doc.made_by}: sources ${JSON.stringify(doc.sources)} segs ${JSON.stringify(doc.segments.map((s) => [s.src, s.audio_from]))}`);
      if (new Set(doc.segments.map((s) => s.src)).size > 1) stitched.push(p.id);
    }
    seam("direct", "major", stitched.length > 0, `pieces combining two videos: ${stitched.length}`);
    const cards = t.messenger.cards().filter((c) => c.text.startsWith(`Order ${seq}:`));
    note(`order cards: ${JSON.stringify(cards.map((c) => c.text))}; edits ${JSON.stringify(t.messenger.edits.slice(-5))}`);
    seam("review", "major", cards.length === 1, `one order card in Telegram: ${cards.length}`);
  });

  test("review room: approve with hook and title, Redo with a frame note, Kill with why, batch, long-form, zip", { timeout: 1_800_000 }, async () => {
    const api = await signInDrop(LANE_TAG);
    const room = await json(await api(`/api/orders/${orderId}/review`));
    note(`room: ${room.pieces.length} pieces; batch ${JSON.stringify(room.batch)}`);
    for (const p of room.pieces) {
      note(`  ${p.id.slice(-4)} ${p.format} gate ${p.gate?.status} clean ${p.clean} batchable ${p.batchable} notices ${JSON.stringify(p.notices)} hooks ${p.hooks?.length} platforms ${JSON.stringify(p.platforms?.map((x: { platform: string; packageId: string | null }) => [x.platform, !!x.packageId]))} master ${!!p.master?.url}`);
      note(`    qc ${JSON.stringify(p.qc)} critic ${JSON.stringify(p.critic)} kayfabe ${JSON.stringify(p.kayfabe)} taste ${JSON.stringify(p.taste)} lint ${JSON.stringify(p.platforms?.map((x: { lint: unknown }) => x.lint))}`.slice(0, 2500));
      if (!p.master?.url) seam("review", "major", p.gate?.status !== "open", `piece ${p.id.slice(-4)} has no render, yet its review gate is open (Approve works on a piece with nothing to watch)`);
    }
    const shorts = room.pieces.filter((p: { format: string }) => p.format !== "longform");
    const long = room.pieces.find((p: { format: string }) => p.format === "longform");
    seam("review", "blocker", shorts.length >= 3, `${shorts.length} shorts in the room`);
    // Rendered shorts first, so the approve, the Redo and the kill act on pieces that have media.
    const ordered = [...shorts.filter((p: { master?: { url?: string } }) => p.master?.url), ...shorts.filter((p: { master?: { url?: string } }) => !p.master?.url)];
    const [one, two, three] = ordered;

    // 1. Approve with a hook pick and an edited title.
    const pf = one.platforms.find((x: { packageId: string | null }) => x.packageId);
    const hook = one.hooks?.[1]?.id ?? one.hooks?.[0]?.id ?? null;
    const a1 = await api(`/api/gates/${one.gate.id}/decide`, { body: { decision: "approve", version: one.gate.version, choice: { ...(hook ? { hook } : {}), edits: pf ? { [pf.packageId]: { title: "Seeds for the whole street" } } : {} } } });
    seam("review", "blocker", a1.status === 200, `approve with hook ${hook} and title: ${a1.status} ${a1.status === 200 ? "" : await a1.text()}`);

    // 2. Redo with a note pinned to a frame of the master.
    const pin = await api(`/api/pieces/${two.id}/notes`, { body: { edlVersion: two.edlVersion ?? 1, renderId: two.master?.renderId, frameIn: 30, fps: two.master?.fps ?? 30, text: "the cut lands late here" } });
    const pinBody = pin.status === 200 ? await pin.json() : null;
    seam("review", "major", pin.status === 200, `frame note: ${pin.status} ${pinBody ? "" : await pin.text()}`);
    const r2 = await api(`/api/gates/${two.gate.id}/decide`, { body: { decision: "redo", version: two.gate.version, note: "Tighter captions", pins: pinBody ? [pinBody.note.id] : [] } });
    seam("review", "blocker", r2.status === 200, `redo: ${r2.status}`);
    const redoT0 = Date.now();
    const back = await settle("redo", async () => {
      const [p] = await t.db.select().from(pieces).where(eq(pieces.id, two.id));
      return p!.status === "in_review" && p!.edlVersion >= 2;
    }, 60);
    const [twoAfter] = await t.db.select().from(pieces).where(eq(pieces.id, two.id));
    seam("review", "blocker", back, `Redo came back as v${twoAfter!.edlVersion}, ${twoAfter!.status} at ${twoAfter!.step} in ${Math.round((Date.now() - redoT0) / 1000)} s (${twoAfter!.lastError ?? ""})`);
    const v2renders = await t.db.select().from(renders).where(and(eq(renders.pieceId, two.id), eq(renders.edlVersion, 2)));
    seam("review", "major", v2renders.length > 0 && v2renders.every((r) => r.status === "done"), `v2 renders: ${v2renders.length}`);
    const v2pk = await t.db.select().from(packages).where(and(eq(packages.pieceId, two.id), eq(packages.version, 2)));
    seam("review", "major", v2pk.length > 0, `v2 packages: ${v2pk.length}`);

    // 3. Kill, then why.
    const k1 = await json(await api(`/api/gates/${three.gate.id}/decide`, { body: { decision: "kill", version: three.gate.version } }));
    const k2 = await api(`/api/gates/${three.gate.id}/decide`, { body: { decision: "kill", version: k1.gate.version, note: "Too close to the other short" } });
    seam("review", "major", k2.status === 200, `kill with why: ${k2.status}`);

    // 4. Batch the rest, from the board's own set.
    const board = await json(await api(`/api/orders/${orderId}/review`));
    note(`board batch: ${JSON.stringify(board.batch)}`);
    const items = board.batch.items.map(({ gateId, version }: { gateId: string; version: number }) => ({ gateId, version }));
    if (items.length) {
      const b = await api("/api/gates/batch", { body: { orderId, items, count: items.length } });
      const bj = b.status === 200 ? await b.json() : await b.text();
      note(`batch: ${b.status} ${JSON.stringify(bj)}`);
      seam("review", "major", b.status === 200, `batch approve of ${items.length}`);
    } else seam("review", "major", false, "the board offered nothing to batch approve (nothing passed QC, or every piece is decided)");
    if (long) {
      const lg = (await json(await api(`/api/orders/${orderId}/review`))).pieces.find((p: { id: string }) => p.id === long.id);
      seam("review", "info", !board.batch.items.some((i: { pieceId: string }) => i.pieceId === long.id), "the long-form is not in the batch");
      const la = await api(`/api/gates/${lg.gate.id}/decide`, { body: { decision: "approve", version: lg.gate.version } });
      seam("review", "major", la.status === 200, `long-form's own Approve: ${la.status}`);
    }
    const statuses = (await t.db.select().from(pieces).where(eq(pieces.orderId, orderId))).map((p) => `${p.id.slice(-4)}=${p.status}`);
    note(`after review: ${statuses.join(", ")}`);

    // 5. Download one package: the zip route, then the render job, then the link.
    const approvedIds = (await t.db.select().from(pieces).where(and(eq(pieces.orderId, orderId), eq(pieces.status, "approved")))).map((p) => p.id);
    const zippable = (await t.db.select().from(packages)).filter((p) => approvedIds.includes(p.pieceId));
    note(`packages of approved pieces: ${JSON.stringify(zippable.map((p) => [p.pieceId.slice(-4), p.version, p.platform, p.status]))}`);
    const [firstPkg] = zippable;
    if (!firstPkg) {
      seam("package", "blocker", false, "no approved piece has a package to download");
      return;
    }
    const z1 = await api(`/api/packages/${firstPkg!.id}/zip`, { method: "POST" });
    note(`zip 1: ${z1.status} ${await z1.text()}`);
    await settle("zip", async () => !!(await t.db.select().from(packages).where(eq(packages.id, firstPkg!.id)))[0]!.zipKey, 10);
    const z2 = await api(`/api/packages/${firstPkg!.id}/zip`, { method: "POST" });
    const z2b = await z2.text();
    note(`zip 2: ${z2.status} ${z2b}`);
    const [zipped] = await t.db.select().from(packages).where(eq(packages.id, firstPkg!.id));
    seam("package", "blocker", z2.status === 200 && !!zipped!.zipKey && (t.blobs.objects.get(zipped!.zipKey!)?.body.length ?? 0) > 0, `zip made: ${zipped!.zipKey} ${t.blobs.objects.get(zipped!.zipKey ?? "")?.body.length ?? 0} bytes`);

    // 6. The order finishes once every live piece is decided.
    await settle("done", async () => (await t.db.select().from(orders).where(eq(orders.id, orderId)))[0]!.status === "done", 5);
    const [o] = await t.db.select().from(orders).where(eq(orders.id, orderId));
    seam("review", "major", o!.status === "done", `order is ${o!.status}`);
    const fe = await t.db.select().from(feedbackEvents).orderBy(feedbackEvents.id);
    note(`feedback events: ${JSON.stringify(fe.map((e) => [e.lane, e.stage, e.platform, e.target?.replace(/[0-9A-Z]{26}/g, "ID"), e.via, e.text]))}`);
    const allGates = await t.db.select().from(gates);
    note(`gates: ${JSON.stringify(allGates.map((g) => [g.kind, g.subjectRef.slice(-4), g.status]))}`);
  });

  test("the hard seams: none", () => {
    const hard = seams.filter((s) => !s.ok && s.severity === "blocker");
    expect(hard.map((s) => `${s.step}: ${s.detail}`)).toEqual([]);
  });
});
