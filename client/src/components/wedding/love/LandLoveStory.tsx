/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The love story for two people on a land design (lane LOVE). A land design has
 * no "Choosing each other" stage, so once the second person has joined, the
 * love story and both charts sit in Settings, closed until opened. Partners
 * only; nothing for a design begun alone (it has "Who I hope to meet").
 */

import { useState } from "react";
import { useWedding } from "@/components/wedding/store";
import { LOVE } from "@shared/wedding/love/copy";
import { LazyCharts } from "./LazyCharts";
import { LoveStory } from "./LoveStory";

export function LandLoveStory() {
  const { view } = useWedding();
  const [open, setOpen] = useState(false);
  if (view.role !== "partner" || view.plan.kind !== "land" || !view.plan.couple.seats.b.joined) return null;
  return (
    <details
      className="mt-4 rounded-2xl border border-[var(--wr-line)] bg-[var(--wr-card)] p-4"
      data-land-love
      onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}
    >
      <summary className="min-h-[44px] cursor-pointer py-2 text-[1rem] font-medium">
        <span>{LOVE.title}</span>
      </summary>
      {open ? (
        <div className="mt-2">
          <LoveStory />
          <LazyCharts />
        </div>
      ) : null}
    </details>
  );
}
