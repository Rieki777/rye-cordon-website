// /budget, /costs, the 80% warning, and a monthly stop in the worker.
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { helpText } from "../../app/commands.ts";
import { DEFAULT_MONTHLY_BUDGETS } from "../../shared/config.ts";
import { jobs } from "../../shared/db/schema.ts";
import { budgetsNow, monthOf, reserve, settle, type PaidCall } from "../../shared/ledger.ts";
import { getUpload } from "../../shared/repo.ts";
import { modelOutput } from "../helpers/builders.ts";
import { command, video } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

let t: TestApp;
afterEach(() => t.cleanup());

const TZ = "America/Los_Angeles";
const month = () => monthOf(new Date(), TZ);
const monthName = () => month().label.split(" ")[0];
const today = () => new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short", day: "numeric" }).format(new Date());

const spend = async (call: Partial<PaidCall> & { key: string }, actualUsd?: number) => {
  await reserve(
    { db: t.db, timeZone: TZ, budgets: DEFAULT_MONTHLY_BUDGETS },
    { lane: "regen-civics", provider: "fal", estimateUsd: 1, ...call },
  );
  if (actualUsd !== undefined) await settle(t.db, call.key, actualUsd);
};

test("/budget shows the month by lane and by provider", async () => {
  t = await makeTestApp();
  await spend({ key: "a", lane: "divine-union", provider: "anthropic", estimateUsd: 2, note: "story brain" }, 0.4);
  await spend({ key: "b", lane: "divine-union", provider: "deepgram", estimateUsd: 0.1, note: "transcription" }, 0.05);
  await spend({ key: "c", lane: "regen-civics", provider: "fal", estimateUsd: 12.5, note: "cutaway" });
  await t.app.handle(command("budget"));
  expect(t.messenger.texts()).toEqual([
    [
      `${month().label} so far, spent of budget:`,
      "Divine Union: $0.00 of $20.00, plus $0.45 running",
      "Regen Civics: $12.50 of $180.00",
      "Reserve: $0.00 of $30.00",
      "Everything: $12.95 of the $450.00 cap",
      "By provider: fal $12.50, Claude $0.40, Deepgram $0.05",
      "Running costs (Claude, Deepgram) count toward the cap, not a lane's budget.",
      "/budget civics 200 sets a lane's budget; /budget cap 500 sets the cap.",
    ].join("\n"),
  ]);
});

test("/budget <lane> <usd> sets a lane's budget or the cap, and it sticks", async () => {
  t = await makeTestApp();
  await spend({ key: "a", estimateUsd: 12 });
  await t.app.handle(command("budget", "civics 200"));
  await t.app.handle(command("budget", "#du $25.50"));
  await t.app.handle(command("budget", "cap 600"));
  await t.app.handle(command("budget", "reserve 0"));
  expect(t.messenger.texts()).toEqual([
    `Regen Civics budget is now $200.00 a month. $12.00 spent so far in ${monthName()}.`,
    `Divine Union budget is now $25.50 a month. $0.00 spent so far in ${monthName()}.`,
    `The monthly cap is now $600.00. $12.00 spent so far in ${monthName()}.`,
    `Reserve budget is now $0.00 a month. $0.00 spent so far in ${monthName()}.`,
  ]);
  const budgets = await budgetsNow({ db: t.db, budgets: t.config.budgets });
  expect([budgets.lanes["regen-civics"], budgets.lanes["divine-union"], budgets.lanes.reserve, budgets.capUsd]).toEqual([200, 25.5, 0, 600]);
});

test("/budget says how when it can't tell the lane or the amount", async () => {
  t = await makeTestApp();
  await t.app.handle(command("budget", "ship-it 20"));
  await t.app.handle(command("budget", "civics lots"));
  await t.app.handle(command("budget", "civics -5"));
  expect(t.messenger.texts()).toEqual([
    "No lane ship-it. Budgets: du, civics, reserve, or cap.",
    "Usage: /budget, /budget civics, or /budget civics 200 to set a lane's monthly budget.",
    "Usage: /budget, /budget civics, or /budget civics 200 to set a lane's monthly budget.",
  ]);
});

