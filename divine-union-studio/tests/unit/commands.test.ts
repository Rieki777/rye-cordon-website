import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { asc, eq } from "drizzle-orm";
import { agentRuns, canonInbox, feedbackEvents, jobs, lessons, uploads } from "../../shared/db/schema.ts";
import { getUpload } from "../../shared/repo.ts";
import { SHORT_HELP, helpText } from "../../app/commands.ts";
import { STUDIO_MAP_URL } from "../../app/map-command.ts";
import { modelOutput } from "../helpers/builders.ts";
import { command, video } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { seedFeedback } from "../helpers/seed.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

test("/orders lists videos sent straight to the bot; /status still answers, as /orders", async () => {
  t.agent.enqueue(success(modelOutput(), 0.4));
  await t.app.handle(video());
  await t.app.drain();
  t.messenger.clear();
  await t.app.handle(command("orders"));
  expect(t.messenger.texts()).toEqual(["No orders yet. /drop sends the drop page link.\n\nSent straight to the bot:\n#1 video: cut, clips 1 drafted"]);
  await t.app.handle(command("status"));
  expect(t.messenger.texts().at(-1)).toBe("/status is part of /orders now.\nNo orders yet. /drop sends the drop page link.\n\nSent straight to the bot:\n#1 video: cut, clips 1 drafted");
});

test("/map gives the map's link, what waits on Rye, today's Claude spend and whether a deploy is safe", async () => {
  t.agent.enqueue(success(modelOutput(), 0.4));
  await t.app.handle(video());
  await t.app.drain();
  t.messenger.clear();
  await t.app.handle(command("map"));
  expect(t.messenger.texts()).toEqual([
    [
      `The Studio Map: ${STUDIO_MAP_URL}`,
      "Tick things off there; the next session reads your ticks.",
      "",
      "Waiting on you now:",
      "1 card from videos sent straight to the bot, waiting for Saturday: /rush",
      "",
      "Nothing running.",
      "Claude today: $0.40 of $10.00.",
      "Safe to deploy: nothing running.",
      "Build 0.1.0.",
    ].join("\n"),
  ]);
  await t.app.handle(command("rush"));
  t.messenger.clear();
  await t.app.handle(command("map"));
  expect(t.messenger.texts()[0]).toContain("Nothing in the Studio is waiting on you right now.");
});

test("/retry re-runs a failed upload from its stage", async () => {
  t.agent.enqueue({ outcome: "error_max_turns", output: null, costUsd: 0.5, turns: 12 }, success(modelOutput()));
  await t.app.handle(video());
  await t.app.drain();
  await t.app.handle(command("retry", "1"));
  expect(t.messenger.texts()).toContain("Retrying #1 from the story brain.");
  await t.app.drain();
  const [up] = await t.db.select().from(uploads);
  expect((await getUpload(t.db, up?.sourceId ?? "")).status).toBe("cut");
  expect(await t.db.select().from(agentRuns)).toHaveLength(2);
});

test("/canon adds, lists, and approves", async () => {
  await t.app.handle(command("canon", "catchphrase: Is anything, until it is."));
  await t.app.handle(command("canon"));
  expect(t.messenger.texts()[1]).toMatch(/^Canon inbox:\n(\d+)\. \[catchphrase\] Is anything, until it is\.\n/);
  const id = /^Canon inbox:\n(\d+)\./.exec(t.messenger.texts()[1] ?? "")?.[1];
  await t.app.handle(command("canon", `approve ${id}`));
  expect(t.messenger.texts().at(-1)).toBe(`Canon item ${id} approved.`);
  await t.app.handle(command("canon", `reject ${id}`));
  expect(t.messenger.texts().at(-1)).toBe(`No pending canon item ${id}.`);
});

test("/idea saves a standalone idea even right after a video", async () => {
  await t.app.handle(video());
  await t.app.handle(command("idea", "A refund policy for past lives"));
  const rows = await t.db.select().from(uploads);
  expect(rows.map((r) => r.kind)).toEqual(["media", "idea"]);
});

