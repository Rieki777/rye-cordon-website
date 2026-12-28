/*
 * The design stage's tools and palette, pressed through the real screens: each of
 * the five More tools (A row, An area, A line, A child's tree, A note) from its
 * button to a stored item to what the map draws, and one thing from every palette
 * group. Called by scripts/wedding-e2e.mjs (a wedding) and scripts/space-e2e.mjs
 * (an open design), each with a design it has already made, so this file makes
 * no design of its own: DESIGN COUNT 0. It runs once on the screen the caller
 * gives it, then once more on the other size (a phone after a desktop, a desktop
 * after a phone) in a second browser that holds the same design's cookie.
 *
 * Every check reads what the server stored (the API, as a comment says where)
 * and what the map draws, and puts the design back as it found it: whatever a
 * check adds is taken away again through the API, so the caller's design is the
 * same after this as before. A check that would pass with nothing made is a
 * defect in the check: each one first proves a new thing is there.
 *
 *   await checkTools({ ctx, page, sid }, "Z wedding");
 */

import { mkdirSync, writeFileSync } from "fs";
import { ACT_MS, BASE, DESK, FRESH, NoCase, PHONE, check as kitCheck, closeDetails, detailSheet, mapSvg, must, openLandPanel, openTab, person, press, ready, SHOTS, until, viewOf, webkit } from "./e2e-kit.mjs";

/* ------------------------------------------------------------------ helpers */

/** E2E_TOOLS_ONLY=<pattern> runs only the checks whose names match it (case aside), while working on one. */
const ONLY = process.env.E2E_TOOLS_ONLY ? new RegExp(process.env.E2E_TOOLS_ONLY, "i") : null;
/** how many checks this file has run (not filtered out), so a caller that ran none can say so */
let ran = 0;
const check = (name, page, fn) => {
  if (ONLY && !ONLY.test(name)) return Promise.resolve(true);
  ran++;
  return kitCheck(name, page, fn);
};

/**
 * How long any one screen change may take before a check gives up. CI runs these scripts on a machine 12 to 16 times
 * slower than a desk machine, and the design map alone has taken 9.7 s to show there: a short budget would only flake.
 */
const WAIT = 30000;

const itemsOf = async (ctx, sid) => (await viewOf(ctx, sid)).plan.items;

/** Through the API, to put the design back as it was: one step as the partner. */
async function apiDo(ctx, sid, step) {
  const r = await ctx.request.post(`${BASE}/api/w/do`, { data: step, headers: { "X-Wedding": sid, ...FRESH } });
  must(r.ok(), `${step.step} answered ${r.status()}`);
  return r.json().catch(() => ({}));
}

/** Take away everything this check added (through the API), so the caller's design is as it was. */
async function putBack(ctx, sid, beforeIds, beforeNotes) {
  const v = await viewOf(ctx, sid);
  for (const it of v.plan.items) if (!beforeIds.has(it.id)) await apiDo(ctx, sid, { step: "item.remove", id: it.id }).catch(() => {});
  if (beforeNotes) for (const n of v.plan.notes) if (!beforeNotes.has(n.id)) await apiDo(ctx, sid, { step: "note.remove", id: n.id }).catch(() => {});
}

const near = (a, b, m) => !!a && !!b && Math.hypot(a.x - b.x, a.y - b.y) <= m;
const fmt = (p) => (p ? `${Math.round(p.x * 10) / 10},${Math.round(p.y * 10) / 10}` : "none");

function inPoly(poly, p) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
const polyOf = (land) => (land.boundary?.length >= 3 ? land.boundary : [{ x: 0, y: 0 }, { x: land.widthM, y: 0 }, { x: land.widthM, y: land.depthM }, { x: 0, y: land.depthM }]);
const onLand = (land, p) => inPoly(polyOf(land), p);

/**
 * Up to `n` places inside the line, in meters, on the map as it is on the screen, each at least `apart` meters from
 * the others and `avoid`. The barest come first: nothing answers a finger within about 12 px, then nothing answers
 * at the point itself, then anything (a books layout's forest covers most of a hectare, and a placing tool takes a
 * tap on top of a thing as a tap on the land). `bare` asks for nothing at the point itself (a note, which a tap on a
 * thing would pin to the thing). Read from the page as drawn.
 */
async function bareSpots(page, land, n = 1, { apart = 8, margin = 3, avoid = [], bare = false } = {}) {
  const svg = mapSvg(page);
  await svg.evaluate((e) => e.scrollIntoView({ block: "nearest" }));
  const spots = await svg.evaluate(
    (e, { poly, margin, n, apart, avoid, bare: need }) => {
      const vb = e.viewBox.baseVal;
      const ctm = e.getScreenCTM();
      const r = e.getBoundingClientRect();
      const inside = (p) => {
        let c = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          if (poly[i].y > p.y !== poly[j].y > p.y && p.x < ((poly[j].x - poly[i].x) * (p.y - poly[i].y)) / (poly[j].y - poly[i].y) + poly[i].x) c = !c;
        }
        return c;
      };
      // the distance to the line itself, side by side, not only to its corners
      const edge = (p) => {
        let best = Infinity;
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i];
          const b = poly[(i + 1) % poly.length];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
          best = Math.min(best, Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y));
        }
        return best;
      };
      const xs = poly.map((q) => q.x);
      const ys = poly.map((q) => q.y);
      const step = Math.max(0.2, (Math.max(...xs) - Math.min(...xs)) / 70);
      const found = [];
      for (let x = Math.min(...xs); x <= Math.max(...xs); x += step) {
        for (let y = Math.min(...ys); y <= Math.max(...ys); y += step) {
          const p = { x, y };
          if (!inside(p) || edge(p) < margin) continue;
          const q = new DOMPoint(x, y).matrixTransform(ctm);
          const cx = q.x;
          const cy = q.y;
          if (cx < 2 || cy < 2 || cx > window.innerWidth - 2 || cy > window.innerHeight - 2) continue;
          const top = document.elementFromPoint(cx, cy);
          if (!top || !e.contains(top)) continue;
          const hitAt = (dx, dy) => document.elementsFromPoint(cx + dx, cy + dy).some((el) => el.closest("[data-hit]"));
          const here = !hitAt(0, 0);
          const clear = here && [[12, 0], [-12, 0], [0, 12], [0, -12]].every(([dx, dy]) => !hitAt(dx, dy));
          const score = clear ? 2 : here ? 1 : 0;
          if (need && !here) continue;
          found.push({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, e: edge(p), score });
        }
      }
      found.sort((a, b) => b.score - a.score || b.e - a.e);
      const out = [];
      for (const f of found) {
        if ([...out, ...avoid].every((o) => Math.hypot(o.x - f.x, o.y - f.y) >= apart)) out.push(f);
        if (out.length >= n) break;
      }
      return out;
    },
    { poly: polyOf(land), margin, n, apart, avoid, bare },
  );
  must(spots.length >= n, `the map has ${spots.length} ${bare ? "bare " : ""}places on the screen to tap, ${n} wanted`);
  return spots;
}

/** Where a place in meters is on the screen. */
async function screenOf(page, m) {
  const svg = mapSvg(page);
  // through the map's own transform, the way the app reads a tap: right whatever the box's shape (full screen leaves room round the picture)
  return svg.evaluate((e, m) => {
    const r = e.getBoundingClientRect();
    const q = new DOMPoint(m.x, m.y).matrixTransform(e.getScreenCTM());
    return { x: q.x, y: q.y, rx: r.left, ry: r.top };
  }, m);
}

/** Tap (or click) the map at a place in meters. */
async function tapAt(page, m) {
  const svg = mapSvg(page);
  await svg.evaluate((e) => e.scrollIntoView({ block: "nearest" }));
  const s = await screenOf(page, m);
  const position = { x: Math.round(s.x - s.rx), y: Math.round(s.y - s.ry) };
  if (page.__phone) await svg.tap({ position });
  else await svg.click({ position });
  await page.waitForTimeout(150);
}

/**
 * A tap whose finger (or mouse) slides `px` pixels while it is down, the way a real thumb does.
 * On a phone the touch
 * goes in through the browser's own touch events (CDP), so the browser decides between a tap and a scroll as it would.
 */
async function wobbleTap(page, m, px) {
  const svg = mapSvg(page);
  await svg.evaluate((e) => e.scrollIntoView({ block: "nearest" }));
  const s = await screenOf(page, m);
  // where the slide ends, in meters: a click lands where the button or the finger is let go
  const end = await svg.evaluate((e, p) => {
    const q = new DOMPoint(p.x, p.y).matrixTransform(e.getScreenCTM().inverse());
    return { x: q.x, y: q.y };
  }, { x: s.x + px / 2, y: s.y + px });
  if (page.__phone) {
    const cdp = await page.context().newCDPSession(page);
    const pt = (x, y) => [{ x, y, radiusX: 4, radiusY: 4, force: 1, id: 1 }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt(s.x, s.y) });
    for (let i = 1; i <= 4; i++) {
      await page.waitForTimeout(16);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pt(s.x + (px * i) / 4 / 2, s.y + (px * i) / 4) });
    }
    // the finger stops before it lifts: lifted at speed, a synthetic slide starts a fling (lane 3's finding in e2e-kit's slideOnMap)
    await page.waitForTimeout(250);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach().catch(() => {});
  } else {
    await page.mouse.move(s.x, s.y);
    await page.mouse.down();
    for (let i = 1; i <= 4; i++) await page.mouse.move(s.x + (px * i) / 4 / 2, s.y + (px * i) / 4);
    await page.mouse.up();
  }
  await page.waitForTimeout(250);
  return end;
}

/** The design stage, loaded afresh: no tool on, nothing chosen, nothing selected. */


/**
 * Zoom the map in with its own button, as a person closing in on a spot does, until the next step would pass `most` px per
 * meter (or the button stops): close enough that a tap target is small beside the room the checks need, and not so close
 * that half a meter of a target's stroke outgrows the 24 px a touch screen moves a click. Returns the px per meter.
 */
async function zoomTo(page, most = 20) {
  await mapSvg(page).evaluate((e) => e.scrollIntoView({ block: "center" }));
  const pxm = () => mapSvg(page).evaluate((e) => Math.hypot(e.getScreenCTM().a, e.getScreenCTM().b));
  const zoomIn = page.getByRole("button", { name: "Zoom in", exact: true }).first();
  for (let k = 0; k < 10 && (await pxm()) * 1.6 <= most && (await zoomIn.getAttribute("aria-disabled")) !== "true"; k++) {
    await press(page, zoomIn);
    await page.waitForTimeout(200);
  }
  return pxm();
}
/** The scale a check ran at, in its own words: what a failure on another screen would need to be read. */
const scaleLine = async (page, pxm) => {
  const w = await mapSvg(page).evaluate((e) => Math.round((e.closest(".wr-frame-view") ?? e).getBoundingClientRect().width));
  console.log(`      (the map at ${pxm.toFixed(1)} px per meter in a window ${w} px wide)`);
};

/**
 * The roomiest spot inside the line, read from the map itself once it is zoomed all the way in: the point farthest from
 * every tap target there is (each rect, oval, round and line, in the land's meters, wherever it is on the page), so no
 * finger can touch anything near it. The moved-click checks make their case there instead of hunting for one.
 */
async function roomiest(page, plan, { anyRoom = false, strip = null } = {}) {
  const t0 = Date.now();
  const best = await mapSvg(page).evaluate((e, { poly, w, d, strip }) => {
    const toUser = e.getScreenCTM().inverse();
    const shapes = [];
    for (const g of e.querySelectorAll("[data-hit]")) {
      for (const el of g.querySelectorAll("rect, ellipse, circle, path.wr-hit-line")) {
        if (el.closest(".wr-ring")) continue;
        // element space from the map's own: the land's meters, turned as the element is turned
        const local = toUser.multiply(el.getScreenCTM()).inverse();
        if (el.tagName === "path") {
          const pts = [];
          const len = el.getTotalLength();
          for (let t = 0; t <= len; t += 0.5) pts.push(el.getPointAtLength(t));
          shapes.push({ kind: "line", local, pts, half: (parseFloat(el.getAttribute("stroke-width")) || 0) / 2 });
        } else {
          // a target with pointer-events "all" takes a pointer over its stroke too, drawn or not: half its stroke width
          // (1 by default, a meter on this map) past its edge
          const grow = (parseFloat(getComputedStyle(el).strokeWidth) || 0) / 2;
          if (el.tagName === "rect") shapes.push({ kind: "box", local, grow, x0: el.x.baseVal.value, y0: el.y.baseVal.value, x1: el.x.baseVal.value + el.width.baseVal.value, y1: el.y.baseVal.value + el.height.baseVal.value });
          else {
            const rx = el.tagName === "circle" ? el.r.baseVal.value : el.rx.baseVal.value;
            const ry = el.tagName === "circle" ? el.r.baseVal.value : el.ry.baseVal.value;
            shapes.push({ kind: "oval", local, grow, cx: el.cx.baseVal.value, cy: el.cy.baseVal.value, rx, ry });
          }
        }
      }
    }
    const away = (sh, p) => {
      const q = new DOMPoint(p.x, p.y).matrixTransform(sh.local);
      if (sh.kind === "box") return Math.max(0, Math.hypot(Math.max(0, sh.x0 - q.x, q.x - sh.x1), Math.max(0, sh.y0 - q.y, q.y - sh.y1)) - sh.grow);
      // an oval's distance is never less than this (taken short, so the room is never more than there is)
      if (sh.kind === "oval") return Math.max(0, (Math.hypot((q.x - sh.cx) / sh.rx, (q.y - sh.cy) / sh.ry) - 1) * Math.min(sh.rx, sh.ry) - sh.grow);
      return Math.max(0, Math.min(...sh.pts.map((t) => Math.hypot(t.x - q.x, t.y - q.y))) - sh.half);
    };
    const seg = (p, a, b) => {
      const vx = b.x - a.x;
      const vy = b.y - a.y;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / (vx * vx + vy * vy || 1)));
      return Math.hypot(p.x - (a.x + vx * t), p.y - (a.y + vy * t));
    };
    const inside = (p) => {
      let c = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i];
        const b = poly[j];
        if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
      }
      return c;
    };
    // a strip (w by h meters, centered on the point) is clear when every point of it is: sampled at most 1.5 m apart, which
    // no tap target fits between (each is at least 44 px across, more than 2 m at the scales the checks run at)
    const samples = (p) => {
      if (!strip) return [p];
      const nx = Math.max(2, Math.ceil(strip.w / 1.5));
      const ny = Math.max(2, Math.ceil(strip.h / 1.5));
      const out = [];
      for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) out.push({ x: p.x - strip.w / 2 + (strip.w * i) / nx, y: p.y - strip.h / 2 + (strip.h * j) / ny });
      return out;
    };
    const reach = strip ? Math.hypot(strip.w, strip.h) / 2 : 0;
    let out = null;
    const step = Math.max(w, d) / 90;
    for (let x = step; x < w; x += step)
      for (let y = step; y < d; y += step) {
        const p = { x, y };
        if (!inside(p)) continue;
        const edge = Math.min(...poly.map((a, i) => seg(p, a, poly[(i + 1) % poly.length])));
        if (edge - reach < 2) continue;
        let r = edge - reach - 1;
        // a strip's middle must be clear by at least its half height before its samples are asked
        if (strip) {
          let mid = Infinity;
          for (const sh of shapes) {
            mid = Math.min(mid, away(sh, p));
            if (mid < strip.h / 2) break;
          }
          if (mid < strip.h / 2) continue;
        }
        for (const q of samples(p)) {
          for (const sh of shapes) {
            r = Math.min(r, away(sh, q));
            if (out && r <= out.r) break;
          }
          if (out && r <= out.r) break;
        }
        if (!out || r > out.r) out = { x, y, r };
      }
    return out;
  }, { poly: polyOf(plan.land), w: plan.land.widthM, d: plan.land.depthM, strip }, { timeout: WAIT });
  console.log(`      (the roomiest ${strip ? "strip" : "spot"} took ${Date.now() - t0} ms to find)`);
  if (!best || (!anyRoom && best.r <= 0)) throw new NoCase(`no ${strip ? `strip of land ${strip.w.toFixed(1)} by ${strip.h.toFixed(1)} m` : "spot"} inside the line is clear of every tap target at ${(await mapSvg(page).evaluate((e) => Math.hypot(e.getScreenCTM().a, e.getScreenCTM().b))).toFixed(1)} px per meter`);
  return best;
}

/** Pan the spot to the middle of the zoomed map's window, as a person does. Returns the spot on the screen and the map's px per meter. */
async function bringInto(page, spot) {
  const svg = mapSvg(page);
  await svg.evaluate((e) => e.scrollIntoView({ block: "center" }));
  for (let k = 0; k < 6; k++) {
    const g = await svg.evaluate((e, m) => {
      const q = new DOMPoint(m.x, m.y).matrixTransform(e.getScreenCTM());
      const v = (e.closest(".wr-frame-view") ?? e).getBoundingClientRect();
      return { x: q.x, y: q.y, cx: v.left + v.width / 2, cy: v.top + v.height / 2, hw: v.width / 2, hh: v.height / 2 };
    }, spot);
    if (Math.abs(g.cx - g.x) < 10 && Math.abs(g.cy - g.y) < 10) break;
    const dx = Math.max(-g.hw + 24, Math.min(g.hw - 24, g.cx - g.x));
    const dy = Math.max(-g.hh + 24, Math.min(g.hh - 24, g.cy - g.y));
    await dragOn(page, { x: g.cx - dx / 2, y: g.cy - dy / 2 }, { x: g.cx + dx / 2, y: g.cy + dy / 2 });
  }
  return svg.evaluate((e, m) => {
    const ctm = e.getScreenCTM();
    const q = new DOMPoint(m.x, m.y).matrixTransform(ctm);
    return { at: { x: q.x, y: q.y }, pxm: Math.hypot(ctm.a, ctm.b) };
  }, spot);
}

/** Where a land point is on the screen now, and the land point under a screen point. */
const onScreen = (page, m) => mapSvg(page).evaluate((e, m) => {
  const q = new DOMPoint(m.x, m.y).matrixTransform(e.getScreenCTM());
  return { x: q.x, y: q.y };
}, m);
const onLandAt = (page, q) => mapSvg(page).evaluate((e, q) => {
  const m = new DOMPoint(q.x, q.y).matrixTransform(e.getScreenCTM().inverse());
  return { x: m.x, y: m.y };
}, q);
/** No tap target under a screen point, nor 4 px round it: bare land under a fingertip's middle. */
const bareAt = (page, q, r = 4) => page.evaluate(({ q, r }) => [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([dx, dy]) => !document.elementsFromPoint(q.x + dx, q.y + dy).some((el) => el.closest("[data-hit]"))), { q, r });

/** A drag on the map from one screen point to another: a finger on a phone, the mouse elsewhere. */
async function dragOn(page, a, b, steps = 8) {
  if (page.__phone) {
    const cdp = await page.context().newCDPSession(page);
    const at = (i) => [{ x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps, id: 1 }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0) });
    for (let i = 1; i <= steps; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(i) });
    await page.waitForTimeout(250);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach().catch(() => {});
  } else {
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps });
    await page.mouse.up();
  }
  await page.waitForTimeout(250);
}

/**
 * A tap whose click the browser moves, as a touch screen does: the finger goes down and up at `a`, and the click comes at
 * `b` (at most 24 px off, as a touch screen moves one at most 14), dispatched on whatever lies at `b`, or with `onA` on
 * the element under the press. A real click: `detail` 1, as the keyboard's and a script's are not.
 */
async function movedTap(page, a, b, { onA = false } = {}) {
  await page.evaluate(({ a, b, onA }) => {
    const ea = document.elementFromPoint(a.x, a.y);
    const eb = onA ? ea : document.elementFromPoint(b.x, b.y);
    const p = (q) => ({ bubbles: true, cancelable: true, composed: true, clientX: q.x, clientY: q.y, pointerId: 1, pointerType: "touch", isPrimary: true, button: 0 });
    ea.dispatchEvent(new PointerEvent("pointerdown", p(a)));
    ea.dispatchEvent(new PointerEvent("pointerup", p(a)));
    eb.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, clientX: b.x, clientY: b.y, button: 0, detail: 1 }));
  }, { a, b, onA });
}

async function fresh(page, sid) {
  await page.goto(`${BASE}/w/${sid}/design`);
  await ready(page);
  await mapSvg(page).waitFor();
  if (page.__phone) await closeDetails(page).catch(() => {});
}

/** The words of the line under (or above) the map that says what is happening: every polite status in the page's main part. */
async function said(page) {
  const all = await page.locator("#main-content [role=status]").allInnerTexts();
  return all.join(" ").replace(/\s+/g, " ").trim();
}

/** Everything the page says aloud: its status lines and its polite live regions (the land panel tells a change to the line in its own). */
async function heard(page) {
  const all = await page.locator('#main-content [role=status], #main-content [aria-live="polite"]').allInnerTexts();
  return all.join(" ").replace(/\s+/g, " ").trim();
}

/** Whether an element is wholly on the screen as it is now, without scrolling, and nothing lies over its middle: where a thumb can reach it. */
async function inReach(loc) {
  if (!(await loc.count())) return false;
  const first = loc.first();
  if (!(await first.isVisible())) return false;
  return first.evaluate((el) => {
    const r = el.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0 && r.top >= 0 && r.left >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth)) return false;
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!hit && (hit === el || el.contains(hit));
  });
}

/**
 * On a phone, a tool just chosen shows the map and Done where the person is, with no scrolling of the check's own: the whole
 * map on the screen below the site's bar, and Done in reach. (On a short screen the map is not pinned, and the app brings it.)
 */
async function toolInSight(page, what) {
  if (!page.__phone) return;
  await page.waitForTimeout(250);
  const m = await page.evaluate(() => {
    const bar = document.querySelector("header")?.getBoundingClientRect().bottom ?? 64;
    const r = document.querySelector('svg[aria-label^="Map of the land"]')?.getBoundingClientRect();
    return r ? { bar: Math.round(bar), top: Math.round(r.top), bottom: Math.round(r.bottom), screen: window.innerHeight, pinned: !!document.querySelector("[data-design-pinned]") } : null;
  });
  must(!!m && m.top >= m.bar - 1 && m.bottom <= m.screen + 1, `after choosing ${what} the map is not wholly on the screen: ${JSON.stringify(m)}`);
  must(await inReach(page.getByRole("button", { name: "Done", exact: true })), `after choosing ${what}, Done is not on the screen where a thumb can reach it`);
}

/** The tools: on a phone they are in the Plant tab. */
async function toolsHere(page) {
  if (page.__phone) {
    await closeDetails(page).catch(() => {});
    await openTab(page, "Plant");
  }
  const sel = page.getByRole("button", { name: "Select a thing", exact: true });
  await sel.waitFor();
  return sel;
}

/**
 * Press one of the More tools by its name, unfolding the list first when it is folded. `again`: it is the tool already on,
 * and a tool pressed again leaves the page where it is.
 */
export async function moreTool(page, name, { again = false } = {}) {
  await toolsHere(page);
  const group = page.getByRole("group", { name: "More tools", exact: true });
  if (!(await group.isVisible().catch(() => false))) await press(page, page.getByRole("button", { name: /^More tools/ }).first());
  await group.waitFor();
  const b = group.getByRole("button", { name, exact: true });
  await press(page, b);
  await until(async () => (await b.getAttribute("aria-pressed")) === "true", WAIT, `${name} to be pressed`);
  if (!again) await toolInSight(page, name);
}

