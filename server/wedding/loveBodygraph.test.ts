/*
 * The bodygraph's tables and drawing (lane 6a). The facts of the system first:
 * 64 gates, each in exactly one of nine centers; 36 channels, each joining two
 * different centers, none twice. These lists were checked by hand on
 * 2026-12-04 against augurine.com/learn/human-design/gates (every gate's
 * center and channel partner); the counts below are the published ones (Head
 * 3, Ajna 6, Throat 11, G 8, Heart 4, Spleen 7, Solar Plexus 7, Sacral 9, Root
 * 9). Then the drawing: every gate has a point inside its own center, and
 * every gate and channel has its words.
 */
import { describe, expect, it } from "vitest";
import { CENTERS, CHANNELS, WHEEL, centerOf, type Center } from "../../shared/wedding/love/geneKeys";
import { CENTER_SHAPES, CHANNEL_BOW, GATE_POINTS, inside } from "../../shared/wedding/love/bodygraph";
import { CENTER_WORDS, CHANNEL_ABOUT, GATES } from "../../shared/wedding/love/readings";

describe("the bodygraph's tables", () => {
  it("puts each of the 64 gates in exactly one center, with the published counts", () => {
    const all = Object.values(CENTERS).flat();
    expect(all).toHaveLength(64);
    expect(new Set(all).size).toBe(64);
    expect(new Set(all)).toEqual(new Set(WHEEL));
    expect(Object.fromEntries(Object.entries(CENTERS).map(([c, g]) => [c, g.length]))).toEqual({
      Head: 3, Ajna: 6, Throat: 11, G: 8, Heart: 4, Spleen: 7, SolarPlexus: 7, Sacral: 9, Root: 9,
    });
  });

  it("has 36 channels, none twice, each joining two different centers", () => {
    expect(CHANNELS).toHaveLength(36);
    const keys = CHANNELS.map(([a, b]) => [a, b].sort((x, y) => x - y).join("-"));
    expect(new Set(keys).size).toBe(36);
    for (const [a, b] of CHANNELS) expect(centerOf(a), `${a}-${b}`).not.toBe(centerOf(b));
  });

  it("matches the published channel list", () => {
    const published = [
      "1-8", "2-14", "3-60", "4-63", "5-15", "6-59", "7-31", "9-52", "10-20", "10-34", "10-57", "11-56", "12-22", "13-33", "16-48", "17-62", "18-58", "19-49",
      "20-34", "20-57", "21-45", "23-43", "24-61", "25-51", "26-44", "27-50", "28-38", "29-46", "30-41", "32-54", "34-57", "35-36", "37-40", "39-55", "42-53", "47-64",
    ];
    expect(CHANNELS.map(([a, b]) => [a, b].sort((x, y) => x - y).join("-")).sort()).toEqual(published.sort());
  });

  it("puts every gate on a channel, and only gates 10, 20, 34 and 57 on three", () => {
    const count = new Map<number, number>();
    for (const [a, b] of CHANNELS) for (const g of [a, b]) count.set(g, (count.get(g) ?? 0) + 1);
    expect(Array.from(count.entries()).filter(([, n]) => n === 3).map(([g]) => g).sort((a, b) => a - b)).toEqual([10, 20, 34, 57]);
    // every gate is on some channel
    expect(count.size).toBe(64);
  });
});

describe("the drawing", () => {
  it("has a point for every gate, inside its own center's outline", () => {
    expect(Object.keys(GATE_POINTS).map(Number).sort((a, b) => a - b)).toEqual(Array.from({ length: 64 }, (_, i) => i + 1));
    for (const [c, gates] of Object.entries(CENTERS) as Array<[Center, readonly number[]]>) {
      for (const g of gates) expect(inside(GATE_POINTS[g], CENTER_SHAPES[c]), `gate ${g} in ${c}`).toBe(true);
    }
  });

  it("keeps the gate stones (radius 7) from overlapping, so every number reads", () => {
    const pts = Object.entries(GATE_POINTS);
    for (let i = 0; i < pts.length; i++)
      for (let j = i + 1; j < pts.length; j++) {
        const d = Math.hypot(pts[i][1][0] - pts[j][1][0], pts[i][1][1] - pts[j][1][1]);
        expect(d, `${pts[i][0]} and ${pts[j][0]}`).toBeGreaterThanOrEqual(14);
      }
  });

  it("makes each center a tap target of its own: at least 44 units each way, and no two centers' boxes within 6 units", () => {
    const box = (c: Center) => {
      const s = CENTER_SHAPES[c];
      return { x0: Math.min(...s.map((p) => p[0])), x1: Math.max(...s.map((p) => p[0])), y0: Math.min(...s.map((p) => p[1])), y1: Math.max(...s.map((p) => p[1])) };
    };
    const cs = Object.keys(CENTER_SHAPES) as Center[];
    for (const c of cs) {
      const b = box(c);
      expect(b.x1 - b.x0, `${c} wide`).toBeGreaterThanOrEqual(44);
      expect(b.y1 - b.y0, `${c} tall`).toBeGreaterThanOrEqual(44);
    }
    for (let i = 0; i < cs.length; i++)
      for (let j = i + 1; j < cs.length; j++) {
        const a = box(cs[i]), b = box(cs[j]);
        // 6 units of room, so a center's ring and its rough edge never reach its neighbour's box
        const apart = a.x1 + 6 <= b.x0 || b.x1 + 6 <= a.x0 || a.y1 + 6 <= b.y0 || b.y1 + 6 <= a.y0;
        expect(apart, `${cs[i]} and ${cs[j]}`).toBe(true);
      }
  });

  it("bows only channels that exist", () => {
    const ids = new Set(CHANNELS.map(([a, b]) => `${a}-${b}`));
    for (const id of Object.keys(CHANNEL_BOW)) expect(ids.has(id), id).toBe(true);
  });

  it("has words for every gate, channel and center", () => {
    for (let g = 1; g <= 64; g++) expect(GATES[g]?.theme, `gate ${g}`).toBeTruthy();
    for (const [a, b] of CHANNELS) expect(CHANNEL_ABOUT[`${a}-${b}`]?.title, `${a}-${b}`).toBeTruthy();
    expect(Object.keys(CHANNEL_ABOUT)).toHaveLength(36);
    for (const c of Object.keys(CENTERS)) expect(CENTER_WORDS[c as Center].short).toBeTruthy();
  });
});
