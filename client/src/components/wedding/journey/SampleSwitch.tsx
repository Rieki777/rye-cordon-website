/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The sample wedding's switch: whose eyes the visitor looks through, the couple's, an invited household's or an elder's.
 * Each view opens on its own home page, and the address keeps it (?as=household), so a tap never turns a household back
 * into the couple. The sample page draws it, outside the view it switches: a press keeps its focus, and a view that breaks
 * leaves it standing. Above every stage it is a strip of its own; on the design on a wide screen it lies at the end of the
 * stages' one line instead (ME-13), its name kept for a screen reader.
 */

import { useLocation } from "wouter";
import { Segmented } from "@/components/wedding/kit";
import { stageAt, useStageLine } from "@/components/wedding/nav";
import type { SampleAs } from "@/components/wedding/store";

export const SAMPLE_BASE = "/games/wedding/sample";
const HOME: Record<SampleAs, string> = { partner: "design", household: "invitation", elder: "elders" };

/** the address a view opens on */
export const sampleHome = (as: SampleAs) => `${SAMPLE_BASE}/${HOME[as]}${as === "partner" ? "" : `?as=${as}`}`;

export function SampleSwitch({ as }: { as: SampleAs }) {
  const [location, navigate] = useLocation();
  const line = useStageLine(stageAt(location, SAMPLE_BASE, as));
  return (
    <div className="wr wr-sample-bar wr-noprint" data-in-line={line ? "" : undefined}>
      <Segmented
        label="See the sample wedding as"
        hideLabel={line}
        value={as}
        onChange={(v) => navigate(sampleHome(v as SampleAs))}
        options={[
          { value: "partner", label: "The couple" },
          { value: "household", label: "A household" },
          { value: "elder", label: "An elder" },
        ]}
      />
    </div>
  );
}
