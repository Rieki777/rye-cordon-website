/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The "print" stage of the wedding rite. A checkbox for each part of the
 * pack, a Print button, and the pack itself below, shown as it will print.
 * Under @media print only the pack remains (styles/wedding-print.css).
 * A land design prints a page of its own instead (LandPrint): the map, its
 * size and its plants by layer, and none of the wedding's pages.
 */

import { useState } from "react";
import { Printer } from "lucide-react";
import { Button, Check } from "@/components/wedding/kit";
import { useWedding } from "@/components/wedding/store";
import { STAGE_COPY } from "@shared/wedding/copy";
import { PLANTING_PRINT, dayWords } from "@shared/wedding/dayWords";
import { LAND_PRINT } from "@shared/wedding/wordsCopy";
import LandPrint from "./LandPrint";
import PrintPack, { partsFor, type PartId } from "./PrintPack";
import "@/styles/wedding-print.css";

export default function PrintStage() {
  const { view } = useWedding();
  if (view.plan.kind === "land") return view.plan.plantingDay ? <PackPrintStage /> : <LandPrintStage />;
  return <PackPrintStage />;
}

function LandPrintStage() {
  const { view } = useWedding();
  return (
    <div className="wr wr-page wr-page-wide wp-root">
      <div className="wr-noprint">
        <header className="wr-page-head">
          <h1 className="wr-title">{LAND_PRINT.title}</h1>
          <p className="wr-lead">{LAND_PRINT.lead}</p>
          <p className="wr-hand">{LAND_PRINT.hand}</p>
        </header>
        <div className="wr-btnrow">
          <Button size="large" onClick={() => window.print()}>
            <Printer aria-hidden size={18} />
            Print
          </Button>
        </div>
        <p className="mt-3 text-[0.95rem] text-[#4A3F30]">Letter or A4 both work. In the print window, turn off headers and footers. The pages print in black on white, so any printer will do.</p>
        <h2 className="mb-2 mt-8 text-[1.25rem] font-medium">The pages, as they will print</h2>
      </div>
      <LandPrint view={view} />
    </div>
  );
}

function PackPrintStage() {
  const { view } = useWedding();
  const c = STAGE_COPY["print"];
  const w = dayWords(view.plan);
  const parts = partsFor(view);
  // a part the couple switched off stays off; "Our words" starts on whenever it exists
  const [off, setOff] = useState<Partial<Record<PartId, boolean>>>({});
  const on = Object.fromEntries(parts.map((p) => [p.id, !off[p.id]])) as Record<PartId, boolean>;
  const none = !parts.some((p) => on[p.id]);
  return (
    <div className="wr wr-page wr-page-wide wp-root">
      <div className="wr-noprint">
        <header className="wr-page-head">
          <h1 className="wr-title">{c.title}</h1>
          <p className="wr-lead">{w.land ? PLANTING_PRINT.lead : c.lead}</p>
          <p className="wr-hand">{c.hand}</p>
        </header>
        <p className="mb-4 text-[1.05rem] text-[#4A3F30]">{w.day.paperFirst}</p>
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className="wr-label mb-1 p-0">What to print</legend>
          {parts.map((p) => (
            <Check key={p.id} label={p.title} hint={p.hint} checked={on[p.id]} onChange={(e) => setOff((s) => ({ ...s, [p.id]: !e.target.checked }))} />
          ))}
        </fieldset>
        <div className="wr-btnrow">
          <Button size="large" disabled={none} onClick={() => window.print()}>
            <Printer aria-hidden size={18} />
            Print
          </Button>
        </div>
        <p className="mt-3 text-[0.95rem] text-[#4A3F30]">Letter or A4 both work. In the print window, turn off headers and footers. The pages print in black on white, so any printer will do.</p>
        <h2 className="mb-2 mt-8 text-[1.25rem] font-medium">The pack, as it will print</h2>
      </div>
      {none ? <p className="wr-noprint">Choose at least one part to see it here.</p> : <PrintPack view={view} parts={on} />}
    </div>
  );
}
