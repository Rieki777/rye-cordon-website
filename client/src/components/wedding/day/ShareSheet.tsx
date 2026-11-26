/** @jsxRuntime automatic @jsxImportSource react */
/*
 * lane LOC. "Share locations", for the people putting the day on: every
 * household and every guest who has chosen something, each with how many
 * things, a way to send their own page (the phone's own share sheet where
 * there is one, a copy button always, and an email only to someone who gave
 * one), and a mark once it has been sent from this phone. A household's page
 * is its own link; an open-link guest's page is the open link on their own
 * phone, so that link is offered once for all of them.
 *
 * Under them, the choice to let people see their own dot on the map, which
 * keeps exactly where the land is with the design. Off until it is chosen.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Check, Notice, Sheet } from "@/components/wedding/kit";
import { copyText } from "@/components/wedding/circle/ui";
import { useStage } from "@/components/wedding/nav";
import { useWedding } from "@/components/wedding/store";
import { readFit } from "@/components/wedding/plan/WalkTool";
import { KEEP_FIT, SHARE_LOC } from "@shared/wedding/dayWords";
import { fitOfLand, fitQuality, fitToKeep, type Fit } from "@shared/wedding/walk";
import { onePerPerson, openLinkMessage, pageLink, shareMessage } from "@shared/wedding/whereGo";
import type { ClaimView, Household, Links } from "@shared/wedding/types";

/* ---------------- who has chosen what ---------------- */

export interface Person {
  key: string;
  kind: "household" | "guest" | "byHand";
  name: string;
  /** how many different things */
  things: number;
  email?: string;
  householdId?: string;
}