/** The tool that is on, as its pressed button says. */
export async function toolOn(page) {
  return page.evaluate(() => {
    const pressed = [...document.querySelectorAll('[role=group][aria-label="Tools"] button[aria-pressed=true], [role=group][aria-label="More tools"] button[aria-pressed=true]')];
    return pressed.map((b) => b.getAttribute("aria-label") || b.textContent.trim()).join(",") || "none";
  });
}

/** The groups of the palette, short (a phone's tab) and full (a desktop's heading). */
const GROUP = {
  great: { chip: "Great trees", title: "Great trees, for the great grandchildren" },
  fruit: { chip: "Fruit", title: "Fruit" },
  fence: { chip: "Living fence", title: "The living fence" },
  berries: { chip: "Berries", title: "Berries and groundcover" },
  forest: { chip: "Food forest", title: "Food forest" },
  water: { chip: "Water", title: "Water" },
  soil: { chip: "Soil and waste", title: "Soil and waste" },
  shelter: { chip: "Shelter and ways", title: "Shelter and ways" },
  wild: { chip: "Wild neighbors", title: "Wild neighbors" },
  custom: { chip: "Custom features", title: "Custom features" },
  gifts: { chip: "Gifts, no spot", title: "Gifts with no spot" },
};

/** Bring a palette group into reach and return it (a phone shows one group at a time behind its tab). */
async function group(page, id) {
  const g = GROUP[id];
  if (page.__phone) {
    await closeDetails(page).catch(() => {});
    await openTab(page, "Plant");
    await press(page, page.getByRole("group", { name: "Kinds of things to place" }).getByRole("button", { name: g.chip, exact: true }));
  }
  const loc = page.getByRole("group", { name: g.title, exact: true }).first();
  await loc.waitFor();
  return loc;
}

/** Press an entry of a palette group (by its name, or the first one), and say which it was. */
async function choose(page, id, name) {
  const g = await group(page, id);
  const b = name ? g.getByRole("button", { name, exact: false }).first() : g.getByRole("button").first();
  await b.waitFor();
  const label = (await b.innerText()).split("\n")[0].trim();
  await press(page, b);
  if ((await b.getAttribute("aria-pressed")) !== null) await until(async () => (await b.getAttribute("aria-pressed")) === "true", WAIT, `${label} to be chosen`);
  return label;
}

/** The new things the server holds since `before` (the API: the truth under the screen). */
async function newItems(ctx, sid, beforeIds, want = 1, what = "a new thing") {
  return until(async () => {
    const now = await itemsOf(ctx, sid);
    const added = now.filter((i) => !beforeIds.has(i.id));
    return added.length >= want ? added : null;
  }, WAIT, what);
}

/** The map draws it: its tap target is there, with a size on the screen. */
async function onMap(page, id) {
  const hit = mapSvg(page).locator(`[data-hit="${id}"]`);
  await until(async () => (await hit.count()) === 1, WAIT, `the map to draw ${id}`);
  const box = await hit.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { w: r.width, h: r.height };
  });
  must(box.w > 0 && box.h > 0, `${id} is on the map with no size (${box.w} by ${box.h} px)`);
}

/** Press Done under the map, which must be in reach, and see the tools go back to Select. */
async function done(page) {
  // as the app leaves the page: a person presses Done where it is
  const d = page.getByRole("button", { name: "Done", exact: true });
  must(await inReach(d), "Done is not on the screen where a thumb can reach it");
  await press(page, d.first());
  await until(async () => (await toolOn(page)) === "Select a thing", WAIT, "the tools to go back to Select");
}

/* ------------------------------------------------------- the five More tools */

async function moreTools({ ctx, page, sid, tag, wedding }) {
  const ids = async () => new Set((await itemsOf(ctx, sid)).map((i) => i.id));
  const land = async () => (await viewOf(ctx, sid)).plan.land;

  await check(`tools ${tag}: A row, with nothing chosen, opens ready with a plant, says to tap where it starts, and two taps make that row on the map`, page, async () => {
    const before = await ids();
    try {
      await fresh(page, sid);
      await moreTool(page, "A row");
      const s0 = await said(page);
      must(/tap/i.test(s0) && !/choose/i.test(s0), `A row opens saying "${s0}": it should be ready to draw and say where to tap`);
      const [a, b] = await bareSpots(page, await land(), 2, { apart: 12 });
      await tapAt(page, a);
      await tapAt(page, b);
      const [it] = await newItems(ctx, sid, before, 1, "the row to be stored");
      must(it.row && near(it.at, a, 1) && near(it.row, b, 1), `the row runs ${fmt(it.at)} to ${fmt(it.row)}, the taps were ${fmt(a)} and ${fmt(b)}`);
      must((it.plantId || it.custom) && it.qty >= 2, `the row holds ${it.qty} of ${it.plantId ?? it.custom?.name ?? "nothing"}`);
      must(it.label?.trim().length > 2, `the row is called "${it.label}"`);
      await onMap(page, it.id);
      must((await toolOn(page)).includes("A row"), `after a row the tools show ${await toolOn(page)}`);
      await done(page);
    } finally {
      await putBack(ctx, sid, before);
    }
  });

  await check(`tools ${tag}: A row of a chosen fruit tree runs from the first tap to the second, and choosing a house while it is on says what happened to the row`, page, async () => {
    const before = await ids();
    try {
      await fresh(page, sid);
      const name = await choose(page, "fruit");
      await moreTool(page, "A row");
      const [a, b] = await bareSpots(page, await land(), 2, { apart: 12 });
      await tapAt(page, a);
      await tapAt(page, b);
      const [it] = await newItems(ctx, sid, before, 1, "the row to be stored");
      must(it.role === "orchard" && it.row && near(it.at, a, 1) && near(it.row, b, 1), `the row is ${it.role} from ${fmt(it.at)} to ${fmt(it.row)}`);
      must(new RegExp(name.split(" ")[0], "i").test(it.label), `a row of ${name} is called "${it.label}"`);
      await onMap(page, it.id);
      await choose(page, "shelter", "House");
      const s = await said(page);
      must(/row/i.test(s), `choosing a house while A row is on says only "${s}": the row tool went away without a word`);
    } finally {
      await putBack(ctx, sid, before);
    }
  });

  await check(`tools ${tag}: An area, with nothing chosen, opens ready, its size can be set while placing, and Place it here is in reach`, page, async () => {
    const before = await ids();
    try {
      await fresh(page, sid);
      await moreTool(page, "An area");
      const s0 = await said(page);
      must(/tap/i.test(s0) && !/choose/i.test(s0), `An area opens saying "${s0}"`);
      const [a] = await bareSpots(page, await land(), 1, { margin: 8 });
      await tapAt(page, a);
      const put = page.getByRole("button", { name: "Place it here", exact: true });
      await put.waitFor({ timeout: WAIT }).catch(async () => {
        throw new Error(`a tap with An area on shows no Place it here. The line says "${await said(page)}"`);
      });
      const wide = page.getByRole("spinbutton", { name: /wide|across/i }).or(page.getByRole("slider", { name: /wide|across/i }));
      must((await wide.count()) > 0, "there is no way to say how wide the area is before it is placed");
      await wide.first().fill("9");
      must(await inReach(put), "Place it here is not on the screen where a thumb can reach it");
      await press(page, put);
      const [it] = await newItems(ctx, sid, before, 1, "the area to be stored");
      must(it.area && near(it.at, a, 1), `the area stands at ${fmt(it.at)} (tapped ${fmt(a)}) with ${JSON.stringify(it.area)}`);
      must(Math.abs(it.area.w - 9) <= 0.5, `the area was set 9 m wide and is ${it.area.w}`);
      await onMap(page, it.id);
    } finally {
      await putBack(ctx, sid, before);
    }
  });

  await check(`tools ${tag}: An area's size typed as a thumb types (cleared, then key by key) is the size it is placed at, and a length past the land is brought inside it and said`, page, async () => {
    const before = await ids();
    try {
      await fresh(page, sid);
      const l = await land();
      await moreTool(page, "An area");
      const [a] = await bareSpots(page, l, 1, { margin: 8 });
      await tapAt(page, a);
      const put = page.getByRole("button", { name: "Place it here", exact: true });
      await put.waitFor({ timeout: WAIT });
      // a thumb: tap into the field, take each figure back one at a time, then type the new one a key at a time
      const typeIn = async (field, value) => {
        await press(page, field);
        const n = (await field.inputValue()).length;
        for (let i = 0; i < n; i++) await field.press("Backspace");
        must((await field.inputValue()) === "", `the field cannot be emptied: after ${n} backspaces it shows "${await field.inputValue()}"`);
        await field.pressSequentially(value, { delay: 40 });
        must((await field.inputValue()) === value, `typing ${value} key by key leaves "${await field.inputValue()}" in the field`);
      };
      await typeIn(page.getByRole("spinbutton", { name: /wide/i }).first(), "12");
      const long = page.getByRole("spinbutton", { name: /long/i }).first();
      await typeIn(long, "5000");
      await press(page, put);
      const [it] = await newItems(ctx, sid, before, 1, "the typed area to be stored");
      must(Math.abs(it.area.w - 12) <= 0.05, `12 typed for its width, and it is ${it.area.w} m wide`);
      must(it.area.h <= l.depthM && it.area.h >= 1.5, `5000 typed for its length on land ${l.depthM} m deep, and it is ${it.area.h} m long`);
      // the line is written once the page hears back, which can be a moment after the server has the area
      const told = new RegExp(`${it.area.h} meters long`);
      await until(async () => told.test(await said(page)), WAIT, "the line to say how long the area was made").catch(async () => {
        throw new Error(`the length was brought inside the land without a word: the line says "${await said(page)}"`);
      });
      await onMap(page, it.id);
    } finally {
      await putBack(ctx, sid, before);
    }
  });

  await check(`tools ${tag}: An area of a chosen berry, and A named area from the palette, each stand where the tap was once Place it here is pressed`, page, async () => {
    const before = await ids();
    try {
      await fresh(page, sid);
      await choose(page, "berries");
      await moreTool(page, "An area");
      const [a, b] = await bareSpots(page, await land(), 2, { apart: 20, margin: 8 });
      await tapAt(page, a);
      const put = page.getByRole("button", { name: "Place it here", exact: true });
      await put.waitFor({ timeout: WAIT });
      must(await inReach(put), "after the tap, Place it here is off the screen: a thumb has to go looking for it");
      await press(page, put);
      const [berry] = await newItems(ctx, sid, before, 1, "the area of berries to be stored");
      must(berry.area && (berry.role === "berry" || berry.role === "groundcover") && near(berry.at, a, 1), `the berries are ${berry.role} at ${fmt(berry.at)} with ${JSON.stringify(berry.area)}`);
      await onMap(page, berry.id);
      const mid = new Set([...before, berry.id]);
      await choose(page, "shelter", "A named area");
      await tapAt(page, b);
      await press(page, page.getByRole("button", { name: "Place it here", exact: true }));
      const [zone] = await newItems(ctx, sid, mid, 1, "the named area to be stored");
      must(zone.role === "zone" && zone.area && near(zone.at, b, 1), `the named area is ${zone.role} at ${fmt(zone.at)} with ${JSON.stringify(zone.area)}`);
      await onMap(page, zone.id);
    } finally {
      await putBack(ctx, sid, before);
    }
  });

  await check(`tools ${tag}: A line says how to finish before the first tap, lets me make it a swale, and Done keeps a swale through my three taps`, page, async () => {
    const before = await ids();
    try {
      await fresh(page, sid);
      await moreTool(page, "A line");
      const s0 = await said(page);
      const kinds = page.getByRole("group", { name: "What kind of line" });
      await kinds.waitFor({ timeout: WAIT });
      for (const k of ["Path", "Creek", "Swale"]) must((await kinds.getByRole("button", { name: k, exact: true }).count()) === 1, `What kind of line has no ${k}`);
      await press(page, kinds.getByRole("button", { name: "Swale", exact: true }));
      const pts = await bareSpots(page, await land(), 3, { apart: 10 });
      for (const p of pts) await tapAt(page, p);
      await done(page);
      const [it] = await newItems(ctx, sid, before, 1, "the swale to be stored");
      must(it.role === "swale", `the line was kept as ${it.role}`);
      must(it.path?.length === 3 && pts.every((p, i) => near(it.path[i], p, 1)), `the swale's points are ${it.path?.map(fmt).join(" ")}, the taps ${pts.map(fmt).join(" ")}`);
      await onMap(page, it.id);
      // last, so the drawing itself is measured first: the line that says what is happening tells how to end it from the start
      must(/tap/i.test(s0) && /done|finish/i.test(s0), `A line opens saying "${s0}": nothing says how to end it`);
    } finally {
      await putBack(ctx, sid, before);
    }
  });

  await check(`tools ${tag}: A child's tree, with nothing chosen, plants a tree for the child named, at the tap`, page, async () => {
    const before = await ids();
    try {
      await fresh(page, sid);
      await moreTool(page, "A child's tree");
      const s0 = await said(page);
      must(!/choose/i.test(s0) && /tap/i.test(s0), `A child's tree opens saying "${s0}"`);
      await page.getByLabel("The child's name, if they have one", { exact: true }).fill("Ama");
      const [a] = await bareSpots(page, await land(), 1);
      await tapAt(page, a);
      const [it] = await newItems(ctx, sid, before, 1, `a child's tree (the line says "${await said(page)}")`);
      must(it.role === "child-tree" && it.childName === "Ama" && (it.plantId || it.custom) && near(it.at, a, 1), `the tree is ${JSON.stringify({ role: it.role, childName: it.childName, plantId: it.plantId, at: it.at })}`);
      must(/Ama/.test(it.label), `the child's tree is called "${it.label}"`);
      await onMap(page, it.id);
    } finally {
      await putBack(ctx, sid, before);
    }
  });

  await check(`tools ${tag}: A note at a bare spot is pinned there and drawn; a note tapped onto a thing is about that thing, or about the very spot tapped`, page, async () => {
    const v0 = await viewOf(ctx, sid);
    const before = new Set(v0.plan.items.map((i) => i.id));
    const notes0 = new Set(v0.plan.notes.map((n) => n.id));
    try {
      // the thing to tap is made, not looked for: on the roomiest spot of the map zoomed in, a named area of its own, large
      // enough that a finger well away from its middle (at least 2 m) is still on its own footprint, by the app's own rule
      // (pickAt: the smallest thing whose footprint the finger is on; an area stands on at least the round of half its
      // shorter side about its spot). Nothing else is near it, so under the finger it can only be this thing.
      // made first, so the note at the barest spot below never takes the room it needs
      await fresh(page, sid);
      const pxm0 = await zoomTo(page);
      const margin = 0.75;
      // the finger goes down this far inside the round of the area's footprint: a tenth of its side, and never less than
      // 10 px, so the whole fingertip (6 px round the point) is on the area
      const inset = (s) => Math.max(0.1 * s, 10 / pxm0);
      const reachOf = (s) => s / 2 - inset(s);
      // the largest area the layout has room for, from 8 m (or 2 percent of the land's longer side) down to the smallest whose
      // finger is still 2 m from its middle: a crowded wedding sometimes has no clear 9.5 m square, and has an 8 m one
      let side = null;
      let room = null;
      const tried = [];
      const first = Math.max(8, Math.max(v0.plan.land.widthM, v0.plan.land.depthM) * 0.02);
      for (let s = first; reachOf(s) >= 2; s -= 0.5) {
        tried.push(s);
        const r = await roomiest(page, v0.plan, { strip: { w: s + 2 * margin, h: s + 2 * margin } }).catch((e) => {
          if (e instanceof NoCase) return null;
          throw e;
        });
        if (r && r.r > 0.3) {
          side = s;
          room = r;
          break;
        }
      }
      // a layout with no such room cannot hold this case: said and counted, not passed and not failed
      if (!room) {
        // at a zoom this low (under about 5 px per meter) the fingertip's 10 px alone is more than the first size can spare, so no size was tried at all
        if (!tried.length) throw new NoCase(`at ${pxm0.toFixed(1)} px per meter the fingertip's 10 px is ${(10 / pxm0).toFixed(1)} m, so no area of ${first.toFixed(1)} m or less leaves the finger 2 m from its middle on its own footprint`);
        // for the words only: the largest square this layout does have clear, so a reader can see how near it came
        let has = null;
        for (let s = tried[tried.length - 1] - 0.5; s >= 2 && !has; s -= 0.5) {
          const r = await roomiest(page, v0.plan, { strip: { w: s + 2 * margin, h: s + 2 * margin } }).catch(() => null);
          if (r && r.r > 0.3) has = s + 2 * margin;
        }
        throw new NoCase(`no square of land from ${(tried[0] + 2 * margin).toFixed(1)} down to ${(tried[tried.length - 1] + 2 * margin).toFixed(1)} m across is clear of every tap target at ${pxm0.toFixed(1)} px per meter (the largest clear is ${has ? `${has.toFixed(1)} m` : "under 3.5 m"})`);
      }
      console.log(`      (the area made for the note is ${side.toFixed(1)} m across; the finger goes down ${reachOf(side).toFixed(1)} m from its middle)`);
      const middle = { x: room.x, y: room.y };
      await apiDo(ctx, sid, { step: "item.add", item: { role: "zone", label: "the reading corner", at: middle, area: { w: side, h: side }, qty: 1, when: "day", gift: { open: false } } });
      const made = (await itemsOf(ctx, sid)).find((i) => !before.has(i.id) && i.label === "the reading corner");
      must(made, "the named area was not added");
      await fresh(page, sid);
      await moreTool(page, "A note");
      await mapSvg(page).locator(`[data-hit="${made.id}"]`).waitFor({ timeout: WAIT });
      // the barest place there is; on a crowded phone map a finger may land near a thing, so the note is said to be about the spot
      const [a] = await bareSpots(page, v0.plan.land, 1, { bare: true }).catch(() => bareSpots(page, v0.plan.land, 1));
      const drawn0 = await mapSvg(page).locator(".wr-pin-note").count();
      await tapAt(page, a);
      const sheet = page.getByRole("dialog", { name: "A note on the map" });
      await sheet.waitFor({ timeout: WAIT });
      await sheet.getByLabel("About", { exact: true }).selectOption({ label: "This spot on the land" });
      await sheet.getByLabel("Your note", { exact: true }).fill("A bench here, under the shade.");
      await press(page, sheet.getByRole("button", { name: "Pin it", exact: true }));
      const note = await until(async () => (await viewOf(ctx, sid)).plan.notes.find((n) => !notes0.has(n.id)), WAIT, "the note to be stored");
      must(near(note.at, a, 1.5) && !note.itemId, `a note about this spot is at ${fmt(note.at)} about ${note.itemId ?? "the land"}, tapped ${fmt(a)}`);
      await until(async () => (await mapSvg(page).locator(".wr-pin-note").count()) === drawn0 + 1, WAIT, "the note's pin to be drawn");
      if (await sheet.isVisible().catch(() => false)) await sheet.waitFor({ state: "hidden" });
      await zoomTo(page);
      const { pxm } = await bringInto(page, middle);
      await scaleLine(page, pxm);
      // at least 2 m from its middle, and the whole fingertip inside the round of its footprint (half its side)
      const at = { x: middle.x + reachOf(side), y: middle.y };
      const q = await onScreen(page, at);
      const thing = await mapSvg(page).evaluate((e, { q, at, id }) => {
        const r = e.getBoundingClientRect();
        // under the whole fingertip (the point and 6 px round it): the map, and this thing alone
        const alone = [[0, 0], [6, 0], [-6, 0], [0, 6], [0, -6], [4, 4], [-4, -4], [4, -4], [-4, 4]].every(([dx, dy]) => {
          if (!e.contains(document.elementFromPoint(q.x + dx, q.y + dy))) return false;
          const under = new Set(document.elementsFromPoint(q.x + dx, q.y + dy).map((el) => el.closest("[data-hit]")?.getAttribute("data-hit")).filter(Boolean));
          return under.size === 1 && under.has(id);
        });
        return { id, x: q.x - r.left, y: q.y - r.top, at, alone };
      }, { q, at, id: made.id });
      must(thing.alone, `the area made for the note, ${made.id}, is not alone under a fingertip ${reachOf(side).toFixed(1)} m from its middle, at ${fmt(at)} on a map at ${pxm.toFixed(1)} px per meter`);
      if (await sheet.isVisible().catch(() => false)) await sheet.waitFor({ state: "hidden" });
      must((await toolOn(page)).includes("A note"), `after a note the tools show ${await toolOn(page)}`);
      const tapThing = () => (page.__phone ? mapSvg(page).tap({ position: { x: Math.round(thing.x), y: Math.round(thing.y) } }) : mapSvg(page).click({ position: { x: Math.round(thing.x), y: Math.round(thing.y) } }));
      // about the thing: pinned to it
      // what the page has at the point the finger goes down, right before it does (for the failure's words)
      const under = await page.evaluate(({ x, y }) => {
        const svg = document.querySelector('svg[aria-label^="Map of the land"]');
        const r = svg.getBoundingClientRect();
        return [...new Set(document.elementsFromPoint(r.left + x, r.top + y).map((e) => e.closest("[data-hit]")?.getAttribute("data-hit")).filter(Boolean))];
      }, thing);
      await tapThing();
      await sheet.waitFor({ timeout: WAIT });
      const about = await sheet.getByLabel("About", { exact: true }).inputValue();
      if (about !== thing.id) {
        const all = await itemsOf(ctx, sid);
        const name = (id) => `${id} (${all.find((i) => i.id === id)?.label ?? "?"})`;
        throw new Error(`a note tapped onto a thing is not about that thing: tapped ${name(thing.id)} at ${fmt(thing.at)}, the note is about ${about ? name(about) : "the land"}; under the finger, top first: ${under.map(name).join(", ")}`);
      }
      await sheet.getByLabel("Your note", { exact: true }).fill("Shall we move this?");
      await press(page, sheet.getByRole("button", { name: "Pin it", exact: true }));
      const two = await until(async () => (await viewOf(ctx, sid)).plan.notes.find((n) => !notes0.has(n.id) && n.id !== note.id), WAIT, "the second note to be stored");
      must(two.itemId === thing.id, `a note tapped onto ${thing.id} is about ${two.itemId ?? "the land"}`);
      // about this spot on the land: the spot the finger chose, not the thing's middle
      if (await sheet.isVisible().catch(() => false)) await sheet.waitFor({ state: "hidden" });
      await tapThing();
      await sheet.waitFor({ timeout: WAIT });
      await sheet.getByLabel("About", { exact: true }).selectOption({ label: "This spot on the land" });
      await sheet.getByLabel("Your note", { exact: true }).fill("A seat by the edge.");
      await press(page, sheet.getByRole("button", { name: "Pin it", exact: true }));
      const three = await until(async () => (await viewOf(ctx, sid)).plan.notes.find((n) => !notes0.has(n.id) && n.id !== note.id && n.id !== two.id), WAIT, "the third note to be stored");
      // at the spot tapped, and nearer it than the area's middle
      const off = (p) => Math.hypot(p.x - three.at.x, p.y - three.at.y);
      must(!three.itemId && near(three.at, thing.at, 1.5) && off(thing.at) < off(middle), `a note about this spot, tapped at ${fmt(thing.at)} on ${thing.id} (its middle ${fmt(middle)}), was pinned at ${fmt(three.at)} about ${three.itemId ?? "the land"}`);
      await done(page);
      // with Select on, each pin is a thing to tap that opens the note
      await onMap(page, `pin:note-${note.id}`);
      await onMap(page, `pin:note-${two.id}`);
      await onMap(page, `pin:note-${three.id}`);
    } finally {
      await putBack(ctx, sid, before, notes0);
    }
  });

  await check(`tools ${tag}: a tap whose finger slides 8 px still places what is chosen`, page, async () => {
    const before = await ids();
    try {
      await fresh(page, sid);
      await choose(page, "water", "Spring or well");
      const [a] = await bareSpots(page, await land(), 1);
      const end = await wobbleTap(page, a, 8);
      const [it] = await newItems(ctx, sid, before, 1, "the well to be placed by a tap that slid 8 px");
      // where the finger went down or where it was let go: either is the tap
      must(it.role === "well" && (near(it.at, a, 1) || near(it.at, end, 1)), `the slid tap made ${it.role} at ${fmt(it.at)}, between ${fmt(a)} and ${fmt(end)}`);
    } finally {
      await putBack(ctx, sid, before);
    }
  });

  await check(`tools ${tag}: a tap is read where the finger went down, on a spot the check makes for itself: pressed on one thing it means that thing when the click lands on the thing beside it, and pressed on bare land it means the land when the click lands on a thing`, page, async () => {
    const v0 = await viewOf(ctx, sid);
    const before = new Set(v0.plan.items.map((i) => i.id));
    const notes0 = new Set(v0.plan.notes.map((n) => n.id));
    try {
      // the case is made, not looked for: on the roomiest spot of the map zoomed all the way in, two named areas of its
      // own side by side, each the smallest a place is drawn on this land (2 percent of its longer side), meeting at the spot
      await fresh(page, sid);
      await moreTool(page, "A note");
      const z = await zoomTo(page);
      // each at least 64 px across on the screen (so its 44 px target adds nothing past its edge, and the bare land beside
      // it stays well inside 24 px of a click in it), and never smaller than the land draws a place; the strip they need,
      // with the bare land past the quiet corner (its stroke and a fingertip), must be clear of every tap target
      const side = Math.max(Math.max(v0.plan.land.widthM, v0.plan.land.depthM) * 0.02, 64 / z);
      const margin = 1.2;
      const room = await roomiest(page, v0.plan, { strip: { w: 2 * side + margin, h: side } });
      // a layout with no such strip cannot hold this case: said and counted, not passed and not failed
      if (room.r <= 0.3) throw new NoCase(`no strip of land ${(2 * side + margin).toFixed(1)} by ${side.toFixed(1)} m is clear of every tap target (the clearest by ${room.r.toFixed(2)} m)`);
      const spot = { x: room.x - (2 * side + margin) / 2 + margin + side, y: room.y, r: room.r };
      const ca = { x: spot.x - side / 2, y: spot.y };
      const cb = { x: spot.x + side / 2, y: spot.y };
      for (const [label, at] of [["the quiet corner", ca], ["the still corner", cb]]) await apiDo(ctx, sid, { step: "item.add", item: { role: "zone", label, at, area: { w: side, h: side }, qty: 1, when: "day", gift: { open: false } } });
      const added = (await itemsOf(ctx, sid)).filter((i) => !before.has(i.id));
      const A = added.find((i) => i.label === "the quiet corner");
      const B = added.find((i) => i.label === "the still corner");
      must(A && B, "the two named areas were not added");
      await fresh(page, sid);
      await moreTool(page, "A note");
      for (const it of [A, B]) await mapSvg(page).locator(`[data-hit="${it.id}"]`).waitFor({ timeout: WAIT });
      await zoomTo(page);
      const { pxm } = await bringInto(page, spot);
      await scaleLine(page, pxm);
      const sheet = page.getByRole("dialog", { name: "A note on the map" });
      const about = async () => {
        await sheet.waitFor({ timeout: WAIT });
        const v = await sheet.getByLabel("About", { exact: true }).inputValue();
        await press(page, sheet.getByRole("button", { name: "Cancel", exact: true }));
        await sheet.waitFor({ state: "hidden", timeout: WAIT });
        return v;
      };
      const name = (id) => (id === A.id ? "the quiet corner" : id === B.id ? "the still corner" : id || "the land");
      // on the line through both middles: inside each, 0.35 m from where they meet; and beyond the quiet corner's far edge,
      // 8 px past the edge of its tap target as the map draws it, bare land
      const farEdge = await mapSvg(page).evaluate((e, id) => {
        const el = [...e.querySelector(`[data-hit="${id}"]`).children].find((c) => c.getAttribute("pointer-events") === "all");
        // its pointer area: the shape and half its stroke width (pointer-events "all" takes the stroke, drawn or not)
        return el.getBBox().x - (parseFloat(getComputedStyle(el).strokeWidth) || 0) / 2;
      }, A.id);
      // in screen px, from the scale the map is at: 8 px each side of where they meet; 5 px past the quiet corner's pointer
      // area, and 5 px inside its own edge
      const P = await onScreen(page, { x: spot.x - 8 / pxm, y: spot.y });
      const Q = await onScreen(page, { x: spot.x + 8 / pxm, y: spot.y });
      const P2 = await onScreen(page, { x: farEdge - 5 / pxm, y: spot.y });
      const Q2 = await onScreen(page, { x: ca.x - side / 2 + 5 / pxm, y: spot.y });
      const gaps = [];
      for (const [what, a, b] of [["across where they meet", P, Q], ["from bare land into the quiet corner", P2, Q2]]) {
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        must(d >= 6 && d <= 24, `the moved click ${what} is ${d.toFixed(1)} px off its press, not 6 to 24`);
        gaps.push(`${d.toFixed(1)} px ${what}`);
      }
      console.log(`      (each click moved ${gaps.join(", ")}; a touch screen moves one at most 14, the map reads the press up to 24)`);
      if (!(await bareAt(page, P2, 3))) {
        const what = await page.evaluate((q) => [-4, 0, 4].flatMap((dx) => [-4, 0, 4].map((dy) => [...new Set(document.elementsFromPoint(q.x + dx, q.y + dy).map((el) => el.closest("[data-hit]")?.getAttribute("data-hit")).filter(Boolean))].join("+"))), P2);
        throw new Error(`the land beyond the quiet corner is not bare: under it ${JSON.stringify(what)}; the quiet corner is ${A.id}, its target's far edge at ${farEdge.toFixed(2)} m, the spot ${fmt(spot)} with ${spot.r.toFixed(1)} m clear, ${pxm.toFixed(1)} px per meter`);
      }
      // the positive control: a plain tap on each answers as itself, so moving the click is what the check tests
      await movedTap(page, P, P);
      const plainA = await about();
      await movedTap(page, Q, Q);
      const plainB = await about();
      must(plainA === A.id && plainB === B.id, `a plain tap on each answers ${name(plainA)} and ${name(plainB)}, not the quiet corner and the still corner`);
      // 1. pressed in the quiet corner, the click moved into the still corner: the quiet corner
      await movedTap(page, P, Q);
      const one = await about();
      must(one === A.id, `pressed in the quiet corner, the click moved into the still corner: the note is about ${name(one)}`);
      // 2. pressed on bare land, the click moved into the quiet corner: a tap on the land, about this spot
      await movedTap(page, P2, Q2);
      const two = await about();
      must(two === "", `pressed on bare land, the click moved into the quiet corner: the note is about ${name(two)}`);
      await done(page);
    } finally {
      await putBack(ctx, sid, before, notes0);
    }
  });

  await check(`tools ${tag}: a tap on the land is read where the finger went down, on a spot the check makes for itself: a click the browser moves 20 px plants a child's tree at the touch, not at the click`, page, async () => {
    const before = await ids();
    try {
      await fresh(page, sid);
      await moreTool(page, "A child's tree");
      await zoomTo(page);
      const spot = await roomiest(page, (await viewOf(ctx, sid)).plan);
      const { at: pa, pxm } = await bringInto(page, spot);
      await scaleLine(page, pxm);
      must(await bareAt(page, pa), `the roomiest spot, ${spot.r.toFixed(1)} m clear, is not bare under the fingertip`);
      // the click 20 px off the press, dispatched on the ground the finger touched, as a touch screen moves one
      const pb = { x: pa.x + 20, y: pa.y };
      const am = await onLandAt(page, pa);
      const bm = await onLandAt(page, pb);
      // the click must truly be elsewhere: a tree is told to be at the touch or at the click by a quarter of the distance
      const apart = Math.hypot(am.x - bm.x, am.y - bm.y);
      must(apart >= 0.4, `the moved click is only ${apart.toFixed(2)} m from the touch`);
      await movedTap(page, pa, pb, { onA: true });
      const [it] = await newItems(ctx, sid, before, 1, `a child's tree from a moved click (the line says "${await said(page)}")`);
      must(near(it.at, am, apart / 4) && !near(it.at, bm, apart / 4), `the finger touched ${fmt(am)} and the click came at ${fmt(bm)}: the child's tree stands at ${fmt(it.at)}`);
      await done(page);
    } finally {
      await putBack(ctx, sid, before);
    }
  });

  await check(`tools ${tag}: a mouse pressed on a thing, slid more than 24 px and let go on the same thing plants a child's tree where it was let go (with a mouse, at zoom 1)`, page, async () => {
    if (page.__phone) {
      console.log("      (with a mouse only: on a phone a finger that slides is a pan or nothing, never a click)");
      return;
    }
    const before = await ids();
    try {
      // at zoom 1, where a slide does not move the map: a named area of its own on the roomiest spot, wide enough for the slide
      await fresh(page, sid);
      await moreTool(page, "A child's tree");
      await mapSvg(page).evaluate((e) => e.scrollIntoView({ block: "center" }));
      const v = (await viewOf(ctx, sid)).plan;
      // at zoom 1 the 44 px targets may leave no room at all; the area may lie over other things, since what is under the
      // release only needs to be some thing whose middle is not there
      const spot = await roomiest(page, v, { anyRoom: true });
      const z1 = await mapSvg(page).evaluate((e) => Math.hypot(e.getScreenCTM().a, e.getScreenCTM().b));
      const side = Math.max(Math.max(v.land.widthM, v.land.depthM) * 0.02, 80 / z1);
      await apiDo(ctx, sid, { step: "item.add", item: { role: "zone", label: "the open ground", at: { x: spot.x, y: spot.y }, area: { w: side, h: side }, qty: 1, when: "day", gift: { open: false } } });
      const zone = (await itemsOf(ctx, sid)).find((i) => !before.has(i.id));
      const known = new Set([...before, zone.id]);
      await fresh(page, sid);
      await moreTool(page, "A child's tree");
      await mapSvg(page).locator(`[data-hit="${zone.id}"]`).waitFor({ timeout: WAIT });
      await mapSvg(page).evaluate((e) => e.scrollIntoView({ block: "center" }));
      const mid = await onScreen(page, spot);
      const a = { x: mid.x - 20, y: mid.y };
      const b = { x: mid.x + 20, y: mid.y };
      const am = await onLandAt(page, a);
      const bm = await onLandAt(page, b);
      const apart = Math.hypot(am.x - bm.x, am.y - bm.y);
      // the press, the release and the click all on the open ground's own tap target, at two points of it 40 px apart: at
      // zoom 1 other things' 44 px targets may lie over it on the screen, so the events go to its element itself, which is
      // what a mouse pressed, slid and let go on that one thing sends; both points inside its drawn shape, and its middle
      // not where it is let go (else a tree at its middle would pass for one at the release)
      const ok = await mapSvg(page).evaluate((e, { id, a, b }) => {
        const el = [...e.querySelector(`[data-hit="${id}"]`).children].find((c) => c.getAttribute("pointer-events") === "all");
        const inFill = (q) => el.isPointInFill(new DOMPoint(q.x, q.y).matrixTransform(el.getScreenCTM().inverse()));
        return inFill(a) && inFill(b);
      }, { id: zone.id, a, b });
      must(ok, "the two points are not both inside the open ground");
      must(!near(zone.at, bm, apart / 4), "the open ground's middle is where the mouse is let go");
      await page.evaluate(({ id, a, b }) => {
        const el = [...document.querySelector(`[data-hit="${id}"]`).children].find((c) => c.getAttribute("pointer-events") === "all");
        const m = (q, extra = {}) => ({ bubbles: true, cancelable: true, composed: true, clientX: q.x, clientY: q.y, pointerId: 1, pointerType: "mouse", isPrimary: true, button: 0, ...extra });
        el.dispatchEvent(new PointerEvent("pointerdown", m(a)));
        el.dispatchEvent(new PointerEvent("pointermove", m(b)));
        el.dispatchEvent(new PointerEvent("pointerup", m(b)));
        el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, clientX: b.x, clientY: b.y, button: 0, detail: 1 }));
      }, { id: zone.id, a, b });
      const [it] = await newItems(ctx, sid, known, 1, `a child's tree from a mouse slid 40 px (the line says "${await said(page)}")`);
      must(near(it.at, bm, apart / 4), `pressed at ${fmt(am)}, let go at ${fmt(bm)} on the open ground: the child's tree stands at ${fmt(it.at)}`);
      await done(page);
    } finally {
      await putBack(ctx, sid, before);
    }
  });

  await check(`tools ${tag}: the palette offers Food forest first and Water by the third group${wedding ? ", as in an open design" : ""}`, page, async () => {
    await fresh(page, sid);
    await toolsHere(page);
    // the words as written, not as the style shows them (a phone's tabs are in capitals)
    const titles = page.__phone
      ? await page.getByRole("group", { name: "Kinds of things to place" }).getByRole("button").allTextContents()
      : await page.locator("section[aria-labelledby=pal-head] [role=group] > h3").allTextContents();
    const t = titles.map((x) => x.trim());
    const forest = t.findIndex((x) => /^Food forest$/i.test(x));
    const water = t.findIndex((x) => /^Water$/i.test(x));
    must(forest === 0 && water >= 0 && water <= 2, `the palette's groups come ${t.join(", ")}`);
  });

  await check(`tools ${tag}: a fruit tree's details offer plants at its feet, not small gifts`, page, async () => {
    const tree = (await itemsOf(ctx, sid)).find((i) => i.role === "orchard" && i.at && !i.row && !i.area);
    must(tree, "the design has no single fruit tree to open");
    await fresh(page, sid);
    await press(page, page.getByRole("group", { name: "See the design as" }).getByRole("button", { name: "List", exact: true }));
    await press(page, page.getByRole("button", { name: `Edit ${tree.label}`, exact: true }).first());
    const scope = page.__phone ? page.getByRole("region").filter({ has: page.getByRole("button", { name: /^Show (more of the details|the map again)$/ }) }) : await openTab(page, "Details");
    await scope.getByText(/at its feet|small gifts/i).first().waitFor({ timeout: WAIT });
    const t = await scope.innerText();
    must(/plants at its feet/i.test(t) && !/small gifts/i.test(t), `the tree's details say: ${(t.match(/[^\n]*(at its feet|small gifts)[^\n]*/i) ?? [""])[0]}`);
  });

  await check(`tools ${tag}: the ruling tags on plants start ${wedding ? "on in a wedding, and a wedding keeps a choice made before" : "off in an open design"}`, page, async () => {
    await fresh(page, sid);
    await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("sol:ruling-tags:")).forEach((k) => localStorage.removeItem(k)));
    await fresh(page, sid);
    if (page.__phone) await openTab(page, "View");
    else {
      const pop = page.getByRole("button", { name: /^Layers and key|^Key/ }).first();
      await press(page, pop);
    }
    const box = page.getByRole("checkbox", { name: /^Ruling bodies of the plants/ }).first();
    await box.waitFor({ timeout: WAIT });
    const on = await box.isChecked();
    must(on === !!wedding, `the ruling tags start ${on ? "on" : "off"}`);
    if (!wedding) return;
    // a wedding's choice was kept under "land" before it had a key of its own: a person who turned the tags off keeps them off
    try {
      await page.evaluate(() => localStorage.setItem("sol:ruling-tags:land", "off"));
      await fresh(page, sid);
      if (page.__phone) await openTab(page, "View");
      else await press(page, page.getByRole("button", { name: /^Layers and key|^Key/ }).first());
      await box.waitFor({ timeout: WAIT });
      must(!(await box.isChecked()), "a wedding whose tags were turned off before (kept as sol:ruling-tags:land) shows them on again");
    } finally {
      await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("sol:ruling-tags:")).forEach((k) => localStorage.removeItem(k)));
    }
  });
}

