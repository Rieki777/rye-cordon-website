/*
 * The book's watercolors are painted at 2816 wide, about 1.2 MB each. Each one
 * also ships at 1280 and 640 wide, so a card or a phone loads a copy its size.
 */

const BOOK = /^\/images\/book\/(?!.*-(?:sm|w\d+)\.webp$)(.+)\.webp$/;

/** a srcset for a book painting, or undefined for any other image */
export function bookSrcSet(src: string | undefined): string | undefined {
  if (!src) return undefined;
  const m = src.match(BOOK);
  if (!m) return undefined;
  const base = `/images/book/${m[1]}`;
  return `${base}-w640.webp 640w, ${base}-w1280.webp 1280w, ${src} 2816w`;
}
