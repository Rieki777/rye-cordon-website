/*
 * Anastasia: the story behind the games. Everything about Anastasia is
 * paraphrased from Vladimir Megré's books and cited; the books are under
 * copyright, so the page links to the author's own shop, never to a copy.
 * Rye's voice. No em-dashes.
 */

import type { CSSProperties } from "react";
import { Link } from "wouter";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { Clearing, JournalCard, JournalHead, JournalPage, Polaroid } from "@/components/journal/Journal";
import "@/styles/toolkit.css";

/** the nine books in order, and the colour of each one's cloth */
const BOOKS: Array<[title: string, cloth: string]> = [
  ["Anastasia", "#2f5236"],
  ["The Ringing Cedars of Russia", "#7a5230"],
  ["The Space of Love", "#2c6464"],
  ["Co-creation", "#44702f"],
  ["Who Are We?", "#5a4426"],
  ["The Book of Kin", "#2f5236"],
  ["The Energy of Life", "#7a5230"],
  ["The New Civilisation", "#44702f"],
  ["Rites of Love (The New Civilisation, part 2)", "#2c6464"],
];
/** nobody stacks books in a straight line: how far each one sits in, and how much shorter it is */
const LEAN: Array<[at: number, shorter: number]> = [[3, 7], [0, 4], [4, 6], [1, 3], [5, 9], [2, 4], [0, 5], [3, 4], [0, 0]];

export default function Anastasia() {
  return (
    <JournalPage className="tk-an">
      <JournalHead
        eyebrow="The story behind the games"
        title={
          <>
            The story that changed what I thought was <span className="mpe-gold-text">possible.</span>
          </>
        }
        lede="My whole life changed course when I heard this story."
        art={
          <Polaroid
            src="/images/covers/JvbCKVMFTNzsMqmV-960.webp"
            srcSet="/images/covers/JvbCKVMFTNzsMqmV-480.webp 480w, /images/covers/JvbCKVMFTNzsMqmV-960.webp 960w"
            sizes="(min-width: 960px) 500px, 88vw"
            width={960}
            height={536}
            eager
            tilt={1.4}
            alt="Watercolor of a family walking home through their own fruit trees and wildflowers at sunset, children running ahead"
            caption="a family's own living land"
          />
        }
      >
        <p>
          It comes from a series of books by Vladimir Megré, <cite>The Ringing Cedars of Russia</cite>. In them, a
          Siberian trader meets a woman named Anastasia who lives in the taiga with her family, and he writes down
          what she tells him.
        </p>
      </JournalHead>

      <JournalCard width={780} aria-label="The story">
        <div className="tk-an-read">
          <article className="fj-prose">
            <h2>Who Anastasia is</h2>
            <p className="has-cap">
              In the books, Anastasia lives deep in the Siberian forest on her family's own land, among the animals and
              plants her people have always lived with. A bear and a wolf help watch over the children. Squirrels gather
              nuts and mushrooms. She talks about every living being having its own role, and about people learning those
              roles so they can live with all of life rather than against it.{" "}
              <span className="tk-cite">(Book 1, Anastasia)</span>
            </p>

            <h2>How her people's civilization was organized</h2>
            <p>
              What turned my world upside down wasn't Anastasia herself. It was how she says her ancestors organized a
              whole civilization, for thousands of years.
            </p>
            <ul>
              <li>
                <strong>Every family held its own domain of living land</strong>, about a hectare: a tended forest, a
                garden and clean water, designed with love to meet every need a family has with very little effort.{" "}
                <span className="tk-cite">(Book 8 part 2, Rites of Love)</span>
              </li>
              <li>
                <strong>The wedding rite was the foundation.</strong> A couple falling in love chose their place together
                and designed it in detail. Growing up, every young person studied what it takes: which plants go where
                and why, how water, air and sunlight move, homes for the animals. On the wedding day everyone they loved
                came, each bringing a plant for its place, and they planted the whole design together.{" "}
                <span className="tk-cite">(Book 8 part 2, Rites of Love)</span>
              </li>
              <li>
                <strong>People nourished by their own domain can never be ruled by hunger.</strong> With their needs met
                by living land they tended themselves, collective actions needed to be inspired by love, not coerced out
                of fear (like our dominant games).
              </li>
            </ul>

            <h2>What it changed in me</h2>
            <p>
              Hearing how a civilization could be organized around love, family and living land changed my life's
              purpose, and my sense of what's possible.
            </p>
            <p>
              If one rite could give every person food, a home, meaning and love for their whole life, then most of what
              we treat as permanent (scarcity, debt, the fear of not having enough) is a design choice. And design
              choices can be redesigned.
            </p>
            <p>
              That's why I design the games I do. Villages and Games where learning to share land, food, money and
              decisions is made into an infinite Game. <Link href="/space">Space of Love</Link>, the
              land design app on this site, is drawn straight from the books' wedding rite: a couple designs their land
              tree by tree, and everyone they love brings a piece of it.
            </p>
          </article>
          <div className="jr-actions tk-an-next">
            <Link href="/space" className="mpe-btn mpe-btn-gold">
              Design your own Space of Love
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link href="/blog/kins-domain-life-trajectory" className="mpe-link mpe-link-solo">
              Read my original post about it
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </JournalCard>

      <Clearing />

      <JournalCard side="left" width={1040} className="tk-books">
        <div>
          <p className="jr-eyebrow">By Vladimir Megré</p>
          <h2 className="mpe-display jr-h2">The books</h2>
          <p className="tk-about">
            Read them in full. Vladimir Megré sells the English editions himself, as ebooks. The paperbacks are nearly
            all out of print, so look for those secondhand.
          </p>
          <p className="tk-about">
            Two go by other names in his shop: The Space of Love is The Dimension of Love, and The Book of Kin is The
            Family Book.
          </p>
          <div className="jr-actions">
            <a
              href="https://megrellc.com/product-category/vladimir-megres-books/english-ebooks/"
              target="_blank"
              rel="noopener noreferrer"
              className="mpe-btn mpe-btn-gold"
            >
              Get the books
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </div>
        </div>
        <div>
          <ol className="tk-pile" aria-label="The Ringing Cedars of Russia, in order">
            {BOOKS.map(([title, cloth], i) => (
              <li key={title} style={{ ["--c" as string]: cloth, ["--at" as string]: `${LEAN[i][0]}%`, ["--in" as string]: `${LEAN[i][0] + LEAN[i][1]}%` } as CSSProperties}>
                {title}
              </li>
            ))}
          </ol>
          <div className="tk-pile-board" aria-hidden="true" />
        </div>
      </JournalCard>
    </JournalPage>
  );
}
