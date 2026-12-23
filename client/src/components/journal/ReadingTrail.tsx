/*
 * How far into a piece you are: a dotted trail along the site bar's lower
 * edge, with the small compass walking it. It measures the words themselves
 * (from the top of the piece to its last line), so the last line is the end of
 * the trail. On a wide screen it also says how long is left.
 */

import { useEffect, useRef, useState, type RefObject } from "react";

/** `done` is what it says when nothing is left to read */
export default function ReadingTrail({ of, minutes, done = "the end" }: { of: RefObject<HTMLElement | null>; minutes?: number; done?: string }) {
  const line = useRef<HTMLSpanElement>(null);
  const compass = useRef<HTMLSpanElement>(null);
  // the words on the trail change a few times a page, never on every scroll
  const [step, setStep] = useState(0);
  const [on, setOn] = useState(false);

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = 0;
      const el = of.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const span = Math.max(1, r.height - window.innerHeight * 0.55);
      const p = Math.min(1, Math.max(0, (window.innerHeight * 0.45 - r.top) / span));
      if (line.current) line.current.style.transform = `scaleX(${p.toFixed(4)})`;
      if (compass.current) compass.current.style.transform = `translate3d(calc(${(p * 100).toFixed(2)}% - ${(p * 14).toFixed(1)}px), 0, 0)`;
      setStep(Math.round(p * 20));
      // it belongs to the words: once the last of them has gone up past the middle of the screen, so has the trail
      setOn(p > 0.005 && r.bottom > window.innerHeight * 0.5);
    };
    const soon = () => {
      if (!raf) raf = requestAnimationFrame(draw);
    };
    draw();
    window.addEventListener("scroll", soon, { passive: true });
    window.addEventListener("resize", soon);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", soon);
      window.removeEventListener("resize", soon);
    };
  }, [of]);

  const left = minutes ? Math.max(0, Math.ceil(minutes * (1 - step / 20))) : 0;
  return (
    <div className={`rt${on ? " is-on" : ""}`} role="progressbar" aria-label="How far you've read" aria-valuemin={0} aria-valuemax={100} aria-valuenow={step * 5}>
      <span ref={line} className="rt-line" />
      <span ref={compass} className="rt-walk">
        <i />
      </span>
      {!!minutes && <span className="rt-left">{left > 0 ? `${left} min left` : done}</span>}
    </div>
  );
}
