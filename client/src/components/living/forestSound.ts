/*
 * The forest's sound: opt in, and it grows with you. Every layer of the food
 * forest you've planted adds one voice, so a bare trail is a breath of wind and
 * all nine layers is a living forest, and each planting plucks its layer's note.
 * Everything is synthesized here, nothing to download. Quiet by design, and it
 * hushes while the tab is hidden and on pages with no switch to turn it off.
 */

type Voice = { stop: () => void };

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let on = false;
const voices = new Map<number, Voice>(); // layer number (1 to 9) to its voice
let wind: Voice | null = null;
let wanted = new Set<number>();

const PENTA = [261.63, 293.66, 329.63, 392, 440, 523.25, 587.33, 659.25];

function audio() {
  if (!ctx) {
    ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0;
    // nine voices at once stay as gentle as one
    const press = ctx.createDynamicsCompressor();
    press.threshold.value = -16;
    press.ratio.value = 3;
    master.connect(press).connect(ctx.destination);
    document.addEventListener("visibilitychange", () => {
      if (!ctx) return;
      if (document.hidden) void ctx.suspend();
      else if (on) void ctx.resume();
    });
  }
  return { ac: ctx, out: master! };
}

/* eight seconds, so the loop is too long to hear */
function noiseBuffer(ac: AudioContext) {
  const b = ac.createBuffer(1, ac.sampleRate * 8, ac.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

/* a door of its own for each voice: the breathing swings a voice's gain around, so what fades a voice out comes after it */
function fader(ac: AudioContext, out: AudioNode) {
  const door = ac.createGain();
  door.gain.value = 1;
  door.connect(out);
  return {
    in: door,
    fade: () => {
      door.gain.setValueAtTime(1, ac.currentTime);
      door.gain.linearRampToValueAtTime(0, ac.currentTime + 1.5);
    },
  };
}

/* a held, slowly breathing tone. `bright` = quiet tones above it, for a phone's speaker, which can't play the low ones */
function pad(freqs: number[], gain: number, type: OscillatorType = "sine", bright: number[] = []): Voice {
  const { ac, out } = audio();
  const g = ac.createGain();
  g.gain.value = 0;
  g.gain.linearRampToValueAtTime(gain, ac.currentTime + 3);
  const way = fader(ac, out);
  const lfo = ac.createOscillator();
  const depth = ac.createGain();
  lfo.frequency.value = 0.07 + Math.random() * 0.05;
  depth.gain.value = gain * 0.5;
  lfo.connect(depth).connect(g.gain);
  const oscs = freqs.map((f) => {
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = Math.random() * 8 - 4;
    o.connect(g);
    o.start();
    return o;
  });
  bright.forEach((f) => {
    const o = ac.createOscillator();
    const soft = ac.createGain();
    o.type = type;
    o.frequency.value = f;
    soft.gain.value = 0.25;
    o.connect(soft).connect(g);
    o.start();
    oscs.push(o);
  });
  lfo.start();
  g.connect(way.in);
  return {
    stop: () => {
      way.fade();
      window.setTimeout(() => [...oscs, lfo].forEach((o) => o.stop()), 1700);
    },
  };
}

/* filtered noise: wind, water, rustle */
function hiss(freq: number, q: number, gain: number, type: BiquadFilterType = "bandpass"): Voice {
  const { ac, out } = audio();
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer(ac);
  src.loop = true;
  const f = ac.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ac.createGain();
  g.gain.value = 0;
  g.gain.linearRampToValueAtTime(gain, ac.currentTime + 3);
  // slow gusts
  const way = fader(ac, out);
  const lfo = ac.createOscillator();
  const depth = ac.createGain();
  lfo.frequency.value = 0.05 + Math.random() * 0.06;
  depth.gain.value = gain * 0.6;
  lfo.connect(depth).connect(g.gain);
  src.connect(f).connect(g).connect(way.in);
  src.start();
  lfo.start();
  return {
    stop: () => {
      way.fade();
      window.setTimeout(() => {
        src.stop();
        lfo.stop();
      }, 1700);
    },
  };
}

/* little sounds now and then: birds, chimes, crickets, drips */
function sprinkle(every: [number, number], play: (ac: AudioContext, out: AudioNode, t: number) => void): Voice {
  let timer = 0;
  let live = true;
  const next = (first = false) => {
    if (!live) return;
    timer = window.setTimeout(() => {
      if (!live) return;
      const { ac, out } = audio();
      if (ac.state === "running") play(ac, out, ac.currentTime);
      next();
    }, first ? 300 + Math.random() * 600 : every[0] + Math.random() * (every[1] - every[0]));
  };
  next(true);
  return {
    stop: () => {
      live = false;
      clearTimeout(timer);
    },
  };
}

function blip(ac: AudioContext, out: AudioNode, t: number, f0: number, f1: number, dur: number, gain: number, type: OscillatorType = "sine") {
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + Math.min(0.02, dur / 4));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.05);
}