/* ------------------------------------------------------- one of every group */

/** Each entry: the group, the button's name (or the first), what it stores, and how it is placed. */
function entries(wedding) {
  return [
    { g: "great", role: /^(great-tree|family-tree)$/, plant: true },
    { g: "fruit", role: /^orchard$/, plant: true },
    { g: "fence", role: /^fence-(tree|shrub)$/, plant: true },
    { g: "berries", role: /^(berry|groundcover)$/, plant: true },
    { g: "forest", name: /^Shrub/, role: /^layer-plant$/, layer: true },
    { g: "water", name: /^Pond/, role: /^pond$/, word: /pond/ },
    { g: "water", name: /^Spring or well/, role: /^well$/, word: /well|spring/ },
    { g: "water", name: /^Water tank/, role: /^tank$/, word: /tank/ },
    { g: "water", name: /^Greywater reed bed/, role: /^greywater$/, word: /greywater|reed/ },
    { g: "water", name: /^Creek/, role: /^creek$/, line: true, word: /creek/ },
    { g: "water", name: /^Swale/, role: /^swale$/, line: true, word: /swale/ },
    { g: "soil", name: /^Compost$/, role: /^compost$/, word: /compost/ },
    { g: "soil", name: /^Compost toilet or septic/, role: /^blackwater$/, word: /toilet|septic|compost/ },
    { g: "shelter", name: /^House/, role: /^house$/, word: /house/ },
    { g: "shelter", name: /^Building/, role: /^building$/, word: /building/ },
    { g: "shelter", name: /^Path/, role: /^path$/, line: true, word: /path/ },
    { g: "shelter", name: /^A named area/, role: /^zone$/, area: true, word: /area/ },
    { g: "shelter", name: /^Garden/, role: /^garden$/, word: /garden/ },
    ...(wedding ? [{ g: "shelter", name: /^Wedding mound|^Mound/, role: /^mound$/, word: /mound/ }] : []),
    { g: "shelter", name: /^Gazebo/, role: /^gazebo$/, word: /gazebo/ },
    { g: "shelter", name: /^Summer sleeping place/, role: /^sleep-shelter$/, word: /sleeping/ },
    { g: "shelter", name: /^Clay bath house/, role: /^bath$/, word: /bath/ },
    { g: "shelter", name: /^Log hives/, role: /^hives$/, word: /hive/ },
    { g: "shelter", name: /^Hen shelter/, role: /^hens$/, word: /hen/ },
    { g: "shelter", name: /^Goat pen/, role: /^goats$/, word: /goat/ },
    { g: "wild", name: /^A home for wild neighbors/, role: /^habitat$/, word: /home|wild/ },
    ...(wedding ? [{ g: "gifts", name: /^Helping hands/, role: /^work$/, gift: true, word: /hands/ }] : []),
  ];
}

async function everyGroup({ ctx, page, sid, tag, wedding }) {
  for (const e of entries(wedding)) {
    const what = e.name ? e.name.source.replace(/[\^$\\]/g, "").split("|")[0] : `the first of ${GROUP[e.g].chip}`;
    await check(`palette ${tag}: ${GROUP[e.g].chip} / ${what} is stored where it was put, with its size and name, and drawn on the map`, page, async () => {
      const v0 = await viewOf(ctx, sid);
      const before = new Set(v0.plan.items.map((i) => i.id));
      try {
        await fresh(page, sid);
        const land = v0.plan.land;
        const label = await choose(page, e.g, e.name);
        if (e.gift) {
          const [it] = await newItems(ctx, sid, before, 1, `${label} to be added`);
          must(e.role.test(it.role) && !it.at && e.word.test(it.label), `the gift is ${it.role} "${it.label}" at ${fmt(it.at)}`);
          must((await mapSvg(page).locator(`[data-hit="${it.id}"]`).count()) === 0, "a gift with no spot is drawn on the map");
          return;
        }
        if (e.line) {
          const pts = await bareSpots(page, land, 2, { apart: 12 });
          for (const p of pts) await tapAt(page, p);
          await done(page);
          const [it] = await newItems(ctx, sid, before, 1, `${label} to be drawn`);
          must(e.role.test(it.role) && it.path?.length === 2 && pts.every((p, i) => near(it.path[i], p, 1)), `the ${label} is ${it.role} through ${it.path?.map(fmt).join(" ")}, tapped ${pts.map(fmt).join(" ")}`);
          must(e.word.test(it.label), `the ${label} is called "${it.label}"`);
          await onMap(page, it.id);
          return;
        }
        const [a] = await bareSpots(page, land, 1, { margin: e.area ? 8 : 4 });
        await tapAt(page, a);
        if (e.area) await press(page, page.getByRole("button", { name: "Place it here", exact: true }));
        if (e.layer) {
          const later = page.getByRole("button", { name: "Name it later", exact: true });
          await later.waitFor({ timeout: WAIT });
          await press(page, later);
        }
        const [it] = await newItems(ctx, sid, before, 1, `${label} to be placed (the line says "${await said(page)}")`);
        must(e.role.test(it.role), `${label} was stored as ${it.role}`);
        must(near(it.at, a, 1.2) && onLand(land, it.at), `${label} stands at ${fmt(it.at)}, tapped ${fmt(a)}`);
        if (e.plant) must((it.plantId || it.custom) && !it.area && it.qty === 1, `${label} holds ${JSON.stringify({ plantId: it.plantId, area: it.area, qty: it.qty })}`);
        else if (e.layer) must(it.layer === 3, `the shrub layer plant has layer ${it.layer}`);
        else {
          must(it.area && it.area.w >= 1.5 && it.area.h >= 1.5 && it.area.w <= land.widthM && it.area.h <= land.depthM, `${label} has the size ${JSON.stringify(it.area)}`);
          must(e.word.test(it.label), `${label} is called "${it.label}"`);
        }
        if (e.plant) must(new RegExp(label.split(/[ ,(]/)[0], "i").test(it.label), `${label} is called "${it.label}"`);
        await onMap(page, it.id);
      } finally {
        await putBack(ctx, sid, before);
      }
    });
  }
}

/* ------------------------------------------- shapes of their own (lane 4, B) */

/** The area of a ring of points (the shoelace sum), in square meters. */
const ringArea = (ring) => Math.abs(ring.reduce((t, a, i) => { const b = ring[(i + 1) % ring.length]; return t + a.x * b.y - b.x * a.y; }, 0)) / 2;
const ringOfItem = (it) => it.outline.map((q) => ({ x: it.at.x + q.x, y: it.at.y + q.y }));

/** A loop round `c` of radius `r` meters, as a hand draws it: `n` points, a little uneven, and with `shake` a little shaky. */
function loopAround(c, r, n = 36, shake = 0) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 1 + 0.16 * Math.sin(2 * a + 0.7) + shake * Math.sin(i * 2.9) * Math.cos(i * 1.3);
    out.push({ x: c.x + Math.cos(a) * r * k, y: c.y + Math.sin(a) * r * 0.75 * k });
  }
  return out;
}

