import { and, count, eq, gt } from "drizzle-orm";
import { spentTodayUsd } from "../shared/ledger.ts";
import { outboxWaiting } from "../shared/outbox.ts";
import { versionOf } from "../shared/version.ts";
import { DEFAULT_DRAIN_SECONDS } from "./lifecycle.ts";
import type { Config } from "../shared/config.ts";
import { canonWithStatus, decideCanon, addCanonItems, type CanonType } from "../shared/canon.ts";
import { runChecks } from "../shared/checks.ts";
import { CANON_TYPES, jobs, orders, uploads } from "../shared/db/schema.ts";
import { reviewStats } from "../shared/feedback.ts";
import { clipCode, parseCode } from "../shared/ids.ts";
import { prioritize } from "../shared/jobs.ts";
import { LANES, laneFromText, laneLabel, laneOf, mergedNote, parseLaneArg, seriesTags, type LaneId } from "../shared/lanes.ts";
import { ACTIVE_LESSONS, ALL_STAGES, dropLesson, lessonText, lessonsFor, waitingLessons } from "../shared/lessons.ts";
import { STAGE_LABEL } from "../shared/notify.ts";
import { clipsOf, findUploadByAck, findUploadBySeq, recentUploads, type UploadRow } from "../shared/repo.ts";
import { killUpload, retryUpload, type Stage } from "../shared/status.ts";
import { captureHint, type Inbound } from "../stations/01-capture/telegram.ts";
import { ingestIdea } from "../stations/01-capture/ingest.ts";
import { saturdayBatch, sendCards } from "../stations/05-review/review.ts";
import type { Ctx } from "./context.ts";
import { budgetCommand, costsCommand } from "./costs.ts";
import { backlogCommand, feedbackCommand, forgetCommand, lessonCommand, stageStatLines } from "./memory.ts";
import { recipesCommand, trialCommand, trialsCommand } from "./trials.ts";
import { requestLessonsRefresh } from "./worker.ts";
import { bumpSessionEpoch, createLoginLink } from "./web/auth.ts";
import { orderCommand, orderCostsCommand, ordersCommand, retryOrderCommand, retryOrdersOfUpload } from "./order-commands.ts";
import { requestBackup } from "./backup-jobs.ts";
import { requestNumbers } from "./numbers-jobs.ts";
import { decideCommand, decisionsCommand } from "./decisions.ts";
// Upgrades v2 item 5: the hand-posting bridge
import { bioCommand, postedCommand, postingCommand, sendToday } from "../stations/17-handpost/station.ts";
import { replyCommand } from "./reply-command.ts";
import { bedCommand, bedsCommand } from "./bed-commands.ts";
import { resolve } from "./resolve-jobs.ts";
import { blender } from "./blender-jobs.ts";
import { bibleFileName, laneBible } from "../shared/lane-bible.ts";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

type Command = Extract<Inbound, { type: "command" }>;

/** "#ship ReGen Ship, #priestess Priestess and #amora Amora on Regen Civics". */
const SERIES_LINE = LANES.filter((l) => l.series.length)
  .map((l) => {
    const series = seriesTags().filter((s) => s.lane === l.id).map((s) => `#${s.tag} ${s.series}`);
    return `${series.length > 1 ? `${series.slice(0, -1).join(", ")} and ${series.at(-1)}` : series.join("")} on ${l.label}`;
  })
  .join("; ");

/** /help and /start: the five commands that do almost everything, one line each (the steelman, 2026-11-19). */
export const SHORT_HELP = [
  "/drop  send your videos and a brief; the Studio plans, cuts and packages them",
  "/review  watch what's ready: Approve, Redo or Kill",
  "/orders  your last 10 orders and where each stands",
  "/feedback <text>  a note on anything; it teaches the Studio",
  "/help all  every other command",
];

/** "#du Divine Union, #civics Regen Civics". */
const LANE_TAGS = LANES.map((l) => `#${l.tags[0]} ${l.label}`).join(", ");

/** /start: the five, then how to stay signed in, what costs money, and lanes. */
export function startText(config: Config): string {
  return [
    "Welcome to the Studio. Five commands do almost everything:",
    ...SHORT_HELP,
    "",
    "Add the Studio to your Home Screen: open a /drop link in Safari, tap Share, then Add to Home Screen. You stay signed in for 60 days, so you don't need a new link every time.",
    "Nothing costs more than a few cents until you approve a plan.",
    `Lanes: tap one on the drop page, or put ${LANE_TAGS} in a caption or note. Without one it goes to ${laneOf(config.defaultLane).label}.`,
    "Before you film: /guide.",
  ].join("\n");
}

