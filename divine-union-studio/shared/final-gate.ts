// A hand-finished final's gate (the Resolve room, stations/18-resolve/final.ts):
// kind fine_cut, subject the final's renders row. A #final video goes on its
// piece's packages (ready, not approved) and its card asks Rye:
//
//   approve  Approve final: those packages are approved again, now playing the
//            hand-finished file; the post today list and its zip use it
//   kill     Keep Studio cut: the packages go back to the Studio's render,
//            approved as they were, and the final's row is set aside (failed,
//            with why), so nothing picks it up again
//
// Nothing approves a final by itself: every one needs Rye's tap, so a
// long-form final always has his Approve on that specific cut (CLAUDE.md
// rule 3). His call is a feedback_events row (target render:<id>, stage
// edit): a bare tap is kept as a record, a note goes to the lessons run.
import { and, eq, inArray } from "drizzle-orm";
import type { Tx } from "./db/client.ts";
import { packages, renders } from "./db/schema.ts";
import { recordFeedback, targetRef } from "./feedback-events.ts";
import { GateNotAllowed } from "./gate-errors.ts";
import type { Effects, GateRow, Who } from "./gates.ts";
import { laneOf } from "./lanes.ts";
import { resolvePlatform } from "./platforms.ts";

/** The flag a hand-finished final's renders row carries, so lessons and numbers can tell it from the Studio's renders. */
export const HAND_FINISHED = "hand_finished";
/** A final's row after Rye kept the Studio cut. */
export const KEPT_STUDIO_CUT = "Rye kept the Studio cut, so this hand-finished final isn't used.";

type RenderRow = typeof renders.$inferSelect;
type PackageRow = typeof packages.$inferSelect;

export const isHandFinished = (r: Pick<RenderRow, "flags">): boolean => (r.flags ?? []).includes(HAND_FINISHED);

/**
 * The Studio's own render that serves a platform: done, with a file, not hand
 * finished, its own variant first, else any that serves it (packaging's
 * renderFor), the newest attempt first.
 */
export function studioRenderFor(rows: readonly RenderRow[], platform: string): RenderRow | null {
  const id = resolvePlatform(platform) ?? platform;
  const ok = rows
    .filter((r) => r.status === "done" && r.finalKey && !isHandFinished(r) && (r.platforms ?? []).some((p) => (resolvePlatform(p) ?? p) === id))
    .sort((a, b) => b.attempt - a.attempt || b.createdAt.getTime() - a.createdAt.getTime());
  return ok.find((r) => r.role === "variant") ?? ok[0] ?? null;
}

async function finalOf(tx: Tx, gate: GateRow): Promise<{ render: RenderRow; rows: PackageRow[] }> {
  const [render] = await tx.select().from(renders).where(eq(renders.id, gate.subjectRef)).for("update");
  if (!render || !isHandFinished(render)) throw new Error(`final gate ${gate.id} has no hand-finished render`);
  const rows = await tx
    .select()
    .from(packages)
    .where(and(eq(packages.pieceId, render.pieceId), eq(packages.version, render.edlVersion), eq(packages.renderId, render.id)));
  if (rows.length === 0) throw new GateNotAllowed("a newer final or a new cut has taken this one's place");
  return { render, rows };
}

async function remember(tx: Tx, gate: GateRow, render: RenderRow, rows: readonly PackageRow[], text: string, note: string | null, who: Who): Promise<void> {
  await recordFeedback(
    tx,
    {
      lane: laneOf(gate.laneId).id,
      kind: "taste",
      stage: "edit",
      platform: rows.length === 1 ? resolvePlatform(rows[0]!.platform) : null,
      target: targetRef("render", render.id),
      text: note ? `${text} Rye's note: ${note}` : text,
      by: who.by,
      via: who.via,
      // A bare tap is a record (numbers and metrics count it); his words are for the lessons run.
      record: note === null,
    },
    who.now,
  );
}

export const finalEffects: Effects = {
  ownsFeedback: true,
  decide: async (tx, gate, decision, note, _opts, who) => {
    if (decision !== "approve" && decision !== "kill") throw new GateNotAllowed("a final's card takes Approve final or Keep Studio cut");
    const { render, rows } = await finalOf(tx, gate);
    const ids = rows.map((r) => r.id);
    if (decision === "approve") {
      await tx.update(packages).set({ status: "approved", zipKey: null }).where(inArray(packages.id, ids));
      await remember(tx, gate, render, rows, "Rye approved a hand-finished final (finished by hand in DaVinci Resolve) in place of the Studio's cut.", note, who);
      return null;
    }
    const all = await tx.select().from(renders).where(and(eq(renders.pieceId, render.pieceId), eq(renders.edlVersion, render.edlVersion)));
    for (const row of rows) {
      const studio = studioRenderFor(all, row.platform);
      if (!studio) throw new GateNotAllowed(`the Studio's cut for ${row.platform} is gone`);
      await tx.update(packages).set({ renderId: studio.id, status: "approved", zipKey: null }).where(eq(packages.id, row.id));
    }
    await tx.update(renders).set({ status: "failed", error: KEPT_STUDIO_CUT }).where(eq(renders.id, render.id));
    await remember(tx, gate, render, rows, "Rye kept the Studio's cut over a hand-finished final (DaVinci Resolve).", note, who);
    return null;
  },
  addNote: async (tx, gate, decision, note, _opts, who) => {
    const [render] = await tx.select().from(renders).where(eq(renders.id, gate.subjectRef));
    if (!render) return null;
    await remember(tx, gate, render, [], decision === "approve" ? "On the hand-finished final he approved:" : "On the hand-finished final he set aside:", note, who);
    return null;
  },
};
