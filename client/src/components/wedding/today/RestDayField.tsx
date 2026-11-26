/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The weekly rest day: one small optional choice kept with the design's
 * settings (`settings.restDay`), seen only by the people designing it. On that
 * day the Today card offers the books' weekly gathering, or simply rest.
 */

import { Card, Select } from "@/components/wedding/kit";
import { useWedding } from "@/components/wedding/store";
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
      <p className="wr-hint">{REST.lead}</p>
      <RestDayField />
    </Card>
  );
}

export function RestDayField({ hint }: { hint?: string }) {
  const { view, act, busy } = useWedding();
  if (view.role !== "partner") return null;
  const value = view.plan.settings.restDay;
  return (
    <Select
      label={REST.field}
      hint={hint}
      value={typeof value === "number" ? String(value) : ""}
      disabled={busy}
      onChange={(e) => void act({ step: "settings.set", restDay: e.target.value === "" ? null : Number(e.target.value) })}
      options={[{ value: "", label: REST.none }, ...WEEKDAYS.map((d, i) => ({ value: String(i), label: d }))]}
    />
  );
}
