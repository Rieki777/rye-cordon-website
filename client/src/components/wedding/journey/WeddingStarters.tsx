/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The starters, offered to a wedding and to a couple already together on
 * their empty design, the same ones a land design is offered on its first
 * page: one tree in a pot, a small yard, a quarter acre, a full hectare. Bare
 * land is the card beside this one, which keeps the land as it is.
 *
 * A starter brings its own size and shape of land and lays its things out for
 * the land's own climate. In a wedding its plants and places are gifts guests
 * can bring, the way the books' layout gives them. A land that is still the
 * soft hectare every design begins with simply becomes the starter's; a land
 * the couple has made their own (a line, a size, a picture) is kept unless
 * they say to use the starter's.
 *
 * A design someone shared in the library can be the beginning too: its address
 * is pasted here, and its land and plants are laid onto this design as a copy.
 * Nothing in a shared design says who brings what, so its things begin closed
 * to guests; the registry opens them, one by one or the first planting at once.
 */

import { useState } from "react";
import { Button, Card, Field, Notice } from "@/components/wedding/kit";
import { COMMONS_ID, type PublicDesign } from "@shared/wedding/commons";
import type { Step } from "@shared/wedding/steps";
import { getDesign } from "@/pages/wedding/commonsApi";
import { TROUBLE, useWedding } from "@/components/wedding/store";
import { STARTERS, type Starter } from "@shared/wedding/starters";
import { kindOf } from "@/components/wedding/plan/helpers";
import { fromSteps, landAsBegun, starterSteps } from "./newBody";
import StarterPicture from "./StarterPicture";

