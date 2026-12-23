/*
 * Pollinator Flight, the arcade game: thirty seconds as a bee, opening buds
 * while dragonflies hunt you. The clock only runs while you're flying: it waits
 * for the first flower, and stops when the page is hidden or you rest.
 *
 * The meadow is a picture that moves, so a screen reader hears events (a catch,
 * a seed earned, ten seconds left, the end) and never the clock.
 */

import { useEffect, useRef, useState } from "react";
import { BeeMark } from "./art";
import { BLOOMS, drawBee, drawBloom, drawBud, drawDragonfly } from "./flightArt";
import type { GameProps } from "./Gate";
import { BEE_ONE, BEE_TWO, beeSeeds } from "./rules";
import { stepTitle, useArrive, useCalm } from "./steps";

const FLIGHT_SECONDS = 30;
/** a bud left alone withers after this long, and an opened flower fades */
const BUD_LIFE = 4.6;
const BLOOM_LIFE = 2.5;
/** the clock waits this long for a first flower */
const GRACE = 4;
/** seconds the bee is gone after a catch (less once it has happened a few times), and how long it is safe when it returns */
const RESPAWN = 2.5;
const RESPAWN_KIND = 1.2;
const SHIELD = 2;
/** how long the meadow celebrates before the harvest */
const FINALE = 2.2;

type Bud = { x: number; y: number; age: number; open: number; kind: number };
type Fly = { x: number; y: number; a: number; speed: number; phase: number; rest: number };
type Puff = { x: number; y: number; vx: number; vy: number; life: number; color: string; r: number };
type Flight = { pause: () => void; resume: () => void };

const ARROWS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];

