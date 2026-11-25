/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The paper page: an optional eyebrow, a title, a lead line and a
 * handwritten aside, then whatever the screen puts in it. The width is
 * capped for reading and the padding suits a 390 px phone.
 */

import type { ReactNode } from "react";
import { cx } from "./cx";

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cx("wr-eyebrow", className)}>{children}</p>;
}

/** A handwritten aside, in the river green. */
export function Hand({ children, className, as: Tag = "p" }: { children: ReactNode; className?: string; as?: "p" | "span" | "div" }) {
  return <Tag className={cx("wr-hand", className)}>{children}</Tag>;
}

export interface PageProps {
  eyebrow?: ReactNode;
  title: ReactNode;
  lead?: ReactNode;
  /** a handwritten aside under the lead */
  hand?: ReactNode;
  /** let the page use more width, for a map beside its controls */
  wide?: boolean;
  className?: string;
  children?: ReactNode;
}

export function Page({ eyebrow, title, lead, hand, wide, className, children }: PageProps) {
  return (
    <div className={cx("wr", "wr-page", wide && "wr-page-wide", className)}>
      <header className="wr-page-head">
        {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
        <h1 className="wr-title">{title}</h1>
        {lead ? <p className="wr-lead">{lead}</p> : null}
        {hand ? <Hand>{hand}</Hand> : null}
      </header>
      {children}
    </div>
  );
}
