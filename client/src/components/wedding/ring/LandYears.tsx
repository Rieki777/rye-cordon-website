/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The land through the years: the photos written about the whole land (notes
 * that belong to no one tree), a strip for each year, newest year first. It
 * invites a photo from the first day and never asks for one.
 */

import type { Journal } from "@shared/wedding/types";
import { NotePhoto } from "./Photo";
import { stampLong, withPhotos, yearOf } from "./photos";

/** the whole land's photos grouped by year, newest year first, newest photo first inside a year */
export function landByYear(notes: Journal[]): { year: number; notes: Journal[] }[] {
  const by = new Map<number, Journal[]>();
  for (const n of withPhotos(notes.filter((j) => !j.itemId))) {
    const y = yearOf(n.createdAt);
    by.set(y, [...(by.get(y) ?? []), n]);
  }
  return Array.from(by.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([year, list]) => ({ year, notes: list.slice().reverse() }));
}

export function LandYears({ notes, land, partner = true }: { notes: Journal[]; land: boolean; partner?: boolean }) {
  const years = landByYear(notes);
  return (
    <section aria-labelledby="live-years">
      <h2 id="live-years" className="m-0 mb-3 text-2xl font-medium">
        The land through the years
      </h2>
      {years.length === 0 ? (
        <p className="m-0">
          No photo of the whole {land ? "land" : "place"} yet. Before anything is planted is a fine time for the first one, and one a year after that tells the story.{partner ? " Add it from Notes for the whole land." : ""}
        </p>
      ) : (
        <div className="flex flex-col gap-5">
          {years.map((y) => (
            <div key={y.year} data-land-year={y.year}>
              <h3 className="wr-label m-0 mb-2">Added in {y.year}</h3>
              <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3" aria-label={`Photos from ${y.year}`}>
                {y.notes.map((n) =>
                  n.photo ? (
                    <li key={n.id} className="flex flex-col gap-1">
                      <NotePhoto tile photo={n.photo} alt={`The whole land, ${stampLong(n.createdAt)}. ${n.text.slice(0, 80)}`} />
                      <p className="wr-hint m-0">{stampLong(n.createdAt)}</p>
                    </li>
                  ) : null,
                )}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
