/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The stages as a row of links. On a phone the row scrolls sideways, fades
 * at an edge that has more past it, and brings the current stage into view.
 * The current link carries aria-current. StageLine is the same stages as one line.
 */

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Link } from "wouter";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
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
  /** called as a person goes to another stage from here, so the page that opens can take the focus if what was pressed goes away */
  onLeave?: () => void;
}

export function StageNav({ stages, current, base, suffix = "", className, label = "Stages of the rite", onIntent, onLeave }: StageNavProps) {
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
              onClick={onLeave}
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

const lower = (title: string) => title.charAt(0).toLowerCase() + title.slice(1);

/**
 * The stages as one line, for a page that needs the screen's height for its own work (the design on a wide screen, ME-13):
 * where you are ("Step 4 of 14: The design"), a step back and a step on, and the whole list, which opens under its button.
 * Escape, a tap outside it, the focus leaving it or the stage you are on closes the list; Escape and that stage give the
 * focus back to its button.
 */
export function StageLine({ stages, current, base, suffix = "", className, label = "Stages of the rite", onIntent, onLeave, word = "Step" }: StageNavProps & { word?: string }) {
  const root = base.replace(/\/+$/, "");
  const at = Math.max(0, stages.findIndex((s) => s.id === current));
  const here = stages[at];
  const back = stages[at - 1];
  const next = stages[at + 1];
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const listId = useId();
  const href = (id: StageId) => `${root}/${id}${suffix}`;
  const reach = (id: StageId) => ({ onPointerEnter: () => onIntent?.(id), onFocus: () => onIntent?.(id), onTouchStart: () => onIntent?.(id) });

  // a new stage closes the list
  useEffect(() => setOpen(false), [current]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      const t = e.target as Node | null;
      if (t && box.current && !box.current.contains(t)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.isComposing) return;
      e.preventDefault();
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <nav aria-label={label} className={cx("wr-stageline", className)}>
      <p className="wr-stageline-here m-0">
        <span className="wr-stageline-count">
          {word} {at + 1} of {stages.length}
        </span>
        <span className="wr-stageline-name">: {here?.title}</span>
      </p>
      {back ? (
        <Link href={href(back.id)} className="wr-stage-link wr-stageline-step" aria-label={`Back to ${lower(back.title)}`} title={back.title} onClick={onLeave} {...reach(back.id)}>
          <ChevronLeft size={16} aria-hidden="true" />
          <span className="wr-stageline-word">Back</span>
        </Link>
      ) : null}
      {next ? (
        <Link href={href(next.id)} className="wr-stage-link wr-stageline-step" aria-label={`Next, ${lower(next.title)}`} title={next.title} onClick={onLeave} {...reach(next.id)}>
          <span className="wr-stageline-word">Next</span>
          <ChevronRight size={16} aria-hidden="true" />
        </Link>
      ) : null}
      <div ref={box} className="wr-stageline-all">
        <button ref={button} type="button" className="wr-stage-link" aria-expanded={open} aria-controls={listId} onClick={() => setOpen((o) => !o)}>
          All the {word === "Step" ? "stages" : "parts"}
          <ChevronDown size={16} aria-hidden="true" className={cx("transition-transform motion-reduce:transition-none", open && "rotate-180")} />
        </button>
        <ol id={listId} className="wr-stageline-list" hidden={!open}>
          {stages.map((s) => (
            <li key={s.id}>
              <Link
                href={href(s.id)}
                aria-current={s.id === current ? "page" : undefined}
                onClick={() => {
                  if (s.id !== current) return onLeave?.();
                  setOpen(false);
                  button.current?.focus();
                }}
                {...reach(s.id)}
              >
                {s.title}
              </Link>
            </li>
          ))}
        </ol>
      </div>
    </nav>
  );
}
