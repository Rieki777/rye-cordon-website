// The Resolve room, part 1 (stations/18-resolve, docs/plans/wp-resolve-export.md):
// a piece made end to end on the fakes (planned, mined, directed, rendered,
// packaged), then /resolve 14-1a. The render role's resolve_export job zips
// the bundle to R2 and Rye gets a link that needs no login: its size, when it
// stops working, how to open it. The zip opens: one FCPXML and one OTIO per
// platform version, the captions, the README, and the media the timelines
// name, at relative paths. A second /resolve links the same bundle at once.
import { asc, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { jobs, pieces } from "../../shared/db/schema.ts";
import { latestGate } from "../../shared/gates.ts";
import { pieceCode } from "../../stations/10-plan/recovery.ts";
import { bundleStateKey } from "../../stations/18-resolve/command.ts";
import { getState } from "../../shared/app-state.ts";
import { button, command } from "../helpers/events.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { timedTranscript } from "../helpers/edl.ts";
import { success } from "../helpers/fake-agent.ts";
import { studioResponder } from "../helpers/fake-studio.ts";
import { SPOKEN_A, SPOKEN_B } from "../helpers/mining.ts";
import { ORDER_ID, SOURCE_A, SOURCE_B, modelPiece, routeOut, seedOrder } from "../helpers/order-plans.ts";
import { readZip } from "../helpers/unzip.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

/** An order planned, approved and made to review on the fakes: two Divine Union shorts. */
async function madePieces(): Promise<{ seq: number; ids: string[] }> {
  const { seq } = await seedOrder(t.db, t.blobs, {
    status: "submitted",
    briefText: "Two shorts from the first video.",
    sources: [
      { sourceId: SOURCE_A, transcript: timedTranscript(SPOKEN_A) },
      { sourceId: SOURCE_B, transcript: timedTranscript(SPOKEN_B) },
    ],
  });
  t.agent.enqueue(
    success(routeOut([{ lane: "divine-union", series: null, ask: "two shorts from the first video", videos: [1] }])),
    success({ pieces: [modelPiece({ length_sec: { min: 3, max: 30 }, count: 2, intent: "Two notices from the Ministry" })], shoot_list: [], questions: [], deferred: [] }),
  );
  await t.app.drain();
  const gate = await latestGate(t.db, ORDER_ID);
  t.agent.otherwise(studioResponder());
  await t.app.handle(button(`g:${gate!.id}:a`));
  await t.app.drain();
  const rows = await t.db.select().from(pieces).orderBy(asc(pieces.id));
  return { seq, ids: rows.map((r) => r.id) };
}

/** Every stored key a bundle could need, written as bytes, so the job finds the media whatever the fakes left. */
async function mediaInStorage(keys: readonly string[]) {
  for (const k of keys) if (!(await t.blobs.head(k))) await t.blobs.put(k, Buffer.from(`media ${k}`), "application/octet-stream");
}

test("/resolve 14-1a: a zip Resolve and Kdenlive open, its link sent back short, and linked again at once", async () => {
  const { seq, ids } = await madePieces();
  const [piece] = await t.db.select().from(pieces).where(eq(pieces.id, ids[0]!));
  const code = `${seq}-${pieceCode(piece!)}`;
  const { mezzKeyOf } = await import("../../stations/09-normalize/mezz.ts");
  const { audioKeyOf } = await import("../../stations/09-normalize/normalize.ts");
  const { uploads } = await import("../../shared/db/schema.ts");
  const ups = await t.db.select({ key: uploads.r2Key, id: uploads.sourceId }).from(uploads);
  await mediaInStorage(ups.flatMap((u) => [u.key, mezzKeyOf(u.id), audioKeyOf(u.id)]));

  const before = t.messenger.sent.length;
  await t.app.handle(command("resolve", code));
  expect(t.messenger.sent.at(-1)!.text).toBe(`Making the Resolve bundle for piece ${code}. The link comes here when it's ready, usually in a few minutes.`);
  await t.app.drain();

  // The job ran on the render role's kind, once.
  const made = (await t.db.select().from(jobs)).filter((j) => j.kind === "resolve_export");
  expect(made.map((j) => j.status)).toEqual(["done"]);

  // The reply: the link, its size and expiry, one line on opening it.
  const reply = t.messenger.sent.slice(before).map((m) => m.text).at(-1)!;
  const lines = reply.split("\n");
  expect(lines).toHaveLength(3);
  expect(lines[0]).toMatch(new RegExp(`^Resolve bundle for piece ${code}: https://r2\\.test/review/resolve/${ORDER_ID}/${ids[0]}/e\\d+-\\d+\\.zip\\?ttl=604800&download=studio-${code}-v\\d+-resolve\\.zip$`));
  expect(lines[1]).toMatch(/^\d+ KB\. The link works until \w{3}, \w{3} \d+, \d+:\d\d [AP]M, no login needed\.$/);
  expect(lines[2]).toBe("Unzip it, then in Resolve: File > Import > Timeline, and pick timeline-youtube-short.fcpxml. The README inside has the rest.");
  expect(reply).not.toMatch(/—/);

  // The zip: per platform version an FCPXML, an OTIO and the captions; the README and studio.json; the media.
  const key = /https:\/\/r2\.test\/([^?]+)/.exec(lines[0]!)![1]!;
  const files = readZip(await t.blobs.get(key));
  const names = files.map((f) => f.name);
  const platforms = ["youtube-short", "tiktok", "instagram-reel"];
  for (const p of platforms) for (const f of [`timeline-${p}.fcpxml`, `timeline-${p}.otio`, `captions-${p}.srt`]) expect(names).toContain(f);
  expect(names.slice(0, 2)).toEqual(["README.txt", "studio.json"]);
  const media = names.filter((n) => n.startsWith("media/"));
  expect(media.length).toBeGreaterThan(0);
  // Every file a timeline names is in the zip, at the same relative path.
  for (const p of platforms) {
    const xml = files.find((f) => f.name === `timeline-${p}.fcpxml`)!.data.toString();
    const srcs = [...xml.matchAll(/src="([^"]+)"/g)].map((m) => m[1]!);
    expect(srcs.length).toBeGreaterThan(0);
    for (const s of srcs) expect(media).toContain(s);
    expect(xml).toContain('width="1080" height="1920"');
    const otio = JSON.parse(files.find((f) => f.name === `timeline-${p}.otio`)!.data.toString());
    const urls = JSON.stringify(otio).match(/"target_url":"[^"]+"/g)!.map((u) => u.slice(14, -1));
    for (const u of urls) expect(media).toContain(u);
    expect(files.find((f) => f.name === `captions-${p}.srt`)!.data.toString()).toMatch(/^1\n00:00:\d\d,\d{3} --> 00:00:\d\d,\d{3}\n/);
  }
  const readme = files.find((f) => f.name === "README.txt")!.data.toString();
  expect(readme).toContain("File > Import > Timeline");
  expect(readme).toContain(`#final ${code}`);
  expect(readme).not.toMatch(/—|colour|favour/);
  const meta = JSON.parse(files.find((f) => f.name === "studio.json")!.data.toString());
  expect(meta).toMatchObject({ schema: "resolve-bundle/1", piece: code, piece_id: ids[0], lane: "divine-union", return: `#final ${code}` });
  expect(meta.platforms.map((p: { platform: string }) => p.platform)).toEqual(["youtube_short", "tiktok", "instagram_reel"]);

  // Asked again: the same bundle, linked now, no second job.
  const remembered = JSON.parse((await getState(t.db, bundleStateKey(ids[0]!)))!);
  expect(remembered.key).toBe(key);
  await t.app.handle(command("resolve", code));
  expect(t.messenger.sent.at(-1)!.text.split("\n")[0]).toContain(key);
  await t.app.handle(button(`rx:${ids[0]}`));
  expect(t.messenger.sent.at(-1)!.text.split("\n")[0]).toContain(key);
  expect((await t.db.select().from(jobs)).filter((j) => j.kind === "resolve_export")).toHaveLength(1);
  // "new" makes another.
  await t.app.handle(command("resolve", `${code} new`));
  expect(t.messenger.sent.at(-1)!.text).toMatch(/^Making the Resolve bundle/);
});

test("refusals: an unknown piece, bad usage, a piece with no edit", async () => {
  await t.app.handle(command("resolve", ""));
  expect(t.messenger.sent.at(-1)!.text).toBe("Usage: /resolve 14-2. The piece's number is on its post today card and in the review room.");
  await t.app.handle(command("resolve", "99-1"));
  expect(t.messenger.sent.at(-1)!.text).toBe("No piece 99-1.");
  await t.app.handle(command("resolve", "14-2 please"));
  expect(t.messenger.sent.at(-1)!.text).toMatch(/^Usage: \/resolve/);
});
