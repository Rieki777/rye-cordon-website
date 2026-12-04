/*
 * The "opening" screen carries a data-opening mark, and the end to end kit's ready() waits on it.
 * The screen's heading was "Opening your wedding" once and is "Opening your Space of Love" now; a wait that
 * went by the words let every check after a navigation run against the loading screen for months.
 */

import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { Fallback } from "../../client/src/components/wedding/journey/Shell";

const read = (rel: string) => readFileSync(path.resolve(import.meta.dirname, "../..", rel), "utf8");
const render = (status: "loading" | "closed" | "resting" | "gone" | "offline") => renderToStaticMarkup(h(Router, { ssrPath: "/w/abc/design" }, h(Fallback, { status })));

describe("the opening screen's mark", () => {
  it("the wedding's opening screen is marked, and no other fallback is", () => {
    expect(render("loading")).toMatch(/data-opening/);
    for (const s of ["closed", "resting", "gone", "offline"] as const) expect(render(s)).not.toMatch(/data-opening/);
  });

  it("the page that trades a link's key for a session marks its own opening screen", () => {
    expect(read("client/src/pages/wedding/Enter.tsx")).toMatch(/role="status" data-opening>/);
  });

  it("ready() in the end to end kit waits for the mark to go", () => {
    const kit = read("scripts/e2e-kit.mjs");
    const ready = kit.slice(kit.indexOf("export async function ready"), kit.indexOf("export async function noSideways"));
    expect(ready).toMatch(/querySelector\("\[data-opening\]"\)/);
  });
});
