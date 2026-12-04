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
 * Land tied to the real ground (walked, or with a picture of it under the map)
 * keeps its size and line: a starter then lays only its things out on it, after
 * asking, and a shared design, whose land is someone else's, is not laid onto it.
 *
 * Laying out can take several calls. The run is kept here, outside the card, so
 * the design stays on this page until the last call has landed
 * (`useStarterRunHeld`): if one is refused part way, the person is told how far
 * it got and can finish, start again, or keep what is there.
 *
 * A design someone shared in the library can be the beginning too: its address
 * is pasted here, and its land and plants are laid onto this design as a copy.
 * Nothing in a shared design says who brings what, so its things begin closed
 * to guests; the registry opens them, one by one or the first planting at once.
 */

import { useState, useSyncExternalStore } from "react";
import { Button, Card, Field, Notice } from "@/components/wedding/kit";
import { COMMONS_ID, type PublicDesign } from "@shared/wedding/commons";
import type { Step } from "@shared/wedding/steps";
import { getDesign } from "@/pages/wedding/commonsApi";
import { TROUBLE, useWedding } from "@/components/wedding/store";
import { STARTERS, type Starter } from "@shared/wedding/starters";
import { kindOf } from "@/components/wedding/plan/helpers";
import { fromSteps, laidSoFar, landAsBegun, landTied, sendSteps, starterOnLandSteps, starterSteps } from "./newBody";
import StarterPicture from "./StarterPicture";

