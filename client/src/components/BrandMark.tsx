/*
 * The multiplayer.earth mark: a glass and crystal seed of life with Earth at
 * the top, opening into a tall arch. The portal's destination changes: each
 * click on the mark turns it to the next regenerative world (a mountain lake
 * village first, then a meadow, a tropical hillside, a temperate village,
 * terraces, the Mediterranean and the coast). The link still goes home.
 * The last world you saw is remembered. Paintings, cut round.
 */

import { useEffect, useState } from "react";

export const WORLDS = ["lake", "meadow", "tropical", "temperate", "terraces", "mediterranean", "coast"] as const;
const KEY = "mpe-portal";
const src = (w: string, n: 96 | 192) => `/images/brand/worlds/${w}-${n}.webp?v=1`;

/** `wordless` is the emblem alone, larger, for the end of a page */
export default function BrandMark({ tagline = true, wordless = false }: { tagline?: boolean; wordless?: boolean }) {
  const [i, setI] = useState(0);
  const [turned, setTurned] = useState(false);
  // a picture that won't come: first the mountain lake, then a small painted sky in its place
  const [failed, setFailed] = useState(0);
  useEffect(() => {
    try {
      const at = WORLDS.indexOf(localStorage.getItem(KEY) as (typeof WORLDS)[number]);
      if (at > 0) setI(at);
    } catch {
      /* storage blocked: the mountain lake */
    }
  }, []);
  const world = failed ? WORLDS[0] : WORLDS[i];
  const next = WORLDS[(i + 1) % WORLDS.length];
  // the next world is fetched when the pointer comes near, so the turn is instant
  const warm = () => {
    const im = new Image();
    im.src = window.devicePixelRatio > 1 ? src(next, 192) : src(next, 96);
  };
  const turn = () => {
    setI((n) => (n + 1) % WORLDS.length);
    setTurned(true);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* storage blocked: it turns for this visit only */
    }
  };
  return (
    <span className={`brand${wordless ? " is-wordless" : ""}`}>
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
          decoding="async"
          data-world={world}
          onPointerEnter={warm}
          onPointerDown={warm}
          onClick={turn}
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
