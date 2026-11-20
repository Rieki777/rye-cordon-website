// The graphics layer's plan (WP 1.5): one variant's beats, caption cues,
// on-screen text and ending, placed on its output timeline and in boxes
// inside its safe zone. Pure. The same plan feeds HyperFrames (as the
// template's variables, per overlay window), the libass fallback (the cues
// alone) and layout.json (every text box per frame range, for Check after
// the fact and QC's text-on-face audit).
//
// - Times come only from shared/edl.ts: beatWindows() and captionCues().
// - Fills are never read: in M1 every fill is a placeholder the renderer skips.
// - Every text box is the kit's box clamped inside the safe zone (the
//   profile's, narrowed by the kit), and the type shrinks until the text
//   fits its box; the template clips to the box, so nothing ever crosses it.
import { DEFAULT_BEAT_HOLD_SEC, EXIT_SHARE, beatWindows, captionCues, readingTimeSec, type BeatKind, type Edl, type MotionPreset, type WordIndex } from "../../../shared/edl.ts";
import type { VariantSpec } from "../variants.ts";
import { captionBox } from "../../../shared/brand.ts";
import { kitLayout, kitSafeZone, type KitBox, type RenderKit } from "./kit.ts";

export type Rect = { x: number; y: number; w: number; h: number };
export type ItemKind = BeatKind | "caption" | "onscreen" | "ending";

export type LayoutItem = {
  id: string;
  kind: ItemKind;
  /** The main text, and the same as HTML (escaped, emphasis in <em>). */
  text: string;
  html: string;
  /** A second line: a lower third's title, an end card's call to action. */
  sub: { text: string; html: string; px: number } | null;
  /** Output seconds: on screen from start to end; the entrance and exit take enter and exit seconds. */
  start: number;
  end: number;
  enter: number;
  exit: number;
  motion: MotionPreset;
  box: Rect;
  px: number;
  lines: number;
  /** An opaque card behind the text (chapter and end cards). */
  card: boolean;
  /** The text needed a smaller size than the floor and is clipped to its box. */
  overflow: boolean;
};

export type GraphicsLayout = {
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  safe: Rect;
  items: LayoutItem[];
  /** What the plan left out and why (a loop ending's end card, on-screen text with no room). */
  notes: string[];
};

/** An overlay window: one HyperFrames render, composited with its frame 0 at `start`. */
export type OverlayWindow = { index: number; startFrame: number; frames: number; start: number; items: LayoutItem[] };

/** The text gets no smaller than this share of the kit's size, then it clips. */
const MIN_SHARE = 0.55;
const LINE_HEIGHT = 1.2;
/** Average glyph width over the type size: a deliberately wide guess, so a fit here fits on screen. */
const GLYPH = { serif: 0.52, sans: 0.56 };
/** Windows closer than this merge into one render. */
export const WINDOW_MERGE_SEC = 2;
const CAPTION_FADE_SEC = 0.2;
const CAPTION_EXIT_SEC = 0.12;
const ONSCREEN_ENTER = 0.35;

const r3 = (x: number) => Math.round(x * 1000) / 1000;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** *word* to italic, the kit's emphasis mark; nothing else is read as markup. */
const md = (s: string, italic: boolean) => esc(s).replace(/\*([^*]+)\*/g, italic ? "<em>$1</em>" : "$1");
const plain = (s: string) => s.replace(/\*([^*]+)\*/g, "$1");

export function safeRect(spec: Pick<VariantSpec, "width" | "height" | "aspect">, kit: Pick<RenderKit, "safe_box">): Rect {
  const z = kitSafeZone(kit, spec.aspect);
  return { x: z.left, y: z.top, w: spec.width - z.left - z.right, h: spec.height - z.top - z.bottom };
}

