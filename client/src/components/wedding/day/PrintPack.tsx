/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The printed pack, drawn from the wedding as it stands: the wedding day map
 * with who stands where, the guest cards, the rite to read from in large type,
 * the cards for the two who ask, the stake labels and the eve checklist. On screen each part is a paper sheet. The
 * rules that make it print well live in styles/wedding-print.css. Nothing
 * here reads an email address, and every name goes through scrub() so a
 * phone number or an address typed where a name goes never reaches paper.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import LandMap from "@/components/wedding/map/LandMap";
import { GateName, gateNameBoxes } from "@/components/wedding/map/where";
import { useWedding } from "@/components/wedding/store";
import { num } from "@/components/wedding/kit/num";
import { cap } from "@/components/wedding/kit/cap";
import { eveList, leftToClaim, spotNumbers } from "@shared/wedding/land";
import { askCards } from "@shared/wedding/rite";
import { firstName, namingKind } from "@shared/wedding/terms";
import { VOW_PARTS, type Compass, type Seat, type View } from "@shared/wedding/types";
import { FIRST_WORDS, PART_COPY, PLANT_LIST, RITE_PRINT, WORDS_PRINT } from "@shared/wedding/wordsCopy";
import { SEED, dayWords } from "@shared/wedding/dayWords";
import { LayersSheet, RunHead, RunSheet } from "./LandPrint";
import MapKey from "@/components/wedding/map/MapKey";
import RitePaper from "./RitePaper";
import { ScaleLine } from "./scale";
import { clockTime, dayLines, guestCards, isPlace, longDate, plantList, printName, scrub, seasonOf, speakerName, stakeName } from "./logic";

export type PartId = "map" | "plants" | "cards" | "speech" | "asks" | "words" | "stakes" | "eve" | "layers";

export const PARTS: { id: PartId; title: string; hint: string }[] = [
  { id: "map", title: "The wedding day map", hint: "The land in ink, every spot numbered, and who stands where." },
  { id: "plants", title: PLANT_LIST.title, hint: PLANT_LIST.hint },
  { id: "speech", title: RITE_PRINT.title, hint: RITE_PRINT.hint },
  { id: "asks", title: RITE_PRINT.asks, hint: RITE_PRINT.asksHint },
  { id: "words", title: WORDS_PRINT.title, hint: WORDS_PRINT.hint },
  { id: "eve", title: "The eve checklist", hint: "With boxes to tick by hand." },
  { id: "cards", title: "Cards for each person", hint: "Up to eight to a page, with dashed lines to cut along." },
  { id: "stakes", title: "Stake labels", hint: "Up to twenty to a page, to tie to each stake." },
];

/** Whether either partner has written any of the four parts, or first words of their own. Only the couple's own view carries them. */
export function hasWords(view: View): boolean {
  if (view.role !== "partner") return false;
  return Object.values(view.plan.couple.seats).some((s) => !!s.ownWords?.trim() || VOW_PARTS.some((p) => s.vows?.[p]?.trim()));
}

/**
 * The planting day pack: the map, the plant list, a card for each person
 * bringing a plant, the stake labels, and the design's plants by layer. It
 * has no rite, no cards for families, no "Our words" and no eve list, since
 * those belong to a wedding.
 */
export const PLANTING_PARTS: { id: PartId; title: string; hint: string }[] = [
  { id: "map", title: "The planting day map", hint: "The land in ink, every spot numbered, and who stands where." },
  { id: "plants", title: PLANT_LIST.title, hint: PLANT_LIST.hint },
  // lane LOC: nobody reads the naming from a phone any more, so it is on paper
  { id: "speech", title: "The naming", hint: "In large type, to read aloud at the mound or the gate, then everyone plants at once." },
  { id: "layers", title: "The plants, by layer", hint: "The design's plants in the nine layers of a food forest." },
  { id: "cards", title: "Cards for each person", hint: "Up to eight to a page, with dashed lines to cut along." },
  { id: "stakes", title: "Stake labels", hint: "Up to twenty to a page, to tie to each stake." },
];

/** The parts of the pack this view can print: "Our words" only when something is written, and a planting day's own list for a land design. */
export const partsFor = (view: View) =>
  view.plan.kind === "land"
    ? PLANTING_PARTS
    : PARTS.filter((p) => p.id !== "words" || hasWords(view)).map((p) => (p.id === "map" && view.plan.couple.together ? { ...p, title: "The map for the day" } : p));

