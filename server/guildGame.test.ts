/*
 * Guild Builder is played in two places: once inside a gift, for seeds (server/gift.test.ts has its puzzle), and on
 * /games as often as somebody likes. These look after the rounds on /games, what each place says, and that the page
 * stays light until somebody presses the button.
 */

import { existsSync, readFileSync, statSync } from "fs";
import path from "path";
import React, { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Router } from "wouter";
import GuildChapter from "../client/src/components/games/GuildChapter";
import GuildRound, { crownFile, pictures } from "../client/src/components/games/GuildRound";
import { dealRound, nextRound, readRound, takeUp, type Round } from "../client/src/components/games/guildRounds";
import { GUILD } from "../client/src/components/games/guildWords";
import GuildBuilder from "../client/src/components/gift/GuildBuilder";
import { GUILD_SPOTS, guildSeeds, LANDS, MAX_SCORE, missingLine, perfectLine, scoreGuild, scoreLine, suits, type Card } from "../client/src/components/gift/guildPuzzle";

// the markup of the components needs React in scope when a test draws it
(globalThis as { React?: unknown }).React = React;

const root = path.resolve(import.meta.dirname, "..");
const src = path.join(root, "client/src");
/** a repeatable random source, so a failing round can be found again */
const seeded = (n: number) => () => ((n = (n * 1103515245 + 12345) % 2147483648) / 2147483648);
const nothing = () => undefined;
/** a round as the page draws it, in plain words */
const drawn = (round: Round) => renderToStaticMarkup(h(Router, { ssrPath: "/games" }, h(GuildRound, { round, asked: null, onChange: nothing, onAnother: nothing, onFold: nothing })));
const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;|\u00a0/g, " ")
    .replace(/\s+/g, " ");
const ids = (cards: Card[]) => cards.map((c) => c.id);
const round = (land: number, seed: number, picked: string[] = [], planted = false): Round => ({ land, seed, picked, planted, seen: [land], turn: 1 });

describe("the rounds of Guild Builder on /games", () => {
  it("begins with the apple of the painting, then deals every other tree once before any comes again", () => {
    for (const n of [1, 5, 77]) {
      const rnd = seeded(n);
      const rounds: Round[] = [];
      for (let k = 0; k < LANDS.length * 3; k++) rounds.push(nextRound(rounds[k - 1], rnd));
      expect(LANDS[rounds[0].land].tree).toBe("apple");
      for (let k = 0; k < 3; k++) expect(new Set(rounds.slice(k * LANDS.length, (k + 1) * LANDS.length).map((r) => r.land)).size).toBe(LANDS.length);
      rounds.slice(1).forEach((r, k) => expect(r.land, "never the tree that was just on the board").not.toBe(rounds[k].land));
      expect(rounds.map((r) => r.turn)).toEqual(rounds.map((_, k) => k + 1));
      expect(rounds.every((r) => !r.picked.length && !r.planted)).toBe(true);
    }
  });

  it("deals the same hand again from the same round, and a perfect guild is hidden in every one", () => {
    LANDS.forEach((land, i) => {
      for (const seed of [3, 4_000_000_001, 99_991]) {
        const a = dealRound({ land: i, seed });
        dealRound({ land: (i + 1) % LANDS.length, seed: 1 }); // another one in between, so nothing is only remembered
        const b = dealRound({ land: i, seed });
        expect(ids(b.hand)).toEqual(ids(a.hand));
        expect(b).not.toBe(a);
        expect(a.land).toBe(land);
        const answer = a.hand.filter((c) => a.answer.includes(c.id));
        expect(answer).toHaveLength(GUILD_SPOTS);
        expect(scoreGuild(answer, land).score).toBe(MAX_SCORE);
      }
      expect(ids(dealRound({ land: i, seed: 3 }).hand)).not.toEqual(ids(dealRound({ land: i, seed: 4 }).hand));
    });
  });

  it("finds a round in the history as it was left", () => {
    const { hand } = dealRound({ land: 4, seed: 12 });
    const left: Round = { land: 4, seed: 12, picked: ids(hand.slice(2, 6)), planted: true, seen: [0, 7, 4], turn: 3 };
    expect(readRound(JSON.parse(JSON.stringify(left)))).toEqual(left);
    // planted with only three can't be: the fourth is asked for again
    expect(readRound({ ...left, picked: left.picked.slice(1) })).toEqual({ ...left, picked: left.picked.slice(1), planted: false });
    // a plant the library no longer deals was never chosen
    expect(readRound({ ...left, picked: ["a-plant-that-was", ...left.picked.slice(1)] })?.picked).toEqual(left.picked.slice(1));
  });

  it("shrugs at anything that is no round", () => {
    for (const kept of [undefined, null, {}, 7, "guild", [], { land: 99, seed: 1, picked: [] }, { land: -1, seed: 1, picked: [] }, { land: 1, seed: "x", picked: [] }, { land: 1, seed: 4 }]) expect(readRound(kept)).toBeNull();
    // an older or damaged list of trees is no reason to lose the round
    expect(readRound({ land: 1, seed: 4, picked: [], seen: [55, "x", 1, 3] })).toEqual({ land: 1, seed: 4, picked: [], planted: false, seen: [3, 1], turn: 1 });
  });
});

