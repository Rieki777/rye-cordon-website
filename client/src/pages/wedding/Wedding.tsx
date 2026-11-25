/*
 * /w/<sid>/<stage>: a real, private wedding. This page is only the host: it
 * provides the wedding (store.tsx), wraps the stage in the shell (lane F) and
 * shows the screen for the stage in the address (registry.tsx).
 */

import { Suspense, useEffect } from "react";
import { useLocation, useParams } from "wouter";
import Shell, { Fallback } from "@/components/wedding/journey/Shell";
import { useStage } from "@/components/wedding/nav";
import { firstViews, WeddingProvider } from "@/components/wedding/store";
import { STAGE_VIEW } from "./registry";
import "@/styles/wedding.css";

export function StageHost() {
  const { stage } = useStage();
  const View = STAGE_VIEW[stage];
  return (
    <Shell>
      <Suspense fallback={<div className="min-h-[60vh]" />}>
        <View />
      </Suspense>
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
    <WeddingProvider
      key={sid}
      sid={sid}
      first={firstViews.get(sid)}
      fallback={(status) => <Fallback status={status} />}
      onMoved={(next) => navigate(location.replace(`/w/${sid}`, `/w/${next}`), { replace: true })}
    >
      <StageHost />
    </WeddingProvider>
  );
}
