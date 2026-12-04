/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The "place" stage: finding the place. It opens with "Where is your land?":
 * a card that, if you want, asks the open data (Open-Meteo, RESOLVE) what the
 * area's ecoregion, climate, hardiness zone, rain, frost and wind are, from a
 * rounded spot only, and shows them in words and small drawings. Every part
 * is optional and the fields stay yours to change. Then four ways in (land you have, land
 * you borrow, land you are still looking for, a dream place), a small log of
 * the places you walk with what you felt in each, and "what the land tells
 * us": its size, climate and which way things lie. Those facts steer the
 * plant list, the pond and the windbreak on the next screen. When the size
 * or the top of the map changes, the gate is set again so the walk still
 * begins at a sensible edge. In a land design the same page is called "The
 * land" and speaks in the first person.
 */

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, ButtonRow, CanonPanel, Card, Check, Chip, Empty, Field, Notice, Page, Segmented, Select, TextArea } from "@/components/wedding/kit";
import { KeptField, KeptTextArea } from "@/components/wedding/kit/Kept";
import { COMPASS_OPTIONS } from "@/components/wedding/journey/parts";
import { useStage } from "@/components/wedding/nav";
import { useWedding } from "@/components/wedding/store";
import type { CanonPanel as CanonData } from "@shared/wedding/canon";
import { LAND_COPY, STAGE_COPY } from "@shared/wedding/copy";
import { defaultGate, edgeFence, lineTrouble, organicLand, reshape } from "@shared/wedding/land";
import { useLocation } from "wouter";
import ShapePicker from "@/components/wedding/plan/ShapePicker";
import { useMedia } from "@/components/wedding/plan/hooks";
import { onTheLand, shapeIsSoft } from "@shared/wedding/geometry";
import { landSeed, outlineSeed, readTries, shapeNow } from "@/components/wedding/plan/helpers";
import { COMPASS_WORDS, dayOfYear, frostFreeDays, frostWords, MONTH_NAMES, ourClimate, parsePin, roundPin, SLOPE_CAUTION, SLOPE_INVITE, slopeWords } from "@shared/wedding/place";
import { sunHere, type SunHere } from "@shared/wedding/sun";
import { COMPASS, LIMITS, type Climate, type Compass, type Land, type LandMode, type Place, type PlaceFacts, type Point } from "@shared/wedding/types";

/* ---------------- courting the land, and walking it before it is drawn ---------------- */

/** How the books tell the finding of a place. Close paraphrase, with book and chapter. */
export const courtingCanon = (isLand: boolean): CanonData => ({
  // a land design may be one person's: its telling stays on the land and leaves the courtship to the wedding
  paraphrase: isLand
    ? [
        "In the books, the people who want to make a Space of Love walk the land around their villages and wait to see which hectare calls to them. When they find one they sit there, sleep there under the stars, and go back the next day and the next, sometimes for months. They court the land.",
        "In one telling, two people walked onto a meadow on a south-facing slope between two villages. They stopped at the same moment, and knew it was the place.",
        "It is told as a story, never as a rule. Go back as often as you like, or as often as life lets you.",
      ]
    : [
        "In the books, two people who want to make a Space of Love walk the land around their two villages and wait to see which hectare calls to them. When they find one they sit there together, sleep there under the stars, and go back the next day and the next, sometimes for months. They court the land as much as each other.",
        "In the telling of one couple, they walked onto a meadow on a south-facing slope between two villages. They stopped at the same moment, looked at each other, and knew.",
        "It is told as a story, never as a rule. Go back as often as you like, or as often as life lets you.",
      ],
  // a land design never reads "wedding", so its sources give the chapters without that word
  source: isLand
    ? ["Book 6, The Book of Kin: A union of two", "Book 8 part 2, Rites of Love: the deep teaching"]
    : ["Book 6, The Book of Kin: A union of two, a wedding", "Book 8 part 2, Rites of Love: Wedding rites, the deep teaching"],
});

/** How the books tell the marking of the design on the ground. */
export const walkingCanon = (isLand: boolean): CanonData => ({
  paraphrase: [
    `In the books' telling of ${isLand ? "two people" : "one couple"}, they go back to the chosen meadow all through the spring and summer, sometimes for hours and sometimes for days. They mark imaginary boundaries with stones. They walk along the imaginary fence and decide which trees go where. They sit in the place where the house will be and picture its rooms, and the design is fully held in their thoughts before anything is planted.`,
  ],
  source: [isLand ? "Book 8 part 2, Rites of Love: the deep teaching" : "Book 8 part 2, Rites of Love: Wedding rites, the deep teaching"],
});

/** The three small walks. The ticks are a reminder kept in this browser only. */
export const WALK_STEPS: { id: string; text: string }[] = [
  { id: "stones", text: "Set stones at the corners, or wherever the line bends." },
  { id: "fence", text: "Walk the line where the fence will be, and see which trees want to stand where." },
  { id: "rooms", text: "Sit where the rooms will be, and picture them." },
];

export const walkKey = (planId: string) => `wr-walk-${planId}`;

/** A day as words: "March 14, 2026". The date is read as a plain calendar day, so no time zone moves it. */
export function dayWords(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return ymd;
  return `${MONTH_NAMES[Number(m[2]) - 1] ?? ""} ${Number(m[3])}, ${m[1]}`;
}

export interface VisitRow {
  /** the place in the stored list, which is what place.unvisit takes */
  index: number;
  date: string;
  note?: string;
}

/** A place's visits in time order, each with its place in the stored list. */
export function visitsInOrder(visits: Place["visits"]): VisitRow[] {
  return (visits ?? []).map((v, index) => ({ index, ...v })).sort((a, b) => a.date.localeCompare(b.date) || a.index - b.index);
}

const todayYmd = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const NIGHT = { land: "I slept there under the stars.", couple: "We slept there under the stars." };

/** What goes in a visit's line: a night under the stars, when it was one, then what was noticed. */
export function visitNote(night: boolean, noticed: string, isLand: boolean): string {
  return [night ? NIGHT[isLand ? "land" : "couple"] : "", noticed.trim()].filter(Boolean).join(" ").slice(0, LIMITS.note);
}

