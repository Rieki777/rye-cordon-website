/*
 * Sources: where the numbers on this site come from. The rows are data
 * (data/facts.ts), shared with the words the server writes.
 * Rye's voice. No em-dashes.
 */

import { Link } from "wouter";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { Clearing, JournalCard, JournalHead, JournalPage } from "@/components/journal/Journal";
import { SOURCES, type Source } from "@/data/facts";
import "@/styles/toolkit.css";

/** a heading never breaks inside "co-founded" */
const whole = (s: string) =>
  s.split(/(\S+-\S+)/).map((w, i) =>
    i % 2 ? (
      <span key={i} className="whitespace-nowrap">
        {w}
      </span>
    ) : (
      w
    ),
  );

function Where({ source: s }: { source: Source }) {
  if (!s.href) return null;
  if (!s.href.startsWith("http")) {
    return (
      <Link href={s.href} className="mpe-link mpe-link-solo">
        {s.where}
        <ArrowRight className="w-4 h-4" aria-hidden="true" />
      </Link>
    );
  }
  return (
    <a href={s.href} target="_blank" rel="noopener noreferrer" className="mpe-link mpe-link-solo">
      {s.where}
      <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

export default function Sources() {
  return (
    <JournalPage className="tk-src">
      <JournalHead
        eyebrow="Sources"
        title={
          <>
            The numbers, and <span className="mpe-gold-text">where they live.</span>
          </>
        }
      >
        <p>
          Writing a story, a grant or a stage introduction? Email me at{" "}
          <a href="mailto:rieki@pm.me" className="tk-inline">
            rieki@pm.me
          </a>{" "}
          with what you want to check and your deadline, and I'll send what I have.
        </p>
      </JournalHead>

      <JournalCard width={980} aria-label="The numbers">
        <ul className="tk-ledger">
          {SOURCES.map((s) => (
            <li key={s.claim}>
              <h2 className="mpe-display">{whole(s.claim)}</h2>
              <p>{s.detail}</p>
              <Where source={s} />
            </li>
          ))}
        </ul>
      </JournalCard>

      <Clearing />

      <JournalCard side="right" width={620} title="How it all fits together">
        <p className="tk-about">The years behind these numbers, told in order.</p>
        <div className="tk-do">
          <Link href="/journey" className="mpe-btn mpe-btn-gold">
            Read my full story
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      </JournalCard>
    </JournalPage>
  );
}
