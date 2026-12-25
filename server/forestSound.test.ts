import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LAYERS, PLANTS, SHIPS } from "../client/src/components/living/forest";

/* just enough of an audio context for the switch to turn on: every node takes any call */
const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {} });
const made: string[] = [];
const node = (kind: string) => {
  made.push(kind);
  const n = { gain: param(), frequency: param(), detune: param(), Q: param(), type: "", loop: false, buffer: null, start() {}, stop() {}, connect: (to: unknown) => to };
  return n;
};
class FakeAudio {
  currentTime = 0;
  sampleRate = 8;
  state = "running";
  destination = {};
  createDynamicsCompressor = () => ({ ...node("press"), threshold: param(), ratio: param() });
  createGain = () => node("gain");
  createOscillator = () => node("osc");
  createBiquadFilter = () => node("filter");
  createBufferSource = () => node("source");
  createBuffer = () => ({ getChannelData: () => new Float32Array(16) });
  resume = async () => {};
  suspend = async () => {};
}

describe("the forest's sound", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetModules();
    vi.stubGlobal("window", { AudioContext: FakeAudio, setTimeout: globalThis.setTimeout });
    vi.stubGlobal("document", { addEventListener() {}, hidden: false });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("carries over to the next garden, and stops where no page holds its switch", async () => {
    const s = await import("../client/src/components/living/forestSound");
    const leave = s.keepForestSound();
    s.setForestSound(true);
    expect(s.forestSoundOn()).toBe(true);
    // one painted page to the next: the new guide arrives within the moment
    leave();
    vi.advanceTimersByTime(200);
    const leaveNext = s.keepForestSound();
    vi.advanceTimersByTime(1000);
    expect(s.forestSoundOn()).toBe(true);
    // and then a page with no guide
    leaveNext();
    vi.advanceTimersByTime(500);
    expect(s.forestSoundOn()).toBe(false);
  });

  it("plucks a note for a planting only while it is on", async () => {
    const s = await import("../client/src/components/living/forestSound");
    made.length = 0;
    s.plantNote(1);
    expect(made).toEqual([]);
    s.setForestSound(true);
    made.length = 0;
    LAYERS.forEach((_, i) => s.plantNote(i + 1));
    expect(made.filter((k) => k === "osc")).toHaveLength(LAYERS.length);
  });
});

describe("the field guide's plates", () => {
  it("fit their names: no hidden hyphens to break a word on", () => {
    for (const p of [...PLANTS, ...SHIPS]) expect(p.name).not.toMatch(/\u00ad/);
  });

  it("call every ship an airship", () => {
    for (const s of SHIPS) expect(`${s.name} ${s.note}`).not.toMatch(/zeppelin/i);
  });
});
