// Upgrades v2 item 3: decision buttons. The coordinator's decisions file is
// upserted at boot; /decide shows up to five open ones as cards; a tap or a
// Something else reply answers through decideGate; an answered decision never
// reopens, whatever the file says next; nothing ever answers itself.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { decisions, feedbackEvents, gates } from "../../shared/db/schema.ts";
import { answeredDecisions, openDecisions, syncDecisions, syncDecisionsFile, type DecisionsFile } from "../../shared/decisions.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { button, command, text } from "../helpers/events.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

const boot = () => syncDecisionsFile(t.db, { docsDir: t.config.docsDir, defaultLane: t.config.defaultLane });

const row = async (key: string) => (await t.db.select().from(decisions).where(eq(decisions.key, key)))[0]!;
const gateOf = async (key: string) => (await t.db.select().from(gates).where(eq(gates.id, (await row(key)).gateId)))[0]!;

/** The card /decide sent for this question. */
const cardFor = (question: string) => t.messenger.sent.find((m) => m.text.startsWith(question))!;
const buttonData = (question: string, label: string) => cardFor(question).opts.buttons!.flat().find((b) => b.text === label)!.data;

const FACEBOOK = "Should Divine Union go on Facebook?";
const SUNO = "Which Suno plan are you on?";

const small = (over: Partial<DecisionsFile["decisions"][number]> = {}): DecisionsFile => ({
  version: 1,
  decisions: [{ key: "du-facebook", kind: "normal", question: FACEBOOK, options: [{ key: "no", label: "No, not now" }, { key: "yes", label: "Yes" }], recommended: "no", ...over }],
});

describe("the boot upsert", () => {
  test("adds every decision in the file with an open decision gate; a second boot changes nothing", async () => {
    const first = await boot();
    expect(first?.added).toHaveLength(18);
    const open = await openDecisions(t.db);
    expect(open.map((d) => d.key)).toEqual(["seeds-handle-route", "du-look-round-2", "du-facebook", "kayfabe-money-line", "test-fixture-clips", "month-1-platform-map", "suno-plan-tier", "bed-ai-label", "civics-threads-x", "music-video-singer", "du-world-merge", "du-cast", "du-names-on-camera", "du-course-prices", "du-products-line", "du-sacred-figures", "du-look-mystery-school", "du-bio-tagline"]);
    const gs = await t.db.select().from(gates).where(eq(gates.kind, "decision"));
    expect(gs).toHaveLength(18);
    expect(gs.every((g) => g.status === "open" && g.subjectRef.startsWith("decision:"))).toBe(true);
    expect((await row("du-facebook")).lane).toBe("divine-union");
    expect((await row("seeds-handle-route")).lane).toBe("regen-civics");
    expect(await boot()).toEqual({ added: [], updated: [], kept: [], withdrawn: [] });
    expect(await t.db.select().from(gates).where(eq(gates.kind, "decision"))).toHaveLength(18);
  });

  test("an open decision takes the file's new wording; withdrawn closes it unanswered", async () => {
    await syncDecisions(t.db, small(), { defaultLane: "regen-civics" });
    const res = await syncDecisions(t.db, small({ question: "Divine Union on Facebook, yes or no?" }), { defaultLane: "regen-civics" });
    expect(res.updated).toEqual(["du-facebook"]);
    expect((await row("du-facebook")).question).toBe("Divine Union on Facebook, yes or no?");
    const out = await syncDecisions(t.db, small({ withdrawn: true }), { defaultLane: "regen-civics" });
    expect(out.withdrawn).toEqual(["du-facebook"]);
    expect((await gateOf("du-facebook")).status).toBe("expired");
    expect(await openDecisions(t.db)).toEqual([]);
  });
});

