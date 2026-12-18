// The canon inbox. Story-brain canon_updates and /canon land here; Rye
// approves them; approved items are live at read time until canon:merge
// folds them into docs/lanes/divine-union/canon.md.
import { and, asc, eq, inArray } from "drizzle-orm";
import type { Db } from "./db/client.ts";
import { CANON_TYPES, canonInbox } from "./db/schema.ts";
import type { LaneId } from "./lanes.ts";

export type CanonType = (typeof CANON_TYPES)[number];
export type CanonItem = typeof canonInbox.$inferSelect;

/** Canon belongs to one lane, and only that lane's runs read it. */
export async function addCanonItems(
  db: Db,
  sourceId: string | null,
  items: { type: CanonType; text: string }[],
  lane: LaneId,
): Promise<void> {
  if (items.length === 0) return;
  await db.insert(canonInbox).values(items.map((i) => ({ sourceId, lane, type: i.type, text: i.text })));
}

/** Drops a brief's still-pending items before its story brain runs again. */
export async function clearPendingFor(db: Db, sourceId: string): Promise<void> {
  await db.delete(canonInbox).where(and(eq(canonInbox.sourceId, sourceId), eq(canonInbox.status, "pending")));
}

/** Items with this status: in one lane, or in every lane (for /canon and canon:merge, which keep them apart by item.lane). */
export async function canonWithStatus(db: Db, status: CanonItem["status"], lane?: LaneId): Promise<CanonItem[]> {
  return db
    .select()
    .from(canonInbox)
    .where(and(eq(canonInbox.status, status), lane ? eq(canonInbox.lane, lane) : undefined))
    .orderBy(asc(canonInbox.id));
}

/** Only pending items can be approved or rejected. */
export async function decideCanon(db: Db, id: number, status: "approved" | "rejected"): Promise<boolean> {
  const [res] = await db
    .update(canonInbox)
    .set({ status })
    .where(and(eq(canonInbox.id, id), eq(canonInbox.status, "pending")));
  return res.affectedRows === 1;
}

export async function markMerged(db: Db, ids: number[]): Promise<void> {
  if (ids.length === 0) return;
  await db.update(canonInbox).set({ status: "merged" }).where(inArray(canonInbox.id, ids));
}

const SECTION_FOR: Record<CanonType, string> = {
  lore: "## Established lore",
  bit: "## Running bits",
  catchphrase: "## Catchphrases",
  callback: "## Callbacks log",
  character: "## Characters",
};

/** Appends each item to the end of its section in canon.md. */
export function mergeIntoCanon(canonMd: string, items: { type: CanonType; text: string }[], today: string): string {
  const lines = canonMd.split("\n");
  for (const item of items) {
    const entry = item.type === "callback" ? `${today} | ${item.text} | ` : `- ${item.text}`;
    const heading = lines.findIndex((l) => l.startsWith(SECTION_FOR[item.type]));
    if (heading === -1) {
      lines.push("", SECTION_FOR[item.type], "", entry, "");
      continue;
    }
    let end = lines.findIndex((l, i) => i > heading && l.startsWith("## "));
    if (end === -1) end = lines.length;
    // Placeholder bullets like "- (empty)" go once real entries arrive.
    const body = lines.slice(heading + 1, end).filter((l) => !/^- \(empty/.test(l));
    while (body.length && (body[0] ?? "").trim() === "") body.shift();
    while (body.length && (body.at(-1) ?? "").trim() === "") body.pop();
    lines.splice(heading + 1, end - heading - 1, "", ...body, entry, "");
  }
  return lines.join("\n");
}
