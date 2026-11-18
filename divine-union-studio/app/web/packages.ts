// The package zip on demand (M1 1.6b): POST /api/packages/:id/zip. A zip
// already made comes back as a presigned link (4 hours, as the room's
// media); otherwise a package_zip job is queued (render role) and the page
// asks again. Behind the same session as the review room.
import { createHash } from "node:crypto";
import type { BlobStore } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { enqueue } from "../../shared/jobs.ts";
import { getPackage } from "../../shared/packages.ts";
import { zipJob } from "../../stations/16-package/steps.ts";
import { HttpError, sendJson, type Route } from "../http.ts";
import { guarded, type AuthDeps } from "./auth.ts";
import { MEDIA_TTL_SECONDS } from "./review.ts";

export type PackageRouteDeps = { db: Db; blobs: BlobStore; auth: AuthDeps };

export function packageRoutes(deps: PackageRouteDeps): Route[] {
  return [
    guarded(deps.auth, "POST", "/api/packages/:id/zip", async (_req, res, ctx) => {
      const row = await getPackage(deps.db, ctx.params.id ?? "");
      if (!row) throw new HttpError(404, "no_package", "No such package");
      if (row.zipKey) return sendJson(res, 200, { ok: true, url: await deps.blobs.presignGet(row.zipKey, MEDIA_TTL_SECONDS) });
      const stamp = createHash("sha256").update(JSON.stringify(row.edited ?? {})).digest("hex").slice(0, 12);
      await enqueue(deps.db, zipJob(row.id, row.lane, stamp));
      sendJson(res, 202, { ok: true, queued: true });
    }),
  ];
}
