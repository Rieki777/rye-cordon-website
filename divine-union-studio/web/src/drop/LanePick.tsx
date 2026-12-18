// The drop page's lane, big and first (QA M10): the lane this order will
// use, chips to change it, and a line that an order makes pieces for its
// own lane only. On the first order the page waits for a tap on a lane
// before Send, so the default never picks the lane for him.
import type { LaneInfo } from "../lib/api.ts";

/** "Divine Union orders make only Divine Union pieces." */
export const laneNote = (label: string): string => `${label} orders make only ${label} pieces.`;

/** What Send waits on: on the first order, a tap on a lane. */
export const needsLaneTap = (firstOrder: boolean, tapped: boolean): boolean => firstOrder && !tapped;

export function LanePick({
  lanes,
  lane,
  disabled,
  ask,
  onPick,
}: {
  lanes: LaneInfo[];
  lane: string;
  disabled?: boolean;
  /** The first order: ask him to tap the lane. */
  ask: boolean;
  onPick: (l: LaneInfo) => void;
}) {
  const label = lanes.find((l) => l.id === lane)?.label ?? lane;
  return (
    <section aria-label="Lane" className="stack lane-pick">
      <p className="mono label">{ask ? "Which lane is this order for?" : "This order is for"}</p>
      <p className="lane-now" aria-live="polite">
        {label}
      </p>
      <div className="chips" role="radiogroup" aria-label="Lane">
        {lanes.map((l) => (
          <button key={l.id} type="button" role="radio" aria-checked={lane === l.id} className={`chip ${lane === l.id ? "chip-on" : ""}`} onClick={() => onPick(l)} disabled={disabled}>
            {l.label}
          </button>
        ))}
      </div>
      <p className="mono faint">{ask ? "Tap a lane to pick it. " : ""}{laneNote(label)}</p>
    </section>
  );
}
