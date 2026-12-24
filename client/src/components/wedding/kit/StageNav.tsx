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
  /** what every address ends with: the sample keeps its view here, such as "?as=household" */
  suffix?: string;
  className?: string;
  /** what a screen reader calls the row; "Stages of the rite" when none is given */
  label?: string;
  /** called when a person reaches for a stage (hover, focus or touch), so its code can be fetched ahead of the tap */
  onIntent?: (id: StageId) => void;
}

export function StageNav({ stages, current, base, suffix = "", className, label = "Stages of the rite", onIntent }: StageNavProps) {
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

  // On a wide screen the pills wrap onto rows. The rows are kept about even, so no part is left alone on a row of its
  // own (ten parts at 1440 used to leave Settings by itself): the row is narrowed to what an even split needs.
  const [even, setEven] = useState<number | null>(null);
  useEffect(() => {
    const ol = list.current;
    const nav = ol?.parentElement;
    if (!ol || !nav) return;
    const read = () => {
      if (!window.matchMedia?.("(min-width: 1024px)").matches) return setEven(null);
      const items = Array.from(ol.children) as HTMLElement[];
      const gap = 6;
      const widths = items.map((li) => li.offsetWidth);
      const total = widths.reduce((a, b) => a + b, 0) + gap * Math.max(0, items.length - 1) + 4;
      const room = nav.clientWidth;
      if (!items.length || total <= room) return setEven(null);
      const rows = Math.ceil(total / room);
      setEven(Math.min(room, Math.ceil(total / rows + Math.max(...widths))));
    };
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, [stages]);

  return (
    <nav aria-label={label} className={cx("wr-stagenav-wrap", className)} data-more-left={more.left} data-more-right={more.right}>
      <ol ref={list} className={cx("wr-stagenav")} onScroll={measure} style={even ? { maxWidth: even } : undefined}>
        {stages.map((s) => (
          <li key={s.id}>
            <Link
              href={`${root}/${s.id}${suffix}`}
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
