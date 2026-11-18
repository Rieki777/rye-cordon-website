// Parallel packages renumber their migrations at merge. drizzle's MySQL
// migrator applies only a migration whose journal `when` is later than the last
// one applied, so a migration generated before an earlier-numbered one merged
// would be skipped without an error. Regenerate it at merge instead.
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "vitest";

const DRIZZLE = path.join(import.meta.dirname, "..", "..", "drizzle");

type Entry = { idx: number; when: number; tag: string };

test("the journal numbers its migrations in order, each later than the one before", async () => {
  const { entries } = JSON.parse(await readFile(path.join(DRIZZLE, "meta", "_journal.json"), "utf8")) as { entries: Entry[] };
  entries.forEach((e, i) => {
    expect(e.idx).toBe(i);
    expect(e.tag.startsWith(String(i).padStart(4, "0") + "_")).toBe(true);
    if (i > 0) expect(e.when, `${e.tag} must be later than ${entries[i - 1]!.tag}`).toBeGreaterThan(entries[i - 1]!.when);
  });
});

test("every migration file is in the journal, and every journal entry has its file", async () => {
  const { entries } = JSON.parse(await readFile(path.join(DRIZZLE, "meta", "_journal.json"), "utf8")) as { entries: Entry[] };
  const files = (await readdir(DRIZZLE)).filter((f) => f.endsWith(".sql")).map((f) => f.slice(0, -4)).sort();
  expect(files).toEqual(entries.map((e) => e.tag));
});
