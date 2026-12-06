/*
 * /w/<sid>/<stage>: a real, private wedding. This page is only the host: it
 * provides the wedding (store.tsx), wraps the stage in the shell (lane F) and
 * shows the screen for the stage in the address (registry.tsx).
 */

import { Suspense, useEffect } from "react";
import { useLocation, useParams } from "wouter";
import Shell, { Fallback } from "@/components/wedding/journey/Shell";
import { useStage } from "@/components/wedding/nav";
import { ErrorBoundary, useTitle } from "@/components/wedding/kit";
import { firstViews, keyFromHash, useWedding, WeddingProvider } from "@/components/wedding/store";
import { pageCircle, rememberPage, rememberStage, shutByCalledOff } from "@/components/wedding/journey/linkMemory";
import { stagesFor, STAGES } from "@shared/wedding/stages";
import { designTitle, designingAlone } from "@shared/wedding/terms";
import { preloadStage, STAGE_VIEW } from "./registry";
import { TodayReturn } from "@/components/wedding/today/TodayReturn";
import "@/styles/wedding.css";

/**
 * The tab's title for a stage. Only the people who made the design see its
 * name here; a guest, an elder or a household gets the stage and the app, so
 * a title that is passed along never carries anything private.
 */
function useStageTitle() {
  const { view, sample } = useWedding();
  const { stage, id } = useStage();
  const named = stagesFor(view.role, view.plan.kind, !!view.plan.plantingDay, designingAlone(view.plan), !!view.plan.couple.together).find((s) => s.id === stage) ?? STAGES.find((s) => s.id === stage);
  const part = named?.title ?? "Space of Love";
  const whose = sample ? "The sample wedding, Space of Love" : view.role !== "partner" ? "Space of Love" : designTitle(view.plan);
  // the page of one thing (a tree in Living on it, one thing on the circle) says which thing, so every tab is told apart
  const one = id && (stage === "living" || stage === "circle") ? view.plan.items.find((i) => i.id === id)?.label.trim() : undefined;
  const thing = one ? `${one.charAt(0).toUpperCase()}${one.slice(1)} · ` : "";
  // a wedding's own title already ends with "Space of Love design"
  useTitle(`${thing}${part} · ${whose}`);
}

/**
 * While a stage's own code is on its way (seconds on a slow phone), a calm
 * line says so instead of an empty page under the tabs. It carries the
 * data-opening mark the other waiting screens carry (Shell.tsx, Enter.tsx),
 * so a check waits it out, and no heading, so it is never taken for the stage.
 */
function StageOpening() {
  return (
    <div className="min-h-[60vh] pt-6" role="status" data-opening>
      <p className="wr-hint m-0">Opening this page. One moment.</p>
    </div>
  );
}

export function StageHost() {
  const { stage } = useStage();
  const View = STAGE_VIEW[stage];
  useStageTitle();
  const { view, sample } = useWedding();
  // a partner who opens their link again comes back to this stage
  useEffect(() => {
    if (!sample && view.role === "partner") rememberStage(view.plan.id, stage);
  }, [sample, view.role, view.plan.id, stage]);
  // someone in the circle: this phone remembers it, so a reload after their link closes gets the kind closed page
  const { sid = "" } = useParams<{ sid: string }>();
  useEffect(() => {
    if (!sample && sid) rememberPage(sid, view.role, view.plan.kind === "land");
  }, [sample, sid, view.role, view.plan.kind]);
  // once this stage is up, fetch the ones most likely to come next, when the phone is idle; only stages this person
  // has: the design stage's code holds the partners' own words, so a household, a guest or an elder never fetches it
  useEffect(() => {
    const list = stagesFor(view.role, view.plan.kind, !!view.plan.plantingDay).map((s) => s.id);
    const at = list.indexOf(stage);
    const next = [list[at + 1], list[at - 1], "design" as const].filter((id): id is (typeof list)[number] => !!id && id !== stage && list.includes(id));
    const run = () => next.forEach((id) => preloadStage(id));
    const idle = (window as { requestIdleCallback?: (f: () => void) => number }).requestIdleCallback;
    const t = idle ? idle(run) : window.setTimeout(run, 400);
    return () => {
      if (!idle) window.clearTimeout(t);
    };
  }, [stage, view.role, view.plan.kind, view.plan.plantingDay]);
  return (
    <Shell>
      {/* lane NUDGE: a partner back after a day or more away meets Today above the stage, never in front of it */}
      <TodayReturn />
      <ErrorBoundary resetKey={stage}>
        <Suspense fallback={<StageOpening />}>
          <View />
        </Suspense>
      </ErrorBoundary>
    </Shell>
  );
}

/** Private wedding pages carry a class so the site chrome can step back (print, the wedding day). */
export function useWeddingChrome() {
  useEffect(() => {
    document.documentElement.classList.add("wr-on");
    return () => document.documentElement.classList.remove("wr-on");
  }, []);
}

/**
 * Whether this page belongs to someone asked in (an elder, a household or a
 * guest): they keep their key after the # in the address, and partners never do.
 */
function isCircle(sid: string): boolean {
  const seen = firstViews.get(sid)?.role;
  if (seen) return seen !== "partner";
  // a reload or a move between stages can leave the key out of the address: this phone remembers whose page it was
  return !!keyFromHash(window.location.hash) || !!pageCircle(sid);
}

/** A planting day's household or guest page, shut because the day was called off. */
function calledOff(sid: string): boolean {
  const seen = firstViews.get(sid);
  if (seen) return seen.plan.kind === "land" && (seen.role === "household" || seen.role === "guest");
  return shutByCalledOff(pageCircle(sid));
}

export default function Wedding() {
  const { sid = "" } = useParams<{ sid: string }>();
  const [location, navigate] = useLocation();
  useWeddingChrome();
  return (
    <ErrorBoundary resetKey={sid}>
      <WeddingProvider
        key={sid}
        sid={sid}
        first={firstViews.get(sid)}
        fallback={(status) => <Fallback status={status} circle={isCircle(sid)} calledOff={calledOff(sid)} />}
        onMoved={(next) => navigate(location.replace(`/w/${sid}`, `/w/${next}`), { replace: true })}
      >
        <StageHost />
      </WeddingProvider>
    </ErrorBoundary>
  );
}
