/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Cards, chips and stats: the small containers every screen uses.
 */

import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

export interface CardProps extends HTMLAttributes<HTMLElement> {
  tone?: "plain" | "selected" | "gold" | "river";
  as?: "div" | "section" | "article" | "li" | "aside";
}

export function Card({ tone = "plain", as: Tag = "div", className, children, ...rest }: CardProps) {
  return (
    <Tag className={cx("wr-card", tone !== "plain" && `wr-card-${tone}`, className)} {...rest}>
      {children}
    </Tag>
  );
}

export interface ChipProps {
  tone?: "plain" | "forest" | "gold" | "river";
  children: ReactNode;
  className?: string;
  /** makes the chip a button */
  onClick?: () => void;
  /** with onClick: whether the chip is switched on */
  pressed?: boolean;
}

export function Chip({ tone = "plain", children, className, onClick, pressed }: ChipProps) {
  const cls = cx("wr-chip", tone !== "plain" && `wr-chip-${tone}`, className);
  if (onClick) {
    return (
      <button type="button" className={cls} onClick={onClick} aria-pressed={pressed}>
        {children}
      </button>
    );
  }
  return <span className={cls}>{children}</span>;
}

/** A label over a number: "Plants" and "612". */
export function Stat({ label, value, hint, className }: { label: string; value: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <dl className={cx("wr-stat", className)}>
      <dt>{label}</dt>
      <dd>
        {value}
        {hint ? <span className="wr-stat-hint">{hint}</span> : null}
      </dd>
    </dl>
  );
}
