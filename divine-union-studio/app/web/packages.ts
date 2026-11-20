// The package zip on demand (M1 1.6b): POST /api/packages/:id/zip. A zip
// already made comes back as a presigned link (4 hours, as the room's
// media); otherwise a package_zip job is queued (render role) and the page
// asks again. Behind the same session as the review room.
//
// Only a finished package of the piece's current version is zipped (409
// otherwise): ready or approved, its cover not being redrawn. The job is
// keyed on what the package says now (packageStamp), so an edit after a zip
// queues a new one (WP 1.6b review).
import type { BlobStore } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { enqueue } from "../../shared/jobs.ts";
import { getPackage } from "../../shared/packages.ts";
import { getPiece } from "../../shared/pieces.ts";
import { packageStamp, zipRefusal } from "../../stations/16-package/station.ts";
import { zipJob } from "../../stations/16-package/steps.ts";
import { HttpError, sendJson, type Route } from "../http.ts";
import { guarded, type AuthDeps } from "./auth.ts";
import { MEDIA_TTL_SECONDS } from "./review.ts";

export type PackageRouteDeps = { db: Db; blobs: BlobStore; auth: AuthDeps };

/** Why a package can't be zipped yet, as Rye reads it. */
function notReady(row: { status: string }, refused: string): string {
  if (row.status === "draft") return "the package is still being written";
  if (row.status === "excluded") return "this platform was turned off";
  return refused;
}

export function packageRoutes(deps: PackageRouteDeps): Route[] {
  return [
    guarded(deps.auth, "POST", "/api/packages/:id/zip", async (_req, res, ctx) => {
      const row = await getPackage(deps.db, ctx.params.id ?? "");
      if (!row) throw new HttpError(404, "no_package", "These files are gone. Reload the room.");
      const piece = await getPiece(deps.db, row.pieceId);
      if (!piece || piece.edlVersion !== row.version) throw new HttpError(409, "old_version", "These files are for an older version of the piece. Reload the room for the new one.");
      const refused = zipRefusal(row);
      if (refused) throw new HttpError(409, "not_ready", `The files aren't ready yet: ${notReady(row, refused)}. Try again in a minute.`);
      // Saved, not previewed, on iOS; the name carries no lane, so nothing in it points anywhere.
      const downloadAs = `studio-piece-${piece.n}-${row.platform}.zip`;
      if (row.zipKey) return sendJson(res, 200, { ok: true, url: await deps.blobs.presignGet(row.zipKey, MEDIA_TTL_SECONDS, { downloadAs }) });
      await enqueue(deps.db, zipJob(row.id, row.lane, packageStamp(row)));
      sendJson(res, 202, { ok: true, queued: true });
    }),
  ];
}
