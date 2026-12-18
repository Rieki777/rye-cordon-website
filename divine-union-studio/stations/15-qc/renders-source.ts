// QC's view of 1.5's renders table (WP 1.8 at the 1.5 merge): the one place
// QC reads another station's rows, through the QcRenderSource interface.
// 1.5 offers no re-master yet, so loudness and A/V failures stay flags for
// Rye until it does.
import { and, eq } from "drizzle-orm";
import type { Conn } from "../../shared/db/client.ts";
import { renders } from "../../shared/db/schema.ts";
import type { Aspect, PlatformId } from "../../shared/platforms.ts";
import type { QcRender, QcRenderSource } from "./loop.ts";

type RenderRow = typeof renders.$inferSelect;

export const qcRenderOf = (r: RenderRow): QcRender => ({
  id: r.id,
  pieceId: r.pieceId,
  orderId: r.orderId,
  edlVersion: r.edlVersion,
  role: r.role,
  variantKey: r.variantKey,
  aspect: r.aspect as Aspect,
  hookId: r.hookId,
  lengthId: r.lengthId,
  platforms: r.platforms as PlatformId[],
  status: r.status,
  attempt: r.attempt,
  finalKey: r.finalKey,
  contactKey: r.contactKey,
  hookSheetKey: r.hookSheetKey,
  layoutKey: r.layoutKey,
  width: r.width,
  height: r.height,
  fps: r.fps,
  durationSec: r.durationSec,
});

/** The app's render source: 1.5's renders rows, read as they are now. */
export function rendersSource(db: Conn): QcRenderSource {
  return {
    rendersOf: async (pieceId, edlVersion) => (await db.select().from(renders).where(and(eq(renders.pieceId, pieceId), eq(renders.edlVersion, edlVersion)))).map(qcRenderOf),
    get: async (id) => {
      const [r] = await db.select().from(renders).where(eq(renders.id, id));
      return r ? qcRenderOf(r) : null;
    },
  };
}
