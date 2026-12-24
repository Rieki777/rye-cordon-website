/*
 * The painter for scripts/make-pdfs.mjs. It runs in the browser that lays out
 * the pages: it cuts the site's paintings to size, gives each a brushed edge,
 * lays the light of the hour behind it, and hands back a JPEG (a PDF keeps a
 * JPEG as it is, and unpacks anything else to its full weight).
 */

window.painter = (() => {
  const S = 3; // pixels to a point: 216 to the inch
  const held = new Map();
  const open = (src) => {
    if (!held.has(src)) held.set(src, fetch(src).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`no such picture: ${src}`)))).then((b) => createImageBitmap(b)));
    return held.get(src);
  };
  const board = (w, h, ground) => {
    const c = new OffscreenCanvas(Math.round(w), Math.round(h));
    const g = c.getContext("2d", { willReadFrequently: true });
    g.imageSmoothingQuality = "high";
    if (ground) {
      g.fillStyle = ground;
      g.fillRect(0, 0, c.width, c.height);
    }
    return { c, g, w: c.width, h: c.height };
  };
  const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
  const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  /** the same scatter every time, so a page comes out as it did before */
  const dice = (seed) => {
    let s = seed;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  };

  /* ---------- the edges of a painting ---------- */

  /** is there paint at a point? anything darker than the paper */
  function paint(im, from, w, h, paper) {
    const { g } = board(w, h);
    g.drawImage(im, ...from, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data;
    return (x, y) => Math.min(px[(y * w + x) * 4], px[(y * w + x) * 4 + 1], px[(y * w + x) * 4 + 2]) < paper;
  }

  /** where the paint starts on each side of a picture (as a share of it), and whether it lies on white paper of its own */
  const seen = new Map();
  async function paperOf(src) {
    if (seen.has(src)) return seen.get(src);
    const im = await open(src);
    const w = 704;
    const h = Math.round((w * im.height) / im.width);
    const painted = paint(im, [0, 0, im.width, im.height], w, h, 226);
    const find = (n, m, at) => {
      for (let i = 0; i < n; i++) {
        let k = 0;
        for (let j = 0; j < m; j++) if (at(i, j)) k++;
        if (k / m > 0.04) return i / n;
      }
      return 0;
    };
    const l = find(w, h, (i, j) => painted(i, j));
    const r = find(w, h, (i, j) => painted(w - 1 - i, j));
    const t = find(h, w, (i, j) => painted(j, i));
    const b = find(h, w, (i, j) => painted(j, h - 1 - i));
    seen.set(src, { l, r, t, b, torn: l + r + t + b > 0.01 });
    return seen.get(src);
  }
  const shapeOf = (im, p) => ((1 - p.l - p.r) * im.width) / ((1 - p.t - p.b) * im.height);

  /** the four brushed edges of a painting on its paper: how far in the paint starts, row by row and column by column */
  function brushed(painted, w, h) {
    const line = (n, deep, at) =>
      Float32Array.from({ length: n }, (_, i) => {
        for (let j = 0; j < deep; j++) if (at(i, j)) return j;
        return 0;
      });
    return {
      l: line(h, w * 0.1, (y, i) => painted(i, y)),
      r: line(h, w * 0.1, (y, i) => painted(w - 1 - i, y)),
      t: line(w, h * 0.14, (x, i) => painted(x, i)),
      b: line(w, h * 0.14, (x, i) => painted(x, h - 1 - i)),
    };
  }

  /** one of the night paintings lends its edge to a picture that has none: the long middle of each side, laid flat */
  let lent = null;
  async function lend() {
    if (lent) return lent;
    const src = "/images/book/v1-15-wolf-howl-night.webp";
    const im = await open(src);
    const p = await paperOf(src);
    const [w, h] = [1212, 680];
    const e = brushed(paint(im, [p.l * im.width, p.t * im.height, (1 - p.l - p.r) * im.width, (1 - p.t - p.b) * im.height], w, h, 200), w, h);
    const flat = (a) => {
      const mid = a.slice(a.length * 0.08, a.length * 0.92);
      const least = Math.min(...mid);
      return mid.map((v) => Math.min(v - least, 20));
    };
    lent = { l: flat(e.l), r: flat(e.r), t: flat(e.t), b: flat(e.b) };
    return lent;
  }

  /**
   * A painting, or a part of one, w by h pixels, with a brushed edge and nothing beyond it.
   * detail: a closer look, as the reader has it. focus: where to look when the box is narrower than the painting.
   * bleed: it runs to the edges of its box, for a cover. turn: which way round a lent edge lies.
   * cut: its own edge comes off for a lent one. On a night sky a rim of white paper would shine.
   */
  async function canvasOf({ src, w, h, detail, focus = 0.5, bleed, cut, turn = 0 }) {
    const im = await open(src);
    const paper = await paperOf(src);
    const ratio = w / h;
    const whole = !bleed && !cut && !detail && Math.abs(ratio - shapeOf(im, paper)) < 0.03;
    // a part of a painting is cut from inside its brushed edge
    const inset = paper.torn && !whole ? 0.016 : 0;
    const x0 = (paper.l + inset) * im.width;
    const x1 = (1 - paper.r - inset) * im.width;
    const y0 = (paper.t + inset * 1.8) * im.height;
    const y1 = (1 - paper.b - inset * 1.8) * im.height;
    let sw = x1 - x0;
    let sh = y1 - y0;
    let cx = x0 + sw * focus;
    let cy = (y0 + y1) / 2;
    if (detail) {
      sw = im.width / detail.zoom;
      sh = im.height / detail.zoom;
      cx = (detail.x / 100) * (im.width - sw) + sw / 2;
      cy = (detail.y / 100) * (im.height - sh) + sh / 2;
      // the same corner in another shape shows a little more of it, never less
      if (sw / sh > ratio) sh = Math.min(sw / ratio, y1 - y0);
      else sw = Math.min(sh * ratio, x1 - x0);
    }
    if (!whole) {
      if (sw / sh > ratio) sw = sh * ratio;
      else sh = sw / ratio;
    }
    const from = [clamp(cx - sw / 2, x0, x1 - sw), clamp(cy - sh / 2, y0, y1 - sh), sw, sh];
    const { c, g } = board(w, h);
    g.drawImage(im, ...from, 0, 0, w, h);
    if (bleed) return c;

    if (paper.torn && whole) return bare(c, g);
    const e = await lend();
    const at = (a, i, n, back) => a[Math.min(a.length - 1, Math.floor(((back ? n - 1 - i : i) / n) * a.length))];
    const px = g.getImageData(0, 0, w, h);
    const round = 16;
    for (let y = 0; y < h; y++) {
      const v = turn & 2 ? h - 1 - y : y;
      const l = at(e.l, y, h, turn & 2);
      const r = at(e.r, y, h, turn & 2);
      for (let x = 0; x < w; x++) {
        const u = turn & 1 ? w - 1 - x : x;
        const dx = Math.min(u - l, w - 1 - u - r);
        const dy = Math.min(v - at(e.t, x, w, turn & 1), h - 1 - v - at(e.b, x, w, turn & 1));
        let d = Math.min(dx, dy);
        if (d > 30) {
          x = Math.max(x, turn & 1 ? x : w - 1 - Math.ceil(r) - 40); // the middle of a row needs no brush
          continue;
        }
        if (dx < round && dy < round) d = Math.min(d, round - Math.hypot(round - dx, round - dy));
        const i = (y * w + x) * 4;
        const a = smooth((d + 0.75) / 2.5);
        const pool = 1 - 0.12 * smooth(1 - d / 10); // paint gathers at the edge of a wash
        for (let k = 0; k < 3; k++) px.data[i + k] *= pool;
        px.data[i + 3] = 255 * a;
      }
    }
    g.putImageData(px, 0, 0);
    return c;
  }

  /** a whole painting with its own brushed edge: the white paper around it, and what shows between its last strokes, gives way to the page */
  function bare(c, g) {
    const { width: w, height: h } = c;
    const px = g.getImageData(0, 0, w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const d = Math.min(x, w - 1 - x, y, h - 1 - y);
        if (d > 84) {
          x = w - 86;
          continue;
        }
        const i = (y * w + x) * 4;
        const white = smooth((Math.min(px.data[i], px.data[i + 1], px.data[i + 2]) - 206) / 34);
        px.data[i + 3] = 255 * (1 - white * (1 - smooth((d - 36) / 48)));
      }
    }
    g.putImageData(px, 0, 0);
    return c;
  }

  /* ---------- the light behind it ---------- */

  /** soft uneven clouds, 0 to 1: scattered values, each spread over its neighbors so evenly that no grid of them shows */
  function clouds(w, h, across, seed) {
    const next = dice(seed);
    const cell = w / across;
    const cols = across + 4;
    const scattered = Float32Array.from({ length: cols * (Math.ceil(h / cell) + 4) }, next);
    const shares = (n) => Array.from({ length: n }, (_, i) => {
      const k = Math.floor(i / cell);
      const f = i / cell - k;
      return [k, (1 - f) ** 3 / 6, (3 * f ** 3 - 6 * f ** 2 + 4) / 6, (-3 * f ** 3 + 3 * f ** 2 + 3 * f + 1) / 6, f ** 3 / 6];
    });
    const xs = shares(w);
    const out = new Float32Array(w * h);
    const line = new Float32Array(cols);
    shares(h).forEach(([k, ...of], y) => {
      for (let c = 0; c < cols; c++) line[c] = of.reduce((n, v, i) => n + v * scattered[(k + i) * cols + c], 0);
      // spread out like that the values huddle around the middle: this gives them their range back
      for (let x = 0; x < w; x++) out[y * w + x] = clamp(0.5 + (xs[x][1] * line[xs[x][0]] + xs[x][2] * line[xs[x][0] + 1] + xs[x][3] * line[xs[x][0] + 2] + xs[x][4] * line[xs[x][0] + 3] - 0.5) * 1.9, 0, 1);
    });
    return out;
  }

  /**
   * A painting on the page, in the light of its hour: a wash behind it that runs out down the page the
   * way wet color does. Sizes are in points; painting.x and y are where the painting stands.
   */
  async function lit({ w, h, light, fade, painting, stars, seed, ground = "#ffffff" }) {
    const { c, g, w: pw, h: ph } = board(w * S, h * S);
    const px = g.createImageData(pw, ph);
    const wide = clouds(pw, ph, 6, 7 + seed);
    const fine = clouds(pw, ph, 30, 97 + seed);
    const rgb = light.map(rgbOf);
    const paper = rgbOf(ground);
    const [from, to] = fade.map((v) => v * S);
    const strength = (y, i) => 1 - smooth((y + (wide[i] - 0.5) * 34 * S + (fine[i] - 0.5) * 9 * S - from) / (to - from));
    for (let y = 0; y < ph; y++) {
      const t = Math.min(1, y / to) * (rgb.length - 1);
      const a = Math.min(rgb.length - 2, Math.floor(t));
      const base = [0, 1, 2].map((k) => rgb[a][k] + (rgb[a + 1][k] - rgb[a][k]) * (t - a));
      for (let x = 0; x < pw; x++) {
        const i = y * pw + x;
        const m = strength(y, i) * (0.96 + 0.08 * (fine[i] - 0.5));
        for (let k = 0; k < 3; k++) px.data[i * 4 + k] = paper[k] - m * (paper[k] - base[k]);
        px.data[i * 4 + 3] = 255;
      }
    }
    g.putImageData(px, 0, 0);
    if (stars) {
      const next = dice(11 + seed);
      for (let n = 0; n < 90; n++) {
        const x = next() * pw;
        const y = next() * ph;
        const r = (0.35 + 0.75 * next() ** 3) * S;
        const m = strength(y, Math.floor(y) * pw + Math.floor(x));
        if (m < 0.5) continue;
        g.globalAlpha = m;
        g.fillStyle = "#fdf6e0";
        g.beginPath();
        g.arc(x, y, r, 0, 7);
        g.fill();
      }
      g.globalAlpha = 1;
    }
    if (painting) g.drawImage(await canvasOf({ ...painting, w: Math.round(painting.w * S), h: Math.round(painting.h * S) }), painting.x * S, painting.y * S);
    return c;
  }

  /* ---------- small things ---------- */

  /** plants and houses from the site's own land, each h points tall, side by side on one ground */
  async function guild({ grown, w, h }) {
    const { c, g } = board(w * S, h * S, "#ffffff");
    const over = Math.max(...grown.map((p) => p.h * p.ground));
    const under = Math.max(...grown.map((p) => p.h * (1 - p.ground)));
    const gap = 9;
    const across = grown.reduce((n, p) => n + (p.rect[2] / p.rect[3]) * p.h, 0);
    const k = Math.min(1.25, (h - 14) / (over + under), (w - gap * (grown.length - 1)) / across);
    let x = (w - across * k - gap * (grown.length - 1)) / 2;
    const soil = h - under * k - 1;
    for (const p of grown) {
      const wide = (p.rect[2] / p.rect[3]) * p.h * k;
      g.drawImage(await open(p.src), ...p.rect, x * S, (soil - p.h * p.ground * k) * S, wide * S, p.h * k * S);
      x += wide + gap;
    }
    // their sheets were painted on cream paper, and a breath of it is left around each leaf: here the paper is white
    const px = g.getImageData(0, 0, c.width, c.height);
    for (let i = 0; i < px.data.length; i += 4) {
      const pale = smooth((Math.min(px.data[i], px.data[i + 1], px.data[i + 2]) - 212) / 34);
      if (pale) for (let j = 0; j < 3; j++) px.data[i + j] += (255 - px.data[i + j]) * pale;
    }
    g.putImageData(px, 0, 0);
    return c;
  }

  /** a round picture with an edge the brush left: the circle of a painting around x and y, r of its pixels wide */
  async function medal({ src, x, y, r, d, seed = 3, ground = "#ffffff" }) {
    const im = await open(src);
    const n = Math.round(d * S);
    const { c, g } = board(n, n);
    g.drawImage(im, x - r, y - r, r * 2, r * 2, 0, 0, n, n);
    rough(g, n, seed);
    const out = board(n, n, ground);
    out.g.drawImage(c, 0, 0);
    return out.c;
  }
  /** cuts a square to a circle by hand */
  function rough(g, n, seed) {
    const next = dice(seed * 991);
    const waves = Array.from({ length: 9 }, (_, i) => ({ f: i + 2, a: (next() * 0.011) / (1 + i * 0.22), p: next() * 7 }));
    const px = g.getImageData(0, 0, n, n);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const dx = x - n / 2 + 0.5;
        const dy = y - n / 2 + 0.5;
        const t = Math.atan2(dy, dx);
        const edge = (n / 2) * (0.972 + waves.reduce((s, q) => s + q.a * Math.sin(q.f * t + q.p), 0));
        const inside = edge - Math.hypot(dx, dy);
        const i = (y * n + x) * 4;
        const pool = 1 - 0.14 * smooth(1 - inside / (n * 0.03));
        for (let k = 0; k < 3; k++) px.data[i + k] *= pool;
        px.data[i + 3] *= smooth((inside + 0.75) / 2.2);
      }
    }
    g.putImageData(px, 0, 0);
  }

  /** The little pictures typed into the guide, as outlines: body, the lines inside it, and what is ink all over. In units of their own, w by h. */
  const SIGNS = {
    brain: {
      w: 100,
      h: 86,
      body: "M9 47C2 41 1 30 9 25C8 15 17 9 26 11C31 3 43 1 51 6C60 1 73 3 78 11C88 11 95 19 94 28C100 35 98 46 91 51C93 60 84 68 73 66C71 73 66 79 60 84L51 81C54 76 55 71 54 66C46 67 40 65 36 61C27 64 16 58 17 50C14 50 11 49 9 47Z",
      lines: "M50 9C46 15 54 20 50 27C47 32 50 36 49 40M20 49C30 40 40 47 50 41C58 36 66 41 74 36M27 13C25 19 33 21 31 28C29 33 33 36 32 40M11 26C16 25 19 29 18 34M70 8C66 13 73 18 69 25C67 29 70 32 69 37M92 29C87 26 83 30 85 36C86 41 82 45 77 45M56 64C60 56 72 53 88 52",
    },
    heart: { w: 100, h: 90, body: "M50 87C22 66 5 49 5 28C5 14 16 5 28 5C38 5 46 11 50 20C54 11 62 5 72 5C84 5 95 14 95 28C95 49 78 66 50 87Z" },
    belly: {
      w: 80,
      h: 106,
      body: "M39 4C47 4 52 10 52 17C52 20 53 22 54 24C54 26 52 26 52 28C51 32 47 33 43 32L43 35C50 37 54 41 56 47C66 45 75 50 77 59C79 70 72 81 59 83C58 90 58 96 58 103L10 103C11 91 13 78 19 66C15 55 17 43 27 36C31 34 32 31 31 28C27 25 25 21 25 17C25 10 31 4 39 4Z",
      lines: "M29 46C22 58 30 70 45 69C53 69 59 66 64 62",
      ink: "M39 3C46 3 51 7 52 13C46 11 41 13 39 18C38 24 35 28 31 29C28 28 25 25 24 21C18 24 11 21 10 14C9 8 14 3 20 4C23 4 26 6 27 8C30 5 34 3 39 3Z",
    },
  };
  /** one of them in a line of words, h points tall: his picture in ink, and inside it the paint of the big round one */
  async function sign({ name, src, x, y, r, h, veil, ground = "#ffffff" }) {
    const { w: wide, h: tall, body, lines = "", ink = "" } = SIGNS[name];
    const im = await open(src);
    const k = (h * S * 2) / (tall + 8);
    const { c, g } = board(k * (wide + 8), k * (tall + 8), ground);
    g.setTransform(k, 0, 0, k, 4 * k, 4 * k);
    g.lineJoin = g.lineCap = "round";
    g.fillStyle = g.strokeStyle = "#4a3520";
    const outline = new Path2D(body);
    g.lineWidth = 6.5;
    g.stroke(outline);
    g.save();
    g.clip(outline);
    g.drawImage(im, x - r, y - r, r * 2, r * 2, 0, 0, Math.max(wide, tall), Math.max(wide, tall));
    g.fillStyle = `rgba(255, 253, 246, ${veil})`;
    g.fillRect(0, 0, wide, tall);
    g.restore();
    g.fill(new Path2D(ink));
    g.lineWidth = 3.2;
    g.stroke(new Path2D(lines));
    return c;
  }

  /** the yin and yang, in two washes */
  async function taiji({ d, ground = "#ffffff" }) {
    const n = Math.round(d * S);
    const { c, g } = board(n, n);
    const r = n / 2;
    const [dark, light] = ["#2f5236", "#f3e2b4"];
    const disc = (x, y, q, fill, a = 0, b = 7) => {
      g.fillStyle = fill;
      g.beginPath();
      g.arc(x, y, q, a, b);
      g.fill();
    };
    disc(r, r, r, light);
    disc(r, r, r, dark, Math.PI / 2, Math.PI * 1.5);
    disc(r, r / 2, r / 2, dark);
    disc(r, r * 1.5, r / 2, light);
    disc(r, r / 2, r / 7.5, light);
    disc(r, r * 1.5, r / 7.5, dark);
    const fine = clouds(n, n, 9, 41);
    const px = g.getImageData(0, 0, n, n);
    for (let i = 0; i < fine.length; i++) for (let k = 0; k < 3; k++) px.data[i * 4 + k] = clamp(px.data[i * 4 + k] + (fine[i] - 0.5) * 34, 0, 255);
    g.putImageData(px, 0, 0);
    rough(g, n, 5);
    const out = board(n, n, ground);
    out.g.drawImage(c, 0, 0);
    return out.c;
  }

  /** a painting on its own, w by h points */
  async function plain(spec) {
    const { c, g } = board(spec.w * S, spec.h * S, spec.ground ?? "#ffffff");
    g.drawImage(await canvasOf({ ...spec, w: c.width, h: c.height }), 0, 0);
    return c;
  }

  /** a picture as it is, on the color of its page */
  async function still({ src, w, h, ground = "#ffffff" }) {
    const { c, g } = board(w * S, h * S, ground);
    g.drawImage(await open(src), 0, 0, c.width, c.height);
    return c;
  }

  const ways = { lit, plain, still, guild, medal, sign, taiji };
  return {
    /** the shape of a painting without its white paper: width over height */
    shape: async (src) => shapeOf(await open(src), await paperOf(src)),
    /** paint one picture and hang it in its frame */
    hang: async (img, { way = "plain", ...spec }, quality) => {
      // (a sign is small and all outline, and a JPEG would fray it)
      const blob = await (await ways[way](spec)).convertToBlob({ type: way === "sign" ? "image/png" : "image/jpeg", quality });
      img.src = URL.createObjectURL(blob);
      await img.decode();
    },
    done: () => {
      for (const p of held.values()) p.then((im) => im.close());
      held.clear();
    },
  };
})();
