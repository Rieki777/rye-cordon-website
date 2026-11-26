/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The child's view of their corner. A grown-up hands the phone over: the map
 * shows only the corner and a little around it, six big buttons say what can
 * be put there, and a tap on the corner puts it. Everything goes through the
 * same steps as the grown-up's design, as real items tagged with the child's
 * name, so the grown-up view shows them and can move or remove them. There is
 * no new link and no new role: it is this session, on this phone.
 *
 * The way out is "I am done", held for two seconds, so a small hand does not
 * leave by accident. Nothing here asks for anything about the child beyond
 * the name the grown-ups already gave.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Cherry, Droplets, Flower2, Footprints, Tent, TreeDeciduous, Undo2 } from "lucide-react";
import { Button } from "@/components/wedding/kit";
import type { ReactNode } from "react";
import { LandMap, MapFrame } from "@/components/wedding/map";
import { useWedding } from "@/components/wedding/store";
import type { Item, Plan, Point } from "@shared/wedding/types";
import {
  HOLD_MS,
  KID_THINGS,
  OUTSIDE_LINE,
  cornerView,
  fromView,
  holdTimer,
  insideCorner,
  kidPlace,
  kidThing,
  placedLine,
  possessive,
  undoLast,
  type KidKind,
} from "./corner";

const ICON: Record<KidKind, ReactNode> = {
  tree: <TreeDeciduous aria-hidden size={28} />,
  berry: <Cherry aria-hidden size={28} />,
  flowers: <Flower2 aria-hidden size={28} />,
  hideout: <Tent aria-hidden size={28} />,
  pond: <Droplets aria-hidden size={28} />,
  path: <Footprints aria-hidden size={28} />,
};

export interface ChildCornerProps {
  plan: Plan;
  /** the corner: a named area that carries the child's name */
  corner: Item;
  /** hand the map back to the grown-up */
  onDone: () => void;
}

