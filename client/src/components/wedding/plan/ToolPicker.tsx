/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The tools, one on at a time: Select and Place as two large segments, and
 * the rest (a row, an area, a line, a child's tree, a note) behind "More
 * tools". Which one is on is always plain: its button is pressed, and while
 * one of the more tools is on its name shows on the More tools button too.
 *
 * The tools that need a pointer say that the List view does the same
 * without one, and take you there.
 */

import { ChevronDown, MousePointer2, Sprout } from "lucide-react";
import { Button } from "@/components/wedding/kit";
import type { Tool } from "./EditorMap";
import { useFold } from "./hooks";

export const MORE_TOOLS: { value: Tool; label: string }[] = [
  { value: "row", label: "A row" },
  { value: "area", label: "An area" },
  { value: "line", label: "A line" },
  { value: "child", label: "A child's tree" },
  { value: "talk", label: "A note" },
];

/** What each tool is called while it runs, for the line under the map. */
export const TOOL_NAMES: Record<Tool, string> = {
  select: "Select",
  place: "Placing",
  row: "A row",
  area: "An area",
  line: "Drawing a line",
  child: "A child's tree",
  talk: "A note",
  scale: "Setting the scale",
  boundary: "The property line",
  stamp: "Placing more like this",
  walk: "Walking the land",
  corner: "A corner for a child",
  shape: "A shape of your own",
  reshape: "Changing its shape",
};

export interface ToolPickerProps {
  tool: Tool;
  onTool: (t: Tool) => void;
  planId: string;
  /** go to the List view, which does everything the map does without a pointer */
  onList: () => void;
}

export default function ToolPicker({ tool, onTool, planId, onList }: ToolPickerProps) {
  const [more, setMore] = useFold("more-tools", planId, false);
  const moreOn = MORE_TOOLS.find((t) => t.value === tool);
  const open = more || !!moreOn;
  return (
    <div className="flex flex-col gap-2">
      <div role="group" aria-label="Tools" className="grid grid-cols-2 gap-2">
        <button type="button" className="wr-seg-btn wr-seg-pill inline-flex items-center justify-center gap-2 !min-h-12" aria-pressed={tool === "select"} aria-label="Select a thing" onClick={() => onTool("select")}>
          <MousePointer2 aria-hidden size={18} />
          Select
        </button>
        <button type="button" className="wr-seg-btn wr-seg-pill inline-flex items-center justify-center gap-2 !min-h-12" aria-pressed={tool === "place"} aria-label="Place a thing" onClick={() => onTool("place")}>
          <Sprout aria-hidden size={18} />
          Place
        </button>
      </div>
      <Button variant="quiet" className="w-full !justify-between" aria-expanded={open} aria-controls={`more-tools-${planId}`} onClick={() => setMore(!open)}>
        <span>More tools{moreOn ? <span className="font-normal">: {moreOn.label.toLowerCase()}</span> : null}</span>
        <ChevronDown aria-hidden size={18} className={`transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
      </Button>
      <div id={`more-tools-${planId}`} hidden={!open}>
        <div role="group" aria-label="More tools" className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 lg:grid-cols-1">
          {MORE_TOOLS.map((t) => (
            <button key={t.value} type="button" className="wr-seg-btn wr-seg-pill whitespace-nowrap" aria-pressed={tool === t.value} onClick={() => onTool(t.value)}>
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <p className="m-0 text-sm text-[var(--wr-soft)]">
        These tools need a tap on the map. The{" "}
        {/* a tap target 44 px tall, its sentence unmoved and its focus ring on its words: the tap area is drawn under it, 4 px
            above (clear of the More tools row) and 20 px below (lane 4, CP-F5 and the read of PR 101) */}
        <button type="button" className="relative whitespace-nowrap underline underline-offset-4 after:absolute after:inset-x-0 after:-bottom-5 after:-top-1 after:content-['']" onClick={onList}>
          List view
        </button>{" "}
        does all of it with no pointer.
      </p>
    </div>
  );
}
