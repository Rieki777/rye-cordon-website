// G6, one door (stations/01-capture/bot-order.ts): which videos sent to the
// bot become an order, which join one, and when the draft goes in.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { orderFiles, orders, uploads } from "../../shared/db/schema.ts";
import { captionWords, submitBotDrafts } from "../../stations/01-capture/bot-order.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { video } from "../helpers/events.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

const second = (over: Parameters<typeof video>[0] = {}) => video({ messageId: 2, fileId: "file-2", fileUniqueId: "uniq-2", fileName: "take2.mp4", ...over });

test("a caption's own words make the brief; a lane tag alone is no brief", () => {
  expect(captionWords("#du three shorts, keep the stare")).toBe("three shorts, keep the stare");
  expect(captionWords("  #civics  ")).toBe("");
  expect(captionWords(null)).toBe("");
});

test("a video captioned only with a lane tag keeps today's path", async () => {
  await t.app.handle(video({ caption: "#civics" }));
  expect(await t.db.select().from(orders)).toEqual([]);
  expect((await t.db.select().from(uploads))[0]).toMatchObject({ lane: "regen-civics", orderId: null });
});

test("the same caption joins the open order; a different one starts its own; an audio file never does", async () => {
  await t.app.handle(video({ caption: "#du the aura tax" }));
  await t.app.handle(second({ caption: "#du  the AURA tax " }));
  await t.app.handle(video({ messageId: 3, fileId: "file-3", fileUniqueId: "uniq-3", caption: "#civics the land day" }));
  await t.app.handle(video({ messageId: 4, fileId: "file-4", fileUniqueId: "uniq-4", mime: "audio/mpeg", caption: "#du a voice memo" }));
  const made = await t.db.select().from(orders);
  expect(made.map((o) => [o.lane, o.briefText])).toEqual([
    ["divine-union", "#du the aura tax"],
    ["regen-civics", "#civics the land day"],
  ]);
  const files = await t.db.select().from(orderFiles);
  expect(files.map((f) => [f.orderId, f.n, f.status])).toEqual([
    [made[0]!.id, 1, "complete"],
    [made[0]!.id, 2, "complete"],
    [made[1]!.id, 1, "complete"],
  ]);
  const audio = (await t.db.select().from(uploads)).find((u) => u.mime === "audio/mpeg");
  expect(audio?.orderId).toBeNull();
});

test("the same video sent twice is one video of the order", async () => {
  await t.app.handle(video({ caption: "#du the aura tax" }));
  await t.app.handle(video({ messageId: 9 }));
  expect(t.messenger.texts().at(-1)).toBe("Already have that in order 1.");
  expect(await t.db.select().from(orderFiles)).toHaveLength(1);
});

test("a draft goes in only once its minute is up and every video is copied from Telegram", async () => {
  await t.app.handle(video({ caption: "#du the aura tax" }));
  const [order] = await t.db.select().from(orders);
  const later = new Date(Date.now() + 2 * 60_000);
  // Still copying from Telegram: it waits.
  expect(await submitBotDrafts(t.app.ctx.deps, later)).toBe(0);
  await t.db.update(uploads).set({ status: "received" });
  // The minute isn't up: it waits.
  expect(await submitBotDrafts(t.app.ctx.deps)).toBe(0);
  expect(await submitBotDrafts(t.app.ctx.deps, later)).toBe(1);
  expect((await t.db.select().from(orders).where(eq(orders.id, order!.id)))[0]?.status).toBe("submitted");
});
