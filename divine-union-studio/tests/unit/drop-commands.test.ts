// M1 1.1: /drop [lane] and /review in Telegram send a one-time link to the page.
import { afterEach, expect, test } from "vitest";
import { sessionEpoch } from "../../app/web/auth.ts";
import { loadConfig } from "../../shared/config.ts";
import { webLogins } from "../../shared/db/schema.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { testConfig } from "../helpers/config.ts";
import { command } from "../helpers/events.ts";

let t: TestApp;
afterEach(() => t?.cleanup());

test("/drop sends a one-time link to the drop page; /drop seeds preselects Regen Civics", async () => {
  t = await makeTestApp();
  await t.app.handle(command("drop"));
  await t.app.handle(command("drop", "#seeds"));
  const [plain, seeds] = t.messenger.texts();
  expect(plain).toMatch(/^Your drop link, good once for 10 minutes:\nhttps:\/\/studio\.test\/enter\?t=\S+\nLong-press it and pick Open in Safari, so the page stays signed in\.$/);
  expect(seeds).toMatch(/^Your drop link for Regen Civics, good once/);
  const rows = await t.db.select().from(webLogins);
  expect(rows.map((r) => r.next).sort()).toEqual(["/drop", "/drop?lane=regen-civics"]);
  for (const r of rows) expect(r.expiresAt.getTime() - r.createdAt.getTime()).toBe(10 * 60_000);
});

test("/review sends a link to the review room; a lane /drop doesn't know is named", async () => {
  t = await makeTestApp();
  await t.app.handle(command("review"));
  await t.app.handle(command("drop", "pirates"));
  const [review, nope] = t.messenger.texts();
  expect(review).toMatch(/^Your review room link, good once for 10 minutes:\nhttps:\/\/studio\.test\/enter\?t=/);
  expect(nope).toBe("No lane pirates. Lanes: du, civics, rye.");
  expect((await t.db.select().from(webLogins)).map((r) => r.next)).toEqual(["/review"]);
});

test("/drop logout-all signs every session out (the epoch goes up) and says so", async () => {
  t = await makeTestApp();
  expect(await sessionEpoch(t.db)).toBe(0);
  await t.app.handle(command("drop", "logout-all"));
  expect(await sessionEpoch(t.db)).toBe(1);
  expect(t.messenger.texts()).toEqual(["Signed out of the Studio's pages on every device. /drop sends a new link."]);
  expect(await t.db.select().from(webLogins)).toEqual([]);
});

const ENV = {
  DATABASE_URL: "mysql://root@localhost/du",
  R2_ACCOUNT_ID: "acct",
  R2_ACCESS_KEY_ID: "key",
  R2_SECRET_ACCESS_KEY: "secret",
  DU_TELEGRAM_BOT_TOKEN: "123:abc",
  DU_TELEGRAM_OWNER_CHAT_ID: "987654",
  DEEPGRAM_API_KEY: "dg",
  ANTHROPIC_API_KEY: "sk",
  STORY_BRAIN_MODEL: "model-a",
  STORY_BRAIN_MODEL_LONG: "model-b",
};
const SECRET = "x".repeat(48);

test("with the secret set, the boot needs an https STUDIO_PUBLIC_URL (plain http only for localhost)", () => {
  t = undefined as unknown as TestApp;
  expect(loadConfig(ENV).studio).toEqual({ publicUrl: "http://localhost:3000", sessionSecret: null });
  expect(() => loadConfig({ ...ENV, STUDIO_SESSION_SECRET: SECRET })).toThrow(/set STUDIO_PUBLIC_URL too/);
  expect(() => loadConfig({ ...ENV, STUDIO_SESSION_SECRET: SECRET, STUDIO_PUBLIC_URL: "http://studio.multiplayer.earth" })).toThrow(/must be https/);
  expect(() => loadConfig({ ...ENV, STUDIO_SESSION_SECRET: "short", STUDIO_PUBLIC_URL: "https://studio.multiplayer.earth" })).toThrow(/STUDIO_SESSION_SECRET/);
  expect(loadConfig({ ...ENV, STUDIO_SESSION_SECRET: SECRET, STUDIO_PUBLIC_URL: "https://studio.multiplayer.earth/" }).studio).toEqual({
    publicUrl: "https://studio.multiplayer.earth",
    sessionSecret: SECRET,
  });
  expect(loadConfig({ ...ENV, STUDIO_SESSION_SECRET: SECRET, STUDIO_PUBLIC_URL: "http://localhost:3000" }).studio.publicUrl).toBe("http://localhost:3000");
  // Without the secret the page is off, and the URL isn't checked.
  expect(loadConfig({ ...ENV, STUDIO_PUBLIC_URL: "http://example.test" }).studio.sessionSecret).toBeNull();
});

test("without STUDIO_SESSION_SECRET, /drop says the page is off", async () => {
  t = await makeTestApp({ config: { studio: { ...testConfig().studio, sessionSecret: null } } });
  await t.app.handle(command("drop"));
  expect(t.messenger.texts()).toEqual(["The drop page is off: STUDIO_SESSION_SECRET isn't set on studio-api."]);
  expect(await t.db.select().from(webLogins)).toEqual([]);
});
