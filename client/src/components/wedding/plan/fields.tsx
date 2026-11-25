/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Fields that save when you leave them. Each keeps what you type until you
 * tab away or press Enter, then sends one change. A change from the other
 * partner arrives in the field only while you are not typing in it.
 */

import type { ReactNode } from "react";
import { Field, TextArea } from "@/components/wedding/kit";
import { useDraft, useNumberDraft } from "./hooks";

export function DraftField({ label, hint, value, onSave, maxLength, placeholder, className }: { label: ReactNode; hint?: ReactNode; value: string; onSave: (v: string) => void; maxLength?: number; placeholder?: string; className?: string }) {
  const d = useDraft(value, (t) => {
    onSave(t.trim());
  });
  return <Field label={label} hint={hint} className={className} maxLength={maxLength} placeholder={placeholder} autoComplete="off" {...d} />;
}

/** Like DraftField, but an empty text is refused (a label must say something). */
export function RequiredField({ label, hint, value, onSave, maxLength }: { label: ReactNode; hint?: ReactNode; value: string; onSave: (v: string) => void; maxLength?: number }) {
  const d = useDraft(value, (t) => {
    const v = t.trim();
    if (!v) return false;
    onSave(v);
  });
  return <Field label={label} hint={hint} maxLength={maxLength} autoComplete="off" {...d} />;
}

export function DraftArea({ label, hint, value, onSave, maxLength, rows = 3 }: { label: ReactNode; hint?: ReactNode; value: string; onSave: (v: string) => void; maxLength?: number; rows?: number }) {
  const d = useDraft(value, (t) => {
    onSave(t.trim());
  });
  const { onKeyDown: _ignored, ...rest } = d;
  return <TextArea label={label} hint={hint} rows={rows} maxLength={maxLength} {...rest} />;
}

export function NumberField({
  label,
  hint,
  value,
  onSave,
  min = 0,
  max = 100000,
  step = 1,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  value: number;
  onSave: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  className?: string;
}) {
  const d = useNumberDraft(value, onSave, { min, max });
  return <Field label={label} hint={hint} className={className} type="number" inputMode="decimal" min={min} max={max} step={step} {...d} />;
}
