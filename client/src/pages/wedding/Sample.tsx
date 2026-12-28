/*
 * /games/wedding/sample/<stage>: the sample wedding. Everything works and
 * nothing is saved: it lives in this browser tab's memory and is gone on
 * reload. A visitor can see it as the couple, as an invited household or as
 * an elder. `?as=household` (or `?as=guest`) or `?as=elder` in the address picks the view.
 * The bare address, /games/wedding/sample, is where "Walk through a sample"
 * leads: one screen that says what this is, whose wedding it is and the three
 * ways to look at it, then on to the design (R-36). An address with a view in
 * it (?as=household) goes straight to that view's own page.
 */

import { useMemo } from "react";
import { useLocation, useSearch } from "wouter";
import { Button, ErrorBoundary, Page, useTitle } from "@/components/wedding/kit";
import { SAMPLE_BASE, SampleSwitch, sampleHome } from "@/components/wedding/journey/SampleSwitch";
import { SampleProvider, useWedding, type SampleAs } from "@/components/wedding/store";
import { who } from "@shared/wedding/terms";
import { StageHost, useWeddingChrome } from "./Wedding";
import "@/styles/wedding.css";

export default function Sample() {
  const search = useSearch();
  const [location] = useLocation();
  useWeddingChrome();
  const asked = new URLSearchParams(search).get("as");
  const as = useMemo<SampleAs>(() => {
    // read in any case, one or many; a guest is an invited household, so ?as=guest shows the household's view (lane 4,
    // CP-F10 and the read of PR 101)
    const v = (asked ?? "").trim().toLowerCase().replace(/s$/, "");
    if (v === "guest" || v === "household") return "household";
    return v === "elder" ? "elder" : "partner";
  }, [asked]);
  const welcome = location.replace(/\/+$/, "") === SAMPLE_BASE && asked === null;

  return (
    <>
      {/* outside the boundary and the view it switches: a view that breaks leaves the way to the other two, and a press keeps its focus */}
      {welcome ? null : <SampleSwitch as={as} />}
      <ErrorBoundary resetKey={welcome ? "welcome" : as}>
        <SampleProvider key={as} as={as} base={SAMPLE_BASE}>
          {welcome ? <Welcome /> : <StageHost />}
        </SampleProvider>
      </ErrorBoundary>
    </>
  );
}

/** The first screen of the sample: what it is, whose it is, and the three ways to look, each a door. */
function Welcome() {
  const { view } = useWedding();
  const a = who(view.plan, "a").full;
  const b = who(view.plan, "b").full;
  useTitle("Walk through a sample wedding · Space of Love");
  const ways: { as: SampleAs; head: string; body: string; go: string }[] = [
    { as: "partner", head: "As the couple", body: `${a} and ${b}'s own pages: their story, the design of their land, the elders, the circle and the day itself.`, go: "Open the design" },
    { as: "household", head: "As a household", body: "What an invited family sees: the invitation they open, and the circle where they choose a gift.", go: "See it as a household" },
    { as: "elder", head: "As an elder", body: "What an elder sees: the land the couple designed, where a tap leaves a thought for them.", go: "See it as an elder" },
  ];
  return (
    <div className="wr wr-shell" data-sample-welcome>
      <Page
        eyebrow="A sample wedding. Nothing here is saved."
        title={`Walk through ${a} and ${b}'s wedding`}
        lead={`${a} and ${b} are not real, but everything on these pages works. You can plant on their land, meet their circle and print their day. A reload brings it all back as it was.`}
      >
        <p className="m-0 mt-2 text-[var(--wr-soft)]">I made this sample so you can try everything before you begin a design of your own.</p>
        <h2 className="wr-label m-0 mt-8">Three ways to look</h2>
        <ul className="m-0 mt-3 flex list-none flex-col gap-3 p-0">
          {ways.map((w, i) => (
            <li key={w.as} className="flex flex-col gap-2 rounded-xl border-[1.5px] border-[var(--wr-line)] bg-[var(--wr-card)] p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
              <div>
                <h3 className="m-0 text-[1.15rem]">{w.head}</h3>
                <p className="m-0 mt-1 text-[var(--wr-soft)]">{w.body}</p>
              </div>
              <Button href={sampleHome(w.as)} variant={i === 0 ? "solid" : "outline"} className="flex-none">
                {w.go}
              </Button>
            </li>
          ))}
        </ul>
        <p className="m-0 mt-6 text-[var(--wr-soft)]">Once you are inside, the switch at the top of every page changes whose eyes you are looking through.</p>
      </Page>
    </div>
  );
}
