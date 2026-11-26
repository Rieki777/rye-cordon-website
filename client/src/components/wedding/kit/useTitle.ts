/*
 * The tab's title. The site's layout sets a title when the address changes,
 * and it runs after the page's own effects, so this sets it again once that
 * has happened (and again whenever the address changes, even when the title
 * itself does not). Private pages keep a neutral title from the server and
 * set their fuller one here, in the browser only.
 *
 * A part of a page that is a page of its own to the person reading it ("Where
 * your things go", "What your people will see") names the tab with
 * `useTitleOver`, which wins over the stage's title while it is shown and
 * gives the stage's title back when it goes.
 */

import { useEffect } from "react";
import { useLocation } from "wouter";

let over: string | null = null;
let base = "";

export function useTitle(title: string) {
  const [location] = useLocation();
  useEffect(() => {
    base = title;
    document.title = over ?? title;
    let live = true;
    queueMicrotask(() => {
      if (live) document.title = over ?? title;
    });
    return () => {
      live = false;
    };
  }, [title, location]);
}

/** A title that wins over the stage's own while this part is shown. */
export function useTitleOver(title: string) {
  const [location] = useLocation();
  useEffect(() => {
    over = title;
    document.title = title;
    let live = true;
    queueMicrotask(() => {
      if (live) document.title = title;
    });
    return () => {
      live = false;
      if (over === title) over = null;
      if (base) document.title = base;
    };
  }, [title, location]);
}
