/** @jsxRuntime automatic @jsxImportSource react */
/*
 * lane LOC. "Where your things go": each household's and each guest's own
 * page for the day, in place of the phone that used to turn gold on their
 * turn. One screen: the painted map, opened closed in on the gate and this
 * person's spots (theirs large and gold with their numbers, a faint line
 * from the named gate to each), and under it their list: each thing with its
 * number, what it is, the walk from the gate in landmark words and then in
 * meters, its planting day, and for part of a row their own stretch. On a
 * phone the map stays pinned while the list scrolls, no taller than about 42
 * percent of the screen; on a short screen (a phone turned sideways, or a page
 * zoomed to 200 percent) it scrolls with the page instead, by the same rule
 * the design stage uses (plan/pin.ts). A tap on a row rings its spot; a tap on
 * a spot scrolls to its row, which stops just under the pinned map.
 *
 * When the design keeps its fit, "Show where I am" draws the person's own
 * dot. The location is asked for only while it is on, and it never leaves
 * the phone.
 */

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Button, Check, Empty, NewTab, Notice, Page } from "@/components/wedding/kit";
import { useTitleOver } from "@/components/wedding/kit/useTitle";
import { shouldPin } from "@/components/wedding/plan/pin";
import LandMap from "@/components/wedding/map/LandMap";
import { WhereOverlay, type MySpot } from "@/components/wedding/map/where";
import { useStage } from "@/components/wedding/nav";
import { useWedding } from "@/components/wedding/store";
import { dayLine } from "@/components/wedding/circle/helpers";
import { SeedNote } from "@/components/wedding/circle/ui";
import { siteBar } from "@/lib/siteBar";
import { WHERE, dayWords, isCare, seedKind } from "@shared/wedding/dayWords";
import { spotNumbers } from "@shared/wedding/land";

import { accuracyOnMap, fitOfLand, headingOnMap, mapsLinkAt, toMap } from "@shared/wedding/walk";
import { boxAround, isOtherDay, myThings, smallLand, towardWords, type MyThing } from "@shared/wedding/whereGo";
import type { Point } from "@shared/wedding/types";
import { askCompass, hereWords, useHeading, useHere } from "./geo";
import { OfflineLine } from "./bits";
import { useOnline } from "./hooks";
import { careLine, scrub, seasonOf, whenText } from "./logic";

/** "Where your things go" pins its map only on a window at least this tall, and only while the list keeps this share of it. */
export const WHERE_PIN = { minH: 500, left: 0.45 };

/** Whether the map is pinned, and how far down the screen the pinned part reaches (rows scroll to just under it). */
function usePinnedMap(el: RefObject<HTMLDivElement | null>, active: boolean) {
  const [pin, setPin] = useState(true);
  const [stuck, setStuck] = useState(0);
  const was = useRef(true);
  useEffect(() => {
    const node = el.current;
    if (!active || !node || typeof window === "undefined") return;
    const read = () => {
      const wide = !!window.matchMedia?.("(min-width: 768px)").matches;
      const bar = siteBar() + (wide ? 16 : 0);
      const block = node.getBoundingClientRect().height;
      const should = wide || shouldPin(window.innerHeight, bar, block, was.current, WHERE_PIN);
      if (should !== was.current) {
        was.current = should;
        setPin(should);
      }
      setStuck(should ? Math.round(block + bar + 8) : 72);
    };
    read();
    window.addEventListener("resize", read);
    if (typeof ResizeObserver === "undefined") return () => window.removeEventListener("resize", read);
    const ro = new ResizeObserver(read);
    ro.observe(node);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", read);
    };
  }, [el, active]);
  return { pin, stuck };
}

