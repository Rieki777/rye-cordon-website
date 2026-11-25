/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Gentle messages: an empty state with a line and an optional action, and a
 * notice that is good news, a question, or something to take care over.
 */

import type { ReactNode } from "react";
import { cx } from "./cx";

export function Empty({ children, action, className }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cx("wr-empty", className)}>
      <p>{children}</p>
      {action ? (
        <div className="wr-btnrow" style={{ justifyContent: "center" }}>
          {action}
        </div>
      ) : null}
    </div>
  );
}

const TITLE: Record<"good" | "ask" | "care", string> = { good: "Good", ask: "To decide", care: "Take care" };

export interface NoticeProps {
  tone?: "good" | "ask" | "care";
  /** a small heading; pass false for none */
  title?: ReactNode | false;
  children: ReactNode;
  className?: string;
}

export function Notice({ tone = "good", title, children, className }: NoticeProps) {
  const head = title === undefined ? TITLE[tone] : title;
  return (
    <div className={cx("wr-notice", `wr-notice-${tone}`, className)} role="note">
      {head ? <p className="wr-notice-title">{head}</p> : null}
      <div className="wr-notice-body">{children}</div>
    </div>
  );
}
