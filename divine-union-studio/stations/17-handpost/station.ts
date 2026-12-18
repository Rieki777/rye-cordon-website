// The hand-posting bridge (upgrades v2 item 5, docs/plans/2026-11-21-upgrades-v2.md):
// posting starts with no publisher. Rye posts from his phone; the Studio
// tells him what goes up today and keeps the post history.
//
//   sendScheduledToday  the daily list at POST_TODAY_HOUR of Rye's day (the
//                       api's cron calls it every 15 minutes). Each message is
//                       remembered once it goes, so a send Telegram refuses is
//                       tried again on the next pass without repeating the rest
//                       (the outbox only keeps plain lines; these carry buttons)
//   sendToday           /today: the same list, now
//   onMarkPosted        the Mark posted button: asks for the post's link (force-reply)
//   answerPostPrompt    the reply: a link (its host checked against the platform)
//                       or "skip", then the posts row (shared/posts.ts)
//   postedCommand       /posted 14-2 <link>: a link for a post marked without one
//   postingCommand      /posting, /posting du on|off: the per-lane switch
//   bioCommand          /bio [lane] [account] <bio>: the bio against the tell
//
// Marking a post records what Rye did; it decides nothing, so it is not a
// gate. The posting switch and the bio check are settings in app_state
// (shared/posting.ts).
import { and, eq, gte } from "drizzle-orm";
import type { BlobStore } from "../../shared/blob.ts";
import { deleteState, getState, setState } from "../../shared/app-state.ts";
import type { Config } from "../../shared/config.ts";
import type { Db } from "../../shared/db/client.ts";
import { orders, packages, pieces } from "../../shared/db/schema.ts";
import { enqueue } from "../../shared/jobs.ts";
import { LANES, laneOf, parseLaneArg, type LaneId } from "../../shared/lanes.ts";
import type { Messenger } from "../../shared/messenger.ts";
import { effectiveFields, getPackage, packagesOf, type PackageRow } from "../../shared/packages.ts";
import { PROFILES, resolvePlatform, type PlatformId } from "../../shared/platforms.ts";
import { bioCheckFor, postingOn, postingStates, recordBioCheck, setPosting } from "../../shared/posting.ts";
import { ACCOUNT_HOSTS, checkPostUrl, markPosted, parsePostUrl, platformsForUrl, postOfPackage, postsOfPackages, type PostRow } from "../../shared/posts.ts";
import { pieceCode } from "../10-plan/recovery.ts";
import { localParts } from "../16-package/schedule.ts";
import { packageStamp, zipRefusal } from "../16-package/station.ts";
import { zipJob } from "../16-package/steps.ts";
import { checkBio } from "./bio.ts";
import { divineUnionChecklist } from "./checklist.ts";
import { dayOf, selectToday, todayMessages, type TodayItem, type TodayPackage, type TodayView } from "./today.ts";

export type HandpostDeps = { db: Db; blobs: BlobStore; messenger: Messenger; config: Pick<Config, "posting" | "kayfabe"> };

/** Who marks a post from Rye's chat. Partners never get the list. */
export const RYE = "rye";
/** How long the list's zip links work: the day, and some. */
export const ZIP_LINK_SECONDS = 24 * 3600;
/** Approved packages older than this aren't looked at for today (a post time is at most 30 days after packaging). */
const LOOKBACK_DAYS = 45;

const label = (platform: string): string => PROFILES[platform as PlatformId]?.label ?? platform;

/** "14-2": the order's number, then the piece's (pieceCode). */
export const postCode = (orderSeq: number, piece: { id: string; n: number }): string => `${orderSeq}-${pieceCode(piece)}`;

