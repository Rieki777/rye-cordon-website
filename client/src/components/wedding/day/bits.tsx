/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Pieces the wedding day uses and the kit does not have: a very large button
 * for a thumb at dawn, and a calm one-line message for a lost signal. All
 * styling is Tailwind classes, so nothing in the shared stylesheet changes.
 */

import type { ButtonHTMLAttributes, ReactNode } from "react";

const RING = "focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#1F4A4A]";

const TONES = {
  forest: "bg-[#2F5236] text-[#FBF6EA] border-[#2F5236] hover:bg-[#234029]",
  cream: "bg-[#FFFDF6] text-[#234029] border-[#2F5236] hover:bg-[#E4EDD6]",
  gold: "bg-[#FFF4C9] text-[#2B2419] border-[#B8741A] hover:bg-[#FFEDAA]",
} as const;

interface BigProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> {
  tone?: keyof typeof TONES;
  /** "huge" is the one big button of a screen; "large" is a smaller tool */
  size?: "huge" | "large";
  className?: string;
}

/** A very large button. Always a real <button>. */
export function Big({ tone = "forest", size = "huge", className = "", type = "button", children, ...rest }: BigProps) {
  const sz = size === "huge" ? "min-h-[84px] text-[1.5rem] sm:min-h-[96px] sm:text-[1.75rem] rounded-[20px]" : "min-h-[56px] text-[1.1rem] rounded-[14px]";
  return (
    <button
      type={type}
      className={`flex w-full cursor-pointer items-center justify-center border-2 px-5 py-3 text-center font-semibold leading-tight disabled:cursor-not-allowed disabled:opacity-60 ${sz} ${TONES[tone]} ${RING} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

/** A quiet text button, such as "go back a step". Still 44 px tall. */
export function Quiet({ className = "", type = "button", children, ...rest }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> & { className?: string; children: ReactNode }) {
  return (
    <button
      type={type}
      className={`inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-md bg-transparent px-3 text-[1rem] text-[#4A3F30] underline decoration-[#B9A77F] underline-offset-4 hover:bg-[#E4EDD6] ${RING} ${className}`}
      {...rest}
    >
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
  return <p className={`m-0 [font-family:var(--wr-mono)] text-[0.75rem] font-medium uppercase tracking-[0.12em] text-[#5C4A2E] ${className}`}>{children}</p>;
}
