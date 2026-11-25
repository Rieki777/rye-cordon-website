/*
 * PLACEHOLDER, replaced by lane F. The frame around every stage of a
 * wedding: who it is, where you are, and the small footer. The host
 * (client/src/pages/wedding/Wedding.tsx and Sample.tsx) wraps the current
 * stage in this.
 */

import type { ReactNode } from "react";
import { Notice, StageNav } from "@/components/wedding/kit";
import { useStage } from "@/components/wedding/nav";
import { TROUBLE, useWedding } from "@/components/wedding/store";
import { stagesFor } from "@shared/wedding/stages";
import { coupleTitle } from "@shared/wedding/terms";

export default function Shell({ children }: { children: ReactNode }) {
  const { view, base, error, sample } = useWedding();
  const { stage } = useStage();
  return (
    <div className="wr wr-shell">
      <header className="wr-shell-head wr-noprint">
        <p className="wr-eyebrow">{sample ? "A sample wedding. Nothing here is saved." : coupleTitle(view.plan)}</p>
        <StageNav stages={stagesFor(view.role)} current={stage} base={base} />
      </header>
      {error ? <Notice tone="care">{TROUBLE[error]}</Notice> : null}
      <main>{children}</main>
    </div>
  );
}

/** What to show in place of a wedding that cannot be shown. Lane F writes the real words. */
export function Fallback({ status }: { status: "loading" | "closed" | "resting" | "gone" | "offline" }) {
  return (
    <div className="wr wr-page">
      <p className="wr-lead">{status === "loading" ? "Opening the wedding." : TROUBLE[status === "gone" ? "not-found" : status]}</p>
    </div>
  );
}
