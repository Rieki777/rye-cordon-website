/*
 * The letters: one email field and a button, used by the footer, the end of a
 * writing and the book's PDFs. What you typed stays put when sending fails.
 * Rye's voice. No em-dashes.
 */

import { useId, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { ArrowRight, Check } from "lucide-react";
import { trpc } from "@/lib/trpc";

export default function LetterForm({
  button = "Join",
  label = "Your email",
  onJoined,
  joined,
}: {
  button?: string;
  label?: string;
  onJoined?: () => void;
  /** what stands in the form's place once it has gone through */
  joined?: ReactNode;
}) {
  const id = useId();
  const [email, setEmail] = useState("");
  const [done, setDone] = useState(false);
  const subscribe = trpc.newsletter.subscribe.useMutation({
    onSuccess: () => {
      setDone(true);
      onJoined?.();
    },
  });
  const tooMany = subscribe.error?.data?.code === "TOO_MANY_REQUESTS";

  if (done) {
    return (
      <div role="status">
        {joined ?? (
          <p className="letter-done">
            <Check className="w-4 h-4" aria-hidden="true" />
            You're on the list. A letter comes now and then.
          </p>
        )}
      </div>
    );
  }

  return (
    <form
      className="letter"
      onSubmit={(e) => {
        e.preventDefault();
        const to = email.trim();
        if (to && !subscribe.isPending) subscribe.mutate({ email: to });
      }}
    >
      <label htmlFor={id} className="letter-label">
        {label}
      </label>
      <span className="letter-row">
        <input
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
            if (subscribe.isError) subscribe.reset();
          }}
          aria-describedby={subscribe.isError ? `${id}-err` : undefined}
          aria-invalid={subscribe.isError || undefined}
        />
        <button type="submit" disabled={subscribe.isPending} aria-busy={subscribe.isPending || undefined}>
          {subscribe.isPending ? "Sending" : button}
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </span>
      {subscribe.isError && (
        <p id={`${id}-err`} role="alert" className="letter-err">
          {tooMany ? "That's a lot of sign ups from here. Give it an hour, or " : "That didn't go through. Check the address and try again, or "}
          <Link href="/contact">write to me</Link>.
        </p>
      )}
    </form>
  );
}
