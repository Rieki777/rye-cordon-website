/*
 * The thank-you: your letter, stamped and with me, when I'll answer, and
 * where to go next. WhatsApp and Signal are here only when the server's answer
 * to a stored message carried them. Rye's voice. No em-dashes.
 */

import { Link } from "wouter";
import { ArrowRight, MessageCircle } from "lucide-react";
import { Stamp } from "./bits";
import type { Character } from "./questData";

export default function Sent({
  c,
  email,
  quick,
  whatsapp,
  signal,
  onAgain,
}: {
  c: Character;
  email: string;
  quick: boolean;
  whatsapp: string | null;
  signal: string | null;
  onAgain: () => void;
}) {
  const chats = [
    { url: whatsapp, name: "WhatsApp" },
    { url: signal, name: "Signal" },
  ].filter((x): x is { url: string; name: string } => Boolean(x.url));
  return (
    <section className="ex-card ct-sent" style={{ ["--c" as string]: c.accent }}>
      <div className="ct-envelope" aria-hidden="true">
        <span className="ct-env-to">Rye</span>
        <span className="ct-env-line">somewhere green</span>
        <Stamp c={c} eager />
        <svg className="ct-postmark" viewBox="0 0 150 84" width="150" height="84">
          <g fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="42" cy="42" r="36" />
            <circle cx="42" cy="42" r="25" />
            <path d="M80 24c12-7 20 7 32 0s20 7 34 0M82 37c12-7 20 7 32 0s20 7 32 0M82 50c12-7 20 7 32 0s20 7 32 0M80 63c12-7 20 7 32 0s20 7 34 0" />
          </g>
          <text x="42" y="40" textAnchor="middle">
            {new Date().toLocaleDateString("en-US", { day: "numeric", month: "short" })}
          </text>
          <text x="42" y="53" textAnchor="middle">
            {new Date().getFullYear()}
          </text>
        </svg>
      </div>
      <div role="status">
        <h1 data-step-title="" tabIndex={-1} className="mpe-display jr-h1 ct-sent-title">
          It reached <span className="mpe-gold-text">me.</span>
        </h1>
        <p className="ct-lead">
          {quick ? "Thank you. I read every booking request myself" : "Thank you for telling me. I read and listen to every message myself"}, and I'll write back
          {email ? (
            <>
              {" "}
              to <b className="ct-mail">{email}</b>
            </>
          ) : null}{" "}
          within a few business days.
        </p>
      </div>
      {chats.length > 0 && (
        <div className="ct-chats">
          <p>Prefer to message? I'm on {chats.map((x) => x.name).join(" and ")}.</p>
          <div className="jr-actions">
            {chats.map((x) => (
              <a key={x.name} href={x.url} target="_blank" rel="noopener noreferrer" className="mpe-btn mpe-btn-ghost">
                <MessageCircle className="w-4 h-4" aria-hidden="true" /> Message me on {x.name}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            ))}
          </div>
        </div>
      )}
      <p className="ct-mean">In the meantime</p>
      <ul className="ct-onward">
        {c.next.map((n) => (
          <li key={n.href}>
            <Link href={n.href}>
              {n.label}
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </li>
        ))}
        <li>
          <button type="button" onClick={onAgain}>
            Send me another
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </li>
      </ul>
    </section>
  );
}