describe("/decide", () => {
  test("shows five cards at a time and says how many more wait", async () => {
    await boot();
    await t.app.handle(command("decide"));
    expect(t.messenger.texts()[0]).toBe("18 decisions waiting. Here are 5; send /decide again for the other 13.");
    expect(t.messenger.cards()).toHaveLength(5);
    expect(t.messenger.find(new RegExp(SUNO))).toBeUndefined();
    const fb = cardFor(FACEBOOK);
    expect(fb.opts.buttons!.flat().map((b) => b.text)).toEqual(["No, not now (recommended)", "Yes", "Something else"]);
    expect((await row("du-facebook")).cardMessageId).toBe(fb.id);
    expect((await gateOf("du-facebook")).tgMessageId).toBe(fb.id);

    // Answer the five shown, and the next /decide shows the other five.
    for (const card of t.messenger.cards()) await t.app.handle(button(card.opts.buttons![0]![0]!.data));
    t.messenger.clear();
    await t.app.handle(command("decide"));
    expect(t.messenger.texts()[0]).toBe("13 decisions waiting. Here are 5; send /decide again for the other 8.");
    expect(t.messenger.cards().map((c) => c.text.split("\n")[0])).toEqual(["Month-1 platform map: where does each lane post first?", SUNO, "Should a Suno music bed alone put the AI label on a post?", "The old Rye lane listed Threads and X. Should Regen Civics post there too?", "Hymn music videos: who is on screen?"]);
  });

  test("with nothing open, one line", async () => {
    await t.app.handle(command("decide"));
    expect(t.messenger.texts()).toEqual(["No decisions waiting."]);
  });
});

describe("answering", () => {
  test("a tap records the gate decision, the answer and a memory record, then the card shows the answer with no buttons", async () => {
    await boot();
    await t.app.handle(command("decide"));
    const card = cardFor(FACEBOOK);
    await t.app.handle(button(buttonData(FACEBOOK, "No, not now (recommended)")));
    expect(t.messenger.answers.at(-1)?.text).toBe("Saved.");
    const gate = await gateOf("du-facebook");
    expect(gate).toMatchObject({ status: "decided", decidedBy: "rye", decidedVia: "telegram" });
    expect(await row("du-facebook")).toMatchObject({ answer: "no", note: null });
    expect(card.text).toBe(`${FACEBOOK}\nAnswered: No, not now`);
    expect(card.opts.buttons).toBeUndefined();
    const [event] = await t.db.select().from(feedbackEvents).where(eq(feedbackEvents.target, "decision:du-facebook"));
    expect(event).toMatchObject({ kind: "process", lane: "divine-union", via: "telegram" });
    expect(event!.text).toContain("Rye picked: No, not now.");
    // Kept as a record: no lessons run or sorter reads it.
    expect(event!.foldedAt).not.toBeNull();
  });

  test("Something else asks for his words and decides nothing until they come; the reply is the answer", async () => {
    await boot();
    await t.app.handle(command("decide"));
    await t.app.handle(button(buttonData(FACEBOOK, "Something else")));
    const prompt = t.messenger.sent.at(-1)!;
    expect(prompt.text).toBe(`Your answer to: ${FACEBOOK}\nReply here with it.`);
    expect(prompt.opts.forceReply).toBe(true);
    expect((await gateOf("du-facebook")).status).toBe("open");
    expect((await row("du-facebook")).answer).toBeNull();

    await t.app.handle(text("Only a Page to hold the name, no posts", 90, prompt.id));
    expect(t.messenger.texts().at(-1)).toBe("Got it. Saved as your answer.");
    expect(await row("du-facebook")).toMatchObject({ answer: "other", note: "Only a Page to hold the name, no posts" });
    expect((await gateOf("du-facebook")).status).toBe("decided");
    expect(cardFor(FACEBOOK).text).toBe(`${FACEBOOK}\nAnswered: Something else: Only a Page to hold the name, no posts`);
    const [event] = await t.db.select().from(feedbackEvents).where(eq(feedbackEvents.target, "decision:du-facebook"));
    expect(event!.text).toContain("Only a Page to hold the name, no posts");

    // A second reply to the same prompt adds to the answer; it never replaces it.
    await t.app.handle(text("Revisit in March", 91, prompt.id));
    expect(t.messenger.texts().at(-1)).toBe("Added that to your answer: Something else.");
    expect(await row("du-facebook")).toMatchObject({ answer: "other", note: "Only a Page to hold the name, no posts\nRevisit in March" });
  });

  test("a tap on a stale option key changes nothing", async () => {
    await syncDecisions(t.db, small(), { defaultLane: "regen-civics" });
    const gate = await gateOf("du-facebook");
    await t.app.handle(button(`dc:${gate.id}:maybe`));
    expect(t.messenger.answers.at(-1)?.text).toContain("isn't an answer on this card");
    expect((await gateOf("du-facebook")).status).toBe("open");
  });
});

