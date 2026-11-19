// What the review room (1.7) reads of packaging (WP 1.6b): the packages of a
// piece's current EDL version, and Rye's edits back to them.
//
//   packageSource(config)   the room's PackageSource (shared/review-source.ts): what
//                           RendersReviewSource (stations/14-render/review-source.ts)
//                           puts on each platform's render. app/main.ts passes it in.
//                           The seam carries everything packaging shows and edits.
//
// An edit goes in `edited` (fields stay what the run wrote), the package is
// linted again in full (the profile's limits, the lane's rules, the search
// phrase) and its zip is cleared. An edit to the title or the caption also
// sends the package back to draft with "cover: refreshing" and queues a
// cover job, so the cover never keeps the old words (WP 1.6b review). The
// route records the before and after with recordFeedback() (app/web/review.ts,
// stage package, target package:<id>) and refuses Divine Union's tells first.
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Config } from "../../shared/config.ts";
import type { Conn, Db } from "../../shared/db/client.ts";
import { packages } from "../../shared/db/schema.ts";
import { enqueue } from "../../shared/jobs.ts";
import { effectiveFields, getPackage, packagesOf, roomFields, type PackageRow } from "../../shared/packages.ts";
import { relint, type PackageEdit, type PackageMaterials, type PackageSource } from "../../shared/review-source.ts";
import { LINT_ENTRY_PREFIXES } from "./lint.ts";
import { relintRow } from "./station.ts";
import { coverJobKey } from "./steps.ts";

/** The lint entry a package carries while its cover is redrawn for new words. */
export const COVER_REFRESHING = "cover: refreshing for the edited words";
/** The fields a cover draws: an edit to either redraws it. */
const COVER_FIELDS = ["title", "description"];

/** A package as the room's seam gives it: text fields only, never the declarations. */
export const packageMaterials = (row: PackageRow): PackageMaterials => ({ platform: row.platform, packageId: row.id, fields: roomFields(row.platform, effectiveFields(row)), lint: [...row.lint] });

/** A cover job's key after an edit: one per piece, version and what the edits say now. */
export const refreshKey = (row: Pick<PackageRow, "pieceId" | "version">, edited: Record<string, string>): string =>
  `${coverJobKey(row.pieceId, row.version)}:${createHash("sha256").update(JSON.stringify(edited)).digest("hex").slice(0, 12)}`;

export function packageSource(config: Pick<Config, "docsDir" | "kayfabe">): PackageSource {
  return {
    packagesOf: async (conn, piece) => (await packagesOf(conn, piece.id, piece.edlVersion)).map(packageMaterials),
    async editPackage(conn: Conn, packageId, fields, opts): Promise<PackageEdit | null> {
      const row = await getPackage(conn, packageId);
      if (!row) return null;
      const shown = roomFields(row.platform, effectiveFields(row));
      const before: Record<string, string> = {};
      const after: Record<string, string> = {};
      const edited = { ...(row.edited ?? {}) };
      for (const [k, v] of Object.entries(fields)) {
        if (!(k in shown) || shown[k] === v) continue;
        before[k] = shown[k] ?? "";
        after[k] = v;
        edited[k] = v;
      }
      if (Object.keys(after).length === 0) return { pieceId: row.pieceId, platform: row.platform, before, after };
      // The full lint again, replacing the text lint and the room's flags; render and cover notes stay.
      const prefixes = [...new Set([...LINT_ENTRY_PREFIXES, ...(opts?.lint?.prefixes ?? [])])];
      let lint = relint(row.lint, { prefixes, entries: await relintRow({ config }, { ...row, edited }) });
      const redraw = Object.keys(after).some((k) => COVER_FIELDS.includes(k));
      if (redraw) lint = [...lint.filter((l) => !l.startsWith("cover:")), COVER_REFRESHING];
      await conn
        .update(packages)
        .set({ edited, lint, zipKey: null, ...(redraw && row.status === "ready" ? { status: "draft" as const } : {}) })
        .where(eq(packages.id, row.id));
      if (redraw) await enqueue(conn as Db, { kind: "cover", subject: row.pieceId, idempotencyKey: refreshKey(row, edited), laneId: row.lane, payload: { edl_version: row.version, refresh: row.id } });
      return { pieceId: row.pieceId, platform: row.platform, before, after };
    },
  };
}
