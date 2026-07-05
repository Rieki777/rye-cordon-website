/*
 * Floating particles: leaves, seeds, and light orbs that drift at different
 * speeds as the user scrolls, creating depth against watercolor backgrounds.
 * Subtle, not distracting. Performance-optimized with CSS animations.
 */

import { useMemo } from "react";

interface Particle {
  id: number;
  type: "leaf" | "seed" | "orb";
  size: number;
  x: number;
  y: number;
  duration: number;
  delay: number;
  opacity: number;
  drift: number;
}

function generateParticles(count: number): Particle[] {
  const particles: Particle[] = [];
  const types: Particle["type"][] = ["leaf", "seed", "orb"];
  for (let i = 0; i < count; i++) {
    particles.push({
      id: i,
      type: types[i % 3],
      size: 4 + Math.random() * 10,
      x: Math.random() * 100,
      y: Math.random() * 100,
      duration: 15 + Math.random() * 25,
      delay: Math.random() * -20,
      opacity: 0.15 + Math.random() * 0.25,
      drift: -20 + Math.random() * 40,
    });
  }
  return particles;
}

function LeafSVG({ size, opacity }: { size: number; opacity: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      style={{ opacity }}
    >
      <path
        d="M17 8C8 10 5.9 16.17 3.82 21.34l1.89.66.95-2.3c.48.17.98.3 1.34.3C19 20 22 3 22 3c-1 2-8 2.25-13 3.25S2 11.5 2 13.5s1.75 3.75 1.75 3.75"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-emerald-deep/60"
      />
    </svg>
  );
}

function SeedSVG({ size, opacity }: { size: number; opacity: number }) {
  return (
    <svg
      width={size}
      height={size * 0.6}
      viewBox="0 0 16 10"
      style={{ opacity }}
    >
      <ellipse
        cx="8"
        cy="5"
        rx="7"
        ry="4"
        className="fill-gold-warm/40"
      />
    </svg>
  );
}

function OrbSVG({ size, opacity }: { size: number; opacity: number }) {
  return (
    <div
      className="rounded-full bg-gold-warm/30"
      style={{
        width: size * 0.5,
        height: size * 0.5,
        opacity,
        filter: `blur(${size * 0.15}px)`,
      }}
    />
  );
}

export default function FloatingParticles({ count = 12 }: { count?: number }) {
  const particles = useMemo(() => generateParticles(count), [count]);

  return (
    <div className="fixed inset-0 pointer-events-none z-[1] overflow-hidden" aria-hidden="true">
      {particles.map((p) => (
        <div
          key={p.id}
          className="absolute animate-float-particle"
          style={{
            left: `${p.x}%`,
            top: `${p.y}%`,
            animationDuration: `${p.duration}s`,
            animationDelay: `${p.delay}s`,
            ["--drift" as string]: `${p.drift}px`,
          }}
        >
          {p.type === "leaf" && <LeafSVG size={p.size} opacity={p.opacity} />}
          {p.type === "seed" && <SeedSVG size={p.size} opacity={p.opacity} />}
          {p.type === "orb" && <OrbSVG size={p.size} opacity={p.opacity} />}
        </div>
      ))}
    </div>
  );
}
