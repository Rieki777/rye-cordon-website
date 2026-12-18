// The libass fallback (WP 1.5): when the HyperFrames job fails, dies or
// times out, the variant still renders, its text burned by libass
// (graphics: libass_fallback): calm captions, and every beat's text held
// still, the disclosure line above all (never dropped). The items are the same
// layout items the overlay would have drawn, in the same boxes inside the safe
// zone, in the kit's fonts from the vendored fonts folder. Motion and the
// signature mark are what the fallback loses.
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

/** The card background color: the kit's light paper. */
const cardColorOf = (kit: Pick<RenderKit, "colors">): string => kit.colors.ivory ?? kit.colors.paper ?? kit.colors.kraft ?? "#F4EDE1";

/**
 * The ASS file for a variant with no HyperFrames layer, or null when it has
 * no text. Captions in their box (on top, layer 9); and every other text item
 * too, still, each in its own box: disclosure lines (never silently dropped),
 * hook and title text, the on-screen text, the ending, lower thirds, and the
 * end and chapter cards on an opaque card of the kit's paper. Only the
 * signature mark, which has no text, is left out.
 */
export function buildFallbackAss(layout: GraphicsLayout, kit: Pick<RenderKit, "fonts" | "colors" | "captions">): string | null {
  const texts = layout.items.filter((i) => i.text.trim() && i.kind !== "signature");
  if (!texts.length) return null;
  const cues = texts.filter((i) => i.kind === "caption");
  const font = kit.fonts.find((f) => f.id === kit.captions.font)?.family ?? "Inter";
  const display = kit.fonts.find((f) => f.role === "display")?.family ?? font;
  const { text, outline } = colorsOf(kit);
  const box = cues[0]?.box ?? { x: 0, y: 0, w: layout.width, h: layout.height };
  const px = cues.length ? Math.min(...cues.map((c) => c.px)) : 48;
  const marginL = box.x;
  const marginR = layout.width - (box.x + box.w);
  const marginV = layout.height - (box.y + box.h);
  const calm = kit.captions.style === "calm";
  const fadeOf = (i: { enter: number; exit: number }) => (i.enter > 0 || i.exit > 0 ? `{\\fad(${Math.round(i.enter * 1000)},${Math.round(i.exit * 1000)})}` : "");
  const lines = cues.map((c) => `Dialogue: 9,${assTime(c.start)},${assTime(c.end)},Cap,,0,0,0,,${calm ? fadeOf(c) : ""}${assText(c.html)}`);
  for (const i of texts.filter((x) => x.kind !== "caption")) {
    const l = i.box.x;
    const r = layout.width - (i.box.x + i.box.w);
    const sub = i.sub ? `\\N{\\fs${i.sub.px}}${assText(i.sub.html)}` : "";
    // Top-centered in its box, wrapped between its margins.
    const body = `{\\an8\\fs${i.px}}${fadeOf(i)}${assText(i.html)}${sub}`;
    if (i.card) {
      // The card: a full-frame rectangle of the kit's paper under the text, in ink.
      const W = layout.width;
      const H = layout.height;
      lines.push(`Dialogue: 1,${assTime(i.start)},${assTime(i.end)},Card,,0,0,0,,{\\an7\\pos(0,0)\\bord0\\shad0\\p1}m 0 0 l ${W} 0 ${W} ${H} 0 ${H}{\\p0}`);
      lines.push(`Dialogue: 2,${assTime(i.start)},${assTime(i.end)},CardText,,${l},${r},${i.box.y},,${body}`);
    } else lines.push(`Dialogue: 3,${assTime(i.start)},${assTime(i.end)},Beat,,${l},${r},${i.box.y},,${body}`);
  }
  const card = cardColorOf(kit);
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
    `Style: Beat,${display},${px},${assColor(text)},${assColor(text)},${assColor(outline, 0x40)},${assColor(outline, 0x90)},0,0,0,0,100,100,0,0,1,2,1,8,0,0,0,1`,
    `Style: Card,${display},${px},${assColor(card)},${assColor(card)},${assColor(card)},${assColor(card)},0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1`,
    `Style: CardText,${display},${px},${assColor(outline)},${assColor(outline)},${assColor(card)},${assColor(card)},0,0,0,0,100,100,0,0,1,0,0,8,0,0,0,1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...lines,
    "",
  ].join("\n");
}
