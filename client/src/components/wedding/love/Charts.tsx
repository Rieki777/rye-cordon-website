/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Human Design and Gene Keys for each partner, side by side, then the two of
 * them together (lane LOVE). Loaded only through ./LazyCharts, as its own chunk,
 * because it carries the sky calculation (astronomy-engine).
 *
 * The flow and the drawing follow village-os (https://github.com/ReGen-Civics/
 * village-os, AGPL-3.0-or-later, Copyright (c) 2026 ReGen Civics and the Village
 * OS contributors), at commit 04e7309e: the birth form and its "one more check"
 * from client/src/pages/GeneKeys.tsx, the six-line glyph from
 * client/src/components/geneKeys/GeneKeysReveal.tsx, the sphere tiles and "how
 * you work best" from GeneKeysLines.tsx, the six lines and who holds each from
 * CircleLines.tsx, and what each brings from GeneKeysComplements.tsx. Restyled
 * to this app's paper, forest green and serif, and rewritten for two partners in
 * one design: no village-os accounts, sharing, badges or guide.
 *
 * Each partner adds and removes only their own birth details (the reducer
 * refuses anything else). What is kept is the birth date, time, zone and town;
 * the chart is worked out here, every time, and never sent anywhere.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button, ButtonRow, Card, Check, Chip, Field, Select } from "@/components/wedding/kit";
import { useWedding } from "@/components/wedding/store";
import { CHARTS } from "@shared/wedding/love/copy";
import { GENE_KEYS_SITE, MOON_SPHERES, CENTER_NAMES, pairOf, viewOf, withArticle, type GeneKeysView, type SphereView } from "@shared/wedding/love/geneKeys";
import { allZones, countryName, loadTowns, searchTowns, zoneKnown, zoneName, type Town } from "@shared/wedding/love/places";
import { resultAt, resultsAcross, zonedToUtc, type TimeWindow } from "@shared/wedding/love/sky";
import { other, who } from "@shared/wedding/terms";
import type { Birth, Plan, Seat } from "@shared/wedding/types";

type PartId = (typeof CHARTS.parts)[number]["id"];

/* ---------------- reading a birth ---------------- */

function spansOf(part: PartId | undefined): [number, number][] {
  const p = CHARTS.parts.find((x) => x.id === (part ?? "unknown")) ?? CHARTS.parts[4];
  return p.spans.map(([a, b]) => [a, b] as [number, number]);
}

function ymd(date: string): { year: number; month: number; day: number } {
  const [year, month, day] = date.split("-").map(Number);
  return { year, month, day };
}

/** The chart of a kept birth, worked out here. Null when the browser cannot read it. */
export function chartOfBirth(b: Birth): GeneKeysView | null {
  try {
    if (!zoneKnown(b.zone)) return null;
    const d = ymd(b.date);
    let minute: number;
    if (b.time) {
      const [h, m] = b.time.split(":").map(Number);
      minute = h * 60 + m;
    } else {
      // kept without a time only when the whole of that part of the day reads the same: its first minute stands for it
      minute = spansOf(b.about)[0][0];
    }
    return viewOf(resultAt(zonedToUtc(d.year, d.month, d.day, Math.floor(minute / 60), minute % 60, b.zone)).chart);
  } catch {
    return null;
  }
}

