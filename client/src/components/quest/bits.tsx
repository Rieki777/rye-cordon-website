/*
 * The small pieces every step of the letter uses: a labelled field, words
 * with my address in them, the character as a postage stamp, the button that
 * sends it, and what happens after you press it. Rye's voice. No em-dashes.
 */

import { Fragment, useEffect, useState, type HTMLInputTypeAttribute, type ReactNode } from "react";
import { MailOpen, Mic, Send, ShieldCheck } from "lucide-react";
import { EMAIL_ME } from "./send";
import { smallImage, type Character } from "./questData";

/** under both link fields: what isn't a web address reaches me as words, and can't be pressed */
export const LINK_HINT = "A web address, like instagram.com/name";

/** a line of words in which my email address is a link */
export function WithEmail({ text }: { text: string }) {
  const parts = text.split(EMAIL_ME);
  return (
    <>
      {parts.map((p, i) => (
        <Fragment key={i}>
          {i > 0 && <a href={`mailto:${EMAIL_ME}`}>{EMAIL_ME}</a>}
          {p}
        </Fragment>
      ))}
    </>
  );
}

type FieldProps = {
  id: string;
  name?: string;
  label: ReactNode;
  hint?: string;
  /** what to fix, under the field; the field is marked and points at it */
  trouble?: string | null;
  value: string;
  onChange: (v: string) => void;
  max?: number;
  required?: boolean;
  auto?: string;
  /** while the letter is on its way: what is typed now would not be in it */
  readOnly?: boolean;
  className?: string;
};

function Frame({ id, label, hint, trouble, className = "", children }: Pick<FieldProps, "id" | "label" | "hint" | "trouble" | "className"> & { children: ReactNode }) {
  return (
    <div className={`ct-field ${className}`}>
      <label htmlFor={id} className="ct-label">
        {label}
      </label>
      {children}
      {trouble ? (
        <p id={`${id}-msg`} className="ct-trouble">
          {trouble}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="ct-hint">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

const aria = ({ id, hint, trouble }: Pick<FieldProps, "id" | "hint" | "trouble">) => ({
  "aria-invalid": trouble ? (true as const) : undefined,
  "aria-describedby": trouble ? `${id}-msg` : hint ? `${id}-hint` : undefined,
});

export function Field({
  type = "text",
  inputMode,
  rows,
  ...f
}: FieldProps & { type?: HTMLInputTypeAttribute; inputMode?: "url" | "email" | "numeric"; /** more than one line */ rows?: number }) {
  const common = { id: f.id, name: f.name, value: f.value, maxLength: f.max, required: f.required, readOnly: f.readOnly, autoComplete: f.auto ?? "off", className: "ct-input", ...aria(f) };
  return (
    <Frame {...f}>
      {rows ? (
        <textarea {...common} rows={rows} onChange={(e) => f.onChange(e.target.value)} />
      ) : (
        <input {...common} type={type} inputMode={inputMode} onChange={(e) => f.onChange(e.target.value)} />
      )}
    </Frame>
  );
}

export function Choice({ options, empty, ...f }: FieldProps & { options: string[]; /** the words when nothing is picked */ empty: string }) {
  return (
    <Frame {...f}>
      <select id={f.id} name={f.name} value={f.value} onChange={(e) => f.onChange(e.target.value)} className="ct-input ct-select" {...aria(f)}>
        <option value="">{empty}</option>
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </Frame>
  );
}

/** a price and its length. A narrow line breaks at the dot, never inside a number. */
export function Price({ offer }: { offer: { price: string; length: string } }) {
  return (
    <>
      <span className="ct-nowrap">{offer.price} ·</span> <span className="ct-nowrap">{offer.length}</span>
    </>
  );
}

/** the version of me you picked, as the stamp on your letter */
export function Stamp({ c, eager = false }: { c: Character; eager?: boolean }) {
  return (
    <span className="ct-stamp" aria-hidden="true">
      <span className="ct-stamp-paper">
        <img src={smallImage(c)} alt="" width={560} height={305} loading={eager ? "eager" : "lazy"} decoding="async" />
      </span>
    </span>
  );
}

/** when I answer, that a first call costs nothing, and what becomes of the message (the inbox can delete one for good) */
const answer = (c: Character) =>
  `${
    c.id === "stage"
      ? "I read every booking request myself and write back within a few business days."
      : c.together
      ? "I read or listen to this myself and share it with Maggie, and we write back within a few business days. If it feels aligned, we set up a call with both of us. That call is free."
      : `I read or listen to this myself and write back within a few business days.${c.offer || c.id === "wildcard" ? " If it feels aligned, we set up a call. That call is free." : ""}`
  } Ask me at any time and I'll delete your message.`;

/** the refund I stand behind, in one line, for the character that has one */
export function Refund({ c }: { c: Character }) {
  if (!c.refund) return null;
  return (
    <p className="ct-fine ct-refund">
      <ShieldCheck className="w-4 h-4" aria-hidden="true" />
      <span>{c.refund}</span>
    </p>
  );
}

/** the same promises in small, on the first page: a shared link lands there, and people decide there */
export function Before({ c, next }: { c: Character; /** what the next page holds, where a phone has no room for it at the top */ next?: string }) {
  return (
    <div className="ct-before">
      {next && (
        <p className="ct-fine ct-brief">
          <Mic className="w-4 h-4" aria-hidden="true" />
          <span>{next}</span>
        </p>
      )}
      <Refund c={c} />
      <p className="ct-fine">
        <MailOpen className="w-4 h-4" aria-hidden="true" />
        <span>{answer(c)}</span>
      </p>
    </div>
  );
}

/** Sends the letter. A long recording can take minutes on a slow line, so after a while it says it is still going. */
export function SendIt({ sending, onClick }: { sending: boolean; /** left out in a form, which sends itself */ onClick?: () => void }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!sending) return;
    const t = window.setTimeout(() => setSlow(true), 12_000);
    return () => {
      window.clearTimeout(t);
      setSlow(false);
    };
  }, [sending]);
  return (
    <>
      <button type={onClick ? "button" : "submit"} onClick={onClick} aria-disabled={sending || undefined} className="mpe-btn mpe-btn-gold">
        <Send className="w-4 h-4" aria-hidden="true" />
        <span>{sending ? "Sending..." : "Send it"}</span>
      </button>
      <p role="status" className={slow ? "ct-slow" : "sr-only"}>
        {slow ? "Still going. A recording takes a while on a slow line, so keep this page open." : sending ? "Sending" : ""}
      </p>
    </>
  );
}

/** what follows once it's sent, what it costs where I name a price, and my address for people who'd rather use it */
export function WhatNext({ c }: { c: Character }) {
  return (
    <section className="ct-next" aria-label="What happens next">
      <p className="ct-next-h">What happens next</p>
      <p>{answer(c)}</p>
      {c.offer && (
        <p>
          <b>
            {c.together ? `From ${c.offer.price.replace("+", "")}, custom for each couple.` : `${c.offer.price} for ${c.offer.length}.`}
          </b>{" "}
          After our call {c.together ? "we decide together if it's a good fit, and then you get a proposal made for the two of you" : "I write you a plan with clear deliverables, a timeline and the investment"}, so you know all of it before you say yes.
        </p>
      )}
      {c.promise && <p>{c.promise}</p>}
      <p>
        Rather email? <a href={`mailto:${EMAIL_ME}`}>{EMAIL_ME}</a>
      </p>
    </section>
  );
}
