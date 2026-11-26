/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Pieces the wedding day uses and the kit does not have: a very large button
 * for a thumb at dawn (the kit's pill, made big), and a calm one-line
 * message for a lost signal.
 */

import type { ButtonHTMLAttributes, ReactNode } from "react";

/* the kit's own pills: forest is the primary pill, cream and gold the outline pill */
const TONES = {
  forest: "wr-btn-solid",
  cream: "wr-btn-outline",
  gold: "wr-btn-outline",
} as const;

interface BigProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> {
  tone?: keyof typeof TONES;
  /** "huge" is the one big button of a screen; "large" is a smaller tool */
  size?: "huge" | "large";
  className?: string;
}

/** A very large button: the kit's pill, full width and thumb tall. Always a real <button>. */
export function Big({ tone = "forest", size = "huge", className = "", type = "button", children, ...rest }: BigProps) {
  return (
    <button type={type} className={`wr-btn wr-btn-day ${size === "huge" ? "wr-btn-day-huge" : ""} ${TONES[tone]} ${className}`} {...rest}>
      {children}
    </button>
  );
}

/** A quiet text button, such as "go back a step": the kit's quiet link. Still 44 px tall. */
export function Quiet({ className = "", type = "button", children, ...rest }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> & { className?: string; children: ReactNode }) {
  return (
    <button type={type} className={`wr-btn wr-btn-quiet ${className}`} {...rest}>
      {children}
    </button>
  );
}

/** One calm line when the signal is gone. The last known screen stays underneath. */
export function OfflineLine() {
  return (
    <p role="status" className="my-3 rounded-lg border-[1.5px] border-[#B9A77F] bg-[#FFFDF6] px-3 py-2 text-[1rem] text-[#2B2419]">
      No signal just now. This is what we last knew, and it may be a little behind. Your printed pages have everything you need.
    </p>
  );
}

/** The small mono label used over a block. */
export function Label({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`m-0 [font-family:var(--wr-mono)] text-[0.8rem] font-medium uppercase tracking-[0.12em] text-[#5C4A2E] ${className}`}>{children}</p>;
}
