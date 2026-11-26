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
  /** solid is the one primary pill, outline the one outline pill, quiet the one underlined link. "gold" is kept so older screens still compile: it looks like outline. */
  variant?: "solid" | "outline" | "quiet" | "gold";
  size?: "normal" | "large";
  className?: string;
  children?: ReactNode;
}
/** React 19 passes `ref` as a plain prop, so a button that must be focused again (a menu's opener) can still be a kit Button. */
type AsButton = Common & Omit<ButtonHTMLAttributes<HTMLButtonElement>, keyof Common> & { href?: undefined; ref?: Ref<HTMLButtonElement> };
type AsLink = Common & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof Common> & { href: string };
export type ButtonProps = AsButton | AsLink;

export function Button(props: ButtonProps) {
  const { variant = "solid", size = "normal", className, children, ...rest } = props;
  const cls = cx("wr-btn", `wr-btn-${variant}`, size === "large" && "wr-btn-large", className);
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
