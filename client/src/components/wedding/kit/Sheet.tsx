/** @jsxRuntime automatic @jsxImportSource react */
/*
 * A sheet: it rises from the bottom on a phone and becomes a side panel on a
 * wide screen. It is a native modal <dialog>, so the browser traps focus
 * inside it, Escape closes it, and everything behind it is inert. When it
 * closes, focus goes back to whatever opened it.
 */

import { useEffect, useRef, useId, type ReactNode } from "react";
import { X } from "lucide-react";
import { cx } from "./cx";

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children?: ReactNode;
  /** buttons pinned under the content */
  footer?: ReactNode;
  className?: string;
}

export function Sheet({ open, onClose, title, children, footer, className }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const server = typeof document === "undefined";

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (typeof dlg.showModal === "function") dlg.showModal();
      else dlg.setAttribute("open", "");
      const was = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = was;
      };
    }
    if (!open && dlg.open) {
      dlg.close();
      opener.current?.focus();
      opener.current = null;
    }
  }, [open]);

  // if the page unmounts the sheet while it is open, give focus back and free the scroll
  useEffect(
    () => () => {
      const dlg = ref.current;
      if (dlg?.open) dlg.close();
      opener.current?.focus();
    },
    [],
  );

  return (
    <dialog
      ref={ref}
      className={cx("wr-sheet", className)}
      aria-labelledby={titleId}
      open={server && open ? true : undefined}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (open) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {open ? (
        <div className="wr-sheet-panel">
          <div className="wr-sheet-head">
            <h2 className="wr-sheet-title" id={titleId}>
              {title}
            </h2>
            <button type="button" className="wr-btn wr-btn-quiet" onClick={onClose}>
              <X aria-hidden size={16} />
              Close
            </button>
          </div>
          <div className="wr-sheet-body">{children}</div>
          {footer ? <div className="wr-sheet-foot">{footer}</div> : null}
        </div>
      ) : null}
    </dialog>
  );
}
