/*
 * Marked words from a data file, drawn: **bold**, _slanted_ and [linked](/here)
 * (lib/blogHeadings.ts reads them). For pages whose words the server prints
 * too, so both read from one place. A link inside the site stays in the app.
 */

import { Fragment, type ReactNode } from "react";
import { Link } from "wouter";
import { inline, type Inline } from "@/lib/blogHeadings";

const draw = (parts: Inline[], link: string): ReactNode =>
  parts.map((p, i) => {
    if (p.kind === "text") return <Fragment key={i}>{p.text}</Fragment>;
    if (p.kind === "br") return <br key={i} />;
    if (p.kind === "link")
      return p.href.startsWith("/") ? (
        <Link key={i} href={p.href} className={link}>
          {draw(p.children, link)}
        </Link>
      ) : (
        <a key={i} href={p.href} target="_blank" rel="noopener noreferrer" className={link}>
          {draw(p.children, link)}
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      );
    const Mark = p.kind;
    return <Mark key={i}>{draw(p.children, link)}</Mark>;
  });

/** `link` is the class its links wear */
export default function Words({ children, link = "" }: { children: string; link?: string }) {
  return <>{draw(inline(children), link)}</>;
}
