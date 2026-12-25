/* The celebration: blossom petals on the wind and fireflies rising. It plays once, behind the prize, and then it's gone. */

import { useEffect, useMemo, useState, type CSSProperties } from "react";

const PETALS = ["#ffd6e4", "#ffc2d6", "#fff1f5", "#ffe2cf", "#f7c6e8", "#ffffff"];
const LEAVES = ["#a8d08a", "#8cc47a", "#c5dd8f"];
const LASTS = 15500;

function Petal({ color, leaf }: { color: string; leaf: boolean }) {
  return leaf ? (
    <svg viewBox="0 0 20 32" width="100%" height="100%">
      <path d="M10 1 C18 9 18 22 10 31 C2 22 2 9 10 1 Z" fill={color} />
      <path d="M10 4 L10 29 M10 12 L14 9 M10 18 L6 15 M10 23 L14 20" stroke="#5f8f4a" strokeWidth="0.8" fill="none" opacity="0.6" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" width="100%" height="100%">
      <path d="M12 23 C3 17 2 7 7 2 C9 5 11 5 12 3 C13 5 15 5 17 2 C22 7 21 17 12 23 Z" fill={color} stroke="rgba(150,80,110,.35)" strokeWidth="0.7" />
      <path d="M12 21 C11 15 11 9 12 5" stroke="#e79ab6" strokeWidth="0.6" fill="none" opacity="0.5" />
    </svg>
  );
}

export default function Celebration() {
  const [over, setOver] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setOver(true), LASTS);
    return () => window.clearTimeout(t);
  }, []);
  // a phone gets a lighter shower: fewer things to move, over fewer pixels
  const small = useMemo(() => window.innerWidth < 640, []);
  const petals = useMemo(
    () =>
      Array.from({ length: small ? 30 : 56 }, (_, i) => {
        const leaf = i % 6 === 0;
        return {
          leaf,
          color: leaf ? LEAVES[i % LEAVES.length] : PETALS[i % PETALS.length],
          left: Math.random() * 100,
          size: leaf ? 16 + Math.random() * 10 : 15 + Math.random() * 13,
          delay: Math.random() * 3.2,
          fall: 7 + Math.random() * 5,
          sway: 2.2 + Math.random() * 1.8,
          swayBy: 30 + Math.random() * 60,
          tumble: 2.5 + Math.random() * 3,
          wind: (Math.random() - 0.3) * 160,
        };
      }),
    [small],
  );
  const flies = useMemo(
    () =>
      Array.from({ length: small ? 22 : 44 }, () => ({
        left: 4 + Math.random() * 92,
        bottom: Math.random() * 45,
        size: 7 + Math.random() * 6,
        delay: Math.random() * 3,
        dur: 4.5 + Math.random() * 3.5,
        rise: 25 + Math.random() * 40,
        drift: (Math.random() - 0.5) * 120,
        blink: 0.9 + Math.random() * 1.4,
      })),
    [small],
  );
  if (over) return null;
  return (
    <div className="gf-celebrate" aria-hidden="true">
      {petals.map((p, i) => (
        <span key={`p${i}`} className="gf-petal-fall" style={{ left: `${p.left}%`, animationDelay: `${p.delay}s`, animationDuration: `${p.fall}s`, "--wind": `${p.wind}px` } as CSSProperties}>
          <span className="gf-petal-sway" style={{ animationDuration: `${p.sway}s`, "--sway": `${p.swayBy}px` } as CSSProperties}>
            <span className="gf-petal-tumble" style={{ width: p.size, height: p.leaf ? p.size * 1.5 : p.size, animationDuration: `${p.tumble}s` }}>
              <Petal color={p.color} leaf={p.leaf} />
            </span>
          </span>
        </span>
      ))}
      {flies.map((f, i) => (
        <span
          key={`f${i}`}
          className="gf-firefly"
          style={{ left: `${f.left}%`, bottom: `${f.bottom}%`, width: f.size, height: f.size, animationDelay: `${f.delay}s`, animationDuration: `${f.dur}s`, "--blink": `${f.blink}s`, "--rise": `-${f.rise}vh`, "--drift": `${f.drift}px` } as CSSProperties}
        />
      ))}
    </div>
  );
}
