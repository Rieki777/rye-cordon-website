// The order sheet on the web (QA M6): /order/14 shows the plan's pieces,
// the estimate and the questions, and takes Approve, Edit (with a note) and
// Kill. Every decision goes through decideGate on the order's G0 gate, the
// same one the Telegram card's buttons decide (shared/order-gate.ts has the
// effects); the page passes the gate and plan versions it showed, so a
// stale page changes nothing. Behind Rye's session, like /review.
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getJson, type BlobStore } from "../../shared/blob.ts";
import { DEFAULT_STUDIO_TZ, type Config } from "../../shared/config.ts";
import type { Db } from "../../shared/db/client.ts";
import { orders } from "../../shared/db/schema.ts";
import { decideGate, latestGate } from "../../shared/gates.ts";
import { laneLabel, laneOf } from "../../shared/lanes.ts";
import type { Messenger } from "../../shared/messenger.ts";
import { orderJsonKey, pieceCount, type OrderV1 } from "../../shared/order-contract.ts";
import { MAX_NOTE_CHARS } from "../../shared/review-notes.ts";
import { PLATFORM_SHORT, lengthText, notYetLine, summaryLine } from "../../stations/10-plan/card.ts";
import { loadPlan } from "../../stations/10-plan/plan.ts";
import { HttpError, readJson, sendJson, type Route } from "../http.ts";
import { OWNER, guarded, type AuthDeps } from "./auth.ts";

export type OrderSheetDeps = { db: Db; blobs: BlobStore; messenger: Messenger; auth: AuthDeps; config: Partial<Pick<Config, "timezone">> };

const Decide = z
  .object({
    decision: z.enum(["approve", "edit", "kill"]),
    gateVersion: z.number().int().min(0),
    planVersion: z.number().int().min(1),
    note: z.string().max(MAX_NOTE_CHARS).nullish(),
  })
  .strict();

async function orderBySeq(db: Db, raw: string | undefined) {
  const seq = Number(raw);
  const [row] = Number.isInteger(seq) && seq > 0 ? await db.select().from(orders).where(eq(orders.seq, seq)) : [];
  if (!row) throw new HttpError(404, "no_order", `There's no order ${raw}.`);
  return row;
}

export function orderSheetRoutes(deps: OrderSheetDeps): Route[] {
  const { db } = deps;
  const tz = deps.config.timezone ?? DEFAULT_STUDIO_TZ;
  const now = () => (deps.auth.now ?? (() => new Date()))();
  return [
    guarded(deps.auth, "GET", "/api/order-sheet/:seq", async (_req, res, ctx) => {
      const order = await orderBySeq(db, ctx.params.seq);
      const plan = order.planVersion > 0 ? await loadPlan(db, deps.blobs, order.id, order.planVersion) : null;
      const gate = await latestGate(db, order.id);
      const sheet = (await getJson(deps.blobs, orderJsonKey(order.id)).catch(() => null)) as Pick<OrderV1, "sources"> | null;
      sendJson(res, 200, {
        ok: true,
        order: { id: order.id, seq: order.seq, lane: order.lane, laneLabel: laneOf(order.lane).label, status: order.status },
        plan,
        gate: gate && gate.kind === "order_plan" ? { id: gate.id, version: gate.version, status: gate.status } : null,
        summary: plan ? { pieces: pieceCount(plan), line: summaryLine(plan, now(), tz) } : null,
        notYet: plan ? notYetLine(plan) : null,
        videos: Object.fromEntries((sheet?.sources ?? []).map((s) => [s.source_id, s.n])),
        // What the page prints, so it needs no copy of the Studio's tables.
        labels: {
          platforms: PLATFORM_SHORT,
          lengths: Object.fromEntries((plan?.pieces ?? []).map((p) => [p.n, lengthText(p.length_sec)])),
          groups: Object.fromEntries([...(plan?.pieces ?? []), ...(plan?.shoot_list ?? [])].map((p) => [`${p.lane}|${p.series ?? ""}`, laneLabel({ lane: p.lane, series: p.series })])),
        },
      });
    }),

    guarded(deps.auth, "POST", "/api/order-sheet/:seq/decide", async (req, res, ctx) => {
      const parsed = Decide.safeParse(await readJson(req));
      if (!parsed.success) throw new HttpError(400, "bad_request", parsed.error.issues.map((i) => i.message).join("; "));
      const body = parsed.data;
      const order = await orderBySeq(db, ctx.params.seq);
      const note = body.note?.trim() || null;
      if (body.decision === "edit" && !note) throw new HttpError(400, "no_note", "Say what should change, then tap Send edit.");
      const gate = await latestGate(db, order.id);
      const stale = () => new HttpError(409, "stale", `Order ${order.seq}'s plan was already decided, or a newer plan replaced it. Reload the page.`);
      if (!gate || gate.kind !== "order_plan" || order.planVersion !== body.planVersion) throw stale();
      const plan = await loadPlan(db, deps.blobs, order.id, order.planVersion);
      const decision = body.decision === "edit" ? "redo" : body.decision;
      const result = await decideGate(db, gate.id, decision, note, OWNER, "web", body.gateVersion, { plan, now: now() });
      if (!result.ok) throw stale();
      const told =
        body.decision === "approve"
          ? `Order ${order.seq} approved: ${plan.mode === "director" ? "film the parts, then drop the footage." : `${pieceCount(plan)} pieces in the making.`}`
          : body.decision === "edit"
            ? `Replanning order ${order.seq} with your note.`
            : `Killed order ${order.seq}.`;
      await deps.messenger.send(told).catch((err) => console.error(`Couldn't tell Rye about order ${order.seq}:`, err));
      const [after] = await db.select({ status: orders.status }).from(orders).where(eq(orders.id, order.id));
      sendJson(res, 200, { ok: true, status: after?.status ?? order.status });
    }),
  ];
}
