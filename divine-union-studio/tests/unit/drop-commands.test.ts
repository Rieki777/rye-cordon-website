// M1 1.1: /drop [lane] and /review in Telegram send a one-time link to the page.
import { afterEach, expect, test } from "vitest";
import { webLogins } from "../../shared/db/schema.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { testConfig } from "../helpers/config.ts";
import { command } from "../helpers/events.ts";

let t: TestApp;
afterEach(() => t.cleanup());

test("/drop sends a one-time link to the drop page; /drop seeds preselects SEEDS", async () => {
  t = await makeTestApp();
  await t.app.handle(command("drop"));
  await t.app.handle(command("drop", "#seeds"));
  const [plain, seeds] = t.messenger.texts();
  expect(plain).toMatch(/^Your drop link, good once for 10 minutes:\nhttps:\/\/studio\.test\/enter\?t=\S+\nLong-press it and pick Open in Safari, so the page stays signed in\.$/);
  expect(seeds).toMatch(/^Your drop link for SEEDS, good once/);
  const rows = await t.db.select().from(webLogins);
  expect(rows.map((r) => r.next).sort()).toEqual(["/drop", "/drop?lane=seeds"]);
  for (const r of rows) expect(r.expiresAt.getTime() - r.createdAt.getTime()).toBe(10 * 60_000);
});

test("/review sends a link to the review room; a lane /drop doesn't know is named", async () => {
  t = await makeTestApp();
  await t.app.handle(command("review"));
  await t.app.handle(command("drop", "pirates"));
  const [review, nope] = t.messenger.texts();
  expect(review).toMatch(/^Your review room link, good once for 10 minutes:\nhttps:\/\/studio\.test\/enter\?t=/);
  expect(nope).toBe("No lane pirates. Lanes: du, seeds, civics, rye.");
  expect((await t.db.select().from(webLogins)).map((r) => r.next)).toEqual(["/review"]);
});

test("without STUDIO_SESSION_SECRET, /drop says the page is off", async () => {
  t = await makeTestApp({ config: { studio: { ...testConfig().studio, sessionSecret: null } } });
  await t.app.handle(command("drop"));
  expect(t.messenger.texts()).toEqual(["The drop page is off: STUDIO_SESSION_SECRET isn't set on studio-api."]);
  expect(await t.db.select().from(webLogins)).toEqual([]);
});
