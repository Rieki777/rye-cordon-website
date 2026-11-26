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
import { firstViews, useWedding, WeddingProvider } from "@/components/wedding/store";
import { stagesFor, STAGES } from "@shared/wedding/stages";
import { designTitle } from "@shared/wedding/terms";
import { preloadStage, STAGE_VIEW } from "./registry";
import "@/styles/wedding.css";

/**
 * The tab's title for a stage. Only the people who made the design see its
 * name here; a guest, an elder or a household gets the stage and the app, so
 * a title that is passed along never carries anything private.
 */
function useStageTitle() {
  const { view, sample } = useWedding();
  const { stage, id } = useStage();
  const named = stagesFor(view.role, view.plan.kind, !!view.plan.plantingDay).find((s) => s.id === stage) ?? STAGES.find((s) => s.id === stage);
  const part = named?.title ?? "Space of Love";
  const whose = sample ? "The sample wedding, Space of Love" : view.role !== "partner" ? "Space of Love" : designTitle(view.plan);
  // the page of one thing (a tree in Living on it, one thing on the circle) says which thing, so every tab is told apart
  const one = id && (stage === "living" || stage === "circle") ? view.plan.items.find((i) => i.id === id)?.label.trim() : undefined;
  const thing = one ? `${one.charAt(0).toUpperCase()}${one.slice(1)} · ` : "";
  // a wedding's own title already ends with "Space of Love design"
  useTitle(`${thing}${part} · ${whose}`);
}

export function StageHost() {
  const { stage } = useStage();
  const View = STAGE_VIEW[stage];
  useStageTitle();
  const { view } = useWedding();
  // once this stage is up, fetch the ones most likely to come next, when the phone is idle
  useEffect(() => {
    const list = stagesFor(view.role, view.plan.kind, !!view.plan.plantingDay).map((s) => s.id);
    const at = list.indexOf(stage);
    const next = [list[at + 1], list[at - 1], "design" as const].filter((id): id is (typeof list)[number] => !!id && id !== stage);
    const run = () => next.forEach((id) => preloadStage(id));
    const idle = (window as { requestIdleCallback?: (f: () => void) => number }).requestIdleCallback;
    const t = idle ? idle(run) : window.setTimeout(run, 400);
    return () => {
      if (!idle) window.clearTimeout(t);
    };
  }, [stage, view.role, view.plan.kind, view.plan.plantingDay]);
  return (
    <Shell>
      <ErrorBoundary resetKey={stage}>
        <Suspense fallback={<div className="min-h-[60vh]" />}>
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
        fallback={(status) => <Fallback status={status} />}
        onMoved={(next) => navigate(location.replace(`/w/${sid}`, `/w/${next}`), { replace: true })}
      >
        <StageHost />
      </WeddingProvider>
    </ErrorBoundary>
  );
}