export default function ChildCorner({ plan, corner: first, onDone }: ChildCornerProps) {
  const { act, ground } = useWedding();
  const ref = useRef<HTMLDialogElement>(null);
  const server = typeof document === "undefined";
  // the corner as it is now: the plan may change under a child's hand
  const corner = plan.items.find((i) => i.id === first.id) ?? first;
  const name = corner.childName?.trim() || "you";
  const [kind, setKind] = useState<KidKind>("tree");
  const [from, setFrom] = useState<Point | null>(null);
  const [placed, setPlaced] = useState<string[]>([]);
  const [said, setSaid] = useState("");
  const busy = useRef(false);

  const view = useMemo(() => cornerView(plan, corner), [plan, corner]);
  const thing = kidThing(kind);

  // a modal dialog covers the page and keeps focus inside; Escape does not leave it
  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (!dlg.open) {
      if (typeof dlg.showModal === "function") dlg.showModal();
      else dlg.setAttribute("open", "");
    }
    const was = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = was;
      if (dlg.open) dlg.close();
    };
  }, []);

  const choose = (k: KidKind) => {
    setKind(k);
    setFrom(null);
    setSaid(kidThing(k).prompt);
  };

  const tap = useCallback(
    async (p: Point) => {
      if (busy.current) return;
      const at = fromView(view, p);
      if (kind === "path" && !from) {
        if (!insideCorner(corner, at)) return setSaid(OUTSIDE_LINE);
        setFrom(at);
        return setSaid("Now tap where your path ends.");
      }
      const res = kidPlace(kind, at, corner, plan, from);
      if (!res.ok) return setSaid(res.message || OUTSIDE_LINE);
      busy.current = true;
      try {
        const r = await act({ step: "item.add", item: res.item });
        if (r?.id) {
          const id = r.id;
          setPlaced((s) => [...s, id]);
          setFrom(null);
          setSaid(placedLine(name, kidThing(kind)));
        } else setSaid("That did not work. Try once more.");
      } finally {
        busy.current = false;
      }
    },
    [act, corner, from, kind, name, plan, view],
  );

  const undo = async () => {
    if (from) {
      setFrom(null);
      return setSaid("I took back the start of your path.");
    }
    const u = undoLast(placed);
    if (!u || busy.current) return;
    busy.current = true;
    try {
      const r = await act({ step: "item.remove", id: u.last });
      // a thing that has already gone (a grown-up took it away) is simply gone
      setPlaced(u.rest);
      setSaid(r ? "I took that back." : "That one was already gone.");
    } finally {
      busy.current = false;
    }
  };

  const { rect } = view;
  const W = view.plan.land.widthM;
  const H = view.plan.land.depthM;
  const stroke = Math.max(0.25, W / 120);
  const overlay = (
    <g pointerEvents="none">
      <path d={`M0 0H${W}V${H}H0Z M${rect.x} ${rect.y}h${rect.w}v${rect.h}h${-rect.w}Z`} fill="#FBF6EA" fillOpacity={0.78} fillRule="evenodd" />
      <rect x={rect.x} y={rect.y} width={rect.w} height={rect.h} fill="none" stroke="#B8741A" strokeWidth={stroke * 1.2} strokeDasharray={`${stroke * 4} ${stroke * 2.5}`} />
      {from ? (
        <>
          <circle cx={from.x - view.origin.x} cy={from.y - view.origin.y} r={stroke * 5} fill="#FFF4C9" stroke="#1F4A4A" strokeWidth={stroke} />
          <circle cx={from.x - view.origin.x} cy={from.y - view.origin.y} r={stroke * 1.6} fill="#1F4A4A" />
        </>
      ) : null}
    </g>
  );

  return (
    <dialog
      ref={ref}
      aria-labelledby="kid-title"
      open={server ? true : undefined}
      onCancel={(e) => e.preventDefault()}
      style={{ height: "100dvh", maxHeight: "none", width: "100%", maxWidth: "none" }}
      className="m-0 flex flex-col gap-3 overflow-y-auto border-0 bg-[var(--wr-paper)] p-4 text-[var(--wr-ink)]"
    >
      <div className="mx-auto flex min-h-min w-full max-w-[28rem] flex-1 flex-col gap-3">
        <header>
          <h2 id="kid-title" className="m-0 text-2xl font-medium">
            {possessive(name)} corner
          </h2>
        </header>

        <div className="shrink-0 overflow-hidden rounded-xl border-2 border-[var(--wr-line-strong)]">
          <MapFrame plan={view.plan}>
            <LandMap plan={view.plan} season="spring" years={5} ground={ground} showLabels onLand={(p) => void tap(p)} label={`${possessive(name)} corner. ${view.plan.items.length} things in view.`}>
              {overlay}
            </LandMap>
          </MapFrame>
        </div>

        <p className="m-0 min-h-[2.8rem] shrink-0 text-[17px] text-[var(--wr-river-deep)]" role="status" aria-live="polite">
          {said || thing.prompt}
        </p>

        <div role="group" aria-label="What to put in your corner" className="grid grid-cols-3 gap-2">
          {KID_THINGS.map((t) => (
            <button
              key={t.kind}
              type="button"
              aria-pressed={kind === t.kind}
              onClick={() => choose(t.kind)}
              className={`flex min-h-[76px] flex-col items-center justify-center gap-1 rounded-xl border-2 px-1 py-2 text-center text-[15px] leading-tight ${
                kind === t.kind ? "border-[var(--wr-forest)] bg-[var(--wr-forest)] text-white" : "border-[var(--wr-line-strong)] bg-[var(--wr-card)] text-[var(--wr-ink)]"
              }`}
            >
              {ICON[t.kind]}
              <span>{t.name}</span>
            </button>
          ))}
        </div>

        <div className="sticky bottom-0 z-10 -mx-4 -mb-4 mt-auto grid grid-cols-2 items-start gap-2 border-t border-[var(--wr-line)] bg-[var(--wr-paper)] px-4 pb-4 pt-3">
          <button
            type="button"
            onClick={() => void undo()}
            disabled={!placed.length && !from}
            className="flex min-h-[56px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border-2 border-[var(--wr-forest)] bg-transparent px-2 text-[16px] text-[var(--wr-forest)] disabled:opacity-50"
          >
            <Undo2 aria-hidden size={20} className="flex-none max-[389px]:hidden" />
            Undo the last one
          </button>
          <HoldToLeave label="I am done" onDone={onDone} />
        </div>
        <GrownUpExit onDone={onDone} />
      </div>
    </dialog>
  );
}

/* ---------------- the grown-up's way out, for a keyboard or a screen reader ---------------- */

