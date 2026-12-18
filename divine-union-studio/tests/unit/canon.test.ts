import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { addCanonItems, canonWithStatus, decideCanon, mergeIntoCanon } from "../../shared/canon.ts";
import type { Db } from "../../shared/db/client.ts";
import { canonInbox } from "../../shared/db/schema.ts";
import { loadLearningDocs, realOffersHaveRows } from "../../shared/learning-docs.ts";
import { REPO_DOCS_DIR } from "../../shared/config.ts";
import { createTestDb } from "../helpers/db.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());
beforeEach(async () => {
  await db.delete(canonInbox);
});

test("only pending items can be approved or rejected", async () => {
  await addCanonItems(db, null, [{ type: "lore", text: "Gratitude units do not expire." }], "divine-union");
  const [item] = await canonWithStatus(db, "pending");
  expect(await decideCanon(db, item?.id ?? 0, "approved")).toBe(true);
  expect(await decideCanon(db, item?.id ?? 0, "rejected")).toBe(false);
});

test("approved items are live in canon before they are merged", async () => {
  await addCanonItems(db, null, [{ type: "catchphrase", text: "Is anything, until it is." }], "divine-union");
  const [item] = await canonWithStatus(db, "pending");
  await decideCanon(db, item?.id ?? 0, "approved");
  const docs = await loadLearningDocs(db, REPO_DOCS_DIR, "divine-union");
  expect(docs.canon).toContain("## Approved from the canon inbox (not yet merged)\n\n- [catchphrase] Is anything, until it is.");
});

test("real offers count only once a real row exists", () => {
  const header = "| offer | what it actually is | price | link |\n|-------|---|---|---|\n";
  expect(realOffersHaveRows(`${header}| (Rye fills in) | | | |`)).toBe(false);
  expect(realOffersHaveRows(`${header}| Live show ticket | A seat at the taping | $25 | https://example.com |`)).toBe(true);
});

test("merge puts each item at the end of its section and drops placeholders", () => {
  const md = ["## Running bits", "", "- (empty; the story brain will propose from the first uploads)", "", "## Catchphrases", "", "- (empty)", "", "## Callbacks log", "", "Date | Bit | Where it was called back", "---- | --- | ------------------------", ""].join("\n");
  const out = mergeIntoCanon(
    md,
    [
      { type: "bit", text: "The aura tax." },
      { type: "catchphrase", text: "Per aura." },
      { type: "callback", text: "Aura tax, called back in the refund episode" },
    ],
    "2026-10-01",
  );
  expect(out).toBe(
    ["## Running bits", "", "- The aura tax.", "", "## Catchphrases", "", "- Per aura.", "", "## Callbacks log", "", "Date | Bit | Where it was called back", "---- | --- | ------------------------", "2026-10-01 | Aura tax, called back in the refund episode | ", ""].join("\n"),
  );
});
