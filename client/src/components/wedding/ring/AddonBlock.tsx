/** @jsxRuntime automatic @jsxImportSource react */
/*
 * One deeper teaching, laid out the same way everywhere it appears: the
 * words from copy.ts, "A way to try it", the closed canon panel, and a
 * checkbox to keep it with the wedding. Every paragraph comes from copy.ts
 * and canon.ts untouched. The checkbox is only ever ticked by the couple.
 */

import type { ReactNode } from "react";
import { CanonPanel, Check } from "@/components/wedding/kit";
import type { AddonCopy } from "@shared/wedding/copy";

export interface AddonBlockProps {
  addon: AddonCopy;
  /** with these two the block shows "Keep this with our wedding" */
  checked?: boolean;
  onToggle?: (on: boolean) => void;
  disabled?: boolean;
  /** the words beside the checkbox. A land design says "design" where a wedding says "wedding". The person is "you": the app is the only "I". */
  keepLabel?: string;
  /** shown between the practice and the canon panel (the kin words) */
  extra?: ReactNode;
}

export function AddonBlock({ addon, checked, onToggle, disabled, extra, keepLabel = "Keep this with your wedding" }: AddonBlockProps) {
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0">{addon.ours}</p>
      <div>
        <p className="wr-label m-0">A way to try it</p>
        <p className="m-0 mt-1">{addon.practice}</p>
      </div>
      {extra}
      <CanonPanel panel={addon.canon} />
      {onToggle ? (
        <Check label={keepLabel} checked={!!checked} disabled={disabled} onChange={(e) => onToggle(e.target.checked)} />
      ) : null}
    </div>
  );
}
