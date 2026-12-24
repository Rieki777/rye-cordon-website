/*
 * The seed: a sacred geometry compass (flower of life, metatron's star,
 * a ring of 27 ticks for the 27 plants) drawn in ink, with a living
 * iridescent bloom breathing inside it. The bloom is a tiny WebGL2 shader:
 * six-fold petals of light, rendered at reduced resolution, only while on
 * screen and the tab is visible. The canvas is clear where there is no light,
 * so the painted sky shows through it. The compass turns slowly as you scroll
 * and the bloom leans toward your pointer. Reduced motion, or the field
 * guide's own switch for a land that holds still: one still frame.
 * No WebGL: a soft CSS bloom instead.
 */

import { useEffect, useRef, useState } from "react";
import { LITE } from "@/lib/lite";
import { PLANTS } from "./forest";
import { forestSummary } from "./forestStore";
import "@/styles/living.css";

const FRAG = `#version 300 es
precision mediump float;
out vec4 o;
uniform vec2 R;
uniform float T;
uniform vec2 M;
uniform float S;
uniform float L; // 1 over the painted sky, 0 on paper
// a forest palette: sun gold, amber, bark, river teal, mint, new leaf
vec3 pal(float t){ return vec3(0.62,0.66,0.45) + vec3(0.3,0.28,0.25)*cos(6.28318*(vec3(0.02,0.12,0.3) + t)); }
void main(){
  vec2 p = (gl_FragCoord.xy - 0.5*R) / R.y;
  p -= M * 0.035;
  float r = length(p);
  float a = atan(p.y, p.x) + S;
  float t = T * 0.5;
  vec3 tint = vec3(0.0);
  float w = 0.0;
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    float petals = cos(6.0*a + fi*0.785 + sin(t*0.6 + fi)*1.1);
    float ring = 0.05 + fi*0.046 + 0.01*sin(t*1.3 + fi*1.9) + petals*0.014;
    float d = abs(r - ring);
    float band = 0.006 / (d + 0.006);
    // each arc lights only part of its circle, and the lit part travels
    float sweep = smoothstep(0.1, 1.0, cos(a + fi*fi*0.7 - t*(0.6 + fi*0.07)));
    float k = band * (0.25 + 0.75*sweep);
    tint += pal(a/6.28318 + fi*0.12 - t*0.04 + r) * k;
    w += k;
  }
  float halo = exp(-r*r*16.0) * 0.5;
  tint += pal(0.08 + t*0.03) * halo;
  w += halo;
  vec3 col = tint / max(w, 1e-3);
  col = mix(vec3(dot(col, vec3(0.333))), col, 2.4);
  col = clamp(col, 0.0, 1.0);
  // in the sky a light can only brighten: the dark arcs, fine as ink on paper, would be smudges there, so they turn to gold
  float bright = smoothstep(0.35, 0.85, dot(col, vec3(0.3, 0.6, 0.1)));
  col = mix(col, mix(vec3(1.0, 0.9, 0.62), col, bright*0.85), L);
  float mask = 1.0 - smoothstep(0.37, 0.47, r);
  float strength = clamp(tanh(w * 0.85), 0.0, 1.0) * mask;
  // a warm heart, and nothing at all where there is no light (premultiplied)
  float core = exp(-r*r*34.0);
  col = mix(col, vec3(1.0, 0.95, 0.74), core*0.75);
  // and its edge melts into the glow around it
  float melt = 1.0 - 0.45*L*smoothstep(0.14, 0.44, r);
  float al = clamp(max(strength*mix(0.82, 0.9, L), core*0.95)*mask*melt, 0.0, 1.0);
  o = vec4(col*al, al);
}`;

/** the field guide's "drifting and swaying" switch is off (LivingGround sends motion:change when it moves) */
const held = () => document.documentElement.classList.contains("lg-still");

const VERT = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

function petalCircles(cx: number, cy: number, r: number) {
  // flower of life: 19 circles (center, 6, 12)
  const pts: Array<[number, number]> = [[cx, cy]];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
    pts.push([cx + Math.cos(a) * r * 2, cy + Math.sin(a) * r * 2]);
    const b = a + Math.PI / 6;
    pts.push([cx + Math.cos(b) * r * Math.sqrt(3), cy + Math.sin(b) * r * Math.sqrt(3)]);
  }
  return pts;
}

