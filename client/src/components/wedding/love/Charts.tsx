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
 * the chart is worked out here, every time. Nothing is sent anywhere unless the
 * partners each say yes to a written reading (./Reading, lane 6b): then the
 * two charts go to this site as numbers, never a birth date, time or town (a
 * chart can still tell roughly when someone was born, and the reading tab says
 * so), and the reading tab shows first exactly what the site would send on.
 *
 * Rebuilt by lane 6a (2026-12-04): the page is four tabs (you, your partner,
 * the two of you, what to do), and every word on it comes from one pure
 * function, `pairFacts` (shared/wedding/love/facts.ts), so what the screen
 * says and anything later told from the same facts can never disagree. The
 * drawing is ./Bodygraph, the person ./Person, the pair ./Together, the
 * practical side ./Practice; the look is client/src/styles/love.css.
 */

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Button, ButtonRow, Check, Chip, Field, Select } from "@/components/wedding/kit";
import { useWedding } from "@/components/wedding/store";
import { CHARTS } from "@shared/wedding/love/copy";
import { pairFacts, type PairFacts } from "@shared/wedding/love/facts";
import { viewOf, type Chart, type GeneKeysView } from "@shared/wedding/love/geneKeys";
import { LinesGlyph, PersonView } from "./Person";
import { PracticeView } from "./Practice";
import { TogetherView } from "./Together";
import { ReadingView } from "./Reading";
import "@/styles/love.css";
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
  const c = rawChartOfBirth(b);
  return c ? viewOf(c) : null;
}

