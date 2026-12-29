/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The frame around every stage of a wedding: whose wedding it is, who you
 * are in it, the stages to walk, any trouble in kind words, and a small
 * footer (a way to report the page for guests, a way to settings for the
 * couple). On the wedding day and the print pages the frame steps back to
 * one thin line, because those pages need the whole room. Everything that
 * should not reach paper carries wr-noprint.
 * Fallback is what shows in place of a wedding that cannot be shown.
 * A land design is the map on its own: its frame never says wedding, beloved
 * or God, it offers only the five stages a land design has, and an address
 * for a stage it does not have lands on the design instead of on an error.
 * On a wide screen the design, whose map needs the height, has its stages as
 * one line (where you are, back, next, and the whole list), with room at its
 * end for the sample's switch, so the land starts high on the screen (ME-13).
 * The switch itself is the sample page's own (pages/wedding/Sample.tsx).
 */

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, Redirect } from "wouter";
import { Button, ButtonRow, Notice, Page, StageLine, StageNav, Sheet, TextArea, useTitle } from "@/components/wedding/kit";
import { CircleClosed, SignInForm } from "@/components/wedding/journey/EnterHelp";
import { deleteWaitWords } from "@/components/wedding/journey/deleteWait";
import { FirstLinkCard, RememberHere } from "@/components/wedding/journey/FirstLink";
import { OnThisDevice } from "@/components/wedding/journey/OnThisDevice";
import { forgetBySid } from "@/components/wedding/journey/linkMemory";
import { focusTitle, useStage, useStageLine } from "@/components/wedding/nav";
import { TROUBLE, useWedding, weddingApi, type Trouble } from "@/components/wedding/store";
import { homeStage, stagesFor, type Stage, type StageId } from "@shared/wedding/stages";
import type { Role } from "@shared/wedding/types";
import { preloadStage } from "@/pages/wedding/registry";
import { GONE, LAND_COPY } from "@shared/wedding/copy";
import { designTitle, designingAlone, who, unwed } from "@shared/wedding/terms";

const QUIET = new Set(["day", "print"]);

/**
 * Whether this person may stand on this stage. Partners of a wedding may
 * still look at the invitation their households read.
 */
export function stageAllowed(stages: { id: StageId }[], stage: StageId, role: Role, land: boolean): boolean {
  if (stages.some((s) => s.id === stage)) return true;
  return role === "partner" && !land && stage === "invitation";
}

