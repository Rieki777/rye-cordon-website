/*
 * /games/wedding/sample/<stage>: the sample wedding. Everything works and
 * nothing is saved: it lives in this browser tab's memory and is gone on
 * reload. A visitor can see it as the couple, as an invited household or as
 * an elder. `?as=household` (or `?as=guest`) or `?as=elder` in the address picks the view.
 */

import { useMemo } from "react";
import { useLocation, useSearch } from "wouter";
import { ErrorBoundary, Segmented } from "@/components/wedding/kit";
import { SampleProvider, type SampleAs } from "@/components/wedding/store";
import { StageHost, useWeddingChrome } from "./Wedding";
import "@/styles/wedding.css";

const BASE = "/games/wedding/sample";
const HOME: Record<SampleAs, string> = { partner: "design", household: "invitation", elder: "elders" };

export default function Sample() {
  const search = useSearch();
  const [, navigate] = useLocation();
  useWeddingChrome();
  const as = useMemo<SampleAs>(() => {
    // read in any case, one or many; a guest is an invited household, so ?as=guest shows the household's view (lane 4,
    // CP-F10 and the read of PR 101)
    const v = (new URLSearchParams(search).get("as") ?? "").trim().toLowerCase().replace(/s$/, "");
    if (v === "guest" || v === "household") return "household";
    return v === "elder" ? "elder" : "partner";
  }, [search]);

  return (
    <>
      <div className="wr wr-sample-bar wr-noprint">
        <Segmented
          label="See the sample wedding as"
          value={as}
          onChange={(v) => navigate(`${BASE}/${HOME[v as SampleAs]}${v === "partner" ? "" : `?as=${v}`}`)}
          options={[
            { value: "partner", label: "The couple" },
            { value: "household", label: "A household" },
            { value: "elder", label: "An elder" },
          ]}
        />
      </div>
      <ErrorBoundary resetKey={as}>
        <SampleProvider key={as} as={as} base={BASE}>
          <StageHost />
        </SampleProvider>
      </ErrorBoundary>
    </>
  );
}
