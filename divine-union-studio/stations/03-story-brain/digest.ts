// Continuity for the story brain: a few lines per earlier brief instead of
// the full JSON, which would cost tens of thousands of tokens per run.
import { and, desc, eq, ne } from "drizzle-orm";
import { Brief } from "../../shared/contract.ts";
import type { Db } from "../../shared/db/client.ts";
import { briefs } from "../../shared/db/schema.ts";
import type { LaneId } from "../../shared/lanes.ts";

export function digestLine(brief: Brief, date: Date): string {
  const hooks = brief.clips.map((c) => JSON.stringify(c.hook_line)).join(" | ") || "none";
  const canon = brief.canon_updates.map((c) => c.text).join(" / ") || "none";
  const gaps = brief.shoot_gaps.map((g) => `${g.arc}: ${g.need}`).join(" / ") || "none";
  const arcs = brief.arcs_touched.join(", ") || "none";
  return `- ${date.toISOString().slice(0, 10)} ${brief.source_id}: arcs [${arcs}]; hooks: ${hooks}; canon: ${canon}; open gaps: ${gaps}`;
}

/** The lane's last briefs only: another lane's briefs never reach this lane's prompt. */
export async function continuityDigest(db: Db, excludeSourceId: string, lane: LaneId, limit = 20): Promise<string> {
  const rows = await db
    .select({ brief: briefs.brief, createdAt: briefs.createdAt })
    .from(briefs)
    .where(and(eq(briefs.lane, lane), ne(briefs.sourceId, excludeSourceId)))
    .orderBy(desc(briefs.createdAt))
    .limit(limit);
  if (rows.length === 0) return "(no earlier briefs)";
  return rows
    .map((row) => {
      const parsed = Brief.safeParse(row.brief);
      return parsed.success ? digestLine(parsed.data, row.createdAt) : "- (an earlier brief failed validation on read)";
    })
    .join("\n");
}
