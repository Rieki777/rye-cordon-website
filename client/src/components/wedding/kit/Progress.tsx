/** @jsxRuntime automatic @jsxImportSource react */
/*
 * A labeled bar with its value written out, so a screen reader hears
 * "Spots claimed, 12 of 40".
 */

import { useId } from "react";
import { cx } from "./cx";

export interface ProgressProps {
  label: string;
  value: number;
  max?: number;
  /** the words for the value; defaults to "value of max" */
  valueText?: string;
  className?: string;
}

export function Progress({ label, value, max = 100, valueText, className }: ProgressProps) {
  const id = useId();
  const safeMax = max > 0 ? max : 1;
  const now = Math.max(0, Math.min(safeMax, value));
  const text = valueText ?? `${now} of ${safeMax}`;
  return (
    <div className={cx("wr-progress", className)}>
      <div className="wr-progress-head">
        <span className="wr-label" id={id}>
          {label}
        </span>
        <span className="wr-progress-value">{text}</span>
      </div>
      <div className="wr-progress-track" role="progressbar" aria-labelledby={id} aria-valuemin={0} aria-valuemax={safeMax} aria-valuenow={now} aria-valuetext={text}>
        <div className="wr-progress-fill" style={{ width: `${(now / safeMax) * 100}%` }} />
      </div>
    </div>
  );
}