/** The visits and the day of knowing for one place. */
function GoingBack({ place, isLand }: { place: Place; isLand: boolean }) {
  const { act } = useWedding();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const [noticed, setNoticed] = useState("");
  const [night, setNight] = useState(false);
  const [knowing, setKnowing] = useState(false);
  const [knew, setKnew] = useState("");
  const we = isLand ? "I" : "we";
  const rows = visitsInOrder(place.visits);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const day = date || todayYmd();
    const note = visitNote(night, noticed, isLand);
    const r = await act({ step: "place.visit", id: place.id, date: day, ...(note ? { note } : {}) });
    if (r) {
      setOpen(false);
      setNoticed("");
      setNight(false);
    }
  };

  return (
    <div className="mt-4 border-t border-[var(--wr-line)] pt-4">
      <h3 className="m-0 text-[1.1rem] font-medium">{isLand ? "When I go back" : "When we go back"}</h3>
      {place.knewOn ? (
        <div className="mt-3 rounded-2xl border border-[var(--wr-line-strong)] bg-[var(--wr-card)] px-4 py-3" role="note">
          <p className="wr-hand m-0" style={{ fontSize: "1.5rem" }}>
            {isLand ? "The day I knew" : "The day we both knew"}: {dayWords(place.knewOn)}
          </p>
          <p className="wr-hint mt-1">{isLand ? "This is the place that called to me." : "This is the place that called to us."}</p>
        </div>
      ) : null}
      {rows.length === 0 ? (
        <p className="wr-hint mt-2">{isLand ? "No visits kept yet. Each time I go back I can write the day and what I noticed." : "No visits kept yet. Each time we go back we can write the day and what we noticed."}</p>
      ) : (
        <ol className="m-0 mt-3 list-none space-y-3 p-0" aria-label={isLand ? "My visits, oldest first" : "Our visits, oldest first"}>
          {rows.map((v) => (
            <li key={`${v.index}-${v.date}`} className="flex items-start justify-between gap-3">
              <div>
                <p className="m-0 text-[1.02rem] font-medium">{dayWords(v.date)}</p>
                {v.note ? <p className="m-0 text-[0.98rem] text-[var(--wr-soft)]">{v.note}</p> : null}
              </div>
              <Button variant="quiet" aria-label={`Remove the visit to ${place.name} on ${dayWords(v.date)}`} onClick={() => void act({ step: "place.unvisit", id: place.id, index: v.index })}>
                Remove
              </Button>
            </li>
          ))}
        </ol>
      )}

      {open ? (
        <form className="mt-3" onSubmit={save} noValidate>
          <Field label="The day" type="date" value={date} onChange={(e) => setDate(e.target.value)} max={todayYmd()} />
          <TextArea
            label={isLand ? "What I noticed" : "What we noticed"}
            hint="The light, the wind, who else was there, how it felt to stand still."
            value={noticed}
            onChange={(e) => setNoticed(e.target.value)}
            maxLength={LIMITS.note}
            rows={2}
          />
          <Check label={isLand ? "I slept there under the stars" : "We slept there under the stars"} checked={night} onChange={(e) => setNight(e.target.checked)} />
          <ButtonRow className="mt-3">
            <Button type="submit">Keep this visit</Button>
            <Button variant="quiet" onClick={() => setOpen(false)}>
              Not now
            </Button>
          </ButtonRow>
        </form>
      ) : (
        <ButtonRow className="mt-3">
          <Button
            variant="outline"
            onClick={() => {
              setDate(todayYmd());
              setOpen(true);
            }}
          >
            {isLand ? "I went back" : "We went back"}
          </Button>
        </ButtonRow>
      )}

      {knowing ? (
        <form
          className="mt-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!knew) return;
            const r = await act({ step: "place.update", id: place.id, knewOn: knew });
            if (r) setKnowing(false);
          }}
          noValidate
        >
          <Field
            label={isLand ? "The day I knew" : "The day we both knew"}
            hint={isLand ? "The day this place felt like the one." : `The day ${we} both stopped, looked at each other, and knew. Only if there was such a day.`}
            type="date"
            value={knew}
            onChange={(e) => setKnew(e.target.value)}
            max={todayYmd()}
          />
          <ButtonRow className="mt-2">
            <Button type="submit" disabled={!knew}>
              Keep this day
            </Button>
            <Button variant="quiet" onClick={() => setKnowing(false)}>
              Not now
            </Button>
          </ButtonRow>
        </form>
      ) : (
        <ButtonRow className="mt-2">
          <Button
            variant="outline"
            onClick={() => {
              setKnew(place.knewOn ?? todayYmd());
              setKnowing(true);
            }}
          >
            {place.knewOn ? "Change the day" : isLand ? "The day I knew" : "The day we both knew"}
          </Button>
          {place.knewOn ? (
            <Button variant="quiet" onClick={() => void act({ step: "place.update", id: place.id, knewOn: null })}>
              Clear the day
            </Button>
          ) : null}
        </ButtonRow>
      )}
    </div>
  );
}

/** Once a place is chosen: the short walk the books tell, ticked in this browser only. */
function WalkIt({ planId, isLand }: { planId: string; isLand: boolean }) {
  const { href } = useStage();
  const [ticked, setTicked] = useState<Record<string, boolean>>({});

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(walkKey(planId));
      if (raw) {
        const v = JSON.parse(raw) as Record<string, unknown>;
        setTicked(Object.fromEntries(WALK_STEPS.map((s) => [s.id, v[s.id] === true])));
      }
    } catch {
      /* storage can be blocked, and the list is only a reminder */
    }
  }, [planId]);

  const tick = (id: string, on: boolean) => {
    const next = { ...ticked, [id]: on };
    setTicked(next);
    try {
      window.localStorage.setItem(walkKey(planId), JSON.stringify(next));
    } catch {
      /* the tick still shows for now */
    }
  };

  return (
    <section aria-labelledby="walk-it" className="mt-8">
      <Card tone="gold">
        <h2 id="walk-it" className="m-0 text-[1.4rem] font-medium">
          Walk it before you draw it
        </h2>
        <p className="mt-1 mb-0 text-[1.02rem] leading-snug">
          {isLand ? "The books tell of going out onto the land first, and marking the design there with your own feet. If it suits you, try these three walks." : "The books tell of going out onto the land first, and marking the design there with your own feet. If it suits you, you can try these three walks."}
        </p>
        <div className="mt-3 space-y-1">
          {WALK_STEPS.map((s) => (
            <Check key={s.id} label={s.text} checked={!!ticked[s.id]} onChange={(e) => tick(s.id, e.target.checked)} />
          ))}
        </div>
        <p className="wr-hint mt-2">These ticks are just a reminder for you. They stay in this browser and are not saved anywhere else.</p>
        <CanonPanel panel={walkingCanon(isLand)} className="mt-3" />
        <ButtonRow className="mt-3">
          <Button href={href("design")}>On to drawing it</Button>
        </ButtonRow>
      </Card>
    </section>
  );
}

const MODES: { value: LandMode; label: string }[] = [
  { value: "have", label: "We have land" },
  { value: "borrowed", label: "Borrowed land" },
  { value: "looking", label: "Still looking" },
  { value: "dream", label: "Our dream place" },
];

/** Sizes are said as room, not as a box: each makes a land of that many square meters, with a soft line. */
const SIZE_PRESETS = [
  { value: "hectare", label: "About a hectare", area: 10000, ideal: true },
  { value: "half", label: "Half a hectare", area: 5000, ideal: false },
  { value: "garden", label: "A large garden", area: 1200, ideal: false },
  { value: "yard", label: "A backyard", area: 150, ideal: false },
] as const;
const SIZE_ASPECT = 150 / 110;
const sizeFrame = (area: number, seed: string) => {
  const o = organicLand(seed, area, SIZE_ASPECT);
  return { w: o.widthM, d: o.depthM };
};
const r1 = (n: number) => Math.round(n * 10) / 10;

