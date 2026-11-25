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
}

export function StageNav({ stages, current, base, className }: StageNavProps) {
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
    <nav aria-label="Stages of the rite" className={cx("wr-stagenav-wrap", className)}>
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
