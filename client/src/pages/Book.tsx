/*
 * The shelf. The free book: one day in a village that works, and two ways to
 * read it. Then the village to wander, the volumes that came after (one that's
 * held back says so), and the PDFs. Reading is free; an email is only asked for
 * the files to keep.
 * Rye's voice. No em-dashes.
 */

import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Link } from "wouter";
import { ArrowRight, Download } from "lucide-react";
import { Clearing, JournalCard, JournalHead, JournalPage } from "@/components/journal/Journal";
import LetterForm from "@/components/LetterForm";
import NeighborGoodMap from "@/components/NeighborGoodMap";
import { editions, getEdition, readingMinutes, TERMS, type BookEdition } from "@/data/books";
import { bookSizes, bookSrcSet, chapterOf, minutesFor, readPlace, shortName, wordsIn } from "@/lib/bookImage";
import "@/styles/shelf.css";

/** both are laid out from the book itself (scripts/make-pdfs.mjs); server/downloads.test.ts holds these numbers to the files */
const PDFS = [
  { name: "The complete edition", about: "79 pages, 5.8 MB", file: "/downloads/a-day-in-the-life-of-a-regen-neighborgood.pdf" },
  { name: "The illustrated edition", about: "26 pages, 6.2 MB", file: "/downloads/a-day-in-the-life-illustrated.pdf" },
];

/** how a book is bound: the color of its cloth, which part of its painting stands on the cover, and its title as the cover and the spine letter it */
const BOUND: Record<string, { cloth: string; at: string; title: ReactNode; spine: string }> = {
  neighborgood: {
    cloth: "canopy",
    at: "57.5% 50%",
    title: (
      <>
        A Day in the Life of a ReGen <b>NeighborGood</b>
      </>
    ),
    spine: "A Day in the Life",
  },
  "long-table": {
    cloth: "bark",
    at: "29% 50%",
    title: (
      <>
        <b>The Long Table</b> at Ember Glen
      </>
    ),
    spine: "The Long Table",
  },
};