const LAYER_VOICES: Record<number, () => Voice> = {
  // canopy: a deep, slow chord
  1: () => pad([98, 146.83], 0.022, "sine", [392, 587.33]),
  // sub-canopy: a warmer chord above it
  2: () => pad([196, 293.66], 0.018, "triangle"),
  // shrub: birds
  3: () =>
    sprinkle([1800, 5200], (ac, out, t) => {
      const base = 2200 + Math.random() * 1600;
      const n = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) blip(ac, out, t + i * 0.13, base, base * (1.2 + Math.random() * 0.3), 0.09, 0.09);
    }),
  // herbaceous: leaves rustling
  4: () => hiss(3200, 0.7, 0.045),
  // groundcover: crickets
  5: () =>
    sprinkle([700, 1600], (ac, out, t) => {
      for (let i = 0; i < 3; i++) blip(ac, out, t + i * 0.06, 4600, 4500, 0.035, 0.03, "triangle");
    }),
  // root: a low hum in the earth
  6: () => pad([55], 0.02, "triangle", [110, 220]),
  // climber: wind chimes
  7: () =>
    sprinkle([2600, 6400], (ac, out, t) => {
      const f = PENTA[Math.floor(Math.random() * PENTA.length)] * 2;
      blip(ac, out, t, f, f * 0.999, 2.2, 0.06);
    }),
  // fungal: soft bubbling in the soil
  8: () =>
    sprinkle([900, 2400], (ac, out, t) => {
      const f = 300 + Math.random() * 500;
      blip(ac, out, t, f, f * 1.8, 0.06, 0.07);
    }),
  // wetland: water
  9: () => hiss(900, 0.4, 0.09, "lowpass"),
};

function sync() {
  if (!on) return;
  wanted.forEach((layer) => {
    if (!voices.has(layer) && LAYER_VOICES[layer]) voices.set(layer, LAYER_VOICES[layer]());
  });
  Array.from(voices.keys()).forEach((layer) => {
    if (wanted.has(layer)) return;
    voices.get(layer)!.stop();
    voices.delete(layer);
  });
}

/* which layers are planted right now (1 to 9) */
export function setForestLayers(layers: Iterable<number>) {
  wanted = new Set(layers);
  sync();
}

export function forestSoundOn() {
  return on;
}

/*
 * The switch lives in the field guide, so the sound lives as long as one is on
 * the page: it carries over from garden to garden, and stops a moment after the
 * last guide is gone (the next page's guide needs that moment to arrive).
 */
let guides = 0;
export function keepForestSound() {
  guides++;
  return () => {
    guides--;
    setTimeout(() => {
      if (!guides && on) setForestSound(false);
    }, 400);
  };
}

/** a network growing: five notes over the 2.6 s it takes, each fungus its own way */
export function netNotes(kind: string) {
  if (!on || !ctx || !master || ctx.state !== "running") return;
  const at = ctx.currentTime;
  const five = PENTA.slice(0, 5);
  const tune = kind === "cords" ? five.map((f) => f / 2).reverse() : kind === "foxfire" ? PENTA.slice(3) : five;
  tune.forEach((f, i) => blip(ctx!, master!, at + i * 0.55, f, f * 1.001, 0.9, 0.04));
}

/** one soft pluck for a planting: the canopy lowest, each layer a step higher, the wetland low again */
export function plantNote(layer: number) {
  if (!on || !ctx || !master || ctx.state !== "running") return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  const soft = ctx.createBiquadFilter();
  const g = ctx.createGain();
  o.type = "triangle";
  o.frequency.value = layer === 9 ? PENTA[0] / 2 : PENTA[(layer - 1) % PENTA.length];
  soft.type = "lowpass";
  soft.frequency.value = 1800;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.05, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
  o.connect(soft).connect(g).connect(master);
  o.start(t);
  o.stop(t + 1);
}

/** whether this browser can make the forest's sound at all */
export const canForestSound = () =>
  typeof window !== "undefined" && !!(window.AudioContext || (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext);

export function setForestSound(next: boolean) {
  try {
    const { ac, out } = audio();
    on = next;
    const t = ac.currentTime;
    out.gain.cancelScheduledValues(t);
    out.gain.setValueAtTime(out.gain.value, t);
    if (on) {
      void ac.resume();
      out.gain.linearRampToValueAtTime(1, t + 1.2);
      wind = wind ?? hiss(700, 0.5, 0.08, "lowpass"); // a breath of wind, even on a bare trail
      sync();
    } else {
      out.gain.linearRampToValueAtTime(0, t + 0.8);
      window.setTimeout(() => {
        if (on) return;
        voices.forEach((v) => v.stop());
        voices.clear();
        wind?.stop();
        wind = null;
      }, 900);
    }
  } catch {
    on = false; // no sound is fine
  }
}