/** The stake labels on one sheet: four across and five down, each as large as Letter allows. */
const STAKES_A_PAGE = 20;

const WORD: Record<Compass, string> = { N: "north", NE: "northeast", E: "east", SE: "southeast", S: "south", SW: "southwest", W: "west", NW: "northwest" };

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** The print area a page of cards must fit, in millimeters: A4's width and Letter's height, each less the 12 mm margins (the narrower and the shorter of the two), and the room between cards. */
export const CARD_AREA = { w: 210 - 24, h: 279.4 - 24, gap: 4 } as const;
const PX_PER_MM = 96 / 25.4;

/**
 * lane 4 (CP-F11): pages of cards from the cards' own heights, as they print: two across, each row as tall as its
 * taller card, as many rows as a sheet holds (the first page under the heading, which leaves it `first`), and at most
 * `most` cards. It returns the cards' places, page by page; a row is never split, so paper pairs the same cards.
 */
export function packCardPages(heights: number[], page: number, first: number, gap: number, most = 8): number[][] {
  const pages: number[][] = [];
  let cur: number[] = [];
  let used = 0;
  let room = first;
  for (let i = 0; i < heights.length; i += 2) {
    const row = Math.max(heights[i], heights[i + 1] ?? 0);
    if (cur.length && (used + gap + row > room || cur.length + 2 > most)) {
      pages.push(cur);
      cur = [];
      used = 0;
      room = page;
    }
    used += (cur.length ? gap : 0) + row;
    cur.push(i);
    if (i + 1 < heights.length) cur.push(i + 1);
  }
  if (cur.length) pages.push(cur);
  return pages;
}

/**
 * Cards to a page before they are measured (the first draw, and a page drawn
 * without a browser): eight, but a card with the books' seed line is taller,
 * so it counts as a card and a third.
 */
function cardPages<T extends { seed: string }>(cards: T[]): T[][] {
  const pages: T[][] = [];
  let used = 0;
  for (const c of cards) {
    const w = c.seed ? 1.4 : 1;
    if (!pages.length || used + w > 8) {
      pages.push([]);
      used = 0;
    }
    pages[pages.length - 1].push(c);
    used += w;
  }
  return pages;
}

/**
 * On a phone each part is folded to its first screenful, with this button under it. The rest stays in the page, and
 * paper and wider screens always have all of it (styles/wedding-print.css). A part that is short has no button.
 */
function ShowAll({ title, open, onOpen }: { title: string; open: boolean; onOpen: (open: boolean) => void }) {
  const row = useRef<HTMLDivElement>(null);
  const [cut, setCut] = useState(false);
  useEffect(() => {
    const part = row.current?.previousElementSibling;
    if (!part) return;
    // an open part is never cut: what was read last stands, so its button stays under the finger that folds it again
    const read = () => {
      if (!part.hasAttribute("data-open")) setCut(part.scrollHeight > part.clientHeight + 4);
    };
    read();
    if (typeof ResizeObserver === "undefined") return;
    // a folded part keeps its own height while its words grow (a late font, larger text), so what is inside it is watched too
    const sizes = new ResizeObserver(read);
    const watch = () => {
      sizes.disconnect();
      for (const el of [part, ...Array.from(part.children)]) sizes.observe(el);
    };
    watch();
    const inside = new MutationObserver(watch);
    inside.observe(part, { childList: true });
    return () => {
      inside.disconnect();
      sizes.disconnect();
    };
  }, []);
  return (
    <div ref={row} className="wp-more wr-noprint" data-more={open ? "open" : ""} hidden={!cut && !open}>
      <button
        type="button"
        className="wr-btn wr-btn-outline"
        aria-expanded={open}
        onClick={() => {
          onOpen(!open);
          // folded again, the part's own top comes back into sight
          if (open) requestAnimationFrame(() => row.current?.previousElementSibling?.scrollIntoView({ block: "start", behavior: "instant" }));
        }}
      >
        {open ? "Show less" : "Show all of it"}
        <span className="sr-only">: {title}</span>
      </button>
    </div>
  );
}

