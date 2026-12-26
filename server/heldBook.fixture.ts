/*
 * No book is held back today. The site keeps its rules for one all the same (a
 * quieter card on the shelf, a page that says why it waits, no words of it
 * anywhere, nothing for a search engine), and the tests hold those rules to
 * this example.
 */

import { editions, type BookEdition } from "../client/src/data/books";

export const HELD: BookEdition = {
  slug: "the-held-back-one",
  volume: "Volume IX",
  title: "The Winter Nobody Told",
  subtitle: "The story that waits",
  description: "A winter in the same valley, written for the tests and for nobody else.",
  cover: "/images/book/v1-15-wolf-howl-night.webp",
  status: "withheld",
  withheldNote: "This one rests in a drawer. It comes to the shelf when it's done.",
  spreads: [{ id: "held-1", title: "A page in the drawer", hour: null, image: null, paragraphs: ["Snow fell on the unread page, and nobody was there to say so out loud."] }],
  wordCount: 14,
};

/** What the site does while a book is held back: the example stands on the shelf for as long as this runs. */
export function withHeldBook<T>(run: () => T): T {
  editions.push(HELD);
  try {
    return run();
  } finally {
    editions.splice(editions.indexOf(HELD), 1);
  }
}
