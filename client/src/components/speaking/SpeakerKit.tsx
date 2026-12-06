/*
 * The speaker kit on /speaking: copyable bios, press photos, the printable
 * one-sheet and a dates line. Built for the organizer putting a program
 * together at 11pm. Rye's voice, except the bios. No em-dashes.
 */

import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { ArrowRight, CalendarDays, Check, Copy, Download, FileText } from "lucide-react";
import { BOOKING_PATH, LONG_BIO, PRESS_PHOTOS, SHORT_BIO } from "./speakerData";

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
    return ok;
  } catch {
    return false;
  }
}

function BioCard({ id, label, text }: { id: string; label: string; text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const onCopy = async () => {
    const ok = await copyText(text);
    setState(ok ? "copied" : "failed");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState("idle"), 2600);
  };

  return (
    <article className="sk-bio" aria-labelledby={`${id}-label`}>
      <div className="sk-bio-head">
        <h4 id={`${id}-label`} className="sk-bio-label">
          {label} <span className="sk-faint">· {words(text)} words</span>
        </h4>
        <button type="button" onClick={onCopy} className="sk-btn" aria-describedby={`${id}-status`}>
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
      <p id={`${id}-status`} role="status" aria-live="polite" className={state === "failed" ? "sk-status-fail" : "sr-only"}>
        {state === "copied" ? `${label} copied` : state === "failed" ? "Your browser blocked copying. Select the text above and copy it by hand." : ""}
      </p>
    </article>
  );
}

export default function SpeakerKit() {
  return (
    <section id="speaker-kit" aria-labelledby="sk-title" className="py-16 md:py-24">
      <div className="container max-w-4xl">
        <div className="sp-paper sk px-5 py-7 md:px-10 md:py-10">
          <p className="sk-eyebrow">For organizers</p>
          <h2 id="sk-title" className="sk-title">
            Speaker kit
          </h2>
          <p className="sk-lede">
            Everything you need for your program, your posters and your printer. Copy a bio, grab a photo, or print the
            one-sheet. The bios are in third person so you can paste them as they are.
          </p>

          <h3 className="sk-h3">Bios</h3>
          <div className="sk-bios">
            <BioCard id="sk-short" label="Short bio" text={SHORT_BIO} />
            <BioCard id="sk-long" label="Long bio" text={LONG_BIO} />
          </div>

          <h3 className="sk-h3">Photos</h3>
          <ul className="sk-photos" role="list">
            {PRESS_PHOTOS.map((p) => (
              <li key={p.src} className="sk-photo">
                <img src={p.src} alt={p.alt} width={p.width} height={p.height} loading="lazy" decoding="async" />
                <a href={p.src} download={p.file} className="sk-btn">
                  <Download className="w-4 h-4" aria-hidden="true" />
                  {p.label}, {p.width} x {p.height} px
                </a>
              </li>
            ))}
          </ul>

          <div className="sk-row">
            <FileText className="w-6 h-6 shrink-0 text-[#7a5230]" aria-hidden="true" />
            <div className="sk-row-text">
              <h3 className="sk-h3 !mt-0 !mb-1">One-sheet</h3>
              <p className="sk-soft">My photo, short bio, signature talks and booking details on one printable page.</p>
            </div>
            <Link href="/speaking/one-sheet" className="sk-btn sk-btn-solid">
              Print the one-sheet <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>

          {/* TODO(rye): spoke-at logos and organizer quotes */}

          <div className="sk-row sk-dates">
            <CalendarDays className="w-6 h-6 shrink-0 text-[#2f5236]" aria-hidden="true" />
            <div className="sk-row-text">
              <h3 className="sk-h3 !mt-0 !mb-1">Dates and availability</h3>
              <p className="sk-soft">Tell me your date and city and I'll tell you if I can be there.</p>
              <p className="sk-soft mt-1">
                Press and interviews: <a href="mailto:rieki@pm.me" className="underline">rieki@pm.me</a>
              </p>
            </div>
            <Link href={BOOKING_PATH} className="sk-btn sk-btn-solid">
              Book me to speak <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
