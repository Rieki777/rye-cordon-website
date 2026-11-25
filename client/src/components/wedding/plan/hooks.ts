/*
 * Three small hooks the design editor shares: whether the screen is wide, a
 * clock that ticks every few seconds, and a text draft that saves when you
 * leave the field instead of on every key.
 */

import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";

/** True when the media query matches. On the server it answers `fallback`. */
export function useMedia(query: string, fallback = true): boolean {
  const [on, setOn] = useState(() => (typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(query).matches : fallback));
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(query);
    const read = () => setOn(mq.matches);
    read();
    mq.addEventListener("change", read);
    return () => mq.removeEventListener("change", read);
  }, [query]);
  return on;
}

/** The time now, in milliseconds, refreshed every `ms`. */
export function useNow(ms = 5000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return now;
}

/**
 * A text field that keeps what you type until you leave it, then saves once
 * if it changed. The save function may answer false to say the text did not fit, and
 * the old text comes back. Changes that arrive from the other partner while
 * you are not typing replace the text.
 */
export function useDraft(value: string, save: (next: string) => boolean | void) {
  const [text, setText] = useState(value);
  const typing = useRef(false);
  useEffect(() => {
    if (!typing.current) setText(value);
  }, [value]);
  return {
    value: text,
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setText(e.target.value),
    onFocus: () => {
      typing.current = true;
    },
    onBlur: () => {
      typing.current = false;
      if (text !== value && save(text) === false) setText(value);
      else if (text === value) setText(value);
    },
    onKeyDown: (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (e.key === "Enter" && e.currentTarget instanceof HTMLInputElement) e.currentTarget.blur();
    },
  };
}

/** The same for a number: it saves a valid number in range and puts the old one back otherwise. */
export function useNumberDraft(value: number, save: (next: number) => void, { min = 0, max = 100000 }: { min?: number; max?: number } = {}) {
  return useDraft(String(value), (t) => {
    const n = Number(t);
    if (t.trim() === "" || !Number.isFinite(n) || n < min || n > max) return false;
    if (n !== value) save(n);
    return true;
  });
}
