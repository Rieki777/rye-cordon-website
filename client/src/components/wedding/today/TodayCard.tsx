/** @jsxRuntime automatic @jsxImportSource react */
/*
 * "Today": one calm card a partner meets first on a design they have begun,
 * on the design's Grow tab, at the top of Living on it, and above the stage
 * for a partner back after a day or more away. It shows one thing to consider
 * today (shared/wedding/today.ts), with "Another" for the next and "Not
 * today" to let it rest until tomorrow. Under it sit the two quiet daily
 * companions (an hour of one's own and picturing the land),
 * each opening its words, and the weekly rest day. On the rest day the card
 * offers a gathering, or simply rest.
 *
 * Only partners see it. "Not today" and "Remind me here each day" live in
 * this browser only; the one thing kept with the design is the rest day,
 * which only the partners are ever sent.
 */

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button, ButtonRow, Card, CanonPanel, Check, Sheet } from "@/components/wedding/kit";
import { useStage } from "@/components/wedding/nav";
import { TROUBLE, useWedding } from "@/components/wedding/store";
import { writeRemembered } from "@/components/wedding/plan/hooks";
import { rememberKeys } from "@/components/wedding/plan/StageTabs";
import { GatheringForm } from "@/components/wedding/ring/GatheringForm";
import { From } from "@/components/wedding/ring/Fold";
import { SOURCES } from "@shared/wedding/canon";
import { DAYS } from "@shared/wedding/copy";
import { designingAlone } from "@shared/wedding/terms";
import { todayNudges, type Nudge, type NudgeGo } from "@shared/wedding/today";
import { REST, REST_PANEL, TODAY, WEEKDAYS } from "@shared/wedding/todayCopy";
import { landToday } from "@shared/wedding/year";
import { remindOn, restUntilTomorrow, restingOn, setRemind } from "./memory";
import { RestDayField } from "./RestDayField";
import { hasGatheringsStage } from "@/components/wedding/ring/OnCalendar";

export interface TodayCardProps {
  /** a nudge that leads somewhere on this same screen: return true when it was handled here */
  here?: (go: NudgeGo) => boolean;
  /** shown above a stage for a partner who is back: it can be closed */
  onClose?: () => void;
  /** for a test: the land's date */
  today?: string;
  /** false where the hour of silence and thinking the domain already have their own cards (Living, under "The days after") */
  companions?: boolean;
}

type Open = null | "silence" | "domain" | "rest" | "gather";

export function TodayCard(props: TodayCardProps) {
  const { view } = useWedding();
  if (view.role !== "partner" || !view.seat) return null;
  return <Today {...props} seat={view.seat} />;
}

