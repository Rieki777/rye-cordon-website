/*
 * Lane 2, the boundary (Rye, 2026-12-02): the checks that drive the real
 * screens for the land's line, on a desktop and on an emulated iPhone, and
 * after each change read what the server holds and assert the edge:
 *   - every fence row stands on the current line (inside it, no more than
 *     FENCE_M in) and the line has fence all along it except at the gate;
 *   - the gate sits on the line;
 *   - everything placed stands inside the line;
 *   - the map paints no fence row as a band of its own away from the hedge.
 * The changes: a shape card in the Land tab, a corner dragged in the line
 * editor (Rye's screenshot), one undo, the gate dragged along the line (with
 * a mouse, and with a finger through real touch events), Draw my own tapping
 * fresh corners over a line that is already there, and a shape chosen in
 * "What the land tells you", whose Draw my own opens the design's line tool.
 *
 * Used by scripts/wedding-e2e.mjs on wedding X (desktop, with a fence row a
 * household has promised) and wedding Z (phone). Set LANE2_SHOTS to a folder to
 * keep a screenshot of each step.
 */

import { FRESH, check, goStage, mapSvg, must, openLandPanel, press, tapMap, until, viewOf } from "./e2e-kit.mjs";

const FENCE_M = 2.6;
const GATE_M = 0.15;
const GATE_GAP_M = 5;
const REACH_M = 4;

/** the living fence, known as the rules know it: a fence row whose name still reads as the layout named it for an edge (shared/wedding/land.ts, EDGE_NAME) */
const EDGE_NAME = /^the (?:other |further )?.+ (?:along the [a-z]+ fence|of the [a-z]+ hedge)(?:, .+)?$/;
const isFenceRole = (it) => (it.role === "fence-tree" || it.role === "fence-shrub") && it.at;
const isFence = (it) => isFenceRole(it) && EDGE_NAME.test(it.label);
const corners = (land) => (land.boundary && land.boundary.length >= 3 ? land.boundary : [{ x: 0, y: 0 }, { x: land.widthM, y: 0 }, { x: land.widthM, y: land.depthM }, { x: 0, y: land.depthM }]);
function segDist(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}
const loopDist = (p, loop) => Math.min(...loop.map((a, i) => segDist(p, a, loop[(i + 1) % loop.length])));
function inPoly(p, c) {
  let inside = false;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
    if (c[i].y > p.y !== c[j].y > p.y && p.x < ((c[j].x - c[i].x) * (p.y - c[i].y)) / (c[j].y - c[i].y) + c[i].x) inside = !inside;
  }
  return inside;
}
const inside = (p, loop) => inPoly(p, loop) || loopDist(p, loop) < 0.06;

/** Everything wrong with the design's edge, as the server holds it, in plain lines. */
export function edgeProblems(plan) {
  const land = plan.land;
  const loop = corners(land);
  const out = [];
  const fence = plan.items.filter(isFence);
  // it measured something: these designs began from the books, so they have a living fence
  if (!fence.length) out.push("there is no living fence to measure");
  for (const it of fence) {
    const a = it.at;
    const b = it.row ?? a;
    for (let k = 0; k <= 6; k++) {
      const p = { x: a.x + ((b.x - a.x) * k) / 6, y: a.y + ((b.y - a.y) * k) / 6 };
      if (!inside(p, loop)) out.push(`"${it.label}" has a point outside the line`);
      else if (loopDist(p, loop) > FENCE_M) out.push(`"${it.label}" stands ${loopDist(p, loop).toFixed(1)} m in from the line`);
      else continue;
      break;
    }
  }
  if (fence.length) {
    outer: for (let i = 0; i < loop.length; i++) {
      const a = loop[i];
      const b = loop[(i + 1) % loop.length];
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 2));
      for (let k = 0; k < n; k++) {
        const p = { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n };
        if (Math.hypot(p.x - land.gate.x, p.y - land.gate.y) < GATE_GAP_M) continue;
        // a row the couple named stands where they put it and covers its own stretch
        if (Math.min(...plan.items.filter(isFenceRole).map((it) => segDist(p, it.at, it.row ?? it.at))) > REACH_M) {
          out.push(`no fence near the line at ${p.x.toFixed(1)},${p.y.toFixed(1)}`);
          break outer;
        }
      }
    }
  }
  if (loopDist(land.gate, loop) > GATE_M) out.push(`the gate is ${loopDist(land.gate, loop).toFixed(2)} m off the line`);
  for (const it of plan.items) {
    if (!it.at || isFence(it)) continue;
    if (![it.at, ...(it.row ? [it.row] : []), ...(it.path ?? [])].every((p) => inside(p, loop))) out.push(`"${it.label}" is outside the line`);
  }
  return out;
}

