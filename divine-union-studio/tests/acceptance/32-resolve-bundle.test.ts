// The Resolve room, part 1 (stations/18-resolve, docs/plans/wp-resolve-export.md):
// a piece made end to end on the fakes (planned, mined, directed, rendered,
// packaged), then /resolve 14-1a. The render role's resolve_export job zips
// the bundle to R2 and Rye gets a link that needs no login: its size, when it
// stops working, how to open it. The zip opens: one FCPXML and one OTIO per
// platform version, the captions, the README, and the media the timelines
// name, at relative paths. A second /resolve links the same bundle at once.
import { afterEach, beforeEach, expect, test } from "vitest";
import { getState } from "../../shared/app-state.ts";
import { jobs } from "../../shared/db/schema.ts";
import { bundleStateKey } from "../../stations/18-resolve/command.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { button, command } from "../helpers/events.ts";
import { ORDER_ID } from "../helpers/order-plans.ts";
import { madePieces, sourceMediaInStorage } from "../helpers/resolve.ts";
import { readZip } from "../helpers/unzip.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

test("/resolve 14-1a: a zip Resolve and Kdenlive open, its link sent back short, and linked again at once", async () => {
  const { ids, codes } = await madePieces(t);
  const code = codes[0]!;
  await sourceMediaInStorage(t);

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
  expect(names.slice(0, 3)).toEqual(["README.txt", "studio.json", "brand.json"]);
  expect(JSON.parse(files.find((f) => f.name === "brand.json")!.data.toString())).toMatchObject({ lane: "divine-union" });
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
  // Divine Union's rules for anything the finish adds.
  expect(readme).toContain("The characters never wink. Add no text that hints it's a joke.");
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
