/*
 * His films as Media shows them: the ones known today, written down with their
 * day and length, and how a new one from YouTube gets a name you'd say out loud.
 * No React in here, so the server can read the same list.
 */

import { COURSE, ytThumb } from "@/data/course";

export type ReelEntry = {
  id: string;
  kind: "video" | "short" | "post" | "writing";
  title: string;
  caption?: string;
  url: string;
  youtubeId?: string;
  videoUrl?: string;
  thumbnail?: string;
  lane?: string;
  platform?: string;
  publishedAt: string;
  minutes?: number;
  views?: number;
  likes?: number;
};

export const newestFirst = (a: ReelEntry, b: ReelEntry) => b.publishedAt.localeCompare(a.publishedAt);

/* ---------- the films ---------- */

type Film = {
  id: string;
  title: string;
  publishedAt: string;
  minutes: number;
  lane: string;
  caption?: string;
  /** the largest still YouTube keeps of it, when it isn't the full-size one */
  still?: "sd" | "hq";
};

const OPEN_CALL = "An open call for anyone working on regenerative land, or curious about it.";

/*
 * YouTube keeps his titles as they were posted, some of them shouting and some
 * wearing codes. These are the same films under quieter names, with a line
 * from each one's own description. A new film needs no row here: see tidy().
 * A live session carries the time it began (its page on YouTube says so), not
 * the time its recording went up, which is often the next day.
 * The weekly link check reads the ids, so a film he takes down is noticed.
 */
const FILMS: Film[] = [
  { id: "O3JGsglDcUg", title: "Open session, November 4", publishedAt: "2026-11-04T18:07:44.000Z", minutes: 41, lane: "ReGen Civics", caption: OPEN_CALL },
  { id: "IiGZBOB8QlM", title: "ReGen Civics, episode 5: Launching your village", publishedAt: "2026-10-28T17:05:59.000Z", minutes: 32, lane: "ReGen Civics" },
  { id: "hfvJ3bQrrjY", title: "Open session, October 21", publishedAt: "2026-10-21T17:08:21.000Z", minutes: 93, lane: "ReGen Civics", caption: OPEN_CALL },
  { id: "a8Fl41t8w1c", title: "New here? Start with this one", publishedAt: "2026-10-11T18:58:20.000Z", minutes: 21, lane: "SEEDS", caption: "A quick overview of what's happening here, and where and how to get involved." },
  { id: "-y4dZd8nPAo", title: "Helping humans birth healthy organizations", publishedAt: "2026-10-11T18:13:22.000Z", minutes: 35, lane: "ReGen Civics", caption: "A podcast from one of our open sessions." },
  { id: "23cRivDtorQ", title: "Journey to ReGenerative Civilization: the incubator, live", publishedAt: "2026-10-07T17:16:10.000Z", minutes: 99, lane: "SEEDS", caption: "The whole live session, with more of the background explained." },
  { id: "JS8YoJE1PUI", title: "Journey to ReGenerative Civilization: the incubator, edited", publishedAt: "2026-10-07T20:29:28.000Z", minutes: 72, lane: "SEEDS", caption: "Helping land projects create free and open-source Games for coordinating their village, economy, project and more." },
  { id: "0BglGyCaR0E", title: "SEEDS Equinox Gathering: bioregional tools for a regenerative world", publishedAt: "2026-09-25T17:06:57.000Z", minutes: 95, lane: "SEEDS", caption: "Seasonal Sessions for the ReGenerative Renaissance." },
  { id: "kZ31qI633qQ", title: "Open session, September 10", publishedAt: "2026-09-10T18:06:04.000Z", minutes: 64, lane: "ReGen Civics", caption: OPEN_CALL },
  { id: "zfzXz1Gokvc", title: "SEEDS Solstice Celebration 2025", publishedAt: "2025-12-29T13:00:30.000Z", minutes: 148, lane: "SEEDS", caption: "SEEDS is an Infinite Game to co-create a growing diversity of ReGenerative Realities." },
  { id: "U5ZTTy0SCaA", title: "Intro: ReGen Civics quests and games", publishedAt: "2025-03-29T13:24:11.000Z", minutes: 6, lane: "ReGen Civics", caption: "How can we go about playfully healing ourselves, our communities, our bioregions and our Earth?", still: "sd" },
  { id: "FMcxxaX61xA", title: "Many ways to play the Infinite Game", publishedAt: "2025-03-22T15:03:21.000Z", minutes: 155, lane: "SEEDS", caption: "From joining a regenerative village to supporting global coordination, there are many ways to get involved." },
  { id: "A4wkSnXnNdU", title: "How to do a DHO or DAO: a guide for new paradigm organizations", publishedAt: "2021-12-14T18:54:42.000Z", minutes: 79, lane: "SEEDS", caption: "Thinking of starting a DAO? Organizing in a different way?", still: "sd" },
  { id: "WXWBSffxT88", title: "What is SEEDS?", publishedAt: "2021-06-07T11:51:34.000Z", minutes: 2, lane: "SEEDS", caption: "A movement for movements, in two minutes." },
  { id: "rJolxcG7lj4", title: "Regenerative villages: Journey to Regenerative Civilizations, episode 11", publishedAt: "2021-01-05T15:17:54.000Z", minutes: 39, lane: "SEEDS", caption: "For any group of people wanting to create an ecovillage or an intentional community.", still: "sd" },
  { id: "3MounsvZFPk", title: "Global Green New Deal", publishedAt: "2020-04-27T17:03:46.000Z", minutes: 25, lane: "SEEDS", caption: "It's time to do what our governments have failed to do. Heal our planet." },
  { id: "QoPxiz0iq50", title: "What if we owned our financial system directly?", publishedAt: "2020-04-18T14:59:32.000Z", minutes: 4, lane: "SEEDS", caption: "Growing a cooperative, regenerative and global financial system." },
  { id: "ybuzVmtQ4Rw", title: "Enter the Regenerative Renaissance", publishedAt: "2020-03-30T13:27:05.000Z", minutes: 71, lane: "SEEDS", caption: "Humanity is presented with an incredible opportunity to transform the foundations of our civilizations.", still: "sd" },
  { id: "2I5GCXk5igY", title: "SEEDS: a new currency rewarding good deeds", publishedAt: "2020-02-20T13:43:56.000Z", minutes: 3, lane: "SEEDS", still: "hq" },
];

