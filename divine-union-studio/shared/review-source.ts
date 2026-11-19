// What the review room shows about a piece that other stations make (M1 1.7):
// the seam between the room and 1.3, 1.5, 1.6b and 1.8, none of which are
// merged yet. docs/plans/wp-1.7-review.md section 0.
//
//   1.5  the master proxy, poster, sprite and its WebVTT, captions, hook variants, the timeline
//   1.6b each platform's package and variant
//   1.8  technical QC and the critic
//   1.3  enhanced windows (before and after) and taste items
//   1.5  where the plan's fills (order/1 piece.fills, plan 2b) fall on the master
//
// Production runs noMaterials until those land: the room shows the piece and
// says nothing is rendered yet. Tests and `pnpm review:dev` run the fixture.
// Wiring real renders is one class over those stations' exported functions
// and one line in app/build.ts; the room's code doesn't change.
//
// Every key here is an R2 key the server signs; the browser never sees a key
// without a session, and never a public URL.
import type { Conn } from "./db/client.ts";
import type { pieces } from "./db/schema.ts";
import type { Segment } from "./review-notes.ts";

export type PieceRow = typeof pieces.$inferSelect;

/** One render as the room plays it: a CFR proxy with a keyframe a second (1.5). */
export type Media = {
  renderId: string;
  proxyKey: string;
  posterKey: string | null;
  /** The scrub sprite and its WebVTT thumbnail track. */
  spriteKey: string | null;
  spriteVttKey: string | null;
  /** Captions as WebVTT, when they aren't burned in. */
  captionsKey: string | null;
  fps: number;
  frames: number;
  /** The first frame's presentation time in seconds (some encoders don't start at 0). */
  startTime: number;
  width: number;
  height: number;
};

export type HookVariant = { id: string; label: string; media: Media };

export type PlatformPackage = {
  platform: string;
  label: string;
  /** Null when the packaging station hasn't made one. */
  packageId: string | null;
  /** title, description, hashtags, first_comment, ...: whatever the platform takes. */
  fields: Record<string, string>;
  /** The platform's variant, when it differs from the master. */
  media: Media | null;
  /** Lint the package failed, if any. */
  lint: string[];
};

export type EnhanceWindow = {
  id: string;
  kind: "voice" | "picture";
  label: string;
  before: Media;
  after: Media;
  /** Rye's pick, or null for the default (enhanced). */
  choice: "enhanced" | "original" | null;
  /** A taste item (a change Rye might not want), shown as a toggle. */
  tasteItem: boolean;
};

/**
 * Where a planned fill's anchor words fall on the master, by fill id ("f1" is
 * the piece's first fill in order/1's piece.fills). The fills themselves come
 * from the piece's spec (shared/piece-fills.ts); placing their words on frames
 * is the render's (1.5's timeline). A fill missing here is shown unplaced.
 */
export type FillFrames = Record<string, { startFrame: number; endFrame: number }>;

export type Materials = {
  edlVersion: number;
  /** The EDL versions there are, oldest first (the version switcher). */
  versions: number[];
  title: string;
  master: Media | null;
  hooks: HookVariant[];
  platforms: PlatformPackage[];
  /** Null: QC hasn't run (or isn't built). */
  qc: { passed: boolean; flags: string[] } | null;
  critic: { passed: boolean; score: number | null; notes: string[] } | null;
  kayfabe: string[];
  taste: string[];
  windows: EnhanceWindow[];
  segments: Segment[] | null;
  fillFrames: FillFrames;
  /** What the piece has cost so far. */
  spendUsd: number;
  /** The master's contact sheet and hook sheet (what the critic saw), when rendered. */
  sheets?: { contactKey: string | null; hookSheetKey: string | null } | null;
  /** What the room says in place of media: Check's errors on a fallback edit, a render still running or failed. */
  notices?: string[];
};

/** One platform's package as the packaging station (1.6b) gives it to the room. */
export type PackageMaterials = Pick<PlatformPackage, "platform" | "packageId" | "fields" | "lint">;

/**
 * The seam for 1.6b: the packages of a piece's current EDL version, and their
 * edits. The renders source (stations/14-render/review-source.ts) puts each
 * on its platform's render; without one a platform shows its media and no fields.
 */
export interface PackageSource {
  packagesOf(conn: Conn, piece: PieceRow): Promise<PackageMaterials[]>;
  editPackage: ReviewSource["editPackage"];
}

/** The room's own lint on a package: entries starting with one of these prefixes are replaced by entries. */
export type PackageLintUpdate = { prefixes: readonly string[]; entries: readonly string[] };

/** A package's lint after the room's re-lint: its other entries kept, the room's replaced. */
export function relint(lint: readonly string[], update: PackageLintUpdate): string[] {
  return [...lint.filter((l) => !update.prefixes.some((p) => l.startsWith(p))), ...update.entries];
}

