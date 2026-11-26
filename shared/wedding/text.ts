/*
 * One cleaning for every piece of text a person types: the steps of a design
 * (shared/wedding/steps.ts) and the public copy of a shared design
 * (shared/wedding/commons.ts) both use it.
 *
 * Gone: control characters (a tab and a newline stay), direction overrides
 * that make a name read backwards, zero widths, soft hyphens and the other
 * characters a person cannot see. Kept: every script and every emoji. A zero
 * width joiner stays where it joins two emoji into one (a family, a flag),
 * and a zero width non-joiner stays between the letters of a script that
 * needs it (Persian, Hindi).
 */

/** characters a person cannot see: zero widths, joiners, direction overrides, soft hyphens and the like */
export const INVISIBLE = new RegExp(String.raw`[\p{Cf}\u034f\u115f\u1160\u3164\uffa0]`, "gu");

const ZWJ = "\u200d";
const ZWNJ = "\u200c";
const PICTO = new RegExp(String.raw`\p{Extended_Pictographic}`, "u");
/** what may come between an emoji and the joiner: a skin tone, the emoji form selector, a keycap */
const EMOJI_TAIL = new RegExp(String.raw`[\p{Emoji_Modifier}\ufe0f\u20e3]`, "u");
const JOINED_LETTER = new RegExp(String.raw`[\p{L}\p{M}]`, "u");
const LATIN = new RegExp(String.raw`\p{Script=Latin}`, "u");

/** the character that ends just before `at` (a whole code point) */
function charBefore(s: string, at: number): string {
  if (at <= 0) return "";
  const lo = s.charCodeAt(at - 1);
  if (lo >= 0xdc00 && lo <= 0xdfff && at >= 2) {
    const hi = s.charCodeAt(at - 2);
    if (hi >= 0xd800 && hi <= 0xdbff) return s.slice(at - 2, at);
  }
  return s[at - 1];
}

/** the character that starts at `at` (a whole code point) */
function charAt(s: string, at: number): string {
  const c = s.codePointAt(at);
  return c === undefined ? "" : String.fromCodePoint(c);
}

/** does an emoji end just before `at` (with its skin tone or form selector)? */
function emojiBefore(s: string, at: number): boolean {
  let i = at;
  for (let n = 0; n < 4; n++) {
    const c = charBefore(s, i);
    if (!c) return false;
    if (PICTO.test(c)) return true;
    if (!EMOJI_TAIL.test(c)) return false;
    i -= c.length;
  }
  return false;
}

function keepInvisible(ch: string, s: string, at: number): boolean {
  if (ch === ZWJ) return emojiBefore(s, at) && PICTO.test(charAt(s, at + 1));
  if (ch === ZWNJ) {
    const a = charBefore(s, at);
    const b = charAt(s, at + 1);
    return JOINED_LETTER.test(a) && JOINED_LETTER.test(b) && !LATIN.test(a) && !LATIN.test(b);
  }
  return false;
}

/**
 * The text with nothing hidden in it: composed (NFC), the invisible taken out
 * (but for the joiners above), and every control character a space. A tab
 * and a newline stay; a Windows line end becomes a plain newline.
 */
export function stripHidden(text: string): string {
  return (
    text
      .normalize("NFC")
      .replace(/\r\n?/g, "\n")
      .replace(INVISIBLE, (ch: string, at: number, s: string) => (keepInvisible(ch, s, at) ? ch : ""))
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u2028\u2029]/g, " ")
  );
}