export default function PrintPack({ view, parts }: { view: View; parts: Partial<Record<PartId, boolean>> }) {
  const { plan, day } = view;
  // claims the couple sees; pending or released ones never reach a card or a name
  const claims = useMemo(() => view.circle.claims.filter((c) => !c.pending), [view.circle.claims]);
  const lines = useMemo(() => dayLines(plan, day, claims), [plan, day, claims]);
  const spots = useMemo(() => spotNumbers(plan, day), [plan, day]);
  const cards = useMemo(() => guestCards(plan, day, claims), [plan, day, claims]);
  const items = useMemo(() => new Map(plan.items.map((i) => [i.id, i])), [plan.items]);
  // (the pack is on paper already, so its own list does not ask to print it)
  const eve = useMemo(() => eveList(plan).filter((e) => e.key !== "print"), [plan]);
  const plants = useMemo(() => plantList(plan, day, claims, view.circle.gatherings), [plan, day, claims, view.circle.gatherings]);

  // lane 4 (CP-F11): the cards are cut into pages by their own heights, measured out of sight once the page is drawn
  // (and again once the fonts have come); until then, and in a page drawn without a browser, by the old count
  const measure = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  const [sized, setSized] = useState<{ heights: number[]; head: number } | null>(null);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    const box = measure.current;
    if (!mounted || !box) return;
    let live = true;
    const read = () => {
      if (!live) return;
      const heights = Array.from(box.querySelectorAll<HTMLElement>(".wp-card")).map((el) => el.getBoundingClientRect().height);
      const head = box.querySelector<HTMLElement>("[data-measure-head]")?.getBoundingClientRect().height ?? 0;
      if (heights.length === cards.length && heights.every((h) => h > 0)) setSized({ heights, head });
    };
    read();
    void document.fonts?.ready.then(read);
    return () => {
      live = false;
    };
  }, [mounted, cards]);
  const cardSheets = useMemo(() => {
    if (!sized || sized.heights.length !== cards.length) return cardPages(cards);
    const gap = CARD_AREA.gap * PX_PER_MM;
    // a hair less than the sheet, for what a printer rounds
    const page = CARD_AREA.h * PX_PER_MM * 0.98;
    return packCardPages(sized.heights, page, page - sized.head - gap, gap).map((idx) => idx.map((i) => cards[i]));
  }, [sized, cards]);
  const cardsHead = `Cards for each person · cut along the dashes · up to 8 to a page · ${cards.length} ${cards.length === 1 ? "card" : "cards"}`;
  // one card, as it prints; the copy that is measured carries no marks of its own
  const cardOf = (c: (typeof cards)[number], measured = false) => (
    <article className="wp-card" key={c.claimId} data-card={measured ? undefined : c.claimId}>
      <span role="img" className={c.spot === undefined ? "wp-num wp-num-gate" : "wp-num"} aria-label={c.spot !== undefined ? `Spot ${c.spot}` : "No spot"}>
        {c.spot ?? "Gate"}
      </span>
      <div className="wp-card-top">
        <p className="wp-card-name">{c.name}</p>
        <p className="wp-card-gift">{c.label}</p>
      </div>
      <div className="wp-card-body">
        <p>{c.walk}</p>
        {c.meters ? <p>{c.meters}</p> : null}
        {c.stretch ? <p className="wp-card-strong">{c.stretch}</p> : null}
        {c.care ? <p>{c.care}</p> : null}
        {c.seed ? (
          <p className="wp-card-seed" data-card-seed={measured ? undefined : ""}>
            {c.seed} <span>{SEED.cardSource}</span>
          </p>
        ) : null}
      </div>
    </article>
  );

  const { ground } = useWedding();
  const w = dayWords(plan);
  const isLand = w.land;
  const title = scrub(w.heading);
  const when = [longDate(day.date), clockTime(day.time)].filter(Boolean).join(", ");
  const place = scrub(day.placeName);
  const { land } = plan;

  const claimed = useMemo(() => {
    const out: Record<string, { label?: string; full: boolean }> = {};
    for (const l of lines) {
      const item = items.get(l.itemId);
      if (!item || !l.claimIds.length) continue;
      const first = firstName(printName(l.bringers[0]));
      out[l.itemId] = { label: l.bringers.length > 1 ? `${first} +${l.bringers.length - 1}` : first, full: leftToClaim(item, claims) === 0 };
    }
    return out;
  }, [lines, items, claims]);

  const seats: Seat[] = plan.settings.speakers[0] === "b" ? ["b", "a"] : ["a", "b"];

  // on a phone, the parts someone has opened
  const [open, setOpen] = useState<Partial<Record<PartId, boolean>>>({});
  const more = (id: PartId) => <ShowAll title={partsFor(view).find((p) => p.id === id)?.title ?? ""} open={!!open[id]} onOpen={(v) => setOpen((o) => ({ ...o, [id]: v }))} />;
  // under a line of the speech: who brings it, or room to write a name by hand. A place such as the pond is not brought.
  const bringer = (l: (typeof lines)[number]) =>
    l.bringers.length ? <small>{l.bringers.map(printName).join(", ")}</small> : isPlace(items.get(l.itemId)) ? null : <span className="wp-speech-room" data-name-room aria-hidden="true" />;

  return (
    <div className="wp-pack wp-folds">
      {parts.map ? (
        <section className="wp-part wp-sheet" aria-labelledby="wp-map-h" data-open={open.map ? "" : undefined}>
          <header className="wp-head">
            <div>
              <p className="wp-eyebrow">{w.print.mapTitle}</p>
              <h2 id="wp-map-h" className="wp-h1">
                {title}
              </h2>
            </div>
            <p className="wp-when">
              {when || "Date to be decided"}
              {place ? (
                <>
                  <br />
                  {place}
                </>
              ) : null}
            </p>
          </header>
          <div className="wp-mapbox">
            <LandMap
              plan={plan}
              season={seasonOf(day.date, land.hemisphere)}
              years={0}
              spots={spots}
              claimed={claimed}
              ink
              ground={isLand ? ground : undefined}
              over={<GateName gate={land.gate} unit={Math.max(land.widthM, land.depthM) / 100} ink />}
              keepOff={gateNameBoxes(land.gate, Math.max(land.widthM, land.depthM) / 100)}
              label={isLand ? "The land in ink line from above, every spot marked with its number, and the gate named" : "The land in ink line from above, every gift spot marked with its number, and the gate named"}
            />
          </div>
          {/* the map's own arrow shows north, and the scale line under it gives the size */}
          <p className="wp-mapcap">
            {land.upIs !== "N" ? (
              <>
                <b>Up is {WORD[land.upIs]}</b> ·{" "}
              </>
            ) : null}
            The gate is named on the map. Every walk begins there.
          </p>
          <ScaleLine plan={plan} />
          <MapKey ink plan={plan} ground={isLand ? ground : undefined} show={{ spots: true }} className="wp-key" />
          {lines.length ? (
            <RunHead head={<h3 className="wp-h2 wp-rh-h2">Who stands where</h3>}>
            <ol className="wp-who">
              {lines.map((l) => {
                const item = items.get(l.itemId);
                return (
                  <li key={l.itemId}>
                    <b>{l.spot}</b>
                    <span>
                      {cap(scrub(item?.label) || scrub(l.text))}
                      {/* a place such as the pond or the mound is never brought, so it has no "No one yet" */}
                      {l.bringers.length || !isPlace(item) ? <em>{l.bringers.length ? l.bringers.map(printName).join(", ") : "No one yet"}</em> : null}
                    </span>
                  </li>
                );
              })}
            </ol>
            </RunHead>
          ) : (
            <>
              <h3 className="wp-h2">Who stands where</h3>
              <p>Nothing has a place on the land yet.</p>
            </>
          )}
          <p className="wp-foot">No email address or phone number is ever printed.</p>
        </section>
      ) : null}
      {parts.map ? more("map") : null}

      {parts.plants ? (
        <RunSheet head={`${title} · ${PLANT_LIST.title}`} labelledBy="wp-plants-h" empty={!plants.length} open={open.plants}>
          <h2 id="wp-plants-h" className="wp-h1">
            {PLANT_LIST.title}
          </h2>
          {plants.length ? (
            <>
              <p className="wp-plants-sum">
                {num(plants.reduce((n, g) => n + g.total, 0))} plants in all
              </p>
              {plants.map((g) => (
                <div key={g.key} className="wp-plantgroup" data-plant-group={g.key}>
                  <h3 className="wp-h2">
                    {g.title} · {num(g.total)} {g.total === 1 ? "plant" : "plants"}
                    {g.open > 0 ? ` · ${num(g.open)} still open` : ""}
                  </h3>
                  <ol className="wp-plants">
                    {g.rows.map((r) => (
                      <li key={r.itemId} data-plant-row={r.itemId}>
                        <b className="wp-plants-spot">
                          {r.spot !== undefined ? <span className="sr-only">Spot </span> : null}
                          {r.spot ?? ""}
                        </b>
                        <span className="wp-plants-what">
                          {cap(r.name)}
                          <em>
                            {[r.form, r.bringers.length ? r.bringers.join(", ") : ""].filter(Boolean).join(" · ")}
                            {r.open > 0 ? (
                              <>
                                {r.form || r.bringers.length ? " · " : ""}
                                <strong>{r.bringers.length ? `${num(r.open)} still open` : PLANT_LIST.open}</strong>
                              </>
                            ) : null}
                          </em>
                        </span>
                        <span className="wp-plants-qty">
                          {num(r.qty)}
                          <span className="sr-only"> {r.qty === 1 ? "plant" : "plants"}</span>
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
              {plan.items.some((i) => i.plantId?.startsWith("pp-")) ? <p className="wp-mapcap">Some plant data from Permapeople.org, CC BY-SA 4.0</p> : null}
            </>
          ) : (
            <p>{PLANT_LIST.none}</p>
          )}
        </RunSheet>
      ) : null}
      {parts.plants ? more("plants") : null}

      {parts.speech && isLand ? (
        <RunSheet head={`${title} · The naming`} labelledBy="wp-speech-h" open={open.speech}>
          <h2 id="wp-speech-h" className="wp-h1">
            The naming
          </h2>
          <p>{w.reader.intro}</p>
          {lines.length ? (
            <ol className="wp-speech" data-naming>
              {lines.map((l) => (
                <li key={l.itemId}>
                  <span className="wp-speech-n">{l.spot}</span>
                  <span className="wp-speech-t">
                    {scrub(l.text)}
                    {bringer(l)}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p>Nothing has a place on the land yet.</p>
          )}
          <p className="wp-h2" data-plant-at-once>
            Then everyone plants at once.
          </p>
        </RunSheet>
      ) : null}

      {parts.speech && !isLand ? (
        <RunSheet head={`${title} · ${RITE_PRINT.title}`} labelledBy="wp-speech-h" open={open.speech}>
          <h2 id="wp-speech-h" className="wp-h1">
            {RITE_PRINT.title}
          </h2>
          <RitePaper
            view={view}
            telling={
              lines.length ? (
                <ol className="wp-speech">
                  {lines.map((l) => (
                    <li key={l.itemId}>
                      <span className="wp-speech-n">{l.spot}</span>
                      <span className="wp-speech-t">
                        {scrub(l.text)}
                        {bringer(l)}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p>Nothing has a place on the land yet.</p>
              )
            }
          />
        </RunSheet>
      ) : null}
      {parts.speech ? more("speech") : null}

      {parts.words && !isLand && hasWords(view) ? (
        <section className="wp-part wp-sheet" aria-labelledby="wp-ourwords-h" data-our-words data-open={open.words ? "" : undefined}>
          <p className="wp-eyebrow">{title}</p>
          <h2 id="wp-ourwords-h" className="wp-h1">
            {WORDS_PRINT.title}
          </h2>
          {seats.map((s) => {
            const vows = plan.couple.seats[s].vows;
            const written = VOW_PARTS.filter((p) => vows?.[p]?.trim());
            // the first words are printed only when they wrote their own, as what they said when they chose each other
            const first = plan.couple.seats[s].ownWords?.trim();
            if (!written.length && !first) return null;
            return (
              <div key={s} className="wp-ourwords" data-words-of={s}>
                <h3 className="wp-h2">{speakerName(plan, s)}</h3>
                {written.map((p) => (
                  <div key={p} className="wp-ourwords-part">
                    <p className="wp-ourwords-label">{PART_COPY[p].short}</p>
                    <p className="wp-ourwords-text" dir="auto">{vows?.[p]}</p>
                  </div>
                ))}
                {first ? (
                  <div className="wp-ourwords-part" data-first-words>
                    <p className="wp-ourwords-label">{FIRST_WORDS.printed}</p>
                    <p className="wp-ourwords-text" dir="auto">{first}</p>
                  </div>
                ) : null}
              </div>
            );
          })}
        </section>
      ) : null}
      {parts.words && !isLand && hasWords(view) ? more("words") : null}

      {parts.layers && isLand ? <LayersSheet view={view} open={open.layers} /> : null}
      {parts.layers && isLand ? more("layers") : null}

      {parts.eve && !isLand ? (
        <section className="wp-part wp-sheet wp-keep" aria-labelledby="wp-eve-h" data-open={open.eve ? "" : undefined}>
          <p className="wp-eyebrow">{title}</p>
          <h2 id="wp-eve-h" className="wp-h1">
            The eve checklist
          </h2>
          <p>The night before, with the light going. Tick each box by hand.</p>
          <ul className="wp-eve">
            {eve.map((e) => (
              <li key={e.key}>
                <span className="wp-box" aria-hidden="true" />
                <span>{e.text}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {parts.eve && !isLand ? more("eve") : null}

      {/* the parts to cut come last, each on pages of its own, so the reading parts can share pages and none is left near empty */}
      {parts.cards ? (
        <section className={cards.length ? "wp-part" : "wp-part wp-part-empty"} aria-labelledby="wp-cards-h" data-open={open.cards ? "" : undefined}>
          <div className="wp-sheet wp-sheet-cards">
            <p className="wp-eyebrow" id="wp-cards-h">
              {cardsHead}
            </p>
            {cards.length ? (
              cardSheets.map((page, k) => (
                <div className="wp-cardpage" key={k}>
                  {page.map((c) => cardOf(c))}
                </div>
              ))
            ) : (
              <p>{isLand ? "No one has chosen anything to bring yet, so there are no cards to print." : "No one has chosen a gift for the day yet, so there are no cards to print."}</p>
            )}
          </div>
          {/* the cards once more, out of sight at the print area's width, two across, each as tall as its own words: what
              the pages are cut from (never printed, never read out, and with no height of its own to make the page longer) */}
          {mounted && cards.length ? (
            <div
              ref={measure}
              aria-hidden="true"
              inert
              className="wp-pack print:hidden"
              style={{ position: "absolute", left: -99999, top: 0, width: `${CARD_AREA.w}mm`, visibility: "hidden", display: "block", margin: 0, height: 0, overflow: "hidden" }}
            >
              <p className="wp-eyebrow" data-measure-head>
                {cardsHead}
              </p>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: `${CARD_AREA.gap}mm`, alignItems: "start" }}>
                {cards.map((c) => cardOf(c, true))}
              </div>
            </div>
          ) : null}
        </section>
      ) : null}
      {parts.cards ? more("cards") : null}

      {/* the questions alone, on two small cards: neither shows an answer or the surprise */}
      {parts.asks && !isLand ? (
        <section className="wp-part wp-sheet wp-keep" aria-labelledby="wp-asks-h" data-open={open.asks ? "" : undefined}>
          <p className="wp-eyebrow" id="wp-asks-h">
            {RITE_PRINT.asksHead}
          </p>
          <div className="wp-asks">
            {askCards(plan).map((a) => (
              <article key={a.seat} className="wp-ask" data-ask={a.seat}>
                <h3 className="wp-ask-name">{cap(scrub(a.asker) || a.family)}</h3>
                {scrub(a.asker) ? <p className="wp-ask-for">for {a.family}</p> : null}
                <p className="wp-ask-when">{a.when}</p>
                <ol>
                  {a.questions.map((q) => (
                    <li key={q.text}>
                      {q.cue ? <span className="wp-ask-cue">{q.cue}</span> : null}
                      {q.text}
                    </li>
                  ))}
                </ol>
              </article>
            ))}
          </div>
        </section>
      ) : null}
      {parts.asks && !isLand ? more("asks") : null}

      {parts.stakes ? (
        <section className={lines.length ? "wp-part" : "wp-part wp-part-empty"} aria-labelledby="wp-stakes-h" data-open={open.stakes ? "" : undefined}>
          <div className="wp-sheet wp-sheet-stakes">
            <p className="wp-eyebrow" id="wp-stakes-h">
              Stake labels · tie one to each stake {isLand ? "the day before" : "on the eve"} · up to {STAKES_A_PAGE} to a page
            </p>
            {lines.length ? (
              chunk(lines, Math.ceil(lines.length / Math.ceil(lines.length / STAKES_A_PAGE))).map((page, k) => (
                <div className="wp-stakepage" key={k}>
                  {page.map((l) => {
                    const item = items.get(l.itemId);
                    return (
                      <div className="wp-stake" key={l.itemId}>
                        <b>{l.spot}</b>
                        {item ? stakeName(item, namingKind(plan)) : ""}
                      </div>
                    );
                  })}
                </div>
              ))
            ) : (
              <p>Nothing has a place on the land yet.</p>
            )}
          </div>
        </section>
      ) : null}
      {parts.stakes ? more("stakes") : null}
    </div>
  );
}
