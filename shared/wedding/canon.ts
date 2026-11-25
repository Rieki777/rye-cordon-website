/*
 * STUB, replaced by lane H. The "See the direct canon" panels: how the books
 * themselves frame each teaching. Close paraphrase and a citation. The books
 * are Vladimir Megré's and under copyright, so a panel never carries a long
 * passage: at most two quotes, each one sentence and 25 words or fewer.
 * No em-dashes.
 */

export interface CanonPanel {
  /** a close paraphrase in the books' own framing, as short paragraphs */
  paraphrase: string[];
  /** optional short quotes, each one sentence */
  quotes?: string[];
  /** book and chapter: "Book 8 part 2, Rites of Love: Why does love come and go?" */
  source: string[];
}

/** Shown at the foot of every panel. */
export const CANON_FOOT = "This is the teaching of the books, shared as they tell it. Read it in full in the books.";

export const BOOKS_CREDIT = "The Ringing Cedars of Russia, by Vladimir Megré";
