/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Buttons. A real <button>, or a real <a> when given an href. A link that
 * starts with "/" moves around the site without a page load; anything else
 * is a plain link.
 */

import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { Link } from "wouter";
import { cx } from "./cx";

interface Common {
  /**
   * solid is the one primary pill (forest, mono caps, the tan offset shadow), outline the same pill outlined,
   * quiet the one underlined serif link. "gold" is the outline pill in sentence case, for a long offer such as
   * "Want the Siberian cedar guild?". A mono-caps label never wraps: a label too long for a pill takes
   * `sentence` (or quiet) instead.
   */
  variant?: "solid" | "outline" | "quiet" | "gold";
  /** the pill in sentence case and the serif, for a label too long to stand in caps on one line */
  sentence?: boolean;
  size?: "normal" | "large";
  className?: string;
  children?: ReactNode;
}
/** React 19 passes `ref` as a plain prop, so a button that must be focused again (a menu's opener) can still be a kit Button. */
type AsButton = Common & Omit<ButtonHTMLAttributes<HTMLButtonElement>, keyof Common> & { href?: undefined; ref?: Ref<HTMLButtonElement> };
type AsLink = Common & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof Common> & { href: string };
export type ButtonProps = AsButton | AsLink;

export function Button(props: ButtonProps) {
  const { variant = "solid", size = "normal", sentence, className, children, ...rest } = props;
  const cls = cx("wr-btn", `wr-btn-${variant}`, size === "large" && "wr-btn-large", sentence && "wr-btn-sentence", className);
  if (props.href !== undefined) {
    const { href, ...a } = rest as Omit<AsLink, keyof Common>;
    const inApp = href.startsWith("/") && !href.startsWith("//") && !a.target && a.download === undefined;
    if (inApp) {
      return (
        <Link href={href} className={cls} {...a}>
          {children}
        </Link>
      );
    }
    return (
      <a href={href} className={cls} {...a}>
        {children}
      </a>
    );
  }
  const { type = "button", ...b } = rest as Omit<AsButton, keyof Common>;
  return (
    <button type={type} className={cls} {...b}>
      {children}
    </button>
  );
}

/** Buttons side by side, wrapping on a phone. */
export function ButtonRow({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("wr-btnrow", className)}>{children}</div>;
}
