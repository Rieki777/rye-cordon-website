// The weekly numbers digest (upgrades v2 item 9). Pure: one lane's lines from
// its posts and their newest numbers. The loader and the sender are in
// station.ts.
//
// "This week" is the 7 days before the digest. Its posts are counted, but
// they are under 7 days old, so they are too new to judge. The numbers are
// for the week before (posts now 7 to 14 days old): two headline numbers per
// format, and that week's best and worst post. Shorts: average percentage
// viewed and views at 7 days. Long-form: average view duration and
// click-through when it is known. A number nobody reported is left out,
// never counted as zero.
import { laneOf, type LaneId } from "../../shared/lanes.ts";
import { known, type MetricKey, type PostMetrics } from "../../shared/post-metrics.ts";
import { PROFILES, type PlatformId } from "../../shared/platforms.ts";
import { fromLocal, localParts } from "../16-package/schedule.ts";

export const DAY_MS = 24 * 3_600_000;
/** A post is judged once it is this old: its first week is in. */
export const TOO_NEW_DAYS = 7;

export type Format = "short" | "long";
/** Long-form is the horizontal video surfaces; everything else is a short. */
export const formatOf = (platform: string): Format => (platform === "youtube_long" || platform === "facebook_video" ? "long" : "short");

/** The two headline numbers of each format. */
export const HEADLINE: Record<Format, readonly [MetricKey, MetricKey]> = {
  short: ["avg_view_pct", "views_7d"],
  long: ["avg_view_sec", "ctr_pct"],
};

/** Accounts whose numbers wait for Upload-Post's analytics (item 7). */
export const UPLOAD_POST_ACCOUNTS = ["tiktok", "instagram", "facebook"] as const;

export type DigestPost = {
  id: number;
  /** "14-2", as on the post today card. */
  code: string;
  platform: string;
  account: string;
  title: string | null;
  url: string | null;
  postedAt: Date;
  /** The newest numbers, or null when none were ever read. */
  metrics: PostMetrics | null;
  /** The Resolve room: the posted file was finished by hand (its package plays a hand_finished render). */
  handFinished?: boolean;
};

/** How YouTube stands for the lane: reading, not connected, or connected with a problem (one line for Rye). */
export type YouTubeState = { state: "connected" } | { state: "not_connected" } | { state: "problem"; line: string };

export type Range = { from: Date; to: Date };
/** The digest's two weeks, in whole local days: the 7 before today, and the 7 before those. */
export type Weeks = { thisWeek: Range; judged: Range };

/** Midnight `days` days from the start of the local day `at` falls in. */
function dayStart(at: Date, days: number, timeZone: string): Date {
  const p = localParts(at, timeZone);
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day + days));
  return fromLocal(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), 0, 0, timeZone);
}

/** On Sunday Nov 22: this week is Nov 15 to 21, and the numbers are for Nov 8 to 14. */
export function weeksOf(now: Date, timeZone: string): Weeks {
  const today = dayStart(now, 0, timeZone);
  const weekAgo = dayStart(now, -TOO_NEW_DAYS, timeZone);
  return { thisWeek: { from: weekAgo, to: today }, judged: { from: dayStart(now, -2 * TOO_NEW_DAYS, timeZone), to: weekAgo } };
}

export type LaneDigestInput = {
  lane: LaneId;
  now: Date;
  timeZone: string;
  /** Posted this week (weeksOf). */
  thisWeek: readonly DigestPost[];
  /** Posted the week before: the week the numbers are for. Every one is at least 7 days old. */
  judged: readonly DigestPost[];
  /** Every post the lane ever marked. */
  total: number;
  /** The lane's posts marked without a link, any time. */
  noLink: readonly DigestPost[];
  youtube: YouTubeState;
};

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Nov 9 to 15", "Nov 30 to Dec 6": the local days from `from` to the day before `to`. */
export function rangeLabel(from: Date, to: Date, timeZone: string): string {
  const a = localParts(from, timeZone);
  const b = localParts(new Date(to.getTime() - 1), timeZone);
  const end = a.month === b.month ? `${b.day}` : `${MONTHS[b.month - 1]} ${b.day}`;
  return `${MONTHS[a.month - 1]} ${a.day} to ${end}`;
}

