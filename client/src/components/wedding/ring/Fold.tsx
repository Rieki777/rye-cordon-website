/** @jsxRuntime automatic @jsxImportSource react */
/*
 * A card that opens and closes: a real button in a heading, with aria-expanded
 * and the panel it controls. The days after, the kin and the remembrance all
 * use it, so each is closed until a person opens it.
 */

import { useId, useState, type ReactNode } from "react";
import { Card, Chip } from "@/components/wedding/kit";

export function Fold({ title, chip, children, startOpen = false }: { title: string; chip?: string; children: ReactNode; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const id = useId().replace(/:/g, "");
  return (
    <Card tone={open ? "selected" : "plain"} className="!p-0">
      <h3 className="m-0">
        <button
          type="button"
          className="flex min-h-[52px] w-full items-center gap-3 rounded-[inherit] bg-transparent px-3.5 py-2 text-left"
          style={{ font: "inherit", color: "inherit", cursor: "pointer", border: 0 }}
          aria-expanded={open}
          aria-controls={`fold-${id}`}
          onClick={() => setOpen(!open)}
        >
          <span className="min-w-0 flex-1 text-[1.05rem] font-medium leading-snug">{title}</span>
          {chip ? <Chip tone="river">{chip}</Chip> : null}
        </button>
      </h3>
      {open ? (
        <div id={`fold-${id}`} className="flex flex-col gap-3 px-3.5 pb-4">
          {children}
        </div>
      ) : null}
    </Card>
  );
}

/** The book and chapter under a card: small, plain, and one line for each. */
export function From({ lines }: { lines: string[] }) {
  return (
    <p className="wr-hint m-0">
      {lines.map((l, i) => (
        <span key={i} className="block">
          {i === 0 ? "From the books: " : ""}
          {l}
        </span>
      ))}
    </p>
  );
}
