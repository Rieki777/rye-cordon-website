// The "post today" list (upgrades v2 item 5). Pure: which approved packages
// post today, and the Telegram messages that carry them. The loader and the
// sender are in station.ts.
//
// Today is Rye's local day (POST_TODAY_TZ, Hawaii by default). Only lanes
// whose posting switch is on (shared/posting.ts) are listed; the header says
// how many a lane that is off would have had. Each item to post is one card
// (lane, platform, time, the AI-label and kids reminders, the zip, a Mark
// posted button, and in Divine Union the pre-post checklist), then each text
// to copy as its own bare message, so a long-press copies just that text.
import type { LaneId } from "../../shared/lanes.ts";
import { laneOf } from "../../shared/lanes.ts";
import type { Button } from "../../shared/messenger.ts";
import type { PackageFields } from "../../shared/packages.ts";
import { PROFILES, type PlatformId, type PlatformProfile } from "../../shared/platforms.ts";
import { fromLocal, localParts } from "../16-package/schedule.ts";
import { postText } from "../16-package/lint.ts";
import { checklistText, type CheckLine } from "./checklist.ts";
import { resolveButtonData } from "../18-resolve/command.ts";

/** A Mark posted button's data: mp:<packageId>. */
export const MARK_POSTED = "mp:";
export const markPostedData = (packageId: string): string => `${MARK_POSTED}${packageId}`;
export const parseMarkPosted = (data: string): string | null => (data.startsWith(MARK_POSTED) && data.length > MARK_POSTED.length ? data.slice(MARK_POSTED.length) : null);

export type Day = { key: string; start: Date; end: Date };

/** The local day `now` falls in: its date key ("2026-11-22") and its UTC bounds. */
export function dayOf(now: Date, timeZone: string): Day {
  const p = localParts(now, timeZone);
  const start = fromLocal(p.year, p.month, p.day, 0, 0, timeZone);
  const next = new Date(Date.UTC(p.year, p.month - 1, p.day + 1));
  const end = fromLocal(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), 0, 0, timeZone);
  return { key: `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`, start, end };
}

/** An approved package as the list reads it: its fields with Rye's edits on top. */
export type TodayPackage = {
  id: string;
  pieceId: string;
  orderId: string;
  lane: string;
  platform: string;
  fields: PackageFields;
  lint: readonly string[];
  /** "14-2": the order's number and the piece's, for /posted. */
  code: string;
};

/** What the loader adds: the post if Rye marked it, the zip's link, the checklist (Divine Union). */
export type TodayItem = TodayPackage & {
  postAt: Date;
  posted: { url: string | null; postedAt: Date } | null;
  /** A link to the zip, or null while it's being made. */
  zipUrl: string | null;
  checklist: CheckLine[] | null;
};

export type Selection = { packages: (TodayPackage & { postAt: Date })[]; held: Partial<Record<LaneId, number>> };

/**
 * The packages whose post time falls in the day, in lanes that are on,
 * soonest first. held: how many a lane that is off would have listed.
 */
export function selectToday(packages: readonly TodayPackage[], day: Day, lanesOn: Readonly<Record<string, boolean>>): Selection {
  const held: Partial<Record<LaneId, number>> = {};
  const out: Selection["packages"] = [];
  for (const p of packages) {
    if (!p.fields.post_at) continue;
    const postAt = new Date(p.fields.post_at);
    if (Number.isNaN(postAt.getTime()) || postAt < day.start || postAt >= day.end) continue;
    const lane = laneOf(p.lane).id;
    if (!lanesOn[lane]) {
      held[lane] = (held[lane] ?? 0) + 1;
      continue;
    }
    out.push({ ...p, postAt });
  }
  out.sort((a, b) => a.postAt.getTime() - b.postAt.getTime() || a.lane.localeCompare(b.lane) || a.platform.localeCompare(b.platform) || a.id.localeCompare(b.id));
  return { packages: out, held };
}

/** One message of the list. key names it, so a resend after a failure skips what already went. */
export type OutMessage = { key: string; text: string; buttons?: Button[][] };

/** What each account calls its AI label, so Rye finds the switch. */
const AI_SWITCH: Partial<Record<PlatformProfile["account"], string>> = {
  youtube: "Altered or synthetic content: Yes",
  tiktok: "AI-generated content",
  instagram: "AI info",
  facebook: "AI info",
  linkedin: "AI-generated content",
};

