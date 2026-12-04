/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The buttons of the land tools, shown right under the map while a tool runs
 * so a thumb never has to leave the map to finish: setting the scale, drawing
 * the property line, drawing a creek, swale or path, and stamping more of
 * something. They only show choices and call back; the stage does the work.
 */

import { useState } from "react";
import { Button, Field, Notice } from "@/components/wedding/kit";
import { LIMITS, type LandImage, type Point } from "@shared/wedding/types";
import { dist } from "@shared/wedding/geometry";
import { r1, scaleMath, sizeWords, type ScaleResult } from "./helpers";

/* ---------------- the scale ---------------- */

export interface ScaleControlsProps {
  image: LandImage;
  pins: Point[];
  hasItems: boolean;
  onApply: (result: ScaleResult) => void;
  onStartOver: () => void;
  onCancel: () => void;
}

export function ScaleControls({ image, pins, hasItems, onApply, onStartOver, onCancel }: ScaleControlsProps) {
  const [text, setText] = useState("");
  const real = Number(text);
  const ready = pins.length === 2;
  const result = ready && text.trim() !== "" ? scaleMath(image, pins[0], pins[1], real) : null;
  const typed = ready && text.trim() !== "";
  const apart = ready ? dist(pins[0], pins[1]) : 0;

  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 font-semibold max-lg:sr-only">Set the scale</p>
      {/* once both pins are down the line under the map says so; the field and its button come up right away */}
      {ready ? null : (
        <p className="m-0 text-[15px] text-[var(--wr-soft)]">{pins.length === 0 ? "Tap two spots on the picture that you know the distance between, like two corners of a fence." : "Now tap the second spot."}</p>
      )}
      {ready ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (result) onApply(result);
          }}
        >
          <Field
            label="How far apart are they, in meters?"
            type="number"
            inputMode="decimal"
            min={0.1}
            step={0.1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            error={typed && !result ? "I cannot make a scale from that. Try a different number of meters." : undefined}
          />
          <div className="wr-btnrow">
            <Button type="submit" disabled={!result}>
              Use this distance
            </Button>
            <Button variant="quiet" onClick={onStartOver}>
              Start over
            </Button>
            <Button variant="quiet" onClick={onCancel}>
              Cancel
            </Button>
          </div>
          <p className="m-0 text-[15px] text-[var(--wr-soft)]">On the map they are {r1(apart)} meters apart now.</p>
          {hasItems ? <Notice tone="care" title={false}>Your land will take the picture's size. What you have placed stays where it is, in meters, and does not move with the picture, so some of it may need moving after.</Notice> : null}
          {result?.tooLarge ? (
            <Notice tone="care" title={false}>
              At that scale the picture is about {Math.round(result.fullWidthM).toLocaleString("en-US")} by {Math.round(result.fullDepthM).toLocaleString("en-US")} meters, and the largest land I can hold is {LIMITS.landMaxM.toLocaleString("en-US")} meters across. Crop the picture closer to the part you care about and add it again. If you go on, the land will be set to the largest size and the picture will run past its edge.
            </Notice>
          ) : result ? (
            <p className="m-0 text-[15px] text-[var(--wr-soft)]">Your land will be {sizeWords(result)}, the size of the whole picture.</p>
          ) : null}
        </form>
      ) : (
        <div className="wr-btnrow">
          {pins.length ? (
            <Button variant="quiet" onClick={onStartOver}>
              Start over
            </Button>
          ) : null}
          <Button variant="quiet" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      )}
    </div>
  );
}

/* ---------------- the property line ---------------- */

export interface BoundaryControlsProps {
  /** corners tapped so far, while drawing */
  drawn: number;
  /** the line exists and its corners are handles */
  editing: boolean;
  /** lane 2: fresh corners are being tapped over a line that is already there (Draw my own); the old line stays until the new one closes */
  replacing?: boolean;
  /** while editing: start tapping a new line from the first corner */
  onDrawNew?: () => void;
  /** while tapping a new line: go back to moving the corners of the line that is there */
  onEditInstead?: () => void;
  corners: number;
  /** the selected corner, 0 based */
  corner: number | null;
  onClose: () => void;
  onUndo: () => void;
  onSoftShape: () => void;
  onRemoveCorner: () => void;
  onAddAfter: () => void;
  onClear: () => void;
  onDone: () => void;
  /** put the half drawn line away (Done keeps it when it can) */
  onCancel?: () => void;
  /** when the map is tied to the land, standing at a corner can add it: asks the phone for one reading on the tap */
  walk?: { onAdd: () => void; busy: boolean; said: string };
}

