/*
 * The free book: one day in a village that works, and two ways to read it.
 * The book itself, the village to wander, the volume that's held back, and the
 * PDFs. Reading is free; an email is only asked for the files to keep.
 * Rye's voice. No em-dashes.
 */

import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { ArrowRight, Download } from "lucide-react";
import { Clearing, JournalCard, JournalHead, JournalPage } from "@/components/journal/Journal";
import LetterForm from "@/components/LetterForm";
import NeighborGoodMap from "@/components/NeighborGoodMap";
import { editions, getEdition, readingMinutes } from "@/data/books";
import { bookSizes, bookSrcSet, chapterOf, minutesFor, readPlace, wordsIn } from "@/lib/bookImage";
import "@/styles/shelf.css";

const PDFS = [
  // this file is missing two chapters and part of a third, so it isn't called complete
  { name: "The day as a PDF", about: "46 pages, 24 MB", file: "SYbsbMzlBalxPPVw", as: "a-day-in-the-life" },
  { name: "The illustrated edition", about: "44 pages, 21 MB", file: "QFfHxSeZHaGRfLsE", as: "a-day-in-the-life-illustrated" },
];

const COVER = "/images/book/v1-cover-neighborgood.webp";

/** the way into one edition: from its cover, or from the chapter you were in */
function wayInto(slug: string) {
  const edition = getEdition(slug);
  const spreads = edition?.spreads ?? [];
  const place = readPlace(slug, spreads.map((s) => s.id));
  const at = spreads.findIndex((s) => s.id === place.at);
  if (at > 0) {
    const left = minutesFor(spreads.slice(at).reduce((n, s) => n + wordsIn(s.paragraphs), 0));
    return { href: `/book/${slug}?p=${at + 1}`, back: chapterOf(spreads[at].title).name, time: `${left} min left` };
  }
  return { href: `/book/${slug}`, back: null, time: `${edition ? readingMinutes(edition) : 1} min` };
}

/**
 * The button into one edition. A chapter's name is a title, too long and too
 * good to shout in small capitals, so it gets a line of its own.
 */
function Way({ to, look, say, again, arrow }: { to: ReturnType<typeof wayInto>; look: "gold" | "ghost"; say: string; again: string; arrow?: boolean }) {
  return (
    <Link href={to.href} className={`mpe-btn mpe-btn-${look} bk-way${to.back ? " is-back" : ""}`}>
      <span>
        {/* the dot stays with the words before it, so no line starts with one */}
        <small>{to.back ? again : say} ·</small> <small>{to.time}</small>
        {to.back && <b>{to.back}</b>}
      </span>
      {(arrow || to.back) && <ArrowRight className="w-4 h-4" aria-hidden="true" />}
    </Link>
  );
}

/** The book as a thing: cloth spine, painted cover, the edges of its pages. */
function TheBook({ href }: { href: string }) {
  return (
    // the buttons beside it say the same thing in words, so this one is for hands and eyes only
    <Link href={href} className="bk-stage" tabIndex={-1} aria-hidden="true">
      <span className="bk-book">
        <span className="bk-shadow" />
        <span className="bk-back" />
        <span className="bk-pages" />
        <span className="bk-spine">
          <span>A Day in the Life</span>
          <i>Cordon</i>
        </span>
        <span className="bk-cover">
          <img
            src={COVER}
            srcSet={bookSrcSet(COVER)}
            sizes={bookSizes(800)}
            width={2816}
            height={1536}
            alt=""
            decoding="async"
            fetchPriority="high"
          />
          <span className="bk-cover-title">
            A Day in the Life of a ReGen <b>NeighborGood</b>
          </span>
          <span className="bk-cover-by">Rieki Cordon</span>
        </span>
      </span>
    </Link>
  );
}

