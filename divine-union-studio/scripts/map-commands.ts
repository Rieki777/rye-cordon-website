// pnpm map:commands: writes the command list (shared/command-list.ts) into
// the Studio Map's page (docs/studio-map.html), between its two COMMANDS
// marker comments, so the map and the bot's /help all say the same thing.
// Then republish the map (CLAUDE.md, Human handoff). --check only reports
// whether the page is out of date (exit 1 when it is).
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { mapCommandsScript } from "../shared/command-list.ts";

export const MAP_FILE = fileURLToPath(new URL("../docs/studio-map.html", import.meta.url));
export const START = "  // COMMANDS:start (pnpm map:commands writes this block from shared/command-list.ts)";
export const END = "  // COMMANDS:end";

/** The page with its COMMANDS block replaced by the list's. */
export function withCommands(html: string): string {
  const a = html.indexOf(START);
  const b = html.indexOf(END);
  if (a < 0 || b < a) throw new Error("The map has no COMMANDS markers");
  const eol = html.includes("\r\n") ? "\r\n" : "\n";
  const block = mapCommandsScript().replace(/\n/g, eol);
  return `${html.slice(0, a + START.length)}${eol}${block}${eol}${html.slice(b)}`;
}

// Run as a script (not when a test imports withCommands).
if (process.argv[1]?.endsWith("map-commands.ts")) {
  const html = await readFile(MAP_FILE, "utf8");
  const next = withCommands(html);
  if (process.argv.includes("--check")) {
    console.log(next === html ? "The map's commands are current." : "The map's commands are out of date: run pnpm map:commands.");
    process.exit(next === html ? 0 : 1);
  }
  if (next === html) console.log("The map's commands were already current.");
  else {
    await writeFile(MAP_FILE, next, "utf8");
    console.log("Wrote the commands into docs/studio-map.html. Republish the map.");
  }
}
