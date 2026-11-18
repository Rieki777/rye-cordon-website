/*
 * The Expedition Map. A dotted rust trail is drawn through every waypoint pin
 * on the page (anything marked data-pin inside <TrailMap>), behind the paper
 * cards, so it shows in the open ground between them. The stretch you've
 * already walked darkens as you scroll, and a small compass walks the trail
 * with you. On phones the trail runs straight down the left edge.
 * Rye's voice in any copy. No em-dashes.
 */

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

type Pt = { x: number; y: number; dir: number };

const DIR: Record<string, number> = { left: -1, right: 1, center: 0 };

function buildPath(pts: Pt[], width: number, narrow: boolean) {
  if (pts.length < 2) return "";
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const dy = b.y - a.y;
    // swing out into the open ground beside the card the trail is leaving
    const room = a.dir < 0 ? a.x - 24 : a.dir > 0 ? width - a.x - 24 : 0;
    const swing = narrow ? 0 : Math.max(0, Math.min(room * 0.75, 340));
    const c1x = a.x + a.dir * swing;
    const c2x = b.x + (narrow ? 0 : (b.x < width / 2 ? 1 : -1) * Math.min(80, Math.abs(b.x - c1x) * 0.25));
    d += ` C ${c1x.toFixed(1)} ${(a.y + dy * 0.42).toFixed(1)}, ${c2x.toFixed(1)} ${(b.y - dy * 0.32).toFixed(1)}, ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
  }
  return d;
}

export function TrailMap({ children, className = "" }: { children: ReactNode; className?: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const walked = useRef<SVGPathElement>(null);
  const mask = useRef<SVGPathElement>(null);
  const compass = useRef<SVGGElement>(null);
  const [geo, setGeo] = useState({ d: "", w: 0, h: 0 });
  const [helix, setHelix] = useState<[string, string]>(["", ""]);

  // two strands weave around the trail, like the double helix of a seed:
  // one gold, one sea blue. Built once per layout from samples of the path.
  useEffect(() => {
    const path = walked.current;
    if (!path || !geo.d) return;
    const id = requestAnimationFrame(() => {
      const total = path.getTotalLength();
      const step = 9;
      const amp = geo.w < 860 ? 7 : 12;
      const wave = 150;
      let a = "";
      let b = "";
      let prev = path.getPointAtLength(0);
      for (let l = step; l <= total; l += step) {
        const p = path.getPointAtLength(l);
        const dx = p.x - prev.x;
        const dy = p.y - prev.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        // taper in and out at the ends so the strands start from a point
        const ease = Math.min(1, l / 220, (total - l) / 220);
        const off = Math.sin((l / wave) * Math.PI * 2) * amp * ease;
        a += `${a ? "L" : "M"}${(p.x + nx * off).toFixed(1)} ${(p.y + ny * off).toFixed(1)}`;
        b += `${b ? "L" : "M"}${(p.x - nx * off).toFixed(1)} ${(p.y - ny * off).toFixed(1)}`;
        prev = p;
      }
      setHelix([a, b]);
    });
    return () => cancelAnimationFrame(id);
  }, [geo]);

  // measure the pins and draw the trail through them
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    let raf = 0;
    const measure = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const box = el.getBoundingClientRect();
        const narrow = box.width < 860;
        const pts: Pt[] = Array.from(el.querySelectorAll<HTMLElement>("[data-pin]")).map((p) => {
          const r = p.getBoundingClientRect();
          return {
            x: r.left + r.width / 2 - box.left,
            y: r.top + r.height / 2 - box.top,
            dir: DIR[p.dataset.pin ?? "center"] ?? 0,
          };
        });
        const d = buildPath(pts, box.width, narrow);
        setGeo((g) => (g.d === d && g.w === box.width && g.h === box.height ? g : { d, w: box.width, h: box.height }));
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    // fonts and lazy images can shift the cards after first paint
    document.fonts?.ready.then(measure).catch(() => {});
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  // walk the trail as the reader scrolls
  useEffect(() => {
    const el = wrap.current;
    const path = walked.current;
    if (!el || !path || !geo.d) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const total = path.getTotalLength();
    // a lookup of (length, y) so we can find where on the trail the reader is
    const N = 240;
    const table: Array<{ l: number; y: number }> = [];
    for (let i = 0; i <= N; i++) {
      const l = (i / N) * total;
      table.push({ l, y: path.getPointAtLength(l).y });
    }
    const lengthAtY = (y: number) => {
      if (y <= table[0].y) return 0;
      for (let i = 1; i < table.length; i++) {
        if (table[i].y >= y) {
          const a = table[i - 1];
          const b = table[i];
          const t = b.y === a.y ? 0 : (y - a.y) / (b.y - a.y);
          return a.l + t * (b.l - a.l);
        }
      }
      return total;
    };

    let current = -1;
    let target = 0;
    let raf = 0;
    const paint = () => {
      const m = mask.current;
      if (m) {
        m.style.strokeDasharray = `${total} ${total}`;
        m.style.strokeDashoffset = `${total - current}`;
      }
      const c = compass.current;
      if (c) {
        const p = path.getPointAtLength(Math.max(0, Math.min(total, current)));
        c.setAttribute("transform", `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
        c.style.opacity = current > 4 && current < total - 4 ? "1" : "0";
      }
    };
    const frame = () => {
      current += (target - current) * 0.12;
      if (Math.abs(target - current) < 0.5) current = target;
      paint();
      raf = current === target ? 0 : requestAnimationFrame(frame);
    };
    const kick = () => {
      const top = el.getBoundingClientRect().top;
      target = lengthAtY(window.innerHeight * 0.58 - top);
      if (current < 0 || reduce) {
        current = target;
        paint();
        return;
      }
      if (!raf) raf = requestAnimationFrame(frame);
    };
    kick();
    window.addEventListener("scroll", kick, { passive: true });
    window.addEventListener("resize", kick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", kick);
      window.removeEventListener("resize", kick);
    };
  }, [geo]);

  return (
    <div ref={wrap} className={`relative ${className}`}>
      {geo.d && (
        <svg
          className="ex-trail"
          width={geo.w}
          height={geo.h}
          viewBox={`0 0 ${geo.w} ${geo.h}`}
          aria-hidden="true"
        >
          <defs>
            <radialGradient id="ex-tip">
              <stop offset="0" stopColor="#ffe3a6" stopOpacity="1" />
              <stop offset=".45" stopColor="#f0b860" stopOpacity=".45" />
              <stop offset="1" stopColor="#f0b860" stopOpacity="0" />
            </radialGradient>
            <mask id="ex-walked" maskUnits="userSpaceOnUse" x="0" y="0" width={geo.w} height={geo.h}>
              <path ref={mask} d={geo.d} fill="none" stroke="#fff" strokeWidth="18" strokeLinecap="round" />
            </mask>
          </defs>
          {/* a paper halo so the dots read on a busy painting */}
          <path d={geo.d} fill="none" stroke="#f8f2e3" strokeOpacity="0.75" strokeWidth="10" strokeDasharray="2 16" strokeLinecap="round" />
          {/* the trail ahead, faint */}
          <path d={geo.d} fill="none" stroke="#9a4a26" strokeOpacity="0.5" strokeWidth="5" strokeDasharray="2 16" strokeLinecap="round" />
          {/* the double helix: faint ahead, inked behind you */}
          {helix[0] && (
            <>
              <path d={helix[0]} fill="none" stroke="#b8862f" strokeOpacity="0.28" strokeWidth="1.4" />
              <path d={helix[1]} fill="none" stroke="#2b5672" strokeOpacity="0.22" strokeWidth="1.4" />
              <path d={helix[0]} fill="none" stroke="#b8862f" strokeWidth="1.8" mask="url(#ex-walked)" />
              <path d={helix[1]} fill="none" stroke="#2b5672" strokeOpacity="0.85" strokeWidth="1.8" mask="url(#ex-walked)" />
            </>
          )}
          {/* the trail behind you */}
          <path ref={walked} d={geo.d} fill="none" stroke="#9a4a26" strokeWidth="5.5" strokeDasharray="2 16" strokeLinecap="round" mask="url(#ex-walked)" />
          <g ref={compass} style={{ opacity: 0, transition: "opacity .3s" }}>
            <circle className="ex-tip-glow" r="30" fill="url(#ex-tip)" />
            <circle r="15" fill="#f8f2e3" stroke="#24261d" strokeWidth="1.5" />
            <path d="M0 -11 L3.2 0 L0 11 L-3.2 0 Z" fill="#9a4a26" />
            <path d="M-11 0 L0 -2.6 L11 0 L0 2.6 Z" fill="#24261d" opacity=".45" />
          </g>
        </svg>
      )}
      {children}
    </div>
  );
}