test("/kill needs a whole upload; unknown commands get the short help", async () => {
  await t.app.handle(command("kill"));
  await t.app.handle(command("kill", "42-1"));
  await t.app.handle(command("dance"));
  expect(t.messenger.texts()).toEqual([
    "Which one? /kill 42, or reply /kill to its message.",
    "/kill stops a whole upload. To drop just #42-1, tap Kill on its card.",
    SHORT_HELP.join("\n"),
  ]);
});

test("/check answers at once, then reports each check; a failure doesn't stop the rest", async () => {
  t.checks.push(
    { name: "r2", run: async () => "put and get work" },
    {
      name: "deepgram",
      run: async () => {
        throw new Error("401: invalid credentials");
      },
    },
    { name: "claude", run: async () => "structured output works ($0.004)" },
  );
  await t.app.handle(command("check"));
  expect(t.messenger.texts()[0]).toBe("Checking every service. The results come in about a minute and cost a few cents.");
  await vi.waitFor(() => expect(t.messenger.texts()).toHaveLength(2));
  expect(t.messenger.texts()[1]).toBe(
    "Something needs fixing:\nPASS  r2: put and get work\nFAIL  deepgram: 401: invalid credentials\nPASS  claude: structured output works ($0.004)",
  );
});

test("/check says so when everything passes", async () => {
  t.checks.push({ name: "r2", run: async () => "put and get work" });
  await t.app.handle(command("check"));
  await vi.waitFor(() => expect(t.messenger.texts().at(-1)).toBe("All good.\nPASS  r2: put and get work"));
});