/**
 * On a phone the map, the line under it and the tabs are pinned under the site's bar: the page is scrolled just so
 * far that they are pinned, the way a person sees them while working on the map, and nothing of the map is under the bar.
 */
async function mapInSight(page) {
  // full screen: the map fills the screen, and a person cannot scroll the page behind it
  if (await page.locator("aside[data-wr-full-slot]").count()) return;
  if (!page.__phone) return mapSvg(page).evaluate((e) => e.scrollIntoView({ block: "nearest" }));
  await page.evaluate(() => {
    const pin = document.querySelector("[data-design-pinned]");
    // not pinned (a short screen: the map scrolls with the page): as a person does, nothing when the whole map is in sight
    // below the site's bar, and otherwise the least scroll that shows it
    if (!pin) {
      const bar = document.querySelector("header")?.getBoundingClientRect().bottom ?? 64;
      const r = document.querySelector('svg[aria-label^="Map of the land"]')?.getBoundingClientRect();
      if (!r) return;
      if (r.top < bar) window.scrollBy(0, r.top - bar - 4);
      else if (r.bottom > window.innerHeight) window.scrollBy(0, r.bottom - window.innerHeight + 4);
      return;
    }
    const stuck = parseFloat(getComputedStyle(pin).top) || 0;
    window.scrollTo(0, Math.max(0, pin.getBoundingClientRect().top + window.scrollY - stuck));
  });
  await page.waitForTimeout(200);
}

/** A real drag through points in meters: the mouse held down, or one finger on the screen (CDP touch), let go at the end. */
async function dragThrough(page, pts) {
  await mapInSight(page);
  const scr = [];
  for (const p of pts) scr.push(await screenOf(page, p));
  if (page.__phone) {
    const cdp = await page.context().newCDPSession(page);
    const tp = (s) => [{ x: s.x, y: s.y, radiusX: 4, radiusY: 4, force: 1, id: 1 }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: tp(scr[0]) });
    for (const s of scr.slice(1)) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: tp(s) });
      await page.waitForTimeout(10);
    }
    // the finger stops before it lifts, so the browser takes no fling from it
    await page.waitForTimeout(250);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach().catch(() => {});
  } else {
    await page.mouse.move(scr[0].x, scr[0].y);
    await page.mouse.down();
    for (const s of scr.slice(1)) await page.mouse.move(s.x, s.y, { steps: 2 });
    await page.mouse.up();
  }
  await page.waitForTimeout(300);
}

/** A tap on the map for a shape drawn point by point, with the whole map in sight. */
async function tapShape(page, m) {
  await mapInSight(page);
  const svg = mapSvg(page);
  const s = await screenOf(page, m);
  const position = { x: Math.round(s.x - s.rx), y: Math.round(s.y - s.ry) };
  if (page.__phone) await svg.tap({ position });
  else await svg.click({ position });
  await page.waitForTimeout(150);
}

/** Pick an entry of Custom features by its name. */
async function custom(page, name) {
  const g = await group(page, "custom");
  const b = g.getByRole("button", { name, exact: false }).first();
  await press(page, b);
  await until(async () => (await b.getAttribute("aria-pressed")) === "true", WAIT, `${name} to be chosen`);
  // a shape of one's own is drawn on the map; a home goes down with a tap, from the palette the person is in
  if (/own shape/i.test(String(name))) await toolInSight(page, String(name));
}

/** A place for a shape of radius `r` meters: inside the line with room round it, as far from everything as the map allows. */
async function roomFor(page, land, r) {
  await mapInSight(page);
  const [c] = await bareSpots(page, land, 1, { margin: r + 3 });
  return c;
}

/** The ring of a stored thing lies inside the land, and the map draws it as a shape of its own. */
async function shapedOnMap(page, it) {
  await onMap(page, it.id);
  await until(async () => (await mapSvg(page).locator(`[data-item="${it.id}"][data-shaped]`).count()) > 0, WAIT, `the map to paint ${it.label} in its own shape`);
}

async function shapes({ ctx, page, sid, tag }) {
  const ids = async () => new Set((await itemsOf(ctx, sid)).map((i) => i.id));
  const land = async () => (await viewOf(ctx, sid)).plan.land;

  await check(`shapes ${tag}: Custom features comes second, holds the four homes and the five shapes, and By ruling body`, page, async () => {
    await fresh(page, sid);
    await toolsHere(page);
    const titles = page.__phone
      ? await page.getByRole("group", { name: "Kinds of things to place" }).getByRole("button").allTextContents()
      : await page.locator("section[aria-labelledby=pal-head] [role=group] > h3").allTextContents();
    must(titles.map((t) => t.trim().toLowerCase())[1] === "custom features", `the palette's groups come ${titles.join(", ")}`);
    const g = await group(page, "custom");
    const names = (await g.getByRole("button").allTextContents()).map((t) => t.trim());
    for (const n of ["Solarpunk ceramic dome", "Earthship", "Cob roundhouse", "Bamboo home", "Water of your own shape", "A swale of your own shape", "A healing whole", "An area of your own shape", "A patch of plants of your own shape"])
      must(names.some((x) => x.startsWith(n)), `Custom features has no "${n}": ${names.join(", ")}`);
    // By ruling body belongs to Custom features: in its group on a wide screen; on a phone, under its row of tiles while its
    // tab is the one chosen, and gone with another tab
    const ruling = () => page.locator("section[aria-labelledby=pal-head]").getByRole("button", { name: "By ruling body", exact: true });
    if (page.__phone) {
      must((await ruling().count()) === 1, "By ruling body is not shown with the Custom features tab");
      await press(page, page.getByRole("group", { name: "Kinds of things to place" }).getByRole("button", { name: GROUP.forest.chip, exact: true }));
      await until(async () => (await ruling().count()) === 0, WAIT, "By ruling body to go with the Food forest tab chosen");
    } else must((await g.getByRole("button", { name: "By ruling body", exact: true }).count()) === 1, `By ruling body is not in Custom features: ${names.join(", ")}`);
  });

  await check(`shapes ${tag}: an earthship from Custom features is a house that looks like one, where it was put`, page, async () => {
    const before = await ids();
    try {
      await fresh(page, sid);
      await custom(page, "Earthship");
      const [a] = await bareSpots(page, await land(), 1, { margin: 6 });
      await tapAt(page, a);
      const [it] = await newItems(ctx, sid, before, 1, "the earthship to be placed");
      must(it.role === "house" && it.look === "earthship" && near(it.at, a, 1.2), `the earthship is ${it.role} of look ${it.look} at ${fmt(it.at)}, tapped ${fmt(a)}`);
      await onMap(page, it.id);
    } finally {
      await putBack(ctx, sid, before);
    }
  });

  const drawn = async (what, name, role, { shake = 0, r = 7 } = {}) => {
    const before = await ids();
    try {
      await fresh(page, sid);
      await custom(page, name);
      const l = await land();
      const c = await roomFor(page, l, r);
      const loop = loopAround(c, r, 36, shake);
      await dragThrough(page, [...loop, loop[0]]);
      const [it] = await newItems(ctx, sid, before, 1, `${what} drawn by hand to be stored (the line says "${await said(page)}")`);
      must(it.role === role && it.outline?.length >= 3, `${what} was stored as ${it.role} with ${it.outline?.length ?? 0} points`);
      const ring = ringOfItem(it);
      const inside = ring.filter((p) => onLand(l, p)).length;
      must(inside === ring.length, `${inside} of ${ring.length} points of ${what} are on the land`);
      const want = ringArea(loop);
      const got = ringArea(ring);
      must(Math.abs(got - want) / want < 0.35, `${what} covers ${Math.round(got)} m2, and the hand drew ${Math.round(want)} m2`);
      const mid = { x: (Math.min(...loop.map((p) => p.x)) + Math.max(...loop.map((p) => p.x))) / 2, y: (Math.min(...loop.map((p) => p.y)) + Math.max(...loop.map((p) => p.y))) / 2 };
      must(near(it.at, mid, Math.max(1.5, r * 0.15)), `${what} stands at ${fmt(it.at)}, drawn round ${fmt(mid)}`);
      must(Math.abs(it.area.w - (Math.max(...ring.map((p) => p.x)) - Math.min(...ring.map((p) => p.x)))) < 0.1, `${what}'s area is not its ring's box: ${JSON.stringify(it.area)}`);
      await shapedOnMap(page, it);
      return it;
    } finally {
      await putBack(ctx, sid, before);
    }
  };

  await check(`shapes ${tag}: water of your own shape, drawn by a shaky hand, is a pond along the stroke, painted with its living edge`, page, async () => {
    await drawn("the pond", "Water of your own shape", "pond", { shake: 0.08 });
  });

  await check(`shapes ${tag}: a healing whole drawn by hand is stored in its shape, painted, and its details say what it is`, page, async () => {
    const before = await ids();
    try {
      await fresh(page, sid);
      await custom(page, "A healing whole");
      const l = await land();
      const c = await roomFor(page, l, 5);
      const loop = loopAround(c, 5, 30, 0.03);
      await dragThrough(page, [...loop, loop[0]]);
      const [it] = await newItems(ctx, sid, before, 1, `the healing whole to be stored (the line says "${await said(page)}")`);
      must(it.role === "healing" && it.outline?.length >= 3 && /healing whole/.test(it.label), `the healing whole is ${it.role} "${it.label}"`);
      await shapedOnMap(page, it);
      await fresh(page, sid);
      await press(page, page.getByRole("group", { name: "See the design as" }).getByRole("button", { name: "List", exact: true }));
      await press(page, page.getByRole("button", { name: `Edit ${it.label}`, exact: true }).first());
      const scope = page.__phone ? page.getByRole("region").filter({ has: page.getByRole("button", { name: /^Show (more of the details|the map again)$/ }) }) : await openTab(page, "Details");
      await scope.getByText(/Miyawaki style/).first().waitFor({ timeout: WAIT });
      const t = await scope.innerText();
      must(/humanure and compost/.test(t) && /microbiology, the life of your soil/.test(t), `the healing whole's details say: ${t.slice(0, 300)}`);
      must(!/handl|wash|glove|safe/i.test(t.match(/A healing whole:[^\n]*/)?.[0] ?? ""), "the healing whole's line gives advice on handling humanure");
    } finally {
      await putBack(ctx, sid, before);
    }
  });

  await check(`shapes ${tag}: the list's "Add something without the map" names a shape of your own, says the map draws it and adds nothing, and a home added there keeps its look`, page, async () => {
    const before = await ids();
    try {
      await fresh(page, sid);
      await press(page, page.getByRole("group", { name: "See the design as" }).getByRole("button", { name: "List", exact: true }));
      await press(page, page.getByRole("button", { name: "Add something without the map", exact: true }));
      const form = page.locator("form").filter({ has: page.getByRole("heading", { name: "Add something", exact: true }) });
      const what = form.getByLabel("What is it?");
      const add = form.getByRole("button", { name: "Add to the design", exact: true });
      for (const name of ["A healing whole", "Water of your own shape"]) {
        await what.selectOption({ label: name });
        await form.locator("[data-shape-pointer]").filter({ hasText: /drawn round by hand on the map/ }).waitFor({ timeout: WAIT });
        must(await add.isDisabled(), `"${name}" chosen in the list leaves Add to the design pressable, where it can add nothing`);
      }
      await what.selectOption({ label: "Earthship" });
      await press(page, add);
      const [it] = await newItems(ctx, sid, before, 1, "the Earthship added from the list");
      must(it.role === "house" && it.look === "earthship", `the Earthship added from the list is ${it.role} with the look ${it.look ?? "none"}`);
    } finally {
      await putBack(ctx, sid, before);
    }
  });

  await check(`shapes ${tag}: the list offers the family grove only while the design has none, and one added there is the grove`, page, async () => {
    const before = await ids();
    const groveName = "The family grove";
    const openForm = async () => {
      await press(page, page.getByRole("button", { name: "Add something without the map", exact: true }));
      const form = page.locator("form").filter({ has: page.getByRole("heading", { name: "Add something", exact: true }) });
      await form.waitFor({ timeout: WAIT });
      return form;
    };
    const offered = async (form) => (await form.getByLabel("What is it?").locator("option", { hasText: groveName }).count()) > 0;
    try {
      await fresh(page, sid);
      await press(page, page.getByRole("group", { name: "See the design as" }).getByRole("button", { name: "List", exact: true }));
      let form = await openForm();
      if (!(await itemsOf(ctx, sid)).some((i) => i.role === "zone" && i.grove)) {
        must(await offered(form), "the list does not offer the family grove to a design with none");
        await form.getByLabel("What is it?").selectOption({ label: groveName });
        await press(page, form.getByRole("button", { name: "Add to the design", exact: true }));
        const [it] = await newItems(ctx, sid, before, 1, "the family grove added from the list");
        must(it.role === "zone" && it.grove === true, `the family grove added from the list is ${it.role} "${it.label}" with grove ${it.grove ?? "unset"}`);
        form = await openForm();
      }
      must(!(await offered(form)), "the list offers the family grove again to a design that has one");
    } finally {
      await putBack(ctx, sid, before);
    }
  });

  await check(`shapes ${tag}: an area of your own shape tapped point by point, closed on its first point, keeps those points`, page, async () => {
    const before = await ids();
    try {
      await fresh(page, sid);
      await custom(page, "An area of your own shape");
      const l = await land();
      // points a good finger's width apart on a phone's map, so only a tap on the first point closes the shape
      const c = await roomFor(page, l, 11);
      const pts = [{ x: c.x - 10, y: c.y - 4 }, { x: c.x + 1, y: c.y - 8 }, { x: c.x + 10, y: c.y - 2 }, { x: c.x + 6, y: c.y + 7 }, { x: c.x - 4, y: c.y + 8 }];
      for (const p of pts) await tapShape(page, p);
      must(/tap the first point/i.test(await said(page)), `after five points the line says "${await said(page)}"`);
      await tapShape(page, pts[0]);
      const [it] = await newItems(ctx, sid, before, 1, `the area to be stored when its first point was tapped (the line says "${await said(page)}")`);
      must(it.role === "zone" && it.outline?.length === 5, `the tapped area is ${it.role} with ${it.outline?.length ?? 0} points`);
      const ring = ringOfItem(it);
      must(pts.every((p, i) => near(ring[i], p, 1)), `the area's points are ${ring.map(fmt).join(" ")}, the taps ${pts.map(fmt).join(" ")}`);
      await shapedOnMap(page, it);
      await done(page);
    } finally {
      await putBack(ctx, sid, before);
    }
  });

  await check(`shapes ${tag}: a swale of your own shape is drawn along the stroke by hand, and point by point with Done`, page, async () => {
    const before = await ids();
    try {
      await fresh(page, sid);
      await custom(page, "A swale of your own shape");
      const l = await land();
      const c = await roomFor(page, l, 10);
      const stroke = Array.from({ length: 30 }, (_, i) => ({ x: c.x - 10 + (20 * i) / 29, y: c.y + 2.5 * Math.sin(i / 5) }));
      await dragThrough(page, stroke);
      const [one] = await newItems(ctx, sid, before, 1, `the swale drawn by hand to be stored (the line says "${await said(page)}")`);
      must(one.role === "swale" && one.path?.length >= 2 && near(one.path[0], stroke[0], 1.2) && near(one.path.at(-1), stroke.at(-1), 1.2), `the swale is ${one.role} from ${fmt(one.path?.[0])} to ${fmt(one.path?.at(-1))}, drawn from ${fmt(stroke[0])} to ${fmt(stroke.at(-1))}`);
      await onMap(page, one.id);
      const mid = new Set([...before, one.id]);
      const taps = [{ x: c.x - 8, y: c.y + 6 }, { x: c.x, y: c.y + 7 }, { x: c.x + 8, y: c.y + 6 }];
      // what the line said after each tap, and the map as it was before Done: kept for a failure (a tap was once lost here
      // on a phone, in one run of 40 and more), since the check takes its swales away again before its screenshot
      const heardAfter = [];
      for (const p of taps) {
        await tapShape(page, p);
        heardAfter.push(await said(page));
      }
      const beforeDone = await page.screenshot();
      await done(page);
      const [two] = await newItems(ctx, sid, mid, 1, "the tapped swale to be stored on Done");
      if (!(two.role === "swale" && two.path?.length === 3 && taps.every((p, i) => near(two.path[i], p, 1)))) {
        mkdirSync(SHOTS, { recursive: true });
        const file = `${SHOTS}swale-taps-${tag.replace(/\W+/g, "-")}-before-done.png`;
        writeFileSync(file, beforeDone);
        throw new Error(`the tapped swale goes through ${two.path?.map(fmt).join(" ") ?? "none"}, tapped at ${taps.map(fmt).join(" ")}; the line said after each tap: ${heardAfter.map((h) => `"${h}"`).join(", ")}; the map before Done: ${file}`);
      }
    } finally {
      await putBack(ctx, sid, before);
    }
  });

  // lane 4: main's CI lost the middle of three tapped points (run 50214663866): it lay a little under half a meter off the
  // line between the others and was simplified away. Here the middle tap is on that line, so every run would lose it
  await check(`shapes ${tag}: a swale tapped point by point keeps a point tapped on the straight line between the others`, page, async () => {
    const before = await ids();
    try {
      await fresh(page, sid);
      await custom(page, "A swale of your own shape");
      const l = await land();
      const c = await roomFor(page, l, 10);
      const taps = [{ x: c.x - 8, y: c.y }, { x: c.x, y: c.y }, { x: c.x + 8, y: c.y }];
      for (const p of taps) await tapShape(page, p);
      must(/point 3/i.test(await said(page)), `after three taps the line says "${await said(page)}"`);
      await done(page);
      const [it] = await newItems(ctx, sid, before, 1, "the tapped swale to be stored on Done");
      must(it.role === "swale" && it.path?.length === 3 && taps.every((p, i) => near(it.path[i], p, 1)), `the tapped swale goes through ${it.path?.map(fmt).join(" ") ?? "none"}, tapped at ${taps.map(fmt).join(" ")}`);
    } finally {
      await putBack(ctx, sid, before);
    }
  });

  // lane 4: on a slow connection the server keeps a swale drawn by hand before the page hears so. A person goes on tapping
  // the next one meanwhile; the late answer cleared those taps (the line said "Point 1" twice, and the swale kept 2 points
  // of 3) and selected the drawn swale, whose sheet on a phone rose over Done. Found as a flake under load; held here on
  // purpose: the page hears the answer to the drawn swale 4 s after the server has it
  await check(`shapes ${tag}: taps made while a swale drawn by hand is still on its way are kept, and Done stays in reach`, page, async () => {
    const before = await ids();
    const HOLD = 4000;
    let held = 0;
    let heardAt = 0;
    const hold = async (route) => {
      if (held || !(route.request().postData() ?? "").includes("item.add")) return route.fallback();
      held++;
      const answer = await route.fetch();
      await new Promise((r) => setTimeout(r, HOLD));
      heardAt = Date.now();
      return route.fulfill({ response: answer });
    };
    try {
      await fresh(page, sid);
      await custom(page, "A swale of your own shape");
      const l = await land();
      const c = await roomFor(page, l, 10);
      const stroke = Array.from({ length: 30 }, (_, i) => ({ x: c.x - 10 + (20 * i) / 29, y: c.y + 2.5 * Math.sin(i / 5) }));
      await page.route("**/api/w/**", hold);
      await dragThrough(page, stroke);
      // the server has it; the page has not heard yet
      const [one] = await newItems(ctx, sid, before, 1, "the swale drawn by hand to be stored");
      const taps = [{ x: c.x - 8, y: c.y + 6 }, { x: c.x, y: c.y + 7 }, { x: c.x + 8, y: c.y + 6 }];
      const heardAfter = [];
      for (const p of taps) {
        await tapShape(page, p);
        heardAfter.push(await said(page));
      }
      const tapsDone = Date.now();
      if (!heardAt || heardAt > tapsDone) await until(async () => heardAt > 0, HOLD + WAIT, "the page to hear the late answer");
      must(tapsDone < heardAt, `the three taps took past the held answer (${HOLD} ms), so this check tested nothing: the line said ${heardAfter.map((h) => `"${h}"`).join(", ")}`);
      await painted(page);
      await painted(page);
      const lineBeforeDone = await said(page);
      await done(page);
      const [two] = await newItems(ctx, sid, new Set([...before, one.id]), 1, `the tapped swale to be stored on Done (the line said after each tap: ${heardAfter.map((h) => `"${h}"`).join(", ")}; once the late answer came: "${lineBeforeDone}"; nothing stored means the late answer took the taps)`);
      must(two.role === "swale" && two.path?.length === 3 && taps.every((p, i) => near(two.path[i], p, 1)), `the tapped swale goes through ${two.path?.map(fmt).join(" ") ?? "none"}, tapped at ${taps.map(fmt).join(" ")}; the line said after each tap: ${heardAfter.map((h) => `"${h}"`).join(", ")}`);
    } finally {
      await page.unroute("**/api/w/**", hold).catch(() => {});
      await putBack(ctx, sid, before);
    }
  });

  await check(`shapes ${tag}: a patch of plants of your own shape is of the plant picked beside the map, as many as its ground holds`, page, async () => {
    const before = await ids();
    try {
      await fresh(page, sid);
      await custom(page, "A patch of plants of your own shape");
      const pick = page.getByLabel("The plant for the patch", { exact: true });
      await pick.waitFor({ timeout: WAIT });
      const options = await pick.locator("option").evaluateAll((os) => os.map((o) => ({ v: o.value, t: o.textContent.trim() })));
      must(options.length > 1, "the patch offers no plants to pick");
      const fruit = options.find((o) => o.v.startsWith("orchard:")) ?? options[1];
      await pick.selectOption(fruit.v);
      const l = await land();
      const c = await roomFor(page, l, 8);
      const loop = loopAround(c, 8, 32, 0.04);
      await dragThrough(page, [...loop, loop[0]]);
      const [it] = await newItems(ctx, sid, before, 1, `the patch to be stored (the line says "${await said(page)}")`);
      must(it.outline?.length >= 3 && it.plantId === fruit.v.split(":")[1], `the patch is of ${it.plantId}, ${fruit.t} was picked`);
      must(it.qty >= 1 && it.qty < (it.area.w * it.area.h) / 0.5, `the patch holds ${it.qty} plants on ${Math.round(ringArea(ringOfItem(it)))} m2`);
      await shapedOnMap(page, it);
    } finally {
      await putBack(ctx, sid, before);
    }
  });

  await check(`shapes ${tag}: a shape too small, or one that crosses itself, is refused with a sentence and nothing is stored`, page, async () => {
    const before = await ids();
    try {
      await fresh(page, sid);
      await custom(page, "Water of your own shape");
      const l = await land();
      const c = await roomFor(page, l, 9);
      const eight = Array.from({ length: 40 }, (_, i) => {
        const a = (i / 40) * Math.PI * 2;
        return { x: c.x + 8 * Math.sin(a), y: c.y + 5 * Math.sin(a) * Math.cos(a) };
      });
      await dragThrough(page, [...eight, eight[0]]);
      await until(async () => /crosses itself/.test(await said(page)), WAIT, "the line to say the shape crosses itself").catch(async () => {
        throw new Error(`a figure of eight was not refused in words: the line says "${await said(page)}"`);
      });
      for (const p of [c, { x: c.x + 0.4, y: c.y }, { x: c.x + 0.2, y: c.y + 0.4 }]) await tapShape(page, p);
      await tapShape(page, c);
      await until(async () => /too small/.test(await said(page)), WAIT, "the line to say the shape is too small").catch(async () => {
        throw new Error(`a crumb of a shape was not refused in words: the line says "${await said(page)}"`);
      });
      const now = await itemsOf(ctx, sid);
      must(now.filter((i) => !before.has(i.id)).length === 0, `refused shapes were stored: ${now.filter((i) => !before.has(i.id)).map((i) => i.label).join(", ")}`);
    } finally {
      await putBack(ctx, sid, before);
    }
  });

  await check(`shapes ${tag}: Change its shape: a handle dragged moves that point of the stored ring, and only that point`, page, async () => {
    const before = await ids();
    try {
      await fresh(page, sid);
      await custom(page, "An area of your own shape");
      const l = await land();
      const c = await roomFor(page, l, 11);
      const pts = [{ x: c.x - 10, y: c.y - 4 }, { x: c.x + 8, y: c.y - 7 }, { x: c.x + 10, y: c.y + 6 }, { x: c.x - 7, y: c.y + 8 }];
      for (const p of pts) await tapShape(page, p);
      await tapShape(page, pts[0]);
      const [it] = await newItems(ctx, sid, before, 1, "the area to change to be stored");
      const ring0 = ringOfItem(it);
      await done(page);
      await fresh(page, sid);
      await press(page, page.getByRole("group", { name: "See the design as" }).getByRole("button", { name: "List", exact: true }));
      await press(page, page.getByRole("button", { name: `Edit ${it.label}`, exact: true }).first());
      const change = page.getByRole("button", { name: "Change its shape", exact: true }).first();
      await change.waitFor({ timeout: WAIT });
      await press(page, change);
      const handle = mapSvg(page).locator('[data-wr-shape-point="1"]');
      await handle.waitFor({ timeout: WAIT });
      must((await mapSvg(page).locator("[data-wr-shape-point]").count()) === 4, "the shape does not show one handle per point");
      const from = ring0[1];
      const to = { x: from.x + 4, y: from.y - 3 };
      await dragThrough(page, [from, { x: from.x + 1, y: from.y - 0.5 }, { x: from.x + 2.5, y: from.y - 2 }, to]);
      const moved = await until(async () => {
        const n = (await itemsOf(ctx, sid)).find((i) => i.id === it.id);
        return n && !near(ringOfItem(n)[1], from, 0.5) ? n : null;
      }, WAIT, "the dragged point to be stored");
      const ring1 = ringOfItem(moved);
      must(near(ring1[1], to, 1.5), `point 2 is at ${fmt(ring1[1])}, dragged to ${fmt(to)}`);
      must([0, 2, 3].every((k) => near(ring1[k], ring0[k], 0.1)), `the other points moved: ${ring1.map(fmt).join(" ")}, were ${ring0.map(fmt).join(" ")}`);
      await done(page);
    } finally {
      await putBack(ctx, sid, before);
    }
  });

  await check(`shapes ${tag}: Draw it again sends the thing's spot with its new shape, and the new shape stands where it was drawn`, page, async () => {
    const before = await ids();
    try {
      await fresh(page, sid);
      await custom(page, "An area of your own shape");
      const l = await land();
      const c = await roomFor(page, l, 11);
      const first = [{ x: c.x - 10, y: c.y - 4 }, { x: c.x + 8, y: c.y - 7 }, { x: c.x + 10, y: c.y + 6 }, { x: c.x - 7, y: c.y + 8 }];
      for (const p of first) await tapShape(page, p);
      await tapShape(page, first[0]);
      const [it] = await newItems(ctx, sid, before, 1, "the area to draw again to be stored");
      await done(page);
      await fresh(page, sid);
      await press(page, page.getByRole("group", { name: "See the design as" }).getByRole("button", { name: "List", exact: true }));
      await press(page, page.getByRole("button", { name: `Edit ${it.label}`, exact: true }).first());
      await press(page, page.getByRole("button", { name: "Draw it again", exact: true }).first());
      const again = [{ x: c.x - 6, y: c.y - 6 }, { x: c.x + 6, y: c.y - 6 }, { x: c.x + 7, y: c.y + 5 }, { x: c.x - 6, y: c.y + 6 }];
      for (const p of again) await tapShape(page, p);
      // the very request the browser sends: the thing's spot travels with its offsets, so a move made elsewhere cannot shift the shape
      const sent = page.waitForRequest((r) => r.url().includes("/api/w/do") && /"step":"item.update"/.test(r.postData() ?? "") && /"outline"/.test(r.postData() ?? ""), { timeout: WAIT });
      await tapShape(page, again[0]);
      const body = JSON.parse((await sent).postData());
      must(body.patch?.at && Array.isArray(body.patch?.outline) && body.id === it.id, `Draw it again sent ${JSON.stringify(body).slice(0, 200)}`);
      const now = await until(async () => {
        const n = (await itemsOf(ctx, sid)).find((i) => i.id === it.id);
        return n && near(ringOfItem(n)[0], again[0], 1) ? n : null;
      }, WAIT, "the shape drawn again to be stored");
      must(again.every((p, i) => near(ringOfItem(now)[i], p, 1)), `the shape drawn again stands at ${ringOfItem(now).map(fmt).join(" ")}, drawn at ${again.map(fmt).join(" ")}`);
    } finally {
      await putBack(ctx, sid, before);
    }
  });
}

