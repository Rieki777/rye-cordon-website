/** @jsxRuntime automatic @jsxImportSource react */
/*
 * "Your designs on this device": the designs a partner has opened in this
 * browser, each with Open and an obvious "Forget on this device". Shown on
 * /space and on the pages a person lands on when they have lost their way in
 * ("Open your private link", "This page has closed"); never inside a design,
 * and never to someone asked in (their browser keeps no design here, only
 * which role a link opened for). It says plainly that the list lives only in
 * this browser, and that anyone who uses this browser can open what is on it.
 * Storage can be blocked; then the list is simply not there.
 */

import { useLayoutEffect, useState } from "react";
import { Button, ButtonRow } from "@/components/wedding/kit";
import { deviceDesigns, forgetDesign, signOutHere, type DeviceDesign, type DeviceKind } from "./linkMemory";

export const DEVICE_COPY = {
  title: "Your designs in this browser",
  lead: "This browser remembers the designs you opened in it, so you can find your way back without your link.",
  warn: "The list lives only in this browser. Anyone who uses this browser can open these designs, so on a shared or family computer, forget yours when you are done.",
  open: "Open",
  forget: "Forget in this browser",
  // lane SEC3: forgetting also ends this browser's session, so its history no longer opens the design
  forgot: "Forgotten in this browser, and it is signed out of it, so going back in its history no longer opens it. The design itself is untouched: its private link still opens it.",
  forgetting: "Forgetting it in this browser.",
  forgotOffline: "Forgotten in this browser. I could not reach the server to sign this browser out of it, so going back in this browser's history may still open it: try again when you are online, or clear this site's data.",
  forgetAll: "Forget them all in this browser",
  kind: { land: "A land design", wedding: "A wedding", together: "A Space of Love" } satisfies Record<DeviceKind, string>,
  opened: "Last opened",
} as const;

const dayWords = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }) : "";
};

/** The list, or nothing when this browser remembers no design. `headingLevel` fits it under the page's own headings. */
export function OnThisDevice({ className, level = 2 }: { className?: string; level?: 2 | 3 }) {
  // read before the first paint, so the list is there at once and pushes nothing down; a page drawn on the server (or in a test) has no list
  const [list, setList] = useState<DeviceDesign[] | null>(null);
  const [said, setSaid] = useState("");
  useLayoutEffect(() => setList(deviceDesigns()), []);

  const forget = async (d: DeviceDesign | "all") => {
    const gone = d === "all" ? (list ?? []) : [d];
    for (const x of gone) forgetDesign(x.id, x.seat);
    setList(deviceDesigns());
    setSaid(DEVICE_COPY.forgetting);
    // the forgotten row is gone: focus moves to the list's own heading, never the page body
    window.setTimeout(() => document.getElementById("on-this-device")?.focus(), 0);
    const ok = await signOutHere(gone.map((x) => x.sid));
    setSaid(ok ? DEVICE_COPY.forgot : DEVICE_COPY.forgotOffline);
  };

  if (!list || (!list.length && !said)) return null;
  const H = level === 2 ? "h2" : "h3";
  return (
    <section aria-labelledby="on-this-device" className={`rounded-2xl border border-[var(--wr-line)] bg-[var(--wr-card)] p-4 ${className ?? ""}`} data-on-this-device>
      <H id="on-this-device" tabIndex={-1} className="m-0 text-[1.3rem] font-medium outline-offset-4">
        {DEVICE_COPY.title}
      </H>
      {list.length ? (
        <>
          <p className="mt-1 text-[1rem] text-[var(--wr-soft)]">{DEVICE_COPY.lead}</p>
          <p className="wr-hint mt-1" data-device-warn>
            {DEVICE_COPY.warn}
          </p>
          <ul className="m-0 mt-3 flex list-none flex-col gap-3 p-0">
            {list.map((d) => (
              <li key={`${d.id}-${d.seat}`} className="rounded-2xl border border-[var(--wr-line)] p-3" data-device-design={d.id}>
                <p className="m-0 text-[1.1rem] font-semibold leading-snug">{d.title}</p>
                <p className="m-0 mt-1 text-[0.95rem] text-[var(--wr-soft)]">
                  {DEVICE_COPY.kind[d.kind]}
                  {dayWords(d.lastOpened) ? `. ${DEVICE_COPY.opened} ${dayWords(d.lastOpened)}` : ""}
                </p>
                <ButtonRow className="mt-2">
                  {/* a whole page load, so the link opens fresh even from the page that reads links */}
                  <Button href={`/w#${d.key}`} target="_self" aria-label={`${DEVICE_COPY.open} ${d.title}`}>
                    {DEVICE_COPY.open}
                  </Button>
                  <Button variant="outline" onClick={() => forget(d)} aria-label={`${DEVICE_COPY.forget}: ${d.title}`}>
                    {DEVICE_COPY.forget}
                  </Button>
                </ButtonRow>
              </li>
            ))}
          </ul>
          {list.length > 1 ? (
            <ButtonRow className="mt-3">
              <Button variant="quiet" onClick={() => forget("all")}>
                {DEVICE_COPY.forgetAll}
              </Button>
            </ButtonRow>
          ) : null}
        </>
      ) : null}
      <p className="wr-hint m-0 mt-2" role="status" aria-live="polite">
        {said}
      </p>
    </section>
  );
}
