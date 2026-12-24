/** @jsxRuntime automatic @jsxImportSource react */
/*
 * What someone's words will read like once the addresses are out, shown while
 * they can still be changed (space-49). The cleaner is the server's own, so
 * this is exactly what the others will read. Nothing is drawn while nothing is
 * taken out, and the button stays as it was. `lead` says what goes, where that
 * is less than the public cleaner takes.
 */

import { Notice } from "@/components/wedding/kit";
import { TAKEN_OUT, whatStays } from "@shared/wedding/commons";

export interface Words {
  /** how the words are called in a sentence: "The name", "The few words" */
  what: string;
  typed: string;
  /** the same words, through the cleaner the server uses for them */
  cleaned: string;
}

export function TakenOut({ words, lead = TAKEN_OUT, className = "mt-4" }: { words: Words[]; lead?: string; className?: string }) {
  const cut = words.map((w) => ({ what: w.what, stays: whatStays(w.typed, w.cleaned) })).filter((w): w is { what: string; stays: string } => w.stays !== null);
  return (
    <>
      <p role="status" className="sr-only">
        {cut.length ? lead : ""}
      </p>
      {cut.length ? (
        <Notice tone="ask" title={false} className={className}>
          <p className="m-0">{lead}</p>
          {cut.map((w) => (
            <p key={w.what} className="mb-0 mt-2 whitespace-pre-line">
              {w.stays ? (
                <>
                  {w.what} will read: <strong>{w.stays}</strong>
                </>
              ) : (
                `${w.what} would be left empty.`
              )}
            </p>
          ))}
        </Notice>
      ) : null}
    </>
  );
}
