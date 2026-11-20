// A few plain components for the review room (M1 1.7). The M1 plan named
// shadcn copied as source; shadcn needs Tailwind and Radix, which this page
// doesn't carry, so these three do the job with the room's own CSS
// (web/src/review/review.css). Neutral on purpose: the Divine Union look is
// being redesigned.
import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";

type Variant = "primary" | "approve" | "redo" | "kill" | "ghost";

export function Button({ variant = "ghost", className = "", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button type="button" className={`rr-btn rr-btn-${variant} ${className}`} {...rest} />;
}

/** Closes on Escape and on a tap outside. Focus moves in when it opens. */
function useDismiss(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", key);
    ref.current?.focus();
    return () => window.removeEventListener("keydown", key);
  }, [open, onClose]);
  return ref;
}

/** A sheet from the bottom on a phone, a side panel on a desk. */
export function Sheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useDismiss(open, onClose);
  if (!open) return null;
  return (
    <div className="rr-overlay" onClick={onClose}>
      <div className="rr-sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref} onClick={(e) => e.stopPropagation()}>
        <div className="rr-sheet-head">
          <h2>{title}</h2>
          <Button aria-label="Close" onClick={onClose}>
            Close
          </Button>
        </div>
        <div className="rr-sheet-body">{children}</div>
      </div>
    </div>
  );
}

export function Dialog({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useDismiss(open, onClose);
  if (!open) return null;
  return (
    <div className="rr-overlay rr-overlay-center" onClick={onClose}>
      <div className="rr-dialog" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref} onClick={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

/** The technical words behind a plain line, closed until Rye asks. */
export function Details({ text }: { text: string }) {
  return (
    <details className="rr-details">
      <summary>Details</summary>
      <pre>{text}</pre>
    </details>
  );
}

export function Chip({ tone = "plain", children, title }: { tone?: "plain" | "good" | "warn" | "bad" | "info"; children: ReactNode; title?: string }) {
  return (
    <span className={`rr-chip rr-chip-${tone}`} title={title}>
      {children}
    </span>
  );
}