const timeOf = (at: Date, timeZone: string): string => at.toLocaleTimeString("en-US", { timeZone, hour: "numeric", minute: "2-digit" });
const dateOf = (day: Day, timeZone: string): string => day.start.toLocaleDateString("en-US", { timeZone, weekday: "short", month: "short", day: "numeric" });
const labelOf = (platform: string): string => PROFILES[platform as PlatformId]?.label ?? platform;
const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** The card's lines for one item. */
function cardText(item: TodayItem, timeZone: string): string {
  const profile = PROFILES[item.platform as PlatformId];
  const f = item.fields;
  const lines = [
    `${laneOf(item.lane).label}, ${labelOf(item.platform)}, ${timeOf(item.postAt, timeZone)}`,
    `Piece ${item.code}. The texts to copy follow, one message each.`,
    f.ai_label ? `AI label: ON${profile && AI_SWITCH[profile.account] ? ` (${AI_SWITCH[profile.account]})` : ""}` : "AI label: off, nothing in it is generated",
    `Made for kids: ${f.made_for_kids ? "YES" : "no"}`,
    item.zipUrl ? "Zip: tap Download zip." : "Zip: being made. Send /today in a few minutes for the link.",
  ];
  if (item.checklist) lines.push("", checklistText(item.checklist));
  return lines.join("\n");
}

/** The texts to copy, as bare messages: the title where the platform has one, the caption, the first comment. */
function copyMessages(item: TodayItem): OutMessage[] {
  const f = item.fields;
  const profile = PROFILES[item.platform as PlatformId];
  const out: OutMessage[] = [];
  if (f.title && profile?.text.titleMax !== null) out.push({ key: `${item.id}:title`, text: f.title });
  const caption = postText(f, f.chapters);
  if (caption) out.push({ key: `${item.id}:caption`, text: caption });
  if (f.first_comment?.trim()) out.push({ key: `${item.id}:comment`, text: f.first_comment.trim() });
  return out;
}

export type TodayView = { day: Day; timeZone: string; items: readonly TodayItem[]; held: Partial<Record<LaneId, number>> };

/** The header line or two: how many to post today, by lane, what's done, what a lane that is off holds back. */
export function headerText(view: TodayView): string {
  const toPost = view.items.filter((i) => !i.posted);
  const done = view.items.filter((i) => i.posted);
  const lines: string[] = [];
  if (toPost.length === 0) lines.push(done.length ? `All posted for ${dateOf(view.day, view.timeZone)}.` : `Nothing to post today (${dateOf(view.day, view.timeZone)}).`);
  else {
    const byLane = new Map<string, number>();
    for (const i of toPost) byLane.set(laneOf(i.lane).label, (byLane.get(laneOf(i.lane).label) ?? 0) + 1);
    const lanes = [...byLane].map(([label, n]) => `${label} ${n}`).join(", ");
    lines.push(`Post today, ${dateOf(view.day, view.timeZone)}: ${toPost.length} (${lanes}).`);
    lines.push("Each one: download the zip, post it, then tap Mark posted.");
  }
  if (done.length) lines.push(`Posted: ${done.map((i) => `${i.code} ${labelOf(i.platform)}${i.posted?.url ? "" : " (no link yet)"}`).join(", ")}.`);
  for (const [lane, n] of Object.entries(view.held) as [LaneId, number][]) {
    lines.push(`${laneOf(lane).label} posting is off: ${plural(n, "package")} not listed. /posting ${laneOf(lane).tags[0]} on`);
  }
  return lines.join("\n");
}

/** Every message of the list, in order: the header, then each item to post (its card, then its texts). */
export function todayMessages(view: TodayView): OutMessage[] {
  const out: OutMessage[] = [{ key: "header", text: headerText(view) }];
  for (const item of view.items) {
    if (item.posted) continue;
    const buttons: Button[][] = [];
    if (item.zipUrl) buttons.push([{ text: "Download zip", data: "", url: item.zipUrl }]);
    // The Resolve room: the piece as a DaVinci Resolve bundle, to finish by hand before it goes up.
    buttons.push([{ text: "Mark posted", data: markPostedData(item.id) }, { text: "Open in Resolve", data: resolveButtonData(item.pieceId) }]);
    out.push({ key: `${item.id}:card`, text: cardText(item, view.timeZone), buttons }, ...copyMessages(item));
  }
  return out;
}
