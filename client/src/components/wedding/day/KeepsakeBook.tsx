/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The keepsake book: one page after another, in ink on white, made from what
 * the partners ticked. It prints, or saves as a PDF from the browser, on A4
 * or Letter. Every section starts a fresh page; photos print two to a page
 * with their note and name; nothing is cut across a page. Names and words go
 * through scrub(), so an email address or a phone number never reaches paper.
 * The rules for the paper live in styles/wedding-print.css (the wk- classes).
 */

import { useEffect, useMemo, useState } from "react";
import LandMap from "@/components/wedding/map/LandMap";
import { usePhotoUrl } from "@/components/wedding/ring/Photo";
import { spotNumbers } from "@shared/wedding/land";
import { FIRST_WORDS, PART_COPY } from "@shared/wedding/wordsCopy";
import type { View } from "@shared/wedding/types";
import { keepsakeData, photosNeeded, type KeepsakeEntry, type KeepsakeId } from "./KeepsakeParts";
import MapKey from "@/components/wedding/map/MapKey";
import { ScaleLine } from "./scale";
import { seasonOf, speakerName } from "./logic";

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** one photo, loaded now (a page that is about to print cannot wait for a scroll), and reported when it has been drawn */
function BookPhoto({ entry, done }: { entry: KeepsakeEntry; done: (id: string) => void }) {
  const photo = entry.photo!;
  const { url, failed } = usePhotoUrl(photo.id, true);
  useEffect(() => {
    if (failed) done(photo.id);
  }, [failed, done, photo.id]);
  return (
    <div className="wk-frame">
      {url ? (
        <img className="wk-img" src={url} alt={`A photo from ${entry.name}, about ${entry.about}`} width={photo.w} height={photo.h} onLoad={() => done(photo.id)} onError={() => done(photo.id)} />
      ) : (
        <span className="wk-missing">{failed ? "This photo is not here to print." : "Getting the photo"}</span>
      )}
    </div>
  );
}

