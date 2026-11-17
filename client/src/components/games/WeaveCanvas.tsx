/*
 * The Weave: a living constellation of players drawn on canvas. Nearby
 * players thread together; the visitor's pointer becomes a gold player who
 * pulls threads toward them. A planet horizon glows at the bottom.
 * Pauses offscreen and in hidden tabs; draws one still frame for
 * prefers-reduced-motion.
 */

import { useEffect, useRef } from "react";

interface Node {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  gold: boolean;
  phase: number;
}

export default function WeaveCanvas({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    let dpr = 1;
    let nodes: Node[] = [];
    let raf = 0;
    let running = false;
    let visible = true;
    const pointer = { x: -9999, y: -9999, active: false };

    const seed = () => {
      const count = Math.max(36, Math.min(110, Math.round((w * h) / 13000)));
      nodes = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h * 0.92,
        vx: (Math.random() - 0.5) * 0.22,
        vy: (Math.random() - 0.5) * 0.22,
        r: 0.8 + Math.random() * 1.6,
        gold: Math.random() < 0.13,
        phase: Math.random() * Math.PI * 2,
      }));
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = rect.width;
      h = rect.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seed();
      if (reduce) draw(0);
    };

    const drawHorizon = () => {
      const cx = w / 2;
      const radius = Math.max(w * 0.9, h * 1.1);
      const cy = h + radius * 0.82;
      const glow = ctx.createRadialGradient(cx, cy, radius * 0.96, cx, cy, radius * 1.18);
      glow.addColorStop(0, "rgba(95, 227, 192, 0.22)");
      glow.addColorStop(0.25, "rgba(95, 227, 192, 0.07)");
      glow.addColorStop(1, "rgba(95, 227, 192, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      const body = ctx.createLinearGradient(0, cy - radius, 0, cy - radius + 220);
      body.addColorStop(0, "#0d2a22");
      body.addColorStop(1, "#06110e");
      ctx.fillStyle = body;
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = "rgba(232, 194, 122, 0.45)";
      ctx.stroke();
    };

    const draw = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      const linkDist = Math.min(150, Math.max(95, w / 11));

      // threads
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < linkDist * linkDist) {
            const alpha = (1 - Math.sqrt(d2) / linkDist) * 0.32;
            ctx.strokeStyle =
              a.gold || b.gold ? `rgba(232, 194, 122, ${alpha})` : `rgba(160, 230, 210, ${alpha * 0.8})`;
            ctx.lineWidth = 0.7;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
        if (pointer.active) {
          const dx = a.x - pointer.x;
          const dy = a.y - pointer.y;
          const d = Math.sqrt(dx * dx + dy * dy);
          const reach = linkDist * 1.35;
          if (d < reach) {
            ctx.strokeStyle = `rgba(232, 194, 122, ${(1 - d / reach) * 0.75})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(pointer.x, pointer.y);
            ctx.stroke();
          }
        }
      }

      // players
      for (const n of nodes) {
        const twinkle = reduce ? 1 : 0.65 + 0.35 * Math.sin(t / 900 + n.phase);
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r * (n.gold ? 1.35 : 1), 0, Math.PI * 2);
        ctx.fillStyle = n.gold
          ? `rgba(246, 214, 150, ${0.95 * twinkle})`
          : `rgba(225, 245, 236, ${0.75 * twinkle})`;
        ctx.fill();
      }

      // the visitor
      if (pointer.active) {
        const g = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, 26);
        g.addColorStop(0, "rgba(246, 214, 150, 0.9)");
        g.addColorStop(0.25, "rgba(232, 194, 122, 0.35)");
        g.addColorStop(1, "rgba(232, 194, 122, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(pointer.x, pointer.y, 26, 0, Math.PI * 2);
        ctx.fill();
      }

      drawHorizon();
    };

    const step = (t: number) => {
      for (const n of nodes) {
        n.x += n.vx;
        n.y += n.vy;
        if (pointer.active) {
          const dx = pointer.x - n.x;
          const dy = pointer.y - n.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < 220 * 220 && d2 > 400) {
            n.vx += (dx / Math.sqrt(d2)) * 0.004;
            n.vy += (dy / Math.sqrt(d2)) * 0.004;
          }
        }
        n.vx *= 0.995;
        n.vy *= 0.995;
        if (Math.abs(n.vx) < 0.05) n.vx += (Math.random() - 0.5) * 0.04;
        if (Math.abs(n.vy) < 0.05) n.vy += (Math.random() - 0.5) * 0.04;
        if (n.x < -20) n.x = w + 20;
        if (n.x > w + 20) n.x = -20;
        if (n.y < -20) n.y = h * 0.9;
        if (n.y > h * 0.95) n.y = -10;
      }
      draw(t);
      raf = requestAnimationFrame(step);
    };

    const start = () => {
      if (running || reduce || !visible || document.hidden) return;
      running = true;
      raf = requestAnimationFrame(step);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };

    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.active = pointer.y >= 0 && pointer.y <= rect.height;
      if (reduce) draw(0);
    };
    const onLeave = () => {
      pointer.active = false;
    };
    const onVis = () => (document.hidden ? stop() : start());

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      visible ? start() : stop();
    });
    io.observe(canvas);
    const host = canvas.parentElement ?? canvas;
    host.addEventListener("pointermove", onMove);
    host.addEventListener("pointerdown", onMove);
    host.addEventListener("pointerleave", onLeave);
    document.addEventListener("visibilitychange", onVis);
    start();

    return () => {
      stop();
      ro.disconnect();
      io.disconnect();
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerdown", onMove);
      host.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className={`block w-full h-full ${className}`} />;
}