/**
 * A shape drawn near a corner, then the land made an oval. Each change of the line lays the living fence along it again
 * (fitToLine): measured on these designs, 12 to 16 fence rows come back as new rows, some of other plants, and no step
 * gives a row its old id back. So this runs after every other tools check on the design, one per size, and the callers
 * use the design for nothing after checkTools. It takes back its own pond and puts the line back, and fails if the line
 * does not come back.
 */
async function cornerToOval({ ctx, page, sid, tag }) {
  const ids = async () => new Set((await itemsOf(ctx, sid)).map((i) => i.id));
  const land = async () => (await viewOf(ctx, sid)).plan.land;
  await check(`shapes ${tag}: a shape drawn near a corner, then the land made an oval, is moved whole inside the new line, and I say so`, page, async () => {
    const before = await ids();
    const land0 = await land();
    try {
      await fresh(page, sid);
      // the land as a square first, so a corner is land; then a pond drawn in that corner
      await openLandPanel(page);
      await press(page, page.locator('#land-body button[data-shape="square"]'));
      const anyway = page.getByRole("button", { name: "Change the shape anyway", exact: true });
      await page.waitForTimeout(300);
      if (await anyway.count()) await press(page, anyway.first());
      await until(async () => (await land()).boundary?.length === 4, WAIT, "the square line to be kept");
      const sq = await land();
      const r = Math.min(sq.widthM, sq.depthM) * 0.05;
      const c = { x: sq.widthM * 0.11, y: sq.depthM * 0.11 };
      await fresh(page, sid);
      await custom(page, "Water of your own shape");
      const loop = loopAround(c, r, 30, 0.03);
      await dragThrough(page, [...loop, loop[0]]);
      const [pond] = await newItems(ctx, sid, before, 1, `the corner pond to be stored (the line says "${await said(page)}")`);
      await done(page);
      // now the oval: the corner is no longer land
      await openLandPanel(page);
      await press(page, page.locator('#land-body button[data-shape="oval"]'));
      await page.waitForTimeout(300);
      if (await anyway.count()) await press(page, anyway.first());
      await until(async () => (await land()).boundary?.length > 4, WAIT, "the oval line to be kept");
      const ov = await land();
      const after = await until(async () => {
        const n = (await itemsOf(ctx, sid)).find((i) => i.id === pond.id);
        return n && ringOfItem(n).every((p) => onLand(ov, p)) ? n : null;
      }, WAIT, "every point of the pond's ring to be inside the oval");
      must(JSON.stringify(after.outline) === JSON.stringify(pond.outline) && JSON.stringify(after.area) === JSON.stringify(pond.area), "the pond's shape changed when it was moved inside the line");
      must(!near(after.at, pond.at, 0.5), `the pond still stands at ${fmt(after.at)}`);
      await until(async () => new RegExp(`I moved ${pond.label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}.* inside the line\\.`).test(await heard(page)), WAIT, "the page to say the pond was moved inside").catch(async () => {
        throw new Error(`nothing says ${pond.label} was moved inside: "${await heard(page)}"`);
      });
    } finally {
      await putBack(ctx, sid, before);
      // the land as it was: its own line again (through the API), and said if it is not
      await apiDo(ctx, sid, { step: "land.set", boundary: land0.boundary ?? null, ...(land0.boundary && land0.boundarySoft ? { boundarySoft: true } : {}) });
      const land1 = await land();
      must(JSON.stringify(land1.boundary ?? null) === JSON.stringify(land0.boundary ?? null), "the land's line did not come back as it was after the corner check");
    }
  });
}

/* --------------------------------------- full screen is the whole editor (C) */

const slot = (page) => page.locator("aside[data-wr-full-slot]");

/** Open the design map full screen with its own button, and wait for the editor to be in the layer beside (or under) it. */
async function openFull(page) {
  const opener = page.getByRole("button", { name: "Full screen map", exact: true });
  await opener.waitFor({ timeout: WAIT });
  await press(page, opener);
  await slot(page).waitFor({ timeout: WAIT });
  // a phone remembers the tab it had open: the tools are in the Plant tab
  if (page.__phone) {
    const tab = slot(page).getByRole("tablist", { name: "The design" }).getByRole("tab", { name: "Plant", exact: true });
    await tab.waitFor({ timeout: WAIT });
    if ((await tab.getAttribute("aria-selected")) !== "true") await press(page, tab);
  }
  await slot(page).getByRole("group", { name: "Tools", exact: true }).waitFor({ timeout: WAIT });
}
/** Close full screen with its own button; when it is already closed (a check that closed it itself, then its finally), nothing is waited for. */
async function closeFull(page) {
  if (!(await slot(page).count())) return;
  await press(page, page.getByRole("button", { name: "Close full screen map", exact: true }));
  await slot(page).waitFor({ state: "detached", timeout: WAIT });
}
/** Press a tool in the layer (unfolding More tools there when it is folded). */
async function toolInFull(page, name) {
  const s = slot(page);
  if (page.__phone) {
    const tab = s.getByRole("tablist", { name: "The design" }).getByRole("tab", { name: "Plant", exact: true });
    if ((await tab.getAttribute("aria-selected")) !== "true") await press(page, tab);
  }
  if (name === "Select a thing" || name === "Place a thing") return press(page, s.getByRole("button", { name, exact: true }));
  const group = s.getByRole("group", { name: "More tools", exact: true });
  if (!(await group.isVisible().catch(() => false))) await press(page, s.getByRole("button", { name: /^More tools/ }).first());
  await press(page, group.getByRole("button", { name, exact: true }));
}
/** Press Done in the layer. */
async function doneInFull(page) {
  await press(page, slot(page).getByRole("button", { name: "Done", exact: true }));
  await until(async () => (await slot(page).getByRole("button", { name: "Select a thing", exact: true }).getAttribute("aria-pressed")) === "true", WAIT, "Select to be on again");
}
/** Tap the map in full screen at a place in meters (no scrolling: the layer fills the screen). */
async function tapFull(page, m) {
  const svg = mapSvg(page);
  const s = await screenOf(page, m);
  const position = { x: Math.round(s.x - s.rx), y: Math.round(s.y - s.ry) };
  if (page.__phone) await svg.tap({ position });
  else await svg.click({ position });
  // what the tap changed is drawn before the next step (a wait on the page, not on the clock)
  await painted(page);
}
/** Pick an entry of Custom features in the layer (on a phone: its Plant tab, then the Custom features chip). */
async function customInFull(page, name) {
  const s = slot(page);
  if (page.__phone) {
    const tab = s.getByRole("tablist", { name: "The design" }).getByRole("tab", { name: "Plant", exact: true });
    if ((await tab.getAttribute("aria-selected")) !== "true") await press(page, tab);
    await press(page, s.getByRole("group", { name: "Kinds of things to place" }).getByRole("button", { name: "Custom features", exact: true }));
  }
  const b = s.getByRole("group", { name: "Custom features", exact: true }).first().getByRole("button", { name, exact: false }).first();
  await press(page, b);
  await until(async () => (await b.getAttribute("aria-pressed")) === "true", WAIT, `${name} to be chosen in full screen`);
}
/** A thing's details in full screen: the Details tab beside the map, or on a phone the sheet that rises over it. */
async function detailsInFull(page) {
  if (page.__phone) return page.getByRole("region").filter({ has: page.getByRole("button", { name: /^Show (more of the details|the map again)$/ }) });
  const s = slot(page);
  await press(page, s.getByRole("tablist", { name: "Beside the map" }).getByRole("tab", { name: "Details", exact: true }));
  return s;
}
/** How many Done buttons the page shows, and how many line-with-Done wrappers of the wide page are left outside the layer. */
const doneCount = (page) =>
  page.evaluate(() => ({
    done: [...document.querySelectorAll("button")].filter((b) => b.textContent.trim() === "Done" && b.offsetParent).length,
    inLayer: [...document.querySelectorAll("aside[data-wr-full-slot] button")].filter((b) => b.textContent.trim() === "Done" && b.offsetParent).length,
    held: document.querySelectorAll("[data-design-status]").length,
  }));

/** A spot on the map in full screen that is in sight and inside the line. */
async function spotFull(page, land, n = 1, apart = 10) {
  return bareSpots(page, land, n, { apart, margin: 4 });
}

/** Two frames painted: whatever the last step changed is drawn now. */
const painted = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
/** The line's own Undo in the layer (it shows for a while after each step), not More's. */
const lineUndos = (page) => slot(page).evaluate((s) => [...s.querySelectorAll("button")].filter((b) => b.textContent.trim() === "Undo" && b.offsetParent).length);
/**
 * In sight where it is, without scrolling to it: its middle is inside the window and inside the layer's own scrolling box
 * (when it is in that box), and what is at that middle is the element itself.
 */
async function inSightInLayer(loc) {
  if (!(await loc.count())) return { ok: false, why: "not there at all" };
  return loc.first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    const box = el.closest("aside[data-wr-full-slot]")?.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const inWin = r.width > 0 && r.height > 0 && x >= 0 && y >= 0 && x <= window.innerWidth && y <= window.innerHeight;
    const inBox = !box || (y >= box.top && y <= box.bottom && x >= box.left && x <= box.right);
    const hit = inWin ? document.elementFromPoint(x, y) : null;
    const ok = inWin && inBox && !!hit && (hit === el || el.contains(hit));
    return { ok, why: `its middle at ${Math.round(x)},${Math.round(y)}; the layer's box ${box ? `${Math.round(box.top)} to ${Math.round(box.bottom)}` : "none"}; at its middle: ${hit ? hit.tagName.toLowerCase() + (hit.textContent ? ` "${hit.textContent.trim().slice(0, 30)}"` : "") : "nothing"}` };
  });
}
/** Pick a fruit tree in the layer and plant it at a bare spot; returns what was stored. */
async function fruitInFull(page, ctx, sid, before, land, { keepSheet = false } = {}) {
  const s = slot(page);
  if (page.__phone) {
    await press(page, s.getByRole("tablist", { name: "The design" }).getByRole("tab", { name: "Plant", exact: true }));
    await press(page, s.getByRole("group", { name: "Kinds of things to place" }).getByRole("button", { name: "Fruit", exact: true }));
  }
  await press(page, s.getByRole("group", { name: "Fruit", exact: true }).first().getByRole("button").first());
  const [a] = await spotFull(page, land);
  await tapFull(page, a);
  const [it] = await newItems(ctx, sid, before, 1, "a fruit tree placed in full screen");
  // on a phone the tree placed is selected and its details sheet opens over the layer; on a slow machine it opens after the
  // tree is stored, so wait for it before closing it, or it opens after and stays (CI on PR 78)
  if (page.__phone) {
    await detailSheet(page).waitFor({ timeout: WAIT });
    if (!keepSheet) await closeDetails(page);
  }
  return it;
}
const MORE = "More choices: undo, start over";
/** More's own panel, found by the button's aria-controls wherever it is drawn (in the layer, or over it on a phone). */
async function moreMenu(page) {
  const id = await slot(page).getByRole("button", { name: MORE, exact: true }).getAttribute("aria-controls");
  return page.locator(`[id="${id}"]`);
}
/** Whether a thing's middle is that thing as a finger finds it: on the screen, and nothing over it. */
async function tappableAtMiddle(loc) {
  return loc.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    const ok = x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight && !!hit && (hit === el || el.contains(hit));
    return { ok, why: `its middle at ${Math.round(x)},${Math.round(y)}; at its middle: ${hit ? hit.tagName.toLowerCase() + (hit.textContent ? ` "${hit.textContent.trim().slice(0, 30)}"` : "") : "nothing"}` };
  });
}

