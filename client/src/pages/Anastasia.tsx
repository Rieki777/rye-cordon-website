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
import Words from "@/components/journal/Words";
import { BOOKS, STORY_OF_ANASTASIA, TOLD } from "@/data/anastasia";
import { readPiece } from "@/lib/blogHeadings";
import "@/styles/toolkit.css";

/** the colour of each book's cloth, in their order */
const CLOTH = ["#2f5236", "#7a5230", "#2c6464", "#44702f", "#5a4426", "#2f5236", "#7a5230", "#44702f", "#2c6464"];
/** nobody stacks books in a straight line: how far each one sits in, and how much shorter it is */
const LEAN: Array<[at: number, shorter: number]> = [[3, 7], [0, 4], [4, 6], [1, 3], [5, 9], [2, 4], [0, 5], [3, 4], [0, 0]];

/** a line and, small at its end, the book it comes from */
function Cited({ children }: { children: string }) {
  const [, words, book] = children.match(/^([\s\S]*?)(?:\s*_(\(Book [^_]+\))_)?$/) ?? [];
  return (
    <>
      <Words>{words ?? children}</Words>
      {book && (
        <>
          {" "}
          <span className="tk-cite">{book}</span>
        </>
      )}
    </>
  );
}

export default function Anastasia() {
  return (
    <JournalPage className="tk-an">
      <JournalHead
        eyebrow="The story behind the games"
        title={
          <>
            {TOLD.title[0]} <span className="mpe-gold-text">{TOLD.title[1]}</span>
          </>
        }
        lede={TOLD.lede}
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
          <Words>{TOLD.intro}</Words>
        </p>
      </JournalHead>

      <JournalCard width={780} aria-label="The story">
        <div className="tk-an-read">
          <article className="fj-prose">
            {readPiece(STORY_OF_ANASTASIA, "").map((x, i) => {
              if (x.kind === "heading") return <h2 key={i}>{x.text}</h2>;
              if (x.kind === "list")
                return (
                  <ul key={i}>
                    {x.items.map((item) => (
                      <li key={item}>
                        <Cited>{item}</Cited>
                      </li>
                    ))}
                  </ul>
                );
              return x.kind === "para" ? (
                <p key={i} className={x.opens === "cap" ? "has-cap" : undefined}>
                  <Cited>{x.text}</Cited>
                </p>
              ) : null;
            })}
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
            {BOOKS.map((title, i) => (
              <li key={title} style={{ ["--c" as string]: CLOTH[i], ["--at" as string]: `${LEAN[i][0]}%`, ["--in" as string]: `${LEAN[i][0] + LEAN[i][1]}%` } as CSSProperties}>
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
