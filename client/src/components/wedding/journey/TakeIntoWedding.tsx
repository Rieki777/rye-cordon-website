/** @jsxRuntime automatic @jsxImportSource react */
/*
 * R-13, Rye's words: "Yes, add a "use it in my wedding" button". On a shared
 * design's page, a person with a wedding (or a couple already together) takes
 * the design into it.
 *
 * Which wedding: the ones this browser remembers (the designs opened here).
 * With one, it is named and the button takes the design there. With several,
 * the person picks one. With none, I say so: a wedding opened in another
 * browser has to be opened here once with its private link, or a new one can
 * begin and its empty design will offer this design.
 *
 * Before going, I look at the chosen design with this browser's own session.
 * An empty design opens on its design stage, where the starting page offers
 * this shared design exactly as a pasted library address does: the same ask
 * about the land, the same rule for land tied to the ground, the same run and
 * its notices. A design that already has things on its land is never laid
 * over (nor are any claims on it): I say how many things it has and leave it
 * as it is. Taking a design copies only its public land and plants, the same
 * copy the library shows; nothing is published and the wedding stays private.
 */

import { useEffect, useRef, useState } from "react";
import { Button, ButtonRow } from "@/components/wedding/kit";
import { call } from "@/components/wedding/api";
import type { PublicDesign } from "@shared/wedding/commons";
import { deviceDesigns, type DeviceDesign } from "./linkMemory";
import { PENDING_TAKE, bareKey, pendingTake, takeChoices, takeHref, takeLabel, takeVerdict } from "./newBody";

export const TAKE_ANCHOR = "use-in-wedding";

type Said = { state: "idle" } | { state: "looking" } | { state: "signed-out"; d: DeviceDesign } | { state: "has-things"; d: DeviceDesign; things: number } | { state: "failed" } | { state: "none" } | { state: "bare"; d: DeviceDesign };

const KIND_WORDS: Record<DeviceDesign["kind"], string> = { wedding: "a wedding", together: "a Space of Love", land: "a land design" };

/** Leave the page for `href` (a whole load: the design opens fresh in its own shell). */
const go = (href: string) => window.location.assign(href);

/** Whether this browser holds the "Start with bare land" choice for a design: its starting page is then put away. */
const choseBare = (planId: string) => {
  try {
    return window.localStorage.getItem(bareKey(planId)) === "1";
  } catch {
    return false;
  }
};