const CLIMATES: { value: Climate; label: string; line: string }[] = [
  { value: "cold", label: "Cold", line: "Long winters and short summers, with deep frost." },
  { value: "temperate", label: "Temperate", line: "Four seasons, a frost in winter and warm summers." },
  { value: "mediterranean", label: "Mediterranean", line: "Hot dry summers and mild, wet winters." },
  { value: "subtropical", label: "Subtropical", line: "Hot, humid summers and winters with little or no frost." },
  { value: "tropical", label: "Tropical", line: "Warm all year, with a wet season and a dry one." },
  { value: "arid", label: "Dry", line: "Little rain, hot days and cool nights." },
];

const NOT_SURE = { value: "", label: "Not sure" };
const ZONES = [NOT_SURE, ...Array.from({ length: 13 }, (_, i) => ({ value: String(i + 1), label: `Zone ${i + 1}` }))];

/* ---------------- "Where is your land?": the open data, in words and small drawings ---------------- */

const MONTH_LETTERS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const SAMPLE_NOTE = "The sample cannot look a place up, because nothing in it is sent anywhere or saved. In your own design this card does it for you. Here you can still choose by hand below.";
const TRIED_NOTE = "I could not look that place up just now. The open data may be out of reach, or a lot of places have been looked up this hour. You can try again later, or choose by hand below.";

const PIN_WHY: Record<"empty" | "short" | "bad" | "range", string> = {
  empty: "Paste a map link or two numbers first.",
  short: "That is a short link, and short links hide the spot. Open it, then copy the long address from your browser, or copy the two numbers.",
  bad: "I could not find a spot in that. Try two numbers like 12.34, -56.78, or a link from Google Maps or OpenStreetMap.",
  range: "Latitude runs from -90 to 90 and longitude from -180 to 180. Check the two numbers.",
};