/** /guide: the shoot guide, one screen, one message. */
export const GUIDE_TEXT = [
  "Shoot guide",
  "Light: face a window or a lamp. Nothing bright behind you.",
  "Phone: Settings, Camera, Record Video: 4K at 30 fps. HDR Video on or off both work; SDR (off) is safest when you mix phones. Clean the lens, prop the phone at eye level.",
  "Mic: a clip-on mic if you have one. If not, stay within an arm's length of the phone, in a quiet room (no fan, no music).",
  "Start every take with 3 seconds of quiet: room tone the Studio uses to clean the sound.",
  "Film the things you talk about: hands, the place, the object. They become cutaways.",
  "Keep each file under 5 GB, about 25 minutes of 4K30. Running long? Stop and start a new take.",
  "Then /drop.",
].join("\n");

/** /help all: every command. */
export function helpText(config: Config): string {
  return [
    `Send video, voice notes, or text. ${captureHint(config)}`,
    "/guide  the shoot guide: light, phone settings, mic, room tone",
    "/status  the last 10 uploads",
    "/rush 42  send #42's review cards now",
    "/reel  send every waiting card now, without waiting for Saturday",
    "/kill 42  stop #42 and drop it",
    "/retry 42  re-run #42 from where it failed. /retry order 14 and /retry piece 14 2 do the same for an order or one piece",
    "/idea <text>  save a standalone idea",
    "/canon  list the canon inbox. /canon <text> adds one; /canon approve 3, /canon reject 3",
    "/lessons  what your reviews taught the story brain. /lessons drop 3, /lessons refresh",
    "/stats  how your last 30 first calls went, and how well the story brain guessed them",
    "/lessons civics, /stats civics, /lessons refresh civics  the same for one lane",
    `Lanes: ${LANES.map((l) => `#${l.tags[0]} ${l.label}`).join(", ")}; ${SERIES_LINE}. Put one in a caption or note.`,
    "/budget  this month's spend by lane. /budget civics 200 sets a lane's monthly budget",
    "/costs  this month's spend, top providers and the biggest items",
    "/check  test every outside service live, plus a test render (a few cents)",
    "/backup  back up the database to R2 now (it also runs every night at 3:30)",
    "/feedback <text>  a note on anything: taste becomes a lesson, process and bugs go on /backlog",
    "/reply <comment>  paste a Divine Union comment: who it goes to, and a reply to paste",
    "/lesson 3  why the story brain follows lesson 3: its reviews, notes and history",
    "/forget 3  drop lesson 3",
    "/backlog  your process and bug notes, open and planned. /backlog done 3",
    "/recipes  the recipe each station runs now",
    "/trial transcribe whisper  try a new recipe in shadow; you compare both blind. /trial stop 3, /trial adopt 3",
    "/trials  the trials and their scores",
    "/drop  a link to the drop page: send 5 or 6 videos and a brief at once. /drop civics picks the lane. /drop logout-all signs every device out",
    "/review  a link to the review room. /review 14 opens order 14",
    "/orders  your last 10 orders. /order 14 shows one; /costs order 14 its spend beside the estimate",
    "/decide  open decisions as buttons, 5 at a time. /decisions lists open ones and recent answers",
    "/today  what to post today: zips, captions and a Mark posted button (it also comes every morning)",
    "/posted 14-2 <link>  add the link to a post you marked without one",
    "/resolve 14-2  a link to piece 14-2 as a DaVinci Resolve bundle, to finish by hand. Send the finished video back with #final 14-2",
    "/bible du  the lane's live bible as one file, to paste into any other session. /bible civics for Regen Civics",
    "/blender du <brief>  a 3D insert (a halo, an 11,111 counter, a made-up product on velvet): a preview still first, then Render it. 4k and 8s change size and length",
    "/posting  which lanes post. /posting du on, /posting du off",
    "/bio du tiktok <bio>  check an account's bio against the tell. /bio civics <bio> for a Regen Civics bio",
    "/beds sheet du  10 Suno prompts for music beds. Send each file back with #bed #du, its moods and your plan (pro)",
    "/beds civics  a lane's music beds. /bed fav 12, /bed off 12, /bed tier 12 pro",
    "/numbers  each lane's posts and YouTube numbers (it also comes Sunday mornings). /numbers civics for one lane",
  ].join("\n");
}

