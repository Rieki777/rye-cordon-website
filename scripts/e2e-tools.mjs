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

import { BASE, DESK, PHONE, check as kitCheck, closeDetails, mapSvg, must, openTab, person, press, ready, until, viewOf } from "./e2e-kit.mjs";

/* ------------------------------------------------------------------ helpers */

/** E2E_TOOLS_ONLY=<pattern> runs only the checks whose names match it (case aside), while working on one. */
const ONLY = process.env.E2E_TOOLS_ONLY ? new RegExp(process.env.E2E_TOOLS_ONLY, "i") : null;
const check = (name, page, fn) => (ONLY && !ONLY.test(name) ? Promise.resolve(true) : kitCheck(name, page, fn));

/**
 * How long any one screen change may take before a check gives up. CI runs these scripts on a machine 12 to 16 times
 * slower than a desk machine, and the design map alone has taken 9.7 s to show there: a short budget would only flake.
 */
const WAIT = 30000;

const itemsOf = async (ctx, sid) => (await viewOf(ctx, sid)).plan.items;

/** Through the API, to put the design back as it was: one step as the partner. */
async function apiDo(ctx, sid, step) {
  const r = await ctx.request.post(`${BASE}/api/w/do`, { data: step, headers: { "X-Wedding": sid } });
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
          const cx = r.left + ((x - vb.x) / vb.width) * r.width;
          const cy = r.top + ((y - vb.y) / vb.height) * r.height;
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
  return svg.evaluate((e, m) => {
    const vb = e.viewBox.baseVal;
    const r = e.getBoundingClientRect();
    return { x: r.left + ((m.x - vb.x) / vb.width) * r.width, y: r.top + ((m.y - vb.y) / vb.height) * r.height, rx: r.left, ry: r.top };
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

/** The round each thing with an area surely stands on, in meters: half its shorter side about its spot (see the note check). */
const feetOf = (items) => Object.fromEntries(items.filter((i) => i.at && i.area && !i.row && !i.path).map((i) => [i.id, { at: i.at, r: Math.min(i.area.w, i.area.h) / 2 }]));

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

/** Whether an element is wholly on the screen as it is now, without scrolling: where a thumb can reach it. */
async function inReach(loc) {
  if (!(await loc.count())) return false;
  const first = loc.first();
  if (!(await first.isVisible())) return false;
  return first.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.top >= 0 && r.left >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth;
  });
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

/** Press one of the More tools by its name, unfolding the list first when it is folded. */
async function moreTool(page, name) {
  await toolsHere(page);
  const group = page.getByRole("group", { name: "More tools", exact: true });
  if (!(await group.isVisible().catch(() => false))) await press(page, page.getByRole("button", { name: /^More tools/ }).first());
  await group.waitFor();
  const b = group.getByRole("button", { name, exact: true });
  await press(page, b);
  await until(async () => (await b.getAttribute("aria-pressed")) === "true", WAIT, `${name} to be pressed`);
}

/** The tool that is on, as its pressed button says. */
async function toolOn(page) {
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
      await fresh(page, sid);
      await moreTool(page, "A note");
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
      await mapSvg(page).evaluate((e) => e.scrollIntoView({ block: "center" }));
      // a large thing in reach on the map, tapped well away from its middle (at least 3 m), where it is still the thing
      // under the finger: the place a phone moves a tap near a thing to, and the spot a note about "this spot" must keep.
      // The point is asked of the page, not guessed: under the whole fingertip (the point and 6 px round it) the thing must
      // be the only one there. Where two things overlap, the app takes the smallest the finger is truly on, which need
      // not be the one drawn on top; a large thing's tap target is its own shape, so with nothing else under the finger
      // the app can only mean this thing.
      const thing = await page.evaluate(({ landW, feet }) => {
        const svg = document.querySelector('svg[aria-label^="Map of the land"]');
        const hits = [...svg.querySelectorAll("[data-hit]")].filter((h) => !h.getAttribute("data-hit").startsWith("pin:"));
        const r = svg.getBoundingClientRect();
        const perM = r.width / landW;
        const only = (x, y, h) =>
          [[0, 0], [6, 0], [-6, 0], [0, 6], [0, -6], [4, 4], [-4, -4], [4, -4], [-4, 4]].every(([dx, dy]) => {
            // nothing over the map there (a sheet, a bar), and the thing alone under it
            if (!svg.contains(document.elementFromPoint(x + dx, y + dy))) return false;
            const under = new Set(document.elementsFromPoint(x + dx, y + dy).map((e) => e.closest("[data-hit]")).filter(Boolean));
            return under.size === 1 && under.has(h);
          });
        // and clear by the app's own rule (pickAt): the finger means the smallest thing whose own footprint it is on. A thing
        // with an area stands on at least the round of half its shorter side about its spot (a box, an oval or a round,
        // never smaller: footOf), and every tap target holds its thing's footprint; so a point inside that round with no
        // other target under the finger is on that thing's footprint and on no other thing's: only that thing can be meant
        const ownFoot = (h, x, y) => {
          const it = feet[h.getAttribute("data-hit")];
          if (!it) return false;
          const m = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM().inverse());
          return Math.hypot(m.x - it.at.x, m.y - it.at.y) < it.r * 0.95;
        };
        const clear = (x, y, h) => ownFoot(h, x, y);
        // the whole map, in steps of a fingertip: the first point where one thing alone is under the finger, well away from its middle
        for (let y = r.top + 12; y < r.bottom - 12; y += 7) {
          for (let x = r.left + 12; x < r.right - 12; x += 7) {
            const h = document.elementFromPoint(x, y)?.closest("[data-hit]");
            if (!h || !svg.contains(h) || h.getAttribute("data-hit").startsWith("pin:")) continue;
            const b = h.getBoundingClientRect();
            if (Math.hypot(x - (b.left + b.width / 2), y - (b.top + b.height / 2)) < 3 * perM) continue;
            if (!only(x, y, h) || !clear(x, y, h)) continue;
            const m = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM().inverse());
            return { id: h.getAttribute("data-hit"), x: x - r.left, y: y - r.top, at: { x: m.x, y: m.y } };
          }
        }
        return null;
      }, { landW: v0.plan.land.widthM, feet: feetOf(v0.plan.items) });
      must(thing, "no thing on the map alone under a fingertip, on its own footprint away from its middle, to tap a note onto");
      const middle = (await itemsOf(ctx, sid)).find((i) => i.id === thing.id)?.at;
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
      must(!three.itemId && near(three.at, thing.at, 1.5), `a note about this spot, tapped at ${fmt(thing.at)} on ${thing.id} (its middle ${fmt(middle)}), was pinned at ${fmt(three.at)} about ${three.itemId ?? "the land"}`);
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

  await check(`tools ${tag}: a tap is read where the finger went down: a click the browser moves onto another thing still means the thing touched`, page, async () => {
    const v0 = await viewOf(ctx, sid);
    const notes0 = new Set(v0.plan.notes.map((n) => n.id));
    try {
      await fresh(page, sid);
      await moreTool(page, "A note");
      await mapSvg(page).evaluate((e) => e.scrollIntoView({ block: "center" }));
      // two things well apart, each at a point where it alone is under the fingertip and no other target is within the
      // pick's reach: the press goes down on the first, and the click that ends it comes at the second, as a touch
      // screen's adjustment moves the click toward a nearby thing it judges more clickable (seen in Chrome, up to 14 px)
      const pair = await page.evaluate((feet) => {
        const svg = document.querySelector('svg[aria-label^="Map of the land"]');
        const r = svg.getBoundingClientRect();
        const ids = (x, y) => new Set(document.elementsFromPoint(x, y).map((e) => e.closest("[data-hit]")).filter((g) => g && !g.getAttribute("data-hit").startsWith("pin:")));
        const ownFoot = (h, x, y) => {
          const it = feet[h.getAttribute("data-hit")];
          if (!it) return false;
          const m = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM().inverse());
          return Math.hypot(m.x - it.at.x, m.y - it.at.y) < it.r * 0.95;
        };
        // the thing alone under the whole fingertip, and the point on its own footprint: only it can be meant there
        const clear = (x, y, g) =>
          svg.contains(document.elementFromPoint(x, y)) &&
          ownFoot(g, x, y) &&
          [[0, 0], [6, 0], [-6, 0], [0, 6], [0, -6]].every(([dx, dy]) => {
            const u = ids(x + dx, y + dy);
            return u.size === 1 && u.has(g);
          });
        // A, the thing touched, must be the only thing that can be meant there; B, where the click comes, only another
        // thing's target as far from A as the map allows, so that before the fix the pick there could never be A
        let a = null;
        const others = [];
        for (let y = r.top + 14; y < r.bottom - 14; y += 9)
          for (let x = r.left + 14; x < r.right - 14; x += 9) {
            const g = document.elementFromPoint(x, y)?.closest("[data-hit]");
            if (!g || !svg.contains(g) || g.getAttribute("data-hit").startsWith("pin:")) continue;
            if (!a && clear(x, y, g)) a = { g, x, y };
            else others.push({ g, x, y });
          }
        if (!a) return null;
        const b = others.filter((o) => o.g !== a.g && !ids(o.x, o.y).has(a.g)).sort((p, q) => Math.hypot(q.x - a.x, q.y - a.y) - Math.hypot(p.x - a.x, p.y - a.y))[0];
        return b && Math.hypot(b.x - a.x, b.y - a.y) > 60 ? { a: { id: a.g.getAttribute("data-hit"), x: a.x, y: a.y }, b: { id: b.g.getAttribute("data-hit"), x: b.x, y: b.y } } : null;
      }, feetOf(v0.plan.items));
      must(pair, "no thing on the map alone under a fingertip on its own footprint, with another thing well away from it");
      await page.evaluate(({ a, b }) => {
        const ea = document.elementFromPoint(a.x, a.y);
        const eb = document.elementFromPoint(b.x, b.y);
        const p = (q) => ({ bubbles: true, cancelable: true, composed: true, clientX: q.x, clientY: q.y, pointerId: 1, pointerType: "touch", isPrimary: true, button: 0 });
        ea.dispatchEvent(new PointerEvent("pointerdown", p(a)));
        ea.dispatchEvent(new PointerEvent("pointerup", p(a)));
        eb.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, clientX: b.x, clientY: b.y, button: 0 }));
      }, pair);
      const sheet = page.getByRole("dialog", { name: "A note on the map" });
      await sheet.waitFor({ timeout: WAIT });
      const about = await sheet.getByLabel("About", { exact: true }).inputValue();
      const all = await itemsOf(ctx, sid);
      const name = (id) => `${id} (${all.find((i) => i.id === id)?.label ?? "the land"})`;
      must(about === pair.a.id, `the finger went down on ${name(pair.a.id)} and the click came at ${name(pair.b.id)}: the note is about ${about ? name(about) : "the land"}`);
      await press(page, sheet.getByRole("button", { name: "Cancel", exact: true }));
      await sheet.waitFor({ state: "hidden", timeout: WAIT });
      await done(page);
    } finally {
      await putBack(ctx, sid, new Set(v0.plan.items.map((i) => i.id)), notes0);
    }
  });

  await check(`tools ${tag}: a tap on the land is read where the finger went down: a click the browser moves plants a child's tree at the touch, not at the click`, page, async () => {
    const before = await ids();
    try {
      await fresh(page, sid);
      await moreTool(page, "A child's tree");
      // a bare spot with room round it, and the click 6 to 14 px off it (Chrome was seen to move one up to 14 px), on bare
      // land too (on a thing, a placing tool already reads the press: EditorMap's lastDown), in any direction with no target
      const spots = await bareSpots(page, await land(), 30, { margin: 6, apart: 3 }).catch(() => []);
      let a = null;
      let s = null;
      let b = null;
      for (const m of spots) {
        const sm = await screenOf(page, m);
        const q = await mapSvg(page).evaluate((e, sm) => {
          const bare = (x, y) => {
            const top = document.elementFromPoint(x, y);
            return !!top && e.contains(top) && !document.elementsFromPoint(x, y).some((el) => el.closest("[data-hit]"));
          };
          if (!bare(sm.x, sm.y)) return null;
          for (const rr of [14, 11, 8, 6])
            for (let k = 0; k < 16; k++) {
              const q = { x: sm.x + rr * Math.cos((k / 16) * Math.PI * 2), y: sm.y + rr * Math.sin((k / 16) * Math.PI * 2) };
              if (bare(q.x, q.y)) return q;
            }
          return null;
        }, { x: sm.x, y: sm.y });
        if (q) {
          a = m;
          s = sm;
          b = q;
          break;
        }
      }
      must(b, `no bare land 6 to 14 px round any of ${spots.length} bare spots`);
      const bm = await mapSvg(page).evaluate((e, q) => {
        const m = new DOMPoint(q.x, q.y).matrixTransform(e.getScreenCTM().inverse());
        return { x: m.x, y: m.y };
      }, b);
      await page.evaluate(({ a, b }) => {
        const ea = document.elementFromPoint(a.x, a.y);
        const eb = document.elementFromPoint(b.x, b.y);
        const p = (q) => ({ bubbles: true, cancelable: true, composed: true, clientX: q.x, clientY: q.y, pointerId: 1, pointerType: "touch", isPrimary: true, button: 0 });
        ea.dispatchEvent(new PointerEvent("pointerdown", p(a)));
        ea.dispatchEvent(new PointerEvent("pointerup", p(a)));
        eb.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, clientX: b.x, clientY: b.y, button: 0 }));
      }, { a: { x: s.x, y: s.y }, b });
      const [it] = await newItems(ctx, sid, before, 1, `a child's tree from a moved click (the line says "${await said(page)}")`);
      must(near(it.at, a, 1) && !near(it.at, bm, 1), `the finger touched ${fmt(a)} and the click came at ${fmt(bm)}: the child's tree stands at ${fmt(it.at)}`);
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

  await check(`tools ${tag}: the books' ruling tags start ${wedding ? "on in a wedding, and a wedding keeps a choice made before" : "off in an open design"}`, page, async () => {
    await fresh(page, sid);
    await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("sol:ruling-tags:")).forEach((k) => localStorage.removeItem(k)));
    await fresh(page, sid);
    if (page.__phone) await openTab(page, "View");
    else {
      const pop = page.getByRole("button", { name: /^Layers and key|^Key/ }).first();
      await press(page, pop);
    }
    const box = page.getByRole("checkbox", { name: /^Ruling bodies, as the books tell them/ }).first();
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

/* -------------------------------------------------------------------- run */

/**
 * The tools and the palette on a design the caller made: first on its page, then on the other size in a second browser
 * that holds the same cookie (no new design is made). `label` names the lines it prints.
 */
export async function checkTools({ ctx, page, sid }, label) {
  if (!sid) return;
  const view = await viewOf(ctx, sid);
  const wedding = view.plan.kind !== "land" && !view.plan.couple?.together;
  const other = await person({ ...(page.__phone ? DESK : PHONE), storageState: await ctx.storageState() }, `${label}-other`);
  for (const p of [{ ctx, page }, other]) {
    const tag = `${label} ${p.page.__phone ? "phone" : "desktop"}`;
    await moreTools({ ctx: p.ctx, page: p.page, sid, tag, wedding });
    await everyGroup({ ctx: p.ctx, page: p.page, sid, tag, wedding });
  }
  await other.ctx.close().catch(() => {});
}
