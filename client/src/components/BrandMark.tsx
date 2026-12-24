/*
 * The multiplayer.earth mark: a glass and crystal seed of life with Earth at
 * the top, opening into a tall arch. The portal's destination changes: each
 * press on the mark (or Enter on its link) turns it to the next regenerative
 * world, a mountain lake village first, then a meadow, a tropical hillside, a
 * temperate village, terraces, the Mediterranean and the coast. The link still
 * goes home. The last world you saw is remembered. Paintings, cut round.
 */

import { useEffect, useRef, useState } from "react";

export const WORLDS = ["lake", "meadow", "tropical", "temperate", "terraces", "mediterranean", "coast"] as const;
const KEY = "mpe-portal";
const src = (w: string, n: 96 | 192) => `/images/brand/worlds/${w}-${n}.webp?v=1`;
const after = (i: number) => (i + 1) % WORLDS.length;

/** `wordless` is the emblem alone, larger, for the end of a page */
export default function BrandMark({ tagline = true, wordless = false }: { tagline?: boolean; wordless?: boolean }) {
  const [i, setI] = useState(0);
  const [turned, setTurned] = useState(false);
  // a picture that won't come: first the mountain lake, then a small painted sky in its place
  const [failed, setFailed] = useState(0);
  const box = useRef<HTMLSpanElement>(null);
  const next = useRef<HTMLImageElement | null>(null);
  const world = failed ? WORLDS[0] : WORLDS[i];

  useEffect(() => {
    try {
      const at = WORLDS.indexOf(localStorage.getItem(KEY) as (typeof WORLDS)[number]);
      if (at > 0) setI(at);
    } catch {
      /* storage blocked: the mountain lake */
    }
  }, []);

  // the next world waits behind this one, fetched once the page has all it needs, so the turn never opens on an empty ring
  useEffect(() => {
    const fetchNext = () => {
      const im = new Image();
      im.src = src(WORLDS[after(i)], window.devicePixelRatio > 1 || wordless ? 192 : 96);
      next.current = im;
    };
    let later = 0;
    const soon = () => (later = window.setTimeout(fetchNext, 400));
    if (document.readyState === "complete") soon();
    else window.addEventListener("load", soon, { once: true });
    return () => {
      window.removeEventListener("load", soon);
      window.clearTimeout(later);
    };
  }, [i, wordless]);

  const turn = () => {
    const to = after(i);
    const go = () => {
      setI(to);
      setTurned(true);
      try {
        localStorage.setItem(KEY, WORLDS[to]);
      } catch {
        /* storage blocked: it turns for this visit only */
      }
    };
    // on a slow line, give the picture a moment before turning to it
    void Promise.race([next.current?.decode?.().catch(() => {}), new Promise((done) => window.setTimeout(done, 300))]).then(go);
  };
  // the link around the mark takes the press, so a keyboard turns the portal too
  const pressed = useRef(turn);
  pressed.current = turn;
  useEffect(() => {
    const el = box.current;
    const target = el?.closest("a") ?? el;
    const onPress = (e: Event) => {
      // on the name beside it only a keyboard turns the mark: a pointer has to touch the portal itself
      const mouse = e as MouseEvent;
      if (mouse.detail === 0 || (e.target as Element | null)?.closest(".brand-mark")) pressed.current();
    };
    target?.addEventListener("click", onPress);
    return () => target?.removeEventListener("click", onPress);
  }, []);

  return (
    <span ref={box} className={`brand${wordless ? " is-wordless" : ""}`}>
      {failed > 1 ? (
        <span className="brand-mark brand-sky" aria-hidden="true" />
      ) : (
        <img
          key={world}
          className={`brand-mark${turned ? " is-turning" : ""}`}
          src={src(world, 96)}
          srcSet={`${src(world, 96)} 1x, ${src(world, 192)} 2x`}
          width="46"
          height="46"
          alt=""
          decoding={turned ? "sync" : "async"}
          data-world={world}
          onError={() => setFailed((n) => (WORLDS[i] === WORLDS[0] ? 2 : n + 1))}
        />
      )}
      {!wordless && (
        <span className="brand-words">
          <span className="brand-name">
            multiplayer<em>.earth</em>
          </span>
          {tagline && <span className="brand-tag">earth is a multiplayer game</span>}
        </span>
      )}
    </span>
  );
}