/** twelve bars of rain by month, and the temperature as a line over them */
function RainTemp({ rainMm, tempC }: { rainMm: number[]; tempC: number[] }) {
  const W = 360;
  const left = 8;
  const right = 352;
  const top = 22;
  const base = 128;
  const step = (right - left) / 12;
  const topRain = Math.max(...rainMm, 1);
  const nice = Math.max(25, Math.ceil(topRain / 25) * 25);
  const lo = Math.min(...tempC, 0) - 2;
  const hi = Math.max(...tempC, 0) + 2;
  const y = (t: number) => base - ((t - lo) / (hi - lo)) * (base - top);
  const pts = tempC.map((t, i) => `${(left + step * (i + 0.5)).toFixed(1)},${y(t).toFixed(1)}`).join(" ");
  const wet = rainMm.indexOf(Math.max(...rainMm));
  const dry = rainMm.indexOf(Math.min(...rainMm));
  const hot = tempC.indexOf(Math.max(...tempC));
  const cool = tempC.indexOf(Math.min(...tempC));
  const label = `Rain and temperature by month. The wettest month is ${MONTH_NAMES[wet]} with about ${rainMm[wet]} millimeters, the driest is ${MONTH_NAMES[dry]} with about ${rainMm[dry]}. The warmest month averages ${Math.round(tempC[hot])} degrees Celsius and the coolest ${Math.round(tempC[cool])}.`;
  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${W} 156`} role="img" aria-label={label} className="block h-auto w-full" style={{ maxWidth: 520 }}>
        <line x1={left} x2={right} y1={base} y2={base} stroke="var(--wr-line-strong)" strokeWidth="1" />
        {rainMm.map((r, i) => {
          const h = (r / nice) * (base - top);
          return <rect key={i} x={left + step * i + step * 0.15} y={base - h} width={step * 0.7} height={Math.max(h, 1)} rx="2" fill="var(--wr-river)" opacity="0.85" />;
        })}
        <polyline points={pts} fill="none" stroke="var(--wr-bark)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {tempC.map((t, i) => (
          <circle key={i} cx={left + step * (i + 0.5)} cy={y(t)} r="2.6" fill="var(--wr-card)" stroke="var(--wr-bark)" strokeWidth="1.6" />
        ))}
        {MONTH_LETTERS.map((m, i) => (
          <text key={i} x={left + step * (i + 0.5)} y={base + 16} textAnchor="middle" fontSize="12" fill="var(--wr-soft)" aria-hidden="true">
            {m}
          </text>
        ))}
        <text x={left} y={12} fontSize="11.5" fill="var(--wr-soft)" aria-hidden="true">
          {`Wettest month: ${rainMm[wet]} mm`}
        </text>
        <text x={right} y={12} fontSize="11.5" fill="var(--wr-soft)" textAnchor="end" aria-hidden="true">
          {`${Math.round(tempC[cool])} to ${Math.round(tempC[hot])} degrees C`}
        </text>
      </svg>
      <figcaption className="wr-hint mt-1 flex flex-wrap gap-x-4 gap-y-1">
        <span>
          <span aria-hidden="true" style={{ display: "inline-block", width: 12, height: 12, borderRadius: 3, background: "var(--wr-river)", verticalAlign: "-1px" }} /> Rain in a month
        </span>
        <span>
          <span aria-hidden="true" style={{ display: "inline-block", width: 14, height: 3, borderRadius: 2, background: "var(--wr-bark)", verticalAlign: "3px" }} /> Temperature
        </span>
      </figcaption>
      <div className="sr-only">
      <table>
        <caption>Rain and temperature by month</caption>
        <thead>
          <tr>
            <th scope="col">Month</th>
            <th scope="col">Rain in millimeters</th>
            <th scope="col">Temperature in degrees Celsius</th>
          </tr>
        </thead>
        <tbody>
          {MONTH_NAMES.map((m, i) => (
            <tr key={m}>
              <th scope="row">{m}</th>
              <td>{rainMm[i]}</td>
              <td>{tempC[i]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </figure>
  );
}

/** a year laid out in a line, with the frost-free stretch in green */
function FrostBar({ lastFrost, firstFrost }: { lastFrost?: string; firstFrost?: string }) {
  const W = 360;
  const left = 8;
  const span = 344;
  const x = (doy: number) => left + (doy / 365) * span;
  const a = lastFrost ? dayOfYear(lastFrost) : null;
  const b = firstFrost ? dayOfYear(firstFrost) : null;
  const free = a !== null && b !== null;
  const segs: [number, number][] = !free ? [[0, 365]] : a <= b ? [[a, b]] : [[0, b], [a, 365]];
  const label = free
    ? `The year as a line, with the frost-free stretch from ${frostWords(lastFrost)} to ${frostWords(firstFrost)} marked.`
    : "The year as a line, all of it frost free.";
  return (
    <svg viewBox={`0 0 ${W} 50`} role="img" aria-label={label} className="block h-auto w-full" style={{ maxWidth: 520 }}>
      <rect x={left} y={6} width={span} height={20} rx="4" fill="var(--wr-line)" stroke="var(--wr-line-strong)" strokeWidth="1" />
      {segs.map(([s, e], i) => (
        <rect key={i} x={x(s)} y={6} width={Math.max(x(e) - x(s), 1)} height={20} rx="4" fill="var(--wr-leaf)" />
      ))}
      {MONTH_LETTERS.map((m, i) => (
        <text key={i} x={x((i + 0.5) * (365 / 12))} y={44} textAnchor="middle" fontSize="12" fill="var(--wr-soft)" aria-hidden="true">
          {m}
        </text>
      ))}
    </svg>
  );
}

/** a small compass: where the wind comes from, over the year and in the cooler months */
function WindRose({ windFrom, winterWindFrom }: { windFrom?: Compass; winterWindFrom?: Compass }) {
  const c = 60;
  const arrow = (dir: Compass, color: string, dash?: string) => {
    const ang = (COMPASS.indexOf(dir) * 45 * Math.PI) / 180;
    const sx = c + 46 * Math.sin(ang);
    const sy = c - 46 * Math.cos(ang);
    const ex = c + 12 * Math.sin(ang);
    const ey = c - 12 * Math.cos(ang);
    // the head points inward: the wind blows from the edge toward the middle
    const hx = (r: number, off: number) => ex + r * Math.sin(ang + off);
    const hy = (r: number, off: number) => ey - r * Math.cos(ang + off);
    return (
      <g key={color} stroke={color} strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" fill="none" strokeDasharray={dash}>
        <line x1={sx} y1={sy} x2={ex} y2={ey} />
        <polyline points={`${hx(10, 0.5)},${hy(10, 0.5)} ${ex},${ey} ${hx(10, -0.5)},${hy(10, -0.5)}`} strokeDasharray="none" />
      </g>
    );
  };
  const label = `A compass showing the wind most often comes from ${windFrom ? COMPASS_WORDS[windFrom] : "no one direction"}${winterWindFrom ? `, and in the cooler months from ${COMPASS_WORDS[winterWindFrom]}` : ""}.`;
  return (
    <svg viewBox="-8 -6 136 132" role="img" aria-label={label} className="block h-auto shrink-0" style={{ width: 140 }}>
      <circle cx={c} cy={c} r="50" fill="var(--wr-card)" stroke="var(--wr-line-strong)" strokeWidth="1.2" />
      {COMPASS.map((d, i) => {
        const ang = (i * 45 * Math.PI) / 180;
        return <line key={d} x1={c + 50 * Math.sin(ang)} y1={c - 50 * Math.cos(ang)} x2={c + 45 * Math.sin(ang)} y2={c - 45 * Math.cos(ang)} stroke="var(--wr-line-strong)" strokeWidth="1.2" />;
      })}
      {(["N", "E", "S", "W"] as const).map((d) => {
        const ang = (COMPASS.indexOf(d) * 45 * Math.PI) / 180;
        return (
          <text key={d} x={c + 57 * Math.sin(ang)} y={c - 57 * Math.cos(ang) + 4} textAnchor="middle" fontSize="11" fill="var(--wr-soft)" aria-hidden="true">
            {d}
          </text>
        );
      })}
      {winterWindFrom ? arrow(winterWindFrom, "var(--wr-river)", "6 5") : null}
      {windFrom ? arrow(windFrom, "var(--wr-forest)") : null}
    </svg>
  );
}

/** a small compass: which way the ground falls, as an arrow, or a level line when it is flat */
function SlopeRose({ faces, pct }: { faces?: Compass; pct: number }) {
  const c = 60;
  const ang = faces ? (COMPASS.indexOf(faces) * 45 * Math.PI) / 180 : 0;
  const tx = c + 36 * Math.sin(ang);
  const ty = c - 36 * Math.cos(ang);
  const head = (off: number) => `${tx - 11 * Math.sin(ang + off)},${ty + 11 * Math.cos(ang + off)}`;
  const label = faces ? `A compass with an arrow showing the ground falls toward ${COMPASS_WORDS[faces]}, about ${pct} in 100.` : "A level line: the ground here is close to flat.";
  return (
    <svg viewBox="-8 -6 136 132" role="img" aria-label={label} className="block h-auto shrink-0" style={{ width: 140 }}>
      <circle cx={c} cy={c} r="50" fill="var(--wr-card)" stroke="var(--wr-line-strong)" strokeWidth="1.2" />
      {(["N", "E", "S", "W"] as const).map((d) => {
        const a = (COMPASS.indexOf(d) * 45 * Math.PI) / 180;
        return (
          <text key={d} x={c + 57 * Math.sin(a)} y={c - 57 * Math.cos(a) + 4} textAnchor="middle" fontSize="11" fill="var(--wr-soft)" aria-hidden="true">
            {d}
          </text>
        );
      })}
      {faces ? (
        <g stroke="var(--wr-gold)" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <line x1={c - 28 * Math.sin(ang)} y1={c + 28 * Math.cos(ang)} x2={tx} y2={ty} />
          <polyline points={`${head(0.55)} ${tx},${ty} ${head(-0.55)}`} />
        </g>
      ) : (
        <line x1="26" y1={c} x2="94" y2={c} stroke="var(--wr-gold)" strokeWidth="3.6" strokeLinecap="round" />
      )}
    </svg>
  );
}

/** a small compass: where the sun rises and sets at midsummer (warm) and at midwinter (cool) */
function SunRose({ sun }: { sun: SunHere }) {
  const c = 60;
  const at = (deg: number, r: number) => ({ x: c + r * Math.sin((deg * Math.PI) / 180), y: c - r * Math.cos((deg * Math.PI) / 180) });
  const ray = (deg: number | undefined, color: string, key: string) => {
    if (deg === undefined) return null;
    const a = at(deg, 12);
    const b = at(deg, 43);
    return (
      <g key={key}>
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeWidth="3" strokeLinecap="round" />
        <circle cx={b.x} cy={b.y} r="5" fill={color} />
      </g>
    );
  };
  const w = (d?: Compass) => (d ? COMPASS_WORDS[d] : "no direction");
  const label = `A compass of the sun. At midsummer it rises in ${w(sun.midsummer.sunrise)} and sets in ${w(sun.midsummer.sunset)}. At midwinter it rises in ${w(sun.midwinter.sunrise)} and sets in ${w(sun.midwinter.sunset)}.`;
  return (
    <svg viewBox="-8 -6 136 132" role="img" aria-label={label} className="block h-auto shrink-0" style={{ width: 140 }}>
      <circle cx={c} cy={c} r="50" fill="var(--wr-card)" stroke="var(--wr-line-strong)" strokeWidth="1.2" />
      {(["N", "E", "S", "W"] as const).map((d) => {
        const a = at(COMPASS.indexOf(d) * 45, 57);
        return (
          <text key={d} x={a.x} y={a.y + 4} textAnchor="middle" fontSize="11" fill="var(--wr-soft)" aria-hidden="true">
            {d}
          </text>
        );
      })}
      {ray(sun.midwinter.sunriseDeg, "var(--wr-river)", "wr")}
      {ray(sun.midwinter.sunsetDeg, "var(--wr-river)", "ws")}
      {ray(sun.midsummer.sunriseDeg, "var(--wr-gold)", "sr")}
      {ray(sun.midsummer.sunsetDeg, "var(--wr-gold)", "ss")}
    </svg>
  );
}

/** the hardiness zone, the Koppen class and our climate, as little chips */
function Facts({ facts, land }: { facts: PlaceFacts; land: Land }) {
  const climate = facts.koppen ? ourClimate(facts.koppen, facts.zone) : undefined;
  const label = CLIMATES.find((x) => x.value === climate)?.label;
  const word = label ? (climate === "mediterranean" ? label : label.toLowerCase()) : undefined;
  const days = frostFreeDays(facts.lastFrost, facts.firstFrost);
  const freezes = !!(facts.lastFrost && facts.firstFrost);
  const sun = sunHere({ hemisphere: facts.lat < 0 ? "S" : "N", facts });
  return (
    <>
      <ul className="m-0 mt-3 list-none space-y-2 p-0 text-[1.02rem] leading-snug">
        {facts.ecoregion ? (
          <li>
            Your area sits in the <strong className="font-semibold">{facts.ecoregion}</strong>
            {facts.biome ? `, part of the ${facts.biome} biome` : ""}.
          </li>
        ) : null}
        {facts.koppen && word ? (
          <li>
            Its climate is <strong className="font-semibold">{facts.koppen}</strong> in the Koppen system. Here that is a {word} climate.
          </li>
        ) : null}
        {facts.zone ? (
          <li>
            Hardiness <strong className="font-semibold">zone {facts.zone}</strong>, worked out from the coldest night of each of the last ten years.
          </li>
        ) : null}
        {facts.elevationM !== undefined ? (
          <li>{facts.elevationM <= 5 ? "Close to sea level" : `About ${facts.elevationM} meters above the sea`}, from a coarse map of the area.</li>
        ) : null}
      </ul>

      {facts.rainMm && facts.tempC ? (
        <section aria-labelledby="pf-rain" className="mt-4">
          <h4 id="pf-rain" className="wr-label m-0">
            Rain and warmth through the year
          </h4>
          <RainTemp rainMm={facts.rainMm} tempC={facts.tempC} />
        </section>
      ) : null}

      <section aria-labelledby="pf-frost" className="mt-4">
        <h4 id="pf-frost" className="wr-label m-0">
          Frost
        </h4>
        <FrostBar lastFrost={facts.lastFrost} firstFrost={facts.firstFrost} />
        <p className="m-0 mt-1 text-[1.02rem] leading-snug">
          {freezes
            ? `The last frost is usually around ${frostWords(facts.lastFrost)} and the first around ${frostWords(facts.firstFrost)}${days ? `, which leaves about ${days} frost-free days` : ""}.`
            : "It does not usually freeze here."}
        </p>
      </section>

      {facts.windFrom ? (
        <section aria-labelledby="pf-wind" className="mt-4">
          <h4 id="pf-wind" className="wr-label m-0">
            Wind
          </h4>
          <div className="flex items-center gap-4">
            <WindRose windFrom={facts.windFrom} winterWindFrom={facts.winterWindFrom} />
            <p className="m-0 text-[1.02rem] leading-snug">
              The wind comes most often from {COMPASS_WORDS[facts.windFrom]}
              {facts.winterWindFrom ? `, and in the cooler months from ${COMPASS_WORDS[facts.winterWindFrom]}` : ""}.
              {facts.winterWindFrom ? " The solid arrow is the year, the dashed one the cooler months." : ""}
            </p>
          </div>
        </section>
      ) : null}
      <section aria-labelledby="pf-slope" className="mt-4">
        <h4 id="pf-slope" className="wr-label m-0">
          The lie of the land
        </h4>
        {facts.slopePct !== undefined ? (
          <>
            <div className="flex items-center gap-4">
              <SlopeRose faces={facts.slopeFaces} pct={facts.slopePct} />
              <p className="m-0 text-[1.02rem] leading-snug">{slopeWords(facts.slopePct, facts.slopeFaces)}</p>
            </div>
            <p className="wr-hint mt-2">{SLOPE_CAUTION}</p>
          </>
        ) : (
          <p className="m-0 mt-1 text-[1.02rem] leading-snug">{SLOPE_INVITE}</p>
        )}
      </section>

      <section aria-labelledby="pf-sun" className="mt-4">
        <h4 id="pf-sun" className="wr-label m-0">
          The sun here
        </h4>
        <div className="flex flex-wrap items-center gap-4">
          <SunRose sun={sun} />
          <div className="min-w-[14rem] flex-1 text-[1.02rem] leading-snug">
            {sun.lines.map((line) => (
              <p key={line} className="m-0 mb-2 last:mb-0">
                {line}
              </p>
            ))}
          </div>
        </div>
        <p className="wr-hint mt-2">The warm dots are midsummer, the cool dots midwinter. The sun's path is worked out from your latitude. Trees, hills and buildings near you change how much of it reaches the ground.</p>
      </section>
      <span className="sr-only">{land.hemisphere === "S" ? "Southern hemisphere." : "Northern hemisphere."}</span>
    </>
  );
}

/** the card that asks where the land is, and shows what the open data says about it */
function WhereIsYourLand({ isLand }: { isLand: boolean }) {
  const { view, findPlace, clearError, sample, busy } = useWedding();
  const land = view.plan.land;
  const facts = land.facts;
  const [way, setWay] = useState<"" | "paste">("");
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const [note, setNote] = useState("");
  const [looking, setLooking] = useState(false);
  const result = useRef<HTMLHeadingElement>(null);
  const [fresh, setFresh] = useState(0);
  const [readSlope, setReadSlope] = useState(false);

  // after a lookup lands, bring the reader to what it found
  useEffect(() => {
    if (fresh) result.current?.focus();
  }, [fresh]);

  const run = async (pin: { lat: number; lon: number } | null, exactOk = false) => {
    setProblem("");
    setNote("");
    setLooking(true);
    // The rounded spot is what is kept. Only when the box is ticked, and the spot came from this browser's
    // location or exact numbers, the exact spot goes along once, for one slope reading, and is not kept.
    const find = findPlace;
    const ok = await find(pin ? { lat: roundPin(pin.lat), lon: roundPin(pin.lon) } : null, pin && exactOk && readSlope ? { exact: { lat: pin.lat, lon: pin.lon } } : undefined);
    setLooking(false);
    if (ok) {
      if (pin) {
        setFresh((n) => n + 1);
        setWay("");
      } else setNote("I forgot the place. The fields below keep what they say now.");
    } else {
      clearError();
      setNote(sample ? SAMPLE_NOTE : TRIED_NOTE);
    }
    return ok;
  };

  const here = () => {
    setProblem("");
    setNote("");
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setProblem("This browser cannot share where it is. You can paste a link or choose by hand instead.");
      return;
    }
    setLooking(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLooking(false);
        void run({ lat: p.coords.latitude, lon: p.coords.longitude }, true);
      },
      (e) => {
        setLooking(false);
        setProblem(
          e.code === 1
            ? "Your browser did not share where you are. You can paste a link or choose by hand instead."
            : "I could not get your location just now. You can paste a link or choose by hand instead.",
        );
      },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 },
    );
  };

  const paste = (e: FormEvent) => {
    e.preventDefault();
    const r = parsePin(text);
    if (!r.ok) {
      setProblem(PIN_WHY[r.why]);
      return;
    }
    // the exact numbers are dropped from the page as soon as they are read
    setText("");
    void run({ lat: r.lat, lon: r.lon }, true);
  };

  const wait = looking || busy;

  return (
    <Card as="section" tone="river" className="mt-2" aria-labelledby="where-land">
      <h2 id="where-land" className="m-0 text-[1.4rem] font-medium">
        Where is your land?
      </h2>
      <p className="mt-1 mb-0 text-[1.02rem] leading-snug">
        If you tell me roughly where it is, the open data can say what grows and blows there: the ecoregion, climate, rain, frost and wind. Then the plants and advice fit the place. You do not have to.
      </p>
      <p className="wr-hint mt-2" id="where-privacy">
        Only a rounded spot, about ten kilometers wide, is kept. The exact spot is never saved.
      </p>
      {sample ? <p className="wr-hint mt-1">{SAMPLE_NOTE}</p> : null}

      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button variant="outline" onClick={here} disabled={wait} aria-describedby="where-privacy">
          Use where I am now
        </Button>
        <Button variant="outline" onClick={() => setWay(way === "paste" ? "" : "paste")} aria-expanded={way === "paste"} aria-controls="where-paste">
          Paste a map link or coordinates
        </Button>
        <Button
          variant="quiet"
          onClick={() => {
            const to = document.getElementById("land-tells-title");
            to?.scrollIntoView({ block: "start" });
            to?.focus();
            setNote("Then the fields below are yours to fill in. You can ask the open data any time.");
          }}
        >
          I would rather choose by hand
        </Button>
      </div>
      <div className="mt-2">
        <Check
          label="Also read how the ground slopes right where I am"
          checked={readSlope}
          onChange={(e) => setReadSlope(e.target.checked)}
          hint="The exact spot is sent once to work that out and is not kept, only the slope is. It only applies to where I am now and to coordinates or a map link with a spot in it."
        />
      </div>

      {way === "paste" ? (
        <form id="where-paste" className="mt-3" onSubmit={paste} noValidate>
          <Field
            label="A map link or two numbers"
            hint="Like 12.34, -56.78, or a link from Google Maps or OpenStreetMap. Only the spot in it is read."
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            inputMode="text"
            error={problem || undefined}
          />
          <ButtonRow className="mt-2">
            <Button type="submit" disabled={wait}>
              Look this place up
            </Button>
          </ButtonRow>
        </form>
      ) : problem ? (
        <p className="wr-error mt-3" role="alert">
          {problem}
        </p>
      ) : null}

      <p className="wr-hint mt-3" role="status" aria-live="polite">
        {wait ? "Looking at the open data. This can take a few seconds." : note}
      </p>

      {facts ? (
        <div className="mt-4 border-t border-[var(--wr-line)] pt-4" id="place-facts">
          <h3 ref={result} tabIndex={-1} className="m-0 text-[1.2rem] font-medium outline-none focus-visible:underline">
            What the open data says about your area
          </h3>
          <p className="wr-hint mt-1">
            Around {facts.lat}, {facts.lon}, a spot about ten kilometers wide.
          </p>
          <Facts facts={facts} land={land} />
          <p className="mt-4 mb-0 text-[1.02rem] leading-snug">These are long-run averages for the area. They are not a measurement of this land, so walk it and trust what you see.</p>
          <p className="wr-hint mt-2">{facts.credit}</p>
          <ButtonRow className="mt-3">
            <Button variant="outline" disabled={wait} onClick={() => void run({ lat: facts.lat, lon: facts.lon })}>
              Look again
            </Button>
            <Button variant="quiet" disabled={wait} onClick={() => void run(null)}>
              Forget this place
            </Button>
          </ButtonRow>
        </div>
      ) : null}
    </Card>
  );
}

/** Does this place hold anything a person wrote or kept? An empty one can go at once. */
export const placeHolds = (p: Pick<Place, "note" | "felt" | "chosen" | "visits" | "knewOn">): boolean => !!(p.note?.trim() || p.felt?.trim() || p.chosen || p.visits?.length || p.knewOn);

/** What goes with a place when it is removed, in plain words. */
export function removeWords(p: Pick<Place, "note" | "felt" | "visits" | "knewOn">, alone: boolean): string {
  const parts: string[] = [];
  if (p.note?.trim() || p.felt?.trim()) parts.push("what is written about it");
  if (p.visits?.length) parts.push(p.visits.length === 1 ? "the visit kept there" : `the ${p.visits.length} visits kept there`);
  if (p.knewOn) parts.push(alone ? "the day I knew" : "the day we both knew");
  if (!parts.length) return "It goes from the list.";
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  return `${list[0].toUpperCase()}${list.slice(1)} ${parts.length === 1 && !/visits/.test(parts[0]) ? "goes" : "go"} with it, and this cannot be taken back.`;
}

export default function PlaceStage() {
  const { view, act } = useWedding();
  const { href } = useStage();
  const isLand = view.plan.kind === "land";
  const copy = isLand ? LAND_COPY.place : STAGE_COPY.place;
  const land = view.plan.land;
  const hasDesign = view.plan.items.length > 0;

  const seed = landSeed(view.plan.id);
  const sizes = SIZE_PRESETS.map((z) => ({ ...z, ...sizeFrame(z.area, seed) }));
  const preset = sizes.find((z) => Math.abs(z.w - land.widthM) < 0.06 && Math.abs(z.d - land.depthM) < 0.06)?.value;
  const [sizeSaid, setSizeSaid] = useState("");
  const [ownOpen, setOwnOpen] = useState(false);
  const own = ownOpen || !preset;
  const [w, setW] = useState(String(land.widthM));
  const [d, setD] = useState(String(land.depthM));
  const [sizeError, setSizeError] = useState("");
  const [pending, setPending] = useState<{ w: number; d: number } | null>(null);
  const [newName, setNewName] = useState("");
  // a place that holds notes, visits or the day we knew is only removed after a second, plain yes
  const [removing, setRemoving] = useState<string | null>(null);
  const [fresh, setFresh] = useState(0);
  // lane 2: the shape cards, as in the design's Land tab; "Draw my own" opens the design with the line tool tapping fresh corners
  const wideCards = useMedia("(min-width: 640px)", true);
  const [, navigate] = useLocation();

  /**
   * One land.set carries the new frame together with a line and a gate that
   * fit it, so the server never sees a line left outside the frame. A shape
   * the person chose keeps its kind of shape; a line they drew or traced is
   * stretched with the frame and kept.
   */
  const setSize = async (nw: number, nd: number) => {
    const old = land;
    const sx = nw / old.widthM;
    const sy = nd / old.depthM;
    const known = shapeNow(old, view.plan.id, readTries(view.plan.id));
    // a soft line is a dreamed shape, which stretches and stays itself; a line with true corners is theirs
    const scaleGate = { x: old.gate.x * sx, y: old.gate.y * sy };
    let boundary: Point[];
    let soft: boolean;
    let gate: Point;
    const traced = !!old.boundary && !known && !old.boundarySoft;
    if (old.boundary && !known) {
      boundary = old.boundary.map((q) => ({ x: r1(q.x * sx), y: r1(q.y * sy) }));
      soft = !!old.boundarySoft;
      gate = { x: r1(scaleGate.x), y: r1(scaleGate.y) };
    } else {
      const shape = known?.shape ?? "coast";
      const r = reshape({ widthM: nw, depthM: nd, gate: scaleGate }, outlineSeed(view.plan.id, known?.n ?? 0), shape);
      boundary = r.boundary ?? [];
      soft = shapeIsSoft(shape);
      gate = r.gate;
    }
    // a line saved before lines were checked may cross itself: it cannot be stretched, and I say so rather than fail without a word
    if (lineTrouble(boundary, soft)) {
      setPending(null);
      setSizeSaid(lineTrouble(boundary, soft) === "crosses" ? "Your line crosses itself, so I cannot stretch it to a new size. Draw it again in the design, then change the size here." : "At that size your line leaves no room inside it. Choose a larger size, or draw the line again in the design.");
      return;
    }
    const r = await act({ step: "land.set", widthM: nw, depthM: nd, boundary, boundarySoft: soft, gate });
    setPending(null);
    if (!r) {
      setSizeSaid("");
      return;
    }
    let said = traced ? "The land is resized, and the line you drew was kept and stretched to fit." : "The land is resized, and it keeps its shape.";
    // a small design grows with the land, so nothing is left in a corner
    const growing = nw > old.widthM || nd > old.depthM;
    // the living fence was laid along the new line by the step itself (lane 2), so it is not moved again here
    const fence = new Set(edgeFence(view.plan.items).map((it) => it.id));
    const things = view.plan.items.filter((it) => (it.at || it.row || it.path) && !fence.has(it.id));
    if (growing && things.length > 0 && things.length <= 40) {
      const frame = { widthM: nw, depthM: nd, boundary };
      const fit = (q: Point): Point => {
        const m = { x: r1(q.x * sx), y: r1(q.y * sy) };
        return onTheLand(frame, m) ? m : q;
      };
      for (const it of things) {
        await act({
          step: "item.update",
          id: it.id,
          patch: { ...(it.at ? { at: fit(it.at) } : {}), ...(it.row ? { row: fit(it.row) } : {}), ...(it.path ? { path: it.path.map(fit) } : {}) },
        });
      }
      said += " What stood on it moved outward with it.";
    } else if (growing && things.length > 40) {
      said += " Your plants stayed where they are.";
    }
    setSizeSaid(said);
  };
  // shrinking land that already has a design moves plants inward, so ask first
  const askSize = (nw: number, nd: number) => {
    if (nw === land.widthM && nd === land.depthM) return;
    if (hasDesign && (nw < land.widthM || nd < land.depthM)) setPending({ w: nw, d: nd });
    else void setSize(nw, nd);
  };

  const applyOwn = () => {
    const nw = Number(w);
    const nd = Number(d);
    if (![nw, nd].every((n) => Number.isFinite(n) && n >= LIMITS.landMinM && n <= LIMITS.landMaxM)) {
      setSizeError(`Each side should be between ${LIMITS.landMinM} and ${LIMITS.landMaxM} meters.`);
      return;
    }
    setSizeError("");
    askSize(nw, nd);
  };

  const climate = CLIMATES.find((c) => c.value === land.climate);
  const facts = land.facts;
  const fromData = {
    hemisphere: !!facts && land.hemisphere === (facts.lat < 0 ? "S" : "N"),
    climate: !!facts?.koppen && land.climate === ourClimate(facts.koppen, facts.zone),
    zone: !!facts?.zone && land.zone === facts.zone,
    wind: !!facts?.windFrom && land.windFrom === facts.windFrom,
  };
  const said = (yes: boolean) => (yes ? <span className="font-semibold"> Filled from the open data.</span> : undefined);
  const dir = (v: string): Compass | null => (v ? (v as Compass) : null);

  return (
    <Page title={copy.title} lead={copy.lead} hand={copy.hand}>
      <WhereIsYourLand isLand={isLand} />

      <Card className="mt-4">
        <Segmented
          label="Where are you with the land?"
          options={isLand ? MODES.map((m) => ({ ...m, label: LAND_COPY.modes[m.value] })) : MODES} value={land.mode}
          onChange={(mode) => void act({ step: "land.set", mode })}
        />
        {land.mode === "looking" || land.mode === "dream" ? (
          <p className="wr-hint mt-2">
            {isLand
              ? LAND_COPY.dreamHint
              : "The whole rite works on a place you are still dreaming of. Design it now as if you were standing on it, and carry the design to the land when you find it."}
          </p>
        ) : null}
      </Card>

      <section aria-labelledby="place-log" className="mt-8">
        <h2 id="place-log" className="m-0 text-[1.4rem] font-medium">
          {isLand ? LAND_COPY.walked : "The places we have walked"}
        </h2>
        <p className="wr-hand">{isLand ? LAND_COPY.walkedHand : "give the land a chance to call you both"}</p>
        <CanonPanel panel={courtingCanon(isLand)} className="mb-4" />
        {land.places.length === 0 ? (
          <Empty>{isLand ? LAND_COPY.noPlaces : "No places yet. Add the first one you walk, and write what you felt there."}</Empty>
        ) : (
          <ul className="m-0 list-none space-y-4 p-0">
            {land.places.map((p) => (
              <li key={p.id}>
                <Card tone={p.chosen ? "selected" : "plain"} as="div">
                  <div className="flex flex-wrap items-center gap-2">
                    {p.chosen ? <Chip tone="forest">The place</Chip> : null}
                  </div>
                  <KeptField
                    label="Name"
                    saved={p.name}
                    maxLength={LIMITS.name}
                    onKeep={(text) => {
                      const v = text.trim();
                      // an empty name is not kept: the place keeps the one it had
                      return !v || v === p.name || act({ step: "place.update", id: p.id, name: v });
                    }}
                  />
                  <KeptTextArea
                    label={isLand ? "What I know about it" : "What we know about it"}
                    saved={p.note ?? ""}
                    maxLength={LIMITS.note}
                    rows={2}
                    onKeep={(text) => {
                      const v = text.trim();
                      return v === (p.note ?? "") || act({ step: "place.update", id: p.id, note: v });
                    }}
                  />
                  <KeptTextArea
                    label={isLand ? LAND_COPY.felt : "What we felt there"}
                    className="[&_textarea]:!text-[1.45rem] [&_textarea]:!leading-tight [&_textarea]:![font-family:var(--wr-hand)] [&_textarea]:!text-[var(--wr-river-deep)]"
                    saved={p.felt ?? ""}
                    maxLength={LIMITS.note}
                    rows={2}
                    onKeep={(text) => {
                      const v = text.trim();
                      return v === (p.felt ?? "") || act({ step: "place.update", id: p.id, felt: v });
                    }}
                  />
                  <GoingBack place={p} isLand={isLand} />
                  <ButtonRow className="mt-3">
                    {p.chosen ? (
                      <Button variant="outline" onClick={() => void act({ step: "place.choose", id: null })}>
                        Not this one after all
                      </Button>
                    ) : (
                      <Button onClick={() => void act({ step: "place.choose", id: p.id })}>This is the place</Button>
                    )}
                    <Button variant="quiet" onClick={() => (placeHolds(p) ? setRemoving(p.id) : void act({ step: "place.remove", id: p.id }))}>
                      Remove {p.name}
                    </Button>
                  </ButtonRow>
                  {removing === p.id ? (
                    <div role="group" aria-label={`Remove ${p.name}?`} className="mt-3 border-t pt-3" style={{ borderColor: "var(--wr-line)" }}>
                      <p className="m-0 text-[15px]">Remove {p.name}? {removeWords(p, isLand)}</p>
                      <ButtonRow className="mt-2">
                        <Button
                          onClick={() => {
                            setRemoving(null);
                            void act({ step: "place.remove", id: p.id });
                          }}
                        >
                          Yes, remove it
                        </Button>
                        <Button variant="quiet" onClick={() => setRemoving(null)}>
                          Keep it
                        </Button>
                      </ButtonRow>
                    </div>
                  ) : null}
                </Card>
              </li>
            ))}
          </ul>
        )}

        <form
          className="mt-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const name = newName.trim();
            if (!name) return;
            const r = await act({ step: "place.add", name });
            if (r) {
              setNewName("");
              setFresh((n) => n + 1);
            }
          }}
        >
          <Field key={fresh} label="Add a place" hint="The south meadow, a grandmother's back field, a hill you dream of." value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={LIMITS.name} />
          <ButtonRow className="mt-2">
            <Button type="submit" variant="outline" disabled={!newName.trim()}>
              Add this place
            </Button>
          </ButtonRow>
        </form>
      </section>

      {land.places.some((p) => p.chosen) ? <WalkIt planId={view.plan.id} isLand={isLand} /> : null}

      <section aria-labelledby="land-tells-title" className="mt-10">
        <h2 id="land-tells-title" tabIndex={-1} className="m-0 text-[1.4rem] font-medium outline-none">
          {isLand ? "What the land tells me" : "What the land tells us"}
        </h2>
        <p className="wr-hint mt-1">These facts steer the plant list, the pond and the windbreak. You can change them any time.</p>

        <Card className="mt-3">
          <Segmented
            label="Size"
            options={[
              ...sizes.map((z) => ({ value: z.value as string, label: z.label, sub: `About ${Math.round(z.w).toLocaleString("en-US")} by ${Math.round(z.d).toLocaleString("en-US")} m${z.ideal ? ". The books' ideal" : ""}` })),
              { value: "own", label: isLand ? "My own size" : "Our own size", sub: `${Math.round(land.widthM).toLocaleString("en-US")} by ${Math.round(land.depthM).toLocaleString("en-US")} m` },
            ]}
            value={own ? "own" : preset}
            onChange={(v) => {
              if (v === "own") {
                setOwnOpen(true);
                setW(String(land.widthM));
                setD(String(land.depthM));
                return;
              }
              setOwnOpen(false);
              setPending(null);
              const z = sizes.find((x) => x.value === v)!;
              askSize(z.w, z.d);
            }}
          />
          {own ? (
            <div className="mt-2">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Width in meters" type="number" inputMode="decimal" min={LIMITS.landMinM} max={LIMITS.landMaxM} value={w} onChange={(e) => setW(e.target.value)} />
                <Field label="Depth in meters" type="number" inputMode="decimal" min={LIMITS.landMinM} max={LIMITS.landMaxM} value={d} onChange={(e) => setD(e.target.value)} />
              </div>
              {sizeError ? (
                <p className="wr-error mt-2" role="alert">
                  {sizeError}
                </p>
              ) : null}
              <ButtonRow className="mt-3">
                <Button variant="outline" onClick={applyOwn}>
                  Use this size
                </Button>
              </ButtonRow>
            </div>
          ) : null}
          <p className="wr-hint mt-2" role="status" aria-live="polite">
            {sizeSaid}
          </p>
          {pending ? (
            <Notice tone="ask" title="Smaller land">
              <p className="m-0">
                You already have a design. On this smaller land, plants that fall outside move inward to stay on it. Nothing is lost, but some may now stand close together.
              </p>
              <ButtonRow className="mt-2">
                <Button onClick={() => void setSize(pending.w, pending.d)}>Make it smaller</Button>
                <Button variant="quiet" onClick={() => setPending(null)}>
                  Keep it as it is
                </Button>
              </ButtonRow>
            </Notice>
          ) : null}
        </Card>

        <Card className="mt-4">
          <ShapePicker plan={view.plan} wide={wideCards} onDrawOwn={() => navigate(`${href("design")}?tool=boundary`)} />
        </Card>

        <Card className="mt-4">
          <Segmented
            label="Which half of the world"
            options={[
              { value: "N", label: "Northern" },
              { value: "S", label: "Southern" },
            ]}
            value={land.hemisphere}
            onChange={(hemisphere) => void act({ step: "land.set", hemisphere })}
          />
          {fromData.hemisphere ? <p className="wr-hint mt-1">Filled from the open data.</p> : null}
          <Select
            label="Climate"
            hint={<>{climate?.line}{said(fromData.climate)}</>}
            value={land.climate}
            onChange={(e) => void act({ step: "land.set", climate: e.target.value as Climate })}
            options={CLIMATES.map((c) => ({ value: c.value, label: c.label }))}
          />
          <Select
            label="Hardiness zone, if you know it"
            hint={said(fromData.zone)}
            value={land.zone ? String(land.zone) : ""}
            onChange={(e) => void act({ step: "land.set", zone: e.target.value ? Number(e.target.value) : null })}
            options={ZONES}
          />
        </Card>

        <Card className="mt-4">
          <Select
            label="Which way is up on your map"
            hint="Pick the compass direction you want at the top of the page. North is usual."
            value={land.upIs}
            onChange={(e) => {
              const upIs = e.target.value as Compass;
              void act({ step: "land.set", upIs, gate: defaultGate({ ...land, upIs }) });
            }}
            options={COMPASS_OPTIONS}
          />
          <Select
            label="The slope faces"
            value={land.slopeFaces ?? ""}
            onChange={(e) => void act({ step: "land.set", slopeFaces: dir(e.target.value) })}
            options={[NOT_SURE, ...COMPASS_OPTIONS]}
          />
          <Select
            label="Water runs toward"
            value={land.waterRunsTo ?? ""}
            onChange={(e) => void act({ step: "land.set", waterRunsTo: dir(e.target.value) })}
            options={[NOT_SURE, ...COMPASS_OPTIONS]}
          />
          <Select
            label="The wind comes from"
            hint={said(fromData.wind)}
            value={land.windFrom ?? ""}
            onChange={(e) => void act({ step: "land.set", windFrom: dir(e.target.value) })}
            options={[NOT_SURE, ...COMPASS_OPTIONS]}
          />
        </Card>
      </section>

      <ButtonRow className="mt-8">
        <Button href={href("design")} size="large">
          On to the design
        </Button>
      </ButtonRow>
    </Page>
  );
}