test("/check never holds up the next message", async () => {
  // The bot handles one update at a time; a check still running must not delay the next ack.
  t.checks.push({ name: "slow", run: () => new Promise<string>(() => {}) });
  await t.app.handle(command("check"));
  await t.app.handle(video());
  expect(t.messenger.texts()[1]).toMatch(/^Got it\. #1 /);
});

test("/rush alone sends every waiting card now; /reel still does, and says it's /rush now", async () => {
  t.agent.enqueue(success(modelOutput()));
  await t.app.handle(video());
  await t.app.drain();
  t.messenger.clear();
  await t.app.handle(command("rush"));
  expect(t.messenger.texts()[0]).toBe("Review reel. One card per clip: Approve, Redo, or Kill.");
  expect(t.messenger.cards()).toHaveLength(1);
  await t.app.handle(command("reel"));
  expect(t.messenger.texts().slice(-2)).toEqual(["/reel is /rush now: /rush alone sends every waiting card.", "Review reel: no cards waiting."]);
});

test("/lessons lists what the story brain follows; /lessons drop retires any of them", async () => {
  await t.app.handle(command("lessons"));
  expect(t.messenger.texts()).toEqual(["No lessons yet. The first ones come after 5 reviews."]);
  const add = async (row: Omit<typeof lessons.$inferInsert, "evidence">) => (await t.db.insert(lessons).values({ ...row, evidence: [] }).$returningId())[0]?.id;
  const stare = await add({ text: "Keep the stare after a price.", scope: "edit", source: "learned", helpful: 4 });
  const setup = await add({ text: "Never start on the setup.", scope: "clips", source: "rye", helpful: 1, harmful: 2 });
  const karaoke = await add({ text: "Karaoke captions on everything.", scope: "edit", source: "learned", helpful: 1, harmful: 1 });
  t.messenger.clear();

  await t.app.handle(command("lessons"));
  expect(t.messenger.texts()).toEqual([
    [
      "Lessons from your reviews:",
      `${stare}. [edit] Keep the stare after a price. (4 for, 0 against)`,
      `${setup}. [clips] Never start on the setup. (yours, 1 for, 2 against)`,
      // Nothing is hidden: a lesson not in use yet is named.
      `Not in use yet, more reviews against than for: ${karaoke}.`,
      "/lesson <number> shows why. /forget <number> drops one.",
    ].join("\n"),
  ]);

  await t.app.handle(command("lessons", `drop ${setup}`));
  await t.app.handle(command("lessons", `drop ${setup}`));
  await t.app.handle(command("lessons", "drop"));
  await t.app.handle(command("lessons", "forget everything"));
  expect(t.messenger.texts().slice(1)).toEqual([
    `Dropped lesson ${setup}.`,
    `No active lesson ${setup}.`,
    "Which one? /lessons drop 3",
    "Usage: /lessons, /lessons drop 3, or /lessons refresh",
  ]);
});

test("/stats: Rye's first call on the last 30 clips, and how often the story brain guessed it", async () => {
  await t.app.handle(command("stats"));
  expect(t.messenger.texts()).toEqual(["No reviews yet."]);
  const review = (clip: string, verdict: "approve" | "redo" | "kill" | "note", approveOdds: number, firstPass = true) =>
    seedFeedback(t.db, { clipId: `01J8X0000000000000000000FD-${clip}`, verdict, approveOdds, firstPass });
  await review("c01", "approve", 0.8);
  await review("c02", "approve", 0.3);
  await review("c03", "kill", 0.2);
  await review("c04", "redo", 0.6);
  await review("c04", "redo", 0.5, false);
  await review("c04", "approve", 0.9, false);
  await review("c02", "note", 0.3);
  t.messenger.clear();

  await t.app.handle(command("stats"));

  expect(t.messenger.texts()).toEqual([
    [
      "Your first call on the last 4 clips:",
      "Approved as is: 2 (50%)",
      "Killed: 1 (25%)",
      "Redos per clip: 0.5",
      "The story brain guessed Approve or not: right on 2 of 4 (50%).",
    ].join("\n"),
  ]);
});

test("the help text lists /lessons and /stats", async () => {
  const help = helpText(t.config).split("\n");
  expect(help).toContain("/lessons  what your reviews taught the Studio. /lessons civics for one show; /lessons drop 3, /lessons refresh");
  expect(help).toContain("/stats  how your last 30 first calls went, and how well the Studio guessed them. /stats civics for one show");
});

test("the help text says /check also runs a test render", async () => {
  expect(helpText(t.config).split("\n")).toContain("/check  test every outside service live, plus a test render (a few cents)");
});

test("/lessons and /stats take a lane, and the default lane reads as before", async () => {
  await t.db.insert(lessons).values([
    { text: "Open on the land itself.", lane: "regen-civics", scope: "clips", source: "rye", helpful: 1, evidence: [] },
    { text: "Keep the stare after a price.", lane: "divine-union", scope: "edit", source: "learned", helpful: 4, evidence: [] },
  ]);
  const [civicsLesson] = await t.db.select().from(lessons).where(eq(lessons.lane, "regen-civics"));
  await seedFeedback(t.db, { lane: "regen-civics", verdict: "approve", approveOdds: 0.8 });

  await t.app.handle(command("lessons", "civics"));
  await t.app.handle(command("lessons", "#rye"));
  await t.app.handle(command("stats", "civics"));
  await t.app.handle(command("stats", "du"));
  await t.app.handle(command("stats", "atlantis"));
  await t.app.handle(command("lessons", "refresh civics"));
  await t.app.handle(command("lessons", "refresh atlantis"));

  const civicsLessons = [
    "Lessons from your Regen Civics reviews:",
    `${civicsLesson?.id}. [clips] Open on the land itself. (yours, 1 for, 0 against)`,
    "/lesson <number> shows why. /forget <number> drops one.",
  ];
  expect(t.messenger.texts()).toEqual([
    civicsLessons.join("\n"),
    // The Rye lane folded into Regen Civics (2026-11-22).
    ["Rye is part of Regen Civics now (since 2026-11-22).", ...civicsLessons].join("\n"),
    [
      "Your first call on the last Regen Civics clip:",
      "Approved as is: 1 (100%)",
      "Killed: 0 (0%)",
      "Redos per clip: 0.0",
      "The story brain guessed Approve or not: right on 1 of 1 (100%).",
    ].join("\n"),
    "No reviews yet.",
    "No lane atlantis. Lanes: du, civics.",
    "Reading your Regen Civics reviews now.",
    "No lane atlantis. Lanes: du, civics.",
  ]);
  // The refresh is a forced lessons job for the Regen Civics lane alone.
  const refresh = (await t.db.select().from(jobs)).filter((j) => j.kind === "lessons" && j.status === "queued" && j.payload.forced === true);
  expect(refresh.map((j) => [j.subject, j.laneId, j.payload.lane])).toEqual([["refresh:regen-civics", "regen-civics", "regen-civics"]]);
});

test("/canon files an item under a tagged lane", async () => {
  await t.app.handle(command("canon", "The grove keeps its own calendar. #seeds"));
  await t.app.handle(command("canon", "lore: Gratitude units never expire."));
  await t.app.handle(command("canon"));
  const items = await t.db.select().from(canonInbox);
  expect(items.map((i) => [i.lane, i.text])).toEqual([
    ["regen-civics", "The grove keeps its own calendar. #seeds"],
    ["divine-union", "Gratitude units never expire."],
  ]);
  expect(t.messenger.texts()).toEqual([
    "Added to the canon inbox as lore for Regen Civics.",
    "Added to the canon inbox as lore.",
    [
      "Canon inbox:",
      `${items[0]?.id}. [lore] (Regen Civics) The grove keeps its own calendar. #seeds`,
      `${items[1]?.id}. [lore] Gratitude units never expire.`,
      "/canon approve 3 or /canon reject 3",
    ].join("\n"),
  ]);
});

test("/feedback stores a note, the sorter files it, and Rye hears what was heard in one line; a hashtag picks the lane", async () => {
  await t.app.handle(command("feedback", "too many cards"));
  // Nothing yet: the line comes once the note is sorted, within seconds.
  expect(t.messenger.texts()).toEqual([]);
  const [first] = await t.db.select().from(feedbackEvents);
  t.agent.enqueue(success({ notes: [{ id: first?.id, kind: "process", summary: "too many cards" }] }, 0.01, 1));
  await t.app.drain();
  await t.app.handle(command("feedback", "#seeds the ship cards need the series name"));
  const second = (await t.db.select().from(feedbackEvents).orderBy(asc(feedbackEvents.id)))[1];
  t.agent.enqueue(success({ notes: [{ id: second?.id, kind: "taste", stage: "package", summary: "ship cards need the series name" }] }, 0.01, 1));
  await t.app.drain();
  await t.app.handle(command("feedback"));

  expect(t.messenger.texts()).toEqual([
    "Noted for the build list: too many cards.",
    "Noted for Regen Civics titles and captions: ship cards need the series name.",
    "Usage: /feedback <text>",
  ]);
  expect(t.agent.requests.map((r) => [r.purpose, r.lane])).toEqual([
    ["sort", "divine-union"],
    ["sort", "regen-civics"],
  ]);
  const rows = await t.db.select().from(feedbackEvents).orderBy(asc(feedbackEvents.id));
  expect(rows.map((r) => [r.lane, r.kind, r.stage, r.target, r.text, r.by, r.via, r.confirmPending])).toEqual([
    ["divine-union", "process", null, null, "too many cards", "rye", "telegram", false],
    ["regen-civics", "taste", "package", null, "#seeds the ship cards need the series name", "rye", "telegram", false],
  ]);
  expect(helpText(t.config)).toContain("/feedback <text>  a note on anything: taste becomes a lesson, process and bugs go on /backlog");
});