/** The approved packages of each piece's current version, with their piece's code. */
async function approvedPackages(db: Db, since: Date): Promise<(TodayPackage & { row: PackageRow })[]> {
  const rows = await db
    .select({ pkg: packages, pieceN: pieces.n, edlVersion: pieces.edlVersion, seq: orders.seq })
    .from(packages)
    .innerJoin(pieces, eq(pieces.id, packages.pieceId))
    .innerJoin(orders, eq(orders.id, packages.orderId))
    .where(and(eq(packages.status, "approved"), gte(packages.createdAt, since)));
  return rows
    .filter((r) => r.pkg.version === r.edlVersion)
    .map((r) => ({
      row: r.pkg,
      id: r.pkg.id,
      pieceId: r.pkg.pieceId,
      orderId: r.pkg.orderId,
      lane: r.pkg.lane,
      platform: r.pkg.platform,
      fields: effectiveFields(r.pkg),
      lint: r.pkg.lint,
      code: postCode(r.seq, { id: r.pkg.pieceId, n: r.pieceN }),
    }));
}

/** A finished package's zip link; with none yet, its zip job is queued (render role) and the link comes on a later /today. */
async function zipLinkOf(deps: Pick<HandpostDeps, "db" | "blobs">, row: PackageRow, code: string): Promise<string | null> {
  if (row.zipKey) return deps.blobs.presignGet(row.zipKey, ZIP_LINK_SECONDS, { downloadAs: `studio-piece-${code}-${row.platform}.zip` });
  if (!zipRefusal(row)) await enqueue(deps.db, zipJob(row.id, row.lane, packageStamp(row)));
  return null;
}

/** Today's list as two numbers, for /map: still to post, and posted. Unlike loadToday it queues no zip and signs no link. */
export async function todayCounts(deps: Pick<HandpostDeps, "db" | "config">, now: Date): Promise<{ toPost: number; posted: number }> {
  const day = dayOf(now, deps.config.posting.timeZone);
  const all = await approvedPackages(deps.db, new Date(day.start.getTime() - LOOKBACK_DAYS * 24 * 3_600_000));
  const selected = selectToday(all, day, await postingStates(deps.db));
  const posted = await postsOfPackages(deps.db, selected.packages.map((p) => p.id));
  const done = selected.packages.filter((p) => posted.has(p.id)).length;
  return { toPost: selected.packages.length - done, posted: done };
}

/** Today's list as it stands: lanes that are on, each item's post, zip link and (Divine Union) checklist. */
export async function loadToday(deps: HandpostDeps, now: Date): Promise<TodayView> {
  const timeZone = deps.config.posting.timeZone;
  const day = dayOf(now, timeZone);
  const all = await approvedPackages(deps.db, new Date(day.start.getTime() - LOOKBACK_DAYS * 24 * 3_600_000));
  const selected = selectToday(all, day, await postingStates(deps.db));
  const posted = await postsOfPackages(deps.db, selected.packages.map((p) => p.id));
  const byId = new Map(all.map((p) => [p.id, p.row]));
  const items: TodayItem[] = [];
  for (const p of selected.packages) {
    const post = posted.get(p.id) ?? null;
    const row = byId.get(p.id)!;
    const lane = laneOf(p.lane);
    const account = PROFILES[p.platform as PlatformId]?.account ?? p.platform;
    items.push({
      ...p,
      posted: post ? { url: post.url, postedAt: post.postedAt } : null,
      zipUrl: post ? null : await zipLinkOf(deps, row, p.code),
      checklist:
        lane.kayfabe && !post
          ? divineUnionChecklist({ fields: p.fields, lint: p.lint, bio: await bioCheckFor(deps.db, lane.id, account), tell: deps.config.kayfabe.bioTell, account: accountLabel(account), timeZone })
          : null,
    });
  }
  return { day, timeZone, items, held: selected.held };
}

