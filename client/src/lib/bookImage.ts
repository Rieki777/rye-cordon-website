/*
 * The book's small helpers: its pictures, its clock, and the bookmark.
 * The watercolors are painted at 2816 wide, about 1.2 MB each. Each one also
 * ships at 1280 and 640 wide, so a card or a phone loads a copy its size.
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

/**
 * How wide a painting stands (at most `px`), said so that a sharp screen takes
 * the 1280 copy. Its true answer would fetch the 2816 one, a megabyte a page turn.
 */
export const bookSizes = (px: number) => `(min-resolution: 2.5dppx) 425px, (min-resolution: 1.5dppx) 640px, (min-width: 640px) ${px}px, 92vw`;

export interface ChapterName {
  /** the title without its clock: "Wake Up!" */
  name: string;
  /** "6:00 am", or null when the title has no clock */
  clock: string | null;
  /** the time in hours, 19.43 for 7:26 pm, or null */
  hour: number | null;
}

/** Chapter titles carry their hour, as "0600: Wake Up!" or "9:30 AM: Playtime". This reads the two apart. */
export function chapterOf(title: string): ChapterName {
  const army = title.match(/^(\d{2})(\d{2}): (.+)$/);
  const civil = title.match(/^(\d{1,2}):(\d{2}) ([AP])M: (.+)$/);
  if (!army && !civil) return { name: title, clock: null, hour: null };
  const hour = army ? Number(army[1]) : civil ? (Number(civil[1]) % 12) + (civil[3] === "P" ? 12 : 0) : 0;
  const min = army ? army[2] : civil ? civil[2] : "00";
  const name = army ? army[3] : civil ? civil[4] : title;
  return { name, hour: hour + Number(min) / 60, clock: `${hour % 12 || 12}:${min} ${hour < 12 ? "am" : "pm"}` };
}

/** a title without what it says after its colon, for a button or a list: "The Game Board" */
export const shortName = (name: string) => name.split(": ")[0];

/** a paragraph that is only this is a pause between two scenes: a small sprig on the page, and no word */
export const PAUSE = "---";
export const wordsIn = (paragraphs: string[]) => paragraphs.reduce((n, p) => n + (p === PAUSE ? 0 : p.replace(/^> /, "").split(/\s+/).length), 0);
/** the same gentle 200 words a minute as readingMinutes in data/books.ts */
export const minutesFor = (words: number) => Math.max(1, Math.ceil(words / 200));

/** the bookmark in one edition: the chapter you were in, and the ones you've read */
export interface BookPlace {
  at: string | null;
  read: string[];
}

const keyOf = (slug: string) => `mpe-book:${slug}`;

/** Only chapters that are still in the book count, so an old or broken bookmark can't lead nowhere. */
export function readPlace(slug: string, ids: string[]): BookPlace {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(keyOf(slug)) ?? "null");
    if (!raw || typeof raw !== "object") return { at: null, read: [] };
    const { at, read } = raw as { at?: unknown; read?: unknown };
    return {
      at: typeof at === "string" && ids.includes(at) ? at : null,
      read: Array.isArray(read) ? ids.filter((id) => read.includes(id)) : [],
    };
  } catch {
    return { at: null, read: [] };
  }
}

export function writePlace(slug: string, place: BookPlace) {
  try {
    if (!place.at && !place.read.length) localStorage.removeItem(keyOf(slug));
    else localStorage.setItem(keyOf(slug), JSON.stringify(place));
  } catch {
    /* storage blocked: the address still holds the chapter */
  }
}
