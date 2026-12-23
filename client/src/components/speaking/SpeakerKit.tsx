/*
 * The speaker kit on /speaking: copyable bios, press photos and the printable
 * one-sheet. Built for the organizer putting a program together at 11pm.
 * Rye's voice, except the bios. No em-dashes. Styles: styles/stage.css.
 */

import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { ArrowRight, Check, Copy, Download } from "lucide-react";
import { JournalCard, Polaroid } from "@/components/journal/Journal";
import { LONG_BIO, PRESS_PHOTOS, SHORT_BIO } from "./speakerData";

const words = (s: string) => s.trim().split(/\s+/).length;

/** Clipboard API first, then the old textarea trick for older or insecure contexts. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the fallback */
  }
  try {
    const had = document.activeElement;
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "0";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    // the keyboard goes back to the button it pressed
    if (had instanceof HTMLElement) had.focus({ preventScroll: true });
    return ok;
  } catch {
    return false;
  }
}

function BioCard({ id, label, text, long = false }: { id: string; label: string; text: string; long?: boolean }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  // a phone shows the start of the long one, and the rest when asked or when a link leads here; Copy always takes all of it
  const [open, setOpen] = useState(() => window.location.hash === `#${id}`);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const onCopy = async () => {
    const ok = await copyText(text);
    setState(ok ? "copied" : "failed");
    if (!ok) setOpen(true); // all of it has to be there to select by hand
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState("idle"), 2600);
  };

  return (
    <article id={id} className={`sk-bio${long ? " is-long" : ""}${open ? " is-open" : ""}`} aria-labelledby={`${id}-label`}>
      <div className="sk-bio-head">
        <h3 id={`${id}-label`} className="sk-bio-label">
          {label} <span className="sk-faint">· {words(text)} words</span>
        </h3>
        <button type="button" onClick={onCopy} className={`mpe-btn mpe-btn-ghost${state === "copied" ? " is-done" : ""}`} aria-describedby={`${id}-status`}>
          {state === "copied" ? <Check className="w-4 h-4" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
          {state === "copied" ? "Copied" : "Copy"}
          <span className="sr-only"> the {label.toLowerCase()}</span>
        </button>
      </div>
      <div id={`${id}-text`} className="sk-bio-text">
        {text.split("\n\n").map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </div>
      {long && (
        <button type="button" className="sk-more" aria-expanded={open} aria-controls={`${id}-text`} onClick={() => setOpen(!open)}>
          {open ? "Show less" : "Read all of it"}
        </button>
      )}
      <p id={`${id}-status`} role="status" aria-live="polite" className={state === "failed" ? "sk-status-fail" : "sr-only"}>
        {state === "copied" ? `${label} copied` : state === "failed" ? "Your browser blocked copying. Select the text above and copy it by hand." : ""}
      </p>
    </article>
  );
}

export default function SpeakerKit() {
  return (
    <JournalCard
      id="speaker-kit"
      width={1080}
      eyebrow="For organizers"
      title="Speaker kit"
      intro={
        <p>
          Everything you need for your program and your website. The bios are in third person, so you can paste them as they
          are. If you need a photo for a poster, write to me.
        </p>
      }
    >
      <div className="sk">
        <div className="sk-col">
          <BioCard id="short-bio" label="Short bio" text={SHORT_BIO} />
          <ul className="sk-photos" aria-label="Photos">
            {PRESS_PHOTOS.map((p, i) => (
              <li key={p.src}>
                <Polaroid src={p.src} alt={p.alt} width={p.width} height={p.height} tilt={i ? 1.4 : -1} />
                <a href={p.file} download className="mpe-btn mpe-btn-ghost">
                  <Download className="w-4 h-4" aria-hidden="true" />
                  {p.label}
                </a>
                <p className="sk-size">
                  JPG, {p.width} × {p.height}
                </p>
              </li>
            ))}
          </ul>
          <div className="sk-sheet">
            <div>
              <h3 className="jr-h3">One-sheet</h3>
              <p>My photo, short bio, signature talks and booking details on one printable page.</p>
            </div>
            <Link href="/speaking/one-sheet" className="mpe-btn mpe-btn-ghost">
              Print it <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
        <div className="sk-col">
          <BioCard id="long-bio" label="Long bio" text={LONG_BIO} long />
        </div>
      </div>
    </JournalCard>
  );
}