/** A kit box in pixels, clamped inside the safe rect. */
export function boxIn(frac: KitBox, spec: Pick<VariantSpec, "width" | "height">, safe: Rect): Rect {
  const x0 = Math.max(safe.x, Math.round(frac.x * spec.width));
  const y0 = Math.max(safe.y, Math.round(frac.y * spec.height));
  const x1 = Math.min(safe.x + safe.w, Math.round((frac.x + frac.w) * spec.width));
  const y1 = Math.min(safe.y + safe.h, Math.round((frac.y + frac.h) * spec.height));
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

/** Greedy word wrap at an estimated glyph width; the number of lines. */
export function wrapLines(text: string, px: number, width: number, glyph: number): number {
  const words = plain(text).split(/\s+/).filter(Boolean);
  let lines = 1;
  let used = 0;
  for (const w of words) {
    const len = (w.length + (used ? 1 : 0)) * px * glyph;
    if (used && used + len > width) {
      lines++;
      used = w.length * px * glyph;
    } else used += len;
  }
  return lines;
}

/** The largest size, at most the kit's, at which the text fits the box (and the sub line under it). */
export function fitText(text: string, box: Rect, kitPx: number, glyph: number, subShare = 0): { px: number; lines: number; overflow: boolean } {
  const floor = Math.max(12, Math.round(kitPx * MIN_SHARE));
  for (let px = Math.round(kitPx); px >= floor; px -= 2) {
    const lines = wrapLines(text, px, box.w, glyph);
    const longest = Math.max(...plain(text).split(/\s+/).map((w) => w.length)) * px * glyph;
    const height = lines * px * LINE_HEIGHT + (subShare ? px * subShare * LINE_HEIGHT * 1.4 : 0);
    if (height <= box.h && longest <= box.w) return { px, lines, overflow: false };
  }
  return { px: floor, lines: wrapLines(text, floor, box.w, glyph), overflow: true };
}

const glyphOf = (kit: Pick<RenderKit, "fonts">, fontId: string): number => (kit.fonts.find((f) => f.id === fontId)?.role === "display" ? GLYPH.serif : GLYPH.sans);

/**
 * The plan for one variant. hookCard: the hook variant's card text, which
 * replaces the first hook card beat's text (or opens the piece when it has none).
 */
export function graphicsLayout(
  edl: Pick<Edl, "segments" | "variants" | "beats" | "captions" | "fps">,
  words: WordIndex,
  spec: Pick<VariantSpec, "aspect" | "width" | "height" | "fps" | "length" | "hook" | "burnCaptions" | "onscreenText" | "ending" | "durationSec">,
  kit: RenderKit,
): GraphicsLayout {
  const pick = { length: spec.length, hook: spec.hook };
  const safe = safeRect(spec, kit);
  const layout = kitLayout(kit, spec.aspect);
  const italic = kit.captions.emphasis === "italic";
  const duration = spec.durationSec;
  const notes: string[] = [];
  const items: LayoutItem[] = [];
  const displayGlyph = GLYPH.serif;
  const boxOf = (kind: BeatKind) => {
    const b = layout.beats[kind] ?? layout.beats.title ?? { box: layout.caption, px: layout.caption_px };
    return { box: boxIn(b.box, spec, safe), px: b.px };
  };

  const hookCard = edl.variants.hooks.find((h) => h.id === spec.hook)?.hook_card ?? null;
  const endsOnCard = spec.ending.kind === "end_card";
  const loops = spec.ending.kind === "loop" || spec.ending.kind === "button";
  let hookReplaced = false;

  for (const w of beatWindows(edl, words, pick)) {
    const b = w.beat;
    if (b.kind === "end_card" && loops) {
      notes.push(`end card ${b.id} left out: this version ends on a ${spec.ending.kind}`);
      continue;
    }
    let text = b.text ?? "";
    if (b.kind === "hook_card" && hookCard && !hookReplaced) {
      text = hookCard;
      hookReplaced = true;
    }
    if (b.kind === "disclosure" && !text) text = kit.disclosure_line ?? "";
    if (b.kind === "end_card" && !text) text = kit.end_card.text ?? "";
    const subText = b.kind === "lower_third" ? (b.text ?? null) : b.kind === "end_card" ? (spec.ending.kind === "end_card" && spec.ending.text ? spec.ending.text : b.cta) : null;
    const main = b.kind === "lower_third" ? (b.who ?? b.text ?? "") : text;
    if (!main && b.kind !== "signature") {
      notes.push(`beat ${b.id} has no text to show`);
      continue;
    }
    items.push(item(`beat-${b.id}`, b.kind, main, subText, w.start, Math.min(w.end, duration), b.duration, b.duration * EXIT_SHARE, b.motion, boxOf(b.kind), displayGlyph, italic));
  }
  if (hookCard && !hookReplaced) {
    const span = 0.7 + DEFAULT_BEAT_HOLD_SEC + 0.7 * EXIT_SHARE;
    items.push(item(`hook-${spec.hook}`, "hook_card", hookCard, null, 0, Math.min(duration, span), 0.7, 0.7 * EXIT_SHARE, "fade", boxOf("hook_card"), displayGlyph, italic));
  }
  if (endsOnCard && !items.some((i) => i.kind === "end_card")) {
    const span = 0.7 + DEFAULT_BEAT_HOLD_SEC;
    const text = kit.end_card.text ?? spec.ending.text ?? "";
    if (text) items.push(item("ending-card", "end_card", text, spec.ending.text && spec.ending.text !== text ? spec.ending.text : null, Math.max(0, duration - span), duration, 0.7, 0, "fade", boxOf("end_card"), displayGlyph, italic));
  }
  if ((spec.ending.kind === "send_line" || spec.ending.kind === "point_to_related") && spec.ending.text) {
    const span = Math.max(2.5, readingTimeSec(spec.ending.text) + 0.5);
    items.push(item("ending", "ending", spec.ending.text, null, Math.max(0, duration - span), duration, ONSCREEN_ENTER, 0, "fade", boxOf("title"), displayGlyph, italic));
  }
  if (spec.onscreenText) {
    const title = boxOf("title");
    const want = Math.max(3, readingTimeSec(spec.onscreenText) + 1.5);
    // The title box is the hook card's too: on-screen text waits for any card in that box to leave.
    const busy = items.filter((i) => (i.kind === "hook_card" || i.kind === "title") && overlaps(i.box, title.box) && i.start < want).reduce((t, i) => Math.max(t, i.end), 0);
    if (busy > duration * 0.4) notes.push("on-screen text left out: the hook card holds its place");
    else {
      const start = busy > 0 ? r3(busy + 0.1) : 0;
      items.push(item("onscreen", "onscreen", spec.onscreenText, null, start, Math.min(duration, start + want), start === 0 ? 0 : ONSCREEN_ENTER, ONSCREEN_ENTER * EXIT_SHARE, start === 0 ? "cut" : "fade", title, displayGlyph, italic));
    }
  }
  if (spec.burnCaptions && edl.captions.mode !== "none") {
    // M1 1.8: the EDL's caption band (the critic's caption_band fix) through captionBox, the kit's box when it has none.
    const capBox = boxIn(captionBox(kit, spec.aspect, edl.captions.band), spec, safe);
    const glyph = glyphOf(kit, kit.captions.font);
    const calm = edl.captions.mode === "calm" && kit.captions.style === "calm";
    for (const [i, c] of captionCues(edl, words, pick).entries()) {
      const html = c.words
        .map((id, k) => {
          // Each word as captioned: a masked one (Captions.mask) reads "[ ]", which has a space of its own.
          const word = c.texts?.[k] ?? c.text.split(" ")[k] ?? "";
          return italic && c.emphasis.includes(id) ? `<em>${esc(word)}</em>` : esc(word);
        })
        .join(" ");
      const fit = fitText(c.text, capBox, layout.caption_px, glyph);
      items.push({
        id: `cue-${i}`,
        kind: "caption",
        text: c.text,
        html,
        sub: null,
        start: c.start,
        end: Math.min(c.end, duration),
        enter: calm ? Math.min(CAPTION_FADE_SEC, (c.end - c.start) / 4) : 0,
        exit: calm ? Math.min(CAPTION_EXIT_SEC, (c.end - c.start) / 4) : 0,
        motion: calm ? "fade" : "cut",
        box: capBox,
        px: fit.px,
        lines: fit.lines,
        card: false,
        overflow: fit.overflow,
      });
    }
  }
  items.sort((a, b) => a.start - b.start || order(a.kind) - order(b.kind));
  return { width: spec.width, height: spec.height, fps: spec.fps, durationSec: duration, safe, items, notes };

  function item(id: string, kind: ItemKind, text: string, sub: string | null, start: number, end: number, enter: number, exit: number, motion: MotionPreset, at: { box: Rect; px: number }, glyph: number, it: boolean): LayoutItem {
    const subShare = sub ? 0.55 : 0;
    const fit = fitText(text || " ", at.box, at.px, glyph, subShare);
    return {
      id,
      kind,
      text: plain(text),
      html: md(text, it),
      sub: sub ? { text: plain(sub), html: md(sub, it), px: Math.max(12, Math.round(fit.px * subShare)) } : null,
      start: r3(Math.max(0, start)),
      end: r3(Math.max(start, end)),
      enter: r3(enter),
      exit: r3(exit),
      motion,
      box: at.box,
      px: fit.px,
      lines: fit.lines,
      card: kind === "end_card" || kind === "chapter_card",
      overflow: fit.overflow,
    };
  }
}

const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** Paint order: cards first, captions last (on top of everything). */
const order = (k: ItemKind) => (k === "chapter_card" || k === "end_card" ? 0 : k === "caption" ? 9 : 5);

/** Whether every text box sits inside the safe rect. Check after the fact runs this on layout.json. */
export function outsideSafe(layout: Pick<GraphicsLayout, "items" | "safe">): string[] {
  const s = layout.safe;
  return layout.items
    .filter((i) => i.box.x < s.x || i.box.y < s.y || i.box.x + i.box.w > s.x + s.w || i.box.y + i.box.h > s.y + s.h)
    .map((i) => `${i.id} at ${JSON.stringify(i.box)} is outside the safe zone ${JSON.stringify(s)}`);
}

/** The overlay windows: the items' spans merged across short gaps, on whole frames, each item's times made relative to its window. */
export function overlayWindows(layout: Pick<GraphicsLayout, "items" | "fps" | "durationSec">, mergeSec = WINDOW_MERGE_SEC): OverlayWindow[] {
  const total = Math.round(layout.durationSec * layout.fps);
  const spans = [...layout.items].sort((a, b) => a.start - b.start);
  const groups: { start: number; end: number; items: LayoutItem[] }[] = [];
  for (const it of spans) {
    const g = groups.at(-1);
    if (g && it.start <= g.end + mergeSec) {
      g.end = Math.max(g.end, it.end);
      g.items.push(it);
    } else groups.push({ start: it.start, end: it.end, items: [it] });
  }
  return groups
    .map((g, index) => {
      const startFrame = Math.max(0, Math.floor(g.start * layout.fps));
      const endFrame = Math.min(total, Math.ceil(g.end * layout.fps) + 1);
      const start = startFrame / layout.fps;
      const items = g.items.map((i) => ({ ...i, start: r3(i.start - start), end: r3(i.end - start) }));
      return { index, startFrame, frames: Math.max(1, endFrame - startFrame), start, items };
    })
    .filter((w) => w.frames > 0);
}