/** Everyone who has chosen something, one entry each: households, open-link guests, and people entered by hand. */
export function peopleWhoChose(households: Household[], claims: ClaimView[]): Person[] {
  const live = claims.filter((c) => !c.pending);
  // a household is one person whoever in it chose; anyone else is one person by the partners' `who` key
  const lines = onePerPerson(live, (c) => (c.householdId ? `h:${c.householdId}` : (c.who ?? `c:${c.id}`)));
  return lines
    .map((line): Person => {
      const c = line.claims[0];
      const hh = c.householdId ? households.find((h) => h.id === c.householdId) : undefined;
      const email = line.claims.find((x) => x.email)?.email;
      return {
        key: line.key,
        kind: hh ? "household" : c.byCouple ? "byHand" : "guest",
        name: hh ? hh.name : (line.name ?? "Someone"),
        things: new Set(line.claims.map((x) => x.itemId)).size,
        ...(email ? { email } : {}),
        ...(hh ? { householdId: hh.id } : {}),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/* ---------------- what was sent from this phone ---------------- */

const sentKey = (planId: string) => `wr-sent-pages-${planId}`;
function readSent(planId: string): Record<string, string> {
  try {
    const v = JSON.parse(window.localStorage.getItem(sentKey(planId)) ?? "{}");
    return v && typeof v === "object" ? (v as Record<string, string>) : {};
  } catch {
    return {};
  }
}
function writeSent(planId: string, all: Record<string, string>) {
  try {
    window.localStorage.setItem(sentKey(planId), JSON.stringify(all));
  } catch {
    /* not kept, and that is fine */
  }
}

/* ---------------- the sheet ---------------- */

export default function ShareSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { view, links, sample } = useWedding();
  const plan = view.plan;
  const people = useMemo(() => peopleWhoChose(view.circle.households, view.circle.claims), [view.circle.households, view.circle.claims]);
  const [keys, setKeys] = useState<Links | null>(null);
  const [sent, setSent] = useState<Record<string, string>>({});
  const [said, setSaid] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setSent(readSent(plan.id));
    let live = true;
    void links().then((l) => {
      if (live) setKeys(l);
    });
    return () => {
      live = false;
    };
  }, [open, links, plan.id]);

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const urlFor = (p: Person): string | null => {
    if (p.kind === "household" && p.householdId) {
      const k = keys?.households[p.householdId] ?? (sample ? "sample-household-link" : undefined);
      return k ? pageLink(origin, k) : null;
    }
    if (p.kind === "guest") {
      const k = keys?.guest ?? (sample ? "sample-guest-link" : undefined);
      return k ? pageLink(origin, k) : null;
    }
    return null;
  };
  const guestUrl = keys?.guest ? pageLink(origin, keys.guest) : sample ? pageLink(origin, "sample-guest-link") : null;

  // a copy is marked "c:<time>", so the mark can say "Copied", never "Sent", for something that was only copied
  const mark = useCallback(
    (key: string, how: "sent" | "copied" = "sent") => {
      const all = { ...readSent(plan.id), [key]: `${how === "copied" ? "c:" : ""}${new Date().toISOString()}` };
      writeSent(plan.id, all);
      setSent(all);
    },
    [plan.id],
  );
  const say = (key: string, text: string) => setSaid((s) => ({ ...s, [key]: text }));

  const share = async (key: string, url: string, name?: string, message?: string) => {
    const text = message ?? shareMessage(plan, url, name);
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: SHARE_LOC.subject, text });
        mark(key);
        return;
      } catch (e) {
        // closed without sharing: nothing is marked
        if ((e as { name?: string })?.name === "AbortError") return;
      }
    }
    const ok = await copyText(text);
    say(key, ok ? SHARE_LOC.copied : SHARE_LOC.copyFailed);
    if (ok) mark(key, "copied");
  };
  const copy = async (key: string, url: string, name?: string, message?: string) => {
    const ok = await copyText(message ?? shareMessage(plan, url, name));
    say(key, ok ? SHARE_LOC.copied : SHARE_LOC.copyFailed);
    if (ok) mark(key, "copied");
  };
  const land = plan.kind === "land";
  const mailHref = (email: string, url: string, name?: string) => `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(SHARE_LOC.subject)}&body=${encodeURIComponent(shareMessage(plan, url, name))}`;

  const groups: { kind: Person["kind"]; title: string }[] = [
    { kind: "household", title: SHARE_LOC.households },
    { kind: "guest", title: land ? SHARE_LOC.guestsLand : SHARE_LOC.guests },
    { kind: "byHand", title: SHARE_LOC.byHand },
  ];

  return (
    <Sheet open={open} onClose={onClose} title={SHARE_LOC.title}>
      <div data-share-locations>
        <p className="m-0">{SHARE_LOC.lead}</p>
        {!people.length ? <p className="m-0 mt-4 text-[var(--wr-soft)]">{SHARE_LOC.none}</p> : null}
        {groups.map((g) => {
          const list = people.filter((p) => p.kind === g.kind);
          if (!list.length) return null;
          return (
            <section key={g.kind} className="mt-6" aria-labelledby={`sl-${g.kind}`}>
              <h3 id={`sl-${g.kind}`} className="m-0 text-[1.2rem] font-medium">
                {g.title}
              </h3>
              {g.kind === "guest" ? (
                guestUrl ? (
                  <div className="mt-2 rounded-xl border-[1.5px] border-[var(--wr-line)] bg-[#FFFDF6] p-3" data-open-link>
                    <p className="m-0 text-[0.95rem]">{land ? SHARE_LOC.guestLinkLeadLand : SHARE_LOC.guestLinkLead}</p>
                    <div className="wr-btnrow !mt-2">
                      <Button variant="outline" onClick={() => void share("guest-link", guestUrl, undefined, openLinkMessage(plan, guestUrl))}>
                        {SHARE_LOC.sendAll}
                      </Button>
                      <Button variant="quiet" onClick={() => void copy("guest-link", guestUrl, undefined, openLinkMessage(plan, guestUrl))}>
                        {SHARE_LOC.copyAll}
                      </Button>
                    </div>
                    <Status said={said["guest-link"]} sent={sent["guest-link"]} />
                  </div>
                ) : (
                  <p className="m-0 mt-2 text-[0.95rem] text-[var(--wr-soft)]">{keys ? (land ? SHARE_LOC.noGuestLinkLand : SHARE_LOC.noGuestLink) : ""}</p>
                )
              ) : g.kind === "byHand" ? (
                <p className="m-0 mt-1 text-[0.95rem] text-[var(--wr-soft)]">{SHARE_LOC.byHandLead}</p>
              ) : null}
              <ul className="m-0 mt-2 flex list-none flex-col gap-3 p-0">
                {list.map((p) => {
                  // an open-link guest has no page of their own to send: the group's one action is the open link
                  const url = p.kind === "guest" ? null : urlFor(p);
                  return (
                    <li key={p.key} className="rounded-xl border-[1.5px] border-[var(--wr-line)] bg-white p-3" data-person={p.kind}>
                      <p className="m-0 font-medium">
                        {p.name} <span className="font-normal text-[var(--wr-soft)]">· {SHARE_LOC.things(p.things)}</span>
                      </p>
                      {url ? (
                        <div className="wr-btnrow !mt-2">
                          <Button variant="outline" onClick={() => void share(p.key, url, p.kind === "household" ? undefined : p.name)}>
                            {SHARE_LOC.send}
                          </Button>
                          <Button variant="quiet" onClick={() => void copy(p.key, url, p.kind === "household" ? undefined : p.name)}>
                            {SHARE_LOC.copy}
                          </Button>
                          {p.email ? (
                            <Button variant="quiet" href={mailHref(p.email, url, p.kind === "household" ? undefined : p.name)} onClick={() => mark(p.key)}>
                              {SHARE_LOC.mail}
                            </Button>
                          ) : null}
                        </div>
                      ) : null}
                      {p.kind === "guest" ? null : <Status said={said[p.key]} sent={sent[p.key]} />}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
        <KeepFit />
      </div>
    </Sheet>
  );
}

function Status({ said, sent }: { said?: string; sent?: string }) {
  // the live region is always there, but takes no room until it has something to say
  return (
    <p className={`wr-hint m-0 ${said || sent ? "mt-2" : ""}`} role="status">
      {said ? `${said} ` : ""}
      {sent ? (
        <span data-sent>
          <span aria-hidden>✓ </span>
          {sent.startsWith("c:") ? SHARE_LOC.copiedHere : SHARE_LOC.sent}
        </span>
      ) : null}
    </p>
  );
}

/* ---------------- the choice to keep where the land is ---------------- */

export function KeepFit() {
  const { view, act, busy } = useWedding();
  const { href } = useStage();
  const land = view.plan.land;
  const kept = useMemo(() => fitOfLand(land.fit), [land.fit]);
  const [want, setWant] = useState(false);
  const [local, setLocal] = useState<Fit | null>(null);
  const [said, setSaid] = useState("");
  // the switch moves at once when it is turned off; it comes back on only if the step fails
  const [removing, setRemoving] = useState(false);
  useEffect(() => {
    setLocal(readFit(view.plan.id));
  }, [view.plan.id, want]);
  const on = !!kept;
  const q = kept ? fitQuality(kept, land) : local ? fitQuality(local, land) : null;
  return (
    <section className="mt-8 rounded-2xl border-[1.5px] border-[#B9A77F] bg-[#FFFDF6] px-4 py-3" aria-labelledby="keep-fit-h" data-keep-fit>
      <h3 id="keep-fit-h" className="m-0 text-[1.2rem] font-medium">
        {KEEP_FIT.title}
      </h3>
      <p className="m-0 mt-1 text-[0.98rem]">{KEEP_FIT.body}</p>
      <Check
        className="mt-2"
        role="switch"
        aria-checked={(on && !removing) || want}
        checked={(on && !removing) || want}
        disabled={busy}
        onChange={async (e) => {
          const next = e.currentTarget.checked;
          setSaid("");
          if (next) return setWant(true);
          setWant(false);
          if (on) {
            setRemoving(true);
            const r = await act({ step: "land.fit", fit: null });
            setRemoving(false);
            if (r) setSaid(KEEP_FIT.removed);
          }
        }}
        label={on ? KEEP_FIT.on : KEEP_FIT.offLabel}
      />
      {on && q ? (
        <Notice tone={q.warn ? "care" : "good"} title={false} className="mt-2">
          {q.words}
        </Notice>
      ) : null}
      {!on && want ? (
        local ? (
          <div className="mt-2">
            <p className="m-0">{KEEP_FIT.keepLead}</p>
            {q ? (
              <Notice tone={q.warn ? "care" : "good"} title={false} className="mt-2">
                {q.words}
              </Notice>
            ) : null}
            <div className="wr-btnrow">
              <Button
                disabled={busy}
                onClick={async () => {
                  const r = await act({ step: "land.fit", fit: fitToKeep(local) });
                  if (r) {
                    setWant(false);
                    setSaid(KEEP_FIT.kept);
                  }
                }}
              >
                {KEEP_FIT.keepThis}
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-2">
            <p className="m-0">{KEEP_FIT.needWalk}</p>
            <div className="wr-btnrow">
              <Button variant="outline" href={href("design")}>
                {KEEP_FIT.openWalk}
              </Button>
            </div>
          </div>
        )
      ) : null}
      {said ? (
        <p className="wr-hint m-0 mt-2" role="status">
          {said}
        </p>
      ) : null}
    </section>
  );
}