async function fullEditor({ ctx, page, sid, tag, wedding }) {
  const ids = async () => new Set((await itemsOf(ctx, sid)).map((i) => i.id));
  const land = async () => (await viewOf(ctx, sid)).plan.land;

  await check(`full ${tag}: full screen holds the whole editor once: the line that says what is happening, the tools, the palette and the tabs, none of it inert`, page, async () => {
    try {
      await fresh(page, sid);
      await openFull(page);
      const s = slot(page);
      must((await page.locator("section[aria-labelledby=pal-head]").count()) === 1, `there are ${await page.locator("section[aria-labelledby=pal-head]").count()} palettes on the page`);
      must((await s.locator("section[aria-labelledby=pal-head]").count()) === 1, "the palette is not in the full screen layer");
      const tabs = page.__phone ? ["Plant", "View", "Land", "Grow"] : ["Details", "Land", "Grow"];
      const list = s.getByRole("tablist", { name: page.__phone ? "The design" : "Beside the map" });
      for (const t of tabs) must((await list.getByRole("tab", { name: t, exact: true }).count()) === 1, `the layer has no ${t} tab`);
      must((await page.getByRole("tablist", { name: page.__phone ? "The design" : "Beside the map" }).count()) === 1, "the tabs are on the page twice");
      const status = s.locator("[role=status]").first();
      must((await status.count()) === 1, "the line that says what is happening is not in the layer");
      must(await status.evaluate((el) => !el.closest("[inert]")), "the line that says what is happening is inert");
      must(await s.evaluate((el) => !el.closest("[inert]")), "the layer's tools are inert");
    } finally {
      await closeFull(page).catch(() => {});
    }
  });

  await check(`full ${tag}: in full screen a plant is picked, placed, selected, its panel opens${wedding ? " with its two tabs" : ""}, and Undo takes it back`, page, async () => {
    const before = await ids();
    try {
      await fresh(page, sid);
      await openFull(page);
      const s = slot(page);
      if (page.__phone) {
        await press(page, s.getByRole("tablist", { name: "The design" }).getByRole("tab", { name: "Plant", exact: true }));
        await press(page, s.getByRole("group", { name: "Kinds of things to place" }).getByRole("button", { name: "Fruit", exact: true }));
      }
      const fruit = s.getByRole("group", { name: "Fruit", exact: true }).first();
      await press(page, fruit.getByRole("button").first());
      const [a] = await spotFull(page, await land());
      await tapFull(page, a);
      const [it] = await newItems(ctx, sid, before, 1, "a fruit tree placed in full screen");
      must(it.role === "orchard" && near(it.at, a, 1.2), `full screen placed ${it.role} at ${fmt(it.at)}, tapped ${fmt(a)}`);
      await until(async () => /Placed/.test(await s.locator("[role=status]").first().innerText()), WAIT, "the line in the layer to say it was placed");
      // on a phone the new thing's sheet rises by itself: put it away, as a person would, to select by tapping the map
      if (page.__phone) await closeDetails(page).catch(() => {});
      await toolInFull(page, "Select a thing");
      await tapFull(page, it.at);
      // beside the map, the Details panel itself: More's menu in the layer names the step too ("Undo: placed ..."), hidden until opened
      const scope = page.__phone ? page.getByRole("region").filter({ has: page.getByRole("button", { name: /^Show (more of the details|the map again)$/ }) }) : s.getByRole("tabpanel", { name: "Details", exact: true });
      if (!page.__phone) await press(page, s.getByRole("tablist", { name: "Beside the map" }).getByRole("tab", { name: "Details", exact: true }));
      await scope.getByText(it.label, { exact: false }).first().waitFor({ timeout: WAIT });
      if (wedding) {
        const about = scope.getByRole("tablist", { name: /^About / });
        await about.waitFor({ timeout: WAIT });
        for (const t of ["Design details", "Wedding registry"]) must((await about.getByRole("tab", { name: t, exact: true }).count()) === 1, `the item's panel has no ${t} tab in full screen`);
      }
      if (page.__phone) {
        // the phone's sheet rises over the full screen map: what is at its middle is the sheet itself
        const top = await scope.first().evaluate((el) => {
          const r = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + 30));
        });
        must(top, "the item's sheet is under the full screen map");
        await press(page, scope.getByRole("button", { name: "Close", exact: true }).first());
      }
      const undo = s.getByRole("button", { name: /^Undo/ }).first();
      await undo.waitFor({ timeout: WAIT });
      await press(page, undo);
      await until(async () => !(await itemsOf(ctx, sid)).some((i) => i.id === it.id), WAIT, "Undo in full screen to take the fruit tree away");
    } finally {
      await closeFull(page).catch(() => {});
      await putBack(ctx, sid, before);
    }
  });

  // on a phone Escape closes a thing's sheet before full screen; beside the map on a wide screen the first Escape lets go of
  // the thing, as a person stepping back one level expects, and only the next closes full screen (CP-F9, the closing proof:
  // with the pond selected, the first Escape closed full screen)
  if (!page.__phone) {
    await check(`full ${tag}: with a thing selected in full screen, the first Escape lets go of it and the second closes full screen`, page, async () => {
      try {
        await fresh(page, sid);
        await openFull(page);
        const it = (await itemsOf(ctx, sid)).find((i) => i.at && !i.row && !i.area);
        await toolInFull(page, "Select a thing");
        await tapFull(page, it.at);
        const s = await detailsInFull(page);
        const panel = s.getByRole("tabpanel", { name: "Details", exact: true });
        await panel.getByText(it.label, { exact: false }).first().waitFor({ timeout: WAIT });
        await page.keyboard.press("Escape");
        await panel.getByText(it.label, { exact: false }).first().waitFor({ state: "hidden", timeout: WAIT }).catch(() => {});
        await painted(page);
        const still = (await slot(page).count()) === 1;
        const kept = still && (await panel.getByText(it.label, { exact: false }).count()) > 0;
        must(still && !kept, still ? `after one Escape, ${it.label} is still selected beside the map` : `the first Escape closed full screen with ${it.label} selected, instead of letting go of it`);
        const on = await focusName(page);
        must(on !== "the page itself (nothing)", "after letting go of the thing, focus is on nothing");
        await page.keyboard.press("Escape");
        await slot(page).waitFor({ state: "detached", timeout: WAIT });
      } finally {
        await closeFull(page).catch(() => {});
      }
    });

    // an Escape pressed while typing in the thing's own fields is the field's: the thing stays selected and what was typed
    // is kept (the read of PR 101: renamed "the pond renamed", Escape let go of the pond and its name stayed "the pond"),
    // and an Escape that ends a composition (choosing among an input method's suggestions) lets go of nothing
    await check(`full ${tag}: in full screen, Escape while typing a thing's name keeps the thing selected and the name typed`, page, async () => {
      const before = await itemsOf(ctx, sid);
      const it = before.find((i) => i.at && !i.row && !i.area);
      try {
        await fresh(page, sid);
        await openFull(page);
        await toolInFull(page, "Select a thing");
        await tapFull(page, it.at);
        const s = await detailsInFull(page);
        const panel = s.getByRole("tabpanel", { name: "Details", exact: true });
        const name = panel.getByLabel(/^(What we call it|Its name)/).first();
        await name.waitFor({ timeout: WAIT });
        // an input method's Escape: it ends the composition, and nothing else (the thing stays, full screen stays)
        await name.evaluate((el) => el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true, isComposing: true })));
        await painted(page);
        must(await name.isVisible(), `an Escape that ends a composition let go of ${it.label} or closed full screen`);
        // then an Escape of the person's own while typing: it leaves the field, so what was typed is kept, and goes no
        // further: the thing stays selected and full screen stays open (one level at a time)
        const typed = `${it.label} renamed`;
        await name.fill(typed);
        await page.keyboard.press("Escape");
        await painted(page);
        await until(async () => (await itemsOf(ctx, sid)).find((i) => i.id === it.id)?.label === typed, WAIT, `the name typed before Escape ("${typed}") to be kept; it is "${(await itemsOf(ctx, sid)).find((i) => i.id === it.id)?.label}"`);
        const still = page.getByRole("tabpanel", { name: "Details", exact: true }).getByLabel(/^(What we call it|Its name)/).first();
        must((await still.isVisible().catch(() => false)) && (await still.inputValue()) === typed, `after Escape in the name field ${it.label} is no longer selected`);
        must((await slot(page).count()) === 1, "Escape in the name field closed full screen, a level too far");
      } finally {
        await closeFull(page).catch(() => {});
        if (it) await apiDo(ctx, sid, { step: "item.update", id: it.id, patch: { label: it.label } }).catch(() => {});
      }
    });
  }

  await check(`full ${tag}: every More tool works in full screen: a row, an area, a line, a child's tree and a note`, page, async () => {
    const v0 = await viewOf(ctx, sid);
    const before = new Set(v0.plan.items.map((i) => i.id));
    const notes0 = new Set(v0.plan.notes.map((n) => n.id));
    try {
      await fresh(page, sid);
      await openFull(page);
      const s = slot(page);
      const l = await land();
      let known = new Set(before);
      const made = async (what) => {
        const [it] = await newItems(ctx, sid, known, 1, what);
        known = new Set([...known, it.id]);
        // on a phone the new thing's sheet rises from under the tabs, over the tools: put it away, as a person does. It can
        // rise a moment after the thing is stored, so wait for it first, or the close finds nothing and the sheet stays
        if (page.__phone) {
          await detailSheet(page).waitFor({ timeout: WAIT });
          await closeDetails(page);
        }
        return it;
      };
      await toolInFull(page, "A row");
      const [a, b] = await spotFull(page, l, 2, 12);
      await tapFull(page, a);
      await tapFull(page, b);
      const row = await made("a row drawn in full screen");
      must(row.row && near(row.at, a, 1.2) && near(row.row, b, 1.2), `the row runs ${fmt(row.at)} to ${fmt(row.row)}`);
      await toolInFull(page, "An area");
      const [c] = await spotFull(page, l, 1);
      await tapFull(page, c);
      await press(page, s.getByRole("button", { name: "Place it here", exact: true }));
      const area = await made("an area placed in full screen");
      must(area.area && near(area.at, c, 1.2), `the area stands at ${fmt(area.at)}`);
      await toolInFull(page, "A line");
      const [d, e] = await spotFull(page, l, 2, 12);
      await tapFull(page, d);
      await tapFull(page, e);
      await doneInFull(page);
      const line = await made("a line drawn in full screen");
      must(line.path?.length === 2, `the line has ${line.path?.length} points`);
      await toolInFull(page, "A child's tree");
      const [f] = await spotFull(page, l, 1);
      await tapFull(page, f);
      const child = await made("a child's tree planted in full screen");
      must(child.role === "child-tree", `the child's tree is ${child.role}`);
      await toolInFull(page, "A note");
      const [g] = await spotFull(page, l, 1);
      await tapFull(page, g);
      const sheet = page.getByRole("dialog", { name: "A note on the map" });
      await sheet.waitFor({ timeout: WAIT });
      await sheet.getByLabel("About", { exact: true }).selectOption({ label: "This spot on the land" });
      await sheet.getByLabel("Your note", { exact: true }).fill("Pinned in full screen.");
      await press(page, sheet.getByRole("button", { name: "Pin it", exact: true }));
      await until(async () => (await viewOf(ctx, sid)).plan.notes.some((n) => !notes0.has(n.id) && n.text === "Pinned in full screen."), WAIT, "the note pinned in full screen to be stored");
      must(await slot(page).isVisible(), "pinning a note closed full screen");
    } finally {
      await closeFull(page).catch(() => {});
      await putBack(ctx, sid, before, notes0);
    }
  });

  await check(`full ${tag}: a tool started in full screen leaves the page behind it where it was, and once full screen closes a tool started brings the map and Done in sight again`, page, async () => {
    try {
      await fresh(page, sid);
      await openFull(page);
      const y0 = await page.evaluate(() => window.scrollY);
      for (const t of ["A row", "A line", "A note"]) {
        await toolInFull(page, t);
        // the tool is on (its Done is in the layer) and drawn, so any move of the page it would make has been made
        await slot(page).getByRole("button", { name: "Done", exact: true }).waitFor({ timeout: WAIT });
        await painted(page);
        const y = await page.evaluate(() => window.scrollY);
        must(y === y0, `starting ${t} in full screen moved the page behind it from ${y0} to ${y}`);
        await doneInFull(page);
      }
      await closeFull(page);
      // as a person does next: a tool from the panel under the map (on a short phone this scrolls the map away, and the app brings it back)
      await moreTool(page, "A row");
      await done(page);
    } finally {
      await closeFull(page).catch(() => {});
    }
  });

  await check(`full ${tag}: the line with Done is in the layer once while full screen is open, nothing of it is held behind, and after it closes it is on the page once${page.__phone ? "" : " and held under the site's bar"}`, page, async () => {
    try {
      await fresh(page, sid);
      await openFull(page);
      await toolInFull(page, "A line");
      const open = await doneCount(page);
      must(open.done === 1 && open.inLayer === 1 && open.held === 0, `in full screen with a tool on: ${JSON.stringify(open)} (one Done, in the layer, none held behind)`);
      await closeFull(page);
      const shut = await doneCount(page);
      must(shut.done === 1 && shut.inLayer === 0 && shut.held === (page.__phone ? 0 : 1), `after full screen with the tool still on: ${JSON.stringify(shut)}`);
      if (!page.__phone) {
        // scrolled down, as a person does, just so far that the line's own buttons under the map are at the foot of the
        // screen: the line with Done stays just under the site's bar
        await page.evaluate(() => {
          const col = document.querySelector("[data-design-status]")?.parentElement?.getBoundingClientRect();
          if (col) window.scrollBy(0, Math.max(0, col.bottom - window.innerHeight + 8));
        });
        await page.waitForTimeout(250);
        const at = await page.evaluate(() => {
          const bar = document.querySelector("header")?.getBoundingClientRect().bottom ?? 80;
          const r = document.querySelector("[data-design-status]")?.getBoundingClientRect();
          return r ? { bar: Math.round(bar), top: Math.round(r.top), scrolled: Math.round(window.scrollY) } : null;
        });
        must(!!at && at.top >= at.bar - 2 && at.top < 400, `after full screen the line with Done is not held under the site's bar: ${JSON.stringify(at)}`);
        must(await inReach(page.getByRole("button", { name: "Done", exact: true })), "after full screen, scrolled down, Done is not in reach");
      }
      await done(page);
    } finally {
      await closeFull(page).catch(() => {});
    }
  });

  await check(`full ${tag}: in full screen a shape of one's own is drawn by hand, changed with a handle, drawn again, and a healing whole drawn, each stored as drawn`, page, async () => {
    const before = await ids();
    try {
      await fresh(page, sid);
      await openFull(page);
      const l = await land();
      await customInFull(page, "An area of your own shape");
      const [c] = await bareSpots(page, l, 1, { margin: 13 });
      const loop = loopAround(c, 8, 30, 0.03);
      await dragThrough(page, [...loop, loop[0]]);
      const [it] = await newItems(ctx, sid, before, 1, `the shape drawn in full screen to be stored (the layer says "${await slot(page).locator("[role=status]").first().innerText()}")`);
      must(it.role === "zone" && it.outline?.length >= 3, `the shape drawn in full screen is ${it.role} with ${it.outline?.length ?? 0} points`);
      const ring0 = ringOfItem(it);
      must(ring0.every((p) => Math.hypot(p.x - c.x, p.y - c.y) <= 8 * 1.35), `the stored shape strays from the loop drawn round ${fmt(c)}: ${ring0.map(fmt).join(" ")}`);
      must(await slot(page).isVisible(), "drawing a shape closed full screen");
      // its details, where the person is: Change its shape, then a handle dragged
      let scope = await detailsInFull(page);
      await press(page, scope.getByRole("button", { name: "Change its shape", exact: true }).first());
      const handle = mapSvg(page).locator('[data-wr-shape-point="1"]');
      await handle.waitFor({ timeout: WAIT });
      const from = ring0[1];
      const to = { x: from.x + 2.5, y: from.y - 2 };
      await dragThrough(page, [from, { x: from.x + 0.8, y: from.y - 0.6 }, { x: from.x + 1.8, y: from.y - 1.4 }, to]);
      const moved = await until(async () => {
        const n = (await itemsOf(ctx, sid)).find((i) => i.id === it.id);
        return n && !near(ringOfItem(n)[1], from, 0.5) ? n : null;
      }, WAIT, "the point dragged in full screen to be stored");
      must(near(ringOfItem(moved)[1], to, 1.5), `in full screen point 2 is at ${fmt(ringOfItem(moved)[1])}, dragged to ${fmt(to)}`);
      await doneInFull(page);
      // Draw it again, from its details: select it with a tap inside it
      await toolInFull(page, "Select a thing");
      if (page.__phone) await closeDetails(page).catch(() => {});
      await tapFull(page, c);
      scope = await detailsInFull(page);
      await press(page, scope.getByRole("button", { name: "Draw it again", exact: true }).first());
      if (page.__phone) await closeDetails(page).catch(() => {});
      const again = loopAround({ x: c.x + 1, y: c.y + 1 }, 6, 30, 0.02);
      await dragThrough(page, [...again, again[0]]);
      const redrawn = await until(async () => {
        const n = (await itemsOf(ctx, sid)).find((i) => i.id === it.id);
        return n && ringOfItem(n).every((p) => Math.hypot(p.x - c.x - 1, p.y - c.y - 1) <= 6 * 1.35) ? n : null;
      }, WAIT, "the shape drawn again in full screen to be stored");
      must(!!redrawn, "the shape was not drawn again");
      if (await slot(page).getByRole("button", { name: "Done", exact: true }).count()) await doneInFull(page);
      // a healing whole, drawn by hand somewhere else
      const known = new Set([...before, it.id]);
      await customInFull(page, "A healing whole");
      const [h] = await bareSpots(page, l, 1, { margin: 8, avoid: ringOfItem(redrawn) });
      const hl = loopAround(h, 4.5, 30, 0.03);
      await dragThrough(page, [...hl, hl[0]]);
      const [heal] = await newItems(ctx, sid, known, 1, `the healing whole drawn in full screen to be stored (the layer says "${await slot(page).locator("[role=status]").first().innerText()}")`);
      must(heal.role === "healing" && heal.outline?.length >= 3, `the healing whole drawn in full screen is ${heal.role}`);
      await onMap(page, heal.id);
      must(await slot(page).isVisible(), "drawing a healing whole closed full screen");
    } finally {
      await closeFull(page).catch(() => {});
      await putBack(ctx, sid, before);
    }
  });

  await check(`full ${tag}: the Land and Grow tabs open in full screen, and closing puts the editor back where it was, once`, page, async () => {
    try {
      await fresh(page, sid);
      await openFull(page);
      const s = slot(page);
      const list = s.getByRole("tablist", { name: page.__phone ? "The design" : "Beside the map" });
      await press(page, list.getByRole("tab", { name: "Land", exact: true }));
      await s.getByRole("heading", { name: /Your land/ }).first().waitFor({ timeout: WAIT });
      await press(page, list.getByRole("tab", { name: "Grow", exact: true }));
      await s.getByText(/How whole is it|One thing to consider today/).first().waitFor({ timeout: WAIT });
      await closeFull(page);
      must((await page.locator("section[aria-labelledby=pal-head]").count()) === 1, "after full screen the palette is on the page more or less than once");
      // counted in the page itself: on a phone the tools are in the Plant tab, which may not be the one open
      must((await page.locator('button[aria-label="Select a thing"]').count()) === 1, "after full screen the tools are on the page more or less than once");
      must(await page.locator("#main-content [role=status]").first().evaluate((el) => !el.closest("[inert]")), "after full screen the page is still inert");
    } finally {
      await closeFull(page).catch(() => {});
    }
  });

  await check(`full ${tag}: once the line's own Undo has gone, More in the layer opens in sight with no tool on, and its Undo takes back the last step`, page, async () => {
    const before = await ids();
    try {
      await fresh(page, sid);
      await openFull(page);
      const s = slot(page);
      const it = await fruitInFull(page, ctx, sid, before, await land());
      await doneInFull(page);
      // the line's Undo shows for 10 s after a step; after that More is the only way back in full screen
      await until(async () => (await lineUndos(page)) === 0, WAIT, "the line's own Undo to go");
      await s.evaluate((el) => el.scrollTo({ top: 0 }));
      const more = s.getByRole("button", { name: MORE, exact: true });
      must((await more.count()) === 1, `More is in the full screen layer ${await more.count()} times`);
      await press(page, more);
      const undo = (await moreMenu(page)).getByRole("button", { name: /^Undo: / }).first();
      await undo.waitFor({ timeout: WAIT });
      const seen = await inSightInLayer(undo);
      must(seen.ok, `More's Undo is out of sight in full screen: ${seen.why}`);
      await press(page, undo);
      await until(async () => !(await itemsOf(ctx, sid)).some((i) => i.id === it.id), WAIT, "More's Undo in full screen to take the fruit tree away");
    } finally {
      await closeFull(page).catch(() => {});
      await putBack(ctx, sid, before);
    }
  });

  await check(`full ${tag}: with the details of a thing just placed still open and the line's own Undo gone, More in the layer opens over them and its Undo, tapped at its middle, takes the step back`, page, async () => {
    const before = await ids();
    try {
      await fresh(page, sid);
      await openFull(page);
      const s = slot(page);
      // on a phone the placed thing's details sheet stays open over the lower part of the layer; on a wide screen its
      // details are in their own tab beside the map
      const it = await fruitInFull(page, ctx, sid, before, await land(), { keepSheet: true });
      if (page.__phone) must(await detailSheet(page).isVisible(), "the details sheet of the tree just placed is not open");
      // once the line's own Undo has gone, More is the way back: the moment a person needs it most
      await until(async () => (await lineUndos(page)) === 0, WAIT, "the line's own Undo to go");
      await s.evaluate((el) => el.scrollTo({ top: 0 }));
      const more = s.getByRole("button", { name: MORE, exact: true });
      // the sheet follows the layer's scroll on the next frame (measured: read at once after the scroll, it still lay over
      // More), so it is given that, with the screen change's budget; a sheet that stays over More still fails below
      await until(async () => (await tappableAtMiddle(more)).ok, WAIT, "More to come clear of the details sheet once the layer is scrolled to its top").catch(() => {});
      const atMore = await tappableAtMiddle(more);
      must(atMore.ok, `with the details open, More itself cannot be tapped: ${atMore.why}`);
      await press(page, more);
      const undo = (await moreMenu(page)).getByRole("button", { name: /^Undo: / }).first();
      await undo.waitFor({ timeout: WAIT });
      // every choice in it is in sight, the last one too (it opened under More and ran off the foot of a phone): the menu
      // stands inside the screen, and each choice inside the menu's own box, so none is cut off by the menu either
      const off = await (await moreMenu(page)).evaluate((m) => {
        const b = m.getBoundingClientRect();
        const out = [];
        if (b.top < 0 || b.bottom > window.innerHeight) out.push(`the menu from ${Math.round(b.top)} to ${Math.round(b.bottom)} on a screen ${window.innerHeight} px tall`);
        for (const el of m.querySelectorAll("button, a")) {
          const r = el.getBoundingClientRect();
          if (r.top < b.top - 0.5 || r.bottom > b.bottom + 0.5) out.push(`"${(el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 30)}" from ${Math.round(r.top)} to ${Math.round(r.bottom)}, outside the menu's ${Math.round(b.top)} to ${Math.round(b.bottom)}`);
        }
        return out;
      });
      must(!off.length, `with the details open, More's menu is not all in sight: ${off.join("; ")}`);
      const seen = await tappableAtMiddle(undo);
      must(seen.ok, `with the details open, More's Undo cannot be tapped: ${seen.why}`);
      await press(page, undo);
      await until(async () => !(await itemsOf(ctx, sid)).some((i) => i.id === it.id), WAIT, "More's Undo, with the details open, to take the fruit tree away");
    } finally {
      await closeFull(page).catch(() => {});
      await putBack(ctx, sid, before);
    }
  });

  await check(`full ${tag}: Start this design over, from More in full screen, asks in the layer, and Keep the design keeps every thing`, page, async () => {
    try {
      await fresh(page, sid);
      const n0 = (await itemsOf(ctx, sid)).length;
      await openFull(page);
      const s = slot(page);
      await press(page, s.getByRole("button", { name: MORE, exact: true }));
      await press(page, (await moreMenu(page)).getByRole("button", { name: "Start this design over", exact: true }));
      const keep = s.getByRole("button", { name: "Keep the design", exact: true });
      await keep.waitFor({ timeout: WAIT }).catch(() => {});
      must((await keep.count()) === 1, "after Start this design over in full screen, no question came in the layer");
      const seen = await inSightInLayer(keep);
      must(seen.ok, `the question to start over is out of sight in full screen: ${seen.why}`);
      must((await page.getByRole("button", { name: "Keep the design", exact: true }).count()) === 1, "the question to start over is on the page more than once");
      await press(page, keep);
      await keep.waitFor({ state: "detached", timeout: WAIT });
      must((await itemsOf(ctx, sid)).length === n0, "Keep the design did not keep every thing");
      must(await s.isVisible(), "answering the question closed full screen");
    } finally {
      await closeFull(page).catch(() => {});
    }
  });

  await check(`full ${tag}: with the layer scrolled to its foot, a tool started from it shows the line and Done in sight, with no scrolling back`, page, async () => {
    try {
      await fresh(page, sid);
      await openFull(page);
      const s = slot(page);
      await s.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
      await toolInFull(page, "A line");
      await painted(page);
      const d = await inSightInLayer(s.getByRole("button", { name: "Done", exact: true }));
      must(d.ok, `Done is out of sight in the layer after starting A line: ${d.why}`);
      const l = await inSightInLayer(s.locator("[role=status]").first());
      must(l.ok, `the line that says what is happening is out of sight in the layer: ${l.why}`);
      await doneInFull(page);
    } finally {
      await closeFull(page).catch(() => {});
    }
  });

  if (!page.__phone) {
    await check(`full ${tag}: a thing tapped on the map in full screen brings its details into sight beside the map, wherever the box was scrolled`, page, async () => {
      const before = await ids();
      try {
        await fresh(page, sid);
        await openFull(page);
        const s = slot(page);
        const it = await fruitInFull(page, ctx, sid, before, await land());
        await toolInFull(page, "Select a thing");
        await s.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
        await tapFull(page, it.at);
        const panel = s.getByRole("tabpanel", { name: "Details", exact: true });
        await until(async () => (await panel.isVisible()) && (await panel.innerText()).toLowerCase().includes(it.label.toLowerCase()), WAIT, "the tapped thing's details in the layer");
        await painted(page);
        const seen = await inSightInLayer(panel.getByText(it.label, { exact: false }).first());
        must(seen.ok, `the tapped thing's details are out of sight in the layer: ${seen.why}`);
      } finally {
        await closeFull(page).catch(() => {});
        await putBack(ctx, sid, before);
      }
    });
  }

  await check(`full ${tag}: what was open is kept across entering and leaving full screen: ${page.__phone ? "the palette's group and " : ""}a plant of one's own half typed${wedding && !page.__phone ? ", and the item panel's registry tab" : ""}`, page, async () => {
    const before = await ids();
    try {
      await fresh(page, sid);
      const chip = (scope) => scope.getByRole("group", { name: "Kinds of things to place" }).getByRole("button", { name: "Fruit", exact: true });
      if (page.__phone) {
        await press(page, page.getByRole("tablist", { name: "The design" }).getByRole("tab", { name: "Plant", exact: true }));
        await press(page, chip(page));
      }
      await press(page, page.getByRole("button", { name: "Your own plant", exact: true }).first());
      await page.getByLabel("Its name", { exact: true }).first().fill("Moon pear");
      const kept = async (scope, where) => {
        if (page.__phone) must((await chip(scope).getAttribute("aria-pressed")) === "true", `${where}: the palette is back on its first group`);
        const name = scope.getByLabel("Its name", { exact: true });
        must((await name.count()) === 1 && (await name.inputValue()) === "Moon pear", `${where}: the plant of one's own half typed is gone`);
      };
      await openFull(page);
      const s = slot(page);
      await kept(s, "in full screen");
      if (wedding && !page.__phone) {
        await fruitInFull(page, ctx, sid, before, await land());
        await toolInFull(page, "Select a thing");
        const it = (await itemsOf(ctx, sid)).find((i) => !before.has(i.id));
        await tapFull(page, it.at);
        const about = s.getByRole("tablist", { name: /^About / });
        await about.waitFor({ timeout: WAIT });
        await press(page, about.getByRole("tab", { name: "Wedding registry", exact: true }));
        await closeFull(page);
        must((await page.getByRole("tablist", { name: /^About / }).getByRole("tab", { name: "Wedding registry", exact: true }).getAttribute("aria-selected")) === "true", "after full screen the item panel is back on its first tab");
        await openFull(page);
        must((await s.getByRole("tablist", { name: /^About / }).getByRole("tab", { name: "Wedding registry", exact: true }).getAttribute("aria-selected")) === "true", "in full screen again the item panel is back on its first tab");
      }
      await closeFull(page);
      await kept(page.locator("#main-content"), "after full screen");
    } finally {
      await closeFull(page).catch(() => {});
      await putBack(ctx, sid, before);
    }
  });

  await check(`full ${tag}: the browser's Back closes full screen and stays on the design, and closing by its button leaves no extra step in the history`, page, async () => {
    try {
      // the page before is another stage: a second visit to the same address takes the place of the first in the history
      await page.goto(`${BASE}/w/${sid}/place`);
      await ready(page);
      await page.evaluate(() => history.replaceState({ ...(history.state ?? {}), wrMark: "before" }, ""));
      await fresh(page, sid);
      await page.evaluate(() => {
        window.__stayed = true;
      });
      await openFull(page);
      await page.goBack({ waitUntil: "commit" }).catch(() => {});
      await slot(page).waitFor({ state: "detached", timeout: WAIT });
      const where = await page.evaluate(() => ({ stayed: window.__stayed === true, path: location.pathname }));
      must(where.stayed && /\/design$/.test(where.path), `Back in full screen left the design: ${JSON.stringify(where)}`);
      await openFull(page);
      await closeFull(page);
      await page.goBack({ waitUntil: "commit" }).catch(() => {});
      await until(async () => (await page.evaluate(() => history.state?.wrMark ?? null).catch(() => null)) === "before", WAIT, "Back, after full screen was closed by its button, to go to the page before (not to a step full screen left behind)");
    } finally {
      await closeFull(page).catch(() => {});
    }
  });

  // QA4-05: a wide screen narrowed past the phone width draws the editor in its phone layout, and the map's full screen
  // there is another frame; widened again, the wide one comes back. Full screen stays open across both, and Back afterwards
  // is still one step, back to the very place it was opened from, with nothing of full screen left
  if (!page.__phone) {
    await check(`full ${tag}: full screen stays open when the window is narrowed past the phone width and widened again, and Back then closes it in one step, back to where it was opened`, page, async () => {
      const was = page.viewportSize();
      try {
        await fresh(page, sid);
        await page.evaluate(() => window.history.replaceState({ ...(window.history.state ?? {}), wrProbe: "before full screen" }, ""));
        await openFull(page);
        for (const size of [{ width: 800, height: 1280 }, was]) {
          await page.setViewportSize(size);
          await painted(page);
          await page.waitForTimeout(0);
          await painted(page);
          must((await slot(page).count()) === 1, `full screen closed when the window became ${size.width} by ${size.height}`);
        }
        await page.goBack();
        await slot(page).waitFor({ state: "detached", timeout: WAIT });
        const left = await page.evaluate(() => ({ probe: window.history.state?.wrProbe ?? null, mark: window.history.state?.wrMapFull ?? null, layer: document.documentElement.hasAttribute("data-wr-map-full") }));
        must(left.probe === "before full screen", `one Back after the window changed size landed on another step of the history, not where full screen was opened (${JSON.stringify(left)})`);
        must(!left.mark && !left.layer, `after Back, full screen is gone but some of it is left (${JSON.stringify(left)})`);
      } finally {
        await page.setViewportSize(was);
        await closeFull(page).catch(() => {});
      }
    });
  }

  await check(`full ${tag}: the List view link in full screen leaves the map for the List, with focus on List`, page, async () => {
    try {
      await fresh(page, sid);
      await openFull(page);
      const s = slot(page);
      if (page.__phone) await press(page, s.getByRole("tablist", { name: "The design" }).getByRole("tab", { name: "Plant", exact: true }));
      await press(page, s.getByRole("button", { name: "List view", exact: true }));
      await slot(page).waitFor({ state: "detached", timeout: WAIT });
      const focused = await page.evaluate(() => ({ text: (document.activeElement?.textContent ?? "").trim().slice(0, 40), pressed: document.activeElement?.getAttribute("aria-pressed") ?? null, tag: document.activeElement?.tagName }));
      must(focused.text === "List" && focused.pressed === "true", `after the List view link, focus is on ${JSON.stringify(focused)}`);
      await press(page, page.getByRole("button", { name: "Map", exact: true }));
    } finally {
      await closeFull(page).catch(() => {});
    }
  });

  await check(`full ${tag}: with nothing to undo yet, More opens with focus on its first choice that can be taken, and once focus moves on into the layer the menu closes, so Escape there closes full screen with no menu left open`, page, async () => {
    try {
      await fresh(page, sid);
      await openFull(page);
      const s = slot(page);
      await press(page, s.getByRole("button", { name: MORE, exact: true }));
      const menu = await moreMenu(page);
      await menu.getByRole("button", { name: "Start this design over", exact: true }).waitFor({ timeout: WAIT });
      const state = await menu.evaluate((m) => {
        const undo = Array.from(m.querySelectorAll("button")).find((b) => /^(Undo|Nothing to undo yet|Nothing more to undo)/.test((b.getAttribute("aria-label") || b.textContent || "").trim()));
        const a = document.activeElement;
        return { undoOff: !!undo?.disabled, inMenu: m.contains(a), on: (a?.getAttribute("aria-label") || a?.textContent || a?.tagName || "").trim().slice(0, 40), onOff: !!(a && a.disabled) };
      });
      must(state.undoOff, "a design just opened has something to undo, so this check cannot see a menu whose Undo is off");
      // on a phone in full screen the menu floats over everything and takes focus; elsewhere it opens in place under More
      if (page.__phone) must(state.inMenu && !state.onOff, `with Undo off, focus after opening More is on "${state.on}", not on a choice in the menu that can be taken`);
      // focus moved on into the layer closes the menu, so nothing is left open behind; Escape there then belongs to full
      // screen, and closing it leaves no menu open on the page
      await s.getByRole("button", { name: "Select a thing", exact: true }).focus();
      await menu.getByRole("button", { name: "Start this design over", exact: true }).waitFor({ state: "hidden", timeout: WAIT });
      must(await s.isVisible(), "moving focus on into the layer closed full screen");
      await page.keyboard.press("Escape");
      await slot(page).waitFor({ state: "detached", timeout: WAIT });
      must(!(await menu.isVisible()), "Escape closed full screen and left More's menu open on the page");
    } finally {
      await closeFull(page).catch(() => {});
    }
  });

  await check(`${tag}: More's menu, opened by keyboard, closes once focus moves on to a thing in the map, and Escape there leaves focus on that thing`, page, async () => {
    await fresh(page, sid);
    const more = page.getByRole("button", { name: MORE, exact: true }).first();
    await more.focus();
    await page.keyboard.press("Enter");
    const menu = page.locator(`[id="${await more.getAttribute("aria-controls")}"]`);
    const startOver = menu.getByRole("button", { name: "Start this design over", exact: true });
    await startOver.waitFor({ timeout: WAIT });
    // as Tab would take it on: focus to a thing on the map, with the menu still open behind
    const spot = mapSvg(page).locator("[data-hit]").first();
    const hit = await spot.getAttribute("data-hit");
    await spot.focus();
    await painted(page);
    must(!(await startOver.isVisible()), "with focus moved on to a thing in the map, More's menu stays open behind it (a sheet opened next would need two Escapes)");
    await page.keyboard.press("Escape");
    await painted(page);
    const now = await page.evaluate(() => document.activeElement?.getAttribute("data-hit") ?? document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName);
    must(now === hit, `Escape on a thing in the map moved focus from it to "${now}"`);
  });

  await check(`${tag}: More's menu opened by a pointer, with focus left nowhere (as Safari leaves a clicked button), closes once focus arrives on a thing in the map`, page, async () => {
    await fresh(page, sid);
    const more = page.getByRole("button", { name: MORE, exact: true }).first();
    await press(page, more);
    const menu = page.locator(`[id="${await more.getAttribute("aria-controls")}"]`);
    const startOver = menu.getByRole("button", { name: "Start this design over", exact: true });
    await startOver.waitFor({ timeout: WAIT });
    // Safari gives a clicked button no focus: focus is nowhere, so it never was in the menu to leave it
    await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined));
    const spot = mapSvg(page).locator("[data-hit]").first();
    await spot.focus();
    await painted(page);
    must(!(await startOver.isVisible()), "with More opened by a pointer and focus then on a thing in the map, More's menu stays open behind it");
  });

  await check(`full ${tag}: Escape closes More first, then full screen, and focus goes back to the Full screen map button`, page, async () => {
    try {
      await fresh(page, sid);
      await openFull(page);
      const s = slot(page);
      await press(page, s.getByRole("button", { name: MORE, exact: true }));
      const menu = await moreMenu(page);
      await menu.getByRole("button", { name: "Start this design over", exact: true }).waitFor({ timeout: WAIT });
      await page.keyboard.press("Escape");
      await menu.getByRole("button", { name: "Start this design over", exact: true }).waitFor({ state: "hidden", timeout: WAIT });
      must(await s.isVisible(), "the first Escape closed full screen, not More");
      await page.keyboard.press("Escape");
      await slot(page).waitFor({ state: "detached", timeout: WAIT });
      const focused = await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName);
      must(focused === "Full screen map", `after Escape closed full screen, focus is on ${focused}`);
    } finally {
      await closeFull(page).catch(() => {});
    }
  });
}


