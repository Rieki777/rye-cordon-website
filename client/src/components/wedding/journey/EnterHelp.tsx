/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Shown at /w when there is no key in the address, or the key did not open
 * anything: what a private link is, and the ways back in. The sign-in form
 * lives here too, because the "closed" screen needs the same one. It always
 * answers the same words, so nobody can use it to find out whose email is
 * on a wedding.
 */

import { useState, type FormEvent } from "react";
import { Button, ButtonRow, Field, Notice, Page, useTitle } from "@/components/wedding/kit";
import { TROUBLE, weddingApi, type Trouble } from "@/components/wedding/store";
import { OnThisDevice } from "./OnThisDevice";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const BAD_EMAIL = "That does not look like an email address. Check it and try again.";

/** Ask for a sign-in email. The answer never says whether the address is on a wedding, so an address that cannot be one is given back here, before anyone waits for an email that can never come. */
export function SignInForm() {
  const [email, setEmail] = useState("");
  const [wrong, setWrong] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !email.trim()) return;
    if (!EMAIL.test(email.trim())) {
      setWrong(true);
      setDone(false);
      setTrouble(null);
      e.currentTarget.querySelector("input")?.focus();
      return;
    }
    setBusy(true);
    setTrouble(null);
    const r = await weddingApi.magic(email.trim());
    setBusy(false);
    if (r.ok) setDone(true);
    else setTrouble(r.error === "slow-down" ? "slow-down" : r.error === "offline" ? "offline" : "bad");
  }

  return (
    <form onSubmit={send} className="mt-2" noValidate>
      <Field
        label="Your email"
        hint="If you began this design and gave an email, use it here. I will send a link that works once, for half an hour."
        type="email"
        value={email}
        error={wrong ? BAD_EMAIL : undefined}
        onChange={(e) => {
          setEmail(e.target.value);
          setWrong(false);
        }}
        autoComplete="email"
        inputMode="email"
      />
      <ButtonRow className="mt-3">
        <Button type="submit" variant="outline" disabled={busy || !email.trim()}>
          {busy ? "Sending" : "Send a sign-in link"}
        </Button>
      </ButtonRow>
      <div role="status" aria-live="polite">
        {done ? <p className="wr-hint mt-3">If that address belongs to a Space of Love, a link is on its way.</p> : null}
        {trouble ? <p className="wr-error mt-3">{TROUBLE[trouble]}</p> : null}
      </div>
    </form>
  );
}

/** The words for a closed link, for someone who was asked in: they never began the design and never gave an email. */
export const CIRCLE_CLOSED = {
  title: "This link has closed",
  lead: "The link you opened was closed or replaced, so it no longer opens.",
  body: "That is nothing you did. Ask the person who sent it to you for a new link, and open the new one.",
  back: "Go to Space of Love",
  /** for a visitor this phone has never seen: it may be the person who began the design */
  began: "If you began this design and gave an email, I can send you a new way in.",
  /** a planting day's link, shut because the day was called off */
  calledOff: "The planting day was called off, so this link is shut for now.",
  calledOffBody: "That is nothing you did. If a planting day is called again, this same link opens again.",
} as const;

/**
 * A closed link: kind words, ask for a new link, and a way back. An elder, a
 * household or a guest this phone knows gets only that. A visitor this phone
 * has never seen (`signIn`) may be the one who began the design, so they also
 * get the sign-in form, below the same words.
 */
export function CircleClosed({ signIn = false, calledOff = false }: { signIn?: boolean; calledOff?: boolean }) {
  useTitle("This link has closed · Space of Love");
  return (
    <div className="pt-16" data-circle-closed>
      <Page title={CIRCLE_CLOSED.title} lead={calledOff ? CIRCLE_CLOSED.calledOff : CIRCLE_CLOSED.lead}>
        <p className="mt-2 text-[var(--wr-soft)]">{calledOff ? CIRCLE_CLOSED.calledOffBody : CIRCLE_CLOSED.body}</p>
        {signIn ? (
          <>
            <p className="mb-0 mt-6 text-[var(--wr-soft)]">{CIRCLE_CLOSED.began}</p>
            <SignInForm />
          </>
        ) : null}
        <ButtonRow className="mt-6">
          <Button href="/space" variant="outline">
            {CIRCLE_CLOSED.back}
          </Button>
        </ButtonRow>
      </Page>
    </div>
  );
}

export default function EnterHelp({ trouble }: { trouble: Trouble | null }) {
  useTitle("Open your private link · Space of Love");
  return (
    <div className="pt-16">
      <Page
        title="Open your private link"
        lead="Your Space of Love opens from a link, like a house key. It looks like multiplayer.earth/w followed by a # and a few letters. Open that link and you are in."
      >
        {trouble ? <Notice tone="care">{TROUBLE[trouble]}</Notice> : null}
        {/* lane TRUST: the designs this browser remembers, for the one who began them */}
        <OnThisDevice className="mt-6" />
        <h2 className="mt-8 text-[1.3rem] font-medium">Lost your link?</h2>
        <p className="mt-2 text-[var(--wr-soft)]">If you began a design and gave an email, I can send you a new way in. If someone sent you the link, ask them for a new one.</p>
        <SignInForm />
        <h2 className="mt-10 text-[1.3rem] font-medium">New here?</h2>
        <ButtonRow className="mt-3">
          <Button href="/space" variant="outline">
            Go to Space of Love
          </Button>
          <Button href="/space#ways" variant="quiet">
            Begin something new
          </Button>
        </ButtonRow>
      </Page>
    </div>
  );
}
