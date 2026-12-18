// The steelman's onboarding (2026-11-19): /start and /help show five
// commands with one line each; /help all lists the rest. /start also says
// to add the Studio to the Home Screen, that nothing costs more than cents
// until a plan is approved, and how to tag lanes. /guide is a one-screen
// shoot guide in one message.
import { afterEach, beforeEach, expect, test } from "vitest";
import { GUIDE_TEXT, SHORT_HELP, helpText, startText } from "../../app/commands.ts";
import { TELEGRAM_GROUPS } from "../../shared/command-list.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { command } from "../helpers/events.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

const EM_DASH = /—/;

test("/help shows five commands, one line each", async () => {
  await t.app.handle(command("help"));
  const lines = t.messenger.texts().at(-1)!.split("\n");
  expect(lines).toEqual(SHORT_HELP);
  expect(lines.map((l) => l.split(" ")[0])).toEqual(["/drop", "/review", "/orders", "/feedback", "/help"]);
  expect(lines.at(-1)).toMatch(/^\/help all /);
});

test("/help all lists every command", async () => {
  await t.app.handle(command("help", "all"));
  const text = t.messenger.texts().at(-1)!;
  expect(text).toBe(helpText(t.config));
  for (const c of ["/map", "/orders", "/rush", "/budget", "/costs", "/lessons", "/trial", "/guide", "/check"]) expect([c, text.includes(c)]).toEqual([c, true]);
  // One list behind it and the map: the groups in order, every Telegram command, nothing from the laptop.
  for (const g of TELEGRAM_GROUPS) expect(text).toContain(`${g.group.toUpperCase()}\n${g.lines.map((l) => `${l.cmd}  ${l.text}`).join("\n")}`);
  expect(text).not.toContain("pnpm");
  for (const gone of ["/status ", "/reel "]) expect(text).not.toContain(gone);
  // One Telegram message holds 4,096 characters.
  expect(text.length).toBeLessThan(4096);
});

test("/start welcomes him with the five, the Home Screen, the cost, and lanes", async () => {
  await t.app.handle(command("start"));
  const text = t.messenger.texts().at(-1)!;
  expect(text).toBe(startText(t.config));
  for (const line of SHORT_HELP) expect(text).toContain(line);
  expect(text).toMatch(/Home Screen/);
  expect(text).toMatch(/60 days/);
  expect(text).toMatch(/Nothing costs more than a few cents until you approve a plan\./);
  expect(text).toMatch(/#du/);
  expect(text).toMatch(/#civics/);
  expect(text).not.toMatch(/#rye/);
  expect(text).toContain("/guide");
  expect(text).not.toMatch(EM_DASH);
});

test("/guide is the shoot guide, in one message", async () => {
  await t.app.handle(command("guide"));
  expect(t.messenger.texts()).toEqual([GUIDE_TEXT]);
  for (const bit of [/light/i, /4K/, /30/, /SDR|HDR/, /mic/i, /3 seconds of/i, /room tone/i, /film the things you talk about/i, /5 GB/]) expect(GUIDE_TEXT).toMatch(bit);
  expect(GUIDE_TEXT.length).toBeLessThan(1200);
  expect(GUIDE_TEXT).not.toMatch(EM_DASH);
});

test("an unknown command gets the short help", async () => {
  await t.app.handle(command("dance"));
  expect(t.messenger.texts().at(-1)).toBe(SHORT_HELP.join("\n"));
});
