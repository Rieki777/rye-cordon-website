/*
 * /letters, where the link in my email leads. The page says what will happen
 * and has one button, and only pressing it puts the address on the list: a
 * mail program that opens every link says yes for nobody. The link's key sits
 * after the "#", so it is in no server log. Without one the page has the form.
 * No page links here, and search engines are asked to stay out.
 * Rye's voice. No em-dashes.
 */

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Link } from "wouter";
import { ArrowRight, Check } from "lucide-react";
import LetterForm from "@/components/LetterForm";
import { JournalPage } from "@/components/journal/Journal";
import { trpc } from "@/lib/trpc";
import "@/styles/contact.css";
import "@/styles/letters.css";

/** what the server says to a yes */
type Answer = "joined" | "already" | "old" | "damaged";

/** a title in two parts (the second leans, in green) and what stands under it */
const SAYS: Record<Answer | "ask" | "form", [first: string, then: string, lead: string]> = {
  ask: ["One last press and you're", "in.", "Press the button and my letters come to the address this link went to. Now and then, when I have something worth your time."],
  joined: ["You're", "on the list.", "Thank you. A letter comes now and then, when I have something worth your time."],
  already: ["You're already", "on the list.", "Nothing changed, and every letter still comes once. That's now and then, when I have something worth your time."],
  old: ["That link", "ran out.", "So I've just sent you a fresh one. Look in your mail: say yes there and you're in."],
  damaged: ["I can't read", "that link.", "Some mail programs cut long links short. Put your address in here and I'll send you a new one."],
  form: ["My letters,", "by email.", "Infrequent letters on game design for Earth: village economies, governance that works, health sovereignty. Only when I have something worth your time."],
};

const MEANWHILE = [
  { href: "/blog", label: "Read my writings so far" },
  { href: "/book", label: "Read a day in the village" },
  { href: "/games", label: "See the games in play" },
];

const keyHere = () => window.location.hash.match(/^#yes=(.+)$/)?.[1] ?? "";
/** the answer this tab has had already: a phone may load the page again by itself, and it must not ask a second time */
const saidHere = () => (window.history.state as { letters?: Answer } | null)?.letters ?? null;

export default function Letters() {
  const [key, setKey] = useState(keyHere);
  const [answer, setAnswer] = useState(saidHere);
  const title = useRef<HTMLHeadingElement>(null);
  const yes = trpc.newsletter.confirm.useMutation({ networkMode: "always" }); // (a phone without a line says so, as in the form)
  const { reset } = yes;
  /** a double click is one yes */
  const pressed = useRef(false);
  const press = () => {
    if (pressed.current) return;
    pressed.current = true;
    // (what follows is asked for with the press, so it only happens while this page is open: whoever has gone on is left alone)
    yes.mutate(
      { key },
      {
        onSettled: () => void (pressed.current = false),
        onSuccess: ({ is }) => {
          window.history.replaceState({ ...window.history.state, letters: is }, "", "/letters");
          flushSync(() => setAnswer(is));
          // the button is gone: whoever pressed it starts again at the title, with the envelope in sight
          title.current?.focus({ preventScroll: true });
          window.scrollTo({ top: 0 });
        },
      },
    );
  };

  // another link opened in this same tab only changes what is after the "#"
  useEffect(() => {
    const onHash = () => {
      if (!keyHere()) return;
      setKey(keyHere());
      setAnswer(null);
      pressed.current = false;
      reset();
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [reset]);

  const at = answer ?? (key ? "ask" : "form");
  const [first, then, lead] = SAYS[at];
  const isIn = at === "joined" || at === "already";

  return (
    <JournalPage className="lt">
      <section className="ex-card ct-sent">
        <Envelope stamped={isIn} />
        <h1 ref={title} data-step-title="" tabIndex={-1} className="mpe-display jr-h1 ct-sent-title">
          {first} <span className="mpe-gold-text">{then}</span>
        </h1>
        <p className="ct-lead">{lead}</p>

        {at === "ask" && (
          <>
            <div className="jr-actions">
              <button type="button" className="mpe-btn mpe-btn-gold" aria-disabled={yes.isPending || undefined} onClick={press}>
                <Check className="w-4 h-4" aria-hidden="true" />
                {yes.isPending ? "One moment" : "Yes, send me your letters"}
              </button>
            </div>
            {yes.isError && (
              <p role="alert" className="letter-err lt-note">
                That didn't go through. Try again a little later, or <Link href="/contact">write to me</Link>.
              </p>
            )}
            <p className="lt-note">My letters are on game design for Earth: village economies, governance that works, health sovereignty.</p>
            <p className="lt-note">Not you, or not now? Close this page and nothing happens.</p>
          </>
        )}

        {at === "old" && (
          <p className="lt-note">
            Nothing there after a few minutes? Look in your spam folder, or <Link href="/contact">write to me</Link>.
          </p>
        )}

        {(at === "damaged" || at === "form") && (
          <div className="lt-form">
            <LetterForm button={at === "form" ? "Join" : "Send it"} />
          </div>
        )}

        {isIn && (
          <>
            <p className="ct-mean">In the meantime</p>
            <ul className="ct-onward">
              {MEANWHILE.map((m) => (
                <li key={m.href}>
                  <Link href={m.href}>
                    {m.label}
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </JournalPage>
  );
}

/** The envelope of the contact page, going the other way. Your yes is what gets it stamped. */
function Envelope({ stamped }: { stamped: boolean }) {
  return (
    <div className={`ct-envelope lt-envelope${stamped ? " is-stamped" : ""}`} aria-hidden="true">
      <span className="lt-from">Rye, somewhere green</span>
      <span className="ct-env-to">You</span>
      <span className="ct-env-line">wherever you are</span>
      <span className="ct-stamp">
        <span className="ct-stamp-paper">
          <img src="/images/quest/wildcard-sm.webp" alt="" width={560} height={305} decoding="sync" />
        </span>
      </span>
      {stamped && (
        <svg className="ct-postmark" viewBox="0 0 150 84" width="150" height="84">
          <g fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="42" cy="42" r="36" />
            <circle cx="42" cy="42" r="25" />
            <path d="M80 24c12-7 20 7 32 0s20 7 34 0M82 37c12-7 20 7 32 0s20 7 32 0M82 50c12-7 20 7 32 0s20 7 32 0M80 63c12-7 20 7 32 0s20 7 34 0" />
          </g>
          <text x="42" y="40" textAnchor="middle">
            Yes
          </text>
          <text x="42" y="53" textAnchor="middle">
            {new Date().toLocaleDateString("en-US", { day: "numeric", month: "short" })}
          </text>
        </svg>
      )}
    </div>
  );
}