export default function Shell({ children }: { children: ReactNode }) {
  const { view, base, suffix, error, clearError, sample } = useWedding();
  const { stage, href } = useStage();
  const quiet = QUIET.has(stage);
  const land = view.plan.kind === "land";
  const line = useStageLine(stage);
  const leaving = useArrival(stage);
  const stages = stagesFor(view.role, view.plan.kind, !!view.plan.plantingDay, designingAlone(view.plan), !!view.plan.couple.together);
  const youAre =
    view.role === "partner"
      ? land
        ? (who(view.plan, view.seat ?? "a").name ? `You are here as ${who(view.plan, view.seat ?? "a").name}` : LAND_COPY.designerYouAre)
        : `You are here as ${who(view.plan, view.seat ?? "a").full}`
      : view.role === "elder"
        ? land
          ? LAND_COPY.elderYouAre
          : "You are here as an elder"
        : view.role === "household"
          ? `You are here for ${view.circle.households[0]?.name ?? "your household"}`
          : land
            ? LAND_COPY.guestYouAre
            : "You are here as a guest";

  // a stage this person or this kind of design does not have: go home at once, before anything of it is drawn.
  // The sample keeps the same rule, so a visitor looking as a household never stands on the couple's own pages.
  if (!stageAllowed(stages, stage, view.role, land)) return <Redirect to={href(homeStage(view.role))} replace />;

  return (
    <div className="wr wr-shell" data-stage={stage}>
      <header className="wr-shell-head wr-noprint" data-stage-line={line ? (sample ? "sample" : "") : undefined}>
        {quiet ? (
          <p className="wr-eyebrow m-0 flex flex-wrap items-center justify-between gap-x-4">
            <span>{sample ? "A sample wedding" : designTitle(view.plan)}</span>
            <Link className="inline-flex min-h-[44px] items-center underline underline-offset-4" href={href(homeStage(view.role))} onClick={leaving}>
              All the stages
            </Link>
          </p>
        ) : line ? (
          <>
            {sample ? (
              <p className="wr-eyebrow wr-line-who m-0">
                <span>A sample wedding.</span> <span>Nothing here is saved.</span>
              </p>
            ) : (
              <p className="wr-line-who m-0">
                <span className="wr-eyebrow" title={designTitle(view.plan)}>
                  {designTitle(view.plan)}
                </span>{" "}
                <span className="text-[0.9rem] text-[var(--wr-soft)]" title={youAre}>
                  {youAre}
                </span>
              </p>
            )}
            <StageLine stages={stages} current={stage} base={base} suffix={suffix} label={land ? "Parts of this design" : "Stages of the rite"} onIntent={preloadStage} onLeave={leaving} word={land ? "Part" : "Step"} />
          </>
        ) : (
          <>
            <p className="wr-eyebrow m-0">{sample ? "A sample wedding. Nothing here is saved." : designTitle(view.plan)}</p>
            <p className="m-0 mb-2 text-[0.95rem] text-[var(--wr-soft)]">{youAre}</p>
            <StageNav stages={stages} current={stage} base={base} suffix={suffix} label={land ? "Parts of this design" : "Stages of the rite"} onIntent={preloadStage} onLeave={leaving} />
          </>
        )}
      </header>
      {/* a second family grove is refused in the design's own words, by the map or in the list's form: said here as well, the
          notice came and went in a tenth of a second and the map jumped with it */}
      {error && !(error === "has-grove" && stage === "design") ? (
        <div className="wr-noprint wr-shell-col mx-auto w-full max-w-[44rem] px-4 lg:max-w-[72rem]">
          <Notice tone="care" title={false}>
            <p className="m-0">{TROUBLE[error]}</p>
            <ButtonRow className="mt-2">
              <Button variant="quiet" onClick={clearError} aria-label="Dismiss this message">
                Dismiss
              </Button>
            </ButtonRow>
          </Notice>
        </div>
      ) : null}
      {stage !== "settings" ? <DeleteWaiting /> : null}
      {/* lane TRUST: the private link, once, on the first screen of a new design; and this browser remembers the design */}
      {!quiet && !sample ? <FirstLinkCard /> : null}
      {!sample ? <RememberHere /> : null}
      <div>{children}</div>
      <NextStage stages={stages} onLeave={leaving} />
      <Footer quiet={quiet} design={stage === "design"} />
    </div>
  );
}

/**
 * The focus, when a press on one of the ways to another stage takes away what was pressed: the button at a page's foot goes
 * with its page, and the design's one line and the other stages' row of pills take each other's place. The focus then goes
 * to the name of the page that opened. Where what was pressed is still there (a pill, between two stages that both show the
 * row), it keeps the focus. Returns what each way calls as it is pressed.
 */
function useArrival(stage: StageId): () => void {
  const pressed = useRef(false);
  useEffect(() => {
    if (!pressed.current) return;
    pressed.current = false;
    const shell = document.querySelector(".wr-shell");
    if (!shell) return;
    // the page's code can take a moment to come, and until then the page just left is still here, hidden: only a name that shows
    // is the new one. Whoever has moved the focus by then keeps it where they put it
    const arrive = () => {
      const h1 = Array.from(shell.querySelectorAll<HTMLElement>("h1")).find((h) => h.getClientRects().length > 0);
      const at = document.activeElement;
      if (h1 && (!at || at === document.body)) focusTitle(h1);
      return !!h1;
    };
    if (arrive()) return;
    const drawn = new MutationObserver(() => arrive() && drawn.disconnect());
    drawn.observe(shell, { childList: true, subtree: true });
    return () => drawn.disconnect();
  }, [stage]);
  return useCallback(() => void (pressed.current = true), []);
}

/**
 * The way on, at the foot of every stage and for every role: the next part of
 * the path, so nobody has to climb back to the row of stages. Left off where
 * it would be in the way or a second one: the design (its map needs the whole
 * screen), settings, the page of one gift, household or tree, and the
 * invitation, whose letter has its own door into the circle. The sample's
 * last stage leads to a design of your own.
 * A press here also carries the focus to the name of the page it opens
 * (useArrival). Kept on this button, it would sit at the foot of a page nobody
 * has read yet, and a second Enter would skip that page.
 */