const reduced = () => {
  try {
    return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
};

export default function WhereThingsGo() {
  const { view, error } = useWedding();
  const { href } = useStage();
  const online = useOnline();
  const { plan, day } = view;
  const w = dayWords(plan);
  const mine = useMemo(() => view.circle.claims.filter((c) => c.mine), [view.circle.claims]);
  const things = useMemo(() => {
    const told = (t: MyThing) => ({ ...t, ...dayLine(t, day, dayWords(plan)) });
    const read = (claims: typeof mine) => myThings(plan, day, claims, view.circle.claims, view.circle.gatherings);
    // care after a birth is no planting day: each is read by itself, so a person who brings a meal and an hour of work sees both
    const careIds = new Set(plan.items.filter(isCare).map((i) => i.id));
    const got = read(mine.filter((c) => !careIds.has(c.itemId)));
    const care = Array.from(new Set(mine.map((c) => c.itemId).filter((id) => careIds.has(id)))).flatMap((id) => {
      const one = read(mine.filter((c) => c.itemId === id));
      return [...one.day, ...one.later.flatMap((r) => r.things)];
    });
    return { day: got.day.map(told), later: got.later.map((r) => ({ ...r, things: r.things.map(told) })), care: care.map(told) };
  }, [plan, day, mine, view.circle.claims, view.circle.gatherings]);
  const all = useMemo(() => [...things.day, ...things.care, ...things.later.flatMap((r) => r.things)], [things]);
  const [ringed, setRinged] = useState<string | null>(null);
  const [whole, setWhole] = useState(false);
  const [showMe, setShowMe] = useState(false);
  const fit = useMemo(() => fitOfLand(plan.land.fit), [plan.land.fit]);
  // the switch goes off by itself if the people designing it take the fit away
  useEffect(() => {
    if (!fit) setShowMe(false);
  }, [fit]);
  const here = useHere(showMe && !!fit);
  const compass = useHeading(showMe && !!fit);
  const heading = compass ?? here.moving;
  const dot = fit && here.reading ? toMap(fit, here.reading) : null;
  const ring = fit && here.reading?.accuracyM !== undefined ? accuracyOnMap(fit, here.reading.accuracyM) : 0;

  // the day's spots of everyone else are quiet dots; mine are drawn large and gold over them
  const ownIds = useMemo(() => new Set(all.map((t) => t.item.id)), [all]);
  const otherSpots = useMemo(() => {
    const s = spotNumbers(plan, day);
    const out: Record<string, number> = {};
    for (const [id, n] of Object.entries(s)) if (!ownIds.has(id)) out[id] = n;
    return out;
  }, [plan, day, ownIds]);
  // later things show on the map only while their row is tapped: their numbers are their own round's
  const shown = things.day.filter((t) => t.item.at);
  const ringedLater = all.find((t) => t.item.id === ringed && t.round !== null && t.item.at);
  const spots: MySpot[] = [...shown, ...(ringedLater ? [ringedLater] : [])].map((t) => ({ id: t.item.id, n: t.spot, at: t.item.at as Point }));
  const stretches = [...shown, ...(ringedLater ? [ringedLater] : [])]
    .filter((t) => t.stretchPts.length)
    .map((t) => ({ id: t.item.id, pts: t.stretchPts, start: t.start, end: t.item.row }));
  const land = plan.land;
  const box = useMemo(() => {
    const pts: Point[] = [land.gate, ...spots.map((s) => s.at), ...stretches.flatMap((s) => s.pts)];
    if (dot && dot.x > -20 && dot.y > -20 && dot.x < land.widthM + 20 && dot.y < land.depthM + 20) pts.push(dot);
    return boxAround(pts, land, 1.3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [land, JSON.stringify(spots), JSON.stringify(stretches.map((s) => s.pts)), dot && Math.round(dot.x / 4), dot && Math.round(dot.y / 4)]);
  const shownBox = whole ? { x: 0, y: 0, w: land.widthM, h: land.depthM } : box;
  const unit = Math.max(shownBox.w, shownBox.h * 1.3) / 100;

  useTitleOver(`${WHERE.title} · Space of Love`);
  const listRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const { pin, stuck } = usePinnedMap(mapRef, all.length > 0);
  const goToRow = (id: string) => {
    if (!ownIds.has(id)) return;
    setRinged(id);
    const el = typeof document !== "undefined" ? document.getElementById(`where-${id}`) : null;
    el?.scrollIntoView({ block: "start", behavior: reduced() ? "auto" : "smooth" });
    el?.focus({ preventScroll: true });
  };

  const lead = whenText(day) ? `${w.dayName}: ${whenText(day)}${day.placeName ? `, ${scrub(day.placeName)}` : ""}.` : w.day.notSet;
  const small = smallLand(land, here.reading?.accuracyM);

  if (!all.length) {
    return (
      <Page title={WHERE.title} lead={lead}>
        {error === "offline" || !online ? <OfflineLine /> : null}
        <Empty action={<Button href={href("circle")}>{w.land ? WHERE.seeWhat : WHERE.seeGifts}</Button>}>{WHERE.none}</Empty>
        <Morning lines={w.guest.morning} />
      </Page>
    );
  }

  const gateLink = mapsLinkAt(fit, land.gate);
  // a work party held on another day is not part of the morning, and care after a birth waits for no planting day: they have a heading of their own, by date
  const thatDay = things.day.filter((t) => !isOtherDay(t.item, day));
  const otherDays = [...things.day.filter((t) => isOtherDay(t.item, day)), ...things.care].sort((a, b) => (a.item.gift.date ?? "9").localeCompare(b.item.gift.date ?? "9"));

  return (
    <Page title={WHERE.title} lead={lead} hand={WHERE.hand} wide>
      {error === "offline" || !online ? <OfflineLine /> : null}
      <div
        className="wr-where mt-4 md:grid md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] md:items-start md:gap-6"
        style={{ ["--where-stuck" as string]: `${stuck || 72}px` }}
      >
        <div
          ref={mapRef}
          data-where-pinned={pin ? "" : undefined}
          className={`wr-where-map ${pin ? "sticky top-[var(--bar)] z-10 md:top-[calc(var(--bar)+1rem)]" : "relative"} -mx-4 bg-[#FBF6EA] px-4 pb-1 pt-2 md:mx-0 md:px-0`}
        >
          <div className="overflow-hidden rounded-[18px] border-2 border-[#B8741A] bg-[#FFFDF6]">
            <LandMap
              className="max-h-[33vh] md:max-h-none"
              plan={plan}
              season={seasonOf(day.date, land.hemisphere)}
              years={0}
              spots={otherSpots}
              spotStyle="faint"
              highlight={ringed && ownIds.has(ringed) ? [ringed] : undefined}
              box={whole ? undefined : box}
              onItem={goToRow}
              callout
              label={WHERE.mapLabel(spots.length)}
              over={<WhereOverlay unit={unit} gate={land.gate} spots={spots} stretches={stretches} ringed={ringed} dot={showMe && dot ? { at: dot, ring, facing: heading !== null ? headingOnMap(heading, land.upIs) : null } : null} />}
            />
          </div>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3">
            <p className="m-0 text-[0.95rem] text-[#4A3F30]">{WHERE.underMap}</p>
            {box.w < land.widthM - 0.5 || box.h < land.depthM - 0.5 ? (
              <Button variant="quiet" onClick={() => setWhole((v) => !v)}>
                {whole ? WHERE.closeIn : WHERE.wholeLand}
              </Button>
            ) : null}
          </div>
        </div>

        <div ref={listRef} className="mt-2 md:mt-0">
          {fit ? (
            <section aria-labelledby="where-me" className="rounded-2xl border-[1.5px] border-[#B9A77F] bg-[#FFFDF6] px-4 py-3" data-show-me>
              <h2 id="where-me" className="sr-only">
                {WHERE.meTitle}
              </h2>
              <Check
                role="switch"
                aria-checked={showMe}
                checked={showMe}
                onChange={(e) => {
                  const on = e.currentTarget.checked;
                  if (on) void askCompass();
                  setShowMe(on);
                }}
                label={WHERE.meSwitch}
                hint={WHERE.mePrivate}
              />
              {showMe ? (
                <p className="m-0 mt-2 text-[1rem] text-[#1F4A4A]" role="status" aria-live="polite">
                  {here.status === "on" && here.reading
                    ? `${WHERE.sure(Math.round(here.reading.accuracyM ?? 0))}${heading === null ? ` ${WHERE.noHeading}` : ""}`
                    : hereWords(here.status)}
                </p>
              ) : null}
              {showMe && small ? (
                <Notice tone="ask" title={false} className="mt-2">
                  {WHERE.small}
                </Notice>
              ) : null}
            </section>
          ) : null}

          <p className="m-0 mt-4 text-[1.05rem]">
            {WHERE.gateLine}
            {gateLink ? (
              <>
                {" "}
                <a className="inline-flex min-h-[44px] items-center font-medium text-[#1F4A4A] underline underline-offset-4" href={gateLink} target="_blank" rel="noopener noreferrer" data-maps-gate>
                  {WHERE.mapsGate}
                  <NewTab />
                </a>
              </>
            ) : null}
          </p>

          {otherDays.length ? (
            <section aria-labelledby="where-other" className="mt-4" data-where-other>
              <h2 id="where-other" className="m-0 text-[1.5rem] font-medium">
                On another day
              </h2>
              <ul className="m-0 mt-2 flex list-none flex-col gap-3 p-0">
                {otherDays.map((t) => (
                  <Row key={t.item.id} t={t} ringed={ringed === t.item.id} onRing={() => setRinged(t.item.id)} toward={showMe && dot && t.item.at ? towardWords(dot, t.item.at, land, heading, ring) : ""} maps={mapsLinkAt(fit, t.item.at)} />
                ))}
              </ul>
            </section>
          ) : null}

          {thatDay.length ? (
            <section aria-labelledby="where-day" className="mt-4">
              <h2 id="where-day" className="m-0 text-[1.5rem] font-medium">
                {WHERE.onDay(w.dayName)}
              </h2>
              <ul className="m-0 mt-2 flex list-none flex-col gap-3 p-0">
                {thatDay.map((t) => (
                  <Row key={t.item.id} t={t} ringed={ringed === t.item.id} onRing={() => setRinged(t.item.id)} toward={showMe && dot && t.item.at ? towardWords(dot, t.item.at, land, heading, ring) : ""} maps={mapsLinkAt(fit, t.item.at)} />
                ))}
              </ul>
            </section>
          ) : null}

          <Morning lines={w.guest.morning} />

          {things.later.length ? (
            <section aria-labelledby="where-later" className="mt-8" data-where-later>
              <h2 id="where-later" className="m-0 text-[1.5rem] font-medium">
                {WHERE.laterTitle}
              </h2>
              <p className="m-0 mt-1 text-[#4A3F30]">{WHERE.laterLead}</p>
              {things.later.map((r) => (
                <div key={r.round} className="mt-4">
                  <h3 className="m-0 text-[1.2rem] font-medium">{r.round}</h3>
                  <ul className="m-0 mt-2 flex list-none flex-col gap-3 p-0">
                    {r.things.map((t) => (
                      <Row key={t.item.id} t={t} ringed={ringed === t.item.id} onRing={() => setRinged(t.item.id)} toward={showMe && dot && t.item.at ? towardWords(dot, t.item.at, land, heading, ring) : ""} maps={mapsLinkAt(fit, t.item.at)} />
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          ) : null}

          <p className="mt-6 rounded-lg border-[1.5px] border-[#B9A77F] bg-[#FFFDF6] px-3 py-2 text-[1.05rem]">{w.guest.keepPage}</p>
          <div className="mt-3">
            <Button variant="quiet" href={href("circle")}>
              {w.land ? WHERE.seeWhat : WHERE.seeGifts}
            </Button>
          </div>
        </div>
      </div>
    </Page>
  );
}

/** How the morning of a wedding goes, for someone who comes to it. Nothing at all for a planting day. */
function Morning({ lines }: { lines: string[] }) {
  if (!lines.length) return null;
  return (
    <section aria-labelledby="where-morning" className="mt-8" data-morning>
      <h2 id="where-morning" className="m-0 text-[1.5rem] font-medium">
        {WHERE.morningTitle}
      </h2>
      <ol className="m-0 mt-2 flex list-decimal flex-col gap-2 pl-6 text-[1.05rem] leading-snug">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ol>
    </section>
  );
}

function Row({ t, ringed, onRing, toward, maps }: { t: MyThing; ringed: boolean; onRing: () => void; toward: string; maps: string | null }) {
  const care = careLine(t.item);
  const seed = seedKind(t.item);
  // a day of work is not a thing to bring to the gate, and care after a birth goes to the house on its own day
  const hands = t.item.role === "work";
  const kindness = isCare(t.item);
  return (
    <li id={`where-${t.item.id}`} tabIndex={-1} data-where-row={t.item.id} className="scroll-mt-[var(--where-stuck)] rounded-2xl outline-none focus-visible:outline-[3px] focus-visible:outline-[#1F4A4A]">
      <article className={`rounded-2xl border-[1.5px] px-3 py-3 ${ringed ? "border-[#1F4A4A] bg-[#FFF9E3]" : "border-[#B9A77F] bg-[#FFFDF6]"}`}>
        <button type="button" onClick={onRing} aria-pressed={ringed} className="flex min-h-[44px] w-full cursor-pointer items-start gap-3 border-0 bg-transparent p-0 text-left focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#1F4A4A]">
          <span aria-hidden className={`flex h-12 min-w-12 flex-none items-center justify-center rounded-full border-2 border-[#7A4A0E] px-1 font-semibold ${t.spot !== undefined ? "bg-[#F2C14E] text-[1.3rem]" : "bg-[#FFF4C9] text-[0.9rem]"}`}>
            {t.spot ?? (kindness ? "Care" : hands ? "Hands" : "Gate")}
          </span>
          <span className="min-w-0">
            <span className="block text-[1.25rem] font-semibold leading-tight">{t.title}</span>
            {t.item.at || !(hands || kindness) ? <span className="mt-1 block text-[0.95rem] text-[#4A3F30]">{t.item.at ? WHERE.ringIt : WHERE.toGate}</span> : null}
          </span>
        </button>
        {t.qty > 1 && !t.item.row ? <p className="m-0 mt-2">You are bringing {t.qty}{hands ? " pairs of hands" : ""}.</p> : null}
        {t.pending ? <p className="m-0 mt-2 text-[#7A4A0E]">{WHERE.pending}</p> : null}
        {t.item.at ? (
          <>
            <p className="m-0 mt-2 text-[1.1rem]" data-walk>
              {t.walk}
            </p>
            <p className="m-0 mt-1 text-[1rem] text-[#4A3F30]" data-meters>
              {t.meters}
            </p>
          </>
        ) : (
          <p className="m-0 mt-2 text-[1.1rem]">{t.walk}</p>
        )}
        {t.stretchWords ? (
          <p className="m-0 mt-1 text-[1.1rem] font-medium" data-stretch-words>
            {t.stretchWords}
          </p>
        ) : null}
        {toward ? (
          <p className="m-0 mt-2 text-[1.1rem] font-medium text-[#1F4A4A]" data-toward>
            {toward}
          </p>
        ) : null}
        {care ? <p className="m-0 mt-1 text-[1rem] text-[#4A3F30]">{care}</p> : null}
        {seed ? <SeedNote kind={seed} className="mt-2 text-[1rem] text-[#4A3F30]" /> : null}
        {maps ? (
          <p className="m-0 mt-2">
            <a
              className="inline-flex min-h-[44px] items-center font-medium text-[#1F4A4A] underline underline-offset-4"
              href={maps}
              target="_blank"
              rel="noopener noreferrer"
              data-maps-link={t.item.id}
              aria-label={`${WHERE.mapsFor(t.spot, t.title)} (opens in a new tab)`}
            >
              {WHERE.maps}
            </a>
          </p>
        ) : null}
      </article>
    </li>
  );
}
