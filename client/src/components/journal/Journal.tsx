/*
 * The field journal's page kit: what every painted page is made of. A page is
 * a title card and more cards with open land between them (to plant in), and
 * pictures taped, framed or painted onto the paper.
 * Styles: styles/journal.css. Rye's voice. No em-dashes.
 */

import type { CSSProperties, ReactNode } from "react";
import YouTubeFacade from "@/components/YouTubeFacade";
import "@/styles/journal.css";

/**
 * The cards of a page, over the painted world (the layout paints it, see
 * living/world.ts for which painting stands behind which page). Put one
 * <Clearing /> between two cards in the middle, where the meadows are: on a
 * phone it is the open land to plant in (a wide screen has land beside the
 * cards, so it folds away there).
 */
export function JournalPage({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className="mpe">
      <div className={`ex-wrap jr ${className}`}>{children}</div>
    </div>
  );
}

/** The small typed line over a title. */
export function Eyebrow({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`jr-eyebrow ${className}`}>{children}</p>;
}

/** A page's title card. `art` sits beside the words on a wide screen and over them on a phone. */
export function JournalHead({
  eyebrow,
  title,
  lede,
  children,
  actions,
  art,
  className = "",
}: {
  eyebrow: ReactNode;
  title: ReactNode;
  lede?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  art?: ReactNode;
  className?: string;
}) {
  return (
    <header className={`ex-card jr-head${art ? " has-art" : ""} ${className}`}>
      <span className="jr-tape" aria-hidden="true" />
      <div className="jr-head-words">
        <Eyebrow>{eyebrow}</Eyebrow>
        <h1 className="mpe-display jr-h1">{title}</h1>
        {lede && <p className="mpe-serif-italic jr-lede">{lede}</p>}
        {children && <div className="jr-body">{children}</div>}
        {actions && <div className="jr-actions">{actions}</div>}
      </div>
      {art && <div className="jr-head-art">{art}</div>}
    </header>
  );
}

/** A card on the painting. On a wide screen it can lean left or right, leaving land open beside it. */
export function JournalCard({
  id,
  eyebrow,
  title,
  intro,
  side = "center",
  width = 980,
  className = "",
  children,
  "aria-label": ariaLabel,
}: {
  id?: string;
  eyebrow?: ReactNode;
  title?: ReactNode;
  intro?: ReactNode;
  side?: "left" | "right" | "center";
  width?: number;
  className?: string;
  children?: ReactNode;
  "aria-label"?: string;
}) {
  return (
    <section
      id={id}
      aria-label={ariaLabel}
      className={`ex-card jr-card ex-${side} scroll-mt-4 ${className}`}
      style={{ ["--ex-w" as string]: `${width / 16}rem` } as CSSProperties}
    >
      {(eyebrow || title || intro) && (
        <div className="jr-card-head">
          {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
          {title && <h2 className="mpe-display jr-h2">{title}</h2>}
          {intro && <div className="jr-body">{intro}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

type Pic = { src: string; srcSet?: string; sizes?: string; alt: string; width: number; height: number; eager?: boolean; position?: string };

const picture = ({ src, srcSet, sizes, alt, width, height, eager, position }: Pic) => (
  <img
    src={src}
    srcSet={srcSet}
    sizes={sizes}
    alt={alt}
    width={width}
    height={height}
    loading={eager ? "eager" : "lazy"}
    // a page's first picture comes with the page: left to "async", a busy computer shows its empty frame for a second or two
    decoding={eager ? "sync" : "async"}
    fetchPriority={eager ? "high" : undefined}
    style={position ? { objectPosition: position } : undefined}
  />
);

/** A photo taped into the journal, with a line in Rye's hand under it. */
export function Polaroid({ caption, tilt = -2, className = "", ...pic }: Pic & { caption?: ReactNode; tilt?: number; className?: string }) {
  return (
    <figure className={`jr-polaroid ${className}`} style={{ ["--tilt" as string]: `${tilt}deg` } as CSSProperties}>
      {picture(pic)}
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

/** A watercolor painted straight onto the page: the white of its own paper turns into the cream of ours. */
export function Plate({ className = "", children, ...pic }: Pic & { className?: string; children?: ReactNode }) {
  return (
    <figure className={`jr-plate ${className}`}>
      {picture(pic)}
      {children}
    </figure>
  );
}

/** A film: a still and a play button. Nothing is asked of YouTube's player until it is pressed. */
export function Film({
  id,
  title,
  note,
  hd = false,
  still,
  heading,
  silent = false,
  className = "",
}: {
  id: string;
  title: string;
  note?: ReactNode;
  hd?: boolean;
  /** which of YouTube's stills to show ("max" needs a video that has one) */
  still?: "hq" | "sd" | "max";
  /** show the title under the film as a heading of this level, or as plain words */
  heading?: "h3" | "p";
  /** no title under it: the card already says what it is */
  silent?: boolean;
  className?: string;
}) {
  const Title = heading ?? "p";
  return (
    <figure className={`jr-film ${className}`}>
      <div className="jr-film-screen">
        <YouTubeFacade id={id} title={title} still={still ?? (hd ? "max" : "hq")} />
      </div>
      {!silent && (
        <figcaption>
          <Title className="jr-film-title">{title}</Title>
          {note && <span className="jr-film-note">{note}</span>}
        </figcaption>
      )}
    </figure>
  );
}

/** A small sprout tick, for lists of what you get. */
export function Ticks({ items, className = "" }: { items: ReactNode[]; className?: string }) {
  return (
    <ul className={`jr-ticks ${className}`}>
      {items.map((item, i) => (
        <li key={i}>
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <path d="M9 16V9" stroke="#44702f" strokeWidth="1.6" strokeLinecap="round" />
            <path d="M9 9c0-3.2 2.3-5.4 5.6-5.4 0 3.2-2.3 5.4-5.6 5.4Z" fill="#44702f" />
            <path d="M9 11c0-2.5-1.9-4.2-4.5-4.2 0 2.5 1.9 4.2 4.5 4.2Z" fill="#8fa86a" />
          </svg>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export { default as Clearing } from "@/components/living/Clearing";
