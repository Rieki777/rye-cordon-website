import { bookSrcSet } from "@/lib/bookImage";

/**
 * What an <img> of a writing's cover needs, sizes included, so it never moves
 * the page as it arrives. The writings' own covers are /images/covers/<name>-480.webp
 * and -960.webp, all 960 x 536; a piece can also wear one of the book's paintings,
 * in its smaller copies only (a cover is shown 730 px wide at most, and the
 * painting's own 2816 px file is over 1 MB).
 */
export function cover(image: string) {
  if (bookSrcSet(image)) {
    const base = image.replace(/\.webp$/, "");
    return { src: `${base}-w1280.webp`, srcSet: `${base}-w640.webp 640w, ${base}-w1280.webp 1280w`, width: 2816, height: 1536 };
  }
  return { src: image, srcSet: `${image.replace(/-960\.webp$/, "-480.webp")} 480w, ${image} 960w`, width: 960, height: 536 };
}

/* one cover has words painted along its foot: too small to read in a little picture, so there it is cropped above them */
const CAPTIONED = "/images/covers/KwlhbxEMysoUlOcj-960.webp";
export const thumbClass = (image: string) => (image === CAPTIONED ? "wt-thumb is-captioned" : "wt-thumb");

/** the book's chapter paintings have torn white paper around them; every other cover runs to its edges */
export const hasTornEdge = (image: string) => /\/book\/ch\d/.test(image);
