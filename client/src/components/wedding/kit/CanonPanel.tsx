/** @jsxRuntime automatic @jsxImportSource react */
/*
 * "See the direct canon": a closed panel that shows how the books themselves
 * frame a teaching. A short paraphrase, at most two short quotes, the book
 * and chapter, and the line that sends the reader to the books.
 */

import { CANON_FOOT, type CanonPanel as CanonData } from "@shared/wedding/canon";
import { cx } from "./cx";

export interface CanonPanelProps {
  panel: CanonData;
  className?: string;
}

export function CanonPanel({ panel, className }: CanonPanelProps) {
  const quotes = (panel.quotes ?? []).slice(0, 2);
  return (
    <details className={cx("wr-canon", className)}>
      <summary>See the direct canon</summary>
      <div className="wr-canon-body">
        {panel.paraphrase.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
        {quotes.map((q, i) => (
          <blockquote key={i} className="wr-canon-quote">
            {q}
          </blockquote>
        ))}
        <ul className="wr-canon-sources" aria-label="Sources">
          {panel.source.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ul>
        <p className="wr-canon-foot">{CANON_FOOT}</p>
      </div>
    </details>
  );
}