/* A waypoint card. side = which side of the trail it sits on. */
export function Waypoint({
  id,
  n,
  color,
  side,
  width = 660,
  label,
  children,
  className = "",
}: {
  id?: string;
  n: string;
  color: string;
  side: "left" | "right" | "center";
  width?: number;
  label: string;
  children: ReactNode;
  className?: string;
}) {
  // the open ground is on the other side of the card from where it sits
  const open = side === "right" ? "left" : side === "left" ? "right" : "center";
  const style: CSSProperties = { ["--ex-w" as string]: `${width}px` };
  return (
    <article id={id} aria-label={label} className={`ex-card ex-stop ex-${side} scroll-mt-28 ${className}`} style={style}>
      <span className={`ex-pin ex-pin-${side}`} style={{ background: color }} data-pin={open} aria-hidden="true">
        {n}
      </span>
      {children}
    </article>
  );
}

export function Coord({ children }: { children: ReactNode }) {
  return <p className="ex-coord mb-2">{children}</p>;
}

export const LEGEND = [
  { c: "#a3462a", t: "Hiring now" },
  { c: "#2b5672", t: "Sailing, booking voyages" },
  { c: "#4b6b3a", t: "Season in play" },
  { c: "#7a5312", t: "Open source" },
];

export function Legend({ className = "" }: { className?: string }) {
  return (
    <aside className={`ex-card ex-legend ${className}`} aria-label="Map legend">
      <p className="mpe-mono text-[0.7rem] mb-3">Legend</p>
      <ul className="grid gap-2.5 text-[0.95rem] leading-snug">
        {LEGEND.map((l) => (
          <li key={l.t} className="flex gap-2.5 items-center">
            <span className="w-3.5 h-3.5 rounded-full shrink-0" style={{ background: l.c }} />
            {l.t}
          </li>
        ))}
        <li className="flex gap-2.5 items-center">
          <span className="w-6 border-t-[3px] border-dotted border-[#9a4a26] shrink-0" />
          The trail
        </li>
      </ul>
      <p className="mpe-hand text-2xl mt-3">6 waypoints · about 4 minutes</p>
    </aside>
  );
}

/* The legend as one quiet line, for inside the trailhead card. */
export function LegendStrip({ className = "" }: { className?: string }) {
  return (
    <ul className={`ex-legend-strip ${className}`} aria-label="Map legend">
      {LEGEND.map((l) => (
        <li key={l.t}>
          <span className="ex-legend-dot" style={{ background: l.c }} />
          {l.t}
        </li>
      ))}
      <li>
        <span className="w-5 border-t-[3px] border-dotted border-[#9a4a26] shrink-0" />
        The trail
      </li>
    </ul>
  );
}

/* A small fixed index on wide screens: where you are on the trail. */
export function TrailIndex({ stops }: { stops: Array<{ id: string; n: string; name: string }> }) {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    const els = stops.map((s) => document.getElementById(s.id)).filter(Boolean) as HTMLElement[];
    if (!els.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(e.target.id);
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [stops]);
  return (
    <nav aria-label="Waypoints" className="ex-index">
      <ol>
        {stops.map((s) => (
          <li key={s.id}>
            <a href={`#${s.id}`} aria-current={active === s.id ? "location" : undefined} title={s.name}>
              <span className="ex-index-n">{s.n}</span>
              <span className="ex-index-name">{s.name}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