/** `sky`: it hangs over the painting as a sun, and not on a card */
export default function SacredSeed({ className = "", sky = false }: { className?: string; sky?: boolean }) {
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  // The 27 ticks light up as the visitor finds each plant below. What was found while the sun was out of sight waits
  // for it, and lights when you come back up, one tick after another.
  const [lit, setLit] = useState(() => new Set(forestSummary().ids));
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    let found = forestSummary().ids;
    let shown = new Set(found); // an earlier visit's finds are simply lit
    let seen = false;
    let t = 0;
    const show = (ids: Iterable<string>) => setLit((shown = new Set(ids)));
    const next = () => {
      t = 0;
      const p = PLANTS.find((q) => found.includes(q.id) && !shown.has(q.id)); // round the ring, in order
      if (!seen || !p) return;
      show([...Array.from(shown), p.id]);
      t = window.setTimeout(next, 70);
    };
    const on = (e: Event) => {
      found = (e as CustomEvent<{ ids: string[] }>).detail.ids;
      if (found.length < shown.size) show(found); // cleared: it goes dark at once
      else if (!t) t = window.setTimeout(next, 250);
    };
    const io = new IntersectionObserver(
      ([e]) => {
        seen = e.isIntersecting;
        if (seen && !t) t = window.setTimeout(next, 500);
      },
      { threshold: 0.2 },
    );
    io.observe(el);
    window.addEventListener("forest:change", on);
    return () => {
      window.clearTimeout(t);
      io.disconnect();
      window.removeEventListener("forest:change", on);
    };
  }, []);

  const [given, setGiven] = useState(0); // how often the browser has given the light back
  useEffect(() => {
    const el = wrap.current;
    const canvas = cv.current;
    if (!el || !canvas) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // scroll turns the compass (CSS variable, compositor only)
    let sraf = 0;
    const onScroll = () => {
      // far above the reader it holds still: turning it there cost a style pass on every frame of the page
      if (sraf || el.classList.contains("is-away") || held()) return;
      sraf = requestAnimationFrame(() => {
        sraf = 0;
        el.style.setProperty("--seed-turn", `${(window.scrollY * 0.045).toFixed(2)}deg`);
      });
    };
    if (!reduce) window.addEventListener("scroll", onScroll, { passive: true });

    // out of sight it holds still, with its light or without
    let visible = true;
    let light = () => {};
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      el.classList.toggle("is-away", !visible);
      light();
    });
    io.observe(el);
    // A browser short of memory takes the light away and leaves its canvas white. The painted glow stands in for it, and
    // the light is made anew when the browser gives it back.
    let gone = () => {};
    const lost = (e: Event) => {
      e.preventDefault(); // or it would never come back
      gone();
      el.classList.remove("seed-on");
      el.classList.add("seed-nogl");
    };
    const back = () => setGiven((n) => n + 1);
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", back);
    const deaf = () => {
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", back);
    };
    const unlit = () => {
      el.classList.remove("seed-on");
      el.classList.add("seed-nogl");
      return () => {
        deaf();
        io.disconnect();
        window.removeEventListener("scroll", onScroll);
      };
    };

    const gl = LITE ? null : canvas.getContext("webgl2", { antialias: false, alpha: true, premultipliedAlpha: true });
    if (!gl || gl.isContextLost()) return unlit();
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
    };
    const vs = sh(gl.VERTEX_SHADER, VERT);
    const fs = sh(gl.FRAGMENT_SHADER, FRAG);
    const prog = gl.createProgram()!;
    if (!vs || !fs) return unlit();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return unlit();
    el.classList.remove("seed-nogl");
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uR = gl.getUniformLocation(prog, "R");
    const uT = gl.getUniformLocation(prog, "T");
    const uM = gl.getUniformLocation(prog, "M");
    const uS = gl.getUniformLocation(prog, "S");
    gl.uniform1f(gl.getUniformLocation(prog, "L"), sky ? 1 : 0);
    gl.clearColor(0, 0, 0, 0);

    const SCALE = 0.62; // render small, let CSS scale it up: it's a soft glow
    const size = () => {
      const w = Math.max(1, Math.round(canvas.clientWidth * SCALE));
      const h = Math.max(1, Math.round(canvas.clientHeight * SCALE));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    };
    const ro = new ResizeObserver(() => {
      size();
      if (reduce || !running) draw(performance.now());
    });
    ro.observe(canvas);

    const m = { x: 0, y: 0, tx: 0, ty: 0 };
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      m.tx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (r.width * 1.5)));
      m.ty = Math.max(-1, Math.min(1, -(e.clientY - (r.top + r.height / 2)) / (r.height * 1.5)));
    };
    if (!reduce) window.addEventListener("pointermove", onMove, { passive: true });

    const t0 = performance.now();
    let raf = 0;
    let running = false;
    const draw = (now: number) => {
      m.x += (m.tx - m.x) * 0.1;
      m.y += (m.ty - m.y) * 0.1;
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(uR, canvas.width, canvas.height);
      gl.uniform1f(uT, reduce || held() ? 4.0 : (now - t0) / 1000);
      gl.uniform2f(uM, m.x, m.y);
      gl.uniform1f(uS, (window.scrollY * 0.0008) % 6.2832);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    // the light breathes over seconds: thirty drawings a second are as smooth to the eye as sixty, for half the work
    let drawn = 0;
    const loop = (now: number) => {
      if (!running) return;
      if (now - drawn > 28) {
        draw(now);
        drawn = now;
      }
      raf = requestAnimationFrame(loop);
    };
    const update = () => {
      const should = visible && !document.hidden && !reduce && !held() && !gl.isContextLost();
      if (should && !running) {
        running = true;
        raf = requestAnimationFrame(loop);
      } else if (!should && running) {
        running = false;
        cancelAnimationFrame(raf);
      }
    };
    light = update;
    gone = update;
    document.addEventListener("visibilitychange", update);
    window.addEventListener("motion:change", update);
    size();
    draw(performance.now());
    // shown two frames after the first light is drawn (Safari could open it as a black disc)
    requestAnimationFrame(() => requestAnimationFrame(() => !gl.isContextLost() && el.classList.add("seed-on")));
    update();

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      cancelAnimationFrame(sraf);
      deaf();
      io.disconnect();
      ro.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("motion:change", update);
      gl.deleteProgram(prog);
      gl.deleteBuffer(buf);
    };
  }, [sky, given]);

  const C = 250;
  const flower = petalCircles(C, C, 34);
  const ticks = Array.from({ length: 27 }, (_, i) => i);
  const star = Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
    return [C + Math.cos(a) * 118, C + Math.sin(a) * 118];
  });

  return (
    <div ref={wrap} className={`seed ${className}`} aria-hidden="true">
      <div className="seed-bloom-css" />
      <canvas ref={cv} className="seed-gl" />
      <svg className="seed-art" viewBox="0 0 500 500" fill="none">
        <g className="seed-turn">
          {/* outer rings with 27 ticks: one for every plant in the forest */}
          <circle className="seed-draw" cx={C} cy={C} r="226" stroke="#7a5a32" strokeOpacity=".55" strokeWidth="1" />
          <circle className="seed-draw" cx={C} cy={C} r="212" stroke="#7a5a32" strokeOpacity=".4" strokeWidth=".8" />
          <circle className="seed-draw" cx={C} cy={C} r="198" stroke="#7a5a32" strokeOpacity=".5" strokeWidth="1" strokeDasharray="2 5" />
          {ticks.map((i) => {
            const a = (i / 27) * Math.PI * 2 - Math.PI / 2;
            const long = i % 3 === 0;
            const on = lit.has(PLANTS[i].id);
            const r1 = on ? 194 : long ? 200 : 205;
            return (
              <line
                key={i}
                className={on ? "seed-lit" : undefined}
                x1={C + Math.cos(a) * r1}
                y1={C + Math.sin(a) * r1}
                x2={C + Math.cos(a) * 212}
                y2={C + Math.sin(a) * 212}
                stroke={on ? "#7a5230" : "#7a5a32"}
                strokeOpacity={on ? 1 : long ? 0.7 : 0.4}
                strokeWidth={on ? 2.6 : long ? 1.4 : 0.9}
              />
            );
          })}
          {/* nine dots on the outer ring: the nine layers */}
          {Array.from({ length: 9 }, (_, i) => {
            const a = (i / 9) * Math.PI * 2 - Math.PI / 2;
            const alive = PLANTS.some((p) => p.layer === i + 1 && lit.has(p.id));
            return (
              <circle
                key={i}
                className={alive ? "seed-lit" : undefined}
                cx={C + Math.cos(a) * 226}
                cy={C + Math.sin(a) * 226}
                r={alive ? 5 : 3.2}
                fill={alive ? "#4b6b3a" : "#7a5230"}
                fillOpacity=".85"
              />
            );
          })}
        </g>
        <g className="seed-counter">
          {/* metatron's star */}
          <polygon className="seed-draw" points={`${star[0]} ${star[2]} ${star[4]}`} stroke="#7a5a32" strokeOpacity=".45" strokeWidth=".9" />
          <polygon className="seed-draw" points={`${star[1]} ${star[3]} ${star[5]}`} stroke="#7a5a32" strokeOpacity=".45" strokeWidth=".9" />
          <circle className="seed-draw" cx={C} cy={C} r="118" stroke="#7a5a32" strokeOpacity=".5" strokeWidth=".9" />
          <circle className="seed-draw" cx={C} cy={C} r="170" stroke="#7a5a32" strokeOpacity=".32" strokeWidth=".8" />
        </g>
        {/* flower of life */}
        <g className="seed-flower">
          {flower.map(([x, y], i) => (
            <circle key={i} className="seed-draw" cx={x} cy={y} r="34" stroke="#5a4426" strokeOpacity=".5" strokeWidth=".9" />
          ))}
          <circle cx={C} cy={C} r="102" stroke="#5a4426" strokeOpacity=".55" strokeWidth="1" className="seed-draw" />
        </g>
        {/* the axis, like a plumb line from sky to root */}
        <path className="seed-draw" d={`M${C} 4 V${C - 104} M${C} ${C + 104} V496`} stroke="#7a5a32" strokeOpacity=".5" strokeWidth="1" />
        <path d={`M${C} 10 l7 14 l-7 14 l-7 -14 Z M${C} 490 l7 -14 l-7 -14 l-7 14 Z`} fill="#7a5230" fillOpacity=".75" />
      </svg>
    </div>
  );
}
