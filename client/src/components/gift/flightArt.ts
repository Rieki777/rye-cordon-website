/*
 * The meadow's cast, drawn in the journal's ink and watercolor: the bee, the
 * buds, six flowers and the dragonflies. The bee is a list of paths, so the
 * game's canvas and the little scene on the game card share one drawing.
 */

export const INK = "#24261d";

/** the bee, facing right, in a 48 by 40 box */
export const BEE: Array<{ d: string; fill: string; line?: number }> = [
  { d: "M23 16 C13 8 15 -1 22 0.5 C29 2 29 10 25 16 Z", fill: "rgba(226,240,246,.92)", line: 1.1 },
  { d: "M26 16 C24 6 31 -1 36 2.5 C41 7 34 14 28 16.5 Z", fill: "rgba(240,248,250,.95)", line: 1.1 },
  { d: "M7 23 L3.4 24.4 L7.4 26.4 Z", fill: INK },
  { d: "M6.5 24 C7 16.5 15 13.5 23 14 C31 14.4 36 18 36 24 C36 30 30.5 34 22.5 34 C14.5 34 6.2 31 6.5 24 Z", fill: "#f0bb4c", line: 1.5 },
  { d: "M13 16 C10.8 21 10.8 27.4 13.4 32 L17.6 33.4 C15 27.6 15 20 17.6 14.6 Z", fill: INK },
  { d: "M22 14 C19.8 20 19.8 28 22.2 34 L26.6 33.6 C24.6 28 24.6 20 26.6 14.4 Z", fill: INK },
  { d: "M31 24 C31 19 34 16.6 38 16.8 C42 17 44.6 20 44.4 24 C44.2 28.2 41.4 30.6 37.6 30.4 C33.8 30.2 31 28 31 24 Z", fill: "#e8b04a", line: 1.5 },
  { d: "M38.4 23 a1.7 2 0 1 0 3.4 0 a1.7 2 0 1 0 -3.4 0 Z", fill: INK },
  { d: "M35 27 a1.6 1.1 0 1 0 3.2 0 a1.6 1.1 0 1 0 -3.2 0 Z", fill: "rgba(224,122,110,.75)" },
];
/** its feelers: lines, no fill */
export const BEE_LINES = ["M37 17 C37 12.6 39 10.6 41.4 10.4", "M40.4 17.4 C41.6 14 43.6 12.8 45.6 13.4"];

type Bloom = { petal: string; tip: string; heart: string; n: number; w: number };
/** six flowers of the meadow: cosmos, buttercup, cornflower, poppy, daisy, mallow */
export const BLOOMS: Bloom[] = [
  { petal: "#f3a9c6", tip: "#e2789f", heart: "#e8b04a", n: 8, w: 0.34 },
  { petal: "#f6d05e", tip: "#e6ad33", heart: "#a8742e", n: 5, w: 0.5 },
  { petal: "#9db4f0", tip: "#6f86d8", heart: "#4c4f9a", n: 9, w: 0.28 },
  { petal: "#f39a72", tip: "#dd6f4c", heart: "#3b3a2c", n: 5, w: 0.54 },
  { petal: "#fffdf6", tip: "#e9e2cf", heart: "#e8b04a", n: 11, w: 0.25 },
  { petal: "#c9a4ec", tip: "#9f74d0", heart: "#f6e08a", n: 6, w: 0.42 },
];

let beePaths: Array<{ p: Path2D; fill: string; line?: number }> | null = null;
let beeLines: Path2D[] = [];

export function drawBee(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, face: number, wing: number) {
  beePaths ??= BEE.map((b) => ({ p: new Path2D(b.d), fill: b.fill, line: b.line }));
  if (!beeLines.length) beeLines = BEE_LINES.map((d) => new Path2D(d));
  ctx.save();
  ctx.translate(x, y);
  ctx.scale((size / 48) * face, size / 48);
  ctx.translate(-24, -22);
  ctx.strokeStyle = INK;
  ctx.lineJoin = ctx.lineCap = "round";
  beePaths.forEach((b, i) => {
    ctx.save();
    // the two wings beat from where they meet the back
    if (i < 2) {
      ctx.translate(25, 16);
      ctx.scale(1, wing);
      ctx.translate(-25, -16);
    }
    ctx.fillStyle = b.fill;
    ctx.fill(b.p);
    if (b.line) {
      ctx.lineWidth = b.line;
      ctx.stroke(b.p);
    }
    ctx.restore();
  });
  ctx.lineWidth = 1.3;
  beeLines.forEach((p) => ctx.stroke(p));
  ctx.restore();
}