export const count = (n: number): string => Math.round(n).toLocaleString("en-US");
const pct = (n: number): string => `${n >= 10 ? Math.round(n) : Math.round(n * 10) / 10}%`;
/** 192 seconds as "3:12". */
export const duration = (sec: number): string => {
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** A number in words, as the headline and the notes say it. */
export function metricPhrase(key: MetricKey, v: number): string {
  switch (key) {
    case "avg_view_pct":
      return `${pct(v)} viewed`;
    case "views_7d":
      return `${count(v)} views at 7 days`;
    case "avg_view_sec":
      return `${duration(v)} average view`;
    case "ctr_pct":
      return `${pct(v)} click-through`;
    case "views":
      return `${count(v)} views`;
    default:
      return `${count(v)} ${key.replace(/_/g, " ")}`;
  }
}

/** What a headline number says when none of the posts has it. */
const MISSING: Partial<Record<MetricKey, string>> = {
  avg_view_pct: "percent viewed not in yet",
  views_7d: "views at 7 days not in yet",
  avg_view_sec: "average view not in yet",
  ctr_pct: "click-through not connected yet",
};

const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

/** The two headline numbers over some posts: each is the average of the posts that have it. */
export function headline(format: Format, posts: readonly DigestPost[]): string {
  return HEADLINE[format]
    .map((key) => {
      const xs = posts.flatMap((p) => {
        const v = known(p.metrics, key);
        return v === undefined ? [] : [v];
      });
      return xs.length ? metricPhrase(key, mean(xs)) : MISSING[key]!;
    })
    .join(", ");
}

/** What a post is ranked by: views at 7 days, else views so far. Undefined when neither is known. */
const rankOf = (p: DigestPost): number | undefined => known(p.metrics, "views_7d") ?? known(p.metrics, "views");

function postLine(label: string, p: DigestPost): string {
  const views = known(p.metrics, "views_7d");
  const what = views !== undefined ? metricPhrase("views_7d", views) : metricPhrase("views", known(p.metrics, "views")!);
  const title = p.title ? ` ${p.title.length > 40 ? `${p.title.slice(0, 39)}…` : p.title}` : "";
  return `${label}: ${p.code}${p.handFinished ? " (hand-finished)" : ""}${title}, ${what}.${p.url ? ` ${p.url}` : ""}`;
}

const label = (platform: string): string => PROFILES[platform as PlatformId]?.label ?? platform;

/** One lane's lines, for a phone: the counts, the headline numbers, best and worst, missing links. */
export function laneDigest(input: LaneDigestInput): string[] {
  const lane = laneOf(input.lane);
  const lines = [`${lane.label}: ${plural(input.thisWeek.length, "post")} this week, ${count(input.total)} in all.`];
  const yt = input.youtube;
  const judgedYouTube = input.judged.filter((p) => p.account === "youtube");
  if (yt.state === "not_connected") {
    if (input.judged.length || input.thisWeek.length) lines.push("YouTube isn't connected for this lane yet.");
  } else {
    if (yt.state === "problem") lines.push(yt.line);
    const { judged } = weeksOf(input.now, input.timeZone);
    const weekLabel = rangeLabel(judged.from, judged.to, input.timeZone);
    for (const format of ["short", "long"] as const) {
      const posts = judgedYouTube.filter((p) => formatOf(p.platform) === format);
      if (!posts.length) continue;
      lines.push(`${format === "short" ? "Shorts" : "Long-form"} from ${weekLabel} (${posts.length}): ${headline(format, posts)}.`);
    }
    const ranked = judgedYouTube.filter((p) => rankOf(p) !== undefined).sort((a, b) => rankOf(b)! - rankOf(a)! || a.id - b.id);
    if (ranked.length === 1) lines.push(postLine("Only one with numbers", ranked[0]!));
    else if (ranked.length > 1) lines.push(postLine("Best", ranked[0]!), postLine("Worst", ranked.at(-1)!));
    if (input.judged.length === 0 && input.thisWeek.length === 0) lines.push("No posts in the last two weeks.");
    if (input.thisWeek.length) lines.push(`This week's ${input.thisWeek.length === 1 ? "post is" : `${input.thisWeek.length} are`} too new to judge (under 7 days).`);
  }
  const waiting = [...new Set([...input.judged, ...input.thisWeek].filter((p) => (UPLOAD_POST_ACCOUNTS as readonly string[]).includes(p.account)).map((p) => label(p.platform)))];
  if (waiting.length) lines.push(`${waiting.join(", ")} numbers come with Upload-Post.`);
  if (input.noLink.length) {
    const codes = input.noLink.slice(0, 3).map((p) => p.code).join(", ");
    const more = input.noLink.length > 3 ? ` and ${input.noLink.length - 3} more` : "";
    lines.push(`${plural(input.noLink.length, "post has", "posts have")} no link: ${codes}${more}. Add links with /posted.`);
  }
  return lines;
}

/** The whole message: a header, then each lane's lines, a blank line between. */
export function digestMessage(opts: { now: Date; timeZone: string; youtubeConfigured: boolean; lanes: readonly string[][] }): string {
  const { thisWeek } = weeksOf(opts.now, opts.timeZone);
  const week = rangeLabel(thisWeek.from, thisWeek.to, opts.timeZone);
  const head = [`Numbers, week of ${week}.`];
  if (!opts.youtubeConfigured) head.push("YouTube isn't connected yet, so this is the post history only.");
  if (!opts.lanes.length) return [...head, "No posts marked yet. Mark posted on the post today list starts them."].join("\n");
  return [head.join("\n"), ...opts.lanes.map((l) => l.join("\n"))].join("\n\n");
}
