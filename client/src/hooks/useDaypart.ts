/*
 * The light of the book. Every chapter has an hour, every hour belongs to a
 * part of the day, and the reader lays that part's light over the painting.
 */

/** the parts of the day, in the order the sun walks through them */
export const DAYPARTS = ["dawn", "morning", "midday", "golden", "dusk", "night"] as const;
export type Daypart = (typeof DAYPARTS)[number];

/** The light of an hour. The sun sets a little before half past seven in the book, and by eight the stars are out. */
export function daypartForHour(hour: number): Daypart {
  if (hour < 5) return "night";
  if (hour < 8) return "dawn";
  if (hour < 11) return "morning";
  if (hour < 16) return "midday";
  if (hour < 19) return "golden";
  if (hour < 20) return "dusk";
  return "night";
}