const CLIMATE_SAYS: Record<string, string> = { cold: "cold", temperate: "temperate", mediterranean: "Mediterranean", subtropical: "subtropical", tropical: "tropical", arid: "dry" };
/** The twelve characters of a shared design, from its address in the library or on their own. */
export function sharedIdFrom(text: string): string | null {
  const m = text.trim().match(/([A-Za-z0-9_-]{12})\/?(?:[?#].*)?$/);
  return m && COMMONS_ID.test(m[1]) ? m[1] : null;
}

type Found = { state: "idle" } | { state: "looking" } | { state: "gone" } | { state: "ok"; design: PublicDesign };
type Choice = { name: string; says: string; steps: () => Step[] };

/** Said truthfully: the smallest map is five meters across, so a pot gets a small corner of it. */
const POT_SIZE = "A small corner, on the smallest map I draw";

export default function WeddingStarters() {
  const { view, act, error } = useWedding();
  const plan = view.plan;
  const kind = kindOf(plan);
  const [asking, setAsking] = useState<Choice | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [addr, setAddr] = useState("");
  const [found, setFound] = useState<Found>({ state: "idle" });
  const own = !landAsBegun(plan.land, plan.id);
  const list = STARTERS.filter((s) => s.id !== "bare");

  const run = async (c: Choice) => {
    setAsking(null);
    setBusy(true);
    setFailed(false);
    for (const step of c.steps()) {
      const r = await act(step);
      if (!r) {
        setFailed(true);
        setBusy(false);
        return;
      }
    }
    setBusy(false);
  };
  const choose = (c: Choice) => {
    if (busy) return;
    if (own) setAsking(c);
    else void run(c);
  };
  const starter = (st: Starter): Choice => ({
    name: st.name,
    says: `${st.name} brings its own land, ${st.id === "pot" ? "the smallest map I draw" : st.size.toLowerCase()}.`,
    steps: () => starterSteps(st, plan.land.climate, { kind, base: plan.land }),
  });
  const shared = (d: PublicDesign): Choice => ({
    name: d.title,
    says: `${d.title} brings its own land.`,
    steps: () => fromSteps(d, plan.land),
  });
  const look = async () => {
    const id = sharedIdFrom(addr);
    if (!id) {
      setFound({ state: "gone" });
      return;
    }
    setFound({ state: "looking" });
    const r = await getDesign(id);
    setFound(r.ok ? { state: "ok", design: r.data } : { state: "gone" });
  };

  return (
    <Card as="section" aria-labelledby="start-starters" className="flex flex-col gap-3 md:col-span-2" data-wedding-starters>
      <h2 id="start-starters" className="m-0 text-xl font-medium">
        Or begin with a starter
      </h2>
      <p className="m-0 text-[var(--wr-soft)]">
        The same starters a land design begins with. Each brings its own size and shape of land, laid out for your {CLIMATE_SAYS[plan.land.climate] ?? plan.land.climate} climate. Its plants and places are gifts your guests can bring. Move anything.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {list.map((st) => (
          <button
            key={st.id}
            type="button"
            disabled={busy}
            onClick={() => choose(starter(st))}
            aria-label={`Begin with ${st.name}`}
            className={`wr-card flex min-h-[44px] flex-col gap-1 text-left ${asking?.name === st.name ? "wr-card-selected" : ""}`}
            style={{ padding: "0.9rem 1rem" }}
          >
            <span className="flex items-start gap-3">
              <span>
                <span className="block text-[1.1rem] font-semibold leading-snug">{st.name}</span>
                <span className="block text-[0.95rem] text-[var(--wr-soft)]">{st.id === "pot" ? POT_SIZE : st.size}</span>
              </span>
              <span className="ml-auto flex h-[46px] w-[56px] flex-none items-center justify-center">
                <StarterPicture st={st} />
              </span>
            </span>
            <span className="block text-[1rem] leading-snug">{st.line}</span>
          </button>
        ))}
      </div>
      <details className="rounded-xl border border-[var(--wr-line)] p-3" data-wedding-from-shared>
        <summary className="flex min-h-[44px] cursor-pointer items-center font-medium">Or begin from a design someone shared</summary>
        <p className="m-0 mt-1 text-[15px] text-[var(--wr-soft)]">
          Find one you love in the{" "}
          <a href="/space/library" target="_blank" rel="noopener" className="underline">
            library
          </a>
          , copy its address and put it here. You get its land and its plants as a copy of your own. They begin closed to guests: open any of them in its registry tab, or the whole first planting at once in the registry.
        </p>
        <Field label="Its address in the library" value={addr} onChange={(e) => setAddr(e.target.value)} maxLength={300} autoComplete="off" inputMode="url" />
        <div className="wr-btnrow mt-2">
          <Button variant="outline" disabled={busy || found.state === "looking" || !addr.trim()} onClick={() => void look()}>
            Look for it
          </Button>
        </div>
        {found.state === "looking" ? (
          <p className="wr-hint m-0 mt-2" role="status">
            Looking for that shared design.
          </p>
        ) : found.state === "gone" ? (
          <p className="m-0 mt-2 text-[15px]" role="status">
            I could not find a shared design at that address. It may have been withdrawn, or the address may be a little off.
          </p>
        ) : found.state === "ok" ? (
          <div className="mt-2 flex flex-col gap-2" role="status">
            <p className="m-0">
              {found.design.title}, a design shared by {found.design.by ? found.design.by : "someone in the library"}.
            </p>
            <div>
              <Button disabled={busy} onClick={() => choose(shared(found.design))}>
                Begin from it
              </Button>
            </div>
          </div>
        ) : null}
      </details>
      {asking ? (
        <div data-starter-ask>
        <Notice tone="ask" title={false}>
          <p className="m-0">
            {asking.says} It takes the place of the size and the line your land has now. The place you found stays as it is.
          </p>
          <div className="wr-btnrow mt-2">
            <Button onClick={() => void run(asking)}>Use its land</Button>
            <Button variant="quiet" onClick={() => setAsking(null)}>
              Keep my land
            </Button>
          </div>
        </Notice>
        </div>
      ) : null}
      {busy ? (
        <p className="wr-hint m-0" role="status">
          Laying it out.
        </p>
      ) : null}
      {failed ? (
        <Notice tone="care" title={false}>
          {error ? `${TROUBLE[error]} ` : ""}I could not lay everything out just now. Nothing is lost. Please try again.
        </Notice>
      ) : null}
    </Card>
  );
}
