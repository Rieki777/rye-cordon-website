/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The speech's walking order as a list the couple can change: drag a row by
 * its handle (a finger or a mouse), or, from the keyboard, focus a row and
 * use the two buttons that appear on it. Only the focused row shows its
 * buttons, so a long list is not a wall of arrows. The order is handed back
 * as a list of item ids; saving it is the caller's business.
 */

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import type { SpeechLine } from "@shared/wedding/land";
import { joinNames, moveLine } from "./logic";

const BTN =
  "inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-md border-[1.5px] border-[#B9A77F] bg-[#FFFDF6] hover:bg-[#E4EDD6] disabled:opacity-40 focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#1F4A4A]";

/** Take the row at `from` out and set it down at `to`. */
export function reorder<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const out = list.slice();
  const [one] = out.splice(from, 1);
  out.splice(to, 0, one);
  return out;
}

export default function SortableOrder({ lines, onOrder }: { lines: SpeechLine[]; onOrder: (order: string[]) => void | Promise<unknown> }) {
  const listRef = useRef<HTMLOListElement>(null);
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null);
  // what the list shows between a drop and the moment the saved order comes back
  const [kept, setKept] = useState<string[] | null>(null);
  const saved = lines.map((l) => l.itemId);
  useEffect(() => setKept(null), [saved.join("|")]);

  const byId = new Map(lines.map((l) => [l.itemId, l]));
  const base = kept ?? saved;
  const shown = drag ? reorder(base, drag.from, drag.over) : base;

  const rowAt = (y: number): number => {
    const rows = Array.from(listRef.current?.children ?? []);
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i].getBoundingClientRect();
      if (y < r.top + r.height / 2) return i;
    }
    return rows.length - 1;
  };

  const commit = (order: string[]) => {
    setKept(order);
    void Promise.resolve(onOrder(order)).finally(() => setKept(null));
  };

  const down = (e: PointerEvent<HTMLButtonElement>, i: number) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ from: i, over: i });
  };
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    if (!drag) return;
    // near the top or the bottom of the screen, the page follows the finger
    if (e.clientY < 90) window.scrollBy(0, -14);
    else if (e.clientY > window.innerHeight - 90) window.scrollBy(0, 14);
    const over = rowAt(e.clientY);
    if (over !== drag.over) setDrag({ ...drag, over });
  };
  const up = () => {
    if (!drag) return;
    const next = reorder(base, drag.from, drag.over);
    setDrag(null);
    if (drag.from !== drag.over) commit(next);
  };
  const key = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    const by = e.key === "ArrowUp" ? -1 : 1;
    if (i + by < 0 || i + by >= base.length) return;
    commit(moveLine(base, i, by));
  };

  return (
    <ol ref={listRef} className="m-0 mt-3 list-none p-0" aria-label="The walking order">
      {shown.map((id, i) => {
        const l = byId.get(id);
        if (!l) return null;
        const mine = drag && base[drag.from] === id;
        const name = l.text.replace(/^Here will (grow|stand|be) /, "").replace(/\.$/, "");
        return (
          <li
            key={id}
            className={`group flex min-h-[56px] items-center gap-2 border-b border-[#E2D6BC] py-1 ${mine ? "rounded-md bg-[#FFF4C9] shadow-md" : ""}`}
          >
            <button
              type="button"
              className={`${BTN} flex-none touch-none`}
              style={{ touchAction: "none", cursor: drag ? "grabbing" : "grab" }}
              aria-label={`Move ${name}. Drag it, or use the arrow keys.`}
              onPointerDown={(e) => down(e, i)}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={() => setDrag(null)}
              onKeyDown={(e) => key(e, i)}
            >
              <GripVertical aria-hidden size={20} />
            </button>
            <span role="img" className="flex h-11 min-w-11 flex-none items-center justify-center rounded-full border-2 border-[#2B2419] px-1 text-[1.1rem] font-semibold" aria-label={`Spot ${l.spot}`}>
              {l.spot}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[1.05rem] leading-snug">{l.text}</span>
              <span className="block text-[0.95rem] text-[#4A3F30]">{l.bringers.length ? joinNames(l.bringers) : "No one yet"}</span>
            </span>
            <span className="hidden flex-none gap-1 group-focus-within:flex">
              <button type="button" className={BTN} aria-label={`Move ${name} earlier`} disabled={i === 0} onClick={() => commit(moveLine(base, i, -1))}>
                <ArrowUp aria-hidden size={18} />
              </button>
              <button type="button" className={BTN} aria-label={`Move ${name} later`} disabled={i === shown.length - 1} onClick={() => commit(moveLine(base, i, 1))}>
                <ArrowDown aria-hidden size={18} />
              </button>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