/** The PDFs. The email is a fair trade, and the files never hang on it working. */
function Pdfs() {
  const [open, setOpen] = useState<"joined" | "failed" | null>(null);
  const line = useRef<HTMLParagraphElement>(null);
  // the form gives way to the files, so the keyboard goes with them
  useEffect(() => {
    if (open === "joined") line.current?.focus();
  }, [open]);

  return (
    <JournalCard id="pdfs" side="right" width={760} eyebrow="To keep or print" title="Want the PDFs?" className="bk-pdfs">
      {open !== "joined" && (
        <div className="jr-body">
          <p>
            The whole book is free to read right here, no email needed. If you'd like the files to keep, leave your address
            and they open below. You'll join my letters too, which come now and then.
          </p>
        </div>
      )}
      <LetterForm button="Get the PDFs" onJoined={() => setOpen("joined")} onFailed={() => setOpen((o) => o ?? "failed")} joined={<></>} />
      {open && (
        <div className="bk-files">
          <p ref={line} tabIndex={-1} role="status" className="jr-hand">
            {open === "joined" ? "Here they are. Read them to someone you love." : "The book is yours either way. Here it is."}
          </p>
          <ul>
            {PDFS.map((p) => (
              <li key={p.file}>
                <a href={`/storage/multiplayer/legacy/${p.file}.pdf`} download={`${p.as}.pdf`} target="_blank" rel="noopener noreferrer">
                  <Download className="w-5 h-5" aria-hidden="true" />
                  <span>
                    <b>{p.name}</b>
                    <small>{p.about}</small>
                  </span>
                </a>
              </li>
            ))}
          </ul>
          <p className="bk-files-note">The longest version, with every chapter, is the one you read here.</p>
        </div>
      )}
    </JournalCard>
  );
}

export default function Book() {
  // read once, when the page opens: the bookmark only moves inside the reader
  const [whole] = useState(() => wayInto("neighborgood"));
  const [aloud] = useState(() => wayInto("neighborgood-illustrated"));
  const held = editions.filter((e) => e.status === "withheld");

  return (
    <JournalPage className="bk">
      <JournalHead
        className="bk-head"
        eyebrow="The free book"
        title={
          <>
            A day in a village that <span className="mpe-gold-text">works.</span>
          </>
        }
        lede="One full day, sunrise to fire. It's the clearest picture I can paint of the world these games build."
        art={<TheBook href={whole.href} />}
        actions={
          <>
            <Way to={whole} look="gold" say="Read it now" again="Keep reading" arrow />
            <Way to={aloud} look="ghost" say="Read it aloud to a child" again="Keep reading aloud" />
            {whole.back && (
              <p className="bk-afresh">
                <Link href="/book/neighborgood" className="mpe-link mpe-link-solo">
                  Start at the beginning
                </Link>
              </p>
            )}
          </>
        }
      >
        <p>
          One book, two ways to read it, both with the watercolors. The complete edition has every chapter. The illustrated
          one tells the same day simply, for reading aloud.
        </p>
      </JournalHead>

      <JournalCard
        id="village"
        width={1000}
        className="bk-village"
        eyebrow="Step in"
        title="This is Ember Glen."
        intro={<p>130 families live here, and countless other beings. Have a wander before you read.</p>}
      >
        <NeighborGoodMap />
      </JournalCard>

      <Clearing />

      {held.map((e) => (
        <section key={e.slug} id={e.slug} className="ex-card jr-card ex-left bk-held" aria-labelledby={`${e.slug}-title`}>
          <figure>
            <img src={e.cover} srcSet={bookSrcSet(e.cover)} sizes={bookSizes(560)} width={2816} height={1536} loading="lazy" decoding="async" alt="Watercolor of a village sharing supper at one long table under lanterns, with animals resting by the fire" />
          </figure>
          <div>
            <p className="jr-eyebrow">{e.volume} · Held back for now</p>
            <h2 id={`${e.slug}-title`} className="mpe-display jr-h2">
              {e.title}
            </h2>
            <p className="bk-held-about">{e.description}</p>
            <p className="bk-held-note">{e.withheldNote}</p>
          </div>
          <p className="jr-hand bk-more">
            <span>More days are being written. Want to write one?</span>
            <Link href="/contact" className="mpe-link mpe-link-solo">
              Write to me
            </Link>
          </p>
        </section>
      ))}

      <Pdfs />
    </JournalPage>
  );
}
