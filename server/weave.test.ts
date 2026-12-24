/*
 * "The game that remembers" on /games (client/src/components/games/weave.ts):
 * thousands of games played at random, each line of its story held against
 * the board it was written from, and the two endings it exists to compare.
 */

import { describe, expect, it } from "vitest";
import { ALL, INTRO, PRACTICES, alive, fresh, nextTick, play, type Move, type State } from "../client/src/components/games/weave";

const lostIn = (s: State) => PRACTICES.filter((p) => !alive(s).has(p.id)).map((p) => p.label.toLowerCase());
const here = (s: State) => s.players.filter((p) => p.present);
const run = (s: State, ...moves: Move[]) => moves.reduce(play, s);
const settle = (s: State) => {
  for (let i = 0; i < 40 && nextTick(s); i++) s = play(s, { do: "tick" });
  return s;
};
const out = (id: string): Move => ({ do: "toggle", id });

/** a small random number maker, so a game that fails can be played again */
function dice(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

/** what a line claims, and what must then be so on the board */
const CLAIMS: Array<[RegExp, (s: State, was: State) => boolean]> = [
  [/obody left remembers/, (s) => lostIn(s).length > 0 && here(s).length > 0],
  [/The game stalls/, (s) => lostIn(s).length >= 2],
  [/The game wobbles/, (s) => lostIn(s).length === 1],
  [/Still, nobody here remembers/, (s) => lostIn(s).length > 0 && here(s).length > 0],
  [/Ana or Kai would/, (s) => lostIn(s).join() === "water and soil"],
  [/Nothing is lost|continues without me|keeps playing/, (s) => lostIn(s).length === 0 && here(s).length > 0],
  [/without me|I step away|step away\.|[Tt]his time/, (s) => !here(s).some((p) => p.isRye)],
  [/[Ss]end me (?:away|on)|^I'm back|^I open|I'm too stretched/, (s) => here(s).some((p) => p.isRye)],
  [/Every practice is in the codex|codex holds|codex remembers|straight from the codex/, (s) => s.mode === "woven" && s.codex.length === ALL],
  [/as it fills/, (s) => s.mode === "woven" && s.codex.length < ALL],
  [/Everyone has gone home/, (s) => here(s).length === 0],
  [/The village wakes up/, (s, was) => s.mode === "woven" && here(was).length === 0 && here(s).length === 1],
  [/an empty table/, (s) => s.mode === "heads" && here(s).length === 1],
  [/the village can move again/, (s, was) => lostIn(s).length === 0 && lostIn(was).length > 0],
  [/so (?:is|are) /, (s, was) => lostIn(s).length < lostIn(was).length],
  [/The table is full/, (s) => s.players.length === 7],
];

describe("the game that remembers", () => {
  it("never says what isn't so, over thousands of moves", () => {
    for (let game = 1; game <= 400; game++) {
      const roll = dice(game);
      const pick = <T>(from: T[]) => from[Math.floor(roll() * from.length)];
      let s = fresh("heads");
      const told: string[] = [];
      for (let i = 0; i < 45; i++) {
        const r = roll();
        const move: Move =
          r < 0.5 ? out(pick(s.players).id) : r < 0.6 ? { do: "invite" } : r < 0.68 ? { do: "mode", mode: pick(["heads", "woven"] as const) } : r < 0.7 ? { do: "reset" } : { do: "tick" };
        const was = s;
        s = play(s, move);
        // pressing the way you already play changes nothing, and time may pass without a word
        if (s === was || (s.story === was.story && move.do === "tick")) continue;
        told.push(s.story);
        const where = `game ${game}, ${JSON.stringify(move)}: "${s.story}" with ${here(s).map((p) => p.name).join(" ") || "nobody"}, ${s.mode}, codex ${s.codex.length}, lost ${lostIn(s).join(" + ") || "nothing"}`;
        for (const [line, so] of CLAIMS) if (line.test(s.story)) expect(so(s, was), where).toBe(true);
        // one line fits the room the page keeps for it
        expect(s.story.length, where).toBeLessThanOrEqual(INTRO.woven.length);
        expect(s.story, where).not.toMatch(/undefined|NaN|\s{2}|\.\.|,,/);
        // a woven village never loses anything, however quickly people leave
        if (s.mode === "woven" && here(s).length < s.players.length) expect(lostIn(s), where).toEqual([]);
      }
      expect(told.length).toBeGreaterThan(10);
    }
  });

  it("shows the two endings, whichever is played first", () => {
    const heads = run(fresh("heads"), out("rye"));
    expect(heads.left).toEqual({ heads: 4 });
    expect(heads.story).toBe("I step away. Nobody left remembers how we decide or the treasury. The game stalls.");
    const both = run(heads, { do: "mode", mode: "woven" }, out("rye"));
    expect(both.left).toEqual({ heads: 4, woven: ALL });
    expect(both.story).toMatch(/^Same season, same sabbatical\. The codex holds everything I knew/);

    const woven = run(settle(fresh("woven")), out("rye"));
    expect(woven.left).toEqual({ woven: ALL });
    expect(run(woven, { do: "mode", mode: "heads" }, out("rye")).story).toMatch(/^Same season, same sabbatical\. This time nobody left remembers how we decide or the treasury/);
    expect(run(woven, { do: "reset" })).toEqual(fresh("heads"));
  });

  it("empties the table: nothing is left in people's heads, and the codex keeps all of it", () => {
    const everyone = ["ana", "kai", "mira", "leo", "rye"].map(out);
    const heads = run(fresh("heads"), ...everyone);
    expect(alive(heads).size).toBe(0);
    expect(heads.left.heads).toBe(0);
    const woven = run(fresh("woven"), ...everyone);
    expect(alive(woven).size).toBe(ALL);
    expect(run(woven, out("mira")).story).toBe("Mira opens the codex and starts to play. The village wakes up.");
  });

  it("gives people time to read, and says what a newcomer learned once", () => {
    let s = fresh("woven");
    for (let i = 0; i < ALL; i++) s = play(s, { do: "tick" });
    expect(s.codex).toHaveLength(ALL);
    expect(s.story).toBe(INTRO.woven);
    expect(nextTick(s)?.after).toBeGreaterThan(2000);
    expect(settle(s).story).toMatch(/^Every practice is in the codex/);

    s = play(fresh("heads"), { do: "invite" });
    expect(nextTick(s)?.after).toBeGreaterThan(4000);
    s = play(s, { do: "tick" });
    expect(s.story).toBe("Nia learned water and soil from Ana, and the quest board from Kai.");
    expect(nextTick(s)).toBeNull();
    // what they learn never wipes out what happened after they sat down
    s = run(fresh("heads"), { do: "invite" }, out("rye"));
    const stalled = s.story;
    s = settle(s);
    expect(s.players.find((p) => p.id === "nia")?.knows).toHaveLength(2);
    expect(s.story).toBe(stalled);
  });
});
