/*
 * Small pieces for the Play With Me page: watercolor plates, character
 * sheets, price tags and moon phases. Rye's voice. No em-dashes.
 */

import type { CSSProperties, ReactNode } from "react";

/* A watercolor painted straight onto the journal page: the white of the
   painting's paper multiplies into the cream of ours. */
export function Plate({
  src,
  alt,
  className = "",
  position,
  eager,
  children,
}: {
  src: string;
  alt: string;
  className?: string;
  position?: string;
  eager?: boolean;
  children?: ReactNode;
}) {
  return (
    <figure className={`ww-plate ${className}`}>
      <img
        src={src}
        alt={alt}
        width={1100}
        height={600}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        style={position ? { objectPosition: position } : undefined}
      />
      {children}
    </figure>
  );
}

/* "me as" in Rye's hand, then the character's name. */
export function MeAs({ name, color, as: Tag = "h2", id }: { name: string; color: string; as?: "h2" | "h3"; id?: string }) {
  return (
    <Tag id={id} className="ww-meas">
      <span className="mpe-hand ww-meas-hand" style={{ color }}>
        me as
      </span>
      <span className="mpe-display ww-meas-name">{name}</span>
    </Tag>
  );
}

/* A character sheet: the stats of the game you'd be playing with me. */
export function Sheet({ stats, color }: { stats: Array<{ k: string; v: ReactNode }>; color: string }) {
  return (
    <dl className="ww-sheet" style={{ ["--ww-c" as string]: color } as CSSProperties}>
      {stats.map((s) => (
        <div key={s.k}>
          <dt>{s.k}</dt>
          <dd>{s.v}</dd>
        </div>
      ))}
    </dl>
  );
}

/* A paper price tag on a string. */
export function PriceTag({ price, line, className = "" }: { price: string; line: string; className?: string }) {
  return (
    <p className={`ww-tag ${className}`}>
      <span className="ww-tag-hole" aria-hidden="true" />
      <span className="ww-tag-price">{price}</span>
      <span className="ww-tag-line">{line}</span>
    </p>
  );
}

/* The moon at a given phase: 0 is new, 1 is full. Lit from the right. */
export function Moon({ phase, size = 56, className = "" }: { phase: number; size?: number; className?: string }) {
  const r = 22;
  const rx = Math.abs(1 - 2 * phase) * r;
  const lit =
    phase >= 1
      ? null
      : `M0 ${-r} A${r} ${r} 0 0 1 0 ${r} A${rx.toFixed(2)} ${r} 0 0 ${phase > 0.5 ? 1 : 0} 0 ${-r} Z`;
  return (
    <svg className={`ww-moon ${className}`} width={size} height={size} viewBox="-30 -30 60 60" aria-hidden="true">
      <circle r="28" fill="none" stroke="#7a5230" strokeOpacity=".45" strokeWidth=".8" strokeDasharray="1.2 3" />
      <circle r={r} fill="#efe4cc" stroke="#24261d" strokeWidth="1.4" />
      {lit ? <path d={lit} fill="#e8b04a" /> : <circle r={r} fill="#e8b04a" />}
      <circle r={r} fill="none" stroke="#24261d" strokeWidth="1.4" />
    </svg>
  );
}

/* A small sprout tick for lists. */
export function Sprout({ color = "#44702f" }: { color?: string }) {
  return (
    <svg className="ww-sprout" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path d="M9 16V9" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
      <path d="M9 9c0-3.2 2.3-5.4 5.6-5.4 0 3.2-2.3 5.4-5.6 5.4Z" fill={color} />
      <path d="M9 11c0-2.5-1.9-4.2-4.5-4.2 0 2.5 1.9 4.2 4.5 4.2Z" fill="#8fa86a" />
    </svg>
  );
}
