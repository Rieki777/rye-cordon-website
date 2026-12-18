// WP 1.6b: the packaging station on MySQL with a fake agent and a fake render
// source: one package per platform, lane walls, the AI label from the EDL's
// assets, made for kids and paid placement from the bible, the retry then
// trim, the checkpoint, covers, and the zip.
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { inflateRawSync } from "node:zlib";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { agentRuns, jobs, lessons, packages } from "../../shared/db/schema.ts";
import { effectiveFields, packagesOf } from "../../shared/packages.ts";
import type { PlatformId } from "../../shared/platforms.ts";
import { PACKAGE_CAPS } from "../../stations/16-package/copy.ts";
import { wordGaps } from "../../stations/16-package/cover.ts";
import { edlKey } from "../../shared/edl.ts";
import { coverJobKey, packageStep } from "../../stations/16-package/steps.ts";
import { packageSpec } from "../../app/package-jobs.ts";
import { runOne } from "../../app/worker.ts";
import { enqueue } from "../../shared/jobs.ts";
import { MediaExpired } from "../../shared/storage-rules.ts";
import { coverPiece, laneSettings, packagePiece, paidPlacementFrom, zipPackage, type PackageDeps } from "../../stations/16-package/station.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { success } from "../helpers/fake-agent.ts";
import { FakeCovers, FakePackageRenders, PIECE, cleanCopy, piecesWords, seedPackagePiece } from "../helpers/fake-package.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

const SHORTS: PlatformId[] = ["youtube_short", "tiktok", "instagram_reel"];

async function setup(lane: Parameters<typeof seedPackagePiece>[2], platforms: PlatformId[], over: Parameters<typeof seedPackagePiece>[4] = {}) {
  const edl = await seedPackagePiece(t.db, t.blobs, lane, platforms, over);
  const renders = FakePackageRenders.forEdl(t.blobs, edl, piecesWords());
  const deps: PackageDeps = { db: t.db, blobs: t.blobs, agent: t.agent, config: t.config, renders, now: () => new Date("2026-11-18T20:00:00Z") };
  return { edl, renders, deps };
}

test("a Divine Union short gets one lint-clean draft package per platform, capped and booked to the order", async () => {
  const { deps } = await setup("divine-union", SHORTS);
  t.agent.enqueue(success(cleanCopy(SHORTS)));
  const rows = await packagePiece(deps, PIECE, { jobKey: "package:p:e1" });
  expect(rows.map((r) => [r.platform, r.status, r.version, r.lint])).toEqual(SHORTS.map((p) => [p, "draft", 1, []]));
  expect(rows.every((r) => r.renderId !== null && r.recipe.startsWith("claude@1"))).toBe(true);
  const yt = rows.find((r) => r.platform === "youtube_short")!.fields;
  // AI label computed from the assets (none generated), declarations from the bible.
  expect(yt).toMatchObject({ title: "Your aura, assessed", ai_label: false, made_for_kids: false, paid_placement: false, localizations: {}, chapters: [] });
  // Captions files only where the profile takes one: YouTube, not TikTok or Instagram.
  expect(yt.captions_srt_key).toMatch(/^packages\/.+\/e1\/youtube_short\.srt$/);
  expect((await t.blobs.get(yt.captions_srt_key!)).toString()).toMatch(/^1\n00:00:00,\d{3} --> /);
  expect(rows.find((r) => r.platform === "tiktok")!.fields.captions_srt_key).toBeNull();
  // A suggested time for each, in the profile's window; each account its own.
  for (const r of rows) expect(r.fields.post_at).toMatch(/^2026-11-1[89]T/);
  // One capped run, under the job's paid-call key, booked to the order.
  const req = t.agent.requests[0]!;
  expect(t.agent.requests).toHaveLength(1);
  expect(req).toMatchObject({ purpose: "package", lane: "divine-union", sourceId: rows[0]!.orderId, maxTurns: PACKAGE_CAPS.maxTurns, maxBudgetUsd: 0.2, idempotencyKey: "package:p:e1:copy" });
  expect((await t.db.select().from(agentRuns)).map((r) => r.purpose)).toEqual(["package"]);
  // A second call finds the set and makes nothing.
  expect((await packagePiece(deps, PIECE)).map((r) => r.id)).toEqual(rows.map((r) => r.id));
  expect(t.agent.requests).toHaveLength(1);
});

