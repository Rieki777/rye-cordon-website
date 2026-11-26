/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The stages as a row of links. On a phone the row scrolls sideways, fades
 * at an edge that has more past it, and brings the current stage into view.
 * The current link carries aria-current.
 */

import { useCallback, useEffect, useRef, useState } from "react";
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
  /** called when a person reaches for a stage (hover, focus or touch), so its code can be fetched ahead of the tap */
  onIntent?: (id: StageId) => void;
}

export function StageNav({ stages, current, base, className, label = "Stages of the rite", onIntent }: StageNavProps) {
  const list = useRef<HTMLOListElement>(null);
  const root = base.replace(/\/+$/, "");
  const [more, setMore] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const ol = list.current;
    if (!ol) return;
    const left = ol.scrollLeft > 4;
    const right = ol.scrollLeft + ol.clientWidth < ol.scrollWidth - 4;
    setMore((m) => (m.left === left && m.right === right ? m : { left, right }));
  }, []);

  // bring the current stage to the middle of the row, without moving the page
  useEffect(() => {
    const ol = list.current;
    const here = ol?.querySelector<HTMLElement>('[aria-current="page"]');
    if (ol && here) ol.scrollLeft = here.offsetLeft - (ol.clientWidth - here.offsetWidth) / 2;
    measure();
  }, [current, stages.length, measure]);

  useEffect(() => {
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);

  return (
    <nav aria-label={label} className={cx("wr-stagenav-wrap", className)} data-more-left={more.left} data-more-right={more.right}>
      <ol ref={list} className={cx("wr-stagenav")} onScroll={measure}>
        {stages.map((s) => (
          <li key={s.id}>
            <Link
              href={`${root}/${s.id}`}
              className="wr-stage-link"
              aria-current={s.id === current ? "page" : undefined}
              onPointerEnter={() => onIntent?.(s.id)}
              onFocus={() => onIntent?.(s.id)}
              onTouchStart={() => onIntent?.(s.id)}
            >
              {s.title}
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}