const geometry = (plan) =>
  plan.items
    .map((i) => JSON.stringify([i.role, i.label, i.plantId, i.at, i.row, i.qty, i.area]))
    .sort()
    .join("\n");

async function shot(page, name) {
  const dir = process.env.LANE2_SHOTS;
  if (!dir) return;
  await page.screenshot({ path: `${dir}/${name}-${page.__phone ? "phone" : "desktop"}.png` });
}

/**
 * Wait until the page's own scroll has ended. Starting a tool or the line editor brings the map up with the app's smooth
 * scroll (behavior "smooth" in the app, which the tests' reduced motion does not stop); a scroll the test makes while that
 * one runs is lost, and the page ends where the app's scroll was going (the map 51 to 90 px higher than meant was measured,
 * and on a slow runner its top corner under the site's bar). Ended: the page has not moved for 250 ms and three frames,
 * counted from the first frame (a stall before it would otherwise pass for stillness), within 30 s.
 */
async function scrollEnded(page) {
  const ok = await page.evaluate(
    () =>
      new Promise((done) => {
        const until = performance.now() + 30000;
        let y = null;
        let since = 0;
        let frames = 0;
        const tick = () => {
          const now = performance.now();
          if (y === null || scrollY !== y) {
            y = scrollY;
            since = now;
            frames = 0;
          } else frames += 1;
          if (frames >= 3 && now - since >= 250) return done(true);
          if (now > until) return done(false);
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );
  must(ok, "the page was still scrolling after 30 s");
}

/** Wait until the map has stopped moving on the screen, the app's own scroll ended first and the map put in the middle. */
async function stillMap(page) {
  await scrollEnded(page);
  await mapSvg(page).evaluate((e) => e.scrollIntoView({ block: "center" }));
  return mapStill(page);
}

/** Wait until the map has stopped moving on the screen, where it is now, then answer its box. */
async function mapStill(page) {
  const frame = mapSvg(page);
  let was = null;
  let still = 0;
  await page.waitForTimeout(300);
  for (let i = 0; still < 3 && i < 40; i++) {
    await page.waitForTimeout(150);
    const r = await frame.boundingBox();
    still = r && was && Math.abs(r.x - was.x) < 0.5 && Math.abs(r.y - was.y) < 0.5 ? still + 1 : 0;
    was = r;
  }
  must(still >= 3, "the map was still moving on the screen after 6 s of looking");
  return frame.boundingBox();
}

/** A drag: with the mouse on a desktop, with a finger (real touch events, so the page could scroll under it) on a phone. */
async function drag(page, from, to, { mid } = {}) {
  if (!page.__phone) {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    if (mid) await mid();
    await page.mouse.up();
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  const at = (p) => [{ x: Math.round(p.x), y: Math.round(p.y), id: 1, radiusX: 4, radiusY: 4, force: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(from) });
  for (let i = 1; i <= 10; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at({ x: from.x + ((to.x - from.x) * i) / 10, y: from.y + ((to.y - from.y) * i) / 10 }) });
    await page.waitForTimeout(16);
  }
  if (mid) await mid();
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

/**
 * A corner handle of the line editor and a point on the screen where a finger can take hold of it: its middle when it
 * stands well inside the map frame, else the middle of the part of it the frame shows (a square's corners sit on the
 * frame's own corners, and only a quarter of their handle shows).
 */
async function aCorner(page, n, rect) {
  let edge = null;
  for (let k = 1; k <= n; k++) {
    const handle = page.getByRole("button", { name: new RegExp(`^Corner ${k} of ${n} of the property line`) });
    const b = await handle.boundingBox();
    if (!b) continue;
    const x = b.x + b.width / 2;
    const y = b.y + b.height / 2;
    if (x > rect.x + 40 && x < rect.x + rect.width - 40 && y > rect.y + 40 && y < rect.y + rect.height - 40) return { k, x, y };
    const x0 = Math.max(b.x, rect.x + 2);
    const y0 = Math.max(b.y, rect.y + 2);
    const x1 = Math.min(b.x + b.width, rect.x + rect.width - 2);
    const y1 = Math.min(b.y + b.height, rect.y + rect.height - 2);
    if (!edge && x1 - x0 >= 12 && y1 - y0 >= 12) edge = { k, x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  }
  return edge;
}

/** "Change the shape anyway", when picking a shape asks first. */
async function anyway(page) {
  const go = page.getByRole("button", { name: "Change the shape anyway", exact: true });
  await page.waitForTimeout(300);
  if (await go.count()) await press(page, go.first());
}

/**
 * `other` is a partner elsewhere, `{ ctx, sid }` (the second partner, with
 * their own address, or the same partner on another device): it changes the
 * design between a change to the line and its undo, through the API, as a
 * person elsewhere would.
 */
export async function boundaryChecks(page, ctx, sid, tag, other = { ctx, sid }) {
  const plan = async () => (await viewOf(ctx, sid)).plan;
  const edge = async (what, { onMap = true } = {}) => {
    const p = await plan();
    const wrong = edgeProblems(p);
    must(!wrong.length, `${what}: ${wrong.length} problems, such as ${wrong.slice(0, 3).join("; ")}`);
    if (onMap) {
      // what the map paints: no fence row keeps a band of its own away from the one hedge along the line (and the map is there to ask)
      const own = await page.locator("[data-wr-own-bands]").first().getAttribute("data-wr-own-bands", { timeout: 4000 }).catch(() => null);
      must(own !== null, `${what}: the map's rows are not drawn, so the hedge could not be measured`);
      const rows = Number(await page.locator("[data-wr-fence-rows]").first().getAttribute("data-wr-fence-rows"));
      must(rows > 0, `${what}: the map draws no fence rows`);
      must(own === "0", `${what}: the map paints ${own} fence rows as bands of their own, away from the hedge along the line`);
    }
    return p;
  };
  /** the words the design says after a change, waited for */
  const says = async (re, what) => {
    try {
      await page.getByText(re).first().waitFor({ timeout: 8000 });
    } catch {
      const seen = (await page.locator('[aria-live="polite"]').allInnerTexts().catch(() => [])).filter(Boolean).join(" | ").slice(0, 400);
      must(false, `${what}: the design did not say ${re}; it says: ${seen}`);
    }
  };
  /** a partner elsewhere changes the design, as the server takes any step */
  const elsewhere = async (step) => {
    const r = await other.ctx.request.post(`${new URL(page.url()).origin}/api/w/do`, { headers: { ...FRESH, "X-Wedding": other.sid, "Content-Type": "application/json" }, data: step });
    must(r.ok(), `a change made elsewhere was refused: ${r.status()}`);
  };
  const promised = async () => {
    const v = await viewOf(ctx, sid);
    return v.circle.claims.filter((c) => !c.releasedAt).map((c) => c.itemId);
  };
  const claimedBefore = await promised();
  // it measures something: the design has a promise for the changes below to keep
  must(claimedBefore.length > 0, `${tag}: no one has promised anything, so keeping promises would measure nothing`);
  const stillPromised = async (what) => {
    const p = await plan();
    for (const id of claimedBefore) must(p.items.some((i) => i.id === id), `${what}: a promised item is gone`);
  };

  let afterSquare = null;
  await check(`${tag} lane 2: Square from the Land tab: the fence, the gate and everything placed follow the new line`, page, async () => {
    await goStage(page, "design");
    await openLandPanel(page);
    await press(page, page.locator('#land-body button[data-shape="square"]'));
    await anyway(page);
    await until(async () => (await plan()).land.boundary?.length === 4, 8000, "the square line to be kept");
    await stillMap(page);
    await page.waitForTimeout(400);
    await shot(page, "1-square");
    await says(/Your land is now a square\. I moved the living fence onto the new line\./, "after Square");
    afterSquare = await edge("after Square");
    await stillPromised("after Square");
  });

  await check(`${tag} lane 2: drag a corner in the line editor (a custom line): the fence follows it, nothing is left outside`, page, async () => {
    await openLandPanel(page);
    await press(page, page.getByRole("button", { name: "Edit the line", exact: true }));
    const before = await plan();
    const n = before.land.boundary.length;
    const rect = await stillMap(page);
    const c = await aCorner(page, n, rect);
    must(c, `no corner of ${n} stands well inside the map frame to be grabbed`);
    const toX = rect.x + rect.width / 2 > c.x ? 60 : -60;
    const toY = rect.y + rect.height / 2 > c.y ? 40 : -40;
    await drag(page, c, { x: c.x + toX, y: c.y + toY });
    await until(async () => JSON.stringify((await plan()).land.boundary) !== JSON.stringify(before.land.boundary), 8000, "the dragged corner to be kept");
    await page.waitForTimeout(700);
    await shot(page, "2-custom-line");
    await says(/Moved a corner of the line\. I moved the living fence onto the new line\./, "after a corner drag");
    await until(async () => !edgeProblems(await plan()).length, 8000, "the fence to follow the new line");
    await edge("after a corner drag");
    await stillPromised("after a corner drag");
  });

  await check(`${tag} lane 2: one undo puts the line, the fence, the gate and what moved back together`, page, async () => {
    must(afterSquare, "no design as it stood after Square to compare with");
    const undo = page.getByRole("button", { name: /^Undo: Moved a corner/ });
    if (await undo.count()) await press(page, undo.first());
    else {
      await press(page, page.getByRole("button", { name: /^More choices/ }).first());
      await press(page, page.getByRole("button", { name: /^Undo: moved a corner/ }).first());
    }
    await until(async () => JSON.stringify((await plan()).land.boundary) === JSON.stringify(afterSquare.land.boundary), 8000, "the line to come back");
    await until(async () => geometry(await plan()) === geometry(afterSquare), 8000, "the fence and everything that moved to come back");
    const p = await edge("after undo");
    must(p.land.gate.x === afterSquare.land.gate.x && p.land.gate.y === afterSquare.land.gate.y, `the gate is at ${JSON.stringify(p.land.gate)}, not back at ${JSON.stringify(afterSquare.land.gate)}`);
    await says(/Taken back: moved a corner of the line\./, "after undo");
  });

  await check(`${tag} lane 2: a change made elsewhere after the line changed: undo puts back the line and the gate, and that change stays`, page, async () => {
    if (!(await page.locator("[data-wr-gate]").count())) {
      await openLandPanel(page);
      await press(page, page.getByRole("button", { name: "Edit the line", exact: true }));
    }
    const before = await plan();
    const n = before.land.boundary.length;
    const rect = await stillMap(page);
    const c = await aCorner(page, n, rect);
    must(c, `no corner of ${n} stands well inside the map frame to be grabbed`);
    await drag(page, c, { x: c.x + (rect.x + rect.width / 2 > c.x ? 50 : -50), y: c.y + (rect.y + rect.height / 2 > c.y ? 35 : -35) });
    await until(async () => JSON.stringify((await plan()).land.boundary) !== JSON.stringify(before.land.boundary), 8000, "the dragged corner to be kept");
    await page.waitForTimeout(700);
    // elsewhere: a fence row is counted again and something inside is renamed
    const now = await plan();
    const row = now.items.find((i) => isFence(i) && i.qty > 2 && !claimedBefore.includes(i.id));
    must(row, "no fence row to count again");
    const thing = now.items.find((i) => i.at && !isFenceRole(i) && i.role !== "fence-tree");
    await elsewhere({ step: "item.update", id: row.id, patch: { qty: row.qty + 2 } });
    await elsewhere({ step: "item.update", id: thing.id, patch: { label: "the tree Rosa named" } });
    const undo = page.getByRole("button", { name: /^Undo: Moved a corner/ });
    if (await undo.count()) await press(page, undo.first());
    else {
      await press(page, page.getByRole("button", { name: /^More choices/ }).first());
      await press(page, page.getByRole("button", { name: /^Undo: moved a corner/ }).first());
    }
    await until(async () => JSON.stringify((await plan()).land.boundary) === JSON.stringify(before.land.boundary), 8000, "the line to come back");
    await says(/Other changes were made since, so I put back the line and the gate and laid the living fence along the line again\./, "after undo with a change made elsewhere");
    const p = await edge("after undo with a change made elsewhere");
    must(p.items.find((i) => i.id === thing.id)?.label === "the tree Rosa named", "the change made elsewhere was lost to the undo");
    must(p.items.some((i) => i.id === row.id), "the fence row counted elsewhere was taken away by the undo");
    await shot(page, "2-undo-after-elsewhere");
  });

  await check(`${tag} lane 2: drag the gate along the line ${page.__phone ? "with a finger" : "with the mouse"}: it stays on the line, the fence opens there, the page does not scroll`, page, async () => {
    // the line editor is still open; on a fresh page it is opened again
    if (!(await page.locator("[data-wr-gate]").count())) {
      await openLandPanel(page);
      await press(page, page.getByRole("button", { name: "Edit the line", exact: true }));
    }
    const before = await plan();
    const rect = await stillMap(page);
    const g = page.locator("[data-wr-gate]").first();
    const b = await g.boundingBox();
    must(b && b.width >= 44 && b.height >= 44, `the gate's handle is ${b?.width}x${b?.height} px, smaller than a thumb`);
    // a gate on a line that runs along the map's own edge shows half its handle: take hold of the half that shows
    const x0 = Math.max(b.x, rect.x + 2);
    const y0 = Math.max(b.y, rect.y + 2);
    const x1 = Math.min(b.x + b.width, rect.x + rect.width - 2);
    const y1 = Math.min(b.y + b.height, rect.y + rect.height - 2);
    must(x1 - x0 >= 20 && y1 - y0 >= 20, "too little of the gate's handle shows to take hold of");
    const from = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
    const scrollBefore = await page.evaluate(() => window.scrollY);
    await drag(page, from, { x: from.x + 70, y: from.y }, { mid: () => shot(page, "3-gate-dragging") });
    await until(async () => {
      const now = (await plan()).land.gate;
      return Math.hypot(now.x - before.land.gate.x, now.y - before.land.gate.y) > 1;
    }, 8000, "the gate to move");
    await page.waitForTimeout(500);
    await shot(page, "3-gate-dragged");
    if (page.__phone) must(Math.abs((await page.evaluate(() => window.scrollY)) - scrollBefore) < 2, "the page scrolled under the finger that dragged the gate");
    await until(async () => !edgeProblems(await plan()).length, 8000, "the fence to open at the gate");
    await says(/Moved the gate along the line\. I opened the living fence where the gate now stands/, "after the gate moved");
    await edge("after the gate moved");
    await press(page, page.getByRole("button", { name: "Done", exact: true }).first());
  });

  await check(`${tag} lane 2: Draw my own over a line that is there taps fresh corners, with a way back to moving the corners`, page, async () => {
    await openLandPanel(page);
    await press(page, page.locator('#land-body button[data-shape="own"]'));
    await page.getByText("Your line stays as it is until you close the new one").first().waitFor();
    must((await page.getByRole("button", { name: "Move the corners I have instead", exact: true }).count()) === 1, "no way back to moving the corners that are there");
    for (const [x, y] of [[0.15, 0.2], [0.6, 0.1], [0.88, 0.45], [0.7, 0.88], [0.18, 0.8]]) await tapMap(page, x, y);
    await press(page, page.getByRole("button", { name: "Close the line", exact: true }));
    await until(async () => (await plan()).land.boundary?.length === 5, 8000, "the new five cornered line to be kept");
    await page.waitForTimeout(600);
    await shot(page, "4-drawn-own");
    await until(async () => !edgeProblems(await plan()).length, 8000, "the fence to follow the new line");
    await says(/I moved the living fence onto the new line\./, "after Draw my own");
    await edge("after Draw my own");
    await stillPromised("after Draw my own");
    const done = page.getByRole("button", { name: "Done", exact: true });
    if (await done.count()) await press(page, done.first());
  });

  await check(`${tag} lane 2: a line that crosses itself is not sent, and I say why`, page, async () => {
    await openLandPanel(page);
    const before = await plan();
    await press(page, page.locator('#land-body button[data-shape="own"]'));
    for (const [x, y] of [[0.2, 0.2], [0.8, 0.8], [0.8, 0.2], [0.2, 0.8]]) await tapMap(page, x, y);
    await press(page, page.getByRole("button", { name: "Close the line", exact: true }));
    await page.getByText(/That line crosses itself, so I cannot tell which side is your land\./).first().waitFor();
    await page.waitForTimeout(500);
    must(JSON.stringify((await plan()).land.boundary) === JSON.stringify(before.land.boundary), "a line that crosses itself was kept");
    await shot(page, "4-crossing-refused");
    await press(page, page.getByRole("button", { name: "Cancel", exact: true }).first());
  });

  await check(`${tag} lane 2: What the land tells you has the shape cards: Oval there follows the same rules, has a way back, and Draw my own opens the line tool`, page, async () => {
    await goStage(page, "place");
    const was = await plan();
    const cards = page.getByRole("group", { name: "The shape of your land" });
    await cards.waitFor();
    await cards.evaluate((e) => e.scrollIntoView({ block: "center" }));
    await press(page, cards.locator('button[data-shape="oval"]'));
    await anyway(page);
    await until(async () => (await plan()).land.boundary?.length === 16 && (await plan()).land.boundarySoft === true, 8000, "the oval to be kept");
    await page.getByText(/Your land is now an oval\./).first().waitFor();
    await page.waitForTimeout(300);
    await shot(page, "5-place-shapes");
    await until(async () => !edgeProblems(await plan()).length, 8000, "the fence to follow the oval");
    await says(/Your land is now an oval\. I moved the living fence onto the new line\./, "after Oval in What the land tells you");
    await edge("after Oval in What the land tells you", { onMap: false });
    // the way back, here where there is no undo: the line, the fence, the gate and what moved, as they were
    await press(page, page.getByRole("button", { name: "Put my land back as it was", exact: true }));
    await until(async () => JSON.stringify((await plan()).land.boundary) === JSON.stringify(was.land.boundary), 8000, "the line to come back");
    await until(async () => geometry(await plan()) === geometry(was), 8000, "the fence and everything that moved to come back");
    await page.getByText(/Your land is back as it was\./).first().waitFor();
    await shot(page, "5-place-put-back");
    await edge("after Put my land back as it was", { onMap: false });
    await press(page, cards.locator('button[data-shape="own"]'));
    await page.waitForURL(/\/design/);
    await page.getByText("Your line stays as it is until you close the new one").first().waitFor();
    await shot(page, "5-place-draw-own");
    await press(page, page.getByRole("button", { name: "Cancel", exact: true }).first());
  });

  // a row the couple draws with the row tool, by the fence: theirs, so a new line leaves it where it was drawn. On a desktop,
  // where the tools and the palette are always beside the map (the phone's tools are lane 4's to change).
  if (!page.__phone) {
    await check(`${tag} lane 2: a row drawn by the fence with the row tool is the couple's own: a new line leaves it where it was drawn, and the fence is laid without it`, page, async () => {
      await goStage(page, "design");
      const p0 = await plan();
      const line = corners(p0.land);
      // the longest side, and a row along it 2.2 m in
      let k = 0;
      line.forEach((a, i) => {
        const b = line[(i + 1) % line.length];
        const c = line[(k + 1) % line.length];
        if (Math.hypot(b.x - a.x, b.y - a.y) > Math.hypot(c.x - line[k].x, c.y - line[k].y)) k = i;
      });
      const a = line[k];
      const b = line[(k + 1) % line.length];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      let n = { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (!inPoly({ x: m.x + n.x * 2.2, y: m.y + n.y * 2.2 }, line)) n = { x: -n.x, y: -n.y };
      const at = (t) => ({ x: a.x + (b.x - a.x) * t + n.x * 2.2, y: a.y + (b.y - a.y) * t + n.y * 2.2 });
      const group = page.getByRole("group", { name: "The living fence", exact: true });
      await group.first().waitFor();
      await press(page, group.first().getByRole("button").first());
      const rowTool = page.getByRole("group", { name: "More tools" }).getByRole("button", { name: "A row", exact: true });
      if (!(await rowTool.isVisible())) await press(page, page.getByRole("button", { name: /^More tools/ }).first());
      await press(page, rowTool);
      const before = await plan();
      for (const t of [0.35, 0.65]) {
        // read once the map stands still, with no scroll of its own between the read and the tap
        await stillMap(page);
        const [q] = await onScreen(page, [at(t)]);
        await page.mouse.click(q.x, q.y);
        await page.waitForTimeout(200);
      }
      const drawn = await until(async () => (await plan()).items.find((i) => !before.items.some((x) => x.id === i.id) && i.row), 8000, "the drawn row to be kept");
      // the row runs where the two taps were meant to go (a tap read off a moving map lands somewhere else)
      const off = (u, v) => Math.hypot(u.x - v.x, u.y - v.y);
      must(off(drawn.at, at(0.35)) < 1 && off(drawn.row, at(0.65)) < 1, `the drawn row runs from ${JSON.stringify(drawn.at)} to ${JSON.stringify(drawn.row)}, not from ${JSON.stringify(at(0.35))} to ${JSON.stringify(at(0.65))}`);
      must(isFenceRole(drawn), `the drawn row is a ${drawn.role}, not a row of fence plants`);
      must(!EDGE_NAME.test(drawn.label), `the drawn row is named "${drawn.label}", a name the rules read as the living fence`);
      await press(page, page.getByRole("button", { name: "Select a thing" }).first());
      // a corner away from the drawn row moves in: the line changes, the fence is laid again
      await openLandPanel(page);
      await press(page, page.getByRole("button", { name: "Edit the line", exact: true }));
      // the editor is up (its own line with Done), so the app's scroll toward it has been asked for (its first move can come
      // a little after Done) before stillMap waits it out
      await page.getByRole("button", { name: "Done", exact: true }).first().waitFor();
      const far = line.map((c, i) => ({ c, i })).filter(({ i }) => i !== k && i !== (k + 1) % line.length).sort((u, v) => Math.hypot(v.c.x - m.x, v.c.y - m.y) - Math.hypot(u.c.x - m.x, u.c.y - m.y))[0];
      const mid = { x: line.reduce((s, c) => s + c.x, 0) / line.length, y: line.reduce((s, c) => s + c.y, 0) / line.length };
      // starting the line editor brings the map up with the app's smooth scroll, and then draws the editor's own line (The
      // property line. Undo Done) above it, which pushes the map down. A place on the screen read while any of that moves is
      // not where the corner ends up (61 px off was measured, and the drag then only selected that line's text), and two
      // reads with movement between them give a wrong way to the middle (up to 57 px too long was measured, and the corner
      // kept up to 19 m from where it was meant to go). So once the map stands still (stillMap waits out the app's scroll
      // first), the corner and the way to the middle are read together, with no scroll, and the mouse takes the corner by
      // its own handle
      const handle = page.getByRole("button", { name: new RegExp(`^Corner ${far.i + 1} of ${line.length} of the property line`) });
      await handle.waitFor();
      await stillMap(page);
      // the corner is read only when its handle is in sight: what is at its middle is the handle itself, not the site's bar
      // over the top of the page (on a slow runner the page has moved after the map first stood still, and the mouse then
      // went down on the bar). If it is not in sight, the handle itself is brought to the middle of the screen (not the
      // map: on a short screen the map in the middle can still leave its top corner under the bar) and read again once the
      // map stands still there; the corner and the way to the middle are read at that same moment
      const name = `Corner ${far.i + 1} of ${line.length} of the property line`;
      const meantTo = { x: far.c.x + (mid.x - far.c.x) * 0.25, y: far.c.y + (mid.y - far.c.y) * 0.25 };
      const underMiddle = async () => {
        const hb = await handle.boundingBox();
        if (!hb) return { on: "nothing (the handle has no box)" };
        const from = { x: hb.x + hb.width / 2, y: hb.y + hb.height / 2 };
        const on = await page.evaluate(({ x, y }) => {
          const el = document.elementFromPoint(x, y);
          return el?.closest('[role="button"]')?.getAttribute("aria-label") ?? el?.textContent?.trim().slice(0, 40) ?? "nothing";
        }, from);
        const [c, m2] = await onScreen(page, [far.c, meantTo]);
        return { from, on, c, m2 };
      };
      let read = await underMiddle();
      // what the mouse would go down on is said if it never comes to be this corner's handle (a drag begun beside it only
      // selects text), and so is anything that went wrong on the way (the page still scrolling, the map still moving)
      await until(async () => {
        if (read.on.startsWith(name)) return true;
        await handle.evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" }));
        await scrollEnded(page);
        await mapStill(page);
        read = await underMiddle();
        return read.on.startsWith(name);
      }, 30000, () => `corner ${far.i + 1}'s handle to be in sight, not under the site's bar (the mouse would go down on "${read.on}")`);
      const { from, c, m2 } = read;
      const to = { x: from.x + (m2.x - c.x), y: from.y + (m2.y - c.y) };
      await drag(page, from, to);
      await until(async () => JSON.stringify((await plan()).land.boundary) !== JSON.stringify(p0.land.boundary), 8000, "the moved corner to be kept");
      // the corner is kept where the drag meant it to go, a quarter of the way to the middle (a drag read off a moving map
      // goes further or not as far)
      const meant = { x: far.c.x + (mid.x - far.c.x) * 0.25, y: far.c.y + (mid.y - far.c.y) * 0.25 };
      const kept = corners((await plan()).land)[far.i];
      must(kept && Math.hypot(kept.x - meant.x, kept.y - meant.y) < 1, `the moved corner is kept at ${JSON.stringify(kept)}, not at ${JSON.stringify(meant)} where the drag meant it to go`);
      await page.waitForTimeout(700);
      const p = await edge("after a new line, with a row drawn by the fence", { onMap: false });
      const now = p.items.find((i) => i.id === drawn.id);
      must(now, "the drawn row was taken away");
      must(JSON.stringify([now.at, now.row, now.qty, now.label]) === JSON.stringify([drawn.at, drawn.row, drawn.qty, drawn.label]), `the drawn row moved or changed: ${JSON.stringify([now.at, now.row, now.qty, now.label])}`);
      // the living fence was laid without it: no row of the fence lies along the drawn row
      for (const f of p.items.filter(isFence)) {
        const over = [0, 1, 2, 3, 4, 5, 6].map((j) => ({ x: f.at.x + (((f.row ?? f.at).x - f.at.x) * j) / 6, y: f.at.y + (((f.row ?? f.at).y - f.at.y) * j) / 6 })).filter((q) => segDist(q, now.at, now.row) < 0.5).length;
        must(over < 3, `"${f.label}" is laid over the drawn row`);
      }
      await shot(page, "6-drawn-row-kept");
      const done = page.getByRole("button", { name: "Done", exact: true });
      if (await done.count()) await press(page, done.first());
    });
  }
}

/** Where places on the land (in meters) are on the screen now, all read at once and with no scroll first. */
async function onScreen(page, pts) {
  return mapSvg(page).evaluate((e, q) => {
    const m = e.getScreenCTM();
    return q.map((pt) => {
      const p = e.createSVGPoint();
      p.x = pt.x;
      p.y = pt.y;
      const s = p.matrixTransform(m);
      return { x: s.x, y: s.y };
    });
  }, pts);
}