/**
 * The checks run in the background: the bot handles one update at a time,
 * and a minute of checks would hold up every ack behind them.
 */
async function check(ctx: Ctx): Promise<void> {
  const { messenger } = ctx.deps;
  await messenger.send("Checking every service. The results come in about a minute and cost a few cents.");
  void runChecks(ctx.deps.checks())
    .then((results) => {
      const lines = results.map((r) => `${r.ok ? "PASS" : "FAIL"}  ${r.name}: ${r.detail}`);
      return messenger.send([results.every((r) => r.ok) ? "All good." : "Something needs fixing:", ...lines].join("\n"));
    })
    .catch((err) => console.error("Couldn't send the /check results:", err));
}

/** The code in the args ("42", "#42"), else the upload whose ack was replied to. */
async function target(ctx: Ctx, c: Command, allowLatest: boolean): Promise<UploadRow | null> {
  const { db } = ctx.deps;
  const code = parseCode(c.args.split(/\s+/)[0] ?? "");
  if (code) return findUploadBySeq(db, code.seq);
  if (c.replyTo !== null) return findUploadByAck(db, c.replyTo);
  if (allowLatest) return (await recentUploads(db, 1))[0] ?? null;
  return null;
}

const stageLabel = (stage: string | null): string => STAGE_LABEL[stage as Stage] ?? String(stage);

/**
 * M11: whether a deploy now would cut anything short, across every service
 * (the jobs table, not this process): the jobs running on a live lease. A
 * deploy waits up to the drain window for them, then hands them back.
 */
async function deployLines(ctx: Ctx): Promise<string[]> {
  const { db } = ctx.deps;
  const running = await db
    .select({ kind: jobs.kind, n: count() })
    .from(jobs)
    .where(and(eq(jobs.status, "running"), gt(jobs.leaseUntil, new Date())))
    .groupBy(jobs.kind);
  const total = running.reduce((n, r) => n + r.n, 0);
  const waiting = await outboxWaiting(db);
  const out: string[] = [];
  if (total === 0) out.push("Safe to deploy: nothing running.");
  else {
    const kinds = running.sort((a, b) => b.n - a.n).map((r) => (r.n > 1 ? `${r.kind} x${r.n}` : r.kind)).join(", ");
    out.push(`Not safe to deploy yet: ${total} running (${kinds}). A deploy now waits up to ${Math.round(DEFAULT_DRAIN_SECONDS / 60)} minutes for them, then hands the rest back.`);
  }
  // LOW: the build and role, for Rye (public /health no longer says them).
  const v = versionOf();
  out.push(`Build ${v.label}${ctx.deps.config.role === "all" ? "" : `, role ${ctx.deps.config.role}`}.`);
  if (waiting) out.push(`${waiting} message${waiting === 1 ? "" : "s"} to you waiting to send again (Telegram refused them).`);
  return out;
}

async function status(ctx: Ctx): Promise<void> {
  const { db, config, messenger } = ctx.deps;
  const rows = await recentUploads(db, 10);
  const lines = await Promise.all(
    rows.map(async (u) => {
      const states = (await clipsOf(db, u.sourceId)).map((c) => c.state);
      const counts = [...new Set(states)].map((s) => `${states.filter((x) => x === s).length} ${s.replace("_", " ")}`);
      const what = u.kind === "idea" ? "idea" : (u.mime.split("/")[0] ?? "file");
      const failed = u.status === "failed" ? ` at ${stageLabel(u.failedStage)} (/retry ${u.seq})` : "";
      const lane = laneOf(u.lane);
      const where = lane.id !== config.defaultLane || u.series ? ` (${laneLabel({ lane: lane.id, series: u.series })})` : "";
      return `#${u.seq} ${what}${where}: ${u.status}${failed}${counts.length ? `, clips ${counts.join(", ")}` : ""}`;
    }),
  );
  const spent = await spentTodayUsd(db, config.timezone);
  await messenger.send(
    [
      rows.length ? "Last 10 uploads:" : "No uploads yet.",
      ...lines,
      `Claude today: $${spent.toFixed(2)} of $${config.dailyClaudeBudgetUsd.toFixed(2)}`,
      ...(await deployLines(ctx)),
    ].join("\n"),
  );
}

