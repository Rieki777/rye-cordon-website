/*
 * The tab's title. The site's layout sets a title when the address changes,
 * and it runs after the page's own effects, so this sets it again once that
 * has happened. Private pages keep a neutral title from the server and set
 * their fuller one here, in the browser only.
 */

import { useEffect } from "react";

export function useTitle(title: string) {
  useEffect(() => {
    document.title = title;
    let live = true;
    queueMicrotask(() => {
      if (live) document.title = title;
    });
    return () => {
      live = false;
    };
  }, [title]);
}
