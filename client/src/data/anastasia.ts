/*
 * The words of /anastasia. pages/Anastasia.tsx draws them and server/plain.ts
 * prints them for whoever reads without scripts. Everything about Anastasia is
 * paraphrased from Vladimir Megré's books and cited; the books are under
 * copyright. Rye's voice. No em-dashes.
 */

export const TOLD = {
  title: ["The story that changed what I thought was", "possible."],
  lede: "My whole life changed course when I heard this story.",
  intro:
    "It comes from a series of books by Vladimir Megré, _The Ringing Cedars of Russia_. In them, a Siberian trader meets a woman named Anastasia who lives in the taiga with her family, and he writes down what she tells him.",
} as const;

/** in marked words, like a writing: "## " opens a part, "- " a point, and _(Book 1, ...)_ says where it comes from */
export const STORY_OF_ANASTASIA = `## Who Anastasia is

In the books, Anastasia lives deep in the Siberian forest on her family's own land, among the animals and plants her people have always lived with. A bear and a wolf help watch over the children. Squirrels gather nuts and mushrooms. She talks about every living being having its own role, and about people learning those roles so they can live with all of life rather than against it. _(Book 1, Anastasia)_

## How her people's civilization was organized

What turned my world upside down wasn't Anastasia herself. It was how she says her ancestors organized a whole civilization, for thousands of years.

- **Every family held its own domain of living land**, about a hectare: a tended forest, a garden and clean water, designed with love to meet every need a family has with very little effort. _(Book 8 part 2, Rites of Love)_
- **The wedding rite was the foundation.** A couple falling in love chose their place together and designed it in detail. Growing up, every young person studied what it takes: which plants go where and why, how water, air and sunlight move, homes for the animals. On the wedding day everyone they loved came, each bringing a plant for its place, and they planted the whole design together. _(Book 8 part 2, Rites of Love)_
- **People nourished by their own domain can never be ruled by hunger.** With their needs met by living land they tended themselves, collective actions needed to be inspired by love, not coerced out of fear (like our dominant games).

## What it changed in me

Hearing how a civilization could be organized around love, family and living land changed my life's purpose, and my sense of what's possible.

If one rite could give every person food, a home, meaning and love for their whole life, then most of what we treat as permanent (scarcity, debt, the fear of not having enough) is a design choice. And design choices can be redesigned.

That's why I design the games I do. Villages and Games where learning to share land, food, money and decisions is made into an infinite Game. [Space of Love](/space), the land design app on this site, is drawn straight from the books' wedding rite: a couple designs their land tree by tree, and everyone they love brings a piece of it.`;

/** the nine books, in order */
export const BOOKS = [
  "Anastasia",
  "The Ringing Cedars of Russia",
  "The Space of Love",
  "Co-creation",
  "Who Are We?",
  "The Book of Kin",
  "The Energy of Life",
  "The New Civilisation",
  "Rites of Love (The New Civilisation, part 2)",
] as const;

/** where to read them: the author's own shop, never a copy. Its page lists volume 3 as The Dimension of Love and volume 6 as The Family Book */
export const READ_THEM = {
  about: [
    "Read them in full. Vladimir Megré sells the English editions himself, as ebooks. If you'd rather hold paper, look for a secondhand copy.",
    "Two go by other names in his shop: The Space of Love is The Dimension of Love, and The Book of Kin is The Family Book.",
  ],
  action: "Get the books",
  href: "https://megrellc.com/product-category/vladimir-megres-books/english-ebooks/",
} as const;
