/*
 * /speaking/one-sheet: a single printable page for organizers. Photo, short
 * bio, the three signature talks, a talk to watch, the formats and how to
 * book. "Print or save as PDF" opens the browser's print dialog; the print
 * rules in styles/onesheet.css hide the site around it and fit it to one
 * Letter or A4 page. No em-dashes.
 */

import { useEffect } from "react";
import { Link } from "wouter";
import { ArrowLeft, Printer } from "lucide-react";
import { BOOKING_EMAIL, BOOKING_PATH, SHORT_BIO, SIGNATURE_TALKS } from "@/components/speaking/speakerData";
import "@/styles/onesheet.css";

const SITE = "https://multiplayer.earth";
const WATCH = "youtu.be/XkWgO7bLJxA";
/** the bio opens with his name and what he does, and both already stand above it here, so the sheet starts at its second sentence */
const BIO = SHORT_BIO.slice(SHORT_BIO.indexOf(". ") + 2);

/** the lengths on /speaking's tickets, short enough to sit side by side on paper */
const FORMATS = [
  ["Keynote", "30 to 60 min"],
  ["Workshop", "2 to 4 hours"],
  ["Panel", "45 to 90 min"],
  ["Podcast", "30 to 90 min"],
  ["Intensive", "2 to 5 days"],
];

export default function OneSheet() {
  // the print rules only apply while this page is up
  useEffect(() => {
    document.documentElement.classList.add("mpe-onesheet");
    return () => document.documentElement.classList.remove("mpe-onesheet");
  }, []);

  return (
    <div className="os-wrap">
      <div className="os-tools" role="group" aria-label="One-sheet actions">
        <Link href="/speaking" className="os-back">
          <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Back to speaking
        </Link>
        <button type="button" onClick={() => window.print()} className="mpe-btn mpe-btn-gold">
          <Printer className="w-4 h-4" aria-hidden="true" /> Print or save as PDF
        </button>
      </div>

      <article className="os-sheet" aria-labelledby="os-name">
        <div className="os-top">
          <p>Speaker one-sheet</p>
          <p className="os-brand">
            <span>
              multiplayer<i>.earth</i>
            </span>
            <img src="/images/brand/mark-192.webp" alt="" width={192} height={192} />
          </p>
        </div>

        <header className="os-head">
          <img src="/images/rye-portrait.webp" alt="Portrait of Rye Cordon" width={480} height={893} className="os-photo" fetchPriority="high" />
          <div className="os-who">
            <h1 id="os-name" className="os-name">
              Rye (Rieki) Cordon
            </h1>
            <p className="os-role">Game designer for real-life regenerative villages</p>
          </div>
          <p className="os-bio">{BIO}</p>
        </header>

        <section aria-labelledby="os-talks">
          <h2 id="os-talks" className="os-h2">
            Signature talks
          </h2>
          <ol className="os-talks">
            {SIGNATURE_TALKS.map((t) => (
              <li key={t.title}>
                <h3>{t.title}</h3>
                <p className="os-sub">{t.subtitle}</p>
                <p className="os-desc">{t.description}</p>
              </li>
            ))}
          </ol>
        </section>

        <footer className="os-contact">
          <ul className="os-formats" aria-label="Formats and lengths">
            {FORMATS.map(([name, time]) => (
              <li key={name}>
                <b>{name}</b> {time}
              </li>
            ))}
          </ul>
          <dl className="os-lines">
            <div>
              <dt>Watch</dt>
              <dd>
                <a href={`https://${WATCH}`}>{WATCH}</a>
                <span>Co-Creating a Global Renaissance</span>
                <span>The Conscious Society, Ubud, Bali</span>
              </dd>
            </div>
            <div>
              <dt>Book Rye</dt>
              <dd>
                <a href={`${SITE}${BOOKING_PATH}`}>multiplayer.earth{BOOKING_PATH}</a>
              </dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>
                <a href={`mailto:${BOOKING_EMAIL}`}>{BOOKING_EMAIL}</a>
              </dd>
            </div>
          </dl>
        </footer>
      </article>
    </div>
  );
}