async function rush(ctx: Ctx, c: Command): Promise<void> {
  const { db, messenger } = ctx.deps;
  const up = await target(ctx, c, true);
  if (!up) return void (await messenger.send("Nothing to rush yet."));
  await db.update(uploads).set({ rush: true }).where(eq(uploads.sourceId, up.sourceId));
  // Its waiting jobs go to the front of the line.
  await prioritize(db, up.sourceId, 1);
  if (up.status === "cut") {
    const sent = await sendCards(ctx.deps, up.sourceId);
    if (sent === 0) await messenger.send(`#${up.seq} has no cards waiting.`);
    return;
  }
  await messenger.send(`#${up.seq} is ${up.status}. Its cards go out once the cut is ready.`);
}

async function kill(ctx: Ctx, c: Command): Promise<void> {
  const { db, messenger } = ctx.deps;
  const code = parseCode(c.args.split(/\s+/)[0] ?? "");
  if (code && code.n !== null) {
    return void (await messenger.send(`/kill stops a whole upload. To drop just ${clipCode(code.seq, code.n)}, tap Kill on its card.`));
  }
  const up = await target(ctx, c, false);
  if (!up) return void (await messenger.send("Which one? /kill 42, or reply /kill to its message."));
  // Kill first, then abort: the aborted run then finds the upload killed and stays quiet.
  const killed = await killUpload(db, up.sourceId);
  ctx.inflight.get(up.sourceId)?.abort();
  await messenger.send(killed ? `Killed #${up.seq}.` : `#${up.seq} was already ${up.status}.`);
}

async function retry(ctx: Ctx, c: Command): Promise<void> {
  const { db, messenger } = ctx.deps;
  // QA B3: /retry order 14 and /retry piece 14 2 (app/order-commands.ts).
  if (/^\s*(order|piece)\b/i.test(c.args)) return retryOrderCommand(ctx, c.args);
  const up = await target(ctx, c, false);
  if (!up) return void (await messenger.send("Which one? /retry 42, /retry order 14, or /retry piece 14 2"));
  if (up.status !== "failed") return void (await messenger.send(`#${up.seq} is ${up.status}, not failed.`));
  await retryUpload(db, up.sourceId);
  // An order that stopped because of this upload picks up where it stopped.
  const back = await retryOrdersOfUpload(ctx, up.sourceId);
  await messenger.send(`Retrying #${up.seq} from the ${stageLabel(up.failedStage)}.${back}`);
}

/** Lane names for a reply: "du, civics". */
const LANE_ARGS = LANES.map((l) => l.tags[0]).join(", ");

/** A lane outside the default lane is named in replies; the default lane reads as it always has. */
const named = (ctx: Ctx, lane: LaneId): string | null => (lane === ctx.deps.config.defaultLane ? null : laneOf(lane).label);

const TYPED = new RegExp(`^(${CANON_TYPES.join("|")}):\\s*`, "i");

async function canon(ctx: Ctx, args: string): Promise<void> {
  const { db, messenger } = ctx.deps;
  const [verb = "", rest = ""] = args.split(/\s+(.*)/s);
  if (!args) {
    const pending = await canonWithStatus(db, "pending");
    await messenger.send(
      pending.length
        ? [
            "Canon inbox:",
            ...pending.map((i) => {
              const lane = named(ctx, laneOf(i.lane).id);
              return `${i.id}. [${i.type}]${lane ? ` (${lane})` : ""} ${i.text}`;
            }),
            "/canon approve 3 or /canon reject 3",
          ].join("\n")
        : "Canon inbox is empty.",
    );
    return;
  }
  if (verb === "approve" || verb === "reject") {
    const id = Number(rest.trim());
    const ok = Number.isInteger(id) && (await decideCanon(db, id, verb === "approve" ? "approved" : "rejected"));
    await messenger.send(ok ? `Canon item ${id} ${verb === "approve" ? "approved" : "rejected"}.` : `No pending canon item ${rest.trim()}.`);
    return;
  }
  const typed = TYPED.exec(args);
  const type = (typed?.[1]?.toLowerCase() ?? "lore") as CanonType;
  const text = typed ? args.slice(typed[0].length) : args;
  // A lane hashtag files it under that lane; otherwise the default lane.
  const lane = laneFromText(text)?.lane ?? ctx.deps.config.defaultLane;
  await addCanonItems(db, null, [{ type, text }], lane);
  const where = named(ctx, lane);
  await messenger.send(`Added to the canon inbox as ${type}${where ? ` for ${where}` : ""}.`);
}

