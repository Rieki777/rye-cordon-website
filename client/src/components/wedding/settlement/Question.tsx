/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The words of a question that takes the place of the button that opened it
 * ("Call this off?", "Leave it?", "Remove it?"). The button leaves the page as
 * the question comes, so the question takes the focus: a keyboard goes on from
 * there, and a screen reader says it. Whoever draws it gives the focus back to
 * the button when the answer is to keep things as they are.
 */

import { useEffect, useRef, type ReactNode } from "react";

export function Question({ children }: { children: ReactNode }) {
  const ask = useRef<HTMLParagraphElement>(null);
  useEffect(() => ask.current?.focus(), []);
  return (
    <p ref={ask} tabIndex={-1} className="m-0 outline-offset-4">
      {children}
    </p>
  );
}

/** Focus the button with this id once it is back on the page. */
export const backTo = (id: string) => window.setTimeout(() => document.getElementById(id)?.focus(), 0);