export function BoundaryControls(p: BoundaryControlsProps) {
  if (p.editing) {
    const canRemove = p.corners > 3 && p.corner !== null;
    return (
      <div className="flex flex-col gap-2">
        <p className="m-0 font-semibold">The property line</p>
        <p className="m-0 text-[15px] text-[var(--wr-soft)]">
          Drag a corner to move it. A plus on a side adds a corner there. Drag the gate along the line to move it.
          {p.corner !== null ? ` Corner ${p.corner + 1} of ${p.corners} is selected.` : ""}
        </p>
        <div className="wr-btnrow">
          {p.corner !== null ? (
            <>
              <Button variant="outline" disabled={!canRemove} onClick={p.onRemoveCorner}>
                Remove this corner
              </Button>
              <Button variant="outline" onClick={p.onAddAfter}>
                Add a corner after this one
              </Button>
            </>
          ) : null}
          {p.onDrawNew ? (
            <Button variant="outline" onClick={p.onDrawNew}>
              Draw a new line
            </Button>
          ) : null}
          <Button variant="quiet" onClick={p.onClear}>
            Clear the line
          </Button>
          <Button onClick={p.onDone}>Done</Button>
        </div>
        {p.corner !== null && p.corners <= 3 ? <p className="m-0 text-sm text-[var(--wr-soft)]">A line needs at least three corners.</p> : null}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 font-semibold max-lg:sr-only">Draw the property line</p>
      <div className="wr-btnrow">
        {p.drawn >= 3 ? <Button onClick={p.onClose}>Close the line</Button> : null}
        {p.drawn > 0 ? (
          <Button variant="outline" onClick={p.onUndo}>
            Undo the last corner
          </Button>
        ) : null}
        {p.drawn === 0 && !p.replacing ? (
          <Button variant="outline" onClick={p.onSoftShape}>
            Start from a soft shape
          </Button>
        ) : null}
        {p.replacing && p.onEditInstead ? (
          <Button variant="outline" onClick={p.onEditInstead}>
            Move the corners I have instead
          </Button>
        ) : null}
        {p.walk ? (
          <Button variant="outline" disabled={p.walk.busy} onClick={p.walk.onAdd}>
            {p.walk.busy ? "Finding you" : "Add this spot to the property line"}
          </Button>
        ) : null}
        <Button variant="quiet" onClick={p.onCancel ?? p.onDone}>
          Cancel
        </Button>
      </div>
      <p className="m-0 text-[15px] text-[var(--wr-soft)]">
        {p.drawn === 0 && p.replacing ? "Tap each corner of your land in turn, and each stays a true corner. Your line stays as it is until you close the new one." : p.drawn === 0 ? "Tap each corner of your land in turn, and each stays a true corner. Or start from a soft shape and move it into place." : p.drawn < 3 ? `${p.drawn} ${p.drawn === 1 ? "corner" : "corners"} so far. Keep tapping.` : `${p.drawn} corners so far. Tap the first corner, or the button, to close the line.`}
      </p>
      {p.walk ? (
        <p className="m-0 text-[13px] text-[var(--wr-soft)]" aria-live="polite">
          {p.walk.said || "Standing at a corner of your land? This asks your phone where you are, once, and adds that spot. A phone is only good to a few meters, so check it on the map."}
        </p>
      ) : null}
    </div>
  );
}

/* ---------------- a creek, swale or path ---------------- */

export function LineControls({ name, points, onFinish, onUndo, onCancel }: { name: string; points: number; onFinish: () => void; onUndo: () => void; onCancel: () => void }) {
  return (
    <div className="flex flex-col gap-2">
      {/* on a phone the line under the map already names the tool: the title is for a screen reader there, so the buttons sit higher */}
      <p className="m-0 font-semibold max-lg:sr-only">Drawing a line: the {name}</p>
      <div className="wr-btnrow">
        {points >= 2 ? <Button onClick={onFinish}>Finish the line</Button> : null}
        {points > 0 ? (
          <Button variant="outline" onClick={onUndo}>
            Undo the last point
          </Button>
        ) : null}
        <Button variant="quiet" onClick={onCancel}>
          Cancel
        </Button>
      </div>
      <p className="m-0 text-[15px] text-[var(--wr-soft)]">
        {points === 0 ? "Tap point after point along it." : points === 1 ? "One point so far. Tap where it goes next." : `${points} points so far. Keep tapping, or finish the line.`}
      </p>
    </div>
  );
}

/* ---------------- more like this ---------------- */

export function StampControls({ label, count, onDone }: { label: string; count: number; onDone: () => void }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 font-semibold">Place more like this</p>
      <p className="m-0 text-[15px] text-[var(--wr-soft)]">
        Tap the land to add another {label}. {count ? `${count} added so far.` : ""}
      </p>
      <div>
        <Button onClick={onDone}>Done</Button>
      </div>
    </div>
  );
}
