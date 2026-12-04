/*
 * Painting check: a painted page must show its painting.
 *
 * Six pages lost their watercolour for ten days because an opaque box (the body)
 * ended up over the painting, and nothing in the suite looks at what is painted.
 * This check measures what a person sees, so it holds whatever covers the painting
 * (a body, a wrapper, a new overlay) and whatever page is added:
 *
 *   1. the painting element ([data-painting], set by ScrollPainting and ParallaxPage) exists;
 *   2. its image has loaded (an <img> with pixels, or every background-image it paints);
 *   3. hiding it changes what is on screen. A painting that nothing covers changes
 *      at least a few percent of the screen when it goes; a covered one changes none.
 *
 * Pages that carry their own ground instead of a painting (the wedding rite, the
 * land designer, the book reader) are named in NO_PAINTING. A painted page that is
 * not named there fails when its painting is missing, so a page cannot lose its
 * painting quietly, and a new page without one has to be named on purpose.
 *
 * Used by scripts/a11y.mjs on every route at both widths. To run only this:
 *   A11Y_PAINTING_ONLY=1 node scripts/a11y.mjs http://localhost:3000
 */

export const PAINTING = process.env.PAINTING_SELECTOR || "[data-painting]";

/** routes (path without query) that have their own ground and no painting by design */
const NO_PAINTING = [
  /^\/book\/[^/]+$/, // the book reader: a page of its own
  /^\/games\/wedding(\/|$)/, // the wedding rite
  /^\/w(\/|$)/, // the wedding, created or opened
  /^\/space(\/|$)/, // Space of Love: the land designer and its library
];

/** the least share of the screen that must change when the painting is hidden */
const MIN_CHANGED = 0.02;

export const hasNoPainting = (route) => NO_PAINTING.some((re) => re.test(route.split("?")[0]));

/** the share of pixels that differ between two PNG screenshots, decoded in the page */
async function changedShare(page, a, b) {
  return page.evaluate(
    async ([pa, pb]) => {
      const bitmap = async (b64) => {
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        return createImageBitmap(new Blob([bytes], { type: "image/png" }));
      };
      const [ia, ib] = await Promise.all([bitmap(pa), bitmap(pb)]);
      const draw = (img) => {
        const c = document.createElement("canvas");
        c.width = img.width;
        c.height = img.height;
        const ctx = c.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, c.width, c.height).data;
      };
      const da = draw(ia);
      const db = draw(ib);
      let n = 0;
      for (let i = 0; i < da.length; i += 4) {
        if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 24) n++;
      }
      return n / (da.length / 4);
    },
    [a.toString("base64"), b.toString("base64")],
  );
}

/**
 * Check the page as it is now (loaded, settled, scrolled to the top).
 * Pushes a line onto `failures` for each way the painting is covered or missing.
 */
export async function checkPainting(page, route, label, failures) {
  const found = await page.locator(PAINTING).count();
  if (hasNoPainting(route)) {
    if (found) failures.push(`${label}: painting check: ${route} is listed as having no painting but has one, so take it off NO_PAINTING in scripts/painting-check.mjs`);
    return;
  }
  if (!found) {
    failures.push(`${label}: painting missing: nothing matches ${PAINTING}. If this page has its own ground and no painting, name it in NO_PAINTING in scripts/painting-check.mjs`);
    return;
  }

  // the image has loaded
  const loaded = await page.evaluate(
    async ([sel]) => {
      const root = document.querySelector(sel);
      const problems = [];
      const urls = [];
      for (const img of root.querySelectorAll("img")) {
        if (!img.complete || img.naturalWidth === 0) problems.push(`img ${img.currentSrc || img.src || "(no source)"} has not loaded`);
        else urls.push("img");
      }
      for (const el of [root, ...root.querySelectorAll("*")]) {
        for (const m of getComputedStyle(el).backgroundImage.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
          const ok = await new Promise((resolve) => {
            const i = new Image();
            const t = setTimeout(() => resolve(false), 10000);
            i.onload = () => { clearTimeout(t); resolve(i.naturalWidth > 0); };
            i.onerror = () => { clearTimeout(t); resolve(false); };
            i.src = m[1];
          });
          if (ok) urls.push(m[1]);
          else problems.push(`background image ${m[1]} has not loaded`);
        }
      }
      if (!urls.length && !problems.length) problems.push("it holds no image at all");
      return problems;
    },
    [PAINTING],
  );
  for (const p of loaded) failures.push(`${label}: painting not loaded: ${p}`);

  // nothing opaque covers it: hide it and see how much of the screen changes
  const before = await page.screenshot();
  await page.addStyleTag({ content: `${PAINTING} { visibility: hidden !important; }` }).then(async (tag) => {
    const after = await page.screenshot();
    await tag.evaluate((el) => el.remove());
    const share = await changedShare(page, before, after);
    if (share < MIN_CHANGED) {
      failures.push(`${label}: painting covered: hiding it changes ${(share * 100).toFixed(2)}% of what is on screen (a visible painting changes at least ${MIN_CHANGED * 100}%)`);
    }
    if (process.env.PAINTING_VERBOSE) console.log(`${label}: painting changes ${(share * 100).toFixed(1)}% of the screen`);
  });
}