const entry = (f: Film): ReelEntry => ({
  id: `yt:${f.id}`,
  kind: "video",
  title: f.title,
  caption: f.caption,
  url: `https://www.youtube.com/watch?v=${f.id}`,
  youtubeId: f.id,
  thumbnail: ytThumb(f.id),
  lane: f.lane,
  platform: "YouTube",
  publishedAt: f.publishedAt,
  minutes: f.minutes,
});

/** every film known today, newest first, without the stage talk that leads them */
export const films: ReelEntry[] = [
  ...FILMS.map(entry),
  // the DAO course lives on DAO Universe's channel, so his own channel's feed never brings it
  ...COURSE.map((c) => entry({ id: c.youtubeId, title: c.title, publishedAt: c.publishedAt, minutes: c.minutes, lane: "DAO course", caption: `${c.part}, from my intro course on DAO design and tokenomics with DAO Universe.` })),
].sort(newestFirst);

/* Media opens on a stage talk. Swap this when there's a newer stage film. */
export const PINNED: ReelEntry = entry({
  id: "XkWgO7bLJxA",
  title: "Co-Creating a Global Renaissance",
  publishedAt: "2020-01-26T12:40:48.000Z",
  minutes: 14, // 14:32, as /speaking says
  lane: "On stage",
  caption: "My talk at The Conscious Society in Ubud, Bali. A good place to start.",
});

const STILL = new Map(FILMS.map((f) => [f.id, f.still]));

/** the still to put on a film's screen: the full 16:9 picture on a wide one, if YouTube has it */
export function bigStill(e: ReelEntry, wide: boolean): string | undefined {
  if (!e.youtubeId) return e.thumbnail;
  const most = STILL.get(e.youtubeId);
  if (most === "hq") return ytThumb(e.youtubeId);
  return wide && !most ? ytThumb(e.youtubeId, "maxresdefault") : `https://i.ytimg.com/vi/${e.youtubeId}/sddefault.jpg`;
}

/* ---------- a new film, straight from YouTube ---------- */

/** words that keep their capitals when a shouted title is brought down (the longer names first) */
const NAMES = ["ReGenerative Renaissance", "ReGen Civics", "ReGen Ship", "ReGen", "Infinite Game", "Space of Love", "Village OS", "NeighborGood", "SEEDS", "DAOs", "DAO", "DHO", "Hypha", "Amora", "Earth", "Bali", "Costa Rica"];

/** mostly capitals: a title or a line that shouts */
function shouts(s: string) {
  const letters = s.replace(/[^\p{L}]/gu, "");
  return letters.length > 10 && letters.replace(/[^\p{Lu}]/gu, "").length / letters.length > 0.7;
}

