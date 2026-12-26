import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { blogPosts } from "../client/src/data/blogPosts";
import { blockHeading, headingLevels, inline, opensAlike, plain, postBlocks, readPiece, repeatsTitle, saysMore, typeset, type Inline } from "../client/src/lib/blogHeadings";

const read = blogPosts.map((post) => ({ post, pieces: readPiece(post.content, post.title) }));

describe("a blog post's headings", () => {
  it("never skip a level under the page's h1, in any post", () => {
    for (const { post, pieces } of read) {
      let prev = 1;
      for (const p of pieces) {
        if (p.kind !== "heading") continue;
        expect(p.level, `${post.slug}: an h${prev} followed by an h${p.level}`).toBeLessThanOrEqual(prev + 1);
        prev = p.level;
      }
    }
  });

  it("a post with only small headings gets h2s; one with both gets h2s and h3s", () => {
    expect(headingLevels(["Intro text that runs on for a while.", "### Small one", "More text here that is long enough."])).toEqual([null, 2, null]);
    expect(headingLevels(["# Big", "**Bold one**", "## Big again", "### Small"])).toEqual([2, 3, 2, 3]);
    // a small heading before the first big one still sits right under the h1
    expect(headingLevels(["### Small first", "## Big"])).toEqual([2, 2]);
  });

  it("keeps how each heading was written, so its look stays", () => {
    expect(blockHeading("## Big")).toMatchObject({ look: "major", text: "Big" });
    expect(blockHeading("**Bold one**")).toMatchObject({ look: "bold", text: "Bold one" });
    expect(blockHeading("[youtube:abc] A Caption Here")).toBeNull();
    expect(blockHeading('"A Quoted Line"')).toBeNull();
    // a whole sentence in bold is a sentence, and a short plain line is a paragraph
    expect(blockHeading("**It is time we did this together.**")).toBeNull();
    expect(blockHeading("What do you think?")).toBeNull();
  });

  it("every heading has its own id to link to", () => {
    for (const { post, pieces } of read) {
      const ids = pieces.flatMap((p) => (p.kind === "heading" ? [p.id] : []));
      expect(new Set(ids).size, post.slug).toBe(ids.length);
      for (const id of ids) expect(id, post.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    }
  });

  it("the post page takes its pieces from here, and the boxes after the post are h2s with h3 cards", () => {
    const src = readFileSync(path.resolve(import.meta.dirname, "../client/src/pages/BlogPost.tsx"), "utf8");
    expect(src).toMatch(/readPiece\(/);
    expect(src).not.toMatch(/<h4\b/);
    expect(src).not.toMatch(/dangerouslySetInnerHTML=/);
    expect(src).toMatch(/<h2[^>]*>\s*Want more like this\?/);
    expect(src).toMatch(/<h2[^>]*>\s*Read next/);
  });
});

describe("the words inside a post", () => {
  it("bold, slanted and linked words, and a link that lost its address is only its words", () => {
    expect(inline("a **b** c")).toEqual([{ kind: "text", text: "a " }, { kind: "strong", children: [{ kind: "text", text: "b" }] }, { kind: "text", text: " c" }]);
    expect(inline("_so it_ goes, snake_case_stays")).toEqual([{ kind: "em", children: [{ kind: "text", text: "so it" }] }, { kind: "text", text: " goes, snake_case_stays" }]);
    expect(inline("[**Go**]()")).toEqual([{ kind: "strong", children: [{ kind: "text", text: "Go" }] }]);
    expect(inline("see https://a.earth/x.")).toEqual([{ kind: "text", text: "see " }, { kind: "link", href: "https://a.earth/x", children: [{ kind: "text", text: "https://a.earth/x" }] }, { kind: "text", text: "." }]);
    // nothing but an address a reader can follow becomes a link
    expect(inline("[x](javascript:alert)")).toEqual([{ kind: "text", text: "x" }]);
  });

  it("an underscore inside a word opens nothing, and one after it still does", () => {
    expect(inline("a snake_case_name stays")).toEqual([{ kind: "text", text: "a snake_case_name stays" }]);
    expect(inline("snake_case and _a slanted line_")).toEqual([
      { kind: "text", text: "snake_case and " },
      { kind: "em", children: [{ kind: "text", text: "a slanted line" }] },
    ]);
    expect(inline("see x_y_ and https://a.org/b_c_d")).toEqual([
      { kind: "text", text: "see x_y_ and " },
      { kind: "link", href: "https://a.org/b_c_d", children: [{ kind: "text", text: "https://a.org/b_c_d" }] },
    ]);
  });
  it("no post shows its markup: no **, no ](, no _around a line_, no # and no lone quote mark on a quotation", () => {
    for (const { post, pieces } of read) {
      const said = pieces.flatMap((p) =>
        p.kind === "heading" || p.kind === "para" ? [p.text] : p.kind === "quote" ? [...p.paras, p.by ?? ""] : p.kind === "list" ? p.items : p.kind === "table" ? p.rows.flat() : [],
      );
      for (const s of said) {
        const t = plain(inline(s));
        expect(t, post.slug).not.toMatch(/\*\*|\]\(|^_|_$|^#{1,3} |^> /);
      }
      for (const p of pieces) if (p.kind === "quote") expect((p.paras.join(" ").match(/"/g) ?? []).length % 2, `${post.slug}: ${p.paras[0].slice(0, 40)}`).toBe(0);
    }
  });

  it("typed quote marks are set the way a printer sets them, in pairs, in every piece and title, and no address changes", () => {
    expect(typeset(`"So it is," he said, 'don't' and '14.`)).toBe("\u201cSo it is,\u201d he said, \u2018don\u2019t\u2019 and \u201914.");
    expect(typeset(`(think, 'ratio'nal decisions) our Minds' chatter **"loud"**`)).toBe("(think, \u2018ratio\u2019nal decisions) our Minds\u2019 chatter **\u201cloud\u201d**");
    // a hyphen that stands for a pause stays with the word before it
    expect(typeset("to fail - in all the ways")).toBe("to fail\u00a0- in all the ways");
    const addresses = (s: string) => s.match(/\]\([^)]*\)/g) ?? [];
    for (const { post, pieces } of read) {
      const said = pieces.flatMap((p) => (p.kind === "heading" || p.kind === "para" ? [p.text] : p.kind === "quote" ? p.paras : p.kind === "list" ? p.items : p.kind === "table" ? p.rows.flat() : []));
      for (const s of [post.title, post.excerpt, post.subtitle ?? "", ...said]) {
        const c = typeset(s);
        // the marks set here come in pairs. Where he typed the printer's own and forgot one, it stays forgotten
        const open = (t: string) => (t.match(/\u201c/g) ?? []).length - (t.match(/\u201d/g) ?? []).length;
        expect(open(c), `${post.slug}: ${s.slice(0, 60)}`).toBe(open(s));
        expect(c, post.slug).not.toMatch(/["']|[\p{L}\p{N}]\u201c|(?:^|\s)\u201d/u);
        expect(addresses(c)).toEqual(addresses(s));
      }
    }
  });

  it("the links that work still work", () => {
    const links = (parts: Inline[]): string[] => parts.flatMap((p) => (p.kind === "link" ? [p.href] : "children" in p ? links(p.children) : []));
    const gov = read.find((r) => r.post.slug === "governance-without-hierarchy")!;
    expect(gov.pieces.flatMap((p) => (p.kind === "para" ? links(inline(p.text)) : []))).toContain("/downloads/hypha-handbook.pdf");
    expect(gov.pieces).toContainEqual(expect.objectContaining({ kind: "film", id: "A4wkSnXnNdU" }));
  });
});

describe("the pieces of a post", () => {
  it("a quotation can run over several blocks, loses both its marks and keeps who said it", () => {
    expect(readPiece('Before it.\n\n"One.\n\nTwo.": Someone\n\nAfter it.', "T")).toMatchObject([{ kind: "para" }, { kind: "quote", paras: ["One.", "Two."], by: "Someone" }, { kind: "para" }]);
    // a paragraph that only begins with a quoted word is a paragraph
    expect(readPiece('"Yes" is what I said, and then we went on to talk about the land until the sun went down.', "T")).toMatchObject([{ kind: "para" }]);
  });
  it("a \"> \" quotation knows who said it, and a line of ours is never taken for his", () => {
    expect(readPiece("Before.\n\n> Rich soil is alive. -Kathy Merrifield\n\n> No name here - only a pause.", "T")).toMatchObject([
      { kind: "para" },
      { kind: "quote", paras: ["Rich soil is alive."], by: "Kathy Merrifield" },
      { kind: "quote", paras: ["No name here - only a pause."], by: undefined },
    ]);
    expect(readPiece("His first words.\n\n_[our note] A chart stood [here](https://a.earth)._\n\n_His own slanted words._", "T")).toMatchObject([
      { kind: "para", opens: "line" },
      { kind: "para", opens: "note", text: "A chart stood [here](https://a.earth)." },
      { kind: "para", text: "_His own slanted words._" },
    ]);
  });
  it("numbered and dash lines become lists, with the line before them left as a paragraph", () => {
    expect(readPiece("To realize:\n- one\n- two\n\n3. three\n4. four", "T")).toMatchObject([
      { kind: "para", text: "To realize:" },
      { kind: "list", ordered: false, items: ["one", "two"] },
      { kind: "list", ordered: true, start: 3, items: ["three", "four"] },
    ]);
  });
  it("lines with upright strokes between their words are a chart: his ten kinds of capital, each named by its first cell", () => {
    const charts = read.flatMap(({ post, pieces }) => pieces.flatMap((p) => (p.kind === "table" ? [[post.slug, p.rows] as const] : [])));
    expect(charts.map(([slug]) => slug)).toEqual(["onc-new-coin"]);
    const rows = charts[0][1];
    expect(rows.map((r) => r.length)).toEqual(Array(10).fill(3));
    expect(rows[0]).toEqual(["Experiential (E)", "Action", "Embodied Experience, Wisdom, etc"]);
    expect(rows[9]).toEqual(["Time (T)", "Attention", "Our Life!"]);
    // there is no line of headings above them, so on the page the first cell of a row is its heading
    expect(readFileSync(path.resolve(import.meta.dirname, "../client/src/pages/BlogPost.tsx"), "utf8")).toMatch(/<th [^>]*scope="row"/);
  });
  it("a line of dots is a pause", () => {
    expect(readPiece("One.\n\n...\n\nTwo.", "T").map((p) => p.kind)).toEqual(["para", "pause", "para"]);
  });
  it("the title isn't said twice, and a sentence that starts like the title stays", () => {
    expect(repeatsTitle("Lead with Heart, Manage with Mind", "Lead with Heart, Manage with Mind: If You Feel Lost, This May Help")).toBe(true);
    expect(repeatsTitle("The greatest gift I could ever give...", "The Greatest Gift I Could Ever Give: A Gift")).toBe(false);
    for (const { post, pieces } of read) for (const p of pieces) if (p.kind === "heading") expect(repeatsTitle(p.text, post.title), `${post.slug}: ${p.text}`).toBe(false);
  });
  it("the header doesn't repeat itself: a subtitle is mostly new words, and a lead the text says at once is left out", () => {
    const shown = blogPosts.filter((p) => p.subtitle && saysMore(p.subtitle, p.title)).map((p) => p.slug);
    expect(shown).toEqual(["food-rediscoveries", "onc-new-coin"]);
    // five carried a first title of their own; the other three say ours again
    expect(blogPosts.filter((p) => p.subtitle)).toHaveLength(5);
    const bareHeaded = blogPosts.filter((p) => !shown.includes(p.slug) && opensAlike(p.excerpt, p.content)).map((p) => p.slug);
    expect(bareHeaded.sort()).toEqual([
      "biological-capabilities",
      "bitcoin-revolution",
      "financing-regenerative-renaissance",
      "greatest-gift",
      "join-hypha-going-long-on-civilization",
      "kins-domain-life-trajectory",
      "overpopulation-myth",
    ]);
  });
  it("a note about our copy isn't the piece's opening: the drop cap goes to his first words", () => {
    const noted = blogPosts.filter((p) => p.note);
    expect(noted.map((p) => p.slug)).toEqual(["neighbourgood-blueprint"]);
    const paras = readPiece(noted[0].content, noted[0].title, true).flatMap((p) => (p.kind === "para" ? [p] : []));
    expect(paras[0]).toMatchObject({ opens: "note" });
    expect(paras[1]).toMatchObject({ opens: "cap", text: expect.stringMatching(/^Where, as a society, are we headed/) });
    expect(noted[0].content).toContain(noted[0].note!.href);
  });
  it("no paragraph is a wall of text", () => {
    for (const { post, pieces } of read) for (const p of pieces) if (p.kind === "para") expect(p.text.split(/\s+/).length, `${post.slug}: ${p.text.slice(0, 50)}`).toBeLessThanOrEqual(110);
  });
  it("blocks are split at blank lines, however many", () => {
    expect(postBlocks("a\n\n\n\nb\r\n\r\nc")).toEqual(["a", "b", "c"]);
  });
});