/** a flower seen from above; `open` goes from 0 (a bud's worth) to 1 */
export function drawBloom(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, kind: number, open: number) {
  const b = BLOOMS[kind % BLOOMS.length];
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((1 - open) * -0.9 + kind);
  const R = r * (0.35 + 0.65 * open);
  ctx.lineWidth = Math.max(0.8, r * 0.055);
  ctx.strokeStyle = "rgba(36,38,29,.62)";
  for (let i = 0; i < b.n; i++) {
    ctx.save();
    ctx.rotate((i / b.n) * Math.PI * 2);
    ctx.beginPath();
    ctx.ellipse(0, -R * 0.58, R * b.w * (0.5 + 0.5 * open), R * 0.46, 0, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 ? b.petal : b.tip;
    ctx.globalAlpha *= i % 2 ? 1 : 0.92;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.27, 0, Math.PI * 2);
  ctx.fillStyle = b.heart;
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/** a closed bud on its stem; it browns as it withers (age 0 to 1) */
export function drawBud(ctx: CanvasRenderingContext2D, x: number, y: number, u: number, age: number, pulse: number) {
  const dry = age > 0.7;
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = "#4f7a3a";
  ctx.lineWidth = 2.2 * u;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, 6 * u);
  ctx.quadraticCurveTo(2 * u, 13 * u, -1 * u, 20 * u);
  ctx.stroke();
  ctx.scale(pulse, pulse);
  ctx.lineWidth = 1.3 * u;
  ctx.strokeStyle = "rgba(36,38,29,.8)";
  ctx.beginPath();
  ctx.moveTo(0, -11 * u);
  ctx.bezierCurveTo(9 * u, -5 * u, 9 * u, 6 * u, 0, 8 * u);
  ctx.bezierCurveTo(-9 * u, 6 * u, -9 * u, -5 * u, 0, -11 * u);
  ctx.fillStyle = dry ? "#c3a57c" : "#ee86ab";
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-8 * u, 1.5 * u);
  ctx.quadraticCurveTo(-3.6 * u, 4 * u, 0, 0);
  ctx.quadraticCurveTo(3.6 * u, 4 * u, 8 * u, 1.5 * u);
  ctx.quadraticCurveTo(6 * u, 10 * u, 0, 10 * u);
  ctx.quadraticCurveTo(-6 * u, 10 * u, -8 * u, 1.5 * u);
  ctx.fillStyle = dry ? "#9a9155" : "#7fa552";
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/** a dragonfly: a slim blue body with four glassy wings that beat */
export function drawDragonfly(ctx: CanvasRenderingContext2D, f: { x: number; y: number; a: number; phase: number }, u: number, now: number) {
  ctx.save();
  ctx.translate(f.x, f.y);
  ctx.rotate(f.a);
  ctx.scale(u, u);
  const beat = 0.5 + Math.abs(Math.sin(now / 28 + f.phase)) * 0.5;
  ctx.fillStyle = "rgba(226, 242, 250, 0.78)";
  ctx.strokeStyle = "rgba(36, 58, 66, 0.75)";
  ctx.lineWidth = 0.7;
  for (const [ox, len] of [
    [4, 17],
    [-3, 15],
  ] as const) {
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(ox, side * len * 0.5 * beat, 3.4, len * 0.5 * beat, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.8;
  ctx.fillStyle = "#2c7f8c";
  ctx.beginPath();
  ctx.ellipse(-8, 0, 14, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#3fa3ad";
  ctx.beginPath();
  ctx.ellipse(6, 0, 4.6, 3.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#16414c";
  ctx.beginPath();
  ctx.arc(10.5, -2.1, 1.9, 0, Math.PI * 2);
  ctx.arc(10.5, 2.1, 1.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