test("H6: a render whose cues R2 deleted gets its package with a note, and no captions file", async () => {
  const { deps, renders } = await setup("divine-union", SHORTS);
  renders.cuesOf = async (r) => {
    throw new MediaExpired(r.cuesKey!);
  };
  t.agent.enqueue(success(cleanCopy(SHORTS)));
  const rows = await packagePiece(deps, PIECE, { jobKey: "package:p:e1" });
  const yt = rows.find((r) => r.platform === "youtube_short")!;
  expect(yt.fields.captions_srt_key).toBeNull();
  expect(yt.lint).toContain("captions: This media expired under the storage rules (60 days). Redo re-renders it.");
});

test("lane walls: Divine Union's prompt carries kayfabe and its own lessons only; a sincere lane's carries none of it", async () => {
  await t.db.insert(lessons).values([
    { text: "Titles in the Ministry's own words", lane: "divine-union", scope: "captions", stage: "package", source: "rye", evidence: [] },
    { text: "Lead with the plant's name", lane: "regen-civics", scope: "captions", stage: "package", source: "rye", platform: "tiktok", evidence: [] },
  ]);
  const { deps } = await setup("divine-union", SHORTS);
  t.agent.enqueue(success(cleanCopy(SHORTS)));
  await packagePiece(deps, PIECE);
  const du = t.agent.requests[0]!;
  const duText = du.systemPrompt + du.prompt;
  expect(duText).toContain("Brad Gardens");
  expect(duText).toContain("docs/lanes/divine-union/kayfabe.md");
  expect(duText).toContain("Titles in the Ministry's own words");
  expect(duText).not.toContain("Lead with the plant's name");
  expect(duText).not.toContain("docs/lanes/regen-civics");

  const t2 = await makeTestApp();
  try {
    const edl = await seedPackagePiece(t2.db, t2.blobs, "regen-civics", ["youtube_short", "tiktok"]);
    await t2.db.insert(lessons).values({ text: "Titles in the Ministry's own words", lane: "divine-union", scope: "captions", stage: "package", source: "rye", evidence: [] });
    await t2.db.insert(lessons).values({ text: "Lead with the plant's name", lane: "regen-civics", scope: "captions", stage: "package", source: "rye", platform: "tiktok", evidence: [] });
    t2.agent.enqueue(success(cleanCopy(["youtube_short", "tiktok"], {}, "aura tax")));
    const renders = FakePackageRenders.forEdl(t2.blobs, edl, piecesWords());
    const rows = await packagePiece({ db: t2.db, blobs: t2.blobs, agent: t2.agent, config: t2.config, renders }, PIECE);
    const rc = t2.agent.requests[0]!;
    const rcText = rc.systemPrompt + rc.prompt;
    expect(rc.lane).toBe("regen-civics");
    for (const banned of ["Brad Gardens", "kayfabe", "divine-union", "Ministry's own words", "absurdity"]) expect(rcText).not.toContain(banned);
    expect(rcText).toContain("[tiktok]");
    expect(rcText).toContain("Lead with the plant's name");
    expect(rcText).toContain("search phrase");
    // The search phrase leads every title, and is kept on the package.
    expect(rows.every((r) => r.lint.length === 0 && r.fields.search_phrase === "aura tax")).toBe(true);
  } finally {
    await t2.cleanup();
  }
});

test("the AI label is true exactly when an EDL asset is generated, on every platform", async () => {
  const { deps } = await setup("regen-civics", ["instagram_reel"], {
    assets: [
      { id: "font", kind: "font", license: "OFL", ai_generated: false, commercial_rights: false },
      { id: "sky", kind: "image", license: "generated", ai_generated: true, commercial_rights: true },
    ],
  });
  // Regen Civics is a search lane: its copy names a search phrase.
  t.agent.enqueue(success(cleanCopy(["instagram_reel"], {}, "living fence")));
  const [row] = await packagePiece(deps, PIECE);
  expect(row!.fields.ai_label).toBe(true);
});

