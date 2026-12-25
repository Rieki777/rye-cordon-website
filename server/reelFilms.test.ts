/*
 * The names Media gives his films (client/src/components/reel/films.ts): the
 * ones written down, and the ones a new film gets as it arrives from YouTube.
 */

import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { films, PINNED, takenDown, tidy, type ReelEntry } from "../client/src/components/reel/films";
import { TOP } from "../client/src/data/highlights";

const all = [PINNED, ...films];
/** a film as the server sends it, one Media doesn't know yet */
const arrives = (title: string, caption?: string, publishedAt = "2027-01-14T05:00:00.000Z"): ReelEntry =>
  tidy({ id: "yt:somethingNew", youtubeId: "somethingNew", kind: "video", title, caption, url: "https://www.youtube.com/watch?v=somethingNew", lane: "SEEDS: ReGenerative Renaissance", platform: "YouTube", publishedAt });

describe("the films written down", () => {
  it("are each there once, with a day and a length, and a quiet name", () => {
    expect(new Set(all.map((f) => f.id)).size).toBe(all.length);
    for (const f of all) {
      expect(Date.parse(f.publishedAt), f.title).toBeGreaterThan(Date.parse("2019-01-01"));
      expect(f.minutes, f.title).toBeGreaterThan(0);
      expect(`${f.title} ${f.caption ?? ""}`, f.title).not.toMatch(/!|\p{Extended_Pictographic}|\d:\d\d|\b\p{Lu}{8,}\b/u);
    }
  });

  it("have one name on the whole site", () => {
    for (const t of TOP) expect(t.title, t.id).toBe(films.find((f) => f.id === t.id)?.title);
  });

  it("leave the page when they are taken down or hidden on YouTube, and only then", () => {
    const own = films.filter((f) => f.lane !== "DAO course");
    const feed = own.slice(0, 15); // the 15 newest, as the feed names them
    const names = (said: ReelEntry[]) => Array.from(takenDown(said));
    expect(names(feed)).toEqual([]);
    expect(names(own)).toEqual([]);
    // one of them hidden: that one goes, whether the feed is short or the kept list is whole
    expect(names(feed.filter((f) => f !== own[3]))).toEqual([own[3].id]);
    expect(names(own.filter((f) => f !== own[3]))).toEqual([own[3].id]);
    // nothing said, or only pieces from elsewhere: nothing goes
    expect(names([])).toEqual([]);
    expect(names([{ ...own[0], id: "studio:1", youtubeId: undefined }])).toEqual([]);
    // a Studio piece about an old film doesn't make the feed look longer than it is
    const old = { ...own[own.length - 1], id: "studio:2" };
    expect(names([old])).toEqual([]);
    expect(names([...feed, old])).toEqual([]);
  });

  it("are all seen by the weekly check for films that were taken down (scripts/links.mjs)", () => {
    const read = (p: string) => readFileSync(path.resolve(import.meta.dirname, "../client/src", p), "utf8");
    const source = read("components/reel/films.ts") + read("data/course.ts");
    const seen = Array.from(source.matchAll(/(?:youtubeId: |\{ id: )"([\w-]{11})"/g)).map((m) => m[1]);
    for (const f of films) expect(seen, f.title).toContain(f.youtubeId);
  });
});

describe("a new film, straight from YouTube", () => {
  it("gets a name you'd say out loud", () => {
    for (const [raw, said] of [
      ["S3E1 LIVE - Journey to ReGenerative Civilization - The Land", "Journey to ReGenerative Civilization: The Land"],
      ["PODCAST: Water, Soil and Money - ReGen Civics: Open Session", "Water, Soil and Money"],
      ["ReGen Civics: Episode 6 - Feeding your Village", "ReGen Civics, episode 6: Feeding your Village"],
      ["MANY HANDS: SEEDS EQUINOX AT AMORA, COSTA RICA", "Many hands: SEEDS equinox at Amora, Costa Rica"],
      ["Welcome to the village!!! \u{1F331} #shorts #regenerative", "Welcome to the village"],
      ["Did you know plants can see?!", "Did you know plants can see?"],
      ["From desert \u2014 to forest, 2019\u20132026", "From desert: to forest, 2019 to 2026"],
      ["What is SEEDS?", "What is SEEDS?"],
    ])
      expect(arrives(raw).title, raw).toBe(said);
    // his open calls all carry one title on YouTube: here the day tells them apart
    // (the day it was: the recording goes up about 13 hours after the session began)
    expect(arrives("ReGen Civics: Open Session").title).toBe("Open session, January 13");
    // a name that is nothing but marks is better raw than empty
    expect(arrives("#shorts").title).toBe("#shorts");
  });

  it("keeps a line of his own under it, or none", () => {
    expect(arrives("x", "Seasonal Sessions for the ReGenerative Renaissance!").caption).toBe("Seasonal Sessions for the ReGenerative Renaissance.");
    expect(arrives("x", "It works! Come and see \u2013 bring a friend").caption).toBe("It works. Come and see, bring a friend");
    for (const line of ["WAYS TO PLAY THE GAME", "(00:00) Opening the incubator", undefined]) expect(arrives("x", line).caption, line).toBeUndefined();
  });

  it("leaves the Studio's words as they were written, and a film it knows under the name it knows", () => {
    const cut: ReelEntry = { id: "studio:1", kind: "short", title: "S1E1 - A CUT!", url: "https://www.instagram.com/p/1", publishedAt: "2027-01-01T00:00:00.000Z" };
    expect(tidy(cut)).toBe(cut);
    expect(tidy({ ...arrives("x"), id: "yt:a8Fl41t8w1c", youtubeId: "a8Fl41t8w1c", title: "NEW HERE? WATCH THIS", views: 70 })).toMatchObject({ title: "New here? Start with this one", minutes: 21, views: 70 });
  });
});
