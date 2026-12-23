/*
 * Anastasia: the story behind the games. Everything about Anastasia is
 * paraphrased from Vladimir Megré's books and cited; the books are under
 * copyright, so the page links to the publisher, never to a copy.
 * Rye's voice. No em-dashes.
 */

import { useEffect } from "react";
import { Link } from "wouter";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import ScrollPainting from "@/components/ScrollPainting";
import Clearing from "@/components/living/Clearing";
import "@/styles/journal.css";

const BOOKS = [
  "Anastasia",
  "The Ringing Cedars of Russia",
  "The Space of Love",
  "Co-creation",
  "Who Are We?",
  "The Book of Kin",
  "The Energy of Life",
  "The New Civilisation",
  "Rites of Love (The New Civilisation, part 2)",
];

export default function Anastasia() {
  useEffect(() => {
    document.title = "Anastasia and the story behind the games | multiplayer.earth";
  }, []);
  return (
    <>
      <ScrollPainting painting="golden" />
      <div className="mpe">
        <div className="ex-wrap pt-28 md:pt-32 pb-24">
          <article className="ex-card fj-ruled md:max-w-[820px] !pt-9 an" aria-labelledby="anastasia-title">
            <p className="mpe-mono text-[0.75rem] mb-4" style={{ color: "var(--teal)" }}>
              The story behind the games
            </p>
            <h1 id="anastasia-title" className="mpe-display text-[2.5rem] leading-[0.98] sm:text-6xl">
              The story that changed what I thought was <span className="mpe-gold-text">possible.</span>
            </h1>
            <p className="mpe-serif-italic text-2xl leading-snug mt-5" style={{ color: "var(--sea)" }}>
              My whole life changed course when I heard this story.
            </p>
            <p className="mpe-soft text-lg leading-relaxed mt-4">
              It comes from a series of books by Vladimir Megré, <cite>The Ringing Cedars of Russia</cite>. In them, a
              Siberian trader meets a woman named Anastasia who lives in the taiga with her family, and he writes down
              what she tells him.
            </p>

            <h2 className="mpe-display text-3xl mt-10 mb-3">Who Anastasia is</h2>
            <p className="mpe-soft text-lg leading-relaxed">
              In the books, Anastasia lives deep in the Siberian forest on her family's own land, among the animals and
              plants her people have always lived with. A bear and a wolf help watch over the children. Squirrels gather
              nuts and mushrooms. She talks about every living being having its own role, and about people learning those
              roles so they can live with all of life rather than against it.{" "}
              <span className="an-cite">(Book 1, Anastasia)</span>
            </p>

            <h2 className="mpe-display text-3xl mt-10 mb-3">How her people's civilization was organized</h2>
            <p className="mpe-soft text-lg leading-relaxed">
              What turned my world upside down wasn't Anastasia herself. It was how she says her ancestors organized a
              whole civilization, for thousands of years.
            </p>
            <ul className="an-list mt-4">
              <li>
                <strong>Every family held its own domain of living land</strong>, about a hectare: a tended forest, a
                garden and clean water, designed with love to meet every need a family has with very little effort.{" "}
                <span className="an-cite">(Book 8 part 2, Rites of Love)</span>
              </li>
              <li>
                <strong>The wedding rite was the foundation.</strong> A couple falling in love chose their place together
                and designed it in detail. Growing up, every young person studied what it takes: which plants go where
                and why, how water, air and sunlight move, homes for the animals. On the wedding day everyone they loved
                came, each bringing a plant for its place, and they planted the whole design together.{" "}
                <span className="an-cite">(Book 8 part 2, Rites of Love)</span>
              </li>
              <li>
                <strong>People nourished by their own domain can never be ruled by hunger.</strong> With their needs met
                by living land they tended themselves, collective actions needed to be inspired by love, not coerced out
                of fear (like our dominant games).
              </li>
            </ul>

            <h2 className="mpe-display text-3xl mt-10 mb-3">What it changed in me</h2>
            <p className="mpe-soft text-lg leading-relaxed">
              Hearing how a civilization could be organized around love, family and living land changed my life's
              purpose, and my sense of what's possible.
            </p>
            <p className="mpe-soft text-lg leading-relaxed mt-4">
              If one rite could give every person food, a home, meaning and love for their whole life, then most of what
              we treat as permanent (scarcity, debt, the fear of not having enough) is a design choice. And design
              choices can be redesigned.
            </p>
            <p className="mpe-soft text-lg leading-relaxed mt-4">
              That's why I design the games I do. Villages and Games where learning to share land, food, money and
              decisions is made into an infinite Game. <Link href="/space" className="mpe-link">Space of Love</Link>, the
              land design app on this site, is drawn straight from the books' wedding rite: a couple designs their land
              tree by tree, and everyone they love brings a piece of it.
            </p>

            <h2 className="mpe-display text-3xl mt-10 mb-3">The books</h2>
            <p className="mpe-soft text-lg leading-relaxed">
              <cite>The Ringing Cedars of Russia</cite>, by Vladimir Megré:
            </p>
            <ol className="an-books mt-3">
              {BOOKS.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ol>
            <p className="mpe-soft leading-relaxed mt-4">
              Read them in full: the English editions are published by Ringing Cedars Press.
            </p>
            <div className="flex flex-wrap gap-3 mt-8">
              <a href="https://www.ringingcedars.com/" target="_blank" rel="noopener noreferrer" className="mpe-btn mpe-btn-gold">
                Get the books <ArrowUpRight className="w-4 h-4" />
              </a>
              <Link href="/space" className="mpe-btn mpe-btn-ghost">
                Design your own Space of Love <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
            <p className="mt-6">
              <Link href="/blog/kins-domain-life-trajectory" className="mpe-link mpe-link-solo">
                Read my original post about it <ArrowRight className="w-4 h-4" />
              </Link>
            </p>
          </article>
          <Clearing />
        </div>
      </div>
    </>
  );
}
