// WP 1.6b joined to 1.7's review room: the room shows the packages table's
// rows, Rye's edits go back to it (linted in full, before and after into the
// memory), the Approve settles them, and a zip is one tap away.
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { feedbackEvents, jobs, packages } from "../../shared/db/schema.ts";
import { effectiveFields, packagesOf, roomFields } from "../../shared/packages.ts";
import type { PlatformId } from "../../shared/platforms.ts";
import { openPieceReview } from "../../stations/05-review/piece-review.ts";
import { packageZipSpec } from "../../app/package-jobs.ts";
import { withPackages } from "../../stations/16-package/review.ts";
import { coverPiece, packagePiece } from "../../stations/16-package/station.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { success } from "../helpers/fake-agent.ts";
import { FakeCovers, FakePackageRenders, PIECE, cleanCopy, piecesWords, seedPackagePiece } from "../helpers/fake-package.ts";
import { signIn, startWeb, type Browser } from "../helpers/web.ts";

const SHORTS: PlatformId[] = ["youtube_short", "tiktok", "instagram_reel"];

let t: TestApp;
let web: Awaited<ReturnType<typeof startWeb>>;
let api: Browser;
let ids: Record<string, string>;

beforeEach(async () => {
  t = await makeTestApp();
  // Production's wiring (app/main.ts): the room's packages are the packages table's.
  t.app.ctx.deps.review = withPackages(t.review, t.config);
  const edl = await seedPackagePiece(t.db, t.blobs, "divine-union", SHORTS);
  const renders = FakePackageRenders.forEdl(t.blobs, edl, piecesWords());
  t.app.ctx.deps.packageRenders = renders;
  t.agent.enqueue(success(cleanCopy(SHORTS)));
  await packagePiece({ db: t.db, blobs: t.blobs, agent: t.agent, config: t.config, renders }, PIECE);
  await coverPiece({ db: t.db, blobs: t.blobs, config: t.config, renders, covers: new FakeCovers() }, PIECE);
  ids = Object.fromEntries((await packagesOf(t.db, PIECE, 1)).map((r) => [r.platform, r.id]));
  await openPieceReview(t.db, PIECE);
  web = await startWeb(t);
  api = await signIn(t, web.base);
});
afterEach(async () => {
  await web.stop();
  await t.cleanup();
});

const body = async (r: Response) => (await r.json()) as Record<string, any>;
const row = async (id: string) => (await t.db.select().from(packages).where(eq(packages.id, id)))[0]!;
const edit = (platform: string, fields: Record<string, string>) => api(`/api/packages/${ids[platform]}/edit`, { body: { pieceId: PIECE, fields } });

test("the room shows each platform's package from the table: text fields only, never the declarations", async () => {
  const piece = (await body(await api(`/api/pieces/${PIECE}`))).piece;
  expect(piece.platforms.map((p: any) => [p.platform, p.packageId, p.lint])).toEqual(SHORTS.map((p) => [p, ids[p], []]));
  const yt = piece.platforms[0];
  expect(Object.keys(yt.fields)).toEqual(["title", "description", "hashtags", "first_comment", "alt_text"]);
  expect(yt.fields).toMatchObject({ title: "Your aura, assessed", hashtags: "#aura #ministry #notice" });
  // TikTok has no title to edit.
  expect(Object.keys(piece.platforms[1].fields)).not.toContain("title");
  for (const p of piece.platforms) for (const k of ["ai_label", "made_for_kids", "paid_placement"]) expect(p.fields).not.toHaveProperty(k);
  // No R2 key in the answer.
  expect(JSON.stringify(piece)).not.toContain("packages/");
});

test("an edit is saved on top of what the run wrote, linted in full, and its before and after go to the memory", async () => {
  const told = await edit("youtube_short", { title: "A comedy about auras" });
  expect([told.status, (await body(told)).code]).toEqual([422, "kayfabe_tell"]);
  expect((await row(ids.youtube_short!)).edited).toBeNull();

  const priced = await edit("youtube_short", { title: "Sessions from $40" });
  expect(priced.status).toBe(200);
  expect((await body(priced)).flags).toEqual([expect.stringMatching(/^price_too_plausible: '\$40' in the title/)]);
  const r = await row(ids.youtube_short!);
  expect(r.edited).toEqual({ title: "Sessions from $40" });
  expect(r.fields.title).toBe("Your aura, assessed");
  expect(effectiveFields(r).title).toBe("Sessions from $40");
  expect(r.lint).toEqual([expect.stringMatching(/^price_too_plausible: '\$40' in the title/)]);
  const fb = (await t.db.select().from(feedbackEvents)).filter((e) => e.target === `package:${ids.youtube_short}`);
  expect(fb.map((e) => [e.stage, e.kind, e.platform, e.text])).toEqual([["package", "taste", "youtube_short", 'Changed the title from "Your aura, assessed" to "Sessions from $40"']]);

  // A platform limit the edit breaks is a lint entry on the package (and the piece leaves the batch).
  await edit("instagram_reel", { hashtags: "#a #b #c #d #e #f" });
  expect((await row(ids.instagram_reel!)).lint).toEqual(["lint: 6 hashtags, over Instagram Reels's 5"]);
  // The fix clears it, and the title fix clears the price flag.
  await edit("instagram_reel", { hashtags: "#a #b" });
  await edit("youtube_short", { title: "Sessions from $111,111" });
  expect((await row(ids.instagram_reel!)).lint).toEqual([]);
  expect((await row(ids.youtube_short!)).lint).toEqual([]);
  expect(roomFields("instagram_reel", effectiveFields(await row(ids.instagram_reel!))).hashtags).toBe("#a #b");
});

test("the Approve settles the packages: approved, or excluded where a platform was turned off", async () => {
  const gate = (await body(await api(`/api/pieces/${PIECE}`))).piece.gate;
  const res = await api(`/api/gates/${gate.id}/decide`, {
    body: { decision: "approve", version: gate.version, choice: { platforms: { instagram_reel: false }, edits: { [ids.tiktok!]: { description: "The Ministry has assessed you." } } } },
  });
  expect(res.status).toBe(200);
  const rows = await packagesOf(t.db, PIECE, 1);
  expect(rows.map((r) => [r.platform, r.status])).toEqual([
    ["youtube_short", "approved"],
    ["tiktok", "approved"],
    ["instagram_reel", "excluded"],
  ]);
  expect(effectiveFields(rows[1]!).description).toBe("The Ministry has assessed you.");
  const texts = (await t.db.select().from(feedbackEvents)).map((e) => e.text);
  expect(texts).toContain("Excluded Instagram Reels from an approved piece");
});

test("the zip route queues a zip, then hands back a link once it is made", async () => {
  const first = await api(`/api/packages/${ids.tiktok}/zip`, { body: {} });
  expect([first.status, await body(first)]).toEqual([202, { ok: true, queued: true }]);
  const queued = await t.db.select().from(jobs).where(and(eq(jobs.kind, "package_zip"), eq(jobs.subject, ids.tiktok!)));
  expect(queued).toHaveLength(1);
  // The render role's job (app/package-jobs.ts) makes it.
  expect(await packageZipSpec.run(t.app.ctx, queued[0]!, new AbortController().signal)).toEqual({ done: true });
  expect((await row(ids.tiktok!)).zipKey).toMatch(/\.zip$/);
  const second = await body(await api(`/api/packages/${ids.tiktok}/zip`, { body: {} }));
  expect(second).toMatchObject({ ok: true, url: expect.any(String) });
  expect(await api(`/api/packages/nope/zip`, { body: {} }).then((r) => r.status)).toBe(404);
});
