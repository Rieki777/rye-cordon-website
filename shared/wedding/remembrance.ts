/*
 * The note a remembrance tree keeps: "In remembrance of <name>." and, on the
 * next line, a few words. The tree's page writes and reads it
 * (client/src/components/wedding/ring/TreePage.tsx), and the share guard
 * reads the name out of it (shared/wedding/commons.ts), so both use these.
 */

import { REMEMBRANCE } from "./copy";
import type { Journal } from "./types";

/** A note kept on a remembrance tree's card: private, and starting with the card's own words. */
export const isRemembrance = (n: Pick<Journal, "private" | "text">) => !!n.private && n.text.startsWith(REMEMBRANCE.prefix);

/** The note the card keeps: "In remembrance of <name>." and, on the next line, the few words. */
export function remembranceText(name: string, words: string): string {
  const head = `${REMEMBRANCE.prefix} ${name.trim().replace(/[.\s]+$/, "")}.`;
  return words.trim() ? `${head}\n${words.trim()}` : head;
}

/** The name and the words back out of a kept note. */
export function readRemembrance(text: string): { name: string; words: string } {
  const [first, ...rest] = text.split("\n");
  return { name: first.slice(REMEMBRANCE.prefix.length).trim().replace(/\.$/, ""), words: rest.join("\n").trim() };
}
