/*
 * The wheel's own screen: the tag, the wheel, one button. The prize opens over
 * the lower half of the wheel, so the crystal and the slice it chose stay in
 * sight. Nothing here scrolls the visitor away from it.
 */

import { useEffect, useRef, useState } from "react";
import { Bow } from "./art";
import Celebration from "./Celebration";
import { GiftTitle } from "./GiftHead";
import { DEFAULT_CLOSING, fairPick, landingRotation, lockKey, progressKey, readProgress, readSpin, vault, weightedPick, weightsOf, type GiftConfig, type SpinRecord } from "./giftLink";
import { capital, spinWord } from "./rules";
import { stepTitle, useArrive, useCalm } from "./steps";
import Wheel, { COLORS, type WheelHandle } from "./Wheel";

/** how long the winning slice shines alone before its present arrives */
const GLOW_MS = 1050;
/** a prize just opened ignores presses this long, so a second tap meant for the wheel can't give it away */
const HANDS_OFF_MS = 900;

const FIRST = "The wheel has spoken";
/** what the card says over each spin: plain the first time, and more certain each time a rigged wheel lands the same */
function spokenLine(results: SpinRecord[], spins: number): string {
  const k = results.length - 1;
  const same = results.filter((r) => r.index === results[k].index).length;
  if (same === 2) return "The wheel insists";
  if (same >= 3) return "The wheel will not be argued with";
  return spins > 1 ? `Spin ${k + 1} of ${spins}` : FIRST;
}

type Saved = { results: SpinRecord[]; kept: SpinRecord | null };
/** a gift already spun in this browser picks up where it was: the kept prize, or the spins taken so far */
function savedFor(gift: GiftConfig): Saved {
  const n = gift.options.length;
  const kept = readSpin(gift.id);
  if (kept && kept.index < n) return { results: [kept], kept };
  return { results: readProgress(gift.id).filter((r) => r.index < n), kept: null };
}

