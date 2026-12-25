import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanItem, keepFilms, mergeReel, neverAired, parseYouTubeFeed, pickCaption } from "./reel";
import { remember } from "./reelRemember";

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
  it("skips labels, links and timestamps", () => {
    expect(pickCaption("Theme:\nhttps://x.y\n00:00 Introduction\nOpen community call for anyone working on regenerative land.")).toBe(
      "Open community call for anyone working on regenerative land.",
    );
    expect(pickCaption("Get the code:")).toBeUndefined();
  });

  it("walks past a shout and every way he writes a timestamp, to the first sentence", () => {
    const said = "From joining a regenerative village to supporting global coordination, there are many ways in.";
    for (const line of ["WAYS TO PLAY THE GAME", "(00:00) Opening the incubator and explaining the new session flow", "- **00:00 - Introduction & Global Welcome**: Opening remarks", "1:02:11 Closing the circle with everyone"])
      expect(pickCaption(`${line}\n\n${said}`), line).toBe(said);
    expect(pickCaption("DAO design for founders who want one that lives")).toBe("DAO design for founders who want one that lives");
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

const film = (id: string, day: string, views?: number) => ({ id: `yt:${id}`, kind: "video" as const, title: `Film ${id}`, url: `https://www.youtube.com/watch?v=${id}`, youtubeId: id, platform: "YouTube", publishedAt: `${day}T10:00:00.000Z`, views });
const names = (list: Array<{ id: string }>) => list.map((f) => f.id.replace(/^yt:/, ""));

describe("the films a feed has stopped naming", () => {
  const now = Date.parse("2026-12-23T00:00:00Z");
  const [a, b, c, d] = [film("a", "2026-01-01", 5), film("b", "2026-02-01", 5), film("c", "2026-03-01", 5), film("d", "2026-04-01", 5)];

  it("stay when they fell off its end, and go when he has taken them down", () => {
    expect(names(keepFilms([c, b, a], [d, c], now))).toEqual(["d", "c", "b", "a"]);
    expect(names(keepFilms([c, b, a], [d, c, a], now))).toEqual(["d", "c", "a"]);
  });

  it("never include a stream that didn't happen, and wear the feed's newest words", () => {
    expect(names(keepFilms([film("x", "2026-02-15", 0), a], [film("y", "2026-03-20", 0), c, b], now))).toEqual(["c", "b", "a"]);
    expect(keepFilms([{ ...c, title: "Old name" }], [c], now)[0].title).toBe("Film c");
  });

  it("a feed with one row that has no day still gives the others", () => {
    expect(names(parseYouTubeFeed(FEED.replace("2026-10-29T05:49:13+00:00", "soon")))).toEqual(["short000001"]);
  });
});

/*
 * YouTube and the bucket on a bad day. The routes are the real ones; the feed
 * and the bucket are played by the test, on a clock the test moves.
 */
const KEPT = "reel/youtube/UCzuomEZ3aNbr2LEreGlvWGQ.json";
const never = () => new Promise<never>(() => {});
const feedOf = (...films: Array<ReturnType<typeof film>>) => async () =>
  new Response(
    `<feed>${films.map((f) => `<entry><yt:videoId>${f.youtubeId}</yt:videoId><title>${f.title}</title><link rel="alternate" href="${f.url}"/><published>${f.publishedAt}</published><media:statistics views="${f.views}"/></entry>`).join("")}</feed>`,
  );
/** every way YouTube has of not giving a list */
const BAD_DAYS: Record<string, () => Promise<Response>> = {
  "never answers": never,
  "can't be reached": async () => {
    throw new Error("fetch failed");
  },
  "answers with an error": async () => new Response("no", { status: 500 }),
  "sends an empty list": feedOf(),
  "sends a page in place of the list": async () => new Response("<!doctype html><title>Before you continue</title>"),
};

type Answer = { status: number; headers: Record<string, string>; body: { items?: Array<{ id: string }>; views?: Record<string, number>; error?: string } };
type File = string | (() => Promise<string>);

/** A server that has just started. Without `files` it has no bucket. */
async function startServer(world: { youtube: () => Promise<Response>; files?: Record<string, File>; put?: () => Promise<void> }) {
  const seen = { asked: 0, saved: [] as string[] };
  vi.resetModules();
  vi.stubGlobal("fetch", () => {
    seen.asked++;
    return world.youtube();
  });
  vi.doMock("./voiceQuest", () => ({
    bucket: () => (world.files ? "test" : ""),
    getText: async (key: string) => {
      const file = world.files?.[key];
      if (file === undefined) throw Object.assign(new Error("no such file"), { name: "NoSuchKey" });
      return typeof file === "string" ? file : file();
    },
    put: async (key: string, body: string) => {
      await world.put?.();
      seen.saved.push(key);
      if (world.files) world.files[key] = body;
    },
  }));
  const routes = new Map<string, (req: unknown, res: unknown) => void>();
  const on = (verb: string) => (path: string, handle: (req: unknown, res: unknown) => void) => void routes.set(`${verb} ${path}`, handle);
  const { registerReelRoutes } = await import("./reel");
  registerReelRoutes({ get: on("GET"), post: on("POST"), delete: on("DELETE") } as never);
  const ask = (route: string, req: object = {}) =>
    new Promise<Answer>((resolve) => {
      const out: Omit<Answer, "body"> = { status: 200, headers: {} };
      const res = {
        headersSent: false,
        status: (n: number) => ((out.status = n), res),
        set: (k: string | Record<string, string>, v = "") => (Object.assign(out.headers, typeof k === "string" ? { [k]: v } : k), res),
        json: (body: Answer["body"]) => resolve({ ...out, body: JSON.parse(JSON.stringify(body)) }),
      };
      routes.get(route)!({ headers: {}, query: {}, params: {}, ...req }, res);
    });
  return { world, seen, ask, media: () => ask("GET /api/reel") };
}

describe("when YouTube or the bucket has a bad day", () => {
  const [a, b, c, d] = [film("a", "2026-01-01", 5), film("b", "2026-02-01", 5), film("c", "2026-03-01", 5), film("d", "2026-04-01", 5)];
  const minutes = (n: number) => vi.advanceTimersByTimeAsync(n * 60_000);
  const seconds = (n: number) => vi.advanceTimersByTimeAsync(n * 1000);

  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("REEL_YOUTUBE_CHANNELS", "");
    vi.useFakeTimers({ now: Date.parse("2026-12-23T00:00:00Z"), toFake: ["setTimeout", "clearTimeout", "Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.doUnmock("./voiceQuest");
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("a server that has just started, with nothing kept, answers within five seconds, and that short answer is not one to keep", async () => {
    for (const [day, youtube] of Object.entries(BAD_DAYS)) {
      const server = await startServer({ youtube, files: {} });
      const first = server.media();
      await seconds(5);
      const said = await first;
      expect(said, day).toMatchObject({ status: 200, body: { items: [] } });
      expect(said.headers["Cache-Control"], day).toBe("no-store");
      // whoever comes next, until it is time to ask again, doesn't wait at all
      await seconds(6);
      expect((await server.media()).body.items, day).toEqual([]);
      expect(server.seen.asked, day).toBe(1);
      // and once YouTube is back, so are the films
      server.world.youtube = feedOf(b, a);
      await minutes(2);
      expect(names((await server.media()).body.items!), day).toEqual(["b", "a"]);
    }
  });

  it("a server that has just started shows the films it kept, at once, whatever YouTube does", async () => {
    for (const [day, youtube] of Object.entries(BAD_DAYS)) {
      const server = await startServer({ youtube, files: { [KEPT]: JSON.stringify([c, b, a]) } });
      const said = await server.media();
      expect(names(said.body.items!), day).toEqual(["c", "b", "a"]);
      expect(said.headers["Cache-Control"], day).toBe("no-store");
      expect(server.seen.saved, day).toEqual([]);
    }
  });

  it("after a good answer the list stays as it was, nobody waits, and YouTube is asked again every two minutes", async () => {
    for (const [day, youtube] of Object.entries(BAD_DAYS)) {
      const server = await startServer({ youtube: feedOf(b, a), files: {} });
      const good = await server.media();
      expect(names(good.body.items!), day).toEqual(["b", "a"]);
      expect(good.headers["Cache-Control"], day).toBe("public, max-age=300");
      server.world.youtube = youtube;
      await minutes(16);
      expect(names((await server.media()).body.items!), day).toEqual(["b", "a"]);
      await seconds(11); // the question fails, or runs out of time
      await server.media();
      expect(server.seen.asked, day).toBe(2);
      await minutes(2);
      expect(names((await server.media()).body.items!), day).toEqual(["b", "a"]);
      expect(server.seen.asked, day).toBe(3);
    }
  });

  it("keeps what falls off the feed, across a restart, and writes only when a film or its words changed", async () => {
    const server = await startServer({ youtube: feedOf(c, b, a), files: {} });
    await server.media();
    await seconds(1);
    expect(server.seen.saved).toEqual([KEPT]);
    server.world.youtube = feedOf({ ...c, views: 99 }, b, a);
    await minutes(16);
    await server.media();
    await seconds(1);
    expect(server.seen.saved).toEqual([KEPT]);
    server.world.youtube = feedOf(d, c);
    await minutes(16);
    await server.media();
    await seconds(1);
    expect(names((await server.media()).body.items!)).toEqual(["d", "c", "b", "a"]);
    expect(server.seen.saved).toEqual([KEPT, KEPT]);
    const next = await startServer({ youtube: never, files: server.world.files });
    expect(names((await next.media()).body.items!)).toEqual(["d", "c", "b", "a"]);
  });

  it("never writes over films it couldn't read, and shows the feed meanwhile", async () => {
    const hiccup = async () => {
      throw new Error("socket hang up");
    };
    const server = await startServer({ youtube: feedOf(d, c), files: { [KEPT]: hiccup } });
    expect(names((await server.media()).body.items!)).toEqual(["d", "c"]);
    await minutes(16);
    await server.media();
    await seconds(1);
    expect(server.seen.saved).toEqual([]);
    // the bucket is back: what it held joins the list
    server.world.files![KEPT] = JSON.stringify([b, a]);
    await minutes(16);
    await server.media();
    await seconds(1);
    expect(names((await server.media()).body.items!)).toEqual(["d", "c", "b", "a"]);
  });

  it("a Studio list that never comes doesn't hold the films back, and one bad row doesn't take the others with it", async () => {
    const server = await startServer({ youtube: feedOf(b, a), files: { "reel/items.json": never } });
    const asked = server.media();
    await seconds(4);
    expect(names((await asked).body.items!)).toEqual(["b", "a"]);
    const cut = cleanItem({ id: "cut", title: "A short", url: "https://www.instagram.com/p/1", publishedAt: "2026-05-01" });
    const mended = await startServer({ youtube: feedOf(b, a), files: { "reel/items.json": JSON.stringify([null, 7, { id: "studio:no-day" }, cut]) } });
    expect(names((await mended.media()).body.items!)).toEqual(["studio:cut", "b", "a"]);
  });

  it("a piece that can't be saved gets a plain no, never silence, and the list stays as it was", async () => {
    vi.stubEnv("REEL_PUBLISH_TOKEN", "open");
    const piece = { headers: { authorization: "Bearer open" }, body: { id: "cut", title: "A short", url: "https://www.instagram.com/p/1" } };
    const server = await startServer({
      youtube: feedOf(a),
      files: {},
      put: async () => {
        throw new Error("the bucket is full");
      },
    });
    expect(await server.ask("POST /api/reel/publish", piece)).toMatchObject({ status: 503, body: { error: expect.any(String) } });
    expect(names((await server.media()).body.items!)).toEqual(["a"]);
    server.world.put = undefined;
    expect(await server.ask("POST /api/reel/publish", piece)).toMatchObject({ status: 200, body: { ok: true } });
    expect(names((await server.media()).body.items!)).toEqual(["studio:cut", "a"]);
    expect((await server.ask("POST /api/reel/publish", { ...piece, headers: {} })).status).toBe(401);
  });

  it("counts only the films in Most watched, and keeps the last good counts", async () => {
    vi.stubEnv("YOUTUBE_API_KEY", "key");
    const counted = async () => Response.json({ items: [{ id: "WXWBSffxT88", statistics: { viewCount: "10056" } }] });
    const server = await startServer({ youtube: counted });
    const ask = () => server.ask("GET /api/reel/views", { query: { ids: "WXWBSffxT88,somethingelse" } });
    expect((await ask()).body).toEqual({ views: { WXWBSffxT88: 10056 } });
    server.world.youtube = BAD_DAYS["answers with an error"];
    await minutes(6 * 60 + 1);
    expect((await ask()).body).toEqual({ views: { WXWBSffxT88: 10056 } });
    const cold = await startServer({ youtube: BAD_DAYS["answers with an error"] });
    const said = await cold.ask("GET /api/reel/views", { query: { ids: "WXWBSffxT88" } });
    expect(said).toMatchObject({ status: 200, body: { views: {} } });
    expect(said.headers["Cache-Control"]).toBe("no-store");
  });

  it("what was just saved is never replaced by an older answer still on its way", async () => {
    let answer = (_: string) => {};
    const list = remember("a list", () => new Promise<string>((r) => (answer = r)), { good: 1000, retry: 1000 });
    const asked = list.get();
    await seconds(0);
    list.put("new");
    answer("old");
    expect(await asked).toBe("new");
    expect(list.last).toBe("new");
  });
});
