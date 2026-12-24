/*
 * The Storyteller's booking form: the event first, then how to reach you, on
 * one page. Messages appear under the field they are about, the field is
 * marked aria-invalid and points at its message, and focus moves to the
 * first one that needs attention. Rye's voice. No em-dashes.
 */

import { useState, type ReactNode } from "react";
import { Mic } from "lucide-react";
import { TALKS } from "@/components/speaking/speakerData";
import { canRecord } from "./VoiceAnswer";
import { Choice, Field, LINK_HINT, SendIt, WhatNext, WithEmail } from "./bits";
import { LIMITS, besideTheForm, emailTrouble, setQuick, setWho, type Draft } from "./draft";
import { characterById } from "./questData";
import { FORMATS, HELP_ME_CHOOSE, QUICK_REQUIRED, quickErrors, type QuickField } from "./quickBooking";

export const TALK_TITLES = TALKS.map((t) => t.title);

export default function QuickBookingForm({
  draft,
  onSend,
  onTalk,
  sending,
  error,
  children,
}: {
  draft: Draft;
  onSend: () => void;
  /** tell me about it by voice instead */
  onTalk: () => void;
  sending: boolean;
  error: string | null;
  /** the honeypot */
  children?: ReactNode;
}) {
  const [tried, setTried] = useState(false);
  const [canTalk] = useState(canRecord);
  const { quick, who } = draft;
  const missing = quickErrors(quick);
  const noName = who.name.trim() ? null : "Add your name, so I know who I'm writing to";
  const noEmail = emailTrouble(who.email);
  const show = (m: string | null | undefined) => (tried ? m : undefined);
  const q = (id: QuickField) => ({
    id: `qb-${id}`,
    name: id,
    value: quick[id],
    onChange: (v: string) => setQuick({ [id]: v }),
    trouble: show(missing[id]),
    required: QUICK_REQUIRED.includes(id),
    readOnly: sending,
  });

  return (
    <form
      noValidate
      aria-label="Book me to speak"
      onSubmit={(e) => {
        e.preventDefault();
        const field = QUICK_REQUIRED.find((f) => missing[f]);
        const first = field ? `qb-${field}` : noName ? "q-name" : noEmail ? "q-email" : null;
        if (first) {
          setTried(true);
          document.getElementById(first)?.focus();
          return;
        }
        if (!sending) onSend();
      }}
    >
      <p className="ct-lead">
        A few lines are enough, in any language you like.
        {canTalk && (
          <>
            {" "}
            Rather talk it out?{" "}
            <button type="button" className="ct-linkbtn" onClick={onTalk}>
              <Mic className="w-4 h-4" aria-hidden="true" />
              Tell me by voice
            </button>
          </>
        )}
      </p>

      <div className="ct-fields">
        <Field {...q("event")} label="What's the event called?" max={200} className="is-wide" />
        <Field {...q("dates")} label="When is it?" hint="A rough window is fine" max={200} />
        <Field {...q("city")} label="Which city?" hint={'Write "online" if it\'s on a screen'} max={200} />
        <Field {...q("audience")} label="How many people?" hint="A guess is fine" max={120} />
        <Choice {...q("format")} label="What kind of session? (optional)" empty="Not sure yet" options={FORMATS} />
        <Choice {...q("talk")} label="Which talk? (optional)" empty="No talk in mind" options={[HELP_ME_CHOOSE, ...TALK_TITLES]} className="is-wide" />
        <Field {...q("budget")} label="Your budget range (optional)" max={200} className="is-wide" />
        <Field {...q("notes")} label="Anything else I should know? (optional)" rows={3} max={4000} className="is-wide" />
      </div>

      {/* city and link are the event's, so neither asks the browser to fill in the visitor's own */}
      <fieldset className="ct-reach">
        <legend>And how do I reach you?</legend>
        <div className="ct-fields">
          <Field id="q-name" name="name" label="Your name" value={who.name} onChange={(name) => setWho({ name })} trouble={show(noName)} max={LIMITS.name} required auto="name" readOnly={sending} />
          <Field
            id="q-email"
            name="email"
            label="Your email"
            type="email"
            inputMode="email"
            value={who.email}
            onChange={(email) => setWho({ email })}
            trouble={show(noEmail)}
            max={LIMITS.email}
            required
            auto="email"
            readOnly={sending}
          />
          <Field
            id="q-link"
            name="link"
            label="A link to the event (optional)"
            inputMode="url"
            value={who.link}
            onChange={(link) => setWho({ link })}
            hint={LINK_HINT}
            max={LIMITS.link}
            className="is-wide"
            readOnly={sending}
          />
        </div>
      </fieldset>
      {children}

      {besideTheForm(draft) && (
        <p className="ct-note">
          What you told me on the other page isn't in this short form.{" "}
          <button type="button" className="ct-linkbtn" onClick={onTalk}>
            Send the two together
          </button>
        </p>
      )}
      <WhatNext c={characterById("stage")} />
      {error && (
        <p role="alert" className="ct-err">
          <WithEmail text={error} />
        </p>
      )}
      <div className="ct-do">
        <SendIt sending={sending} />
      </div>
    </form>
  );
}