export default function WheelStage({ gift, spins = 1, test = false, arriving = false }: { gift: GiftConfig; spins?: number; test?: boolean; arriving?: boolean }) {
  const calm = useCalm();
  const n = gift.options.length;
  const [saved] = useState<Saved>(() => (test ? { results: [], kept: null } : savedFor(gift)));
  const [results, setResults] = useState(saved.results);
  const [kept, setKept] = useState(saved.kept);
  const [rotation, setRotation] = useState(() => {
    const last = saved.results[saved.results.length - 1];
    // fresh, the first slice hangs straight under the crystal; otherwise the one it landed on
    return last ? landingRotation(0, last.index, n) % 360 : -180 / n;
  });
  // rest: waiting for a hand. turning, then glow: the slice shines. open: the prize is out.
  const [phase, setPhase] = useState<"rest" | "turning" | "glow" | "open">(saved.results.length ? "open" : "rest");
  // the wrapping and the petals are for a prize won now, never for one looked at again
  const [fresh, setFresh] = useState(false);

  const stage = useRef<HTMLDivElement>(null);
  const wheel = useRef<WheelHandle>(null);
  const prize = useRef<HTMLHeadingElement>(null);
  const title = useArrive<HTMLHeadingElement>(arriving);
  const glow = useRef(0);
  const openedAt = useRef(-Infinity);
  const opening = useRef(false);
  useEffect(() => () => window.clearTimeout(glow.current), []);
  // a prize won now takes the focus once its card is on the page; a return visit leaves the focus alone
  useEffect(() => {
    if (phase !== "open" || !opening.current) return;
    opening.current = false;
    prize.current?.focus({ preventScroll: true });
  }, [phase]);

  const latest = results[results.length - 1];
  const shown = kept ?? latest;
  const left = spins - results.length;
  const deciding = !test && !kept && left > 0;

  const keep = () => {
    if (!latest || performance.now() - openedAt.current < HANDS_OFF_MS) return;
    vault.set(lockKey(gift.id), latest);
    setKept(latest);
    prize.current?.focus({ preventScroll: true });
    // whoever scrolled down to press gets the crystal and the winning slice back, for the picture they send
    stage.current?.scrollIntoView({ behavior: calm ? "instant" : "smooth", block: "start" });
  };

  const spin = () => {
    if (phase === "turning" || phase === "glow") return;
    if (!test && (kept || left <= 0)) return;
    if (phase === "open" && performance.now() - openedAt.current < HANDS_OFF_MS) return;
    const w = weightsOf(gift);
    const index = gift.rig ?? (new Set(w).size > 1 ? weightedPick(w) : fairPick(n));
    const record: SpinRecord = { index, label: gift.options[index], at: Date.now() };
    const next = test ? [record] : [...results, record];
    // keep it or spin again: spinning again gives up what is showing, and the last spin is final
    const settled = next.length >= spins;
    // written before the wheel turns, so a reload mid-spin cannot buy another try
    if (!test) {
      vault.set(progressKey(gift.id), { results: next });
      if (settled) vault.set(lockKey(gift.id), record);
    }
    const to = landingRotation(rotation, index, n);
    setPhase("turning");
    setRotation(to);
    if (!test) stage.current?.scrollIntoView({ behavior: calm ? "instant" : "smooth", block: "start" });
    // the pressed button is gone: the title holds the keyboard's place until the prize has one
    title.current?.focus({ preventScroll: true });
    wheel.current?.spin(rotation, to, () => {
      setResults(next);
      setPhase("glow");
      if (!calm) navigator.vibrate?.([18, 50, 36]);
      glow.current = window.setTimeout(() => {
        openedAt.current = performance.now();
        opening.current = true;
        setFresh(true);
        setPhase("open");
        if (settled && !test) setKept(record);
      }, GLOW_MS);
    });
  };

  const open = phase === "open" && !!shown;
  const said = open ? spokenLine(results, kept ? 1 : spins) : "";
  const line = test ? "Test result" : !kept ? said : said === FIRST ? "Yours to keep" : `${said}. Yours to keep`;
  const Title = (test ? "p" : "h1") as "h1";
  return (
    <>
      <div ref={stage} className={`gf-stage${test ? " is-test" : ""}`}>
        <div className="gf-tag">
          <Title ref={title} {...stepTitle} className="gf-elven gf-tag-title">
            <GiftTitle gift={gift} />
          </Title>
          {!test && spins > 1 && (
            <div className="gf-seeds" role="img" aria-label={kept ? "Your spins are done" : `${Math.max(0, left)} of ${spins} spins left`}>
              {Array.from({ length: spins }, (_, i) => (
                <span key={i} className={`gf-seed${!kept && i >= results.length ? " is-won" : " is-spent"}`} />
              ))}
            </div>
          )}
        </div>

        <div className="gf-wheel-place">
          <Wheel ref={wheel} options={gift.options} rotation={rotation} calm={calm} won={(phase === "glow" || phase === "open") && shown ? (phase === "glow" ? latest.index : shown.index) : null} />
        </div>

        <p role="status" className="sr-only">
          {phase === "turning" ? "The wheel is turning." : ""}
        </p>

        {open ? (
          <section key={shown.at} className={`gf-prize${fresh ? " is-fresh" : ""}`} aria-labelledby="gf-prize-name">
            <div className="gf-prize-card">
              <span className="gf-ribbon" aria-hidden="true" />
              <p className="jr-eyebrow gf-eyebrow">
                {line}
              </p>
              <h2 ref={prize} id="gf-prize-name" {...stepTitle} className={`gf-elven gf-prize-name${shown.label.length > 26 ? " is-long" : ""}`}>
                {shown.label}
              </h2>
              {gift.notes?.[shown.index] && <p className="mpe-serif-italic gf-prize-note">{gift.notes[shown.index]}</p>}
              {(kept || test) && <p className="jr-hand gf-closing">{gift.closing || DEFAULT_CLOSING}</p>}
              {deciding && (
                <div className="gf-choice is-pair">
                  <button type="button" className="mpe-btn mpe-btn-gold" onClick={keep}>
                    Keep it
                  </button>
                  <button type="button" className="mpe-btn mpe-btn-ghost" onClick={spin}>
                    Give it up and spin again
                  </button>
                  <p className="gf-small">{left === 1 ? "One spin left, and it's final: what it lands on is yours." : `${capital(spinWord(left))} left. The last one is final.`}</p>
                </div>
              )}
              {test && (
                <div className="gf-choice">
                  <button type="button" className="mpe-btn mpe-btn-gold" onClick={spin}>
                    Test spin
                  </button>
                </div>
              )}
              {fresh && !calm && (
                <div className="gf-wrap" aria-hidden="true">
                  <span className="gf-wrap-half is-l" />
                  <span className="gf-wrap-half is-r" />
                </div>
              )}
            </div>
            {fresh && !calm && <Bow className="is-untying" />}
          </section>
        ) : (
          <div className="gf-press">
            <button type="button" className="mpe-btn mpe-btn-gold gf-spin" onClick={spin} aria-disabled={phase !== "rest" || undefined}>
              {phase === "rest" ? (test ? "Test spin" : "Spin the wheel") : "Round it goes"}
            </button>
          </div>
        )}
      </div>

      {!test && (
        <section className="gf-list" aria-labelledby="gf-list-title">
          <h2 id="gf-list-title" className="jr-eyebrow">
            On the wheel
          </h2>
          <ul>
            {gift.options.map((o, i) => (
              <li key={i} className={open && shown.index === i ? "is-won" : undefined}>
                <i style={{ background: COLORS[i % COLORS.length] }} aria-hidden="true" />
                {o}
              </li>
            ))}
          </ul>
        </section>
      )}
      {open && fresh && !calm && (kept || test) && <Celebration key={shown.at} />}
    </>
  );
}
