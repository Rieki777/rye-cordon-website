/*
 * A gift. Someone is sent a link, plays a small game for their spins, and wins
 * a prize off the wheel. The wheel can be rigged: it still spins the full show,
 * then lands somewhere inside the chosen slice (never dead center, so it reads
 * as luck).
 *
 * /gift and /gift1 each start with a wheel of their own; a link (#g=...) carries
 * another. /gift?admin=1 opens the panel that edits one and makes its link.
 * One gift per browser: the result is kept under the gift's id. Clearing site
 * data spins again; it is a toy lock, not a vault.
 * Rye's voice. No em-dashes, no exclamation marks.
 */

import { lazy, Suspense, useEffect, useState } from "react";
import Gate from "@/components/gift/Gate";
import { Present } from "@/components/gift/GiftHead";
import { carriesGift, giftFromLocation, readSeeds, readSpin, turnsOf, type GiftConfig } from "@/components/gift/giftLink";
import { MAX_SEEDS } from "@/components/gift/rules";
import WheelStage from "@/components/gift/WheelStage";
import "@/styles/journal.css";
import "@/styles/gift.css";

const Admin = lazy(() => import("@/components/gift/Admin"));

// the title's face starts on its way with the page's own code, before the first paint asks for it
if (typeof document !== "undefined") void document.fonts?.load("700 20px 'Cinzel Decorative'").catch(() => undefined);

/** how many spins this browser has: from the games already played, or one when there are none; null while a game is still to play */
function spinsFor(gift: GiftConfig): number | null {
  if (gift.play === false) return 1;
  const cap = turnsOf(gift) * MAX_SEEDS;
  const s = readSeeds(gift.id);
  const spins = Math.max(1, Math.min(cap, s?.seeds ?? 1));
  if (readSpin(gift.id)) return spins;
  // every turn played and its harvest put away: on to the wheel. Otherwise the gate picks up where it was.
  return s && !s.open && (s.played ?? 1) >= turnsOf(gift) ? spins : null;
}

function Playing({ gift }: { gift: GiftConfig }) {
  const [spins, setSpins] = useState(() => spinsFor(gift));
  // whether the wheel was reached just now, from the games: then its title takes the focus
  const [arriving, setArriving] = useState(false);
  if (spins !== null) return <WheelStage gift={gift} spins={spins} arriving={arriving} />;
  return (
    <Gate
      gift={gift}
      onSeeds={(n) => {
        setArriving(true);
        setSpins(n);
      }}
    />
  );
}

export default function Gift() {
  const [admin] = useState(() => new URLSearchParams(window.location.search).has("admin"));
  const [here, setHere] = useState(() => ({ gift: giftFromLocation(), hash: carriesGift(window.location.hash) ? window.location.hash : "" }));

  // a link pasted over another one is a different gift: start it from its own beginning. "Skip to content" also
  // changes the hash: put the gift's own back, so a reload never lands on a different wheel.
  useEffect(() => {
    const onHash = () => {
      const hash = window.location.hash;
      if (carriesGift(hash)) setHere({ gift: giftFromLocation(), hash });
      else if (here.hash) history.replaceState(history.state, "", here.hash);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [here.hash]);

  return (
    <div className="mpe">
      <div className="ex-wrap gf">
        {admin ? (
          <Suspense fallback={<div className="ex-card gf-card gf-wait" aria-busy="true" />}>
            <Admin />
          </Suspense>
        ) : here.gift === "broken" ? (
          <div className="gf-lost">
            <Present
              title={
                <>
                  This link got <span className="gf-accent">cut short</span>
                </>
              }
            >
              <p>The end of it went missing on its way to you. Ask for your gift link again, and open the whole thing.</p>
              <p>Nothing has been spun, so your gift is still waiting.</p>
            </Present>
          </div>
        ) : (
          <Playing key={here.hash} gift={here.gift} />
        )}
      </div>
    </div>
  );
}