function clock(minute: number): string {
  const h = Math.floor(minute / 60), m = minute % 60;
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}:${m < 10 ? "0" : ""}${m} ${h < 12 ? "am" : "pm"}`;
}

const hhmm = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

function callOf(plan: Plan, seat: Seat): string {
  const w = who(plan, seat);
  if (w.name) return w.name;
  return plan.kind === "land" ? "Your co-designer" : w.call.charAt(0).toUpperCase() + w.call.slice(1);
}

/* ---------------- the drawing ---------------- */

/** Six lines, read from the bottom up. The first of a profile is solid, the second a ring (village-os's reveal). */
function LinesGlyph({ lines, size = "normal" }: { lines: [number, number]; size?: "normal" | "small" }) {
  const w = size === "small" ? "w-10" : "w-14";
  return (
    <span aria-hidden="true" className={`flex ${w} shrink-0 flex-col-reverse gap-[5px]`}>
      {[1, 2, 3, 4, 5, 6].map((n) => (
        <span
          key={n}
          className={`block h-[9px] rounded-[5px_9px_6px_8px] ${
            n === lines[0]
              ? "bg-[var(--wr-forest)]"
              : n === lines[1]
                ? "border-2 border-[var(--wr-forest)] bg-[var(--wr-sage)]"
                : "bg-[var(--wr-line)]"
          }`}
        />
      ))}
    </span>
  );
}

function SphereTile({ s, moonNote }: { s: SphereView; moonNote?: boolean }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-[14px_18px_14px_20px] border-[1.5px] border-[var(--wr-line)] bg-[var(--wr-paper)] p-3">
      <span className="text-[0.95rem] font-medium leading-snug">{s.name}</span>
      {s.tagline ? <span className="text-[0.85rem] leading-snug text-[var(--wr-soft)]">{s.tagline}</span> : null}
      <span className="text-[1.9rem] leading-tight text-[var(--wr-forest)]">{s.keyLine}</span>
      <span className="text-[0.85rem] leading-snug">{CHARTS.line(s.line, s.word)}</span>
      {moonNote ? <span className="text-[0.8rem] text-[var(--wr-soft)]">*</span> : null}
    </div>
  );
}

const EYEBROW = "m-0 font-mono text-[0.8rem] font-medium uppercase tracking-[0.1em] text-[var(--wr-label)]";

/** One person's chart: the profile, Human Design's basics, then the Gene Keys sequences. */
export function ChartView({ view, note }: { view: GeneKeysView; note?: string }) {
  return (
    <div className="flex flex-col gap-4" data-chart>
      <div className="flex items-center gap-4">
        <LinesGlyph lines={view.lines} />
        <div className="min-w-0">
          <p className={EYEBROW}>
            {CHARTS.geneKeys} {CHARTS.profile.toLowerCase()} {view.profile}
          </p>
          <p className="wr-hand m-0 text-[1.9rem] leading-tight">{view.names}</p>
          {note ? <p className="wr-hint m-0">{note}</p> : null}
        </div>
      </div>

      <div className="rounded-[18px_14px_20px_14px] border-[1.5px] border-[var(--wr-line)] bg-[var(--wr-paper)] p-3.5">
        <p className={EYEBROW}>{CHARTS.humanDesign}</p>
        <p className="m-0 mt-1 text-[1.35rem] leading-snug">{withArticle(view.type).replace(/^./, (c) => c.toUpperCase())}</p>
        <dl className="m-0 mt-2 flex flex-col gap-2 text-[0.98rem]">
          <div>
            <dt className="font-medium">
              {CHARTS.strategy}: {view.strategy}
            </dt>
            <dd className="m-0 text-[var(--wr-soft)]">
              {view.strategyLine}
            </dd>
          </div>
          <div>
            <dt className="font-medium">
              {CHARTS.authority}: {view.authorityName}
            </dt>
            <dd className="m-0 text-[var(--wr-soft)]">
              {view.authorityLine}
            </dd>
          </div>
          <div>
            <dt className="font-medium">{CHARTS.profile}</dt>
            <dd className="m-0 text-[var(--wr-soft)]">
              {view.profile}
            </dd>
          </div>
          <div>
            <dt className="font-medium">{CHARTS.centers}</dt>
            <dd className="m-0 text-[var(--wr-soft)]">{view.centers.length ? view.centers.map((c) => CENTER_NAMES[c]).join(", ") : CHARTS.centersNone}</dd>
          </div>
          <div>
            <dt className="font-medium">{CHARTS.channels}</dt>
            <dd className="m-0 text-[var(--wr-soft)]">{view.channels.length ? view.channels.join(", ") : CHARTS.channelsNone}</dd>
          </div>
        </dl>
      </div>

      <div>
        <p className={EYEBROW}>{CHARTS.activation}</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {view.spheres.map((s) => (
            <SphereTile key={s.sphere} s={s} />
          ))}
        </div>
      </div>

      <details className="wr-venus group rounded-[16px_20px_16px_18px] border-[1.5px] border-[var(--wr-line)] bg-[var(--wr-card)] px-3.5 py-1">
        <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 font-medium [&::-webkit-details-marker]:hidden">
          <span>{CHARTS.venus}</span>
          <ChevronDown aria-hidden size={20} className="flex-none transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-2 mb-3 grid grid-cols-2 gap-2">
          {view.love.map((s) => (
            <SphereTile key={s.sphere} s={s} moonNote={MOON_SPHERES.has(s.sphere)} />
          ))}
        </div>
        <p className="wr-hint mb-3">* {CHARTS.moonNote}</p>
      </details>
    </div>
  );
}

/** The two of us: who holds which of the six lines, and what each brings the other (village-os's circle lines and complements). */
export function PairView({ a, b, aName, bName }: { a: GeneKeysView; b: GeneKeysView; aName: string; bName: string }) {
  const pair = pairOf(a, b);
  const lineList = (ls: number[]) => ls.map((l) => `line ${l} (${pair.byLine[l - 1].word})`).join(" and ");
  return (
    <section className="mt-6 border-t border-[var(--wr-line)] pt-5" aria-labelledby="love-pair-h" data-love-pair>
      <h3 id="love-pair-h" className="m-0 text-[1.2rem] font-medium">
        {CHARTS.pairTitle}
      </h3>
      <p className="wr-hint m-0 mt-1">{CHARTS.pairLead}</p>
      <p className="m-0 mt-3">{CHARTS.pairHeld(pair.held.length)}</p>
      <ol className="m-0 mt-2 flex list-none flex-col-reverse p-0">
        {pair.byLine.map((l) => {
          const held = l.a || l.b;
          return (
            <li key={l.line} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--wr-line)] py-2.5 first:border-b-0">
              <span
                aria-hidden="true"
                className={`h-[9px] w-12 shrink-0 rounded-[5px_9px_6px_8px] ${held ? "bg-[var(--wr-forest)]" : "border-2 border-dashed border-[var(--wr-gold)]"}`}
              />
              <span className="w-32 shrink-0 text-[1.05rem]">
                {l.line} · {l.word}
              </span>
              <span className="flex flex-wrap gap-1.5">
                {l.a ? <Chip tone="forest">{aName}</Chip> : null}
                {l.b ? <Chip tone="forest">{bName}</Chip> : null}
                {!held ? <Chip tone="gold">{CHARTS.pairOpen}</Chip> : null}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="wr-hint m-0 mt-2">{CHARTS.pairRead}</p>
      <div className="mt-3 flex flex-col gap-1">
        {pair.aFills.length || pair.bFills.length ? (
          <>
            {pair.aFills.length ? <p className="m-0">{CHARTS.pairBrings(aName, lineList(pair.aFills))}</p> : null}
            {pair.bFills.length ? <p className="m-0">{CHARTS.pairBrings(bName, lineList(pair.bFills))}</p> : null}
          </>
        ) : (
          <p className="m-0">{CHARTS.pairSame}</p>
        )}
        <p className="m-0">{CHARTS.pairTypes(a.type, b.type)}</p>
      </div>
    </section>
  );
}

/* ---------------- the birth form ---------------- */


function BirthForm({ start, onDone, onCancel }: { start: Birth | undefined; onDone: (b: Birth) => Promise<unknown>; onCancel?: () => void }) {
  const [date, setDate] = useState(start?.date ?? "");
  const [time, setTime] = useState(start?.time && !start.chosen ? start.time : "");
  const [unknownTime, setUnknownTime] = useState(!!start && !start.time);
  const [part, setPart] = useState<PartId>(start?.about ?? "unknown");
  const [typed, setTyped] = useState("");
  const [town, setTown] = useState<Town | null>(start?.place ? { name: start.place, key: "", country: "", zone: start.zone } : null);
  const [towns, setTowns] = useState<Town[] | null>(null);
  const [townsFailed, setTownsFailed] = useState(false);
  const [zonePick, setZonePick] = useState(!!start && !start.place);
  const [zone, setZone] = useState(start && !start.place ? start.zone : "");
  const [problem, setProblem] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [windows, setWindows] = useState<TimeWindow[] | null>(null);
  const [mine, setMine] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    loadTowns()
      .then((t) => live && setTowns(t))
      .catch(() => {
        if (live) {
          setTownsFailed(true);
          setZonePick(true);
        }
      });
    return () => {
      live = false;
    };
  }, []);

  const matches = useMemo(() => (towns && !town ? searchTowns(towns, typed) : []), [towns, town, typed]);
  const zones = useMemo(() => (zonePick ? allZones() : []), [zonePick]);
  const theZone = zonePick ? zone : (town?.zone ?? "");

  const base = (): Birth => {
    const b: Birth = { date, zone: theZone };
    if (!zonePick && town) b.place = town.name;
    return b;
  };

  const save = async (b: Birth) => {
    setWorking(true);
    try {
      await onDone(b);
    } finally {
      setWorking(false);
    }
  };

  const read = () => {
    const today = new Date().toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setProblem(CHARTS.needDate);
    if (date > today) return setProblem(CHARTS.futureDate);
    if (!unknownTime && !time) return setProblem(CHARTS.needTime);
    if (!theZone || !zoneKnown(theZone)) return setProblem(CHARTS.needZone);
    setProblem(null);
    setWorking(true);
    // let "Reading the sky" paint before the scan, which takes a moment on a slow phone
    window.setTimeout(() => {
      try {
        const d = ymd(date);
        let found: TimeWindow[];
        let at: number | null = null;
        if (unknownTime) {
          found = spansOf(part).flatMap(([from, to]) => resultsAcross(d, theZone, from, to, 20));
        } else {
          const [h, m] = time.split(":").map(Number);
          at = h * 60 + m;
          found = resultsAcross(d, theZone, Math.max(0, at - 30), Math.min(1439, at + 30), 5);
        }
        setMine(at);
        if (found.length === 1) {
          setWorking(false);
          void save(at !== null ? { ...base(), time } : { ...base(), about: part });
        } else {
          setWindows(found);
          setWorking(false);
        }
      } catch {
        setProblem(CHARTS.badDate);
        setWorking(false);
      }
    }, 30);
  };

  if (windows) {
    return (
      <div className="flex flex-col gap-3" data-birth-choose>
        <h4 className="m-0 text-[1.1rem] font-medium">{CHARTS.shiftTitle(mine === null)}</h4>
        <p className="m-0">{CHARTS.shiftLead(mine === null)}</p>
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {windows.map((w) => {
            const v = viewOf(w.result.chart);
            const yours = mine !== null && mine >= w.from && mine < w.to;
            return (
              <li key={w.from}>
                <button
                  type="button"
                  disabled={working}
                  className="flex min-h-[60px] w-full items-center gap-3 rounded-[16px_20px_16px_18px] border-[1.5px] border-[var(--wr-line-strong)] bg-[var(--wr-card)] px-3 py-2 text-left hover:border-[var(--wr-forest)]"
                  style={{ font: "inherit", color: "inherit" }}
                  onClick={() => {
                    // their own time when it falls in this window; otherwise the middle of the window, marked as chosen
                    const b: Birth = yours ? { ...base(), time } : { ...base(), time: hhmm(Math.floor((w.from + w.to - 1) / 2)), chosen: true };
                    void save(b);
                  }}
                >
                  <LinesGlyph lines={v.lines} size="small" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-medium">{CHARTS.window(clock(w.from), clock(w.to - 1))}</span>
                    <span className="text-[0.95rem] text-[var(--wr-soft)]">
                      {v.profile} · {v.names} · {v.type}
                    </span>
                  </span>
                  {yours ? <Chip tone="forest">{CHARTS.yourTime}</Chip> : null}
                </button>
              </li>
            );
          })}
        </ul>
        <ButtonRow>
          <Button variant="quiet" onClick={() => setWindows(null)}>
            {CHARTS.edit}
          </Button>
        </ButtonRow>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3" data-birth-form>
      <Field label={CHARTS.date} type="date" min="1800-01-01" value={date} onChange={(e) => setDate(e.target.value)} className="max-w-[14rem]" />
      <Field label={CHARTS.time} type="time" value={time} disabled={unknownTime} onChange={(e) => setTime(e.target.value)} className="max-w-[14rem]" />
      <Check label={CHARTS.noTime} checked={unknownTime} onChange={(e) => setUnknownTime(e.target.checked)} />
      {unknownTime ? (
        <fieldset className="m-0 flex flex-col gap-2 rounded-[16px_20px_16px_18px] border-[1.5px] border-[var(--wr-line)] p-3">
          <legend className="px-1 text-[0.98rem] font-medium">{CHARTS.roughly}</legend>
          <div className="flex flex-wrap gap-2">
            {CHARTS.parts.map((x) => (
              <label
                key={x.id}
                className={`inline-flex min-h-[44px] cursor-pointer items-center rounded-full border-[1.5px] px-4 has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-[var(--wr-river-deep)] ${
                  part === x.id ? "border-[var(--wr-forest)] bg-[var(--wr-sage)]" : "border-[var(--wr-line-strong)] bg-[var(--wr-card)]"
                }`}
              >
                <input type="radio" name="love-part" className="sr-only" checked={part === x.id} onChange={() => setPart(x.id)} />
                {x.label}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      {!zonePick ? (
        <div className="flex flex-col gap-1.5">
          <Field
            label={CHARTS.town}
            hint={CHARTS.townHint}
            autoComplete="off"
            placeholder={towns ? CHARTS.townPlaceholder : CHARTS.townLoading}
            value={town ? `${town.name}${town.country ? `, ${countryName(town.country)}` : ""}` : typed}
            onChange={(e) => {
              setTown(null);
              setTyped(e.target.value);
            }}
          />
          {town ? <p className="wr-hint m-0">{zoneName(town.zone)}</p> : null}
          {matches.length ? (
            <ul className="m-0 flex list-none flex-col overflow-hidden rounded-[14px] border-[1.5px] border-[var(--wr-line)] bg-[var(--wr-card)] p-0" aria-label="Matching towns">
              {matches.map((p) => (
                <li key={`${p.name}|${p.country}|${p.zone}`} className="border-t border-[var(--wr-line)] first:border-t-0">
                  <button
                    type="button"
                    className="flex min-h-[48px] w-full flex-col items-start px-3 py-2 text-left hover:bg-[var(--wr-sage)]"
                    style={{ font: "inherit", color: "inherit", background: "transparent", border: 0 }}
                    onClick={() => {
                      setTown(p);
                      setTyped("");
                    }}
                  >
                    <span>
                      {p.name}, {countryName(p.country)}
                    </span>
                    <span className="text-[0.85rem] text-[var(--wr-soft)]">{zoneName(p.zone)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {towns && !town && typed.trim().length >= 2 && !matches.length ? <p className="wr-hint m-0">{CHARTS.townNone}</p> : null}
          <ButtonRow>
            <Button variant="quiet" onClick={() => setZonePick(true)}>
              {CHARTS.zonePick}
            </Button>
          </ButtonRow>
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          {townsFailed ? <p className="wr-hint m-0">{CHARTS.townFailed}</p> : null}
          <Select
            label={CHARTS.zone}
            hint={CHARTS.zoneHint}
            value={zone}
            onChange={(e) => setZone(e.target.value)}
            options={[{ value: "", label: "Pick one" }, ...zones.map((z) => ({ value: z, label: z.replace(/_/g, " ") }))]}
          />
          {!townsFailed ? (
            <ButtonRow>
              <Button variant="quiet" onClick={() => setZonePick(false)}>
                {CHARTS.town}
              </Button>
            </ButtonRow>
          ) : null}
        </div>
      )}

      {problem ? (
        <p className="wr-error m-0" role="alert">
          {problem}
        </p>
      ) : null}
      <ButtonRow>
        <Button onClick={read} disabled={working}>
          {working ? CHARTS.saving : CHARTS.save}
        </Button>
        {onCancel ? (
          <Button variant="quiet" onClick={onCancel} disabled={working}>
            {CHARTS.cancel}
          </Button>
        ) : null}
      </ButtonRow>
      <p className="wr-hint m-0">{CHARTS.townsCredit}</p>
    </div>
  );
}

/* ---------------- one person, and the whole ---------------- */

function noteOf(b: Birth): string {
  if (b.chosen) return CHARTS.chosenNote;
  if (!b.time) {
    const p = CHARTS.parts.find((x) => x.id === b.about);
    return p && p.id !== "unknown" ? CHARTS.roughNote(p.label) : CHARTS.noTimeNote;
  }
  return "";
}

function Mine({ birth, solo }: { birth: Birth | undefined; solo: boolean }) {
  const { act, view } = useWedding();
  const me: Seat = view.seat ?? "a";
  const [editing, setEditing] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const chart = useMemo(() => (birth ? chartOfBirth(birth) : null), [birth]);
  // once the details are kept, focus moves to the chart's first control, never the page body
  const after = useRef<HTMLButtonElement>(null);
  const [focusAfter, setFocusAfter] = useState(false);
  useEffect(() => {
    if (focusAfter && !editing && birth) {
      after.current?.focus();
      setFocusAfter(false);
    }
  }, [focusAfter, editing, birth]);
  const keep = async (b: Birth) => {
    const ok = await act({ step: "love.birth", seat: me, birth: b });
    if (ok) {
      setEditing(false);
      setSaid(null);
      setFocusAfter(true);
    }
  };
  if (!birth || editing) {
    return (
      <div className="flex flex-col gap-3">
        <BirthForm start={birth} onDone={keep} onCancel={birth ? () => setEditing(false) : undefined} />
        {said ? (
          <p className="m-0" role="status">
            {said}
          </p>
        ) : null}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {chart ? <ChartView view={chart} note={noteOf(birth)} /> : <p className="wr-error m-0">{CHARTS.badDate}</p>}
      <ButtonRow>
        <Button variant="outline" ref={after} onClick={() => setEditing(true)}>
          {CHARTS.edit}
        </Button>
        <Button
          variant="quiet"
          onClick={async () => {
            const ok = await act({ step: "love.birth", seat: me, birth: null });
            if (ok) setSaid(solo ? CHARTS.soloRemoved : CHARTS.removed);
          }}
        >
          {CHARTS.remove}
        </Button>
      </ButtonRow>
    </div>
  );
}

export default function Charts({ solo = false }: { solo?: boolean }) {
  const { view } = useWedding();
  const plan = view.plan;
  const me: Seat = view.seat ?? "a";
  const them = other(me);
  const births = plan.couple.love?.birth ?? {};
  const mineView = useMemo(() => (births[me] ? chartOfBirth(births[me]!) : null), [births[me]]);
  const theirView = useMemo(() => (births[them] ? chartOfBirth(births[them]!) : null), [births[them]]);
  if (view.role !== "partner") return null;

  if (solo) {
    return (
      <div className="mt-4">
        <Mine birth={births[me]} solo />
        <Credits />
      </div>
    );
  }

  const myName = CHARTS.whose.mine;
  const theirName = callOf(plan, them);
  return (
    <div className="mt-4">
      {/* one chart runs the card's whole width; two sit side by side once both are there */}
      <div className={`grid gap-5 ${births[me] && births[them] ? "md:grid-cols-2" : ""}`}>
        <section aria-labelledby="love-chart-me" className="min-w-0">
          <h3 id="love-chart-me" className="m-0 text-[1.2rem] font-medium">
            {myName}
          </h3>
          <div className="mt-2">
            <Mine birth={births[me]} solo={false} />
          </div>
        </section>
        <section aria-labelledby="love-chart-them" className="min-w-0">
          <h3 id="love-chart-them" className="m-0 text-[1.2rem] font-medium">
            {theirName}
          </h3>
          <div className="mt-2">
            {births[them] ? (
              theirView ? (
                <ChartView view={theirView} note={noteOf(births[them]!)} />
              ) : (
                <p className="wr-error m-0">{CHARTS.badDate}</p>
              )
            ) : (
              <p className="wr-hint m-0">{CHARTS.notYet(theirName)}</p>
            )}
          </div>
        </section>
      </div>
      {mineView && theirView ? (
        <PairView a={mineView} b={theirView} aName={CHARTS.whose.mine} bName={theirName} />
      ) : (
        <p className="wr-hint m-0 mt-5">{CHARTS.pairWaiting}</p>
      )}
      <Credits />
    </div>
  );
}

function Credits() {
  return (
    <div className="mt-5 flex flex-col gap-1 border-t border-[var(--wr-line)] pt-3">
      <p className="wr-hint m-0">{CHARTS.gkCredit}</p>
      <p className="wr-hint m-0">{CHARTS.hdCredit}</p>
      <p className="m-0">
        <a className="inline-flex min-h-[44px] items-center underline underline-offset-4" href={GENE_KEYS_SITE} target="_blank" rel="noopener noreferrer">
          {CHARTS.deeper}
        </a>
      </p>
    </div>
  );
}