test("/costs shows the month to date, the top providers and the five biggest items", async () => {
  t = await makeTestApp();
  await spend({ key: "a", lane: "divine-union", provider: "anthropic", estimateUsd: 2, note: "story brain" }, 0.4);
  await spend({ key: "b", lane: "divine-union", provider: "anthropic", estimateUsd: 2, note: "story brain" });
  await spend({ key: "c", provider: "fal", estimateUsd: 3.2, note: "cutaway" }, 3.1);
  await spend({ key: "d", provider: "elevenlabs", estimateUsd: 0.3, note: "voiceover" }, 0.25);
  await spend({ key: "e", lane: null, provider: "anthropic", estimateUsd: 0.05, note: "check" }, 0.01);
  await spend({ key: "f", lane: "regen-civics", provider: "deepgram", estimateUsd: 0.1, note: "transcription, 4.2 min" }, 0.03);
  await spend({ key: "g", provider: "fal", estimateUsd: 1, note: "never ran" });
  await settle(t.db, "g", 0);
  await t.app.handle(command("costs"));
  expect(t.messenger.texts()).toEqual([
    [
      `${monthName()} so far: $5.79 of the $450.00 cap.`,
      "Top providers: fal $3.10, Claude $2.41, ElevenLabs $0.25",
      "Biggest items:",
      `$3.10 fal, cutaway (Regen Civics), ${today()}`,
      `$2.00 Claude, story brain (Divine Union), ${today()}, still running`,
      `$0.40 Claude, story brain (Divine Union), ${today()}`,
      `$0.25 ElevenLabs, voiceover (Regen Civics), ${today()}`,
      `$0.03 Deepgram, transcription, 4.2 min (Regen Civics), ${today()}`,
    ].join("\n"),
  ]);
});

test("/costs on a month with nothing spent", async () => {
  t = await makeTestApp();
  await t.app.handle(command("costs"));
  expect(t.messenger.texts()).toEqual([`Nothing spent in ${monthName()} yet. The cap is $450.00.`]);
});

test("the help text lists /budget and /costs", async () => {
  t = await makeTestApp();
  const help = helpText(t.config).split("\n");
  expect(help).toContain("/budget  this month's spend by show. /budget civics 200 sets a show's monthly budget");
  expect(help).toContain("/costs  this month's spend, top providers and the biggest items. /costs order 14 for one order");
});

test("at 80% of a lane's budget Rye is warned once a month", async () => {
  t = await makeTestApp();
  await spend({ key: "a", estimateUsd: 143 });
  await t.app.tick();
  expect(t.messenger.texts()).toEqual([]);
  await spend({ key: "b", estimateUsd: 2 });
  await t.app.tick();
  await t.app.tick();
  await spend({ key: "c", estimateUsd: 5 });
  await t.app.tick();
  expect(t.messenger.texts()).toEqual([
    `Regen Civics has spent $145.00 of its $180.00 budget for ${monthName()} (80%). /budget civics 200 raises it.`,
  ]);
});

test("a settle that takes the month past the cap tells Rye once", async () => {
  t = await makeTestApp();
  await spend({ key: "big", lane: "divine-union", provider: "anthropic", estimateUsd: 400 });
  await t.app.tick();
  await settle(t.db, "big", 460);
  await t.app.tick();
  await t.app.tick();
  expect(t.messenger.texts()).toEqual([
    `The Studio has spent $400.00 of its $450.00 monthly cap for ${monthName()} (88%). /budget cap 500 raises it.`,
    `The Studio is over its $450.00 monthly cap for ${monthName()}: $460.00 spent. Paid calls wait until next month, or /budget cap 500.`,
  ]);
});

test("a warning that can't be sent is tried again on the next pass", async () => {
  t = await makeTestApp();
  t.messenger.failNext(/^Regen Civics has spent/);
  await spend({ key: "a", estimateUsd: 150 });
  await t.app.tick().catch(() => undefined);
  await t.app.tick();
  expect(t.messenger.texts().filter((m) => m.startsWith("Regen Civics has spent"))).toHaveLength(1);
});

test("past the monthly cap the story brain waits, and Rye hears once", async () => {
  t = await makeTestApp({ config: { budgets: { ...DEFAULT_MONTHLY_BUDGETS, capUsd: 1 } } });
  t.agent.enqueue(success(modelOutput()));
  await t.app.handle(video());
  await t.app.drain();
  await t.app.drain();
  const cap = t.messenger.texts().filter((m) => m.startsWith("The Studio's monthly cap is reached"));
  expect(cap).toHaveLength(1);
  // Deepgram's half minute so far, then the story brain's $2 reservation.
  expect(cap[0]).toBe("The Studio's monthly cap is reached: $0.00 of $1.00 spent, and this call needs about $2.00. /budget cap 21 raises it.");
  expect(t.agent.requests).toHaveLength(0);
  const [up] = await t.db.select().from(jobs).where(eq(jobs.kind, "story_brain"));
  expect(up).toMatchObject({ status: "queued", attempts: 0 });
  expect(up!.runAfter.getTime()).toBeGreaterThan(Date.now() + 10 * 60_000);
  expect((await getUpload(t.db, up!.subject)).status).toBe("transcribed");
});
