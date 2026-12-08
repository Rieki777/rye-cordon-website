/** @jsxRuntime automatic @jsxImportSource react */
/*
 * "Sun, wind and water": what the land's own sky and ground suggest, as quiet
 * cards that never scold. The sun (where it rises and sets, as sentences and a
 * small compass), shelter from the cold wind, scent on the breeze for the
 * windows that open, and how the land lies with Yeomans' Keyline. Each card
 * gives one gentle suggestion and a button that adds it to the map in one
 * step. While a card is open its places are marked on the map. Swales, ponds
 * and windbreaks are something to consider, never a plan to follow from a phone.
 */

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { useFold } from "./hooks";
import { Button, Card } from "@/components/wedding/kit";
import { useDesignAct } from "./undo";
import { plantById, plantWord } from "@shared/wedding/plants";
import { keylineGuide } from "@shared/wedding/keyline";
import { scentPlan, windShelter } from "@shared/wedding/scent";
import { keyDays, sunHere, sunLatitude, sunPosition } from "@shared/wedding/sun";
import type { Plan, Point } from "@shared/wedding/types";
import { SIDE_WORD, hedgeItem, pondItem, smoothThrough, spotItem, swaleItem, windbreakItem } from "./nature";

/** places a card marks on the map while it is open: numbered gold dots, plain ink dots, and lines */
export interface MapMarks {
  dots: { at: Point; n?: number; tone?: "gold" | "ink" }[];
  lines: Point[][];
}
export type OnMarks = (key: string, marks: MapMarks | null) => void;

/* ---------------- the fold every card shares ---------------- */

