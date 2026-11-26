/*
 * A small browser helper for the day's pages: notice a lost signal. Guarded,
 * and quiet when the browser does not offer it. (The screen-awake lock and
 * the buzz on a person's turn went with the phones in hand, 2026-11-26.)
 * No em dashes.
 */

import { useEffect, useState } from "react";

/** False when the browser says there is no network. */
export function useOnline(): boolean {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const sync = () => setOn(typeof navigator === "undefined" || navigator.onLine !== false);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);
  return on;
}