describe("what the button deals after a reload", () => {
  const { hand } = dealRound({ land: 4, seed: 12 });
  const left: Round = { land: 4, seed: 12, picked: ids(hand.slice(2, 5)), planted: false, seen: [0, 7, 4], turn: 3 };

  it("the round that was found again and couldn't open by itself, just as it was left", () => {
    expect(takeUp(JSON.parse(JSON.stringify(left)), null)).toEqual(left);
    // it goes before the one that was put away earlier in this visit
    expect(takeUp(left, round(2, 5))).toEqual(left);
  });

  it("another tree when that guild was already in the ground, and it still goes around all of them", () => {
    const next = takeUp({ ...left, picked: ids(hand.slice(2, 6)), planted: true }, null, seeded(9));
    expect([0, 7, 4]).not.toContain(next.land);
    expect(next).toMatchObject({ picked: [], planted: false, seen: [0, 7, 4, next.land], turn: 4 });
  });

  it("another tree when nothing was kept, and the apple of the painting the very first time", () => {
    for (const kept of [undefined, {}, "guild"]) {
      expect(LANDS[takeUp(kept).land].tree).toBe("apple");
      expect(takeUp(kept, round(0, 5)).land).not.toBe(0);
    }
  });
});

describe("what the two places say", () => {
  it("the gift plays for seeds, in the words it always had", () => {
    const said = words(renderToStaticMarkup(h(GuildBuilder, { onResult: nothing, onDone: nothing })));
    expect(said).toContain("Strategy · Guild Builder");
    expect(said).toMatch(/This [a-z ]+ stands on [A-Za-z]+ land, zone \d+ \. Choose four plants for its foot\./);
    expect(said).toContain("A job or a layer is a point. Five points earn one seed, and a perfect nine earns two. A few of these plants would harm the tree, and their cards won't say so.");
    expect(said).toContain("0 of 4 chosen. The cards claim 0 of 6 jobs and 0 of 3 layers.");
    // one tree and one try: nothing of the free game leaks in
    expect(said).not.toMatch(/another tree|this one again|Space of Love|Choose four more|put the game away/i);
    expect(existsSync(path.join(src, "styles/gift.css"))).toBe(true);
  });

  it("the lines a gift keeps for its harvest are what they were", () => {
    const deal = dealRound({ land: 0, seed: 21 });
    const answer = deal.hand.filter((c) => deal.answer.includes(c.id));
    const r = scoreGuild(answer, deal.land);
    expect(perfectLine(deal.tree)).toBe("A perfect guild: all six jobs, three layers, and every plant at home on the land. The apple will thrive for decades.");
    expect([guildSeeds(r.score), guildSeeds(5), guildSeeds(4)]).toEqual([2, 1, 0]);
    const none = scoreGuild(deal.hand.filter((c) => c.harm).slice(0, 2), deal.land);
    expect(missingLine(none)).toBe("Missing: feeds the soil, makes mulch, reaches deep, hides plants by scent, calls the pollinators, covers the ground.");
  });

  it("the game on /games never speaks of seeds to win, spins or a gift, whatever the tree and however it went", () => {
    for (let land = 0; land < LANDS.length; land++) {
      const { hand, answer } = dealRound({ land, seed: 40 + land });
      const perfect = hand.filter((c) => answer.includes(c.id));
      const poor = [...hand.filter((c) => c.harm).slice(0, 2), ...hand.filter((c) => !c.harm && !suits(c, LANDS[land])).slice(0, 2)];
      for (const html of [drawn(round(land, 40 + land)), drawn(round(land, 40 + land, ids(perfect), true)), drawn(round(land, 40 + land, ids(poor), true))]) expect(words(html)).not.toMatch(/\bseeds?\b|\bspins?\b|\bwheel\b|\bgifts?\b|\bharvest\b/i);
    }
  });

  it("says what comes next on its one button, and has it in its place from the start", () => {
    const { hand } = dealRound({ land: 0, seed: 9 });
    const button = (n: number) => drawn(round(0, 9, ids(hand.slice(0, n)))).match(/<button[^>]*gg-go[^>]*>[^<]*/)![0];
    expect([0, 1, 2, 3, 4].map((n) => button(n).replace(/<[^>]*>/, ""))).toEqual(["Choose four", "Choose three more", "Choose two more", "Choose one more", "Plant the guild"]);
    expect(button(3)).toContain('aria-disabled="true"');
    expect(button(4)).not.toContain("aria-disabled");
  });

  it("after a round it says how the guild did, offers another tree, and shows one way on to Space of Love", () => {
    const deal = dealRound({ land: 0, seed: 21 });
    const answer = deal.hand.filter((c) => deal.answer.includes(c.id));
    const best = drawn(round(0, 21, ids(answer), true));
    expect(words(best)).toContain(perfectLine(deal.tree));
    expect(words(best)).toContain("Deal me another tree");
    expect(words(best)).not.toMatch(/Try this one again|See a guild that thrives here/); // there is nothing left to do better
    expect([...best.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1])).toEqual(["/space"]);
    const points = (html: string) => (html.match(/<i class="is-on"/g) ?? []).length;
    expect(points(best)).toBe(MAX_SCORE);

    const walnut = deal.hand.find((c) => c.id === "black-walnut")!;
    const near = [...answer.slice(0, 3), walnut];
    const r = scoreGuild(near, deal.land);
    const html = drawn(round(0, 21, ids(near), true));
    expect(points(html)).toBe(r.score);
    const said = words(html);
    expect(said).toContain(`${scoreLine(r)} ${missingLine(r)}`.replace(/\u00a0/g, " "));
    expect(said).toMatch(/Deal me another tree.*Try this one again.*See a guild that thrives here/);
  });

  it("doesn't call every plant at home when one of the four has died, though nine points can be had that way", () => {
    let seen = 0;
    for (let land = 0; land < LANDS.length; land++)
      for (let seed = 1; seed <= 12; seed++) {
        const deal = dealRound({ land, seed });
        const living = deal.hand.filter((c) => !c.harm && suits(c, deal.land));
        const dying = deal.hand.find((c) => !c.harm && !suits(c, deal.land));
        for (const three of [living.slice(0, 3), ...living.map((_, i) => [living[i], living[(i + 1) % living.length], living[(i + 3) % living.length]])]) {
          if (!dying || new Set(three).size < 3) continue;
          if (scoreGuild([...three, dying], deal.land).score < MAX_SCORE) continue;
          seen++;
          const said = words(drawn(round(land, seed, ids([...three, dying]), true)));
          expect(said).toContain("9 of 9 points.");
          expect(said).not.toContain("every plant at home");
          expect(said).not.toContain("Missing:");
        }
      }
    expect(seen, "such a guild turns up in these hands").toBeGreaterThan(0);
  });

  it("advises to trade the plant that failed before one that thrived", () => {
    let seen = 0;
    for (let land = 0; land < LANDS.length; land++)
      for (let seed = 1; seed <= 6; seed++) {
        const deal = dealRound({ land, seed });
        const answer = deal.hand.filter((c) => deal.answer.includes(c.id));
        const dying = deal.hand.find((c) => !c.harm && !suits(c, deal.land))!;
        // the one that dies stands last, where a search from the first would find it last
        const near = [...answer.slice(0, 3), dying];
        if (scoreGuild(near, deal.land).score >= MAX_SCORE) continue;
        seen++;
        expect(words(drawn(round(land, seed, ids(near), true)))).toContain(`trade ${dying.name.toLowerCase()} for `);
      }
    expect(seen).toBeGreaterThan(20);
  });
});

