/*
 * Move focus to a heading that is about to appear. Steps and spreads fade
 * out before the next one mounts, so a fixed delay often finds the old
 * heading, or none, and focus falls to the page. This waits (up to 1.5 s)
 * for a match that wasn't there when it was called, then focuses it; if the
 * same element stays (it was only re-rendered), it focuses that.
 */
export function focusNew(selector: string, timeout = 1500) {
  const before = new Set(document.querySelectorAll(selector));
  const start = performance.now();
  const tick = () => {
    const all = Array.from(document.querySelectorAll<HTMLElement>(selector)).filter((el) => el.isConnected);
    const fresh = all.find((el) => !before.has(el));
    const done = performance.now() - start >= timeout;
    const target = fresh ?? (done ? all[0] : undefined);
    if (target) {
      target.focus({ preventScroll: true });
      return;
    }
    if (!done) window.setTimeout(tick, 40);
  };
  window.setTimeout(tick, 40);
}