describe("answered decisions never reopen", () => {
  test("a later file with new wording, options or withdrawn leaves the answer and its gate alone; a second tap says it's answered", async () => {
    await boot();
    await t.app.handle(command("decide"));
    const yes = buttonData(FACEBOOK, "Yes");
    await t.app.handle(button(yes));
    const before = await row("du-facebook");
    const changed = small({ question: "Facebook again?", options: [{ key: "maybe", label: "Maybe" }, { key: "never", label: "Never" }], recommended: "never" });
    expect(await syncDecisions(t.db, changed, { defaultLane: "regen-civics" })).toMatchObject({ kept: ["du-facebook"], updated: [] });
    expect(await syncDecisions(t.db, small({ withdrawn: true }), { defaultLane: "regen-civics" })).toMatchObject({ kept: ["du-facebook"], withdrawn: [] });
    expect(await row("du-facebook")).toEqual(before);
    const gs = await t.db.select().from(gates).where(eq(gates.subjectRef, "decision:du-facebook"));
    expect(gs.map((g) => g.status)).toEqual(["decided"]);
    expect((await openDecisions(t.db)).map((d) => d.key)).not.toContain("du-facebook");

    await t.app.handle(button(yes));
    expect(t.messenger.answers.at(-1)?.text).toBe("Already answered: Yes.");
    expect((await row("du-facebook")).answer).toBe("yes");
  });

  test("nothing answers itself: destructive and billing decisions stay open through the worker, the weekly reel and a day's time", async () => {
    await boot();
    await t.app.drain();
    await t.app.saturdayBatch();
    expect(t.messenger.texts()[0]).toBe("Review reel: no cards waiting.\n18 decisions are waiting on you: /decide");
    await syncDecisionsFile(t.db, { docsDir: t.config.docsDir, defaultLane: t.config.defaultLane, now: new Date(Date.now() + 86_400_000) });
    for (const key of ["seeds-handle-route", "suno-plan-tier"]) {
      expect(await row(key)).toMatchObject({ answer: null, answeredAt: null });
      expect((await gateOf(key)).status).toBe("open");
    }
    expect(await openDecisions(t.db)).toHaveLength(18);
  });
});

describe("for the coordinator", () => {
  test("/decisions lists open and answered; answeredDecisions is what pnpm decisions prints", async () => {
    await boot();
    await t.app.handle(command("decide"));
    await t.app.handle(button(buttonData(FACEBOOK, "No, not now (recommended)")));
    t.messenger.clear();
    await t.app.handle(command("decisions"));
    const list = t.messenger.texts()[0]!;
    expect(list).toContain("Open (17):");
    expect(list).toContain(`Answered lately:\n- ${FACEBOOK} No, not now`);

    const out = await answeredDecisions(t.db);
    expect(out).toEqual([
      expect.objectContaining({ key: "du-facebook", answer: "no", answerLabel: "No, not now", recommended: "no", tookRecommended: true, note: null, answeredBy: "rye", answeredVia: "telegram" }),
    ]);
    expect(JSON.parse(JSON.stringify(out))).toEqual(out);
  });

  test("the weekly reel stays quiet about decisions when none are open", async () => {
    await t.app.saturdayBatch();
    expect(t.messenger.texts()).toEqual(["Review reel: no cards waiting."]);
  });
});