describe("the chapter on /games", () => {
  const html = renderToStaticMarkup(h(GuildChapter));

  it("stands quiet until it is pressed: its painting, its words and one button", () => {
    const said = words(html);
    for (const line of [GUILD.name, GUILD.line, GUILD.about, GUILD.start]) expect(said).toContain(line);
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toMatch(/<img[^>]*alt="An apple tree from above[^"]*"/);
    expect(html).not.toContain("gf-board");
  });

  it("leads into Space of Love, where the guilds are planted for real, and the title card knows the way to it", () => {
    const page = readFileSync(path.join(src, "pages/Games.tsx"), "utf8");
    expect(page).toMatch(/<GuildChapter \/>\s*<SpaceStory \/>/);
    expect(page).toContain('href="#guild"');
    expect(html).toContain('id="guild"');
  });

  it("asks for nothing heavy before the press: the page doesn't carry the game, the plant library or the gift", () => {
    const find = (from: string, spec: string) => {
      const p = spec.startsWith("@/") ? path.join(src, spec.slice(2)) : spec.startsWith("@shared/") ? path.join(root, "shared", spec.slice(8)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : null;
      return p ? ["", ".ts", ".tsx", "/index.ts", "/index.tsx"].map((end) => p + end).find((f) => existsSync(f) && statSync(f).isFile()) : undefined;
    };
    const carried = new Set<string>();
    const walk = (file: string) => {
      if (carried.has(file)) return;
      carried.add(file);
      if (!/\.tsx?$/.test(file)) return;
      // what a file brings along by itself: neither the types it only names, nor what it asks for later with import()
      for (const m of readFileSync(file, "utf8").matchAll(/^(?:import|export)\s(?!type\b)[^;]*?["']([^"'\n]+)["'];?$/gm)) {
        const next = find(file, m[1]);
        if (next) walk(next);
      }
    };
    walk(path.join(src, "pages/Games.tsx"));
    const names = [...carried].map((f) => path.relative(root, f).split(path.sep).join("/"));
    expect(names).toContain("client/src/components/games/GuildChapter.tsx");
    expect(names.length).toBeGreaterThan(15);
    expect(names.filter((f) => /GuildRound|guildRounds|components\/gift\/|styles\/gift|shared\/wedding\/(?:plants|guilds)|wedding\/map\//.test(f))).toEqual([]);
    expect(readFileSync(path.join(src, "components/games/GuildChapter.tsx"), "utf8")).toContain('import("./GuildRound")');
  });

  it("stands within half a second of the press, however long its pictures take: a card that grows later is a jump", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "performance"] });
    vi.stubGlobal("window", globalThis);
    // pictures that never come
    vi.stubGlobal("Image", class { decode = () => new Promise(nothing); });
    try {
      /** how long after the press the board stands, when the game's code took this long to come */
      const stands = async (code: number) => {
        let ready = false;
        void pictures(round(0, 3), performance.now() - code).then(() => (ready = true));
        let ms = code;
        for (; !ready && ms < 3000; ms += 10) await vi.advanceTimersByTimeAsync(10);
        return ms;
      };
      expect(await stands(0)).toBeLessThanOrEqual(250);
      expect(await stands(150)).toBeLessThanOrEqual(250);
      expect(await stands(800), "late already: not a moment more").toBeLessThanOrEqual(820);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("has every picture it draws: the painting in both sizes, the piece, and the crown of each tree", () => {
    const files = [...html.matchAll(/(?:src|srcSet)="([^"]+)"/gi)].flatMap((m) => m[1].split(", ").map((s) => s.split(" ")[0]));
    expect(files.length).toBeGreaterThanOrEqual(4);
    const css = readFileSync(path.join(src, "styles/games.css"), "utf8");
    files.push(...[...css.matchAll(/url\("(\/images\/games\/[^"]+)"\)/g)].map((m) => m[1]));
    files.push(...LANDS.map((_, land) => crownFile(dealRound({ land, seed: 1 }).tree)));
    for (const f of new Set(files)) expect(existsSync(path.join(root, "client/public", f)), f).toBe(true);
  });
});
