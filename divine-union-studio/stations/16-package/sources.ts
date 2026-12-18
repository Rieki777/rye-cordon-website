// Where packaging's render source and cover renderer come from in the app
// (WP 1.6b): 1.5's renders table and its HyperFrames CLI, unless a test
// passes fakes (Deps.packageRenders, Deps.covers). The render station's own
// tools and inputs (Deps.renderTools, renderResolve, graphics) are reused,
// so packaging reads renders the way 1.5 wrote them.
import type { Ctx } from "../../app/context.ts";
import { MediaTools } from "../09-normalize/tools.ts";
import { defaultKits, fontFile, type RenderKits } from "../14-render/graphics/kit.ts";
import { HyperframesCli } from "../14-render/graphics/render.ts";
import { hyperframesCovers, type CoverFont } from "./cover.ts";
import { RendersTableSource } from "./renders.ts";
import type { CoverRenderer, PackageRenderSource } from "./render-source.ts";
import type { LaneId } from "../../shared/lanes.ts";

let tools: MediaTools | null = null;
let cli: HyperframesCli | null = null;
let kits: RenderKits | null = null;

export function packageRendersOf(ctx: Ctx): PackageRenderSource {
  const d = ctx.deps;
  return (
    d.packageRenders ??
    new RendersTableSource({ db: d.db, blobs: d.blobs, tools: d.renderTools ?? d.media ?? (tools ??= new MediaTools()), ...(d.renderResolve ? { resolve: d.renderResolve } : {}) })
  );
}

export function coversOf(ctx: Ctx): CoverRenderer {
  const d = ctx.deps;
  if (d.covers) return d.covers;
  const k = d.brandKits ?? (kits ??= defaultKits(d.config.docsDir));
  const fontsFor = async (lane: string): Promise<CoverFont[]> =>
    (await k.kitFor(lane as LaneId, null)).fonts.flatMap((f) => {
      const file = fontFile({ fonts: [f] }, f.id);
      return file ? [file] : [];
    });
  return hyperframesCovers(d.graphics ?? (cli ??= new HyperframesCli()), { fontsFor });
}
