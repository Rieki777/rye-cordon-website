// What the review room (1.7) reads of packaging (WP 1.6b): each platform's
// package from the packages table, as Materials.platforms, and package
// edits written back to it. withPackages() wraps any ReviewSource (1.8's
// withQc, 1.5's renders), so its media stay and the packages come from here.
//
// An edit goes in `edited` (fields stay what the run wrote), the package is
// linted again in full (the profile's limits, the lane's rules, the search
// phrase), its zip is cleared, and the route records the before and after
// with recordFeedback() (app/web/review.ts, stage package, target
// package:<id>). The room refuses Divine Union's tells before it gets here.
import { eq } from "drizzle-orm";
import type { Config } from "../../shared/config.ts";
import type { Conn } from "../../shared/db/client.ts";
import { packages } from "../../shared/db/schema.ts";
import { effectiveFields, getPackage, packagesOf, roomFields, type PackageRow } from "../../shared/packages.ts";
import { platformLabel, resolvePlatform } from "../../shared/platforms.ts";
import { relint, type PackageEdit, type PlatformPackage, type ReviewSource } from "../../shared/review-source.ts";
import { LINT_ENTRY_PREFIXES } from "./lint.ts";
import { relintRow } from "./station.ts";

/** A package as the room shows it, with the wrapped source's media for its platform when it has one. */
export function platformPackage(row: PackageRow, base: readonly PlatformPackage[]): PlatformPackage {
  const media = base.find((b) => resolvePlatform(b.platform) === row.platform)?.media ?? null;
  return { platform: row.platform, label: platformLabel(row.platform), packageId: row.id, fields: roomFields(row.platform, effectiveFields(row)), media, lint: [...row.lint] };
}

export function withPackages(source: ReviewSource, config: Pick<Config, "docsDir" | "kayfabe">): ReviewSource {
  return {
    async materials(conn, piece) {
      const m = await source.materials(conn, piece);
      const rows = await packagesOf(conn, piece.id, piece.edlVersion);
      if (rows.length === 0) return m;
      const mine = new Set(rows.map((r) => r.platform));
      const others = m.platforms.filter((p) => !mine.has(resolvePlatform(p.platform) ?? p.platform));
      return { ...m, platforms: [...rows.map((r) => platformPackage(r, m.platforms)), ...others] };
    },
    async editPackage(conn: Conn, packageId, fields, opts): Promise<PackageEdit | null> {
      const row = await getPackage(conn, packageId);
      if (!row) return source.editPackage(conn, packageId, fields, opts);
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
      const next = { ...row, edited };
      // The full lint again, replacing the text lint and the room's flags; render and cover notes stay.
      const prefixes = [...new Set([...LINT_ENTRY_PREFIXES, ...(opts?.lint?.prefixes ?? [])])];
      const lint = relint(row.lint, { prefixes, entries: await relintRow({ config }, next) });
      await conn.update(packages).set({ edited, lint, zipKey: null }).where(eq(packages.id, row.id));
      return { pieceId: row.pieceId, platform: row.platform, before, after };
    },
    chooseWindow: (conn, id, choice) => source.chooseWindow(conn, id, choice),
  };
}
