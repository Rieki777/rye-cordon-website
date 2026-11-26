/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The weekly rest day: one small optional choice kept with the design's
 * settings (`settings.restDay`), seen only by the people designing it. On that
 * day the Today card offers the books' weekly gathering, or simply rest.
 */

import { useState } from "react";
import { Card, Select } from "@/components/wedding/kit";
import { useWedding } from "@/components/wedding/store";
import { designingAlone } from "@shared/wedding/terms";
import { REST, WEEKDAYS } from "@shared/wedding/todayCopy";

/** The rest day as its own small card, for Settings. */
export function RestDayCard() {
  const { view } = useWedding();
  if (view.role !== "partner") return null;
  return (
    <Card className="mt-4" as="section" aria-labelledby="rest-day-title">
      <h2 id="rest-day-title" className="m-0 text-[1.3rem] font-medium">
        {REST.title}
      </h2>
      <p className="wr-hint">{designingAlone(view.plan) ? REST.leadAlone : REST.lead}</p>
      <RestDayField />
    </Card>
  );
}

export function RestDayField({ hint }: { hint?: string }) {
  const { view, act, busy } = useWedding();
  // the choice is announced once it is kept
  const [said, setSaid] = useState("");
  if (view.role !== "partner") return null;
  const value = view.plan.settings.restDay;
  return (
    <div className="flex flex-col gap-1">
      <Select
        label={REST.field}
        hint={hint}
        value={typeof value === "number" ? String(value) : ""}
        disabled={busy}
        onChange={async (e) => {
          const day = e.target.value === "" ? null : Number(e.target.value);
          setSaid("");
          const done = await act({ step: "settings.set", restDay: day });
          if (done) setSaid(day === null ? REST.keptNone : REST.kept(WEEKDAYS[day] ?? ""));
        }}
        options={[{ value: "", label: REST.none }, ...WEEKDAYS.map((d, i) => ({ value: String(i), label: d }))]}
      />
      <p className="wr-hint m-0" role="status">
        {said}
      </p>
    </div>
  );
}
