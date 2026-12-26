/*
 * My letters: one email field and a button, used by the footer, the end of a
 * writing, the book's PDFs and /letters. It puts nobody on the list. It sends
 * one email with a link, and says where to look for it. What you typed stays
 * put when sending fails. Rye's voice. No em-dashes.
 */

import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Link } from "wouter";
import { ArrowRight, Mail } from "lucide-react";
import { trpc } from "@/lib/trpc";
import "@/styles/letter-form.css";

/** why it didn't work, by the server's code; none when no answer came back at all */
const TROUBLE: Record<string, string> = {
  TOO_MANY_REQUESTS: "That's a lot of sign ups from here. Try again later, or",
  BAD_REQUEST: "That address doesn't look right. Check it and try again, or",
  SERVICE_UNAVAILABLE: "The email about my letters didn't go out. Try again later, or",
};
const NO_ANSWER = "That didn't go through. Check your connection and try again, or";

export default function LetterForm({
  button = "Join",
  label = "Your email",
  then = "say yes there and you're in.",
  onAsk,
}: {
  button?: string;
  label?: string;
  /** what the email is for, once it is on its way: the end of "Look in your mail:" */
  then?: string;
  /** pressed, with an address in it: whatever was promised for the address opens now, however the email fares */
  onAsk?: () => void;
}) {
  const id = useId();
  const [email, setEmail] = useState("");
  /** the address the email went to: with one, the answer stands in the form's place */
  const [to, setTo] = useState("");
  /** a double click is one press */
  const pressed = useRef(false);
  // "always": a phone that knows it has no line tries all the same and says that it didn't go through, where it would wait without a word
  const ask = trpc.newsletter.subscribe.useMutation({ networkMode: "always", onSuccess: (_, sent) => setTo(sent.email), onSettled: () => void (pressed.current = false) });
  const field = useRef<HTMLInputElement>(null);
  const answer = useRef<HTMLDivElement>(null);
  // the button that was pressed is gone now: whoever pressed it is taken to the answer, unless they have moved on meanwhile
  useEffect(() => {
    if (to && document.activeElement === document.body) answer.current?.focus({ preventScroll: true });
  }, [to]);

  return (
    <>
      <div ref={answer} role="status" tabIndex={-1} className="letter-said">
        {to && (
          <>
            <p className="letter-done">
              <Mail className="w-5 h-5" aria-hidden="true" />
              <span>
                Look in your mail: <span className="letter-then">{then}</span>
              </span>
            </p>
            <p className="letter-next">
              It went to <b>{to}</b>.{" "}
              <button
                type="button"
                onClick={() => {
                  flushSync(() => setTo("")); // the field has to be there to take the cursor
                  field.current?.focus();
                }}
              >
                Use another address
              </button>
            </p>
            <p className="letter-next">
              Nothing there after a few minutes? Look in your spam folder, or <Link href="/contact">write to me</Link>.
            </p>
          </>
        )}
      </div>
      {!to && (
        <form
          className="letter"
          onSubmit={(e) => {
            e.preventDefault();
            const typed = email.trim();
            if (!typed || pressed.current) return;
            pressed.current = true;
            ask.mutate({ email: typed });
            onAsk?.();
          }}
        >
          <label htmlFor={id} className="letter-label">
            {label}
          </label>
          <span className="letter-row">
            <input
              ref={field}
              id={id}
              type="email"
              name="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              required
              maxLength={320}
              placeholder="you@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (ask.isError) ask.reset();
              }}
              aria-describedby={ask.isError ? `${id}-err` : undefined}
              // (an email that didn't go out says nothing against the address)
              aria-invalid={ask.error?.data?.code === "BAD_REQUEST" || undefined}
            />
            <button type="submit" disabled={ask.isPending} aria-busy={ask.isPending || undefined}>
              {ask.isPending ? "Sending" : button}
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </span>
          {ask.isError && (
            <p id={`${id}-err`} role="alert" className="letter-err">
              {TROUBLE[ask.error.data?.code ?? ""] ?? NO_ANSWER} <Link href="/contact">write to me</Link>.
            </p>
          )}
        </form>
      )}
    </>
  );
}