function NextStage({ stages, onLeave }: { stages: Stage[]; onLeave: () => void }) {
  const { sample } = useWedding();
  const { stage, id, href } = useStage();
  if (id || stage === "design" || stage === "settings") return null;
  const path = stages.filter((s) => s.id !== "settings");
  const at = path.findIndex((s) => s.id === stage);
  if (at < 0) return null;
  const next = path[at + 1];
  if (next ? stage === "invitation" : !sample) return null;
  return (
    <div className="wr-noprint wr-shell-col mx-auto w-full max-w-[44rem] px-4 pb-6 lg:max-w-[72rem]" data-next-stage>
      {/* a new button for each stage: the one that was pressed goes away with its page, and the focus with it */}
      <Button key={stage} href={next ? href(next.id) : "/w/new"} size="large" onClick={onLeave}>
        {next ? `On to ${next.title.charAt(0).toLowerCase()}${next.title.slice(1)}` : "Begin your own"}
      </Button>
    </div>
  );
}

/** A delete that is waiting, quietly above every stage, for both partners. Settings has the full card. */
function DeleteWaiting() {
  const { view, act, busy } = useWedding();
  const { href } = useStage();
  const ask = view.couple?.deleteAsk;
  if (view.role !== "partner" || !ask) return null;
  const me = view.seat ?? "a";
  const isLand = view.plan.kind === "land";
  // the one who asked, named as Settings names them
  const named = who(view.plan, ask.by);
  const themWords = isLand ? (named.name ?? "Your co-designer") : named.call.charAt(0).toUpperCase() + named.call.slice(1);
  const w = deleteWaitWords(ask, me, themWords, isLand, !!view.plan.couple.together);
  return (
    <div className="wr-noprint mx-auto w-full max-w-[44rem] px-4" data-delete-waiting>
      <Notice tone="care" title={false}>
        <p className="m-0">{w.line}</p>
        {w.mine ? (
          <ButtonRow className="mt-2">
            <Button variant="outline" disabled={busy} onClick={() => void act({ step: "delete.cancel" })}>
              Cancel the delete
            </Button>
            <Button variant="quiet" href={href("settings")}>
              Settings
            </Button>
          </ButtonRow>
        ) : (
          <>
            <p className="wr-hint m-0 mt-1">{w.note}</p>
            <p className="m-0 mt-1">{w.copy}</p>
            <ButtonRow className="mt-2">
              <Button variant="quiet" href={href("settings")}>
                Settings
              </Button>
            </ButtonRow>
          </>
        )}
      </Notice>
    </div>
  );
}

function Footer({ quiet, design = false }: { quiet: boolean; design?: boolean }) {
  const { view, base, sample } = useWedding();
  const { href } = useStage();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const sid = base.split("/")[2] ?? "";
  const land = view.plan.kind === "land";

  async function report(e: FormEvent) {
    e.preventDefault();
    if (sending || !reason.trim()) return;
    setSending(true);
    setTrouble(null);
    const r = await weddingApi.report(sid, reason.trim());
    setSending(false);
    if (r.ok) {
      setSent(true);
      setReason("");
    } else setTrouble(r.error);
  }

  const close = () => {
    setOpen(false);
    setSent(false);
    setTrouble(null);
  };

  if (view.role === "partner") {
    // on the design the way to settings sits in its More menu, so nothing stray hangs under the map
    if (design) return null;
    return (
      <footer className="wr-noprint wr-shell-col mx-auto w-full max-w-[44rem] px-4 lg:max-w-[72rem] pb-10 pt-2 text-[0.95rem] text-[var(--wr-soft)]">
        <Link className="inline-flex min-h-[44px] items-center underline underline-offset-4" href={href("settings")}>
          Settings, links and your privacy
        </Link>
      </footer>
    );
  }
  if (quiet) return null;
  return (
    <footer className="wr-noprint wr-shell-col mx-auto w-full max-w-[44rem] px-4 lg:max-w-[72rem] pb-10 pt-2 text-[0.95rem] text-[var(--wr-soft)]">
      <p className="m-0">{land ? LAND_COPY.privateFooter : unwed(view.plan, "This wedding is private. What you see here was meant for you, so please keep it among friends.")}</p>
      <ButtonRow className="mt-2">
        <Button variant="quiet" onClick={() => setOpen(true)}>
          Report this page
        </Button>
      </ButtonRow>
      <Sheet open={open} onClose={close} title="Report this page">
        {sample ? (
          <p>The sample wedding cannot be reported. In a real wedding, this sends a note to me, and I can switch the page off.</p>
        ) : sent ? (
          <>
            <p>Thank you. It has come to me, and I will have a look.</p>
            <ButtonRow className="mt-3">
              <Button onClick={close}>Close</Button>
            </ButtonRow>
          </>
        ) : (
          <form onSubmit={report}>
            <p className="m-0">{land ? LAND_COPY.reportOff : "If something here is not right, tell me in a few words. It comes to me, and I made this."}</p>
            <TextArea label="What is wrong" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={600} rows={4} />
            {trouble ? <p className="wr-error mt-2">{TROUBLE[trouble]}</p> : null}
            <ButtonRow className="mt-3">
              <Button type="submit" disabled={sending || !reason.trim()}>
                {sending ? "Sending" : "Send"}
              </Button>
            </ButtonRow>
          </form>
        )}
      </Sheet>
    </footer>
  );
}

