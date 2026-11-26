/** @jsxRuntime automatic @jsxImportSource react */
/*
 * A checkbox that changes something on the server (lane SETTLE): it shows
 * the new choice at once, while the change is on its way, and falls back to
 * what the server holds if the change did not go through.
 */

import { useState, type ReactNode } from "react";
import { Check } from "@/components/wedding/kit";

export function LiveCheck({ label, hint, checked, disabled, className, onSet }: { label: ReactNode; hint?: ReactNode; checked: boolean; disabled?: boolean; className?: string; onSet: (on: boolean) => Promise<unknown> }) {
  const [want, setWant] = useState<boolean | null>(null);
  return (
    <Check
      label={label}
      hint={hint}
      className={className}
      checked={want ?? checked}
      disabled={disabled && want === null}
      onChange={async (e) => {
        const on = e.target.checked;
        setWant(on);
        try {
          await onSet(on);
        } finally {
          setWant(null);
        }
      }}
    />
  );
}