/** "SEEDS is part of Regen Civics now (since 2026-11-17).\n" before a reply, when Rye named a merged lane. */
const withNote = (note: string | null, text: string): string => (note ? `${note}\n${text}` : text);

/** /lessons [lane]: a lane's lessons, the default lane's without one. */
async function listLessons(ctx: Ctx, lane: LaneId, note: string | null = null): Promise<void> {
  const where = named(ctx, lane);
  const send = (text: string) => ctx.deps.messenger.send(withNote(note, text));
  const [all, waiting] = await Promise.all([
    lessonsFor(ctx.deps.db, { lane, stage: ALL_STAGES, limit: Number.MAX_SAFE_INTEGER }),
    waitingLessons(ctx.deps.db, lane),
  ]);
  if (all.length === 0 && waiting.length === 0) {
    return void (await send(`No${where ? ` ${where}` : ""} lessons yet. The first ones come after 5 reviews.`));
  }
  const active = all.slice(0, ACTIVE_LESSONS);
  const unshown = all.slice(ACTIVE_LESSONS);
  // Nothing in the memory is hidden: lessons past the list and lessons not in use yet are named too.
  await send(
    [
      active.length ? `Lessons from your${where ? ` ${where}` : ""} reviews:` : `No${where ? ` ${where}` : ""} lessons in use yet.`,
      ...active.map((l) => `${l.id}. ${lessonText(l, "yours")}`),
      ...(unshown.length ? [`${unshown.length} more not shown: ${unshown.map((l) => l.id).join(", ")}.`] : []),
      ...(waiting.length ? [`Not in use yet, more reviews against than for: ${waiting.map((l) => l.id).join(", ")}.`] : []),
      "/lesson <number> shows why. /forget <number> drops one.",
    ].join("\n"),
  );
}

async function lessonsCommand(ctx: Ctx, args: string): Promise<void> {
  const { db, messenger } = ctx.deps;
  const [verb = "", rest = ""] = args.split(/\s+(.*)/s);
  if (!args) return listLessons(ctx, ctx.deps.config.defaultLane);
  const lane = parseLaneArg(verb);
  if (lane && !rest.trim()) return listLessons(ctx, lane, mergedNote(verb));
  if (verb === "drop") {
    const id = Number(rest.trim());
    if (!rest.trim() || !Number.isInteger(id)) return void (await messenger.send("Which one? /lessons drop 3"));
    await messenger.send((await dropLesson(db, id)) ? `Dropped lesson ${id}.` : `No active lesson ${id}.`);
    return;
  }
  if (verb === "refresh") {
    const only = rest.trim() ? parseLaneArg(rest) : null;
    if (rest.trim() && !only) return void (await messenger.send(`No lane ${rest.trim()}. Lanes: ${LANE_ARGS}.`));
    // The lessons job picks this up on its next pass, within seconds: one lane, or every lane.
    await requestLessonsRefresh(ctx.deps.db, only);
    const where = only ? named(ctx, only) : null;
    await messenger.send(withNote(mergedNote(rest), `Reading your${where ? ` ${where}` : ""} reviews now.`));
    return;
  }
  await messenger.send("Usage: /lessons, /lessons drop 3, or /lessons refresh");
}

const percent = (part: number, whole: number): string => `${Math.round((part / whole) * 100)}%`;