function Fold({ title, line, open, onToggle, children, tone = "plain" }: { title: string; line?: ReactNode; open: boolean; onToggle: () => void; children: ReactNode; tone?: "plain" | "soft" }) {
  const id = useId();
  return (
    <section aria-label={title} className={tone === "soft" ? "rounded-xl border border-[var(--wr-line)] bg-[var(--wr-paper)] px-3 py-1" : ""}>
      <h3 className="m-0 font-normal">
        <button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle} className="flex min-h-11 w-full items-center justify-between gap-3 bg-transparent p-0 text-left text-[var(--wr-ink)]">
          <span className="min-w-0">
            <span className="wr-eyebrow block">{title}</span>
            {line && !open ? <span className="block text-[15px] font-normal text-[var(--wr-soft)] [font-family:var(--wr-serif)]"><span className="sr-only">: </span>{line}</span> : null}
          </span>
          <ChevronDown aria-hidden size={20} className={`mr-1.5 flex-none transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
        </button>
      </h3>
      {open ? (
        <div id={id} className="flex flex-col gap-3 pb-3 pt-1">
          {children}
        </div>
      ) : null}
    </section>
  );
}

/** a card tells the map where its places are while it is open, and takes them back when it closes */
function useMarks(onMarks: OnMarks | undefined, key: string, open: boolean, marks: MapMarks | null) {
  const sig = JSON.stringify(marks);
  const held = useRef(marks);
  held.current = marks;
  useEffect(() => {
    if (!onMarks) return;
    onMarks(key, open ? held.current : null);
    return () => onMarks(key, null);
    // the marks are read from the ref, so a new array with the same points does not redraw
  }, [onMarks, key, open, sig]);
}

const CONFIRM = "It is on the map now.";

/** a button that adds one thing and then says it is done, once */
function AddButton({ label, said, onAdd, hidden, variant = "outline", disabled }: { label: ReactNode; said: string; onAdd: () => Promise<unknown>; hidden?: string; variant?: "solid" | "outline" | "gold"; disabled?: boolean }) {
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  if (done) return <p className="m-0 text-[15px] text-[var(--wr-river-deep)]">{said}</p>;
  return (
    <div>
      <Button
        variant={variant}
        disabled={busy || disabled}
        onClick={async () => {
          setBusy(true);
          try {
            const r = await onAdd();
            if (r) setDone(true);
          } finally {
            setBusy(false);
          }
        }}
      >
        {label}
        {hidden ? <span className="sr-only"> {hidden}</span> : null}
      </Button>
    </div>
  );
}

/* ---------------- the sun ---------------- */

const SKY = 70;

/** the sun's path across the sky, seen from above: the middle is straight up, the rim is the horizon, north is at the top */
function skyPath(lat: number, date: Date): Point[] {
  const out: Point[] = [];
  for (let q = 0; q <= 96; q++) {
    const hour = q / 4;
    const s = sunPosition(lat, date, hour);
    if (s.altitudeDeg < 0) continue;
    const r = SKY * (1 - s.altitudeDeg / 90);
    const a = (s.azimuthDeg * Math.PI) / 180;
    out.push({ x: Math.round((Math.sin(a) * r + 80) * 10) / 10, y: Math.round((-Math.cos(a) * r + 80) * 10) / 10 });
  }
  return out;
}

export function SunCard({ land }: { land: Plan["land"] }) {
  const here = useMemo(() => sunHere(land), [land]);
  const { lat } = sunLatitude(land);
  const days = keyDays(lat);
  const summer = skyPath(lat, days.midsummer);
  const winter = skyPath(lat, days.midwinter);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <svg viewBox="0 0 160 160" width={150} height={150} role="img" aria-label="Where the sun travels at midsummer and at midwinter, seen from above, with north at the top" className="flex-none">
          <circle cx={80} cy={80} r={SKY} fill="#FFFDF6" stroke="var(--wr-line-strong)" strokeWidth={1.5} />
          <circle cx={80} cy={80} r={SKY / 2} fill="none" stroke="var(--wr-line)" strokeWidth={1} strokeDasharray="3 4" />
          {summer.length > 1 ? <path d={smoothThrough(summer)} fill="none" stroke="#B8741A" strokeWidth={3.5} strokeLinecap="round" /> : null}
          {winter.length > 1 ? <path d={smoothThrough(winter)} fill="none" stroke="#2C6464" strokeWidth={3.5} strokeLinecap="round" /> : null}
          {(
            [
              ["N", 80, 10],
              ["E", 150, 84],
              ["S", 80, 156],
              ["W", 10, 84],
            ] as const
          ).map(([t, x, y]) => (
            <text key={t} x={x} y={y} textAnchor="middle" fontSize={12} fontWeight={600} fill="#4A3F30">
              {t}
            </text>
          ))}
        </svg>
        <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[15px]">
          <li className="flex items-center gap-2">
            <span aria-hidden className="inline-block h-1 w-6 rounded-full bg-[#B8741A]" />
            Midsummer
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden className="inline-block h-1 w-6 rounded-full bg-[#2C6464]" />
            Midwinter
          </li>
          <li className="text-[13px] text-[var(--wr-soft)]">Seen from above. North is at the top.</li>
        </ul>
      </div>
      {here.lines.map((l) => (
        <p key={l} className="m-0 text-[15px]">
          {l}
        </p>
      ))}
    </div>
  );
}

/* ---------------- shelter from the cold wind ---------------- */

export function WindbreakCard({ plan, onMarks, defaultOpen = false }: { plan: Plan; onMarks?: OnMarks; defaultOpen?: boolean }) {
  const act = useDesignAct();
  const [open, setOpen] = useFold("windbreak", plan.id, defaultOpen);
  const shelter = useMemo(() => windShelter(plan), [plan.land, plan.items]); // eslint-disable-line react-hooks/exhaustive-deps
  const marks = useMemo<MapMarks | null>(() => {
    const lines = shelter.suggestions.flatMap((s) => (s.line && s.clearOfWinterSun ? [[s.line[0], s.line[s.line.length - 1]]] : []));
    return lines.length ? { dots: [], lines } : null;
  }, [shelter]);
  useMarks(onMarks, "windbreak", open, marks);
  const first = shelter.suggestions[0];
  const line = !shelter.ok ? shelter.invite : first?.clearOfWinterSun ? "A place for a windbreak that leaves the winter sun" : "A low hedge, if a tall one would take the light";
  return (
    <Fold title="Shelter from the cold wind" line={line} open={open} onToggle={() => setOpen(!open)} tone="soft">
      {!shelter.ok ? (
        <p className="m-0 text-[15px]">{shelter.invite}</p>
      ) : (
        shelter.suggestions.map((s) => {
          const plants = s.plantIds.map((id) => plantById(id)).filter((p) => !!p);
          const tall = !!s.line && s.clearOfWinterSun;
          const item = tall ? windbreakItem(s, plan) : hedgeItem(s, plan);
          return (
            <div key={s.protects.join("-")} className="flex flex-col gap-2">
              <p className="m-0 text-[15px]">{s.sentence}</p>
              {tall && plants.length ? (
                <p className="m-0 text-[15px] text-[var(--wr-soft)]">
                  Plants that do this well here: {plants.map((p) => (p ? plantWord(p) : "")).join(", ")}.
                </p>
              ) : null}
              {item ? (
                <AddButton
                  label={tall ? "Draw this windbreak" : "Draw a low hedge instead"}
                  hidden={`for ${s.label}`}
                  said={CONFIRM}
                  onAdd={() => act({ step: "item.add", item })}
                />
              ) : null}
              <p className="m-0 text-[13px] text-[var(--wr-soft)]">{s.honest}</p>
            </div>
          );
        })
      )}
    </Fold>
  );
}

/* ---------------- scent on the breeze ---------------- */

export function ScentCard({ plan, itemId, onMarks, defaultOpen = false }: { plan: Plan; itemId?: string; onMarks?: OnMarks; defaultOpen?: boolean }) {
  const act = useDesignAct();
  const [open, setOpen] = useFold(`scent-${itemId ?? "land"}`, plan.id, defaultOpen);
  const all = useMemo(() => scentPlan(plan), [plan.land, plan.items]); // eslint-disable-line react-hooks/exhaustive-deps
  const mine = itemId ? all.suggestions.filter((s) => s.itemId === itemId) : all.suggestions;
  // for one house with no windows of its own, say what to do, even when another house has some
  const house = itemId ? plan.items.find((i) => i.id === itemId) : undefined;
  const invite = itemId && house && !house.windows?.length ? "Tell me which sides of this house have windows that open, and I'll look for where a fragrant plant would send its scent in." : !mine.length ? all.invite : undefined;
  const marks = useMemo<MapMarks | null>(() => {
    if (!mine.length) return null;
    return {
      dots: mine.flatMap((s) => [{ at: s.windowAt, tone: "ink" as const }, ...s.spots.map((p, i) => ({ at: p.at, n: i + 1, tone: "gold" as const }))]),
      lines: [],
    };
  }, [mine]);
  useMarks(onMarks, itemId ? `scent-${itemId}` : "scent", open, marks);
  const line = invite ?? (mine[0] ? `The breeze comes through the ${SIDE_WORD[mine[0].windowSide]} windows` : "");
  return (
    <Fold title="Scent on the breeze" line={line} open={open} onToggle={() => setOpen(!open)} tone="soft">
      {invite ? <p className="m-0 text-[15px]">{invite}</p> : null}
      {mine.map((s) => (
        <div key={s.itemId} className="flex flex-col gap-2">
          <p className="m-0 text-[15px]">{s.sentence}</p>
          {s.spots.length ? (
            <ol className="m-0 flex list-none flex-col gap-2 p-0">
              {s.spots.map((p, i) => (
                <li key={`${p.plantId}-${p.at.x}-${p.at.y}`} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 text-[15px]">
                    <span aria-hidden className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full border border-[#B8741A] bg-[#FFF4C9] text-[13px] font-semibold">
                      {i + 1}
                    </span>
                    <span className="sr-only">Spot {i + 1}: </span>
                    {p.when}, about {p.distanceM} meters from the window
                  </span>
                  <AddButton label="Plant it here" hidden={`(${p.name})`} said={`${p.name} is on the map.`} onAdd={async () => {
                    const item = spotItem(p);
                    return item ? act({ step: "item.add", item }) : null;
                  }} />
                </li>
              ))}
            </ol>
          ) : null}
          <p className="m-0 text-[13px] text-[var(--wr-soft)]">{s.honest}</p>
        </div>
      ))}
    </Fold>
  );
}

/* ---------------- how the land lies ---------------- */

export function KeylineCard({ plan, onMarks, defaultOpen = false }: { plan: Plan; onMarks?: OnMarks; defaultOpen?: boolean }) {
  const act = useDesignAct();
  const [open, setOpen] = useFold("keyline", plan.id, defaultOpen);
  const guide = useMemo(() => keylineGuide(plan.land), [plan.land]);
  const marks = useMemo<MapMarks | null>(() => {
    const dots = guide.pond ? [{ at: guide.pond.at, tone: "gold" as const }] : [];
    const lines = guide.swale ? [guide.swale.path] : [];
    return dots.length || lines.length ? { dots, lines } : null;
  }, [guide]);
  useMarks(onMarks, "keyline", open, marks);
  const swale = swaleItem(guide, plan);
  const pond = pondItem(guide, plan);
  return (
    <Fold title="How the land lies" line={guide.falls ? guide.lieSentence : "Tell me which way the ground falls"} open={open} onToggle={() => setOpen(!open)} tone="soft">
      {!guide.falls ? (
        <>
          <p className="m-0 text-[15px]">{guide.invite}</p>
          <p className="m-0 text-[15px] text-[var(--wr-soft)]">The place step has a field for which way the ground falls.</p>
        </>
      ) : (
        <>
          <p className="m-0 text-[15px]">{guide.lieSentence}</p>
          <p className="m-0 text-[15px]">{guide.keypoint}</p>
          {guide.swale ? <p className="m-0 text-[15px]">{guide.swale.sentence}</p> : null}
          {swale ? <AddButton label="Draw the first swale" said={CONFIRM} onAdd={() => act({ step: "item.add", item: swale })} /> : null}
          {guide.pond ? <p className="m-0 text-[15px]">{guide.pond.sentence}</p> : null}
          {pond ? <AddButton label="Place a pond where water gathers" said={CONFIRM} onAdd={() => act({ step: "item.add", item: pond })} /> : null}
          {!guide.ok && guide.invite ? <p className="m-0 text-[15px]">{guide.invite}</p> : null}
          <p className="m-0 text-[13px] text-[var(--wr-soft)]">{guide.caution}</p>
        </>
      )}
    </Fold>
  );
}

/* ---------------- the panel ---------------- */

export interface SunPanelProps {
  plan: Plan;
  onMarks?: OnMarks;
  /** a next step asked for this panel: open it and bring it into view. `n` changes on every ask. */
  show?: { n: number } | null;
  defaultOpen?: boolean;
  /** open the cards inside too (a test, or a sheet that wants them showing) */
  defaultCards?: boolean;
}

export default function SunPanel({ plan, onMarks, show, defaultOpen = false, defaultCards = false }: SunPanelProps) {
  const [open, setOpen] = useFold("sun", plan.id, defaultOpen);
  const id = useId();
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!show) return;
    setOpen(true);
    window.setTimeout(() => top.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 60);
  }, [show?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Card as="section" aria-label="Sun, wind and water" className="flex flex-col gap-2">
      <div ref={top} className="-mb-2 scroll-mt-28" />
      <h2 className="m-0 font-normal">
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="flex min-h-11 w-full items-center justify-between gap-3 bg-transparent p-0 text-left text-[var(--wr-ink)]">
          <span className="min-w-0">
            <span className="wr-eyebrow block">Sun, wind and water</span>
            <span className="block text-[15px] font-normal text-[var(--wr-soft)] [font-family:var(--wr-serif)]"><span className="sr-only">: </span>Where the sun goes, the wind, and how the land lies</span>
          </span>
          <ChevronDown aria-hidden size={20} className={`mr-1.5 flex-none transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
        </button>
      </h2>
      {open ? (
        <div id={id} className="flex flex-col gap-3 border-t border-[var(--wr-line)] pt-3">
          <section aria-label="The sun" className="flex flex-col gap-2">
            <h3 className="wr-eyebrow m-0">The sun</h3>
            <SunCard land={plan.land} />
          </section>
          <WindbreakCard plan={plan} onMarks={onMarks} defaultOpen={defaultCards} />
          <ScentCard plan={plan} onMarks={onMarks} defaultOpen={defaultCards} />
          <KeylineCard plan={plan} onMarks={onMarks} defaultOpen={defaultCards} />
        </div>
      ) : null}
    </Card>
  );
}
