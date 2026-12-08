/** @jsxRuntime automatic @jsxImportSource react */
/*
 * "How whole is it?" Gauges, not points: seven small rings that show where the
 * design stands, each with a plain sentence and one small next step, and a
 * button that takes you to the right place in the palette. Closed, it is one
 * line on a phone ("6 of 9 layers, food in 3 seasons"). Under it sits a second
 * small fold, "Design in this order", Yeomans' scale of permanence. There is nothing to win here, and no red.
 */

import { useId } from "react";
import { Check, ChevronDown, Circle } from "lucide-react";
import { Button, Card } from "@/components/wedding/kit";
import { ORDER_SOURCE, designOrder, wholeCount, wholeness, wholenessLine, type Gauge, type GaugeGo } from "@shared/wedding/wholeness";
import type { Plan } from "@shared/wedding/types";
import { kindOf, wordsFor } from "./helpers";
import { useFold } from "./hooks";

const ORDER_LEAN = "I lean toward food that grows like a forest, a meadow or a savanna: many kinds together, and few straight rows.";

/** A small ring, filled as far as the gauge has come. The words beside it say the same thing. */
function Dial({ g }: { g: Gauge }) {
  const r = 18;
  const c = 2 * Math.PI * r;
  // the ring never runs past full: a count beyond its soft target simply fills it, and a tick says it is whole
  const share = Math.max(0, Math.min(1, g.ring.share));
  return (
    <svg viewBox="0 0 48 48" width={48} height={48} aria-hidden className="flex-none">
      <circle cx={24} cy={24} r={r} fill="none" stroke="var(--wr-line)" strokeWidth={6} />
      {share > 0 ? <circle cx={24} cy={24} r={r} fill="none" stroke={g.whole ? "var(--wr-forest)" : "var(--wr-leaf)"} strokeWidth={6} strokeLinecap="round" strokeDasharray={`${c * share} ${c}`} transform="rotate(-90 24 24)" /> : null}
      {g.whole ? (
        <path d="M16 24.5 L21.5 30 L32 19" fill="none" stroke="var(--wr-forest)" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <text x={24} y={28} textAnchor="middle" fontSize={g.ring.text.length > 3 ? 10 : 13} fontWeight={600} fill="var(--wr-ink)">
          {g.ring.text}
        </text>
      )}
    </svg>
  );
}

// lane 4 (QA4-04): the arrow turns at the button's right edge, and a 20 px arrow half turned is about 28.3 px across: it keeps 6 px
// of room so it never sticks out of the button as it turns, and does not turn at all for those who ask for less motion
function Fold({ id, open, onToggle, title, line }: { id: string; open: boolean; onToggle: () => void; title: string; line?: string }) {
  return (
    <h2 className="m-0 font-normal">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle} className="flex min-h-11 w-full items-center justify-between gap-3 bg-transparent p-0 text-left text-[var(--wr-ink)]">
        <span className="min-w-0">
          <span className="wr-eyebrow block">{title}</span>
          {line ? (
            <span className="block text-[15px] font-normal text-[var(--wr-soft)] [font-family:var(--wr-serif)]">
              <span className="sr-only">: </span>
              {line}
            </span>
          ) : null}
        </span>
        <ChevronDown aria-hidden size={20} className={`mr-1.5 flex-none transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
      </button>
    </h2>
  );
}

export interface WholenessProps {
  plan: Plan;
  /** take the person to a place in the palette */
  onGo: (go: GaugeGo) => void;
  /** start with the gauges or the order guide open (a test, or a sheet that wants them showing) */
  defaultOpen?: boolean;
  defaultOrder?: boolean;
}

export default function Wholeness({ plan, onGo, defaultOpen = false, defaultOrder = false }: WholenessProps) {
  // which folds were open is remembered for this browser tab
  const [open, setOpen] = useFold("whole", plan.id, defaultOpen);
  const [order, setOrder] = useFold("order", plan.id, defaultOrder);
  const gaugesId = useId();
  const orderId = useId();
  const words = wordsFor(kindOf(plan));
  const gauges = wholeness(plan);
  const steps = designOrder(plan);
  const full = wholeCount(gauges);
  const mine = words.land ? "your" : "our";

  return (
    <section aria-label="How whole is it?" className="flex flex-col gap-3">
    <Card className="flex flex-col gap-2">
      <Fold id={gaugesId} open={open} onToggle={() => setOpen(!open)} title="How whole is it?" line={wholenessLine(gauges)} />
      {open ? (
        <div id={gaugesId} className="flex flex-col gap-3 border-t border-[var(--wr-line)] pt-3">
          <p className="m-0 text-[15px] text-[var(--wr-soft)]">
            These gauges show how {mine} design is growing whole. They are not grades, and nothing here is to be won. A design fills in over years.
            {full ? ` ${full === 1 ? "One gauge is" : `${full} gauges are`} full already.` : ""}
          </p>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {gauges.map((g) => (
              <li key={g.id} className="flex gap-3">
                <Dial g={g} />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <h3 className="m-0 text-base font-semibold">
                    {g.title}
                    <span className="sr-only">, {g.said}</span>
                  </h3>
                  <p className="m-0 text-[15px]">{g.sentence}</p>
                  <p className="m-0 text-[15px] text-[var(--wr-river-deep)]">
                    <span className="font-semibold">Next, a small step: </span>
                    {g.next}
                  </p>
                  {g.go ? (
                    <div>
                      <Button variant="outline" onClick={() => onGo(g.go as GaugeGo)}>
                        {g.go.label}
                      </Button>
                    </div>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>

    {/* one card per section, the same as every other card in Grow */}
    <Card as="section" aria-label="Design in this order" className="flex flex-col gap-2">
      <div>
        <Fold id={orderId} open={order} onToggle={() => setOrder(!order)} title="Design in this order" line={`${steps.filter((s) => s.done).length} of ${steps.length} have something`} />
        {order ? (
          <div id={orderId} className="mt-2 flex flex-col gap-3">
            <p className="m-0 text-[15px] text-[var(--wr-soft)]">{ORDER_SOURCE}</p>
            <p className="m-0 text-[15px] text-[var(--wr-soft)]">{ORDER_LEAN}</p>
            <ol className="m-0 flex list-none flex-col gap-3 p-0">
              {steps.map((s, i) => (
                <li key={s.id} className="flex gap-3">
                  <span aria-hidden className={`mt-0.5 inline-flex h-7 w-7 flex-none items-center justify-center rounded-full border-2 ${s.done ? "border-[var(--wr-forest)] bg-[var(--wr-forest)] text-white" : "border-[var(--wr-line-strong)] text-[var(--wr-soft)]"}`}>
                    {s.done ? <Check size={16} /> : <Circle size={8} />}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <h3 className="m-0 text-base font-semibold">
                      {i + 1}. {s.title}
                      <span className="sr-only">{s.done ? ", something is there" : ", nothing yet"}</span>
                    </h3>
                    <p className="m-0 text-[15px]">{s.why}</p>
                    <div>
                      <Button variant="outline" onClick={() => onGo({ label: s.button, group: s.group })}>
                        {s.button}
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        ) : null}
      </div>
    </Card>
    </section>
  );
}