/** Two numbers to add, each from 6 to 9: easy for a grown-up, and not a sum a small child gets right by tapping at random. */
export function exitSum(seed: number): { a: number; b: number } {
  return { a: 6 + (Math.abs(seed) % 4), b: 6 + (Math.abs(Math.floor(seed / 4)) % 4) };
}

/** Whether what was typed is the sum, ignoring spaces. */
export const exitAnswerOk = (typed: string, a: number, b: number) => typed.trim() !== "" && Number(typed.trim()) === a + b;

/**
 * "Grown-up exit": a second way out that needs no held press. It asks a
 * small sum. A real button, a real label and a real field, so a keyboard and
 * a screen reader can use it.
 */
export function GrownUpExit({ onDone, seed }: { onDone: () => void; seed?: number }) {
  const [open, setOpen] = useState(false);
  const [n] = useState(() => seed ?? Math.floor(Math.random() * 16));
  const { a, b } = exitSum(n);
  const [typed, setTyped] = useState("");
  const [wrong, setWrong] = useState(false);
  if (!open) {
    return (
      <div className="flex justify-center">
        <button type="button" className="min-h-11 px-3 text-[15px] text-[var(--wr-soft)] underline underline-offset-4" onClick={() => setOpen(true)}>
          Grown-up exit
        </button>
      </div>
    );
  }
  return (
    <form
      className="flex flex-col gap-2 rounded-xl border-[1.5px] border-[var(--wr-line-strong)] bg-[var(--wr-card)] p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (exitAnswerOk(typed, a, b)) onDone();
        else setWrong(true);
      }}
    >
      <label htmlFor="grown-up-sum" className="text-[15px]">
        For a grown-up: what is {a} plus {b}?
      </label>
      <input id="grown-up-sum" className="wr-input" inputMode="numeric" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} aria-describedby={wrong ? "grown-up-wrong" : undefined} />
      {wrong ? (
        <p id="grown-up-wrong" className="wr-error m-0" role="alert">
          That is not it. Try once more.
        </p>
      ) : null}
      <div className="wr-btnrow">
        <Button type="submit">Give the map back</Button>
        <Button variant="quiet" onClick={() => setOpen(false)}>
          Not now
        </Button>
      </div>
    </form>
  );
}

/* ---------------- the button that has to be held ---------------- */

export function HoldToLeave({ label, onDone, ms = HOLD_MS }: { label: string; onDone: () => void; ms?: number }) {
  const [held, setHeld] = useState(false);
  const [short, setShort] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;
  const timer = useMemo(
    () =>
      holdTimer(() => {
        setHeld(false);
        done.current();
      }, ms),
    [ms],
  );
  useEffect(() => () => timer.cancel(), [timer]);

  const start = () => {
    setShort(false);
    setHeld(true);
    timer.start();
  };
  const stop = () => {
    if (timer.holding) setShort(true);
    timer.cancel();
    setHeld(false);
  };

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        aria-describedby="hold-help"
        onPointerDown={(e) => {
          if (e.button === 0) start();
        }}
        onPointerUp={stop}
        onPointerCancel={stop}
        onPointerLeave={stop}
        onBlur={stop}
        onKeyDown={(e) => {
          if ((e.key === " " || e.key === "Enter") && !e.repeat) {
            e.preventDefault();
            start();
          }
        }}
        onKeyUp={(e) => {
          if (e.key === " " || e.key === "Enter") stop();
        }}
        onContextMenu={(e) => e.preventDefault()}
        onClick={(e) => e.preventDefault()}
        style={{ touchAction: "none", userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" }}
        className="relative flex min-h-[56px] w-full items-center justify-center overflow-hidden rounded-xl border-2 border-[var(--wr-gold)] bg-[var(--wr-gold-pale)] px-4 text-[17px] font-medium text-[var(--wr-ink)]"
      >
        <span
          aria-hidden
          className="absolute inset-y-0 left-0 bg-[var(--wr-gold-wash)]"
          style={{ width: held ? "100%" : "0%", transition: held ? `width ${ms}ms linear` : "none" }}
        />
        <span className="relative">{held ? "Keep holding" : label}</span>
      </button>
      <p id="hold-help" className="m-0 text-center text-[15px] text-[var(--wr-soft)]" aria-live="polite">
        {short ? "Hold it down for two seconds to finish." : "Press and hold for two seconds."}
      </p>
    </div>
  );
}
