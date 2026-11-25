/** @jsxRuntime automatic @jsxImportSource react */
/*
 * "What grows here?", right after a garden is placed. A quiet offer under the
 * map, never a dialog: the suggested mix with its summary line, "Plant this
 * mix" (one `item.update` that sets `mix`), or "I will choose later".
 */

import { useMemo, useState } from "react";
import { Button } from "@/components/wedding/kit";
import { useWedding } from "@/components/wedding/store";
import type { Item, Plan } from "@shared/wedding/types";
import { plantMixStep, suggestedMix } from "./garden";

export default function GrowsHere({ item, plan, onDone }: { item: Item; plan: Plan; onDone: () => void }) {
  const { act } = useWedding();
  const [busy, setBusy] = useState(false);
  const mix = useMemo(() => suggestedMix(plan.land, item), [plan.land, item]);
  const plant = async () => {
    setBusy(true);
    const r = await act(plantMixStep(item, plan.land));
    setBusy(false);
    if (r) onDone();
  };
  return (
    <section aria-labelledby={`gh-${item.id}`} className="flex flex-col gap-1 rounded-xl border-[1.5px] border-[var(--wr-line)] bg-[var(--wr-gold-pale)] px-3 py-2">
      <h3 id={`gh-${item.id}`} className="m-0 text-base font-semibold">
        What grows here?
      </h3>
      <p className="m-0 text-[15px]">
        A mix for this garden, blended like a meadow: {mix.summary}.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={busy} onClick={() => void plant()}>
          Plant this mix
        </Button>
        <Button variant="quiet" onClick={onDone}>
          I will choose later
        </Button>
      </div>
    </section>
  );
}