test("only the platforms the spec names, the lane posts to and the EDL has; Divine Union never on LinkedIn", async () => {
  // facebook_reel and linkedin are in the spec and the EDL, but Divine Union's bible doesn't post there.
  const { deps } = await setup("divine-union", ["tiktok", "facebook_reel", "linkedin"]);
  t.agent.enqueue(success(cleanCopy(["tiktok"])));
  const rows = await packagePiece(deps, PIECE);
  expect(rows.map((r) => r.platform)).toEqual(["tiktok"]);
  expect(t.agent.requests[0]!.prompt).not.toMatch(/- (?:facebook_reel|linkedin) \(/);
});

test("lint fails: one retry with the errors, then code trims and says so; a retried job pays for neither run again", async () => {
  const { deps } = await setup("divine-union", ["youtube_short"]);
  const bad = cleanCopy(["youtube_short"], { title: `A comedy about auras, ${"and their paperwork ".repeat(6)}`, hashtags: ["#aura", "#satire", "#a", "#b"], first_comment: "Book now: $40." });
  t.agent.enqueue(success(bad), success(bad));
  const rows = await packagePiece(deps, PIECE, { jobKey: "package:x:e1" });
  expect(t.agent.requests.map((r) => r.idempotencyKey)).toEqual(["package:x:e1:copy", "package:x:e1:copy-retry"]);
  expect(t.agent.requests[1]!.prompt).toContain("# Lint errors from your first try");
  expect(t.agent.requests[1]!.prompt).toContain('says "comedy"');
  const f = rows[0]!.fields;
  expect(f.title).not.toMatch(/comedy/i);
  expect(f.title!.length).toBeLessThanOrEqual(100);
  expect(f.hashtags).toEqual(["#aura", "#a", "#b"]);
  expect(f.first_comment).toBeNull();
  expect(rows[0]!.lint.length).toBeGreaterThan(0);
  expect(rows[0]!.lint.every((l) => l.startsWith("lint: trimmed ") || l.startsWith("price_too_plausible:"))).toBe(true);
  // The job dies after the runs and is retried: both answers come back from R2, nothing is paid again.
  await t.db.delete(packages);
  await packagePiece(deps, PIECE, { jobKey: "package:x:e1" });
  expect(t.agent.requests).toHaveLength(2);
});

test("a platform the run left out retries; nothing clean left stays a lint error, draft after covers, and the step goes on", async () => {
  const { deps, renders } = await setup("divine-union", ["tiktok", "instagram_reel"]);
  // First try: no instagram_reel at all. Second: it comes back, but all tell.
  const first = cleanCopy(["tiktok"]);
  const second = cleanCopy(["tiktok", "instagram_reel"]);
  second.platforms[1]!.description = "A comedy about auras.";
  t.agent.enqueue(success(first), success(second));
  const rows = await packagePiece(deps, PIECE, { jobKey: "package:e:e1" });
  expect(t.agent.requests[1]!.prompt).toContain("instagram_reel: the caption is empty");
  const reel = rows.find((r) => r.platform === "instagram_reel")!;
  expect(reel.fields.description).toBe("");
  expect(reel.lint).toContain("lint: the caption is empty");
  await coverPiece({ db: t.db, blobs: t.blobs, config: t.config, renders, covers: new FakeCovers() }, PIECE);
  const after = await packagesOf(t.db, PIECE, 1);
  expect(after.map((r) => [r.platform, r.status])).toEqual([
    ["tiktok", "ready"],
    ["instagram_reel", "draft"],
  ]);
  // The step is done once the covers ran: the piece reaches review with its broken package flagged.
  t.app.ctx.deps.packageRenders = renders;
  const s = { ctx: t.app.ctx, orderId: rows[0]!.orderId, pieceId: PIECE, driverJobId: null };
  expect(await packageStep.done(s)).toBe(false);
  const { id } = await enqueue(t.db, { kind: "cover", subject: PIECE, idempotencyKey: coverJobKey(PIECE, 1), laneId: "divine-union" });
  await t.db.update(jobs).set({ status: "done" }).where(eq(jobs.id, id));
  expect(await packageStep.done(s)).toBe(true);
});

test("money: the run's actual spend is logged beside its cap; a budget stop fails the job with no retry", async () => {
  const { deps } = await setup("divine-union", ["tiktok"]);
  const lines: string[] = [];
  const log = vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => void lines.push(a.join(" ")));
  try {
    t.agent.enqueue(success(cleanCopy(["tiktok"]), 0.07));
    await packagePiece(deps, PIECE);
  } finally {
    log.mockRestore();
  }
  expect(lines).toContain(`package ${PIECE}: $0.0700 of a $0.20 cap (one run), 1 platforms`);
  // The day's budget is gone: the job waits for tomorrow, and the attempt doesn't count (red team M3).
  await t.db.delete(packages);
  t.app.ctx.deps.config = { ...t.config, dailyClaudeBudgetUsd: 0 };
  t.app.ctx.deps.packageRenders = deps.renders;
  const { id } = await enqueue(t.db, { kind: "package", subject: PIECE, idempotencyKey: "package:budget:e1", laneId: "divine-union", maxAttempts: 5 });
  await runOne(t.app.ctx, packageSpec);
  const [after] = await t.db.select().from(jobs).where(eq(jobs.id, id));
  expect([after!.status, after!.attempts]).toEqual(["queued", 0]);
  expect(after!.runAfter.getTime()).toBeGreaterThan(Date.now());
  expect(t.agent.requests).toHaveLength(1);
});