/* ------------------------------------------------------------ skip the map */

/**
 * The map's "Skip the map" link, as a keyboard meets it: focused, it is in sight inside what the map shows, as big as a tap
 * target, and Enter takes focus past the map (lane 4, QA3-02 and QA3-07).
 */
/** Where the focused Skip the map is, what it may stand in (the map's window within the screen, below the site's bar), and what is painted at its middle. */
async function skipGeometry(link) {
  return link.evaluate((a) => {
    const svg = a.ownerSVGElement;
    const win = (svg.closest(".wr-frame-view") ?? svg).getBoundingClientRect();
    // the site's bar, measured on its own (not by the app's own way of finding it): the topmost fixed thing at the
    // screen's top-left; none while the map's full screen layer lies over everything. (An open dialog's backdrop or a fixed
    // background on a page with no bar would be taken for the bar: that can only make this check fail, never pass wrongly)
    const fixed = document.querySelector("aside[data-wr-full-slot]") ? null : document.elementsFromPoint(10, 1).find((e) => getComputedStyle(e).position === "fixed");
    const barBottom = fixed ? fixed.getBoundingClientRect().bottom : 0;
    let v = { left: Math.max(win.left, 0), top: Math.max(win.top, 0, barBottom), right: Math.min(win.right, innerWidth), bottom: Math.min(win.bottom, innerHeight) };
    // the map wholly off the screen (a phone turned, the map below the fold): then the screen below the bar is the room
    if (v.top >= v.bottom || v.left >= v.right) v = { left: 0, top: barBottom, right: innerWidth, bottom: innerHeight };
    const r = a.getBoundingClientRect();
    // what a person sees at its middle: the link (or its own picture drawn over the map), not the map painted over it;
    // the link takes no pointer while it rests, so it is let take one for this look only
    const was = a.style.pointerEvents;
    a.style.pointerEvents = "auto";
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    a.style.pointerEvents = was;
    const shown = !!hit && (a.contains(hit) || !!hit.closest("[data-wr-skip-shown]"));
    const name = hit ? `${hit.tagName.toLowerCase()}${hit.getAttribute("class") ? "." + String(hit.getAttribute("class")).split(" ")[0] : ""}` : "nothing";
    // its words inside its box, in the picture a person sees (drawn over the map), else in the link itself
    const pic = svg.querySelector("[data-wr-skip-shown]") ?? a;
    const box = pic.querySelector("rect")?.getBoundingClientRect();
    const words = pic.querySelector("text")?.getBoundingClientRect();
    const spill = box && words ? Math.max(box.left - words.left, words.right - box.right, box.top - words.top, words.bottom - box.bottom) : 0;
    return { r: [r.left, r.top, r.width, r.height].map(Math.round), v: [v.left, v.top, v.right, v.bottom].map(Math.round), focused: document.activeElement === a, shown, hit: name, barBottom: Math.round(barBottom), spill: Math.round(spill * 10) / 10, words: words ? [words.left, words.right].map(Math.round) : null, boxLR: box ? [box.left, box.right].map(Math.round) : null };
  });
}

function skipPlacedWell(g, where) {
  must(g.focused, `${where}: Skip the map did not take focus`);
  const [x, y, w, h] = g.r;
  const [l, t, rr, b] = g.v;
  must(x >= l - 1 && y >= t - 1 && x + w <= rr + 1 && y + h <= b + 1, `${where}: Skip the map, focused, is at ${x},${y} (${w} by ${h} px), outside what the map shows on the screen below the site's bar (${l},${t} to ${rr},${b}; the bar ends at ${g.barBottom})`);
  must(h >= 44 && w >= 24, `${where}: Skip the map, focused, is ${w} by ${h} px, smaller than a tap target`);
  must(g.shown, `${where}: Skip the map has focus, but what is painted at its middle is ${g.hit}, not the link`);
  must(g.spill <= 0.5, `${where}: the words "Skip the map" run ${g.spill} px past their box (words ${g.words?.join(" to ")}, box ${g.boxLR?.join(" to ")})`);
}

async function skipInSight(page, map, where, { turn = false, keepScroll = false } = {}) {
  const link = map.locator("a.wr-skip");
  // keepScroll: focus as a script can, with the page left where it is (a browser's own focus would scroll it into view,
  // past the bar), so the link has to hold itself below the bar
  if (keepScroll) await link.evaluate((a) => a.focus({ preventScroll: true }));
  else await link.focus();
  await painted(page);
  skipPlacedWell(await skipGeometry(link), where);
  // the page scrolled while the link has focus: it is placed again where it can be seen
  await page.evaluate(() => window.scrollBy({ top: 120, behavior: "instant" }));
  await painted(page);
  await painted(page);
  skipPlacedWell(await skipGeometry(link), `${where}, the page scrolled 120 px`);
  await page.evaluate(() => window.scrollBy({ top: -120, behavior: "instant" }));
  await painted(page);
  // and the page can still be scrolled all the way down while the link has focus: placing it again never pulls the page
  // back to the map (PR 89's read: the page could not be scrolled past the map)
  const bottom = await page.evaluate(async () => {
    const most = document.scrollingElement.scrollHeight - innerHeight;
    const was = scrollY;
    for (let i = 0; i < 6; i++) {
      window.scrollBy({ top: Math.ceil(most / 5), behavior: "instant" });
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }
    await new Promise((r) => setTimeout(r, 300));
    const reached = Math.round(scrollY);
    window.scrollTo({ top: was, behavior: "instant" });
    return { most: Math.round(most), reached };
  });
  await painted(page);
  must(bottom.reached >= bottom.most - 2, `${where}: with the link focused, the page could not be scrolled to its foot (it reached ${bottom.reached} of ${bottom.most})`);
  if (turn) {
    // the phone turned while the link has focus: it is placed again on the new screen
    const was = page.viewportSize();
    try {
      await page.setViewportSize({ width: was.height, height: was.width });
      await painted(page);
      await painted(page);
      skipPlacedWell(await skipGeometry(link), `${where}, the phone turned`);
    } finally {
      await page.setViewportSize(was);
      await painted(page);
    }
  }
  await page.keyboard.press("Enter");
  await painted(page);
  const past = await page.evaluate(() => {
    const a = document.activeElement;
    return !!a && a !== document.body && !a.closest("svg");
  });
  must(past, `${where}: Enter on Skip the map left focus on "${await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName)}"`);
}

async function skipTheMap({ page, sid, tag }) {
  // (the next check opens the design again itself, so a failure here keeps the household's page for its screenshot)
  await check(`skip ${tag}: on the sample household's day, Skip the map is painted in sight when focused, its words inside its box, as big as a tap target, placed again when the page scrolls and the phone turns, and Enter goes past the map`, page, async () => {
    await page.goto(`${BASE}/games/wedding/sample/day?as=household`);
    await ready(page);
    const map = page.locator("svg.wr-map").filter({ has: page.locator("a.wr-skip") }).first();
    await map.waitFor({ timeout: WAIT });
    await skipInSight(page, map, "the household's day", { turn: !!page.__phone });
  });

  if (!page.__phone) {
    // a wide screen: the design's map scrolls with the page, so it can go up under the site's bar
    await check(`skip ${tag}: with the design's map scrolled up under the site's bar, Skip the map, focused where it is, stands below the bar`, page, async () => {
      await fresh(page, sid);
      const svg = mapSvg(page);
      await svg.evaluate((e) => window.scrollBy({ top: e.getBoundingClientRect().top - 30, behavior: "instant" }));
      await painted(page);
      const under = await svg.evaluate((e) => {
        const fixed = document.elementsFromPoint(10, 1).find((x) => getComputedStyle(x).position === "fixed");
        return { top: Math.round(e.getBoundingClientRect().top), bar: fixed ? Math.round(fixed.getBoundingClientRect().bottom) : 0 };
      });
      must(under.top < under.bar, `the design's map could not be scrolled up under the site's bar (its top at ${under.top}, the bar ends at ${under.bar}), so this check proves nothing`);
      await skipInSight(page, svg, "the design's map under the site's bar", { keepScroll: true });
    });
  }

  await check(`skip ${tag}: on the design's map zoomed in and moved so the land's corner is out of the window, Skip the map is painted in sight when focused`, page, async () => {
    await fresh(page, sid);
    await mapInSight(page);
    for (let i = 0; i < 3; i++) await press(page, page.getByRole("button", { name: "Zoom in", exact: true }).first());
    const view = await page.locator(".wr-frame-view").first().boundingBox();
    const c = { x: view.x + view.width / 2, y: view.y + view.height / 2 };
    try {
      // moved toward the top-left, so the land's own top-left corner (where the link stood before it was placed) leaves the window
      await dragOn(page, c, { x: c.x - view.width / 3, y: c.y - view.height / 3 });
      await skipInSight(page, mapSvg(page), "the design's map, zoomed in and moved");
    } finally {
      // the whole land again, so no later check meets a zoomed map
      await press(page, page.getByRole("button", { name: "See the whole land", exact: true }).first()).catch(() => {});
    }
  });
}

/* ------------------------------------------------------- the keyboard's way */

/** What has focus now, said in a few words. */
async function focusName(page) {
  return page.evaluate(() => {
    const a = document.activeElement;
    if (!a || a === document.body) return "the page itself (nothing)";
    return (a.getAttribute("aria-label") || a.textContent || a.tagName).trim().replace(/\s+/g, " ").slice(0, 50);
  });
}

/** Walk `n` stops with `key` (Tab or Shift+Tab) from where focus is, and name each stop outside the sheet whose middle the sheet covers. */
async function coveredWalk(page, key, n) {
  const covered = [];
  for (let i = 0; i < n; i++) {
    await page.keyboard.press(key);
    // a stop the browser scrolls into sight moves the page, and the sheet follows the tabs a frame or two later: look at
    // what a person sees, once the sheet's top and the page have stood still for three frames (2 s at most; a smooth
    // scroll takes a few hundred ms)
    await page.evaluate(
      () =>
        new Promise((done) => {
          const sh = document.querySelector('section[role="region"].fixed');
          const end = performance.now() + 2000;
          let was = null;
          let still = 0;
          const look = () => {
            const top = `${sh ? Math.round(sh.getBoundingClientRect().top) : 0} ${Math.round(scrollY)}`;
            still = top === was ? still + 1 : 0;
            was = top;
            if (still >= 3 || performance.now() > end) done();
            else requestAnimationFrame(look);
          };
          requestAnimationFrame(look);
        }),
    );
    const at = await page.evaluate(() => {
      const a = document.activeElement;
      const sh = document.querySelector('section[role="region"].fixed');
      if (!a || a === document.body || sh?.contains(a)) return null;
      const r = a.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      // a stop under the sheet, or one the browser could not bring into sight (its middle off the screen)
      const hit = x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight ? document.elementFromPoint(x, y) : null;
      return !hit || sh?.contains(hit) ? (a.getAttribute("aria-label") || a.textContent || a.tagName).trim().replace(/\s+/g, " ").slice(0, 30) : null;
    });
    if (at && !covered.includes(at)) covered.push(at);
  }
  return covered;
}
/** The page's live regions (where it says what happened) that a screen reader can no longer hear because they are inert. */
const silencedRegions = (page) =>
  page.evaluate(() => Array.from(document.querySelectorAll('[role="status"], [role="alert"], [aria-live]')).filter((el) => el.closest("[inert]")).length);

/**
 * Focus and Escape, as a keyboard and a screen reader meet them: each sheet and question takes focus when it comes and
 * gives it back when it goes, and each Escape closes the one thing on top.
 */
