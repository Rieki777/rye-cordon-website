/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The stages as a row of links. On a phone the row scrolls sideways and
 * keeps the current stage in view. The current link carries aria-current.
 */

import { useEffect, useRef } from "react";
import { Link } from "wouter";
import type { Stage, StageId } from "@shared/wedding/stages";
import { cx } from "./cx";

export interface StageNavProps {
  stages: Stage[];
  current: StageId;
  /** the wedding's own address, such as /w/abc123 */
  base: string;
  className?: string;
  /** what a screen reader calls the row; "Stages of the rite" when none is given */
  label?: string;
}

export function StageNav({ stages, current, base, className, label = "Stages of the rite" }: StageNavProps) {
  const list = useRef<HTMLOListElement>(null);
  const root = base.replace(/\/+$/, "");

  // bring the current stage to the middle of the row, without moving the page
  useEffect(() => {
    const ol = list.current;
    const here = ol?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!ol || !here) return;
    ol.scrollLeft = here.offsetLeft - (ol.clientWidth - here.offsetWidth) / 2;
  }, [current]);

  return (
    <nav aria-label={label} className={cx("wr-stagenav-wrap", className)}>
      <ol ref={list} className={cx("wr-stagenav")}>
        {stages.map((s) => (
          <li key={s.id}>
            <Link href={`${root}/${s.id}`} className="wr-stage-link" aria-current={s.id === current ? "page" : undefined}>
              {s.title}
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}