function Today({ here, onClose, today: given, seat, companions = true }: TodayCardProps & { seat: "a" | "b" }) {
  const { view, act, busy, error } = useWedding();
  const { go } = useStage();
  const plan = view.plan;
  const today = given ?? landToday(view.clock);
  const alone = designingAlone(plan);
  const list = useMemo(() => todayNudges(view, today), [view, today]);
  const [at, setAt] = useState(0);
  const [resting, setResting] = useState(() => restingOn(plan.id, seat, today));
  const [remind, setRemindState] = useState(() => remindOn(plan.id, seat));
  const [open, setOpen] = useState<Open>(null);
  const [said, setSaid] = useState("");
  const headId = `today-${useId().replace(/:/g, "")}`;
  // after "Not today" (or "Simply rest"), focus moves to the resting state's own control, never the page body
  const anyway = useRef<HTMLButtonElement>(null);
  const [focusRest, setFocusRest] = useState(false);
  useEffect(() => {
    if (focusRest && resting) {
      anyway.current?.focus();
      setFocusRest(false);
    }
  }, [focusRest, resting]);

  // when the list's head changes (the rest day was chosen, or something was done), the card starts from the top again
  const head = list[0]?.id ?? "";
  useEffect(() => setAt(0), [head]);
  const nudge: Nudge | undefined = list[at % Math.max(1, list.length)];
  // a gathering already on the calendar for today: the rest day says so, and offers no second one
  const gatheredToday = view.circle.gatherings.find((g) => g.date === today);
  const restDay = plan.settings.restDay;

  function lead(to: NudgeGo) {
    if (here?.(to)) return;
    if (to.stage === "design") {
      // the design opens on the tab, or the thing, this nudge is about
      if (to.panel) {
        writeRemembered(rememberKeys.phone(plan.id), to.panel);
        writeRemembered(rememberKeys.side(plan.id), to.panel);
      }
      if (to.id) writeRemembered(`wr-design-sel:${plan.id}`, to.id);
      // a gauge or an order nudge: the design opens on Grow, and does there what the Grow tab's own card does
      if (to.gauge) {
        writeRemembered(rememberKeys.phone(plan.id), "grow");
        writeRemembered(rememberKeys.side(plan.id), "grow");
        handTodayGo(plan.id, to);
      }
    }
    onClose?.();
    go(to.stage, to.stage === "design" ? undefined : to.id);
    // a section of the page (Kin, the journal, the years): brought into view once the page has drawn it
    if (to.anchor) bringIntoView(to.anchor);
  }

  function another() {
    setSaid(at + 1 >= list.length ? TODAY.roundAgain : "");
    setAt((n) => (n + 1) % Math.max(1, list.length));
  }

  function notToday() {
    restUntilTomorrow(plan.id, seat, today);
    setResting(true);
    setSaid("");
    setFocusRest(true);
  }

  return (
    <Card as="section" aria-labelledby={headId} data-today className="flex flex-col gap-2">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="wr-hand m-0 text-[1.35rem] leading-none" style={{ color: "var(--wr-soft)" }}>
            {TODAY.eyebrow}
          </p>
          <h2 id={headId} className="m-0 text-[1.3rem] font-medium leading-snug">
            {TODAY.title}
          </h2>
        </div>
        {onClose ? (
          <Button variant="quiet" onClick={onClose} aria-label={`${TODAY.closeLanding}: ${TODAY.landingLabel}`}>
            {TODAY.closeLanding}
          </Button>
        ) : null}
      </div>

      {resting ? (
        <>
          <p className="m-0" data-today-resting>
            {nudge?.kind === "rest" ? REST.rested : TODAY.resting}
          </p>
          <ButtonRow className="!mt-1">
            <Button
              variant="quiet"
              ref={anyway}
              onClick={() => {
                restUntilTomorrow(plan.id, seat, null);
                setResting(false);
              }}
            >
              {TODAY.showAnyway}
            </Button>
          </ButtonRow>
        </>
      ) : nudge ? (
        <div data-today-nudge={nudge.kind}>
          <p className="m-0 text-[1.15rem] font-medium leading-snug" aria-live="polite">
            {nudge.text}
          </p>
          <p className="m-0 mt-1 text-[0.98rem]" style={{ color: "var(--wr-soft)" }}>
            {nudge.why}
          </p>
          {nudge.kind === "rest" && gatheredToday ? (
            <p className="m-0 mt-2" data-today-gathered>
              {REST.onCalendar(gatheredToday.title)}
            </p>
          ) : null}
          <ButtonRow className="!mt-3">
            {nudge.kind === "rest" ? (
              gatheredToday ? (
                <>
                  <Button variant="outline" onClick={() => (hasGatheringsStage(view) ? go("festivities") : lead({ stage: "living", anchor: "on-calendar" }))}>
                    {REST.seeIt}
                  </Button>
                  <Button variant="quiet" onClick={notToday}>
                    {REST.rest}
                  </Button>
                </>
              ) : (
                <>
                  <Button onClick={() => setOpen("gather")}>{alone ? REST.callOne : REST.call}</Button>
                  <Button variant="outline" onClick={notToday}>
                    {REST.rest}
                  </Button>
                </>
              )
            ) : (
              <Button variant="outline" onClick={() => lead(nudge.go)}>
                {nudge.label}
              </Button>
            )}
            {list.length > 1 ? (
              <Button variant="outline" onClick={another}>
                {TODAY.another}
              </Button>
            ) : null}
            {nudge.kind !== "rest" ? (
              <Button variant="quiet" onClick={notToday}>
                {TODAY.notToday}
              </Button>
            ) : null}
          </ButtonRow>
          {said ? (
            <p className="wr-hint m-0 mt-1" role="status">
              {said}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="mt-2 border-t pt-2" style={{ borderColor: "var(--wr-line)" }}>
        <p className="wr-label m-0">{TODAY.companions}</p>
        <ul className="m-0 flex list-none flex-col p-0">
          {companions ? (
            <>
              <li>
                <Quiet onClick={() => setOpen("silence")}>{TODAY.silence}</Quiet>
              </li>
              <li>
                <Quiet onClick={() => setOpen("domain")}>{TODAY.domain}</Quiet>
              </li>
            </>
          ) : null}
          <li>
            <Quiet onClick={() => setOpen("rest")}>{typeof restDay === "number" ? TODAY.restIs(WEEKDAYS[restDay] ?? "") : TODAY.restChoose}</Quiet>
          </li>
        </ul>
        <Check
          label={TODAY.remind}
          hint={TODAY.remindHint}
          checked={remind}
          onChange={(e) => {
            setRemindState(e.target.checked);
            setRemind(plan.id, seat, e.target.checked);
          }}
        />
      </div>

      <Sheet open={open === "silence"} onClose={() => setOpen(null)} title={DAYS.silence.title}>
        <div className="flex flex-col gap-3">
          <p className="m-0">{DAYS.silence.text}</p>
          <From lines={[SOURCES.silence, SOURCES.silenceAlso]} />
          <p className="wr-hint m-0">{TODAY.nothingStored}</p>
        </div>
      </Sheet>
      <Sheet open={open === "domain"} onClose={() => setOpen(null)} title={DAYS.domain.title}>
        <div className="flex flex-col gap-3">
          <p className="m-0">{DAYS.domain.text}</p>
          <From lines={[SOURCES.domain, SOURCES.domainAlso]} />
          <p className="wr-hint m-0">{TODAY.nothingStored}</p>
        </div>
      </Sheet>
      <Sheet open={open === "rest"} onClose={() => setOpen(null)} title={REST.title}>
        <div className="flex flex-col gap-3">
          <p className="m-0">{alone ? REST.leadAlone : REST.lead}</p>
          <RestDayField />
          <CanonPanel panel={REST_PANEL} />
        </div>
      </Sheet>
      <Sheet open={open === "gather"} onClose={() => setOpen(null)} title={REST.sheetTitle}>
        {open === "gather" ? (
          <div className="flex flex-col gap-3">
            <p className="m-0">{REST.sheetLead}</p>
            <GatheringForm
              initial={{ date: today, title: REST.gatheringTitle, note: REST.gatheringNote }}
              busy={busy}
              submitLabel={REST.save}
              onSave={async (v) => {
                const done = await act({
                  step: "gathering.add",
                  date: v.date,
                  title: v.title,
                  ...(v.time ? { time: v.time } : {}),
                  ...(v.where ? { where: v.where } : {}),
                  ...(v.note ? { note: v.note } : {}),
                });
                if (done) {
                  setOpen(null);
                  setSaid(REST.added(v.title));
                }
                return !!done;
              }}
              onCancel={() => setOpen(null)}
            />
            {error ? <p className="wr-error m-0">{TROUBLE[error]}</p> : null}
          </div>
        ) : null}
      </Sheet>
      {said && resting ? (
        <p className="wr-hint m-0" role="status">
          {said}
        </p>
      ) : null}
    </Card>
  );
}

/** Bring a section into view and give it the focus, once it is on the page (the stage may still be opening). */
function bringIntoView(id: string, tries = 20) {
  const el = document.getElementById(id);
  if (!el) {
    if (tries > 0) window.setTimeout(() => bringIntoView(id, tries - 1), 100);
    return;
  }
  const still = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" });
  if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
  el.focus({ preventScroll: true });
}

/** A nudge handed to the design stage, which reads it once when it opens (the design is another page). */
const handKey = (planId: string) => `wr-today-go:${planId}`;
function handTodayGo(planId: string, to: NudgeGo) {
  try {
    window.sessionStorage.setItem(handKey(planId), JSON.stringify(to));
  } catch {
    /* not kept: the design opens on Grow all the same */
  }
}
/** The nudge handed over from Living on it or the returning card, once, or null. */
export function takeTodayGo(planId: string): NudgeGo | null {
  try {
    const raw = window.sessionStorage.getItem(handKey(planId));
    if (!raw) return null;
    window.sessionStorage.removeItem(handKey(planId));
    const v = JSON.parse(raw) as NudgeGo;
    return v && v.stage === "design" ? v : null;
  } catch {
    return null;
  }
}

/** A small companion line that opens its words: a real button, 44 px tall, that reads as a quiet link. */
function Quiet({ onClick, children }: { onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-[44px] w-full items-center bg-transparent py-1 text-left"
      style={{ font: "inherit", color: "inherit", border: 0, cursor: "pointer" }}
    >
      <span style={{ textDecorationLine: "underline", textDecorationStyle: "solid", textDecorationColor: "var(--wr-line-strong)", textUnderlineOffset: "4px", textDecorationSkipInk: "none" }}>{children}</span>
    </button>
  );
}
