/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The frame around every stage of a wedding: whose wedding it is, who you
 * are in it, the stages to walk, any trouble in kind words, and a small
 * footer (a way to report the page for guests, a way to settings for the
 * couple). On the wedding day and the print pages the frame steps back to
 * one thin line, because those pages need the whole room. Everything that
 * should not reach paper carries wr-noprint.
 * Fallback is what shows in place of a wedding that cannot be shown.
 */

import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "wouter";
import { Button, ButtonRow, Notice, Page, StageNav, Sheet, TextArea } from "@/components/wedding/kit";
import { SignInForm } from "@/components/wedding/journey/EnterHelp";
import { useStage } from "@/components/wedding/nav";
import { TROUBLE, useWedding, weddingApi, type Trouble } from "@/components/wedding/store";
import { homeStage, stagesFor } from "@shared/wedding/stages";
import { coupleTitle, who } from "@shared/wedding/terms";

const QUIET = new Set(["day", "print"]);

export default function Shell({ children }: { children: ReactNode }) {
  const { view, base, error, clearError, sample } = useWedding();
  const { stage, href } = useStage();
  const quiet = QUIET.has(stage);
  const youAre =
    view.role === "partner"
      ? `You are here as ${who(view.plan, view.seat ?? "a").full}`
      : view.role === "elder"
        ? "You are here as an elder"
        : view.role === "household"
          ? `You are here for ${view.circle.households[0]?.name ?? "your household"}`
          : "You are here as a guest";

  return (
    <div className="wr wr-shell">
      <header className="wr-shell-head wr-noprint">
        {quiet ? (
          <p className="wr-eyebrow m-0 flex flex-wrap items-center justify-between gap-x-4">
            <span>{sample ? "A sample wedding" : coupleTitle(view.plan)}</span>
            <Link className="underline underline-offset-4" href={href(homeStage(view.role))}>
              All the stages
            </Link>
          </p>
        ) : (
          <>
            <p className="wr-eyebrow m-0">{sample ? "A sample wedding. Nothing here is saved." : coupleTitle(view.plan)}</p>
            <p className="m-0 mb-2 text-[0.95rem] text-[var(--wr-soft)]">{youAre}</p>
            <StageNav stages={stagesFor(view.role)} current={stage} base={base} />
          </>
        )}
      </header>
      {error ? (
        <div className="wr-noprint mx-auto w-full max-w-[44rem] px-4">
          <Notice tone="care" title={false}>
            <p className="m-0">{TROUBLE[error]}</p>
            <ButtonRow className="mt-2">
              <Button variant="quiet" onClick={clearError}>
                Dismiss
              </Button>
            </ButtonRow>
          </Notice>
        </div>
      ) : null}
      <main>{children}</main>
      <Footer quiet={quiet} />
    </div>
  );
}

function Footer({ quiet }: { quiet: boolean }) {
  const { view, base, sample } = useWedding();
  const { href } = useStage();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const sid = base.split("/")[2] ?? "";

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
    return (
      <footer className="wr-noprint mx-auto w-full max-w-[44rem] px-4 pb-10 pt-2 text-[0.95rem] text-[var(--wr-soft)]">
        <Link className="underline underline-offset-4" href={href("settings")}>
          Settings, links and your privacy
        </Link>
      </footer>
    );
  }
  if (quiet) return null;
  return (
    <footer className="wr-noprint mx-auto w-full max-w-[44rem] px-4 pb-10 pt-2 text-[0.95rem] text-[var(--wr-soft)]">
      <p className="m-0">This wedding is private. What you see here was meant for you, so please keep it among friends.</p>
      <ButtonRow className="mt-2">
        <Button variant="quiet" onClick={() => setOpen(true)}>
          Report this page
        </Button>
      </ButtonRow>
      <Sheet open={open} onClose={close} title="Report this page">
        {sample ? (
          <p>The sample wedding cannot be reported. In a real wedding, this sends a note to Rye, who can switch the wedding off.</p>
        ) : sent ? (
          <>
            <p>Thank you. Rye has been told and will have a look.</p>
            <ButtonRow className="mt-3">
              <Button onClick={close}>Close</Button>
            </ButtonRow>
          </>
        ) : (
          <form onSubmit={report}>
            <p className="m-0">If something here is not right, tell Rye in a few words. It goes to Rye, who made this.</p>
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
export function Fallback({ status }: { status: FallbackStatus }) {
  let body: ReactNode;
  if (status === "loading") {
    body = <Page title="Opening your wedding" lead="One moment." />;
  } else if (status === "closed") {
    body = (
      <Page title="This page has closed" lead={TROUBLE.closed}>
        <p className="mt-2 text-[var(--wr-soft)]">Open the link you were sent again, on this phone. If you cannot find it, and you gave an email when you began, ask for a new way in.</p>
        <SignInForm />
        <ButtonRow className="mt-6">
          <Button href="/games/wedding" variant="quiet">
            Go to the door
          </Button>
        </ButtonRow>
      </Page>
    );
  } else if (status === "resting") {
    body = (
      <Page title="This wedding is resting" lead={TROUBLE.resting}>
        <p className="mt-2 text-[var(--wr-soft)]">Nothing has been lost. Come back to the same link in a little while, or write to Rye if you wonder why.</p>
        <ButtonRow className="mt-4">
          <Button href="/games/wedding" variant="outline">
            Go to the door
          </Button>
        </ButtonRow>
      </Page>
    );
  } else if (status === "gone") {
    body = (
      <Page title="This wedding is gone" lead="It has been deleted, and nothing of it is kept. Goodbye, and thank you for walking it. A deleted wedding cannot be brought back.">
        <ButtonRow className="mt-4">
          <Button href="/games/wedding" variant="outline">
            Go to the door
          </Button>
          <Button href="/w/new" variant="quiet">
            Begin a new wedding
          </Button>
        </ButtonRow>
      </Page>
    );
  } else {
    body = (
      <Page title="No signal just now" lead={TROUBLE.offline}>
        <p className="mt-2 text-[var(--wr-soft)]">This page will try again by itself. You can also reload it when your phone finds a signal.</p>
      </Page>
    );
  }
  return (
    <div className="wr pt-16" role={status === "loading" ? "status" : undefined}>
      {body}
    </div>
  );
}