export default function PollinatorFlight({ onResult, onDone }: GameProps) {
  const calm = useCalm();
  const title = useArrive<HTMLHeadingElement>(true);
  const field = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const waiting = useRef<HTMLButtonElement>(null);
  const flight = useRef<Flight | null>(null);
  const [phase, setPhase] = useState<"ready" | "flying" | "resting" | "done">("ready");
  const [left, setLeft] = useState(FLIGHT_SECONDS);
  const [opened, setOpened] = useState(0);
  const [caught, setCaught] = useState(0);
  const [hint, setHint] = useState(true);
  const [cheer, setCheer] = useState("");
  // whole seconds until a new bee, after a catch; 0 while one flies
  const [gone, setGone] = useState(0);
  // what a screen reader hears: events only
  const [news, setNews] = useState("");
  const on = useRef({ onResult, onDone, calm });
  on.current = { onResult, onDone, calm };

  const flying = phase !== "ready";
  useEffect(() => {
    if (!flying) return;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    // the meadow is drawn at its own size on screen, so a phone gets life-size flowers, not a shrunk picture
    let W = 0;
    let H = 0;
    let u = 1; // one unit: sizes and speeds follow the meadow, so a phone plays like a laptop
    const bee = { x: 0, y: 0, tx: 0, ty: 0, face: 1, alive: true, back: 0, shield: SHIELD };
    const buds: Bud[] = [];
    const flies: Fly[] = [];
    const puffs: Puff[] = [];
    /** where flowers opened, so the whole meadow can bloom at the end */
    const garden: Array<{ x: number; y: number; kind: number }> = [];

    const measure = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h || (w === W && h === H)) return;
      // a phone turned mid-flight: everything keeps its place in the new shape
      if (W) {
        const [kx, ky] = [w / W, h / H];
        for (const t of [bee, ...buds, ...flies, ...puffs, ...garden]) {
          t.x *= kx;
          t.y *= ky;
        }
        bee.tx *= kx;
        bee.ty *= ky;
      }
      W = w;
      H = h;
      u = Math.min(W, H) / 400;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(canvas);
    bee.x = bee.tx = W / 2;
    bee.y = bee.ty = H * 0.62;
    // the first bud waits close by, to teach the one thing there is to learn
    buds.push({ x: W / 2 + 92 * u, y: H * 0.62 - 62 * u, age: 0, open: 0, kind: 0 });

    let count = 0;
    let caughtCount = 0;
    let warned = false;
    /** seconds flown, and seconds spent waiting for the first flower */
    let t = 0;
    let grace = GRACE;
    let finale = 0;
    let nextBud = 0;
    let shownLeft = FLIGHT_SECONDS;
    let shownGone = 0;
    let paused = false;
    let raf = 0;
    let last = performance.now();
    const timers: number[] = [];
    const keys = new Set<string>();
    if (import.meta.env.DEV) (window as unknown as { __bees: unknown }).__bees = { bee, buds, flies };

    const steer = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      bee.tx = e.clientX - r.left;
      // on a touch screen the bee flies just above the fingertip, where it can be seen
      bee.ty = e.clientY - r.top - (e.pointerType === "touch" ? 44 * u : 0);
    };
    const onKey = (e: KeyboardEvent) => {
      if (paused) return;
      // the arrows stay the game's until the harvest: a key still held when time runs out must not scroll the page
      if (finale) {
        if (ARROWS.includes(e.key)) e.preventDefault();
        return;
      }
      if (e.key === "Escape" && e.type === "keydown") return pause();
      if (!ARROWS.includes(e.key)) return;
      e.preventDefault();
      if (e.type === "keydown") keys.add(e.key);
      else keys.delete(e.key);
    };
    const pause = () => {
      if (paused || finale) return;
      paused = true;
      keys.clear();
      cancelAnimationFrame(raf);
      setPhase("resting");
      requestAnimationFrame(() => waiting.current?.focus({ preventScroll: true }));
    };
    const resume = () => {
      if (!paused) return;
      paused = false;
      last = performance.now();
      setPhase("flying");
      canvas.focus({ preventScroll: true });
      raf = requestAnimationFrame(frame);
    };
    const onHide = () => document.hidden && pause();
    flight.current = { pause, resume };
    canvas.addEventListener("pointermove", steer);
    canvas.addEventListener("pointerdown", steer);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    document.addEventListener("visibilitychange", onHide);
    canvas.focus({ preventScroll: true });

    const spawnBud = () => {
      // never right under the bee, never on top of another bud
      for (let tries = 0; tries < 14; tries++) {
        const x = 26 * u + Math.random() * (W - 52 * u);
        const y = 34 * u + Math.random() * (H - 80 * u);
        if (Math.hypot(x - bee.x, y - bee.y) < 80 * u) continue;
        if (buds.some((b) => Math.hypot(b.x - x, b.y - y) < 46 * u)) continue;
        buds.push({ x, y, age: 0, open: 0, kind: Math.floor(Math.random() * BLOOMS.length) });
        return;
      }
    };
    const spawnFly = () => {
      // in from an edge
      const edge = Math.floor(Math.random() * 4);
      const x = edge === 0 ? -20 : edge === 1 ? W + 20 : Math.random() * W;
      const y = edge === 2 ? -20 : edge === 3 ? H + 20 : Math.random() * H;
      flies.push({ x, y, a: Math.atan2(bee.y - y, bee.x - x), speed: 0, phase: Math.random() * 10, rest: 0 });
    };
    const burst = (x: number, y: number, colors: string[], n: number, speed: number) => {
      if (on.current.calm) return;
      for (let s = 0; s < n; s++) {
        const a = Math.random() * Math.PI * 2;
        const v = speed * (0.4 + Math.random() * 0.8);
        puffs.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20 * u, life: 0.9, color: colors[s % colors.length], r: (2 + Math.random() * 2) * u });
      }
    };
    const shout = (words: string) => {
      setCheer(words);
      timers.push(window.setTimeout(() => setCheer((c) => (c === words ? "" : c)), 1300));
    };

    const end = () => {
      finale = 0.0001;
      keys.clear();
      setPhase("done");
      setLeft(0);
      const flowers = `${count} flower${count === 1 ? "" : "s"} opened.`;
      const line = count >= BEE_TWO ? `${flowers} The whole meadow is humming.` : count >= BEE_ONE ? `${flowers} A busy, brave bee.` : `${flowers} Not enough for a seed this time: ${BEE_ONE} earn one.`;
      setNews(`Time. ${flowers}`);
      // saved now, so closing the page during the finale loses nothing
      on.current.onResult(beeSeeds(count), line);
      for (const f of flies) f.a = Math.atan2(f.y - H / 2, f.x - W / 2);
      garden.forEach((g) => burst(g.x, g.y, ["#ffe680", "#ffc2d6"], 3, 60 * u));
      timers.push(window.setTimeout(() => on.current.onDone(), FINALE * 1000));
    };

    const frame = (now: number) => {
      // a slow frame never skips ahead: the clock counts the time the bee could fly
      const dt = Math.min(50, now - last) / 1000;
      last = now;
      if (grace > 0) grace = count ? 0 : grace - dt;
      else if (!finale) t += dt;
      if (finale) finale += dt;
      const remaining = Math.max(0, FLIGHT_SECONDS - t);
      if (!finale && Math.ceil(remaining) !== shownLeft) {
        setLeft((shownLeft = Math.ceil(remaining)));
        if (shownLeft === 10 && !warned) {
          warned = true;
          setNews("Ten seconds left.");
        }
      }

      if (!finale && grace <= 0) {
        // the meadow keeps budding, faster as the clock runs
        if (t > nextBud) {
          if (buds.filter((b) => !b.open).length < 5) spawnBud();
          nextBud += 0.64 - Math.min(0.26, t * 0.009);
        }
        // one hunter at first, and a second from 12 seconds
        if (flies.length < (t < 12 ? 1 : 2)) spawnFly();
      }

      // the bee: follows the finger or the arrow keys, at a steady top speed
      const ks = 300 * u * dt;
      if (keys.has("ArrowLeft")) bee.tx -= ks;
      if (keys.has("ArrowRight")) bee.tx += ks;
      if (keys.has("ArrowUp")) bee.ty -= ks;
      if (keys.has("ArrowDown")) bee.ty += ks;
      bee.tx = Math.max(14 * u, Math.min(W - 14 * u, bee.tx));
      bee.ty = Math.max(14 * u, Math.min(H - 14 * u, bee.ty));
      if (bee.alive) {
        const dx = bee.tx - bee.x;
        const dy = bee.ty - bee.y;
        const d = Math.hypot(dx, dy);
        // fast enough to dodge, slow enough that the dragonflies matter
        const step = Math.min(d, 360 * u * dt);
        if (d > 0.5) {
          bee.x += (dx / d) * step;
          bee.y += (dy / d) * step;
        }
        if (Math.abs(dx) > 2) bee.face = dx > 0 ? 1 : -1;
        bee.shield = Math.max(0, bee.shield - dt);
      } else {
        bee.back -= dt;
        if (bee.back <= 0) {
          // pops back where the finger is
          bee.alive = true;
          bee.x = bee.tx;
          bee.y = bee.ty;
          bee.shield = SHIELD;
          // after time is called, the count is the last word
          if (!finale) setNews("A new bee is flying.");
          burst(bee.x, bee.y, ["#ffe680", "#ffffff"], 12, 90 * u);
        }
      }

      // the hunt: each dragonfly turns toward the bee a little slower than the bee can dodge
      for (const f of flies) {
        const top = (125 + Math.min(55, t * 2.5)) * u;
        f.rest = Math.max(0, f.rest - dt);
        f.speed = Math.min(finale ? 420 * u : top, f.speed + (finale ? 500 : 200) * u * dt);
        if (!finale) {
          // it wanders while the bee is gone, or while it digests
          const want = bee.alive && f.rest === 0 ? Math.atan2(bee.y - f.y, bee.x - f.x) : f.a + Math.sin(now / 600 + f.phase) * 0.8;
          let turn = want - f.a;
          while (turn > Math.PI) turn -= Math.PI * 2;
          while (turn < -Math.PI) turn += Math.PI * 2;
          f.a += Math.max(-2.4 * dt, Math.min(2.4 * dt, turn));
        }
        f.x += Math.cos(f.a) * f.speed * dt;
        f.y += Math.sin(f.a) * f.speed * dt;
        if (finale) continue;
        // the meadow's edge turns them back
        if (f.x < -30 || f.x > W + 30 || f.y < -30 || f.y > H + 30) f.a = Math.atan2(H / 2 - f.y, W / 2 - f.x);
        if (bee.alive && bee.shield === 0 && Math.hypot(f.x - bee.x, f.y - bee.y) < 17 * u) {
          bee.alive = false;
          caughtCount++;
          bee.back = caughtCount >= 3 ? RESPAWN_KIND : RESPAWN;
          setCaught(caughtCount);
          setNews("Caught by a dragonfly. A new bee is coming.");
          burst(bee.x, bee.y, ["#ffd23f", "#2b2b2b", "#ffffff"], 16, 120 * u);
          f.rest = bee.back + SHIELD + 1.5; // a dragonfly that has eaten wanders off to rest
        }
      }

      // pollinate
      if (bee.alive && !finale) {
        for (const b of buds) {
          if (b.open || Math.hypot(b.x - bee.x, b.y - bee.y) >= 24 * u) continue;
          b.open = 0.0001;
          count++;
          setOpened(count);
          garden.push({ x: b.x, y: b.y, kind: b.kind });
          if (count === 1) setHint(false);
          burst(b.x, b.y, ["#ffe680", "#ffc2d6", "#ffffff"], 10, 80 * u);
          if (count === BEE_ONE || count === BEE_TWO) {
            const seeds = count === BEE_ONE ? "One seed" : "Two seeds";
            shout(seeds);
            setNews(`${count} flowers. ${seeds} earned.`);
            burst(bee.x, bee.y, ["#e8b04a", "#b07a3c", "#fff1c2"], 26, 150 * u);
          }
        }
      }
      for (let i = buds.length - 1; i >= 0; i--) {
        const b = buds[i];
        if (b.open) b.open += dt;
        else if (grace <= 0) b.age += dt;
        if (b.age > BUD_LIFE || b.open > BLOOM_LIFE || (finale && b.open)) buds.splice(i, 1);
      }
      if (grace <= 0 && t < 0.1) setHint(false);

      // draw: the meadow itself is the canvas's own background
      ctx.clearRect(0, 0, W, H);
      if (finale) {
        // every flower opened today, all at once
        garden.forEach((g, i) => {
          const open = on.current.calm ? 1 : Math.max(0, Math.min(1, (finale - (i / garden.length) * 0.7) / 0.45));
          if (open) drawBloom(ctx, g.x, g.y, 21 * u, g.kind, open);
        });
      }
      for (const b of buds) {
        if (b.open) {
          ctx.globalAlpha = 1 - Math.max(0, (b.open - 1.8) / 0.7);
          drawBloom(ctx, b.x, b.y, 20 * u, b.kind, Math.min(1, b.open / 0.3));
          ctx.globalAlpha = 1;
        } else {
          if (grace > 0) {
            ctx.beginPath();
            ctx.strokeStyle = "#7a5230";
            ctx.lineWidth = 2 * u;
            ctx.setLineDash([5 * u, 5 * u]);
            ctx.arc(b.x, b.y + 2 * u, (24 + Math.sin(now / 220) * 3) * u, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
          }
          drawBud(ctx, b.x, b.y, 1.1 * u, b.age / BUD_LIFE, 1 + Math.sin(now / 180 + b.x) * 0.06);
        }
      }
      for (let i = puffs.length - 1; i >= 0; i--) {
        const s = puffs[i];
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vy += 60 * u * dt;
        s.life -= dt;
        if (s.life <= 0) {
          puffs.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = Math.min(1, s.life * 1.4);
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (bee.alive) {
        const bob = on.current.calm ? 0 : Math.sin(now / 90) * 2 * u;
        if (bee.shield > 0 && !finale) {
          ctx.beginPath();
          ctx.fillStyle = "rgba(255, 246, 200, .55)";
          ctx.strokeStyle = `rgba(200, 138, 43, ${0.55 + 0.35 * Math.sin(now / 80)})`;
          ctx.lineWidth = 2.2 * u;
          ctx.arc(bee.x, bee.y + bob, 24 * u, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        drawBee(ctx, bee.x, bee.y + bob, 40 * u, bee.face, 0.72 + Math.abs(Math.sin(now / 34)) * 0.36);
      }
      for (const f of flies) drawDragonfly(ctx, f, u * 1.6, now);

      // the meadow pales while the bee is gone; the count back to a new one is a note over it
      const away = bee.alive || finale ? 0 : Math.ceil(bee.back);
      if (away) {
        ctx.fillStyle = "rgba(248, 242, 227, .5)";
        ctx.fillRect(0, 0, W, H);
      }
      if (away !== shownGone) setGone((shownGone = away));

      if (remaining <= 0 && !finale) end();
      if (finale > FINALE) return;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      flight.current = null;
      cancelAnimationFrame(raf);
      timers.forEach((x) => window.clearTimeout(x));
      watch.disconnect();
      canvas.removeEventListener("pointermove", steer);
      canvas.removeEventListener("pointerdown", steer);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [flying]);

  const takeOff = () => {
    field.current?.scrollIntoView({ behavior: "instant", block: "start" });
    setNews("Flying.");
    setPhase("flying");
  };
  const seeds = beeSeeds(opened);

  return (
    <section className="ex-card gf-card gf-bees" aria-labelledby="gf-bees-title">
      <p className="jr-eyebrow gf-eyebrow">Arcade · Pollinator Flight</p>
      <h2 ref={title} {...stepTitle} id="gf-bees-title" className="gf-elven gf-h2">
        Wake the <span className="gf-accent">meadow</span>
      </h2>
      <p className="gf-say">
        Steer the bee with your finger, your mouse or the arrow keys, and touch the pink buds to open them. {BEE_ONE} flowers earn a seed, {BEE_TWO} earn two. If a dragonfly catches your bee, a new one comes in a few seconds.
      </p>
      <div ref={field} className="gf-field">
        <div className="gf-score">
          <span className="gf-score-n">
            <strong>{opened}</strong> opened
          </span>
          <span className="gf-seeds" role="img" aria-label={`${seeds} of 2 seeds earned`}>
            <span className={`gf-seed${seeds > 0 ? " is-won is-new" : ""}`} />
            <span className={`gf-seed${seeds > 1 ? " is-won is-new" : ""}`} />
          </span>
          <span className="gf-score-t">{phase === "done" ? "Time" : `${left}s`}</span>
          {phase === "flying" && (
            <button type="button" className="gf-rest" onClick={() => flight.current?.pause()}>
              Rest
            </button>
          )}
        </div>
        <div className="gf-meadow">
          <canvas
            ref={canvasRef}
            tabIndex={flying ? 0 : -1}
            role="application"
            className={`gf-canvas${phase === "flying" ? " is-flying" : ""}`}
            aria-label="The meadow, a moving picture. The arrow keys steer the bee, and Escape lets it rest. The buds have to be seen to be found."
          />
          {phase === "flying" && hint && <p className="gf-note is-hint">Fly to the pink bud</p>}
          {phase === "flying" && gone > 0 && (
            <p className="gf-note is-gone" aria-hidden="true">
              <strong className="gf-elven">{gone}</strong>
              A dragonfly got you.
              <br />A new bee is coming.
            </p>
          )}
          {cheer && (
            <p key={cheer} className="gf-note is-cheer" aria-hidden="true">
              {cheer}
            </p>
          )}
          {phase === "done" && (
            <p className="gf-final">
              <strong className="gf-elven">{opened}</strong>
              <span>flower{opened === 1 ? "" : "s"} opened{caught ? `, caught ${["", "once", "twice"][caught] ?? `${caught} times`}` : ", never caught"}</span>
            </p>
          )}
          {(phase === "ready" || phase === "resting") && (
            <div className="gf-cover">
              <svg viewBox="0 0 64 56" width="96" height="84" aria-hidden="true">
                <BeeMark x={32} y={30} k={1.25} />
              </svg>
              {phase === "ready" ? (
                <button type="button" className="mpe-btn mpe-btn-gold" onClick={takeOff}>
                  Take flight
                </button>
              ) : (
                <>
                  <p>Your bee is resting, and so is the clock.</p>
                  <button ref={waiting} type="button" className="mpe-btn mpe-btn-gold" onClick={() => flight.current?.resume()}>
                    Fly on
                  </button>
                </>
              )}
            </div>
          )}
        </div>
        <p role="status" className="sr-only">
          {news}
        </p>
      </div>
    </section>
  );
}