/** /bible [lane]: the lane's live bible as one Markdown file (shared/lane-bible.ts). */
async function bibleCommand(ctx: Ctx, args: string): Promise<void> {
  const arg = args.trim();
  const lane = arg ? parseLaneArg(arg) : ctx.deps.config.defaultLane;
  if (!lane) return void (await ctx.deps.messenger.send(`No lane ${arg}. Lanes: ${LANE_ARGS}.`));
  const now = new Date();
  const md = await laneBible(ctx.deps.db, ctx.deps.config.docsDir, lane, now);
  const dir = await mkdtemp(path.join(tmpdir(), "bible-"));
  try {
    const filename = bibleFileName(lane, now);
    const file = path.join(dir, filename);
    await writeFile(file, md, "utf8");
    const caption = withNote(mergedNote(arg), `The ${laneOf(lane).label} bible as of today. Paste or upload it into any session. Send new ideas back with /idea.`);
    await ctx.deps.messenger.sendDocument({ path: file, filename }, { caption });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** /stats [lane]: the default lane's numbers without one. */
async function stats(ctx: Ctx, args: string): Promise<void> {
  const arg = args.trim();
  const lane = arg ? parseLaneArg(arg) : ctx.deps.config.defaultLane;
  if (!lane) return void (await ctx.deps.messenger.send(`No lane ${arg}. Lanes: ${LANE_ARGS}.`));
  const note = mergedNote(arg);
  const where = named(ctx, lane);
  const s = await reviewStats(ctx.deps.db, { lane });
  if (s.clips === 0) return void (await ctx.deps.messenger.send(withNote(note, where ? `No ${where} reviews yet.` : "No reviews yet.")));
  const of = where ? ` ${where}` : "";
  const lines = [
    ...(note ? [note] : []),
    s.clips === 1 ? `Your first call on the last${of} clip:` : `Your first call on the last ${s.clips}${of} clips:`,
    `Approved as is: ${s.approved} (${percent(s.approved, s.clips)})`,
    `Killed: ${s.killed} (${percent(s.killed, s.clips)})`,
    `Redos per clip: ${(s.redos / s.clips).toFixed(1)}`,
  ];
  if (s.guessed > 0) {
    lines.push(`The story brain guessed Approve or not: right on ${s.right} of ${s.guessed} (${percent(s.right, s.guessed)}).`);
  }
  // The memory engine's stage metrics, when the lane's gates saw decisions
  // this month. A failure there never takes the rest of /stats down.
  try {
    lines.push(...(await stageStatLines(ctx, lane)));
  } catch (err) {
    console.error("Couldn't load the stage metrics for /stats:", err);
    lines.push("Stage metrics couldn't load right now. The numbers above are from your reviews.");
  }
  await ctx.deps.messenger.send(lines.join("\n"));
}

// M1 1.1: drop
/**
 * /drop [lane] and /review: a one-time link to the page (10 minutes, works
 * once). /drop civics preselects Regen Civics (so does /drop seeds). Telegram shows no preview, so nothing
 * opens the link before Rye does.
 */
async function linkCommand(ctx: Ctx, page: "drop" | "review", args: string): Promise<void> {
  const { db, config, messenger } = ctx.deps;
  if (!config.studio.sessionSecret) {
    return void (await messenger.send("The drop page is off: STUDIO_SESSION_SECRET isn't set on studio-api."));
  }
  const arg = args.trim();
  if (page === "drop" && arg.toLowerCase() === "logout-all") {
    await bumpSessionEpoch(db);
    return void (await messenger.send("Signed out of the Studio's pages on every device. /drop sends a new link."));
  }
  const lane = page === "drop" && arg ? parseLaneArg(arg) : null;
  if (page === "drop" && arg && !lane) return void (await messenger.send(`No lane ${arg}. Lanes: ${LANE_ARGS}.`));
  // M1 1.7: /review 14 opens order 14's room.
  let orderId: string | null = null;
  if (page === "review" && arg) {
    const seq = Number(arg.replace(/^#/, ""));
    const [order] = Number.isInteger(seq) ? await db.select({ id: orders.id }).from(orders).where(eq(orders.seq, seq)) : [];
    if (!order) return void (await messenger.send(`No order ${arg}. /review alone opens the room.`));
    orderId = order.id;
  }
  const next = lane ? `/drop?lane=${lane}` : orderId ? `/review/${orderId}` : `/${page}`;
  const link = await createLoginLink({ db, secret: config.studio.sessionSecret, publicUrl: config.studio.publicUrl }, next);
  const what = page === "drop" ? `Your drop link${lane ? ` for ${laneOf(lane).label}` : ""}` : "Your review room link";
  await messenger.send(`${what}, good once for 10 minutes:\n${link}\nLong-press it and pick Open in Safari, so the page stays signed in.`);
}

/** /numbers [lane]: the digest now, for every lane or one. It runs on the worker and comes in a minute. */
async function numbersCommand(ctx: Ctx, args: string): Promise<void> {
  const arg = args.trim();
  const lane = arg ? parseLaneArg(arg) : null;
  if (arg && !lane) return void (await ctx.deps.messenger.send(`Usage: /numbers, or /numbers ${LANES.map((l) => l.tags[0]).join("|")}`));
  await requestNumbers(ctx.deps.db, lane);
  await ctx.deps.messenger.send(`Getting the numbers${lane ? ` for ${laneOf(lane).label}` : ""}. They come in a minute.`);
}

export async function runCommand(ctx: Ctx, c: Command): Promise<void> {
  switch (c.name) {
    case "status":
      return status(ctx);
    case "rush":
      return rush(ctx, c);
    case "reel":
      await saturdayBatch(ctx.deps);
      return;
    case "kill":
      return kill(ctx, c);
    case "retry":
      return retry(ctx, c);
    case "idea":
      if (!c.args) return void (await ctx.deps.messenger.send("Usage: /idea <text>"));
      await ingestIdea(ctx.deps, c.messageId, c.args);
      return;
    case "canon":
      return canon(ctx, c.args);
    case "lessons":
      return lessonsCommand(ctx, c.args);
    case "stats":
      return stats(ctx, c.args);
    case "budget":
      return budgetCommand(ctx, c.args);
    // M1 1.2: /costs order 14 is one order's spend.
    case "costs":
      if (/^\s*order\b/i.test(c.args)) return orderCostsCommand(ctx, c.args);
      return costsCommand(ctx);
    case "check":
      return check(ctx);
    // Upgrades v2 item 8: a Divine Union comment, sorted and answered.
    case "reply":
      return replyCommand(ctx, c.args);
    case "feedback":
      return feedbackCommand(ctx, c.args);
    case "backlog":
      return backlogCommand(ctx, c.args);
    case "lesson":
      return lessonCommand(ctx, c.args);
    // M1 1.2: orders
    case "orders":
      return ordersCommand(ctx);
    case "order":
      return orderCommand(ctx, c.args);
    case "forget":
      return forgetCommand(ctx, c.args);
    case "recipes":
      return recipesCommand(ctx);
    case "trial":
      return trialCommand(ctx, c.args);
    case "trials":
      return trialsCommand(ctx);
    // M1 1.1: drop
    case "drop":
      return linkCommand(ctx, "drop", c.args);
    case "review":
      return linkCommand(ctx, "review", c.args);
    // The steelman's onboarding: five commands first, the rest behind /help all.
    case "start":
      await ctx.deps.messenger.send(startText(ctx.deps.config));
      return;
    case "guide":
      await ctx.deps.messenger.send(GUIDE_TEXT);
      return;
    case "help":
      await ctx.deps.messenger.send(/^\s*all\b/i.test(c.args) ? helpText(ctx.deps.config) : SHORT_HELP.join("\n"));
      return;
    // Upgrades v2 item 5: the hand-posting bridge (stations/17-handpost/).
    case "today":
      await sendToday(ctx.deps);
      return;
    case "posted":
      return postedCommand(ctx.deps, c.args);
    case "posting":
      return postingCommand(ctx.deps, c.args);
    case "bio":
      return bioCommand(ctx.deps, c.args);
    // Upgrades v2 item 6: music beds
    case "beds":
      return bedsCommand(ctx, c.args);
    case "bed":
      return bedCommand(ctx, c.args);
    // C1: a backup now; the job says its size when it's done.
    // Upgrades v2 item 3: decisions as buttons.
    case "decide":
      return decideCommand(ctx);
    case "decisions":
      return decisionsCommand(ctx);
    // Upgrades v2 item 9: the weekly numbers digest, now.
    case "numbers":
      return numbersCommand(ctx, c.args);
    // The Resolve room: a piece's Open in Resolve bundle.
    case "resolve":
      return resolve(ctx, c.args);
    // The Blender station: a 3D insert from a brief, a preview still first.
    case "blender":
      return blender(ctx, c.args);
    // Rye, 2026-11-25: one lane's live bible as one file.
    case "bible":
      return bibleCommand(ctx, c.args);
    case "backup":
      await requestBackup(ctx.deps.db);
      await ctx.deps.messenger.send("Backing up the database now. I'll say when it's in R2, with its size.");
      return;
    default:
      await ctx.deps.messenger.send(SHORT_HELP.join("\n"));
  }
}
