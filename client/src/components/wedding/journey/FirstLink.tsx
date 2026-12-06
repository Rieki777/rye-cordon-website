/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The private link, shown once on the first screen of a new design, so a
 * person who begins on a phone and gives no email still has a way back:
 * "This is your private link. Keep it like a house key", with Copy, the
 * phone's share sheet (to send it to oneself), an optional email right
 * there, and one way to close it: "Done, it is kept".
 *
 * It shows to a partner whose design is new (made in the last week) and who
 * has not been shown their link in this browser: a land design opens straight
 * on the land, and a beloved who joined through the invitation was never
 * shown their own link. A wedding's first partner saw both links on the
 * screen after Begin, so New.tsx marks theirs as kept.
 *
 * RememberHere keeps "Your designs on this device" up to date for partners:
 * the title, the page address and when it was last opened, and the private
 * link the first time it is seen (OnThisDevice.tsx lists them).
 */

import { useEffect, useState, type FormEvent } from "react";
import { Button, ButtonRow, Card, Field } from "@/components/wedding/kit";
import { linkFor, useWedding } from "@/components/wedding/store";
import { designTitle } from "@shared/wedding/terms";
import { LinkBox } from "./parts";
import { deviceDesign, deviceKind, rememberDesign, touchDesign } from "./linkMemory";

/** a design this young still gets the card, until its link is kept */
export const FIRST_LINK_DAYS = 7;

export const FIRST_LINK = {
  title: "This is your private link",
  lead: "Keep it like a house key. Anyone who has it can open this design as you, and it is the only way back in unless you give an email.",
  send: "Send it to yourself: Share opens the ways this phone or computer can send it, so you can mail it to yourself or keep it in your notes. Or copy it somewhere safe.",
  /** where the browser has no share list, only Copy shows */
  sendCopy: "Copy it, and keep it somewhere safe: mail it to yourself, or keep it in your notes.",
  /** the box's own label, under the card's title */
  box: "Link",
  device: "This browser will also remember it, under Your designs in this browser on the Space of Love page, until you forget it there.",
  emailLabel: "Your email, if you like",
  emailHint: "So I can send you a new way in if this link is ever lost. Only you ever see it.",
  emailSave: "Save this email",
  emailSaved: "Saved. If this link is lost, ask for a sign-in link with this email.",
  kept: "Done, it is kept",
  shareText: "My private link to my Space of Love design. Keep it safe.",
} as const;

const sidOf = (base: string) => base.split("/")[2] ?? "";

/** Is this design young enough for the card? */
export const isNewDesign = (createdAt: string, now = Date.now()) => {
  const t = Date.parse(createdAt);
  return Number.isFinite(t) && now - t < FIRST_LINK_DAYS * 86400000;
};

/** Keep this design's record on this device fresh, for a partner. Draws nothing. */
export function RememberHere() {
  const { view, base, sample, links } = useWedding();
  const partner = view.role === "partner" && !!view.seat;
  const id = view.plan.id;
  const seat = view.seat ?? "a";
  const sid = sidOf(base);
  const title = designTitle(view.plan);
  const kind = deviceKind(view.plan);
  useEffect(() => {
    if (sample || !partner || !sid) return;
    const now = new Date().toISOString();
    if (touchDesign(id, seat, { sid, title, kind, lastOpened: now })) return;
    // first time in this browser: the link comes from the server once
    let alive = true;
    void links().then((l) => {
      if (alive && l?.me) rememberDesign({ id, seat, sid, title, kind, lastOpened: now, key: l.me });
    });
    return () => {
      alive = false;
    };
  }, [sample, partner, id, seat, sid, title, kind, links]);
  return null;
}

/** The one-time card with the private link. */
export function FirstLinkCard() {
  const { view, act, busy, sample, links, base } = useWedding();
  const plan = view.plan;
  const seat = view.seat ?? "a";
  const partner = view.role === "partner" && !!view.seat;
  const [kept, setKept] = useState<boolean | null>(null);
  const [key, setKey] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [saved, setSaved] = useState(false);

  const due = partner && !sample && isNewDesign(plan.createdAt);
  useEffect(() => {
    if (!due) return;
    setKept(!!deviceDesign(plan.id, seat)?.kept);
  }, [due, plan.id, seat]);
  useEffect(() => {
    if (!due || kept !== false) return;
    let alive = true;
    void links().then((l) => {
      if (alive && l?.me) setKey(l.me);
    });
    return () => {
      alive = false;
    };
  }, [due, kept, links]);

  if (!due || kept !== false || !key) return null;

  const keep = () => {
    // the record may not be written yet on a very quick tap: write it whole
    rememberDesign({ id: plan.id, seat, sid: sidOf(base), title: designTitle(plan), kind: deviceKind(plan), lastOpened: new Date().toISOString(), key, kept: true });
    setKept(true);
    // the card goes: focus moves to the page's own heading, never the page body
    window.setTimeout(() => {
      const h = document.querySelector<HTMLElement>(".wr-shell h1");
      if (!h) return;
      if (!h.hasAttribute("tabindex")) h.setAttribute("tabindex", "-1");
      h.focus();
    }, 0);
  };
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const saveEmail = async (e: FormEvent) => {
    e.preventDefault();
    const v = email.trim();
    if (!v) return;
    if (await act({ step: "email.set", email: v })) setSaved(true);
  };
  const hasEmail = !!view.couple?.email;

  // the card stands above the stage's own h1, so its title is not a heading: the section is a named region instead
  return (
    <div className="wr-noprint wr-shell-col mx-auto w-full max-w-[44rem] px-4 pt-2 lg:max-w-[72rem]" data-first-link>
      <Card tone="gold" as="section" aria-labelledby="first-link-h" className="max-w-[44rem]">
        <p id="first-link-h" className="m-0 text-[1.3rem] font-medium">
          {FIRST_LINK.title}
        </p>
        <p className="m-0 mt-1">{FIRST_LINK.lead}</p>
        <LinkBox title={FIRST_LINK.box} note={canShare ? FIRST_LINK.send : FIRST_LINK.sendCopy} url={linkFor(key)} shareText={FIRST_LINK.shareText} />
        <p className="wr-hint mt-2">{FIRST_LINK.device}</p>
        {!hasEmail || saved ? (
          <form onSubmit={(e) => void saveEmail(e)} className="mt-3" noValidate>
            {saved ? (
              <p className="m-0" role="status">
                {FIRST_LINK.emailSaved}
              </p>
            ) : (
              <>
                <Field label={FIRST_LINK.emailLabel} hint={FIRST_LINK.emailHint} type="email" autoComplete="email" inputMode="email" maxLength={320} value={email} onChange={(e) => setEmail(e.target.value)} />
                <ButtonRow className="mt-2">
                  <Button type="submit" variant="outline" disabled={busy || !email.trim()}>
                    {FIRST_LINK.emailSave}
                  </Button>
                </ButtonRow>
              </>
            )}
          </form>
        ) : null}
        <ButtonRow className="mt-4">
          <Button onClick={keep}>{FIRST_LINK.kept}</Button>
        </ButtonRow>
      </Card>
    </div>
  );
}