/** The 26 activations of a kept birth, worked out here: what the facts are built from. */
export function rawChartOfBirth(b: Birth): Chart | null {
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
    return resultAt(zonedToUtc(d.year, d.month, d.day, Math.floor(minute / 60), minute % 60, b.zone)).chart;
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
            options={[{ value: "", label: "Choose one" }, ...zones.map((z) => ({ value: z, label: z.replace(/_/g, " ") }))]}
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

/** Your own side: the form until your birth is kept, then your chart with the buttons to change or remove it. */
function Mine({ birth, solo, person }: { birth: Birth | undefined; solo: boolean; person: PairFacts["people"][number] | undefined }) {
  const { act, view } = useWedding();
  const me: Seat = view.seat ?? "a";
  const [editing, setEditing] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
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
  const buttons = (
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
  );
  return (
    <div className="flex flex-col gap-3">
      {person ? (
        <PersonView person={person} note={noteOf(birth)}>
          {buttons}
        </PersonView>
      ) : (
        <>
          <p className="wr-error m-0">{CHARTS.badDate}</p>
          {buttons}
        </>
      )}
    </div>
  );
}

type TabId = "you" | "them" | "together" | "practice" | "reading";

/** Tabs that keep every panel in the page (hidden when not chosen), moved through with the arrow keys. */
function Tabs({ tabs, chosen, onChoose, label }: { tabs: { id: TabId; label: string }[]; chosen: TabId; onChoose: (t: TabId) => void; label: string }) {
  const onKey = (e: KeyboardEvent, i: number) => {
    // as the design stage's tabs: the arrows step round, Home and End go to the first and the last
    const n = tabs.length;
    const to = e.key === "ArrowRight" ? (i + 1) % n : e.key === "ArrowLeft" ? (i - 1 + n) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    const next = tabs[to];
    onChoose(next.id);
    document.getElementById(`lv-tab-${next.id}`)?.focus();
  };
  return (
    <div className="lv-tabs lv-main-tabs" role="tablist" aria-label={label}>
      {tabs.map((t, i) => (
        <button
          key={t.id}
          id={`lv-tab-${t.id}`}
          type="button"
          role="tab"
          aria-selected={chosen === t.id}
          aria-controls={`lv-panel-${t.id}`}
          tabIndex={chosen === t.id ? 0 : -1}
          className="lv-tab"
          onClick={() => onChoose(t.id)}
          onKeyDown={(e) => onKey(e, i)}
          data-tab={t.id}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

function Panel({ id, chosen, children }: { id: TabId; chosen: TabId; children: ReactNode }) {
  return (
    <div role="tabpanel" id={`lv-panel-${id}`} aria-labelledby={`lv-tab-${id}`} hidden={chosen !== id} className="lv-panel" data-panel={id}>
      {children}
    </div>
  );
}

export default function Charts({ solo = false }: { solo?: boolean }) {
  const { view } = useWedding();
  const plan = view.plan;
  const me: Seat = view.seat ?? "a";
  const them = other(me);
  const births = plan.couple.love?.birth ?? {};
  const theirName = callOf(plan, them);
  const mineChart = useMemo(() => (births[me] ? rawChartOfBirth(births[me]!) : null), [births[me]]);
  const theirChart = useMemo(() => (!solo && births[them] ? rawChartOfBirth(births[them]!) : null), [births[them], solo]);
  const facts = useMemo(() => pairFacts(mineChart, theirChart, { theirName, solo }), [mineChart, theirChart, theirName, solo]);
  const [tab, setTab] = useState<TabId>("you");
  // the reading is always of seat a with seat b, whoever asks, so both partners read the same one
  const seatCharts = useMemo(() => (me === "a" ? { a: mineChart, b: theirChart } : { a: theirChart, b: mineChart }), [me, mineChart, theirChart]);
  if (view.role !== "partner") return null;

  const mine = facts.people.find((p) => p.who === "you");
  const theirs = facts.people.find((p) => p.who === "them");

  if (solo) {
    return (
      <div className="lv-root mt-4" data-love-root>
        <Tabs
          label={CHARTS.tabsLabel}
          chosen={tab === "practice" || tab === "reading" ? tab : "you"}
          onChoose={setTab}
          tabs={[
            { id: "you", label: CHARTS.tabSolo },
            { id: "practice", label: CHARTS.tabPractice },
            { id: "reading", label: CHARTS.tabReading },
          ]}
        />
        <Panel id="you" chosen={tab === "practice" || tab === "reading" ? tab : "you"}>
          <Mine birth={births[me]} solo person={mine} />
        </Panel>
        <Panel id="practice" chosen={tab === "practice" || tab === "reading" ? tab : "you"}>
          {mine ? <PracticeView facts={facts} theirName={theirName} /> : <p className="lv-hint">{CHARTS.noTries}</p>}
        </Panel>
        <Panel id="reading" chosen={tab === "practice" || tab === "reading" ? tab : "you"}>
          <ReadingView solo me={me} charts={{ a: mineChart, b: null }} />
        </Panel>
        <Credits facts={facts} />
      </div>
    );
  }

  return (
    <div className="lv-root mt-4" data-love-root>
      <Tabs
        label={CHARTS.tabsLabel}
        chosen={tab}
        onChoose={setTab}
        tabs={[
          { id: "you", label: CHARTS.tabYou },
          { id: "them", label: theirName },
          { id: "together", label: CHARTS.tabTogether },
          { id: "practice", label: CHARTS.tabPractice },
          { id: "reading", label: CHARTS.tabReading },
        ]}
      />
      {!births[them] ? (
        <p className="lv-hint" data-love-waiting>
          {CHARTS.notYet(theirName)}
        </p>
      ) : null}
      <Panel id="you" chosen={tab}>
        <h3 className="sr-only">{CHARTS.whose.mine}</h3>
        <Mine birth={births[me]} solo={false} person={mine} />
      </Panel>
      <Panel id="them" chosen={tab}>
        <h3 className="sr-only">{theirName}</h3>
        {births[them] ? (
          theirs ? (
            <PersonView person={theirs} note={noteOf(births[them]!)} />
          ) : (
            <p className="wr-error m-0">{CHARTS.badDate}</p>
          )
        ) : (
          <p className="lv-hint">{CHARTS.notYetShort(theirName)}</p>
        )}
      </Panel>
      <Panel id="together" chosen={tab}>
        <h3 className="sr-only">{CHARTS.pairTitle}</h3>
        {facts.together ? <TogetherView t={facts.together} theirName={theirName} /> : <p className="lv-hint">{CHARTS.pairWaiting}</p>}
      </Panel>
      <Panel id="practice" chosen={tab}>
        <h3 className="sr-only">{CHARTS.practiceTitle}</h3>
        {facts.people.length ? <PracticeView facts={facts} theirName={theirName} /> : <p className="lv-hint">{CHARTS.noTries}</p>}
      </Panel>
      <Panel id="reading" chosen={tab}>
        <ReadingView solo={false} me={me} charts={seatCharts} />
      </Panel>
      <Credits facts={facts} />
    </div>
  );
}

/** Two short lines of credit with the genekeys.com link; the rest behind Sources. */
function Credits({ facts }: { facts: PairFacts }) {
  const c = facts.credits;
  return (
    <div className="lv-credits" data-love-credits>
      <p className="m-0">
        {c.short[0]}{" "}
        <a href={c.url} target="_blank" rel="noopener noreferrer">
          {c.link}
        </a>
      </p>
      <p className="m-0">{c.short[1]}</p>
      <details className="lv-sources">
        <summary>{CHARTS.sources}</summary>
        <ul>
          {c.sources.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}
