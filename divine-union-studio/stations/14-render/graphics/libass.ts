// The libass fallback (WP 1.5): when the HyperFrames job fails, dies or
// times out, the variant still renders, with calm captions burned by libass
// and no beats (graphics: libass_fallback). The cues are the same layout
// items the overlay would have drawn, in the same caption box inside the
// safe zone, in the kit's caption font from the vendored fonts folder.
import type { RenderKit } from "./kit.ts";
import type { GraphicsLayout } from "./vars.ts";

/** "#F4EDE1" to ASS's &H00BBGGRR. */
export function assColor(hex: string, alpha = 0): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex) ?? ["", "ff", "ff", "ff"];
  const a = alpha.toString(16).padStart(2, "0");
  return `&H${a}${m[3]}${m[2]}${m[1]}`.toUpperCase();
}

/** h:mm:ss.cc, on centiseconds. */
export function assTime(sec: number): string {
  const cs = Math.max(0, Math.round(sec * 100));
  const h = Math.floor(cs / 360_000);
  const m = Math.floor((cs % 360_000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
}

/** The light text color and the dark outline the kit uses over picture. */
function colorsOf(kit: Pick<RenderKit, "colors">): { text: string; outline: string } {
  const c = kit.colors;
  return { text: c.ivory ?? c.paper ?? c.kraft ?? "#FFFFFF", outline: c.ink ?? "#000000" };
}

/** HTML from vars.ts (escaped, <em>) to ASS text: italic tags, braces and backslashes made harmless. */
function assText(html: string): string {
  return html
    .replace(/[{}\\]/g, "")
    .replace(/<em>/g, "{\\i1}")
    .replace(/<\/em>/g, "{\\i0}")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
}

/** The ASS file for a variant's captions, or null when it has none. */
export function buildFallbackAss(layout: GraphicsLayout, kit: Pick<RenderKit, "fonts" | "colors" | "captions">): string | null {
  const cues = layout.items.filter((i) => i.kind === "caption");
  if (!cues.length) return null;
  const font = kit.fonts.find((f) => f.id === kit.captions.font)?.family ?? "Inter";
  const { text, outline } = colorsOf(kit);
  const box = cues[0]!.box;
  const px = Math.min(...cues.map((c) => c.px));
  const marginL = box.x;
  const marginR = layout.width - (box.x + box.w);
  const marginV = layout.height - (box.y + box.h);
  const calm = kit.captions.style === "calm";
  const lines = cues.map((c) => {
    const fade = calm && c.enter > 0 ? `{\\fad(${Math.round(c.enter * 1000)},${Math.round(c.exit * 1000)})}` : "";
    return `Dialogue: 0,${assTime(c.start)},${assTime(c.end)},Cap,,0,0,0,,${fade}${assText(c.html)}`;
  });
  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${layout.width}`,
    `PlayResY: ${layout.height}`,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "YCbCr Matrix: TV.709",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Cap,${font},${px},${assColor(text)},${assColor(text)},${assColor(outline, 0x40)},${assColor(outline, 0x90)},0,0,0,0,100,100,0,0,1,2,1,2,${marginL},${marginR},${marginV},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...lines,
    "",
  ].join("\n");
}
