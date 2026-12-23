/*
 * /speaking/one-sheet: a single printable page for organizers. Photo, short
 * bio, the three signature talks and how to book. "Print or save as PDF"
 * opens the browser's print dialog; the print CSS at the end of index.css
 * hides the site chrome and fits it to one Letter or A4 page. No em-dashes.
 */

import { useEffect } from "react";
import { Link } from "wouter";
import { ArrowLeft, Printer } from "lucide-react";
import { BOOKING_EMAIL, BOOKING_PATH, SHORT_BIO, SIGNATURE_TALKS } from "@/components/speaking/speakerData";
import "@/styles/onesheet.css";

const SITE = "https://multiplayer.earth";

export default function OneSheet() {
  useEffect(() => {
    document.documentElement.classList.add("mpe-onesheet");
    return () => document.documentElement.classList.remove("mpe-onesheet");
  }, []);

  return (
    <div className="os-wrap">
      <div className="os-tools" role="group" aria-label="One-sheet actions">
        <Link href="/speaking" className="os-tool-link">
          <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Back to speaking
        </Link>
        <button type="button" onClick={() => window.print()} className="sk-btn sk-btn-solid">
          <Printer className="w-4 h-4" aria-hidden="true" /> Print or save as PDF
        </button>
      </div>

      <article className="os-sheet" aria-labelledby="os-name">
        <header className="os-head">
          <img
            src="/images/rye-portrait.webp"
            alt="Portrait of Rye Cordon"
            width={480}
            height={893}
            className="os-photo"
          />
          <div className="os-intro">
            <p className="os-eyebrow">Speaker one-sheet</p>
            <h1 id="os-name" className="os-name">
              Rye (Rieki) Cordon
            </h1>
            <p className="os-role">Game designer for real-life regenerative villages</p>
            <p className="os-bio">{SHORT_BIO}</p>
          </div>
        </header>

        <section aria-labelledby="os-talks" className="os-talks">
          <h2 id="os-talks" className="os-h2">
            Signature talks
          </h2>
          <ol>
            {SIGNATURE_TALKS.map((t) => (
              <li key={t.title}>
                <h3 className="os-talk-title">{t.title}</h3>
                <p className="os-talk-sub">{t.subtitle}</p>
                <p className="os-talk-desc">{t.description}</p>
              </li>
            ))}
          </ol>
        </section>

        <footer className="os-contact" aria-label="Booking">
          <h2 className="os-h2">Book Rye</h2>
          <dl>
            <div>
              <dt>Booking form</dt>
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
            <div>
              <dt>More</dt>
              <dd>
                <a href={`${SITE}/speaking`}>multiplayer.earth/speaking</a>
              </dd>
            </div>
          </dl>
          <p className="os-formats">Keynotes, workshops, panels, podcasts and multi-day intensives.</p>
        </footer>
      </article>
    </div>
  );
}
