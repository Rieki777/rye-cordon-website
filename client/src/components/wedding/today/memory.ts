/*
 * What the Today card keeps, in this browser only: the day a partner said
 * "Not today", whether they asked to be reminded here each day, and when they
 * last opened this design. Nothing here is ever sent to the server. Storage
 * can be blocked or empty: then everything here simply forgets, and the card
 * still works.
 */

import type { Seat } from "@shared/wedding/types";

export interface TodayStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function todayStore(): TodayStore | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export const restKey = (planId: string, seat: Seat) => `wr-today-rest-${planId}-${seat}`;
export const remindKey = (planId: string, seat: Seat) => `wr-today-remind-${planId}-${seat}`;
export const lastKey = (planId: string, seat: Seat) => `wr-today-last-${planId}-${seat}`;

const DAY_MS = 86_400_000;

function read(key: string, store: TodayStore | null): string | null {
  try {
    return store?.getItem(key) ?? null;
  } catch {
    return null;
  }
}
function write(key: string, value: string | null, store: TodayStore | null) {
  try {
    if (value === null) store?.removeItem(key);
    else store?.setItem(key, value);
  } catch {
    /* a blocked store just means it is not remembered */
  }
}

/** "Not today" was said for this land date. */
export const restingOn = (planId: string, seat: Seat, today: string, store = todayStore()) => read(restKey(planId, seat), store) === today;
export const restUntilTomorrow = (planId: string, seat: Seat, today: string | null, store = todayStore()) => write(restKey(planId, seat), today, store);

export const remindOn = (planId: string, seat: Seat, store = todayStore()) => read(remindKey(planId, seat), store) === "on";
export const setRemind = (planId: string, seat: Seat, on: boolean, store = todayStore()) => write(remindKey(planId, seat), on ? "on" : null, store);

/** When this design was last opened here, as `{ at: ms, day: land date }`, or null. */
export function lastVisit(planId: string, seat: Seat, store = todayStore()): { at: number; day: string } | null {
  const raw = read(lastKey(planId, seat), store);
  if (!raw) return null;
  const [at, day] = raw.split("|");
  const n = Number(at);
  return Number.isFinite(n) && /^\d{4}-\d{2}-\d{2}$/.test(day ?? "") ? { at: n, day } : null;
}
export const markVisit = (planId: string, seat: Seat, now: number, today: string, store = todayStore()) => write(lastKey(planId, seat), `${now}|${today}`, store);

/**
 * Whether the Today card greets a partner above the stage they land on. It
 * does for someone back after a day or more away; with "Remind me here each
 * day" on, it does on the first visit of every new day on the land. Never on
 * a first visit (a new design has its own welcome), and never on a day they
 * said "Not today".
 */
export function greetsOnArrival(o: { last: { at: number; day: string } | null; now: number; today: string; remind: boolean; resting: boolean }): boolean {
  if (o.resting || !o.last) return false;
  if (o.remind) return o.last.day < o.today;
  return o.now - o.last.at >= DAY_MS;
}