const CLIMATE_SAYS: Record<string, string> = { cold: "cold", temperate: "temperate", mediterranean: "Mediterranean", subtropical: "subtropical", tropical: "tropical", arid: "dry" };
/** The twelve characters of a shared design, from its address in the library or on their own. */
export function sharedIdFrom(text: string): string | null {
  const m = text.trim().match(/([A-Za-z0-9_-]{12})\/?(?:[?#].*)?$/);
  return m && COMMONS_ID.test(m[1]) ? m[1] : null;
}

type Found = { state: "idle" } | { state: "looking" } | { state: "gone" } | { state: "ok"; design: PublicDesign };
/** `onLand`: laid out on the land as it is, which keeps its size and line */
type Choice = { name: string; says: string; steps: () => Step[]; onLand?: boolean };

/* ---------- the run, kept outside the card so it outlives it ---------- */

/** A starter being laid out on a design, or stopped part way: `next` is the first step not yet sent. */
export interface StarterRun {
  name: string;
  steps: Step[];
  next: number;
  state: "running" | "failed";
}
const runs = new Map<string, StarterRun>();
const listeners = new Set<() => void>();
function setRun(planId: string, run: StarterRun | null) {
  if (run) runs.set(planId, run);
  else runs.delete(planId);
  listeners.forEach((f) => f());
}
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
};
/** The starter run on this design, if one is laying out or stopped part way. */
export function useStarterRun(planId: string): StarterRun | null {
  const get = () => runs.get(planId) ?? null;
  return useSyncExternalStore(subscribe, get, get);
}
/** True while a starter is laying out on this design, or has stopped part way and the person has not yet said what to do. */
export const useStarterRunHeld = (planId: string) => useStarterRun(planId) !== null;

/** Lays the steps out from `from` on. Every step landed ends the run; a refused one keeps it, stopped, to be told. */
export async function runStarter(planId: string, name: string, steps: Step[], from: number, act: (s: Step) => Promise<unknown>) {
  if (runs.get(planId)?.state === "running") return;
  setRun(planId, { name, steps, next: from, state: "running" });
  const next = await sendSteps(steps, from, act, (n) => setRun(planId, { name, steps, next: n, state: "running" }));
  setRun(planId, next >= steps.length ? null : { name, steps, next, state: "failed" });
}
/** The person has seen how a stopped run went and keeps the design as it is. */
export const letRunGo = (planId: string) => setRun(planId, null);

/** What a stopped run says: how far it got, in plain words. */
export function stoppedWords(run: Pick<StarterRun, "name" | "steps" | "next">): { says: string; laid: number } {
  const { laid, total } = laidSoFar(run.steps, run.next);
  const landDone = run.next > 0 && run.steps[0]?.step === "land.set";
  if (laid > 0) return { laid, says: `I laid out ${laid} of the ${total} things in ${run.name}, then a call did not go through. The other ${total - laid} are not on your land yet.` };
  if (landDone) return { laid, says: `Your land now has the size and shape of ${run.name}, but I could not lay out its things yet.` };
  return { laid, says: `I could not lay out ${run.name} just now. Nothing on your design changed.` };
}

/** Said truthfully: the smallest map is five meters across, so a pot gets a small corner of it. */
const POT_SIZE = "A small corner, on the smallest map I draw";

export default function WeddingStarters() {
  const { view, act, error } = useWedding();
  const plan = view.plan;
  const kind = kindOf(plan);
  const [asking, setAsking] = useState<Choice | null>(null);
  const [addr, setAddr] = useState("");
  const [found, setFound] = useState<Found>({ state: "idle" });
  const runNow = useStarterRun(plan.id);
  const busy = runNow?.state === "running";
  const stopped = runNow?.state === "failed" ? runNow : null;
  const own = !landAsBegun(plan.land, plan.id);
  const tied = landTied(plan.land);
  const list = STARTERS.filter((s) => s.id !== "bare");

  const run = (c: Choice) => {
    setAsking(null);
    void runStarter(plan.id, c.name, c.steps(), 0, act);
  };
  const resume = (from: number) => {
    if (stopped) void runStarter(plan.id, stopped.name, stopped.steps, from, act);
  };
  const choose = (c: Choice) => {
    if (busy) return;
    if (own) setAsking(c);
    else run(c);
  };
  const tiedBy = plan.land.fit ? "by your walk" : "by the picture under the map";
  const starter = (st: Starter): Choice =>
    tied
      ? {
          name: st.name,
          says: `Your land is tied to the real ground ${tiedBy}, so it keeps its own size and line, and I lay out the things of ${st.name} on it.`,
          steps: () => starterOnLandSteps(st, plan.land, kind),
          onLand: true,
        }
      : {
          name: st.name,
          says: `${st.name} brings its own land, ${st.id === "pot" ? "the smallest map I draw" : st.size.toLowerCase()}.`,
          steps: () => starterSteps(st, plan.land.climate, { kind, base: plan.land }),
        };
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
        {tied ? (
          <p className="m-0 mt-2 text-[15px]" data-shared-tied>
            Your land is tied to the real ground {tiedBy}, and a shared design brings someone else&apos;s land, so I do not lay one onto yours. The library can begin a new land design from it instead.
          </p>
        ) : (
        <>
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
        </>
        )}
      </details>
      {asking ? (
        <div data-starter-ask>
        <Notice tone="ask" title={false}>
          <p className="m-0">
            {asking.onLand ? asking.says : `${asking.says} It takes the place of the size and the line your land has now. The place you found stays as it is.`}
          </p>
          <div className="wr-btnrow mt-2">
            <Button onClick={() => run(asking)}>{asking.onLand ? "Lay it out on my land" : "Use its land"}</Button>
            <Button variant="quiet" onClick={() => setAsking(null)}>
              {asking.onLand ? "Not now" : "Keep my land"}
            </Button>
          </div>
        </Notice>
        </div>
      ) : null}
      {busy && runNow ? (
        <p className="wr-hint m-0" role="status">
          Laying it out.{laidLine(runNow)}
        </p>
      ) : null}
      {stopped ? <Stopped run={stopped} trouble={error ? TROUBLE[error] : ""} onFinish={() => resume(stopped.next)} onAgain={() => resume(0)} onKeep={() => letRunGo(plan.id)} /> : null}
    </Card>
  );
}

const laidLine = (run: StarterRun) => {
  const { laid, total } = laidSoFar(run.steps, run.next);
  return laid > 0 ? ` ${laid} of ${total} things are on your land.` : "";
};

/** A run stopped part way: what happened, and the three ways on. */
function Stopped({ run, trouble, onFinish, onAgain, onKeep }: { run: StarterRun; trouble: string; onFinish: () => void; onAgain: () => void; onKeep: () => void }) {
  const { says, laid } = stoppedWords(run);
  const started = run.next > 0;
  return (
    <div data-starter-stopped role="alert">
      <Notice tone="care" title={false}>
        <p className="m-0">
          {trouble ? `${trouble} ` : ""}
          {says}
        </p>
        <div className="wr-btnrow mt-2">
          <Button onClick={onFinish}>{started ? "Finish laying it out" : "Try again"}</Button>
          {laid > 0 ? (
            <Button variant="outline" onClick={onAgain}>
              Start it again
            </Button>
          ) : null}
          <Button variant="quiet" onClick={onKeep}>
            {laid > 0 ? "Keep what is there" : "Not now"}
          </Button>
        </div>
      </Notice>
    </div>
  );
}
