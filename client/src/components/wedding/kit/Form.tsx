/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The form pieces. Field, TextArea and Select share one shell that links the
 * label, the hint and the error to the control with real ids, so a screen
 * reader reads all three. Segmented is a short row of choices, each a button
 * that says whether it is pressed, and none of them has to be.
 */

import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cx } from "./cx";

/*
 * A form sent with something missing goes to it: the first field to mend comes into view, with the cursor in it and its
 * line read out. One listener for every form made of these pieces, so a long form never seems to do nothing.
 */
if (typeof document !== "undefined")
  document.addEventListener("submit", (e) => {
    const form = e.target;
    // two frames: the press has been answered and the answer is on the page
    if (form instanceof HTMLElement && form.closest(".wr")) requestAnimationFrame(() => requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()));
  });

interface Shell {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  id?: string;
  className?: string;
}

function FieldShell({ label, hint, error, id, className, control }: Shell & { control: (p: { id: string; "aria-describedby"?: string; "aria-invalid"?: true }) => ReactNode }) {
  const auto = useId();
  const cid = id ?? `f${auto.replace(/:/g, "")}`;
  const hintId = hint ? `${cid}-hint` : undefined;
  const errId = error ? `${cid}-err` : undefined;
  const described = [hintId, errId].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cx("wr-field", className)}>
      <label className="wr-label" htmlFor={cid}>
        {label}
      </label>
      {hint ? (
        <p className="wr-hint" id={hintId}>
          {hint}
        </p>
      ) : null}
      {control({ id: cid, "aria-describedby": described, "aria-invalid": error ? true : undefined })}
      {error ? (
        <p className="wr-error" id={errId} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export type FieldProps = Shell & Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "className" | "children">;

/** A label over a one line input. */
export function Field({ label, hint, error, id, className, ...input }: FieldProps) {
  return <FieldShell label={label} hint={hint} error={error} id={id} className={className} control={(p) => <input className="wr-input" {...input} {...p} />} />;
}

export type TextAreaProps = Shell & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "id" | "className" | "children">;

export function TextArea({ label, hint, error, id, className, rows = 4, ...area }: TextAreaProps) {
  return <FieldShell label={label} hint={hint} error={error} id={id} className={className} control={(p) => <textarea className="wr-input" rows={rows} {...area} {...p} />} />;
}

export type SelectProps = Shell &
  Omit<SelectHTMLAttributes<HTMLSelectElement>, "id" | "className" | "children"> & {
    options?: { value: string; label: string }[];
    children?: ReactNode;
  };

export function Select({ label, hint, error, id, className, options, children, ...sel }: SelectProps) {
  return (
    <FieldShell
      label={label}
      hint={hint}
      error={error}
      id={id}
      className={className}
      control={(p) => (
        <select className="wr-input" {...sel} {...p}>
          {options?.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
          {children}
        </select>
      )}
    />
  );
}

export interface CheckProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "children"> {
  label: ReactNode;
  hint?: ReactNode;
}

/** A checkbox with its words beside it. The whole line is the target. */
export function Check({ label, hint, className, id, ...input }: CheckProps) {
  const auto = useId();
  const cid = id ?? `c${auto.replace(/:/g, "")}`;
  const hintId = hint ? `${cid}-hint` : undefined;
  return (
    <label className={cx("wr-check", className)} htmlFor={cid}>
      <input type="checkbox" id={cid} aria-describedby={hintId} {...input} />
      <span className="wr-check-text">
        <span>{label}</span>
        {hint ? (
          <span className="wr-hint" id={hintId}>
            {hint}
          </span>
        ) : null}
      </span>
    </label>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  /** a small line under the label */
  sub?: string;
  /** what a screen reader says when the visible label is not enough */
  ariaLabel?: string;
}

export interface SegmentedProps<T extends string> {
  /** names the group, such as "Each of you is" */
  label: string;
  options: SegmentedOption<T>[];
  /** undefined while nothing is chosen */
  value: T | undefined;
  onChange: (value: T) => void;
  /** keep the label for screen readers only */
  hideLabel?: boolean;
  /**
   * Said under the row when a choice is missing. A form sent without it takes the focus to the row itself, never to
   * one of its choices, so a second Enter chooses nothing for anyone.
   */
  error?: ReactNode;
  className?: string;
}

/** Two to five choices in a row. Each is a button with aria-pressed. */
export function Segmented<T extends string>({ label, options, value, onChange, hideLabel, error, className }: SegmentedProps<T>) {
  const id = useId();
  const errId = error ? `${id}-err` : undefined;
  return (
    <div className={cx("wr-seg", className)} role="group" aria-labelledby={id} aria-describedby={errId} aria-invalid={error ? true : undefined} tabIndex={error ? -1 : undefined}>
      <span id={id} className={cx("wr-seg-legend", hideLabel && "sr-only")} style={{ flexBasis: "100%" }}>
        {label}
      </span>
      <div className="wr-seg-row">
        {options.map((o) => (
          <button key={o.value} type="button" className="wr-seg-btn" aria-pressed={value === o.value} aria-label={o.ariaLabel} onClick={() => onChange(o.value)}>
            {o.label}
            {o.sub ? <span className="wr-seg-sub">{o.sub}</span> : null}
          </button>
        ))}
      </div>
      {error ? (
        <p className="wr-error" id={errId} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
