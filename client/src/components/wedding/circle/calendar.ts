/*
 * The invitation's day as a calendar file, made in the browser. The time is
 * written the way the invitation says it, with no time zone: the land knows
 * its hours by the sun and not by a named zone, so any zone put here would
 * be a guess, and a calendar shows a time with no zone as the clock time it
 * is. The file never holds a link, because a calendar can be shared and the
 * invitation is private.
 */

import type { DayWords } from "@shared/wedding/dayWords";
import { cap } from "../kit/cap";

/** What the entry is called on a phone, months later: "Sarah and John: the wedding day". A couple already together has no wedding, and "the day" alone says nothing. */
export function calendarTitle(w: Pick<DayWords, "host" | "land" | "dayName">, together: boolean): string {
  return `${cap(w.host)}: ${!w.land && together ? "the day on their land" : `${w.dayName.charAt(0).toLowerCase()}${w.dayName.slice(1)}`}`;
}

/** The name of the file, as the page says it after the tap. */
export const CALENDAR_FILE = "invitation.ics";

/** Text inside a calendar file: commas, semicolons, backslashes and new lines are escaped. */
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\r\n?|\n/g, "\\n");

/** No line of a calendar file is longer than 75 bytes: the rest goes on, after a space, on the next one. */
function folded(line: string): string {
  const bytes = new TextEncoder();
  const out: string[] = [];
  let now = "";
  for (const ch of Array.from(line)) {
    if (bytes.encode(now + ch).length > 74) {
      out.push(now);
      now = " ";
    }
    now += ch;
  }
  return [...out, now].join("\r\n");
}

/** The file's text, or null while the day has no date. With no time set, it is an event for the whole day. */
export function calendarFile(day: { date?: string; time?: string; placeName?: string }, title: string, now: Date = new Date()): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day.date ?? "")) return null;
  const ymd = day.date!.replace(/-/g, "");
  const at = /^(\d{2}):(\d{2})$/.exec(day.time ?? "");
  // the same day of the same people is the same event, so adding it twice does not make two
  let mark = 0;
  for (const ch of Array.from(title)) mark = (mark * 31 + ch.codePointAt(0)!) >>> 0;
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Space of Love//Invitation//EN",
    "BEGIN:VEVENT",
    `UID:space-of-love-${ymd}-${mark.toString(36)}`,
    `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d+/g, "")}`,
    at ? `DTSTART:${ymd}T${at[1]}${at[2]}00` : `DTSTART;VALUE=DATE:${ymd}`,
    `SUMMARY:${esc(title)}`,
    ...(day.placeName?.trim() ? [`LOCATION:${esc(day.placeName.trim())}`] : []),
    "END:VEVENT",
    "END:VCALENDAR",
  ]
    .map(folded)
    .join("\r\n")
    .concat("\r\n");
}

/** Hand the file to the browser, which offers it to the calendar or saves it. */
export function saveCalendarFile(text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = CALENDAR_FILE;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