export default function TakeIntoWedding({ design }: { design: PublicDesign }) {
  // read after the first paint, so a page drawn on the server (or in a test) never differs from the browser's first draw
  const [list, setList] = useState<DeviceDesign[] | null>(null);
  const [picked, setPicked] = useState<string>("");
  const [said, setSaid] = useState<Said>({ state: "idle" });
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => setList(deviceDesigns()), []);
  // the library's link lands here: bring this part into view once it is drawn
  useEffect(() => {
    if (list && window.location.hash === `#${TAKE_ANCHOR}`) {
      head.current?.scrollIntoView?.({ block: "start" });
      head.current?.focus({ preventScroll: true });
    }
  }, [list]);

  const choice = takeChoices(list ?? []);
  const chosen = choice.state === "one" ? choice.design : choice.state === "many" ? (choice.designs.find((d) => d.id === picked) ?? null) : null;
  // a couple already together never reads the word wedding: the heading follows what this browser holds
  const kinds = new Set((choice.state === "one" ? [choice.design] : choice.state === "many" ? choice.designs : []).map((d) => d.kind));
  const heading = kinds.size === 1 && kinds.has("together") ? "In your Space of Love" : "In a wedding of yours";
  const label = chosen ? takeLabel(chosen.kind) : choice.state === "many" ? "Use it in the one I choose" : takeLabel("wedding");

  const take = async () => {
    if (choice.state === "none") return setSaid({ state: "none" });
    if (!chosen) return;
    setSaid({ state: "looking" });
    // the chosen design's own view, read with this browser's own session for it (the same call its pages make)
    const r = await call<{ plan: { items: unknown[] } }>("GET", "/me", chosen.sid, undefined, { timeoutMs: 15_000 });
    if (!r.ok) return setSaid(r.status === 401 || r.status === 403 || r.status === 404 || r.error === "closed" ? { state: "signed-out", d: chosen } : { state: "failed" });
    const v = takeVerdict(r.data);
    if (!v.empty) return setSaid({ state: "has-things", d: chosen, things: v.things });
    // an empty design that chose bare land shows no starting page, so it could not offer this design: say what happens
    if (choseBare(chosen.id)) return setSaid({ state: "bare", d: chosen });
    go(takeHref(chosen.sid, design.id));
  };
  /** Bare land with nothing on it: its starting page comes back, with this design ready to begin from. */
  const goBare = (d: DeviceDesign) => {
    try {
      window.localStorage.removeItem(bareKey(d.id));
    } catch {
      /* storage can be blocked: then it was never remembered either */
    }
    go(takeHref(d.sid, design.id));
  };
  const beginNew = () => {
    try {
      window.sessionStorage.setItem(PENDING_TAKE, pendingTake(design.id, Date.now()));
    } catch {
      /* storage can be blocked: the new wedding then simply does not offer it */
    }
    go("/w/new");
  };

  return (
    <div className="mt-6 flex flex-col gap-3" data-take-into-wedding>
      <h3 id={TAKE_ANCHOR} ref={head} tabIndex={-1} className="m-0 text-[1.15rem] font-semibold outline-offset-4">
        {heading}
      </h3>
      <p className="wr-hint m-0">
        The land and the plants of {design.title} go onto your own design as a copy, private like the rest of it. A design that already has things on its land is left as it is.
      </p>
      {choice.state === "one" ? (
        <p className="m-0" data-take-one>
          In this browser: {choice.design.title}, {KIND_WORDS[choice.design.kind]}.
        </p>
      ) : choice.state === "many" ? (
        <fieldset className="m-0 flex flex-col gap-1 border-0 p-0" data-take-many>
          <legend className="mb-1 font-medium">Which one?</legend>
          {choice.designs.map((d) => (
            <label key={d.id} className="flex min-h-[44px] items-center gap-2">
              <input type="radio" name="take-into" value={d.id} checked={picked === d.id} onChange={() => setPicked(d.id)} className="h-5 w-5" />
              <span>
                {d.title}, {KIND_WORDS[d.kind]}
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}
      <ButtonRow>
        <Button size="large" variant="outline" disabled={said.state === "looking" || (choice.state === "many" && !chosen)} onClick={() => void take()}>
          {label}
        </Button>
      </ButtonRow>
      {/* the live region holds only the words; the ways on sit beside it */}
      <div role="status" data-take-said>
        {said.state === "looking" ? (
          <p className="wr-hint m-0">Looking at your design.</p>
        ) : said.state === "none" ? (
          <p className="m-0">
            I do not see a wedding of yours in this browser. If you have one, open it here once with its private link, then come back to this page. Or begin a new one: its empty design will offer {design.title} to begin from.
          </p>
        ) : said.state === "signed-out" ? (
          <p className="m-0">This browser is no longer signed in to {said.d.title}. Open it with its private link, then come back to this page.</p>
        ) : said.state === "bare" ? (
          <p className="m-0" data-take-bare>
            {said.d.title} began as bare land and has nothing on it yet. Its starting page comes back, with {design.title} ready to begin from. If you would rather keep it bare, choose Start with bare land there again.
          </p>
        ) : said.state === "has-things" ? (
          <p className="m-0" data-take-has-things>
            {said.d.title} already has {said.things} {said.things === 1 ? "thing" : "things"} on its land. I lay a shared design only onto an empty design, so I leave yours as it is and nothing of it changes. You can open the two side by side and place what you like from this one by hand, or start a new design from it above.
          </p>
        ) : said.state === "failed" ? (
          <p className="m-0">I could not reach your design just now. Please try again in a moment.</p>
        ) : null}
      </div>
      {said.state === "none" ? (
        <ButtonRow>
          <Button onClick={beginNew}>Begin a new one from it</Button>
        </ButtonRow>
      ) : said.state === "signed-out" ? (
        <ButtonRow>
          <Button href={`/w#${said.d.key}`} target="_self">
            Open {said.d.title}
          </Button>
        </ButtonRow>
      ) : said.state === "bare" ? (
        <ButtonRow>
          <Button onClick={() => goBare(said.d)}>Go to {said.d.title}</Button>
        </ButtonRow>
      ) : null}
    </div>
  );
}