export default function KeepsakeBook({
  view,
  on,
  onReady,
  afterPack,
  leftOut,
}: {
  view: View;
  on: Record<KeepsakeId, boolean>;
  /** told whether every photo has been drawn, and how many are in */
  onReady?: (ready: boolean, loaded: number, total: number) => void;
  /** the pack is printing first, so the book starts on a fresh page */
  afterPack?: boolean;
  /** households the couple took out of the book */
  leftOut?: string[];
}) {
  const data = useMemo(() => keepsakeData(view, leftOut ?? []), [view, leftOut]);
  const { plan, day } = view;
  const spots = useMemo(() => spotNumbers(plan, day), [plan, day]);
  const total = photosNeeded(view, on);
  const [loaded, setLoaded] = useState<Set<string>>(() => new Set());
  const done = useMemo(() => (id: string) => setLoaded((s) => (s.has(id) ? s : new Set(s).add(id))), []);
  const have = data.photos.filter((p) => p.photo && loaded.has(p.photo.id)).length;

  useEffect(() => {
    onReady?.(!on.journal || have >= total, Math.min(have, total), total);
  }, [on.journal, have, total, onReady]);

  const pairs = on.journal ? chunk(data.photos, 2) : [];

  return (
    <div className={`wp-pack wk-book${afterPack ? " wk-after" : ""}`} data-keepsake>
      {on.cover ? (
        <section className="wp-part wp-sheet wk-cover" aria-label="The cover of the keepsake book" data-keepsake-part="cover">
          <p className="wp-eyebrow">A keepsake book</p>
          <h2 className="wk-title">
            {data.names}
            {/* the names large, and the rest of the heading small under them */}
            {data.heading.startsWith(`${data.names}, `) ? (
              <>
                <span className="sr-only">, </span>
                <span className="wk-title-rest">{data.heading.slice(data.names.length + 2)}</span>
              </>
            ) : null}
          </h2>
          <p className="wk-sub">{data.dayName}</p>
          {data.when ? <p className="wk-sub">{data.when}</p> : null}
          {data.place ? <p className="wk-sub">{data.place}</p> : null}
        </section>
      ) : null}

      {on.map ? (
        <section className="wp-part wp-sheet" aria-labelledby="wk-map-h" data-keepsake-part="map">
          <p className="wp-eyebrow">{data.heading}</p>
          <h2 id="wk-map-h" className="wp-h1">
            The land
          </h2>
          <div className="wp-mapbox">
            <LandMap plan={plan} season={seasonOf(day.date, plan.land.hemisphere)} years={0} spots={spots} ink label="The land in ink line from above, every spot marked with its number" />
          </div>
          <ScaleLine plan={plan} />
          <MapKey ink plan={plan} show={{ spots: true }} className="wp-key" />
        </section>
      ) : null}

      {on.met && data.met ? (
        <section className="wp-part wp-sheet" aria-labelledby="wk-met-h" data-keepsake-part="met">
          <p className="wp-eyebrow">{data.heading}</p>
          <h2 id="wk-met-h" className="wp-h1">
            How we met
          </h2>
          <p className="wp-mapcap">As the two of us wrote it.</p>
          <p className="wk-story">{data.met}</p>
        </section>
      ) : null}

      {on.households && data.households.length ? (
        <section className="wp-part wp-sheet" aria-labelledby="wk-hh-h" data-keepsake-part="households">
          <p className="wp-eyebrow">{data.heading}</p>
          <h2 id="wk-hh-h" className="wp-h1">
            What we said to each household
          </h2>
          <ul className="wk-list">
            {data.households.map((h) => (
              <li key={h.id}>
                <b>What we said to {h.name}:</b>
                <span className="wk-quote">{h.praise}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {on.brought && data.brought.length ? (
        <section className="wp-part wp-sheet" aria-labelledby="wk-brought-h" data-keepsake-part="brought">
          <p className="wp-eyebrow">{data.heading}</p>
          <h2 id="wk-brought-h" className="wp-h1">
            What everyone brought
          </h2>
          {data.brought.map((g) => (
            <div key={g.key} className="wk-group">
              <h3 className="wp-h2">{g.title}</h3>
              <ul className="wk-list wk-tight">
                {g.rows.map((r, i) => (
                  <li key={i}>
                    <b>{r.name}</b>
                    <span>{r.what}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ) : null}

      {on.rhymes && data.rhymes.length ? (
        <section className="wp-part wp-sheet" aria-labelledby="wk-rhymes-h" data-keepsake-part="rhymes">
          <p className="wp-eyebrow">{data.heading}</p>
          <h2 id="wk-rhymes-h" className="wp-h1">
            The rhymes
          </h2>
          <ul className="wk-list">
            {data.rhymes.map((r) => (
              <li key={r.id}>
                <span className="wk-quote">{r.text}</span>
                <em>{r.name}</em>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {on.songs && data.songs.length ? (
        <section className="wp-part wp-sheet" aria-labelledby="wk-songs-h" data-keepsake-part="songs">
          <p className="wp-eyebrow">{data.heading}</p>
          <h2 id="wk-songs-h" className="wp-h1">
            The songs
          </h2>
          <ul className="wk-songs">
            {data.songs.map((s) => (
              <li key={s.id}>{s.title}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {on.journal && data.notes.length ? (
        <section className="wp-part wp-sheet" aria-labelledby="wk-journal-h" data-keepsake-part="journal">
          <p className="wp-eyebrow">{data.heading}</p>
          <h2 id="wk-journal-h" className="wp-h1">
            The journal
          </h2>
          <ul className="wk-list">
            {data.notes.map((n) => (
              <li key={n.id}>
                <b>
                  {[n.when, n.name].filter(Boolean).join(", ")}
                </b>
                <span className="wk-quote">{n.text}</span>
                <em>{n.about}</em>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {pairs.map((pair, k) => (
        <section key={k} className="wp-part wp-sheet wk-photopage" aria-label={`Photographs, page ${k + 1} of ${pairs.length}`} data-keepsake-part="photos">
          {pair.map((e) => (
            <figure key={e.id} className="wk-fig" data-keepsake-photo={e.photo!.id}>
              <BookPhoto entry={e} done={done} />
              <figcaption>
                {e.text ? <span className="wk-quote">{e.text}</span> : null}
                <b>
                  {e.name}
                  {e.when ? `, ${e.when}` : ""}
                </b>
                <em>{e.about}</em>
              </figcaption>
            </figure>
          ))}
        </section>
      ))}

      {on.words && data.words.length ? (
        <section className="wp-part wp-sheet" aria-labelledby="wk-words-h" data-keepsake-part="words">
          <p className="wp-eyebrow">{data.heading}</p>
          <h2 id="wk-words-h" className="wp-h1">
            Our words
          </h2>
          {data.words.map((v) => (
            <div key={v.seat} className="wp-ourwords" data-words-of={v.seat}>
              <h3 className="wp-h2">{speakerName(plan, v.seat)}</h3>
              {v.parts.map((p) => (
                <div key={p.part} className="wp-ourwords-part">
                  <p className="wp-ourwords-label">{PART_COPY[p.part].short}</p>
                  <p className="wp-ourwords-text">{p.text}</p>
                </div>
              ))}
              {v.first ? (
                <div className="wp-ourwords-part">
                  <p className="wp-ourwords-label">{FIRST_WORDS.printed}</p>
                  <p className="wp-ourwords-text">{v.first}</p>
                </div>
              ) : null}
            </div>
          ))}
        </section>
      ) : null}

      {on.closing ? (
        <section className="wp-part wp-sheet wk-cover" aria-labelledby="wk-end-h" data-keepsake-part="closing">
          <h2 id="wk-end-h" className="wk-title wk-small">
            {data.closing}
          </h2>
          {data.when ? <p className="wk-sub">{data.when}</p> : null}
          <p className="wk-sub">{data.names}</p>
        </section>
      ) : null}
    </div>
  );
}
