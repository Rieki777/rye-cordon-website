// The suggested posting time (WP 1.6b). Posting is M3; in M1 this is only a
// suggestion inside the package. The next free slot inside the piece's
// post_window and the profile's idealPostWindows, in the Studio's time zone
// (TZ), never within the lane's spacing of another package on the same lane
// and account, or of a post Rye marked there (the posts table; takenSlots in
// station.ts gathers both).
import type { PostWindow } from "../../shared/platforms.ts";

/** Two pieces on one lane's account are at least this far apart (shorts; the M1 plan's default). */
export const DEFAULT_SPACING_HOURS = 20;
/** Candidate times inside a window, this far apart. */
export const SLOT_STEP_MIN = 30;
/** How far ahead to look when the piece has no window of its own. */
export const LOOKAHEAD_DAYS = 30;

type Parts = { year: number; month: number; day: number; hour: number; minute: number; weekday: number };

const WEEKDAY: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** A UTC instant's wall clock in a time zone. */
export function localParts(at: Date, timeZone: string): Parts {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  return { year: Number(p.year), month: Number(p.month), day: Number(p.day), hour: Number(p.hour), minute: Number(p.minute), weekday: WEEKDAY[p.weekday ?? "Sun"] ?? 0 };
}

/** The UTC instant of a wall-clock time in a time zone (a time a DST jump skips lands just after it). */
export function fromLocal(year: number, month: number, day: number, hour: number, minute: number, timeZone: string): Date {
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  let guess = wall;
  for (let i = 0; i < 3; i++) {
    const p = localParts(new Date(guess), timeZone);
    const seen = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    const next = guess + (wall - seen);
    if (next === guess) break;
    guess = next;
  }
  return new Date(guess);
}

const hm = (s: string): number => {
  const [h, m] = s.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

/** A post_window edge: a date ("2026-11-20", local midnight; as `before`, the end of that day) or a full time. */
export function windowEdge(s: string, timeZone: string, edge: "after" | "before"): Date | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
  if (d) {
    const start = fromLocal(Number(d[1]), Number(d[2]), Number(d[3]), 0, 0, timeZone);
    return edge === "after" ? start : new Date(start.getTime() + 24 * 3_600_000);
  }
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : new Date(t);
}

export type ScheduleInput = {
  now: Date;
  timeZone: string;
  /** The profile's idealPostWindows (or a lane's override). */
  windows: readonly PostWindow[];
  /** The piece's own window from its plan, or null. */
  postWindow: { after: string; before: string } | null;
  /** When the lane's other packages on this account are suggested to post. */
  taken: readonly Date[];
  spacingHours?: number;
};

/**
 * The first slot from now (or the piece's window's start) inside an ideal
 * window and at least spacingHours from every taken time; null when nothing
 * fits before the piece's window closes (or in LOOKAHEAD_DAYS).
 */
export function suggestPostAt(input: ScheduleInput): Date | null {
  const { timeZone } = input;
  const spacing = (input.spacingHours ?? DEFAULT_SPACING_HOURS) * 3_600_000;
  const after = input.postWindow ? windowEdge(input.postWindow.after, timeZone, "after") : null;
  const before = input.postWindow ? windowEdge(input.postWindow.before, timeZone, "before") : null;
  const start = new Date(Math.max(input.now.getTime(), after?.getTime() ?? 0));
  const end = before ?? new Date(start.getTime() + LOOKAHEAD_DAYS * 24 * 3_600_000);
  const free = (t: Date) => input.taken.every((x) => Math.abs(x.getTime() - t.getTime()) >= spacing);
  const first = localParts(start, timeZone);
  for (let d = 0; d <= LOOKAHEAD_DAYS + 1; d++) {
    const day = new Date(Date.UTC(first.year, first.month - 1, first.day + d));
    const weekday = day.getUTCDay();
    const slots = input.windows
      .filter((w) => w.days.includes(weekday))
      .flatMap((w) => {
        const out: number[] = [];
        for (let m = hm(w.from); m < hm(w.to); m += SLOT_STEP_MIN) out.push(m);
        return out;
      })
      .sort((a, b) => a - b);
    for (const m of slots) {
      const t = fromLocal(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), Math.floor(m / 60), m % 60, timeZone);
      if (t.getTime() < start.getTime()) continue;
      if (t.getTime() >= end.getTime()) return null;
      if (free(t)) return t;
    }
  }
  return null;
}