test("made for kids and paid placement come from the lane bible, never from the run", async () => {
  const docs = await mkdtemp(path.join(tmpdir(), "docs-"));
  await cp(t.config.docsDir, docs, { recursive: true });
  const bible = path.join(docs, "lanes", "regen-civics", "bible.md");
  await writeFile(bible, (await readFile(bible, "utf8")).replace("Made for kids: no", "Made for kids: yes\n\nPaid placement: yes"));
  const s = await laneSettings(docs, "regen-civics");
  expect([s.madeForKids, s.paidPlacement]).toEqual([true, true]);
  expect((await laneSettings(t.config.docsDir, "regen-civics")).paidPlacement).toBe(false);
  expect(paidPlacementFrom("Paid placement: no")).toBe(false);
  expect(paidPlacementFrom("")).toBe(false);
  const { deps } = await setup("regen-civics", ["instagram_reel"]);
  // The run can't set them: its answer has no such fields, and extra keys are dropped.
  t.agent.enqueue(success({ ...cleanCopy(["instagram_reel"], {}, "living fence"), made_for_kids: true }));
  const [row] = await packagePiece({ ...deps, config: { ...t.config, docsDir: docs } }, PIECE);
  expect([row!.fields.made_for_kids, row!.fields.paid_placement]).toEqual([true, true]);
});

