# The two nets of mycelium that glow behind the footer (styles/frame.css).
#   python scripts/make-mycelium.py
# Threads grow down from the painted roots above, turn, branch and meet at
# small nodes. Seeded, so a rerun draws the same nets.
import math
import random
from pathlib import Path

W, H = 1600, 760
OUT = Path(__file__).resolve().parent.parent / "client/public/images/brand"


def grow(rng, x, y, a, width, left, threads, nodes, depth=0):
    """one thread: a slow walk that bends, thins and sometimes splits"""
    pts = [(x, y)]
    bend = rng.uniform(-0.05, 0.05)
    while left > 0 and -40 < x < W + 40 and y < H + 30:
        step = rng.uniform(26, 44)
        bend += rng.uniform(-0.09, 0.09)
        bend *= 0.86
        # mostly down near the top, wandering sideways further in
        pull = (math.pi / 2 - a) * (0.10 if y < H * 0.35 else 0.02)
        a += bend + pull + rng.uniform(-0.16, 0.16)
        x += math.cos(a) * step
        y += math.sin(a) * step * 0.78
        pts.append((x, y))
        left -= step
        if depth < 3 and width > 0.7 and rng.random() < 0.17:
            side = rng.choice((-1, 1))
            nodes.append((x, y, width * 1.35))
            grow(rng, x, y, a + side * rng.uniform(0.55, 1.05), width * 0.66, left * rng.uniform(0.45, 0.8), threads, nodes, depth + 1)
    if len(pts) > 2:
        threads.append((pts, width))
        if rng.random() < 0.6:
            nodes.append((*pts[-1], width * 1.5))


def smooth(pts):
    """a curve through the points (each midpoint is on the line)"""
    d = f"M{pts[0][0]:.0f} {pts[0][1]:.0f}"
    for i in range(1, len(pts) - 1):
        mx, my = (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2
        d += f"Q{pts[i][0]:.0f} {pts[i][1]:.0f} {mx:.0f} {my:.0f}"
    return d + f"L{pts[-1][0]:.0f} {pts[-1][1]:.0f}"


def net(seed, starts, name):
    rng = random.Random(seed)
    threads, nodes = [], []
    for i in range(starts):
        x = W * (i + 0.5) / starts + rng.uniform(-70, 70)
        grow(rng, x, -20, math.pi / 2 + rng.uniform(-0.5, 0.5), rng.uniform(1.5, 2.6), rng.uniform(520, 980), threads, nodes)
    by_width = {}
    for pts, w in threads:
        by_width.setdefault(round(w, 1), []).append(smooth(pts))
    art = []
    for w, ds in sorted(by_width.items(), reverse=True):
        d = "".join(ds)
        # a wide faint glow under a thin bright thread
        art.append(f'<path d="{d}" stroke-width="{w * 4.5:.1f}" stroke-opacity=".07"/>')
        art.append(f'<path d="{d}" stroke-width="{w:.1f}" stroke-opacity=".42"/>')
    dots = "".join(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r * 3.2:.1f}" fill-opacity=".10"/><circle cx="{x:.0f}" cy="{y:.0f}" r="{r:.1f}"/>' for x, y, r in nodes if 0 < x < W and 0 < y < H)
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">'
        f'<defs><linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#888"/><stop offset="1" stop-color="#000"/></linearGradient>'
        f'<mask id="m"><rect width="{W}" height="{H}" fill="url(#f)"/></mask></defs>'
        f'<g mask="url(#m)"><g fill="none" stroke="#eebc62" stroke-linecap="round">{"".join(art)}</g><g fill="#ffe2a0" fill-opacity=".75">{dots}</g></g></svg>'
    )
    (OUT / name).write_text(svg, encoding="utf8")
    print(name, len(threads), "threads", len(nodes), "nodes", round(len(svg) / 1024, 1), "KB")


net(7, 9, "mycelium-a.svg")
net(23, 8, "mycelium-b.svg")
