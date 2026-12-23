import { describe, expect, it } from "vitest";
import { cleanItem, mergeReel, neverAired, parseYouTubeFeed } from "./reel";

const FEED = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
 <title>SEEDS: ReGenerative Renaissance</title>
 <author><name>SEEDS: ReGenerative Renaissance</name></author>
 <entry>
  <yt:videoId>abc123XYZ_-</yt:videoId>
  <title>ReGen Civics: Episode 5 &amp; more</title>
  <link rel="alternate" href="https://www.youtube.com/watch?v=abc123XYZ_-"/>
  <published>2026-10-29T05:49:13+00:00</published>
  <media:group><media:description>Launching your village.
Second line</media:description></media:group>
 </entry>
 <entry>
  <yt:videoId>short000001</yt:videoId>
  <title>A short</title>
  <link rel="alternate" href="https://www.youtube.com/shorts/short000001"/>
  <published>2026-11-01T00:00:00+00:00</published>
 </entry>
</feed>`;

describe("reel", () => {
  it("parses a YouTube channel feed", () => {
    const items = parseYouTubeFeed(FEED);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      id: "yt:abc123XYZ_-",
      kind: "video",
      title: "ReGen Civics: Episode 5 & more",
      youtubeId: "abc123XYZ_-",
      lane: "ReGen Civics",
      caption: "Launching your village.",
    });
    expect(items[1].kind).toBe("short");
    expect(items[1].lane).toBe("SEEDS: ReGenerative Renaissance");
  });

  it("only accepts studio items with an id, a title and an https url", () => {
    expect(cleanItem({ title: "x", url: "https://a.b" })).toBeNull();
    expect(cleanItem({ id: "1", title: "x", url: "http://a.b" })).toBeNull();
    expect(cleanItem({ id: "1", title: "x", url: "javascript:alert(1)" })).toBeNull();
    const ok = cleanItem({ id: "1", title: " Hello ", url: "https://www.instagram.com/p/1", kind: "short", youtubeId: "bad id!", videoUrl: "http://x" });
    expect(ok).toMatchObject({ id: "studio:1", title: "Hello", kind: "short" });
    expect(ok?.youtubeId).toBeUndefined();
    expect(ok?.videoUrl).toBeUndefined();
  });

  it("merges newest first and lets the studio copy of a video win", () => {
    const yt = parseYouTubeFeed(FEED);
    const studio = [cleanItem({ id: "ep5", title: "Ep 5 cut", url: "https://youtu.be/abc123XYZ_-", youtubeId: "abc123XYZ_-", publishedAt: "2026-10-29T06:00:00Z" })!];
    const merged = mergeReel(studio, yt);
    expect(merged.map((m) => m.id)).toEqual(["yt:short000001", "studio:ep5"]);
  });
});

describe("captions", () => {
  it("skips labels, links and timestamps", async () => {
    const { pickCaption } = await import("./reel");
    expect(pickCaption("Theme:\nhttps://x.y\n00:00 Introduction\nOpen community call for anyone working on regenerative land.")).toBe(
      "Open community call for anyone working on regenerative land.",
    );
    expect(pickCaption("Get the code:")).toBeUndefined();
  });
});

describe("streams that never happened", () => {
  const now = Date.parse("2026-12-23T00:00:00Z");
  const film = (publishedAt: string, views?: number) => ({ id: "yt:x", kind: "video" as const, title: "Open Session", url: "https://y.t/x", platform: "YouTube", publishedAt, views });
  it("are left out a day after they were due, and nothing else is", () => {
    expect(neverAired(film("2026-10-14T00:00:00Z", 0), now)).toBe(true);
    expect(neverAired(film("2026-12-22T12:00:00Z", 0), now)).toBe(false); // new today: give it a day
    expect(neverAired(film("2026-10-14T00:00:00Z", 12), now)).toBe(false);
    expect(neverAired(film("2026-10-14T00:00:00Z"), now)).toBe(false); // no count in the feed says nothing
  });
});
