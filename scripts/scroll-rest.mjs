/*
 * The living ground takes no tap that comes within 120 ms of a scroll: that tap stops a fling
 * (client/src/components/living/LivingGround.tsx). On a slow machine a scroll's event can come long after the scroll itself,
 * so a check that waits a fixed time and then taps can be ignored, and rightly. These two wait for the scroll itself, and say
 * what the page heard when a tap still does nothing.
 *
 *   await watchTaps(ctx);              before the first page opens
 *   await scrollRest(page);            before a spot is chosen and tapped
 *   await page.touchscreen.tap(x, y);
 *   await tapSays(page, x, y);         why nothing came of it
 */

/** keep, in every page of this context, when it last scrolled and which presses reached it */
export const watchTaps = (ctx) =>
  ctx.addInitScript(() => {
    const seen = (window.__taps = { scrolls: 0, last: null, y: 0, events: [] });
    // the page itself, or a page's own scroller: the scrolls the living ground goes by
    const moves = (e) => e.target === document || (e.target instanceof Element && e.target.matches("[data-journey]"));
    window.addEventListener(
      "scroll",
      (e) => {
        if (!moves(e)) return;
        seen.scrolls++;
        seen.last = performance.now();
        if (e.target === document) seen.y = window.scrollY;
      },
      { capture: true, passive: true },
    );
    for (const type of ["pointerdown", "pointerup", "pointercancel", "click"])
      window.addEventListener(
        type,
        (e) => {
          // a new press: what the one before it did no longer matters
          if (type === "pointerdown") seen.events = [];
          seen.events.push({ type, at: e.timeStamp, sinceScroll: seen.last === null ? null : e.timeStamp - seen.last });
        },
        { capture: true, passive: true },
      );
  });

/** wait until the page has heard of every scroll, and none has come for `quiet` ms; after `most` ms it throws, and says which it was */
export async function scrollRest(page, quiet = 400, most = 15000) {
  const look = () =>
    page.evaluate(() => {
      const { scrolls, last, y } = window.__taps;
      return { scrolls, since: last === null ? Infinity : performance.now() - last, owed: Math.abs(window.scrollY - y) > 0.5, y: Math.round(window.scrollY), heard: Math.round(y) };
    });
  const end = Date.now() + most;
  for (;;) {
    const s = await look();
    if (!s.owed && s.since >= quiet) return;
    if (Date.now() > end)
      throw new Error(
        `${new URL(page.url()).pathname}: the page did not come to rest in ${most / 1000} s: it stands at ${s.y}, ` +
          (s.scrolls ? `and the last of its ${s.scrolls} scroll events came ${Math.round(s.since)} ms ago, at ${s.heard}` : "and no scroll event has come"),
      );
    await page.waitForTimeout(50);
  }
}

/** what the page heard of the last tap, and what it says of the spot now */
export const tapSays = (page, x, y) =>
  page.evaluate(
    ([x, y]) => {
      const { events, last, scrolls } = window.__taps;
      const ms = (n) => `${Math.round(n)} ms`;
      const heard = events.map((e) => `${e.type} ${e.sinceScroll === null ? "with no scroll before it" : e.sinceScroll < 0 ? `${ms(-e.sinceScroll)} before a scroll was heard` : `${ms(e.sinceScroll)} after the last scroll`}`);
      return `the page heard ${heard.length ? heard.join(", ") : "no press at all"}; its last scroll was ${last === null ? "never" : `${ms(performance.now() - last)} ago`}, of ${scrolls}; would(${x}, ${y}) now says ${window.__lg?.would(x, y) ?? "nothing: no living ground"}`;
    },
    [x, y],
  );
