// One command list (2026-12-05): shared/command-list.ts is behind the bot's
// /help all and the Studio Map's Commands section. These keep the map in
// step with the list, every Telegram command answered by the bot, and the
// laptop drop's fingerprint the page's own.
import { mkdtemp, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { COMMAND_GROUPS, TELEGRAM_GROUPS, mapCommandsScript } from "../../shared/command-list.ts";
import { MAP_FILE, withCommands } from "../../scripts/map-commands.ts";
import { fingerprint as laptopPrint } from "../../scripts/drop-file.ts";
import { fingerprint as pagePrint } from "../../web/src/lib/fingerprint.ts";

test("the map's Commands section is the list's: run pnpm map:commands when this fails", async () => {
  const html = await readFile(MAP_FILE, "utf8");
  expect(withCommands(html) === html).toBe(true);
});

test("the map's block is plain data a <script> can hold", () => {
  const block = mapCommandsScript();
  expect(block).not.toContain("<");
  expect(block.startsWith("  var COMMANDS = [")).toBe(true);
  // It reads back as the list.
  const COMMANDS = new Function(`${block}; return COMMANDS;`)() as { g: string; items: [string, string][] }[];
  expect(COMMANDS.map((g) => g.g)).toEqual(COMMAND_GROUPS.map((g) => g.group));
  expect(COMMANDS.flatMap((g) => g.items.map((i) => i[0]))).toEqual(COMMAND_GROUPS.flatMap((g) => g.lines.map((l) => l.cmd)));
});

test("every slash command in the list has a case in the bot", async () => {
  const source = await readFile(path.join(import.meta.dirname, "../../app/commands.ts"), "utf8");
  const names = new Set<string>();
  for (const g of TELEGRAM_GROUPS) {
    for (const l of g.lines) {
      // The command itself, and any other /word its line names.
      for (const m of `${l.cmd} ${l.text}`.matchAll(/(?:^|\s)\/([a-z]+)/g)) names.add(m[1]!);
    }
  }
  for (const name of names) expect([name, source.includes(`case "${name}":`)]).toEqual([name, true]);
});

test("the list is short enough to read: one line each, no full stops at the end", () => {
  for (const g of COMMAND_GROUPS) {
    for (const l of g.lines) {
      expect(l.text.includes("\n")).toBe(false);
      expect([l.cmd, /\.$/.test(l.text)]).toEqual([l.cmd, false]);
    }
  }
});

test("the laptop drop fingerprints a file exactly as the drop page does, so a re-drop finds its upload", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "print-"));
  try {
    for (const size of [10, 1024 * 1024 + 7, 3 * 1024 * 1024]) {
      const file = path.join(dir, `clip-${size}.mov`);
      const bytes = Buffer.alloc(size);
      for (let i = 0; i < size; i++) bytes[i] = (i * 31 + size) % 251;
      await writeFile(file, bytes);
      const when = new Date("2026-12-05T20:18:50.123Z");
      await utimes(file, when, when);
      const lastModified = when.getTime();
      const blob = new Blob([bytes]);
      const asFile = { size, lastModified, slice: (a?: number, b?: number) => blob.slice(a, b) };
      expect(await laptopPrint(file, size, lastModified)).toBe(await pagePrint(asFile));
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