type FallbackStatus = "loading" | "closed" | "resting" | "gone" | "offline";

/** What to show in place of a wedding that cannot be shown. */
export function Fallback({ status, circle, calledOff }: { status: FallbackStatus; circle?: boolean; calledOff?: boolean }) {
  // an elder, a household or a guest never began the design, so a closed link never asks them for an email
  if (status === "closed" && circle) return <CircleClosed calledOff={calledOff} />;
  return <FallbackPage status={status} />;
}

function FallbackPage({ status }: { status: FallbackStatus }) {
  let body: ReactNode;
  useTitle(
    status === "loading"
      ? "Opening your Space of Love"
      : status === "closed"
        ? "This page has closed · Space of Love"
        : status === "resting"
          ? "This Space of Love is resting"
          : status === "gone"
            ? "This Space of Love is gone"
            : "Out of reach just now · Space of Love",
  );
  // lane TRUST: a design that is gone leaves this browser's list of designs too
  useEffect(() => {
    if (status !== "gone" || typeof window === "undefined") return;
    const m = /^\/w\/([^/]+)/.exec(window.location.pathname);
    if (m) forgetBySid(m[1]);
  }, [status]);
  if (status === "loading") {
    body = <Page title={GONE.opening} lead="One moment." />;
  } else if (status === "closed") {
    body = (
      <Page title="This page has closed">
        <p className="mt-2 text-[var(--wr-soft)]">Open the link you were sent again. If it was replaced, ask the person who sent it to you for a new one. If you began this design and gave an email, I can send you a new way in.</p>
        <SignInForm />
        <OnThisDevice className="mt-8" />
        <ButtonRow className="mt-6">
          <Button href="/space" variant="outline">
            {GONE.back}
          </Button>
        </ButtonRow>
      </Page>
    );
  } else if (status === "resting") {
    body = (
      <Page title={GONE.restingTitle} lead={GONE.restingLead}>
        <p className="mt-2 text-[var(--wr-soft)]">{GONE.restingBody}</p>
        <ButtonRow className="mt-4">
          <Button href="/space" variant="outline">
            {GONE.back}
          </Button>
        </ButtonRow>
      </Page>
    );
  } else if (status === "gone") {
    body = (
      <Page title={GONE.goneTitle} lead={GONE.goneLead}>
        <ButtonRow className="mt-4">
          <Button href="/space" variant="outline">
            {GONE.back}
          </Button>
          <Button href="/space#ways" variant="quiet">
            {GONE.again}
          </Button>
        </ButtonRow>
      </Page>
    );
  } else {
    body = (
      <Page title="Out of reach just now" lead="I cannot reach this design just now. Check your connection.">
        <p className="mt-2 text-[var(--wr-soft)]">This page will try again by itself. You can also reload it once your connection is back.</p>
        <ButtonRow className="mt-4">
          <Button href="/space" variant="outline">
            {GONE.back}
          </Button>
        </ButtonRow>
      </Page>
    );
  }
  return (
    // data-opening marks the quiet "opening" screen, so a script can tell it from the page it gives way to without reading its words
    <div className="wr pt-24 md:pt-28" role={status === "loading" ? "status" : undefined} data-opening={status === "loading" ? "" : undefined}>
      {body}
    </div>
  );
}