function quiet(s: string) {
  let out = s.toLowerCase().replace(/\bi\b/g, "I").replace(/(^|[.?!:]\s+)(\p{Ll})/gu, (_, gap: string, c: string) => gap + c.toUpperCase());
  for (const n of NAMES) out = out.replace(new RegExp(`\\b${n}\\b`, "gi"), n);
  return out;
}

/** only words: no little pictures, no hashtags, no exclamation marks, and a dash becomes the pause it stands for */
const onlyWords = (s: string, pause: string) =>
  s
    .replace(/[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\u{FE0F}\u{200D}]/gu, "")
    .replace(/(^|\s)#[\p{L}\p{N}_]+/gu, "$1")
    .replace(/(\d)\s*[\u2013\u2014]\s*(?=\d)/g, "$1 to ")
    .replace(/\s*[\u2013\u2014]\s*|\s+-\s+/g, pause)
    .replace(/[!?]*\?[!?]*/g, "?")
    .replace(/!+\s*$/, "")
    .replace(/!+(?=\s)/g, ".")
    .replace(/\s{2,}/g, " ")
    .trim();

const LONG_DAY = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

const openSession = (raw: string) => /^\s*ReGen Civics:?\s*Open Session\s*$/i.test(raw);
/** The feed dates a stream by when its recording went up, about 13 hours after it began. Twelve hours earlier is the day it was. */
const dayOfStream = (publishedAt: string) => {
  const t = Date.parse(publishedAt);
  return Number.isNaN(t) ? publishedAt : new Date(t - 12 * 3600_000).toISOString();
};

/** A title as you'd say it: no episode code, no timestamp, no shouting. */
function plainTitle(raw: string, publishedAt: string): string {
  const day = new Date(publishedAt);
  if (openSession(raw) && !Number.isNaN(day.getTime())) return `Open session, ${LONG_DAY.format(day)}`;
  const t = onlyWords(
    raw
      .replace(/^\s*S\d+\s?E\d+(\s+(LIVE|EDIT))?\s*[-:|]\s*/i, "")
      .replace(/^\s*(PODCAST|LIVE|NEW)\s*[-:|]\s*/i, "")
      .replace(/^\s*[([]?\d{1,2}:\d{2}(:\d{2})?[)\]]?\s+/, "")
      // the series it belongs to is on the card already
      .replace(/\s*[-:|]\s*ReGen Civics:?\s*Open Session\s*$/i, "")
      .replace(/^ReGen Civics: Episode (\d+)/i, "ReGen Civics, episode $1"),
    ": ",
  ).replace(/[\s:|,]+$/, "");
  if (!t) return raw;
  return shouts(t) ? quiet(t) : t;
}

/** A description's first line, if it reads like one: never a timestamp, a label or a shout. */
function plainCaption(raw?: string): string | undefined {
  const t = raw?.trim();
  if (!t || /^[^\p{L}\p{N}]*\d{1,2}:\d{2}/u.test(t) || shouts(t)) return undefined;
  // a line that ended on an exclamation mark still ends
  return onlyWords(t.replace(/!+\s*$/, "."), ", ") || undefined;
}

const known = new Map(films.map((f) => [f.youtubeId, f]));

/** What the feed says about a film, in this site's words. The Studio's own pieces arrive already written for here. */
export function tidy(it: ReelEntry): ReelEntry {
  if (!it.id.startsWith("yt:")) return it;
  const k = known.get(it.youtubeId);
  if (k) return { ...it, title: k.title, caption: k.caption, lane: k.lane, minutes: k.minutes, publishedAt: k.publishedAt };
  const publishedAt = openSession(it.title) ? dayOfStream(it.publishedAt) : it.publishedAt;
  return { ...it, publishedAt, title: plainTitle(it.title, publishedAt), caption: plainCaption(it.caption), lane: /^SEEDS\b/.test(it.lane ?? "") ? "SEEDS" : it.lane };
}

/**
 * The films written down here that have since been taken down, or hidden, on YouTube. The channel's feed names its films
 * without a gap: one that is newer than the oldest they share, and that the feed leaves out, is gone from there. (An older
 * one is only past the end of the feed, and the course lives on another channel.)
 */
export function takenDown(said: ReelEntry[]): Set<string> {
  const seen = new Set(said.map((i) => i.youtubeId).filter(Boolean));
  const own = films.filter((f) => f.lane !== "DAO course");
  // only the channel's own rows say how far back the feed reaches: a piece from the Studio may carry the id of any old film
  const oldest = own.filter((f) => said.some((i) => i.id === f.id)).map((f) => f.publishedAt).sort()[0];
  return new Set(oldest ? own.filter((f) => f.publishedAt > oldest && !seen.has(f.youtubeId)).map((f) => f.id) : []);
}