/** the way into one edition: from its cover, or from the chapter you were in */
function wayInto(slug: string) {
  const edition = getEdition(slug);
  const spreads = edition?.spreads ?? [];
  const place = readPlace(slug, spreads.map((s) => s.id));
  const at = spreads.findIndex((s) => s.id === place.at);
  if (at > 0) {
    const left = minutesFor(spreads.slice(at).reduce((n, s) => n + wordsIn(s.paragraphs), 0));
    return { href: `/book/${slug}?p=${at + 1}`, back: shortName(chapterOf(spreads[at].title).name), time: `${left} min left` };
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

/** the way back to page one, for whoever has a bookmark further in */
const Afresh = ({ slug }: { slug: string }) => (
  <p className="bk-afresh">
    <Link href={`/book/${slug}`} className="mpe-link mpe-link-solo">
      Start at the beginning
    </Link>
  </p>
);

/** A later volume, on a card of its own. One that is held back has a quieter card, and its reason. */
function Volume({ edition, children }: { edition: BookEdition; children?: ReactNode }) {
  const { slug, volume, title, cover, description, withheldNote } = edition;
  const [way] = useState(() => wayInto(slug));
  const held = edition.status === "withheld";
  return (
    <section id={slug} className={`ex-card jr-card ex-left scroll-mt-4 ${held ? "bk-held" : "bk-volume"}`} aria-labelledby={`${slug}-title`}>
      {held ? (
        <figure>
          <img src={cover} srcSet={bookSrcSet(cover)} sizes={bookSizes(560)} width={2816} height={1536} loading="lazy" decoding="async" alt="" />
        </figure>
      ) : (
        <TheBook of={slug} href={way.href} />
      )}
      <div>
        <p className="jr-eyebrow">
          {volume} · {held ? "Held back for now" : edition.subtitle}
        </p>
        <h2 id={`${slug}-title`} className="mpe-display jr-h2">
          {title}
        </h2>
        <p className="bk-about">{description}</p>
        {held ? (
          <p className="bk-held-note">{withheldNote}</p>
        ) : (
          <div className="jr-actions">
            <Way to={way} look="gold" say={`Read ${volume}`} again="Keep reading" arrow />
            {way.back && <Afresh slug={slug} />}
          </div>
        )}
      </div>
      {children}
    </section>
  );
}

/** A book as a thing: cloth spine, painted cover, the edges of its pages. first: it comes with the page. */
function TheBook({ of, href, first }: { of: string; href: string; first?: boolean }) {
  const { cloth, at, title, spine } = BOUND[of];
  const cover = getEdition(of)?.cover;
  return (
    // the buttons beside it say the same thing in words, so this one is for hands and eyes only
    <Link href={href} className={`bk-stage is-${cloth}`} tabIndex={-1} aria-hidden="true">
      <span className="bk-book">
        <span className="bk-shadow" />
        <span className="bk-back" />
        <span className="bk-pages" />
        <span className="bk-spine">
          <span>{spine}</span>
          <i>Cordon</i>
        </span>
        <span className="bk-cover">
          <img
            src={cover}
            srcSet={bookSrcSet(cover)}
            sizes={bookSizes(first ? 800 : 540)}
            width={2816}
            height={1536}
            alt=""
            loading={first ? undefined : "lazy"}
            decoding={first ? "sync" : "async"}
            fetchPriority={first ? "high" : undefined}
            style={{ "--at": at } as CSSProperties}
          />
          <span className="bk-cover-title">{title}</span>
          <span className="bk-cover-by">Rieki Cordon</span>
        </span>
      </span>
    </Link>
  );
}

/** The PDFs. An address opens them at once, however the email about my letters fares. */
function Pdfs() {
  const [open, setOpen] = useState(false);
  const line = useRef<HTMLParagraphElement>(null);
  // the files take the place of the words above the form, so the keyboard goes to them
  useEffect(() => {
    if (open) line.current?.focus();
  }, [open]);

  return (
    <JournalCard id="pdfs" side="right" width={760} eyebrow="Volume I, to keep or print" title="Want the PDFs?" className="bk-pdfs">
      {open ? (
        <div className="bk-files mb-7">
          <p ref={line} tabIndex={-1} role="status" className="jr-hand">
            Here they are. Read them to someone you love.
          </p>
          <ul>
            {PDFS.map((p) => (
              <li key={p.file}>
                <a href={p.file} download target="_blank" rel="noopener noreferrer">
                  <Download className="w-5 h-5" aria-hidden="true" />
                  <span>
                    <b>{p.name}</b>
                    <small>{p.about}</small>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="jr-body">
          <p>
            The whole book is free to read right here, no email needed. If you'd like the files to keep, leave your address
            and they open at once. I'll send you one email too, asking if you want my letters. They come now and then, and
            only if you say yes there.
          </p>
        </div>
      )}
      <LetterForm button={open ? "Send it again" : "Get the PDFs"} then="say yes there and my letters come to you too." onAsk={() => setOpen(true)} />
    </JournalCard>
  );
}

export default function Book() {
  // read once, when the page opens: the bookmark only moves inside the reader
  const [whole] = useState(() => wayInto("neighborgood"));
  const [aloud] = useState(() => wayInto("neighborgood-illustrated"));
  const later = editions.filter((e) => e.volume !== "Volume I");

  return (
    <JournalPage className="bk">
      <JournalHead
        className="bk-head"
        eyebrow="The free book · Volume I"
        title={
          <>
            A day in a village that <span className="mpe-gold-text">works.</span>
          </>
        }
        lede="One full day, sunrise to fire. It's the clearest picture I can paint of the world these games build."
        art={<TheBook of="neighborgood" href={whole.href} first />}
        actions={
          <>
            <Way to={whole} look="gold" say="Read it now" again="Keep reading" arrow />
            <Way to={aloud} look="ghost" say="Read it aloud to a child" again="Keep reading aloud" />
            {whole.back && <Afresh slug="neighborgood" />}
          </>
        }
      >
        <p>
          One book, two ways to read it, both with the watercolors. The complete edition has every chapter. The illustrated
          one tells the same day simply, for reading aloud.
        </p>
        <p>{TERMS}</p>
      </JournalHead>

      {later.map((e, i) => (
        <Volume key={e.slug} edition={e}>
          {i === later.length - 1 && (
            <p className="jr-hand bk-more">
              <span>More days are being written. Want to write one?</span>
              <Link href="/contact" className="mpe-link mpe-link-solo">
                Write to me
              </Link>
            </p>
          )}
        </Volume>
      ))}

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

      <Pdfs />
    </JournalPage>
  );
}