const accountLabel = (account: string): string =>
  ({ youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram", facebook: "Facebook", linkedin: "LinkedIn", x: "X", threads: "Threads", pinterest: "Pinterest", bluesky: "Bluesky" })[account] ?? account;

/** /today: the list now. Returns how many messages went. */
export async function sendToday(deps: HandpostDeps, now = new Date()): Promise<number> {
  const messages = todayMessages(await loadToday(deps, now));
  for (const m of messages) await deps.messenger.send(m.text, m.buttons ? { buttons: m.buttons } : {});
  return messages.length;
}

/** The daily list's progress: the day, the messages that went, and whether it is all out. */
type SentState = { day: string; sent: string[]; done: boolean };
export const SENT_KEY = "post_today:sent";

async function readSent(db: Db): Promise<SentState | null> {
  const v = await getState(db, SENT_KEY);
  if (!v) return null;
  try {
    return JSON.parse(v) as SentState;
  } catch {
    return null;
  }
}

export type ScheduledOutcome = "early" | "done" | "nothing" | "sent";

/**
 * The daily list, once it's POST_TODAY_HOUR in Rye's day. Called every 15
 * minutes: sends what hasn't gone today, so a failed send is tried again on
 * the next pass and nothing is sent twice. A day with nothing to post stays
 * quiet. A send that fails throws, after saving what went.
 */
export async function sendScheduledToday(deps: HandpostDeps, now = new Date()): Promise<ScheduledOutcome> {
  const { timeZone, listHour } = deps.config.posting;
  if (localParts(now, timeZone).hour < listHour) return "early";
  const day = dayOf(now, timeZone).key;
  const state = await readSent(deps.db);
  if (state?.day === day && state.done) return "done";
  const sent = new Set(state?.day === day ? state.sent : []);
  const view = await loadToday(deps, now);
  const save = (done: boolean) => setState(deps.db, SENT_KEY, JSON.stringify({ day, sent: [...sent], done } satisfies SentState));
  if (!view.items.some((i) => !i.posted)) {
    await save(true);
    return "nothing";
  }
  for (const m of todayMessages(view)) {
    if (sent.has(m.key)) continue;
    await deps.messenger.send(m.text, m.buttons ? { buttons: m.buttons } : {});
    sent.add(m.key);
    await save(false);
  }
  await save(true);
  return "sent";
}

// ---- Mark posted ------------------------------------------------------------------------

/** A Mark posted prompt waiting for its reply: which package, and when Rye tapped. */
type Prompt = { packageId: string; at: string };
const promptKey = (messageId: number): string => `post_prompt:${messageId}`;

/** "skip", "skip url", "no link", "later": marked posted without a link. */
const SKIP = /^\s*(?:skip(?:\s+(?:url|link))?|no\s+(?:url|link)|later|none)\s*[.!]?\s*$/i;

async function codeOfPackage(db: Db, row: PackageRow): Promise<string> {
  const [r] = await db.select({ seq: orders.seq, n: pieces.n }).from(pieces).innerJoin(orders, eq(orders.id, pieces.orderId)).where(eq(pieces.id, row.pieceId));
  return r ? postCode(r.seq, { id: row.pieceId, n: r.n }) : row.pieceId;
}

async function ask(deps: HandpostDeps, packageId: string, at: Date, text: string): Promise<void> {
  const promptId = await deps.messenger.send(text, { forceReply: true });
  await setState(deps.db, promptKey(promptId), JSON.stringify({ packageId, at: at.toISOString() } satisfies Prompt));
}

/** The Mark posted tap: asks for the link. The post's time is the tap's. */
export async function onMarkPosted(deps: HandpostDeps, callbackId: string, packageId: string, now = new Date()): Promise<void> {
  const row = await getPackage(deps.db, packageId);
  if (!row) return deps.messenger.answerButton(callbackId, "That package is gone.");
  const post = await postOfPackage(deps.db, packageId);
  if (post?.url) return deps.messenger.answerButton(callbackId, "Already marked posted.");
  await deps.messenger.answerButton(callbackId);
  const code = await codeOfPackage(deps.db, row);
  await ask(deps, packageId, post?.postedAt ?? now, `Paste the ${label(row.platform)} link for piece ${code}. Or reply skip to mark it posted without one.`);
}

/** A reply to a Mark posted prompt. False when replyTo isn't one. */
export async function answerPostPrompt(deps: HandpostDeps, replyTo: number, text: string): Promise<boolean> {
  const raw = await getState(deps.db, promptKey(replyTo));
  if (!raw) return false;
  const prompt = JSON.parse(raw) as Prompt;
  const row = await getPackage(deps.db, prompt.packageId);
  if (!row) {
    await deleteState(deps.db, promptKey(replyTo));
    await deps.messenger.send("That package is gone, so nothing was marked.");
    return true;
  }
  const code = await codeOfPackage(deps.db, row);
  const where = `piece ${code} on ${label(row.platform)}`;
  let url: string | null = null;
  if (!SKIP.test(text)) {
    const checked = checkPostUrl(row.platform, text);
    if (!checked.ok) {
      // A new prompt; the old one still works too.
      await ask(deps, row.id, new Date(prompt.at), `Not marked: ${checked.why}. Paste the ${label(row.platform)} link for piece ${code}, or reply skip.`);
      return true;
    }
    url = checked.url;
  }
  await markPosted(deps.db, { pieceId: row.pieceId, packageId: row.id, orderId: row.orderId, lane: row.lane, platform: row.platform, url, postedAt: new Date(prompt.at), by: RYE, via: "telegram" });
  await deleteState(deps.db, promptKey(replyTo));
  await deps.messenger.send(url ? `Marked posted: ${where}.` : `Marked posted: ${where}, no link yet. Add it later: /posted ${code} <link>`);
  return true;
}

// ---- /posted ----------------------------------------------------------------------------

const POSTED_USAGE = "Usage: /posted 14-2 <link>. The piece's number is on its post today card.";

/** /posted 14-2 <link>: fills in a link (or marks the post) for the piece's package on the link's platform. */
export async function postedCommand(deps: HandpostDeps, args: string, now = new Date()): Promise<void> {
  const send = (t: string) => deps.messenger.send(t).then(() => undefined);
  const tokens = args.trim().split(/\s+/).filter(Boolean);
  const link = tokens.pop() ?? "";
  const ref = /^#?(\d+)(?:\s*-\s*|\s+)p?(\d+[a-z]?)$/i.exec(tokens.join(" "));
  if (!ref) return send(POSTED_USAGE);
  const url = parsePostUrl(link);
  if (!url) return send(`That isn't a link. ${POSTED_USAGE}`);
  const [order] = await deps.db.select({ id: orders.id, seq: orders.seq }).from(orders).where(eq(orders.seq, Number(ref[1])));
  const code = ref[2]!.toLowerCase();
  const piece = order ? (await deps.db.select().from(pieces).where(eq(pieces.orderId, order.id))).find((p) => pieceCode(p) === code) : undefined;
  if (!order || !piece) return send(`No piece ${ref[1]}-${code}.`);
  const pkgs = (await packagesOf(deps.db, piece.id, piece.edlVersion)).filter((p) => p.status === "approved");
  const name = postCode(order.seq, piece);
  if (pkgs.length === 0) return send(`Piece ${name} has no approved package to post.`);
  const posts = await postsOfPackages(deps.db, pkgs.map((p) => p.id));
  let platforms = platformsForUrl(url, pkgs.map((p) => p.platform));
  if (platforms.length === 0) return send(`${url.hostname} isn't where piece ${name} goes (${pkgs.map((p) => label(p.platform)).join(", ")}).`);
  if (platforms.length > 1) {
    const waiting = platforms.filter((p) => {
      const post = posts.get(pkgs.find((x) => x.platform === p)!.id);
      return post && post.url === null;
    });
    if (waiting.length !== 1) return send(`Piece ${name} goes to ${platforms.map(label).join(" and ")}. Paste the post's own link, so it's clear which.`);
    platforms = waiting;
  }
  const row = pkgs.find((p) => p.platform === platforms[0])!;
  const checked = checkPostUrl(row.platform, link);
  if (!checked.ok) return send(`Not marked: ${checked.why}.`);
  const before: PostRow | undefined = posts.get(row.id);
  await markPosted(deps.db, { pieceId: row.pieceId, packageId: row.id, orderId: row.orderId, lane: row.lane, platform: row.platform, url: checked.url, postedAt: now, by: RYE, via: "telegram" });
  const where = `piece ${name} on ${label(row.platform)}`;
  return send(!before ? `Marked posted: ${where}.` : before.url ? `Changed the link for ${where}.` : `Added the link for ${where}.`);
}

// ---- /posting ---------------------------------------------------------------------------

const POSTING_USAGE = `Usage: /posting, or /posting ${LANES.map((l) => l.tags[0]).join("|")} on|off`;

export async function postingCommand(deps: HandpostDeps, args: string): Promise<void> {
  const [laneArg = "", onOff = "", ...extra] = args.trim().split(/\s+/).filter(Boolean);
  if (!laneArg) {
    const states = await postingStates(deps.db);
    const line = LANES.map((l) => `${l.label} ${states[l.id] ? "on" : "off"}`).join(", ");
    return void (await deps.messenger.send(`Posting: ${line}.\nOnly lanes that are on go on the post today list. ${POSTING_USAGE.replace("Usage: /posting, or ", "")}`));
  }
  const lane = parseLaneArg(laneArg);
  if (!lane || !/^(?:on|off)$/i.test(onOff) || extra.length) return void (await deps.messenger.send(POSTING_USAGE));
  const on = onOff.toLowerCase() === "on";
  const was = await postingOn(deps.db, lane);
  await setPosting(deps.db, lane, on);
  const l = laneOf(lane);
  const already = was === on ? " (it already was)" : "";
  if (!on) return void (await deps.messenger.send(`${l.label} posting is off${already}. It leaves the post today list.`));
  const kayfabe = l.kayfabe ? " Each of its items carries the pre-post checklist." : "";
  await deps.messenger.send(`${l.label} posting is on${already}. Its packages go on the post today list.${kayfabe}`);
}

// ---- /bio -------------------------------------------------------------------------------

const BIO_USAGE = "Usage: /bio du tiktok <paste the bio>, or /bio civics <bio>. Without a lane it's Divine Union.";

/** An account named by a word: "tiktok", "youtube", "instagram", or a platform name ("youtube_short"). */
function accountArg(word: string): string | null {
  const w = word.toLowerCase();
  if (w in ACCOUNT_HOSTS) return w;
  const p = resolvePlatform(w);
  return p ? PROFILES[p].account : null;
}

/** /bio [lane] [account] <bio>: one line. A Divine Union bio that passes is remembered for the checklist. */
export async function bioCommand(deps: HandpostDeps, args: string, now = new Date()): Promise<void> {
  const words = args.trim().split(/\s+/).filter(Boolean);
  let lane: LaneId = "divine-union";
  const named = words.length > 1 ? parseLaneArg(words[0]!) : null;
  if (named && words[0] === words[0]!.toLowerCase()) {
    lane = named;
    words.shift();
  }
  const l = laneOf(lane);
  const account = l.kayfabe && words.length > 1 ? accountArg(words[0]!) : null;
  if (account) words.shift();
  if (words.length === 0) return void (await deps.messenger.send(BIO_USAGE));
  const tell = deps.config.kayfabe.bioTell;
  const result = checkBio(l, words.join(" "), tell);
  if (!result.ok || !l.kayfabe) return void (await deps.messenger.send(result.line));
  await recordBioCheck(deps.db, lane, account, { at: now.toISOString(), tell });
  await deps.messenger.send(`${result.line} Saved for ${account ? `the ${accountLabel(account)} account` : "every Divine Union account"}.`);
}
