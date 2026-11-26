/** @jsxRuntime automatic @jsxImportSource react */
/*
 * "The shape of your land": five shapes to pick from, each drawn small from the
 * real outline for this design, and "Draw my own". Picking sends one land.set
 * with the new line, the way it is drawn, and the gate moved onto it. When
 * things are already placed and some would end up outside the new line, it says
 * how many and asks first. Nothing is ever moved or deleted.
 *
 * "Try another" gives a different outline of the same kind; its counter lives
 * in this browser tab only.
 */

import { useEffect, useRef, useState } from "react";
import { Button, Notice } from "@/components/wedding/kit";
import { useWedding } from "@/components/wedding/store";
import { landOutline, shapeIsSoft, softPath, type LandShape } from "@shared/wedding/geometry";
import type { Land, Plan, Point } from "@shared/wedding/types";
import { BEGAN_AS, SHAPE_CARDS, kindOf, outlineSeed, pickPlan, readTries, shapeNow, shapeStep, wordsFor, writeTries, type ShapeTries } from "./helpers";

export interface ShapePickerProps {
  plan: Plan;
  wide: boolean;
  /** "Draw my own": starts the tap-the-corners tool */
  onDrawOwn: () => void;
}

/** One small outline, in meters, scaled to fit its box. */
export function Outline({ line, soft, w, h, dashed }: { line: Point[]; soft: boolean; w: number; h: number; dashed?: boolean }) {
  const pad = Math.max(w, h) * 0.04;
  const d = soft ? softPath(line) : `M${line.map((p) => `${p.x} ${p.y}`).join("L")}Z`;
  return (
    <svg viewBox={`${-pad} ${-pad} ${w + pad * 2} ${h + pad * 2}`} preserveAspectRatio="xMidYMid meet" className="block h-14 w-full" aria-hidden focusable="false">
      <path d={d} fill="var(--wr-sage, #dfe9dd)" stroke="var(--wr-forest, #1f4a4a)" strokeWidth={2} strokeLinejoin="round" strokeDasharray={dashed ? "5 4" : undefined} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export default function ShapePicker({ plan, wide, onDrawOwn }: ShapePickerProps) {
  const { act } = useWedding();
  const words = wordsFor(kindOf(plan));
  const land = plan.land;
  const [tries, setTries] = useState<ShapeTries>({});
  const [ask, setAsk] = useState<{ shape: LandShape; n: number; count: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const askRef = useRef<HTMLDivElement>(null);
  // the question comes into view, in a tall panel or a short one
  useEffect(() => {
    if (ask) askRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [ask]);

  // the counter is read after the first look, so what the server drew and what the browser draws first agree
  useEffect(() => setTries(readTries(plan.id)), [plan.id]);

  const now = shapeNow(land, plan.id, tries);
  const own = !!land.boundary && !now;
  const hasPicture = !!land.image;

  const send = async (shape: LandShape, n: number) => {
    setBusy(true);
    setAsk(null);
    try {
      const r = await act(shapeStep(land, plan.id, shape, n));
      if (r) {
        const name = SHAPE_CARDS.find((c) => c.shape === shape)!.name.toLowerCase();
        setSaid(`Your land is now ${shape === "oblong" || shape === "oval" ? "an" : "a"} ${name}.`);
        if (n > 0 || (tries[shape] ?? 0) > 0) {
          const next = { ...tries, [shape]: Math.max(n, tries[shape] ?? 0) };
          setTries(next);
          writeTries(plan.id, next);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  /** pick a shape, or ask first when it would leave things outside the line */
  const choose = (shape: LandShape, n: number) => {
    if (busy) return;
    setSaid("");
    const { outside } = pickPlan(plan, shape, n);
    if (outside > 0) setAsk({ shape, n, count: outside });
    else void send(shape, n);
  };

  const canTryAnother = !!now && shapeIsSoft(now.shape);

  return (
    <div className="flex flex-col gap-2">
      <h3 id="shape-head" className="wr-eyebrow m-0">
        The shape of your land
      </h3>
      <p className="m-0 text-[15px] text-[var(--wr-soft)]">{words.shapeLead}</p>
      <ShapeCards land={land} planId={plan.id} now={now} own={own} hasPicture={hasPicture} wide={wide} busy={busy} onChoose={choose} onDrawOwn={onDrawOwn} />

      {ask ? (
        <div ref={askRef}>
          <ShapeAsk count={ask.count} onChange={() => void send(ask.shape, ask.n)} onKeep={() => setAsk(null)} />
        </div>
      ) : null}

      {canTryAnother ? (
        <div>
          <Button variant="outline" disabled={busy} onClick={() => choose(now!.shape, now!.n + 1)}>
            Try another
          </Button>
        </div>
      ) : null}
      <p className="m-0 text-[13px] text-[var(--wr-soft)]" aria-live="polite">
        {said}
      </p>
    </div>
  );
}

/** What a shape asks of the land, said once things are placed: how many would end up outside, and what it would say. Nothing is sent by asking. */
export function ShapeAsk({ count, onChange, onKeep }: { count: number; onChange: () => void; onKeep: () => void }) {
  return (
    <Notice tone="ask" title={false}>
      <p className="m-0">
        {count === 1 ? "1 thing you placed would be outside the new line." : `${count} things you placed would be outside the new line.`} They stay where they are, and you can move them.
      </p>
      <div className="wr-btnrow">
        <Button onClick={onChange}>Change the shape anyway</Button>
        <Button variant="quiet" onClick={onKeep}>
          Keep my shape
        </Button>
      </div>
    </Notice>
  );
}

export interface ShapeCardsProps {
  land: Pick<Land, "widthM" | "depthM" | "boundary" | "image">;
  planId: string;
  now: { shape: LandShape; n: number } | null;
  own: boolean;
  hasPicture: boolean;
  wide: boolean;
  busy: boolean;
  onChoose: (shape: LandShape, n: number) => void;
  onDrawOwn: () => void;
}

/** The five shapes and "Draw my own", as cards a thumb can reach: a sideways row on a phone, two columns when wide. */
export function ShapeCards({ land, planId, now, own, hasPicture, wide, busy, onChoose, onDrawOwn }: ShapeCardsProps) {
  const size = wide ? "" : "w-36 flex-none snap-start";
  return (
    <div role="group" aria-labelledby="shape-head" className={wide ? "grid grid-cols-2 gap-2" : "-mx-3 flex snap-x gap-2 overflow-x-auto overscroll-x-contain px-3 pb-1 [scrollbar-width:thin]"}>
      {SHAPE_CARDS.map(({ shape, name, line }) => {
        const chosen = now?.shape === shape;
        const outline = landOutline(shape, land.widthM, land.depthM, outlineSeed(planId, chosen ? now!.n : 0));
        return (
          <button
            key={shape}
            type="button"
            data-shape={shape}
            aria-pressed={chosen}
            disabled={busy}
            onClick={() => (chosen && now!.n === 0 ? undefined : onChoose(shape, 0))}
            className={`wr-card flex min-h-11 flex-col gap-1 !p-2 text-left ${size} ${chosen ? "wr-card-selected" : ""}`}
          >
            <Outline line={outline} soft={shapeIsSoft(shape)} w={land.widthM} h={land.depthM} />
            <span className="text-[15px] font-semibold">{name}</span>
            <span className="text-[13px] text-[var(--wr-soft)]">{line}</span>
            {chosen ? <span className="text-[13px] font-semibold">Your shape now</span> : null}
            {shape === BEGAN_AS ? <span className="text-[13px] text-[var(--wr-soft)]">How it began</span> : null}
          </button>
        );
      })}
      <button type="button" data-shape="own" aria-pressed={own} onClick={onDrawOwn} className={`wr-card flex min-h-11 flex-col gap-1 !p-2 text-left ${size} ${own ? "wr-card-selected" : ""}`}>
        <svg viewBox="0 0 100 60" className="block h-14 w-full" aria-hidden focusable="false">
          <path d="M14 44 L30 14 L70 10 L88 36 L52 52Z" fill="none" stroke="var(--wr-forest, #1f4a4a)" strokeWidth={2} strokeDasharray="5 4" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          {[[14, 44], [30, 14], [70, 10], [88, 36], [52, 52]].map(([x, y]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r={3.5} fill="var(--wr-forest, #1f4a4a)" />
          ))}
        </svg>
        <span className="text-[15px] font-semibold">Draw my own</span>
        <span className="text-[13px] text-[var(--wr-soft)]">{hasPicture ? "Tracing over your picture is the truest shape of all." : "Tap each corner of your land in turn."}</span>
        {own ? <span className="text-[13px] font-semibold">My own line</span> : null}
      </button>
    </div>
  );
}
