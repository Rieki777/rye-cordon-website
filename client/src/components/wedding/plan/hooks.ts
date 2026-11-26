/*
 * The small hooks the design editor shares: whether the screen is wide, a
 * clock that ticks every few seconds, a text draft that saves when you leave
 * the field instead of on every key, and a value this browser tab remembers
 * (which tab was open, which folds were open) for as long as the tab lives.
 */

import { useCallback, useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";

/* ---------------- what this browser tab remembers ---------------- */

/** Read a remembered value, or null. Session storage only: it lasts as long as the browser tab. */
export function readRemembered<T>(key: string, ok: (v: unknown) => v is T): T | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (raw === null) return null;
    const v = JSON.parse(raw) as unknown;
    return ok(v) ? v : null;
  } catch {
    return null;
  }
}

/** Keep a value for this browser tab. Where the browser keeps nothing, it is simply not remembered. */
export function writeRemembered(key: string, value: unknown): void {
  try {
    if (value === null || value === undefined) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private browsing, or no room: nothing is lost but the memory */
  }
}

/**
 * A piece of state this browser tab remembers. The first look always uses
 * `initial` (so a server render and the first browser render agree), and the
 * remembered value arrives right after.
 */
export function useRemembered<T>(key: string, initial: T, ok: (v: unknown) => v is T): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(initial);
  const okRef = useRef(ok);
  okRef.current = ok;
  useEffect(() => {
    const v = readRemembered(key, okRef.current);
    if (v !== null) setValue(v);
  }, [key]);
  const set = useCallback(
    (next: T) => {
      setValue(next);
      writeRemembered(key, next);
    },
    [key],
  );
  return [value, set];
}

export const isBool = (v: unknown): v is boolean => typeof v === "boolean";
export const oneOf =
  <T extends string>(list: readonly T[]) =>
  (v: unknown): v is T =>
    typeof v === "string" && (list as readonly string[]).includes(v);

/** A fold (an open or closed panel) this browser tab remembers. */
export function useFold(name: string, planId: string | undefined, initial = false): [boolean, (open: boolean) => void] {
  return useRemembered(`wr-fold:${name}:${planId ?? "any"}`, initial, isBool);
}

/** A function that stays the same between renders but always runs the latest version, for handing to memoized panels. */
export function useEvent<A extends unknown[], R>(fn: (...a: A) => R): (...a: A) => R {
  const ref = useRef(fn);
  ref.current = fn;
  return useCallback((...a: A) => ref.current(...a), []);
}

/** True when the person asked for less movement. */
export function useReducedMotion(): boolean {
  return useMedia("(prefers-reduced-motion: reduce)", false);
}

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