async function keyboardWay({ ctx, page, sid, tag }) {
  const ids = async () => new Set((await itemsOf(ctx, sid)).map((i) => i.id));
  const land = async () => (await viewOf(ctx, sid)).plan.land;

  await check(`keys ${tag}: "What is it?" closes on one Escape`, page, async () => {
    const before = await ids();
    try {
      await fresh(page, sid);
      await choose(page, "forest", "Low tree");
      const [spot] = await bareSpots(page, await land(), 1);
      await tapAt(page, spot);
      const head = page.getByRole("heading", { name: "What is it?" });
      await head.waitFor({ timeout: WAIT });
      await page.keyboard.press("Escape");
      const gone = await head.waitFor({ state: "hidden", timeout: 3000 }).then(() => true, () => false);
      must(gone, `one Escape left "What is it?" open (focus was on "${await focusName(page)}")`);
    } finally {
      await putBack(ctx, sid, before);
    }
  });

  if (page.__phone) {
    await check(`keys ${tag}: a thing's sheet opened from the List view takes focus, neither Tab nor Shift+Tab lands on what it covers, its live regions still speak, and Escape gives focus back to Edit`, page, async () => {
      await fresh(page, sid);
      await press(page, page.getByRole("group", { name: "See the design as" }).getByRole("button", { name: "List", exact: true }));
      const edit = page.getByRole("button", { name: /^Edit / }).first();
      await edit.waitFor({ timeout: WAIT });
      const editName = await edit.getAttribute("aria-label") ?? (await edit.innerText()).trim();
      await edit.focus();
      await page.keyboard.press("Enter");
      const sheet = detailSheet(page);
      await sheet.waitFor({ timeout: WAIT });
      await painted(page);
      must(await sheet.evaluate((el) => el.contains(document.activeElement)), `the sheet opened and focus stayed on "${await focusName(page)}"`);
      const ahead = await coveredWalk(page, "Tab", 40);
      await sheet.locator("h2").focus();
      const back = await coveredWalk(page, "Shift+Tab", 40);
      must(!ahead.length && !back.length, `with the sheet open, the keyboard landed on things the sheet covers: Tab ${ahead.join("; ") || "none"}; Shift+Tab ${back.join("; ") || "none"}`);
      const silenced = await silencedRegions(page);
      must(!silenced, `with the sheet open, ${silenced} of the page's live regions are inert, so what is done from the sheet is not said`);
      await sheet.locator("h2").focus();
      await page.keyboard.press("Escape");
      await sheet.waitFor({ state: "hidden", timeout: WAIT });
      const backTo = await focusName(page);
      must(backTo === editName, `after Escape, focus is on "${backTo}", not on "${editName}"`);
    });
  }

  if (page.__phone) {
    // a thing's half sheet, opened on the map: the map and the tabs stay above it; what it covers is out of the keyboard's way
    const halfSheet = async () => {
      await fresh(page, sid);
      const it = (await itemsOf(ctx, sid)).find((i) => i.at && !i.row && !i.area);
      await tapAt(page, it.at);
      const sheet = detailSheet(page);
      await sheet.waitFor({ timeout: WAIT });
      // the sheet opens at the height it last had: half, here
      const lower = sheet.getByRole("button", { name: "Show the map again", exact: true });
      if (await lower.count()) await press(page, lower);
      await sheet.getByRole("button", { name: "Show more of the details", exact: true }).waitFor({ timeout: WAIT });
      await painted(page);
      return sheet;
    };
    await check(`keys ${tag}: a thing's half sheet keeps the keyboard off what it covers both ways, its live regions still speak, and its height toggle keeps focus`, page, async () => {
      const sheet = await halfSheet();
      await sheet.locator("h2").focus();
      const ahead = await coveredWalk(page, "Tab", 40);
      await sheet.locator("h2").focus();
      const back = await coveredWalk(page, "Shift+Tab", 40);
      must(!ahead.length && !back.length, `with the half sheet open, the keyboard landed on things it covers: Tab ${ahead.join("; ") || "none"}; Shift+Tab ${back.join("; ") || "none"}`);
      const silenced = await silencedRegions(page);
      must(!silenced, `with the half sheet open, ${silenced} of the page's live regions are inert`);
      const grow = sheet.getByRole("button", { name: "Show more of the details", exact: true });
      await grow.focus();
      await page.keyboard.press("Enter");
      await sheet.getByRole("button", { name: "Show the map again", exact: true }).waitFor({ timeout: WAIT });
      await painted(page);
      const on = await focusName(page);
      must(on === "Show the map again", `after the sheet grew, focus is on "${on}", not on its toggle`);
      // back to half, as the sheet keeps its height for the next one
      await press(page, sheet.getByRole("button", { name: "Show the map again", exact: true }));
      await closeDetails(page);
    });

    // these checks run with reduced motion asked for, which the site's smooth page scrolling then leaves out; most people
    // have it on, and the sheet's own scrolls (lifting the tabs, bringing a stop out from under it) must not glide then:
    // a glide had not moved the stop when the sheet looked, so it took its scroll back and Tab stayed under the sheet
    // (CP-F1, the closing proof's iPhone 13: Zoom in, Zoom out, See the whole land, Full screen map, Plant)
    await check(`keys ${tag}: with smooth scrolling on, a thing's half sheet still keeps Tab and Shift+Tab off what it covers`, page, async () => {
      await page.emulateMedia({ reducedMotion: "no-preference" });
      try {
        const sheet = await halfSheet();
        // read once the design is open: the page's smooth scrolling is the design's own (the read of PR 101: read before it
        // opened, the land's page said "auto")
        const smooth = await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior);
        must(smooth === "smooth", `the page scrolls "${smooth}", not smoothly, so this check would not see a glide`);
        await sheet.locator("h2").focus();
        const ahead = await coveredWalk(page, "Tab", 40);
        await sheet.locator("h2").focus();
        const back = await coveredWalk(page, "Shift+Tab", 40);
        must(!ahead.length && !back.length, `with smooth scrolling on and the half sheet open, the keyboard landed on things it covers: Tab ${ahead.join("; ") || "none"}; Shift+Tab ${back.join("; ") || "none"}`);
        await closeDetails(page);
      } finally {
        await page.emulateMedia({ reducedMotion: "reduce" });
      }
    });

    // with motion on, the half sheet's opening lift (the tabs brought up above it) glides as the page's scrolls do, and
    // lands once: the read of PR 101 saw it jump 300 px in one frame, where main glided over about 300 ms
    await check(`keys ${tag}: with smooth scrolling on, the half sheet's opening lift glides once to its place, the tabs above the sheet`, page, async () => {
      await page.emulateMedia({ reducedMotion: "no-preference" });
      try {
        // the sample's design, from the top of its page: there the tabs sit lower than a half sheet starts (the
        // closing proof's iPhone 13), so the sheet lifts them; a design of the check's own already has them above it
        await page.goto(`${BASE}/games/wedding/sample/design`);
        await ready(page);
        await mapSvg(page).waitFor({ timeout: WAIT });
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        await painted(page);
        // a thing whose middle is in sight on the map, in its upper half, to tap
        const at = await page.evaluate(() => {
          const svg = document.querySelector(".wr-frame-view svg");
          const w = svg.getBoundingClientRect();
          for (const g of Array.from(svg.querySelectorAll("g[data-hit]"))) {
            const r = g.getBoundingClientRect();
            const x = r.left + r.width / 2;
            const y = r.top + r.height / 2;
            const hit = document.elementFromPoint(x, y);
            if (r.width < 60 && y > Math.max(w.top, 90) + 20 && y < w.top + w.height / 2 && hit && g.contains(hit)) return { x, y };
          }
          return null;
        });
        if (!at) throw new NoCase("no thing alone under the finger in the upper half of the sample's map");
        // every place the page stands at, frame by frame, from just before the tap for 2 s (the lift runs in the same moment
        // as the sheet appears, so the page is watched from before it)
        await page.evaluate(() => {
          const w = window;
          w.__lift = { ys: [Math.round(scrollY)], done: false, atSheet: null };
          // where the page stands the moment the sheet appears: an instant lift has already arrived there, a glide has not
          // begun (a busy machine draws few frames, so the frames alone cannot tell a glide from a jump)
          const mo = new MutationObserver(() => {
            if (!document.querySelector('section[role="region"].fixed')) return;
            mo.disconnect();
            w.__lift.atSheet = Math.round(scrollY);
          });
          mo.observe(document.body, { childList: true, subtree: true });
          const t0 = performance.now();
          const f = () => {
            const y = Math.round(scrollY);
            if (y !== w.__lift.ys.at(-1)) w.__lift.ys.push(y);
            if (performance.now() - t0 < 2000) requestAnimationFrame(f);
            else w.__lift.done = true;
          };
          requestAnimationFrame(f);
        });
        await page.touchscreen.tap(at.x, at.y);
        const sheet = detailSheet(page);
        await sheet.waitFor({ timeout: WAIT });
        if (await sheet.getByRole("button", { name: "Show the map again", exact: true }).count()) throw new NoCase("the sheet opened at full height, which is not lifted");
        await until(() => page.evaluate(() => window.__lift.done), WAIT, "2 s from the tap to pass");
        const { ys, atSheet } = await page.evaluate(() => window.__lift);
        const moved = Math.abs(ys.at(-1) - ys[0]);
        if (moved < 60) throw new NoCase(`the tabs were already above the sheet (the page moved ${moved} px: ${ys.join(" ")})`);
        must(atSheet !== null && Math.abs(ys.at(-1) - atSheet) >= moved / 2, `the opening lift had already moved the page when the sheet appeared (at ${atSheet}, of ${ys[0]} to ${ys.at(-1)}): a jump, not a glide; frame by frame ${ys.join(" ")}`);
        // once: never past its place and back
        const dir = Math.sign(ys.at(-1) - ys[0]);
        must(ys.every((y, i) => i === 0 || Math.sign(y - ys[i - 1]) === dir), `the opening lift went back and forth: ${ys.join(" ")}`);
        const clear = await page.evaluate(() => {
          const sh = document.querySelector('section[role="region"].fixed').getBoundingClientRect().top;
          const tabs = document.querySelector('[role=tablist][aria-label="The design"]')?.getBoundingClientRect().bottom ?? 0;
          return tabs <= sh + 1;
        });
        must(clear, "after the lift the sheet lies over the tabs");
        await closeDetails(page);
      } finally {
        await page.emulateMedia({ reducedMotion: "reduce" });
      }
    });

    // the site's own menu lies over a sheet and does not move when the page scrolls: walking its links must not move the page
    await check(`keys ${tag}: with a thing's sheet open, half or full, Tab through the site's menu leaves the page and the sheet where they are`, page, async () => {
      for (const grow of [false, true]) {
        const sheet = await halfSheet();
        if (grow) await press(page, sheet.getByRole("button", { name: "Show more of the details", exact: true }));
        await page.waitForTimeout(700);
        const at0 = await page.evaluate(() => ({ y: Math.round(scrollY), top: Math.round(document.querySelector('section[role="region"].fixed').getBoundingClientRect().top) }));
        await press(page, page.getByRole("button", { name: "Toggle menu", exact: true }));
        const seen = [];
        for (let i = 0; i < 8; i++) {
          await page.keyboard.press("Tab");
          await painted(page);
          seen.push(await page.evaluate(() => ({ y: Math.round(scrollY), top: Math.round(document.querySelector('section[role="region"].fixed')?.getBoundingClientRect().top ?? -1) })));
        }
        const far = Math.max(...seen.map((v) => Math.abs(v.y - at0.y)));
        const moved = Math.max(...seen.map((v) => Math.abs(v.top - at0.top)));
        must(far <= 4 && moved <= 4, `${grow ? "full" : "half"} sheet: Tab through the site's menu moved the page by up to ${far} px and the sheet by up to ${moved} px (page ${at0.y} then ${seen.map((v) => v.y).join(", ")})`);
        await page.keyboard.press("Escape");
        if (grow) await press(page, sheet.getByRole("button", { name: "Show the map again", exact: true })).catch(() => {});
        await closeDetails(page).catch(() => {});
      }
    });

    // the sheet lifts the tabs above itself in its first moments, but never against a person's own scroll
    await check(`keys ${tag}: a scroll made just after a thing's sheet opens stays where the person put it, and a sheet grown at once is not lifted as a half one`, page, async () => {
      for (const way of ["a scroll", "the sheet grown"]) {
        await fresh(page, sid);
        const it = (await itemsOf(ctx, sid)).find((i) => i.at && !i.row && !i.area);
        await tapAt(page, it.at);
        const sheet = detailSheet(page);
        await sheet.waitFor({ timeout: WAIT });
        // (Playwright has no mouse wheel in mobile WebKit, and a scroll made by a script is not one of the person's own)
        if (way === "a scroll" && page.__webkit) throw new NoCase("Playwright has no mouse wheel in mobile WebKit");
        if (way === "a scroll") await page.mouse.wheel(0, -300);
        else {
          const grow = sheet.getByRole("button", { name: "Show more of the details", exact: true });
          if (await grow.count()) await press(page, grow);
        }
        await painted(page);
        const y1 = await page.evaluate(() => Math.round(scrollY));
        await page.waitForTimeout(800);
        const y2 = await page.evaluate(() => Math.round(scrollY));
        must(Math.abs(y2 - y1) <= 2, `after ${way} in the sheet's first moments the page moved on its own from ${y1} to ${y2}`);
        const lower = sheet.getByRole("button", { name: "Show the map again", exact: true });
        if (await lower.count()) await press(page, lower);
        await closeDetails(page).catch(() => {});
      }
    });

    await check(`keys ${tag}: Start this design over with a thing's half sheet open brings its question into sight, not under the sheet`, page, async () => {
      await halfSheet();
      await press(page, page.getByRole("button", { name: MORE, exact: true }).first());
      await press(page, page.getByRole("button", { name: "Start this design over", exact: true }).first());
      const keep = page.getByRole("button", { name: "Keep the design", exact: true }).first();
      await keep.waitFor({ timeout: WAIT });
      await painted(page);
      const seen = await tappableAtMiddle(keep);
      must(seen.ok, `the question came, and Keep the design is out of sight: ${seen.why}`);
      await press(page, keep);
    });

    await check(`full ${tag}: with a thing's details open, Escape from the layer's own buttons (Close full screen) closes the details first`, page, async () => {
      const before = await ids();
      try {
        await fresh(page, sid);
        await openFull(page);
        await fruitInFull(page, ctx, sid, before, await land(), { keepSheet: true });
        const sheet = detailSheet(page);
        await page.getByRole("button", { name: "Close full screen map", exact: true }).focus();
        await page.keyboard.press("Escape");
        await painted(page);
        const left = { sheet: await sheet.isVisible(), full: (await slot(page).count()) === 1 };
        must(!left.sheet && left.full, `Escape on Close full screen left the details ${left.sheet ? "open" : "closed"} and full screen ${left.full ? "open" : "closed"}`);
      } finally {
        await closeFull(page).catch(() => {});
        await putBack(ctx, sid, before);
      }
    });

    await check(`full ${tag}: a thing's sheet opened in full screen keeps the keyboard off what it covers once full screen closes, by its button, by Back, and after its height changed`, page, async () => {
      const before = await ids();
      try {
        for (const way of ["its button", "Back", "its button, the sheet's height changed in full screen"]) {
          await fresh(page, sid);
          await openFull(page);
          await fruitInFull(page, ctx, sid, before, await land(), { keepSheet: true });
          const sheet = detailSheet(page);
          if (way.includes("height")) {
            await press(page, sheet.getByRole("button", { name: "Show more of the details", exact: true }));
            await press(page, sheet.getByRole("button", { name: "Show the map again", exact: true }));
          }
          if (way === "Back") await page.goBack();
          else await press(page, page.getByRole("button", { name: "Close full screen map", exact: true }));
          await slot(page).waitFor({ state: "detached", timeout: WAIT });
          await painted(page);
          must(await sheet.isVisible(), `full screen closed by ${way} and took the sheet with it, so this order cannot be looked at`);
          // the page settles back: the tabs come up above the half sheet again, as when it opens on the page
          const tabsClear = () => page.evaluate(() => {
            const tabs = document.querySelector('[role="tablist"][aria-label="The design"]');
            const sh = document.querySelector('section[role="region"].fixed');
            return !!tabs && !!sh && tabs.getBoundingClientRect().bottom <= sh.getBoundingClientRect().top + 1;
          });
          await until(tabsClear, WAIT, `the tabs to come up above the sheet once full screen closed by ${way}`);
          await sheet.locator("h2").focus();
          const ahead = await coveredWalk(page, "Tab", 40);
          await sheet.locator("h2").focus();
          const back = await coveredWalk(page, "Shift+Tab", 40);
          must(!ahead.length && !back.length, `full screen closed by ${way}, the sheet still open: the keyboard landed on things it covers: Tab ${ahead.join("; ") || "none"}; Shift+Tab ${back.join("; ") || "none"}`);
          await closeDetails(page);
          await putBack(ctx, sid, before);
        }
      } finally {
        await closeFull(page).catch(() => {});
        await putBack(ctx, sid, before);
      }
    });

    await check(`keys ${tag}: with a thing's sheet grown to full height, what comes under it after Duplicate (Undo on the line) stays out of the keyboard's way`, page, async () => {
      const before = await ids();
      try {
        const sheet = await halfSheet();
        await press(page, sheet.getByRole("button", { name: "Show more of the details", exact: true }));
        await sheet.getByRole("button", { name: "Show the map again", exact: true }).waitFor({ timeout: WAIT });
        const n0 = (await itemsOf(ctx, sid)).length;
        await press(page, sheet.getByRole("button", { name: "Duplicate", exact: true }));
        await until(async () => (await itemsOf(ctx, sid)).length === n0 + 1, WAIT, "the duplicate to be stored");
        await painted(page);
        await painted(page);
        await sheet.locator("h2").focus();
        const ahead = await coveredWalk(page, "Tab", 40);
        await sheet.locator("h2").focus();
        const back = await coveredWalk(page, "Shift+Tab", 40);
        must(!ahead.length && !back.length, `after Duplicate, the keyboard landed on things the full sheet covers: Tab ${ahead.join("; ") || "none"}; Shift+Tab ${back.join("; ") || "none"}`);
        await press(page, sheet.getByRole("button", { name: "Show the map again", exact: true }));
        await closeDetails(page);
      } finally {
        await putBack(ctx, sid, before);
      }
    });

    await check(`full ${tag}: with a thing's details open and focus nowhere, Escape closes the details first`, page, async () => {
      const before = await ids();
      try {
        await fresh(page, sid);
        await openFull(page);
        await fruitInFull(page, ctx, sid, before, await land(), { keepSheet: true });
        const sheet = detailSheet(page);
        await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined));
        await page.keyboard.press("Escape");
        await painted(page);
        const left = { sheet: await sheet.isVisible(), full: (await slot(page).count()) === 1 };
        must(!left.sheet && left.full, `with focus nowhere, Escape left the details ${left.sheet ? "open" : "closed"} and full screen ${left.full ? "open" : "closed"}`);
      } finally {
        await closeFull(page).catch(() => {});
        await putBack(ctx, sid, before);
      }
    });

    await check(`full ${tag}: a sheet open before full screen and closed in it leaves the page behind full screen out of reach`, page, async () => {
      try {
        await halfSheet();
        await openFull(page);
        await press(page, detailSheet(page).getByRole("button", { name: "Close", exact: true }));
        await detailSheet(page).waitFor({ state: "hidden", timeout: WAIT });
        const open = await page.evaluate(() => ["footer", ".skip-to-content"].filter((q) => { const el = document.querySelector(q); return el && !el.closest("[inert]"); }));
        must(!open.length, `with full screen open, ${open.join(" and ")} behind it can be reached again`);
      } finally {
        await closeFull(page).catch(() => {});
      }
    });
  }

  await check(`full ${tag}: Start this design over, chosen from More, takes focus to its question, and Keep the design gives it back to More`, page, async () => {
    try {
      await fresh(page, sid);
      await openFull(page);
      const s = slot(page);
      const more = s.getByRole("button", { name: MORE, exact: true });
      await press(page, more);
      await press(page, (await moreMenu(page)).getByRole("button", { name: "Start this design over", exact: true }));
      const keep = s.getByRole("button", { name: "Keep the design", exact: true });
      await keep.waitFor({ timeout: WAIT });
      await painted(page);
      const inQuestion = await page.evaluate(() => {
        const a = document.activeElement;
        const q = Array.from(document.querySelectorAll("[role=alertdialog], [role=note], [role=dialog]")).find((el) => /Start this design over\?/.test(el.textContent || ""));
        return !!(q && a && q.contains(a));
      });
      must(inQuestion, `the question "Start this design over?" came, and focus is on "${await focusName(page)}"`);
      await press(page, keep);
      await keep.waitFor({ state: "hidden", timeout: WAIT });
      // the focus goes back once the question has left the page, which a busy machine draws a frame or two later
      await until(async () => (await focusName(page)) === MORE, 2000, "").catch(() => {});
      const back = await focusName(page);
      must(back === MORE, `after Keep the design, focus is on "${back}"`);
    } finally {
      await closeFull(page).catch(() => {});
    }
  });

  if (page.__phone) {
    await check(`full ${tag}: with a thing's details open, Escape closes More, then the details, then full screen, one each`, page, async () => {
      const before = await ids();
      try {
        await fresh(page, sid);
        await openFull(page);
        const s = slot(page);
        await fruitInFull(page, ctx, sid, before, await land(), { keepSheet: true });
        const sheet = detailSheet(page);
        must(await sheet.isVisible(), "the details sheet of the tree just placed is not open");
        await s.evaluate((el) => el.scrollTo({ top: 0 }));
        await press(page, s.getByRole("button", { name: MORE, exact: true }));
        const startOver = (await moreMenu(page)).getByRole("button", { name: "Start this design over", exact: true });
        await startOver.waitFor({ timeout: WAIT });
        await page.keyboard.press("Escape");
        await startOver.waitFor({ state: "hidden", timeout: WAIT });
        must(await sheet.isVisible() && (await s.count()) === 1, "the Escape that closed More closed more than More");
        await page.keyboard.press("Escape");
        await painted(page);
        const after2 = { sheet: await sheet.isVisible(), full: (await s.count()) === 1 };
        must(!after2.sheet && after2.full, `the second Escape left the details ${after2.sheet ? "open" : "closed"} and full screen ${after2.full ? "open" : "closed"} (focus on "${await focusName(page)}")`);
        await page.keyboard.press("Escape");
        await s.waitFor({ state: "detached", timeout: WAIT }).catch(() => {});
        must(!(await s.count()), "the third Escape did not close full screen");
      } finally {
        await closeFull(page).catch(() => {});
        await putBack(ctx, sid, before);
      }
    });
  }

  if ((await viewOf(ctx, sid)).role === "partner") {
    await check(`full ${tag}: leaving full screen by the Settings link in More leaves no step of full screen in the history`, page, async () => {
      try {
        await fresh(page, sid);
        await openFull(page);
        await press(page, slot(page).getByRole("button", { name: MORE, exact: true }));
        await press(page, (await moreMenu(page)).getByRole("link", { name: "Settings, links and your privacy", exact: true }));
        await page.waitForURL(/\/settings/, { timeout: WAIT });
        await page.goBack({ timeout: WAIT });
        await page.waitForURL(/\/design/, { timeout: WAIT });
        const left = await page.evaluate(() => (window.history.state ?? {}).wrMapFull ?? null);
        must(!left, `Back from Settings lands on a step full screen left in the history (${left}), so the next Back does nothing a person can see`);
      } finally {
        await closeFull(page).catch(() => {});
      }
    });
  }
}

/* -------------------------------------------------------------------- run */

/**
 * The tools and the palette on a design the caller made: first on its page, then on the other size in a second browser
 * that holds the same cookie (no new design is made). `label` names the lines it prints.
 */
export async function checkTools({ ctx, page, sid }, label) {
  // a caller with no design to give runs no tools check: that fails, never vanishes
  must(sid, `the tools checks for ${label} were given no design`);
  const ran0 = ran;
  const view = await viewOf(ctx, sid);
  const wedding = view.plan.kind !== "land" && !view.plan.couple?.together;
  const other = await person({ ...(page.__phone ? DESK : PHONE), storageState: await ctx.storageState() }, `${label}-other`);
  // these checks read the map in the page many times (its scale, every tap target); a busy machine has taken longer than
  // a click's 10 s over one such read, so here every step gets the screen change's budget, and the caller's is given back
  for (const c of [ctx, other.ctx]) c.setDefaultTimeout(WAIT);
  // E2E_TOOLS=phone or E2E_TOOLS=desktop walks one size only: CI gives each a machine of its own
  const sizes = (process.env.E2E_TOOLS || "phone,desktop").split(",");
  const people = [{ ctx, page }, other].filter((p) => sizes.includes(p.page.__phone ? "phone" : "desktop"));
  try {
    for (const p of people) {
      const tag = `${label} ${p.page.__phone ? "phone" : "desktop"}`;
      await moreTools({ ctx: p.ctx, page: p.page, sid, tag, wedding });
      await everyGroup({ ctx: p.ctx, page: p.page, sid, tag, wedding });
      await shapes({ ctx: p.ctx, page: p.page, sid, tag });
      await fullEditor({ ctx: p.ctx, page: p.page, sid, tag, wedding });
      await skipTheMap({ page: p.page, sid, tag });
      await keyboardWay({ ctx: p.ctx, page: p.page, sid, tag });
    }
    // E2E_WEBKIT=1: the keyboard's way once more on a phone in WebKit, the engine under every browser on an iPhone: its
    // focus scrolling and its smooth page scrolling are its own (CP-F1, the closing proof's iPhone 13: Tab went under the
    // sheet there and not in Chromium). Asked for, not by default: on a busy Windows machine it took about 10 minutes for
    // one design, and CI installs Chromium alone
    if (process.env.E2E_WEBKIT) {
      // (WebKit keeps a Secure cookie off http://localhost, where Chromium sends it: over plain http it is given the design's
      // cookie without that flag, as the server would set it there)
      const state = await ctx.storageState();
      if (BASE.startsWith("http:")) state.cookies = state.cookies.map((c) => ({ ...c, secure: false, sameSite: c.sameSite === "None" ? "Lax" : c.sameSite }));
      const iphone = await person({ ...PHONE, storageState: state }, `${label}-webkit`, await webkit());
      iphone.ctx.setDefaultTimeout(WAIT);
      iphone.page.__webkit = true;
      try {
        await keyboardWay({ ctx: iphone.ctx, page: iphone.page, sid, tag: `${label} WebKit phone` });
      } finally {
        await iphone.ctx.close().catch(() => {});
      }
    }
    // last: the one check that changes the design for good (its fence rows), so nothing is checked on it after
    for (const p of people) await cornerToOval({ ctx: p.ctx, page: p.page, sid, tag: `${label} ${p.page.__phone ? "phone" : "desktop"}` });
  } finally {
    ctx.setDefaultTimeout(ACT_MS);
    await other.ctx.close().catch(() => {});
  }
  // with no filter asking for fewer, a run of the tools checks that ran none of them fails loud
  must(ran > ran0 || ONLY, `the tools checks for ${label} ran none`);
}
