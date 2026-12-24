/*
 * Off the map: an address that isn't a page, a writing or a book here. The
 * land around the card is still open to plant on, and on a wide screen there
 * is enough of it to walk down from the sky to the first meadows.
 * Rye's voice. No em-dashes.
 */

import type { ReactNode } from "react";
import { Link } from "wouter";
import { ArrowRight } from "lucide-react";
import { JournalHead, JournalPage } from "@/components/journal/Journal";

export default function NotFound({
  eyebrow = "Off the map · 404",
  title = (
    <>
      You've wandered off the <span className="mpe-gold-text">map.</span>
    </>
  ),
  line = "No waypoints out here. The trail is back the other way.",
  way = { href: "/", label: "Back to the trailhead" },
}: {
  eyebrow?: string;
  title?: ReactNode;
  line?: string;
  /** the main way back */
  way?: { href: string; label: string };
}) {
  return (
    <JournalPage className="lost md:!min-h-[175svh]">
      <JournalHead
        eyebrow={eyebrow}
        title={title}
        lede={line}
        actions={
          <>
            <Link href={way.href} className="mpe-btn mpe-btn-gold">
              {way.label}
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link href="/games" className="mpe-btn mpe-btn-ghost">
              See the games in play
            </Link>
          </>
        }
      />
    </JournalPage>
  );
}
