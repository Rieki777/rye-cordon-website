/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Human Design and Gene Keys, as the love story shows them (lane LOVE). This
 * file is light: the heading, who can see it, and a Suspense door. The sky
 * calculation (astronomy-engine, by way of shared/wedding/love/sky.ts) lives
 * in ./Charts, which loads as its own chunk only when this is on screen, so
 * the rest of the app never carries it. server/wedding/love.test.ts guards that
 * nothing imports ./Charts or the sky but through this lazy door.
 */

import { lazy, Suspense } from "react";
import { Apart, Card } from "@/components/wedding/kit";
import { useWedding } from "@/components/wedding/store";
import { CHARTS, SOLO_CHART } from "@shared/wedding/love/copy";

const Charts = lazy(() => import("./Charts"));

/** For two partners (`solo` false) or one person designing alone (`solo` true). Partners only. */
export function LazyCharts({ solo = false }: { solo?: boolean }) {
  const { view } = useWedding();
  if (view.role !== "partner") return null;
  const body = (
    <>
      {solo ? <p className="m-0">{SOLO_CHART.lead}</p> : null}
      <p className="wr-hint m-0 mt-2" data-chart-privacy>
        {solo ? CHARTS.soloPrivacy : CHARTS.privacy}
      </p>
      <p className="m-0 mt-2 text-[0.98rem] text-[var(--wr-soft)]">{solo ? CHARTS.soloIntro : CHARTS.intro}</p>
      <Apart instead={<p className="wr-hint mt-3">{CHARTS.lost}</p>}>
        <Suspense fallback={<p className="wr-hint mt-3">{CHARTS.reading}</p>}>
          <Charts solo={solo} />
        </Suspense>
      </Apart>
    </>
  );
  if (solo) {
    return (
      <section className="mt-4 border-t border-[var(--wr-line)] pt-4" data-love-charts aria-labelledby="love-charts-solo-h">
        <h3 id="love-charts-solo-h" className="m-0 text-[1.15rem] font-medium">
          {CHARTS.soloTitle}
        </h3>
        <div className="mt-2">{body}</div>
      </section>
    );
  }
  return (
    <Card className="mt-6" data-love-charts>
      <h2 className="m-0 text-[1.3rem] font-medium">{CHARTS.title}</h2>
      <div className="mt-1">{body}</div>
    </Card>
  );
}
