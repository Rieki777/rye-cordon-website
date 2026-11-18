/*
 * The multiplayer.earth mark: a living green globe with flower-of-life
 * meridians, a sprout on top, and three players orbiting it on a tilted
 * ring. Reduced motion: the players hold still.
 */

import { useEffect, useState } from "react";

// a tilted orbit (rx 21, ry 7.1, rotated -18deg) around the globe at (24, 26)
const ORBIT = "M43.97 19.51 A21 7.1 -18 1 1 4.03 32.49 A21 7.1 -18 1 1 43.97 19.51 Z";
const PLAYERS = [
  { r: 3.3, fill: "#e8b04a", begin: "0s", still: [43.97, 19.51] },
  { r: 2.9, fill: "#c8822e", begin: "-4.6s", still: [14.5, 34.5] },
  { r: 2.6, fill: "#f8f2e3", begin: "-9.2s", still: [9.5, 22.5] },
];

export default function BrandMark({ tagline = true }: { tagline?: boolean }) {
  const [still, setStill] = useState(false);
  useEffect(() => {
    setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);
  return (
    <span className="brand">
      <svg className="brand-mark" viewBox="0 0 48 48" width="42" height="42" aria-hidden="true">
        <defs>
          <radialGradient id="brand-earth" cx="38%" cy="32%" r="75%">
            <stop offset="0" stopColor="#8fb36a" />
            <stop offset=".55" stopColor="#4f7a3a" />
            <stop offset="1" stopColor="#2c5450" />
          </radialGradient>
          <clipPath id="brand-globe">
            <circle cx="24" cy="26" r="13" />
          </clipPath>
        </defs>
        <path id="brand-orbit" d={ORBIT} fill="none" stroke="#7a5230" strokeOpacity=".5" strokeWidth="1.3" strokeDasharray="1.5 3" />
        {/* the globe, with flower-of-life meridians */}
        <circle cx="24" cy="26" r="13" fill="url(#brand-earth)" />
        <g clipPath="url(#brand-globe)" fill="none" stroke="#f8f2e3" strokeOpacity=".5" strokeWidth=".8">
          <circle cx="24" cy="26" r="6.5" />
          <circle cx="24" cy="19.5" r="6.5" />
          <circle cx="24" cy="32.5" r="6.5" />
          <circle cx="18.4" cy="22.75" r="6.5" />
          <circle cx="29.6" cy="22.75" r="6.5" />
          <circle cx="18.4" cy="29.25" r="6.5" />
          <circle cx="29.6" cy="29.25" r="6.5" />
        </g>
        <ellipse cx="20" cy="21" rx="5" ry="3" fill="#f8f2e3" opacity=".22" />
        <circle cx="24" cy="26" r="13" fill="none" stroke="#24261d" strokeWidth="1.3" />
        {/* the sprout */}
        <g className="brand-sprout">
          <path d="M24 13 v-5" stroke="#3f6430" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M24 9.5 c-1 -3.5 -4.5 -4.5 -7 -3.5 c1 3 4 4.5 7 3.5z" fill="#6f9a4a" stroke="#24261d" strokeWidth=".7" />
          <path d="M24 8.5 c1 -3.5 4.5 -4.5 7 -3.5 c-1 3 -4 4.5 -7 3.5z" fill="#8fb36a" stroke="#24261d" strokeWidth=".7" />
        </g>
        {/* three players on the orbit */}
        {PLAYERS.map((p) =>
          still ? (
            <circle key={p.fill} cx={p.still[0]} cy={p.still[1]} r={p.r} fill={p.fill} stroke="#24261d" strokeWidth=".9" />
          ) : (
            <circle key={p.fill} r={p.r} fill={p.fill} stroke="#24261d" strokeWidth=".9">
              <animateMotion dur="14s" repeatCount="indefinite" begin={p.begin}>
                <mpath href="#brand-orbit" />
              </animateMotion>
            </circle>
          ),
        )}
      </svg>
      <span className="brand-words">
        <span className="brand-name">
          multiplayer<em>.earth</em>
        </span>
        {tagline && <span className="brand-tag">earth is a multiplayer game</span>}
      </span>
    </span>
  );
}
