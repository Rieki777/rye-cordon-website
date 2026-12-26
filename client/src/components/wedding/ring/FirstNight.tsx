/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Two ways to spend the first hours on the land: the house and the table the
 * books tell of, after two nights apart, or a simple shelter that same evening,
 * which is the app's own idea and says nothing of the books. This lets the
 * couple read the one that calls to them. The choice is only for reading, and
 * nothing is saved.
 */

import { useState } from "react";
import { Segmented } from "@/components/wedding/kit";
import { FIRST_NIGHT } from "@shared/wedding/copy";

type Telling = "shelter" | "house";

export function Tellings() {
  const [pick, setPick] = useState<Telling | null>(null);
  const t = pick ? FIRST_NIGHT[pick] : null;
  return (
    <div className="flex flex-col gap-2">
      <Segmented
        label={FIRST_NIGHT.choose}
        options={[
          { value: "house", label: FIRST_NIGHT.house.label },
          { value: "shelter", label: FIRST_NIGHT.shelter.label },
        ]}
        value={pick ?? undefined}
        onChange={setPick}
      />
      {t ? (
        <div role="status">
          <p className="m-0">{t.text}</p>
          <p className="m-0 mt-2">
            <span className="wr-label">A way to try it </span>
            {t.try}
          </p>
        </div>
      ) : null}
      <p className="wr-hint m-0">{FIRST_NIGHT.hint}</p>
    </div>
  );
}