export type PackageEdit = { pieceId: string; platform: string; before: Record<string, string>; after: Record<string, string> };
export type WindowChoice = { pieceId: string; kind: "voice" | "picture"; before: "enhanced" | "original" | null };

export interface ReviewSource {
  materials(conn: Conn, piece: PieceRow): Promise<Materials>;
  /**
   * Changes a package's fields; null when there is no such package. Returns
   * the fields before and after. lint: the room's re-lint of the edited
   * package (Divine Union's price flags), which replaces its earlier ones.
   */
  editPackage(conn: Conn, packageId: string, fields: Record<string, string>, opts?: { lint?: PackageLintUpdate }): Promise<PackageEdit | null>;
  /** Original or enhanced for one window; null when there is no such window. */
  chooseWindow(conn: Conn, windowId: string, choice: "enhanced" | "original"): Promise<WindowChoice | null>;
}

export function emptyMaterials(piece: PieceRow): Materials {
  return {
    edlVersion: piece.edlVersion,
    versions: piece.edlVersion > 0 ? Array.from({ length: piece.edlVersion }, (_, i) => i + 1) : [],
    title: `Piece ${piece.id}`,
    master: null,
    hooks: [],
    platforms: [],
    qc: null,
    critic: null,
    kayfabe: [],
    taste: [],
    windows: [],
    segments: null,
    fillFrames: {},
    spendUsd: 0,
  };
}

/** Before 1.5, 1.6b and 1.8: nothing rendered, nothing to edit. */
export const noMaterials: ReviewSource = {
  materials: async (_conn, piece) => emptyMaterials(piece),
  editPackage: async () => null,
  chooseWindow: async () => null,
};

/** Every render id a piece's materials name, with the platform it is for. */
export function rendersOf(m: Materials): Map<string, { media: Media; platform: string | null }> {
  const out = new Map<string, { media: Media; platform: string | null }>();
  if (m.master) out.set(m.master.renderId, { media: m.master, platform: null });
  for (const h of m.hooks) out.set(h.media.renderId, { media: h.media, platform: null });
  for (const p of m.platforms) if (p.media) out.set(p.media.renderId, { media: p.media, platform: p.platform });
  for (const w of m.windows) {
    out.set(w.before.renderId, { media: w.before, platform: null });
    out.set(w.after.renderId, { media: w.after, platform: null });
  }
  return out;
}

/** Fixture materials for tests and pnpm review:dev, held in memory. Not transactional: a rolled-back batch doesn't undo an edit here. */
export class FixtureReviewSource implements ReviewSource {
  private readonly byPiece = new Map<string, Omit<Materials, "edlVersion" | "versions">>();
  readonly edits: { packageId: string; fields: Record<string, string> }[] = [];

  set(pieceId: string, m: Omit<Materials, "edlVersion" | "versions">): void {
    this.byPiece.set(pieceId, structuredClone(m));
  }

  get(pieceId: string): Omit<Materials, "edlVersion" | "versions"> | undefined {
    return this.byPiece.get(pieceId);
  }

  async materials(_conn: Conn, piece: PieceRow): Promise<Materials> {
    const m = this.byPiece.get(piece.id);
    const base = emptyMaterials(piece);
    if (!m) return base;
    // A new EDL version is a new render: the ids say which version they are.
    const v = (media: Media): Media => (piece.edlVersion > 1 ? { ...media, renderId: `${media.renderId}-v${piece.edlVersion}` } : media);
    return {
      ...structuredClone(m),
      edlVersion: base.edlVersion,
      versions: base.versions,
      master: m.master ? v(m.master) : null,
      hooks: m.hooks.map((h) => ({ ...h, media: v(h.media) })),
      platforms: m.platforms.map((p) => ({ ...p, fields: { ...p.fields }, media: p.media ? v(p.media) : null })),
    };
  }

  async editPackage(_conn: Conn, packageId: string, fields: Record<string, string>, opts: { lint?: PackageLintUpdate } = {}): Promise<PackageEdit | null> {
    for (const [pieceId, m] of this.byPiece) {
      const p = m.platforms.find((x) => x.packageId === packageId);
      if (!p) continue;
      const before: Record<string, string> = {};
      const after: Record<string, string> = {};
      for (const [k, value] of Object.entries(fields)) {
        if (p.fields[k] === value) continue;
        before[k] = p.fields[k] ?? "";
        after[k] = value;
        p.fields[k] = value;
      }
      if (opts.lint) p.lint = relint(p.lint, opts.lint);
      this.edits.push({ packageId, fields });
      return { pieceId, platform: p.platform, before, after };
    }
    return null;
  }

  async chooseWindow(_conn: Conn, windowId: string, choice: "enhanced" | "original"): Promise<WindowChoice | null> {
    for (const [pieceId, m] of this.byPiece) {
      const w = m.windows.find((x) => x.id === windowId);
      if (!w) continue;
      const before = w.choice;
      w.choice = choice;
      return { pieceId, kind: w.kind, before };
    }
    return null;
  }
}