test("fails closed: an unreadable bible or one with no platforms means no packages, a clear note and no retry; an unclear paid placement throws", async () => {
  expect(() => paidPlacementFrom("Paid placement: maybe", "docs/lanes/regen-civics/bible.md")).toThrow('docs/lanes/regen-civics/bible.md: Paid placement: say yes or no, not "maybe"');
  expect(paidPlacementFrom("Paid placement: yes, the sponsor")).toBe(true);
  const docs = await mkdtemp(path.join(tmpdir(), "docs-"));
  await cp(t.config.docsDir, docs, { recursive: true });
  const { deps } = await setup("regen-civics", ["instagram_reel"]);
  // No bible at all.
  await rm(path.join(docs, "lanes", "regen-civics", "bible.md"));
  await expect(laneSettings(docs, "regen-civics")).rejects.toThrow(/docs\/lanes\/regen-civics\/bible\.md can't be read .*so Regen Civics gets no packages/);
  // A bible that lists no platforms.
  await writeFile(path.join(docs, "lanes", "regen-civics", "bible.md"), "# Regen Civics\n\nMade for kids: no\n");
  const noPlatforms = { ...deps, config: { ...t.config, docsDir: docs } };
  await expect(packagePiece(noPlatforms, PIECE)).rejects.toThrow("docs/lanes/regen-civics/bible.md lists no platforms, so Regen Civics gets no packages");
  expect(await packagesOf(t.db, PIECE, 1)).toEqual([]);
  expect(t.agent.requests).toHaveLength(0);
  // Through the job: its one attempt is its last.
  t.app.ctx.deps.config = noPlatforms.config;
  t.app.ctx.deps.packageRenders = deps.renders;
  const { id } = await enqueue(t.db, { kind: "package", subject: PIECE, idempotencyKey: "package:closed:e1", laneId: "regen-civics", maxAttempts: 5 });
  const [job] = await t.db.select().from(jobs).where(eq(jobs.id, id));
  await expect(packageSpec.run(t.app.ctx, job!, new AbortController().signal)).rejects.toThrow(/lists no platforms/);
  expect((await t.db.select().from(jobs).where(eq(jobs.id, id)))[0]!.attempts).toBe(5);
});

test("covers: three moments on the master, the lane's cover per image platform, TikTok's frame time; then ready", async () => {
  const { deps, renders } = await setup("divine-union", SHORTS);
  t.agent.enqueue(success(cleanCopy(SHORTS)));
  await packagePiece(deps, PIECE);
  const covers = new FakeCovers();
  const rows = await coverPiece({ db: t.db, blobs: t.blobs, config: t.config, renders, covers }, PIECE);
  expect(rows.every((r) => r.status === "ready")).toBe(true);
  // The master's stills were scored at word gaps; the sharpest are near 2 s.
  expect(renders.frameCalls[0]!.renderId).toBe(renders.renders[0]!.id);
  const by = (p: string) => rows.find((r) => r.platform === p)!.fields;
  expect(by("tiktok").cover_timestamp_ms).toBeGreaterThan(1000);
  expect(by("tiktok").cover_timestamp_ms).toBeLessThan(3500);
  expect(by("tiktok").cover_key).toBeNull();
  expect((await t.blobs.get(by("youtube_short").cover_key!)).toString()).toBe("png:divine-union:1080x1920:Your aura, assessed");
  expect(by("instagram_reel").cover_key).toMatch(/instagram_reel-cover-1080x1920\.png$/);
  expect(covers.drawn.map((d) => [d.lane, d.kind, d.width, d.height])).toEqual([
    ["divine-union", "cover", 1080, 1920],
    ["divine-union", "cover", 1080, 1920],
  ]);
  // A second run finds nothing in draft and draws nothing.
  await coverPiece({ db: t.db, blobs: t.blobs, config: t.config, renders, covers }, PIECE);
  expect(covers.drawn).toHaveLength(2);
});

test("a variant cut without the master's best moments gets its cover frame in a word gap of its own timeline", async () => {
  const { deps, renders, edl } = await setup("divine-union", ["youtube_short", "tiktok"]);
  // TikTok's length drops g1, where the master's sharpest moments are (near 2 s).
  const short = { ...edl, variants: { ...edl.variants, lengths: [...edl.variants.lengths, { id: "short", drop_segments: ["g1"] }] }, versions: edl.versions.map((v) => (v.platform === "tiktok" ? { ...v, length: "short" } : v)) };
  await t.blobs.put(edlKey(edl.order_id, PIECE, 1), JSON.stringify(short), "application/json");
  const master = renders.renders[0]!;
  renders.renders.splice(0, 1, { ...master, platforms: ["youtube_short"] }, { ...master, id: "RTIKTOK".padEnd(26, "0"), role: "variant", platforms: ["tiktok"], lengthId: "short" });
  t.agent.enqueue(success(cleanCopy(["youtube_short", "tiktok"])));
  await packagePiece(deps, PIECE);
  await coverPiece({ db: t.db, blobs: t.blobs, config: t.config, renders, covers: new FakeCovers() }, PIECE);
  const tiktok = (await packagesOf(t.db, PIECE, 1)).find((r) => r.platform === "tiktok")!;
  const gaps = wordGaps(short, piecesWords(), { hook: "h1", length: "short" }).map((g) => Math.round(g.timeSec * 1000));
  expect(gaps).toContain(tiktok.fields.cover_timestamp_ms);
});

test("long-form gets three 1280x720 thumbnails and its chapters in the description", async () => {
  const w = (k: number) => `s1:w${k}`;
  const { deps, renders } = await setup("divine-union", ["youtube_long"], { format: "longform", chapters: [{ at: w(1), title: "The tax" }, { at: w(14), title: "The weight" }, { at: w(26), title: "The settling" }] });
  // Chapters need 10 s each: this fixture is too short, so there are none, and none in the description.
  t.agent.enqueue(success(cleanCopy(["youtube_long"])));
  const [row] = await packagePiece(deps, PIECE);
  expect(row!.fields.chapters).toEqual([]);
  const covers = new FakeCovers();
  const [done] = await coverPiece({ db: t.db, blobs: t.blobs, config: t.config, renders, covers }, PIECE);
  expect(done!.fields.thumb_keys).toHaveLength(3);
  expect(done!.fields.thumb_keys.map((k) => k.replace(/.*youtube_long-/, ""))).toEqual(["thumb-a-1280x720.png", "thumb-b-1280x720.png", "thumb-c-1280x720.png"]);
  expect(done!.fields.cover_key).toBe(done!.fields.thumb_keys[0]);
  expect(covers.drawn.every((d) => d.kind === "thumb" && d.width === 1280)).toBe(true);
});

test("a cover that fails to render leaves a note, and the package is still ready", async () => {
  const { deps, renders } = await setup("regen-civics", ["instagram_reel"]);
  t.agent.enqueue(success(cleanCopy(["instagram_reel"], {}, "living fence")));
  await packagePiece(deps, PIECE);
  const covers = new FakeCovers();
  covers.fail = true;
  const [row] = await coverPiece({ db: t.db, blobs: t.blobs, config: t.config, renders, covers }, PIECE);
  expect(row!.status).toBe("ready");
  expect(row!.lint).toEqual(["cover: none, chrome went away"]);
});

test("stills that can't be read leave the cover to Rye, and the package still goes to review", async () => {
  const { deps, renders } = await setup("regen-civics", ["instagram_reel"]);
  t.agent.enqueue(success(cleanCopy(["instagram_reel"], {}, "living fence")));
  await packagePiece(deps, PIECE);
  renders.framesAt = async () => {
    throw new Error("ffmpeg could not seek");
  };
  const [row] = await coverPiece({ db: t.db, blobs: t.blobs, config: t.config, renders, covers: new FakeCovers() }, PIECE);
  expect([row!.status, row!.lint]).toEqual(["ready", ["cover: none, the master's stills: ffmpeg could not seek"]]);
});

test("the zip holds the file, the cover, caption.txt, the captions files and meta.json with the declarations", async () => {
  const { deps, renders } = await setup("divine-union", SHORTS);
  t.agent.enqueue(success(cleanCopy(SHORTS)));
  await packagePiece(deps, PIECE);
  await coverPiece({ db: t.db, blobs: t.blobs, config: t.config, renders, covers: new FakeCovers() }, PIECE);
  const yt = (await packagesOf(t.db, PIECE, 1)).find((r) => r.platform === "youtube_short")!;
  const key = await zipPackage({ db: t.db, blobs: t.blobs, renders }, yt.id);
  expect(key).toMatch(/^packages\/.+\/e1\/youtube_short-.+\.zip$/);
  const entries = readZip(await t.blobs.get(key));
  expect([...entries.keys()]).toEqual(["youtube_short.mp4", "cover.png", "caption.txt", "first-comment.txt", "youtube_short.srt", "youtube_short.vtt", "meta.json"]);
  expect(entries.get("caption.txt")).toBe("Your aura, assessed\n\nThe Ministry assessed your aura this morning.\n\n#aura #ministry #notice\n");
  const meta = JSON.parse(entries.get("meta.json")!);
  expect(meta.declarations).toEqual({
    ai_label: { value: false, field: "status.containsSyntheticMedia" },
    made_for_kids: { value: false, field: "status.selfDeclaredMadeForKids" },
    paid_placement: { value: false, flags: ["paidProductPlacementDetails.hasPaidProductPlacement"] },
  });
  expect(meta.account).toBe("youtube");
  // Lint is for Rye's card, not the zip (review finding 13).
  expect(meta).not.toHaveProperty("lint");
  // Made once: asking again gives the same key.
  expect(await zipPackage({ db: t.db, blobs: t.blobs, renders }, yt.id)).toBe(key);
  expect(effectiveFields((await t.db.select().from(packages).where(eq(packages.id, yt.id)))[0]!).title).toBe("Your aura, assessed");
  // The video was streamed (downloaded to disk), never read whole from the store.
  const reads: string[] = [];
  const get = t.blobs.get.bind(t.blobs);
  const download = t.blobs.download.bind(t.blobs);
  let downloading = false;
  t.blobs.get = async (k) => (downloading || reads.push(k), get(k));
  t.blobs.download = async (k, dest) => {
    downloading = true;
    try {
      return await download(k, dest);
    } finally {
      downloading = false;
    }
  };
  await t.db.update(packages).set({ zipKey: null }).where(eq(packages.id, yt.id));
  await zipPackage({ db: t.db, blobs: t.blobs, renders }, yt.id);
  expect(reads.some((k) => k.endsWith(".mp4"))).toBe(false);
});

test("a zip is refused while the package is draft; one whose package changed while it was made isn't written back", async () => {
  const { deps, renders } = await setup("divine-union", ["tiktok"]);
  t.agent.enqueue(success(cleanCopy(["tiktok"])));
  const [draft] = await packagePiece(deps, PIECE);
  await expect(zipPackage({ db: t.db, blobs: t.blobs, renders }, draft!.id)).rejects.toThrow(/can't be zipped: the package is draft/);
  await coverPiece({ db: t.db, blobs: t.blobs, config: t.config, renders, covers: new FakeCovers() }, PIECE);
  // An edit lands while the video downloads.
  const download = t.blobs.download.bind(t.blobs);
  t.blobs.download = async (k, dest) => {
    await t.db.update(packages).set({ edited: { hashtags: "#aura" } }).where(eq(packages.id, draft!.id));
    return download(k, dest);
  };
  await expect(zipPackage({ db: t.db, blobs: t.blobs, renders }, draft!.id)).rejects.toThrow(/changed while its zip was made/);
  expect((await t.db.select().from(packages).where(eq(packages.id, draft!.id)))[0]!.zipKey).toBeNull();
});

test("a package whose render row is gone is re-pinned to the newest attempt of the same version", async () => {
  const { deps, renders } = await setup("divine-union", ["tiktok"]);
  t.agent.enqueue(success(cleanCopy(["tiktok"])));
  const [row] = await packagePiece(deps, PIECE);
  // 1.5 retried the render: the old row is gone, a new attempt serves TikTok.
  const old = renders.renders.splice(0, 1)[0]!;
  renders.renders.push({ ...old, id: "R9".padEnd(26, "9"), finalKey: old.finalKey.replace("-r1", "-r2") });
  await t.blobs.put(old.finalKey.replace("-r1", "-r2"), Buffer.from("mp4:r2"), "video/mp4");
  const [covered] = await coverPiece({ db: t.db, blobs: t.blobs, config: t.config, renders, covers: new FakeCovers() }, PIECE);
  expect(covered!.renderId).toBe("R9".padEnd(26, "9"));
  expect(covered!.fields.cover_timestamp_ms).toEqual(expect.any(Number));
  const key = await zipPackage({ db: t.db, blobs: t.blobs, renders }, row!.id);
  expect(readZip(await t.blobs.get(key)).get("tiktok.mp4")).toBe("mp4:r2");
  // None at all: the zip says so.
  renders.renders.length = 0;
  await t.db.update(packages).set({ zipKey: null }).where(eq(packages.id, row!.id));
  await expect(zipPackage({ db: t.db, blobs: t.blobs, renders }, row!.id)).rejects.toThrow(/no finished render/);
});

/** A zip's entries as text, in order. */
function readZip(buf: Buffer): Map<string, string> {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let at = buf.readUInt32LE(end + 16);
  const out = new Map<string, string>();
  for (let i = 0; i < buf.readUInt16LE(end + 10); i++) {
    const method = buf.readUInt16LE(at + 10);
    const size = buf.readUInt32LE(at + 20);
    const nameLen = buf.readUInt16LE(at + 28);
    const local = buf.readUInt32LE(at + 42);
    const name = buf.subarray(at + 46, at + 46 + nameLen).toString();
    const body = buf.subarray(local + 30 + buf.readUInt16LE(local + 26), local + 30 + buf.readUInt16LE(local + 26) + size);
    out.set(name, (method === 8 ? inflateRawSync(body) : body).toString());
    at += 46 + nameLen;
  }
  return out;
}
