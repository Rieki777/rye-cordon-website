/*
 * The kit: every piece renders, and the pieces that must be linked or
 * marked for a screen reader are.
 */

import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { describe, expect, it } from "vitest";
import {
  Button, ButtonRow, Card, CanonPanel, Check, Chip, Empty, Eyebrow, Field, Hand, Notice, Page, Progress, Segmented, Select, Sheet, Stat, StageNav, TextArea,
} from "../../client/src/components/wedding/kit";
import { readFileSync } from "fs";
import path from "path";
import { STAGES } from "../../shared/wedding/stages";

const r = (el: React.ReactElement) => renderToStaticMarkup(el);
const attr = (html: string, re: RegExp) => html.match(re)?.[1];

describe("kit", () => {
  it("renders every piece", () => {
    const pieces = [
      h(Page, { eyebrow: "E", title: "T", lead: "L", hand: "H" }, "body"),
      h(Eyebrow, null, "x"),
      h(Hand, null, "x"),
      h(ButtonRow, null, h(Button, null, "a")),
      h(Card, { tone: "gold" }, "x"),
      h(Chip, { tone: "river" }, "x"),
      h(Stat, { label: "Plants", value: 12, hint: "so far" }),
      h(TextArea, { label: "Words" }),
      h(Select, { label: "Pick", options: [{ value: "a", label: "A" }] }),
      h(Check, { label: "Yes" }),
      h(Progress, { label: "Done", value: 3, max: 10 }),
      h(Sheet, { open: true, onClose: () => {}, title: "Sheet" }, "in"),
      h(Empty, { action: h(Button, null, "Go") }, "Nothing"),
      h(Notice, { tone: "care" }, "careful"),
    ];
    for (const p of pieces) expect(r(p).length).toBeGreaterThan(10);
  });

  it("Page puts the title in an h1 and caps its width with a class", () => {
    const html = r(h(Page, { title: "Hello", lead: "Lead" }));
    expect(html).toContain("<h1");
    expect(html).toContain("wr-page");
  });

  it("Button is a real button, or a real link with an href", () => {
    expect(r(h(Button, null, "Go"))).toMatch(/^<button type="button"/);
    expect(r(h(Button, { variant: "gold", size: "large" }, "Go"))).toContain("wr-btn-gold wr-btn-large");
    expect(r(h(Button, { href: "https://example.org" }, "Go"))).toMatch(/^<a href="https:\/\/example.org"/);
    expect(r(h(Router, { ssrPath: "/" } as never, h(Button, { href: "/w/x/print" }, "Go")))).toMatch(/<a [^>]*href="\/w\/x\/print"/);
  });

  it("Field links its label, hint and error to the input", () => {
    const html = r(h(Field, { label: "Name", hint: "How guests know you", error: "Needed" }));
    const id = attr(html, /<input[^>]* id="([^"]+)"/)!;
    expect(attr(html, /<label[^>]* for="([^"]+)"/)).toBe(id);
    const described = attr(html, /aria-describedby="([^"]+)"/)!.split(" ");
    expect(described).toHaveLength(2);
    for (const d of described) expect(html).toContain(`id="${d}"`);
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('role="alert"');
  });

  it("Field without a hint or error has no empty links", () => {
    const html = r(h(Field, { label: "Name" }));
    expect(html).not.toContain("aria-describedby");
    expect(html).not.toContain("aria-invalid");
  });

  it("TextArea and Select link their labels too", () => {
    const t = r(h(TextArea, { label: "Words", hint: "Short" }));
    expect(attr(t, /<label[^>]* for="([^"]+)"/)).toBe(attr(t, /<textarea[^>]* id="([^"]+)"/));
    const s = r(h(Select, { label: "Pick", options: [{ value: "a", label: "A" }] }));
    expect(attr(s, /<label[^>]* for="([^"]+)"/)).toBe(attr(s, /<select[^>]* id="([^"]+)"/));
  });

  it("Segmented sets aria-pressed on the chosen option only", () => {
    const html = r(h(Segmented, { label: "Season", value: "b", onChange: () => {}, options: [{ value: "a", label: "A" }, { value: "b", label: "B" }] }));
    expect(html).toContain('role="group"');
    expect((html.match(/aria-pressed="true"/g) ?? []).length).toBe(1);
    expect((html.match(/aria-pressed="false"/g) ?? []).length).toBe(1);
    expect(html).toMatch(/aria-pressed="true"[^>]*>B</);
  });

  it("Segmented with nothing chosen presses nothing, and one that is missing takes the focus as a row and says why", () => {
    const options = [{ value: "a", label: "A" }, { value: "b", label: "B" }];
    const empty = r(h(Segmented, { label: "You are", value: undefined, onChange: () => {}, options }));
    expect(empty).not.toContain('aria-pressed="true"');
    expect(empty).not.toMatch(/aria-invalid|aria-describedby|tabindex|role="alert"/);
    const html = r(h(Segmented, { label: "You are", value: undefined, onChange: () => {}, options, error: "Choose one." }));
    // the group itself is what the form finds and focuses (kit/Form.tsx), never one of the choices: a second Enter must choose nothing
    expect(html).toMatch(/^<div class="wr-seg" role="group"[^>]* aria-invalid="true"[^>]* tabindex="-1"/);
    expect((html.match(/aria-invalid/g) ?? []).length).toBe(1);
    const said = attr(html, /aria-describedby="([^"]+)"/)!;
    expect(html).toContain(`<p class="wr-error" id="${said}" role="alert">Choose one.</p>`);
  });

  it("Progress says its value in words", () => {
    const html = r(h(Progress, { label: "Claimed", value: 12, max: 40 }));
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuetext="12 of 40"');
    expect(html).toContain("width:30%");
  });

  it("StageNav marks the current stage and links under the base", () => {
    const stages = STAGES.filter((s) => s.roles.includes("partner"));
    const html = r(h(Router, { ssrPath: "/" } as never, h(StageNav, { stages, current: "design", base: "/w/abc123" })));
    expect((html.match(/aria-current="page"/g) ?? []).length).toBe(1);
    expect(html).toMatch(/href="\/w\/abc123\/design"[^>]*aria-current="page"|aria-current="page"[^>]*href="\/w\/abc123\/design"/);
    expect(html).toContain('href="/w/abc123/place"');
  });

  it("StageNav keeps the sample's view at the end of every address", () => {
    const stages = STAGES.filter((s) => s.roles.includes("household"));
    const html = r(h(Router, { ssrPath: "/" } as never, h(StageNav, { stages, current: "circle", base: "/games/wedding/sample", suffix: "?as=household" })));
    const links = html.match(/href="[^"]*"/g) ?? [];
    expect(links).toHaveLength(stages.length);
    for (const s of stages) expect(links).toContain(`href="/games/wedding/sample/${s.id}?as=household"`);
  });

  it("StageNav names itself for a screen reader, by default for the rite and by label for a land design", () => {
    const stages = STAGES.filter((s) => s.roles.includes("partner"));
    const nav = (label?: string) => r(h(Router, { ssrPath: "/" } as never, h(StageNav, { stages, current: "design", base: "/w/abc123", ...(label ? { label } : {}) })));
    expect(nav()).toContain('<nav aria-label="Stages of the rite"');
    expect(nav("Parts of this design")).toContain('<nav aria-label="Parts of this design"');
    expect(nav("Parts of this design")).not.toContain("Stages of the rite");
  });

  it("CanonPanel is a closed details with sources, the foot line and at most two quotes", () => {
    const html = r(h(CanonPanel, { panel: { paraphrase: ["One.", "Two."], quotes: ["a", "b", "c"], source: ["Book 1", "Book 2"] } }));
    expect(html).toMatch(/^<details/);
    expect(html).not.toContain(" open");
    expect(html).toContain("What the books say");
    expect(html).toContain("Book 1");
    expect(html).toContain("Book 2");
    expect((html.match(/<blockquote/g) ?? []).length).toBe(2);
    expect(html).toContain("Read it in full in the books");
    expect(r(h(CanonPanel, { panel: { paraphrase: ["x"], source: ["s"] } }))).not.toContain("<blockquote");
  });

  it("Sheet shows nothing inside while closed and a titled dialog while open", () => {
    expect(r(h(Sheet, { open: false, onClose: () => {}, title: "Hidden" }, "secret"))).not.toContain("secret");
    const open = r(h(Sheet, { open: true, onClose: () => {}, title: "Shown" }, "inside"));
    expect(open).toContain("<dialog");
    expect(open).toContain("inside");
    expect(attr(open, /aria-labelledby="([^"]+)"/)).toBe(attr(open, /<h2[^>]* id="([^"]+)"/));
  });

  it("Check links its hint", () => {
    const html = r(h(Check, { label: "Names", hint: "Changeable" }));
    const id = attr(html, /<input[^>]* id="([^"]+)"/)!;
    expect(attr(html, /<label[^>]* for="([^"]+)"/)).toBe(id);
    expect(html).toContain("aria-describedby");
  });
});

describe("the look", () => {
  const css = readFileSync(path.resolve(__dirname, "../../client/src/styles/wedding.css"), "utf8");
  it("has one primary pill with the tan offset shadow, one outline pill and one quiet link", () => {
    expect(css).toMatch(/\.wr-btn \{[^}]*border-radius: 999px/);
    expect(css).toMatch(/\.wr-btn-solid \{[^}]*box-shadow: 4px 5px 0 var\(--wr-tan\)/);
    expect(css).toMatch(/\.wr-btn-outline,\s*\.wr-btn-gold \{/);
    expect(css).toMatch(/\.wr-btn-quiet \{[^}]*text-decoration: underline/);
  });
  it("keeps rust and red out of the palette: care is bark", () => {
    expect(css).not.toMatch(/#c4572f|#8a3419|#a63d1a|#8a2e12|#f8e9e1/i);
    expect(css).toMatch(/--wr-bark: #7a5230/);
    expect(css).toMatch(/--wr-warm-red: #7a5230/);
  });
  it("lets a utility class such as mt-4 beat a wr- rule, by keeping them in the components layer", () => {
    expect(css).toMatch(/@layer theme, base, components, utilities;/);
    expect(css).toMatch(/@layer components \{/);
  });
});
