/*
 * Guardrails for the rite's words. Walks every string exported from
 * shared/wedding/copy.ts and canon.ts and checks the rules that keep the
 * deeper teachings gentle: no dashes, no banned words, no health claims, no
 * gendered words for the partners, and the lines left out of the canon panels.
 */

import { describe, expect, it } from "vitest";
import * as copy from "../../shared/wedding/copy";
import * as canon from "../../shared/wedding/canon";

interface Str {
  path: string;
  text: string;
}

function walk(value: unknown, path: string, out: Str[]) {
  if (typeof value === "string") out.push({ path, text: value });
  else if (Array.isArray(value)) value.forEach((v, i) => walk(v, `${path}[${i}]`, out));
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) walk(v, `${path}.${k}`, out);
}

const ALL: Str[] = [];
walk(copy, "copy", ALL);
walk(canon, "canon", ALL);

const word = (w: string) => new RegExp(`\\b${w}`, "i");
const hits = (list: Str[], words: string[]) =>
  list.flatMap((s) => words.filter((w) => word(w).test(s.text)).map((w) => `${s.path}: ${w}`));

const isSource = (p: string) => /\.source(\[|$)/.test(p);
const inPanel = (p: string) => p.startsWith("canon.") || p.includes(".canon.");
const under = (list: Str[], re: RegExp) => list.filter((s) => re.test(s.path));

const BANNED = [
  "delve", "tapestry", "foster", "leverage", "vibrant", "crucial", "groundbreaking", "transformative",
  "testament to", "beacon", "unleash", "seamless", "robust", "comprehensive", "cutting-edge", "empower",
  "utilize", "embark", "journey", "join us on", "be part of something", "together we can", "what if",
  "more than just", "placeholder",
];

describe("the rite's words", () => {
  it("has strings to check", () => {
    expect(ALL.length).toBeGreaterThan(100);
  });

  it("has no em or en dashes, no exclamation marks, no banned words", () => {
    expect(ALL.filter((s) => /[–—]/.test(s.text)).map((s) => s.path)).toEqual([]);
    expect(ALL.filter((s) => s.text.includes("!")).map((s) => s.path)).toEqual([]);
    expect(hits(ALL, BANNED)).toEqual([]);
    expect(ALL.filter((s) => /not just .* but/i.test(s.text)).map((s) => s.path)).toEqual([]);
  });

  it("never calls the partners bride, groom, husband, wife or virgin (source lines aside)", () => {
    expect(hits(ALL.filter((s) => !isSource(s.path)), ["bride", "groom", "husband", "wife", "virgin"])).toEqual([]);
    expect(ALL.filter((s) => /\bhe or she\b|\bhe\/she\b/i.test(s.text)).map((s) => s.path)).toEqual([]);
  });

  it("keeps Slavic, Russian and Russia to the credit and the source", () => {
    const allowed = (p: string) => p === "canon.BOOKS_CREDIT" || p === "copy.DOOR.credit" || p.startsWith("copy.DOOR.source");
    expect(hits(ALL.filter((s) => !allowed(s.path)), ["slavic", "russia"])).toEqual([]);
  });

  it("keeps the Vedruss inside the canon panels", () => {
    expect(hits(ALL.filter((s) => !inPanel(s.path)), ["vedruss"])).toEqual([]);
  });

  it("makes no health claims in any add-on's own words", () => {
    const own = under(ALL, /^copy\.ADDONS\.[a-z-]+\.(ours|practice)$/);
    expect(own.length).toBe(18);
    expect(hits(own, ["heal", "cure", "prevent", "treat", "proven", "guarantee", "scientific", "medical", "disease", "illness", "healthy", "health", "telegony"])).toEqual([]);
  });

  it("gives every panel a source, few quotes, and short single-sentence quotes", () => {
    const panels = Object.values(canon.PANELS);
    expect(panels.length).toBe(9);
    for (const p of panels) {
      expect(p.paraphrase.length).toBeGreaterThan(0);
      expect(p.source.length).toBeGreaterThanOrEqual(1);
      expect((p.quotes ?? []).length).toBeLessThanOrEqual(2);
      for (const q of p.quotes ?? []) {
        expect(q.trim().split(/\s+/).length).toBeLessThanOrEqual(25);
        expect(q.trim().replace(/[.!?]+$/, "")).not.toMatch(/[.!?]/);
      }
    }
  });

  it("quotes nothing: every panel is a paraphrase", () => {
    expect(Object.entries(canon.PANELS).flatMap(([id, p]) => (p.quotes ?? []).map((q) => `${id}: ${q}`))).toEqual([]);
  });

  it("tells the three nights under the stars, and keeps the animal stories and the rest out of them", () => {
    const forty = [...under(ALL, /^copy\.ADDONS\.forty-days\./), ...under(ALL, /^canon\.PANELS\.forty-days/)];
    expect(forty.length).toBeGreaterThan(5);
    expect(hits(forty, ["zebra", "mare", "breed", "pigeon", "skin", "dark", "white", "resembl", "virgin", "telegony", "children born", "later children", "earlier partners", "past union", "imprint"])).toEqual([]);
    expect(copy.ADDONS["forty-days"]!.title).toBe("Three nights under the stars");
    expect(canon.PANELS["forty-days"].source).toEqual(["Book 8 part 2, Rites of Love (chapter 13, pages 155 to 158)"]);
    // the fast is told as what the books tell, and left to each body and its doctor
    expect(copy.ADDONS["forty-days"]!.practice).not.toMatch(/\bfast/i);
    expect(canon.PANELS["forty-days"].paraphrase.find((p) => /\bfast\b/.test(p))).toMatch(/no advice.*doctor/);
  });

  it("keeps hospital advice, medical claims and the placenta out of the birth and conception", () => {
    const birth = [
      ...under(ALL, /^copy\.ADDONS\.(child-tree|conception)\./),
      ...under(ALL, /^canon\.PANELS\.(child-tree|conception)/),
    ];
    expect(birth.length).toBeGreaterThan(8);
    expect(hits(birth, ["hospital", "drug", "intervention", "placenta", "refuse"])).toEqual([]);
    expect(copy.ADDONS["child-tree"]?.ours).toContain("Your midwife or doctor is the one to talk with about the birth itself.");
  });

  // Rye said yes on 2026-11-26 to planting a child's tree with the placenta, as a celebration. Not to any health advice.
  it("names the placenta only in the birth celebration's one line (and the gathering note it adds), never as advice", () => {
    const at = ALL.filter((s) => /placenta/i.test(s.text)).map((s) => s.path).sort();
    expect(at).toEqual(["copy.GROVE.birth.placenta", "copy.GROVE.birth.placentaNote"]);
    for (const p of at) expect(hits(ALL.filter((s) => s.path === p), ["heal", "health", "nourish", "benefit", "protect", "should", "must", "hospital", "refuse", "bury", "handl"])).toEqual([]);
    expect(copy.GROVE.birth.placenta).toContain("the family's own choice");
    expect(copy.GROVE.birth.care).toContain("Ask your midwife or doctor about anything to do with health.");
  });

  it("has all seven questions, in order, each beside a line from a named page, with the two considerations attached", () => {
    expect(copy.CONDITIONS.map((c) => c.id)).toEqual(["1", "2", "3", "4", "5", "6", "7"]);
    for (const c of copy.CONDITIONS) {
      expect(c.title.length).toBeGreaterThan(0);
      expect(c.line.length).toBeGreaterThan(0);
      expect(c.question.endsWith("?")).toBe(true);
      expect(c.source).toMatch(/^Book \d/);
    }
    expect(copy.CONDITIONS[1].consider).toBe("slow-beginning");
    expect(copy.CONDITIONS[5].consider).toBe("conception");
  });

  it("has all nine add-ons and every stage's lead", () => {
    expect(Object.keys(copy.ADDONS).sort()).toEqual(
      ["child-tree", "conception", "first-night", "forty-days", "kin", "no-divorce", "remembrance", "slow-beginning", "two-nights"],
    );
    for (const [id, a] of Object.entries(copy.ADDONS)) expect(a?.id).toBe(id);
    for (const [id, s] of Object.entries(copy.STAGE_COPY)) {
      expect(s.title.trim(), id).not.toBe("");
      expect(s.lead.trim(), id).not.toBe("");
    }
    expect(Object.keys(copy.STAGE_COPY).length).toBe(15);
  });

  it("fills Space of Love's home, the three ways in and the land's own words", () => {
    expect(copy.SPACE.ways.map((w) => w.href)).toEqual(["/w/new?way=wedding", "/w/new?way=together", "/w/new?way=land"]);
    expect(copy.SPACE.marriage.length).toBe(4);
    expect(copy.SPACE.today.length).toBe(5);
    expect(copy.SPACE.coming.length).toBe(0);
    expect(copy.LAND_COPY.prompts.length).toBe(4);
    expect(copy.LAND_COPY.place.title).toBe("The land");
    expect(copy.LAND_COPY.elders.title).toBe("Other eyes");
    expect(copy.TOGETHER_STORY.title).not.toBe(copy.STAGE_COPY.story.title);
  });

  it("keeps a land design's own words free of wedding, God, Goddess and the beloved", () => {
    const land = under(ALL, /^copy\.LAND_COPY\./).filter((s) => !/^copy\.LAND_COPY\.(place|elders)\.hand/.test(s.path));
    expect(land.length).toBeGreaterThan(30);
    expect(hits(land, ["wedding", "beloved", "goddess", "elders", "marry", "bride"])).toEqual([]);
    expect(land.filter((s) => /\bGod\b/.test(s.text)).map((s) => s.path)).toEqual([]);
  });

  it("words the closed, resting and gone pages so they fit a wedding and a land design", () => {
    const gone = under(ALL, /^copy\.GONE\./);
    expect(gone.length).toBe(9);
    expect(hits(gone, ["wedding", "beloved", "bride", "elder"])).toEqual([]);
  });

  it("makes no money promises and no promise with a date in Space of Love's home", () => {
    const space = under(ALL, /^copy\.SPACE\./);
    expect(hits(space, ["price", "pay", "buy", "subscribe", "free", "soon", "meat"])).toEqual([]);
    expect(space.filter((s) => /\b20\d\d\b/.test(s.text)).map((s) => s.path)).toEqual([]);
  });

  it("words the two new teachings as invitations, with panels, and the child's cedar at conception", () => {
    for (const id of ["first-night", "remembrance"] as const) {
      const a = copy.ADDONS[id]!;
      expect(a.canon).toBe(canon.PANELS[id]);
      expect(a.title.length).toBeGreaterThan(0);
      expect(a.ours).toMatch(/invited|only something to think about/);
      expect(a.practice.length).toBeGreaterThan(40);
    }
    // the law is said once, beside the teaching, and not again in its practice
    expect(copy.ADDONS.remembrance!.practice).not.toContain("the law");
    expect(copy.REMEMBRANCE.law).toContain("what is allowed where you live");
    const cedar = copy.ADDONS["child-tree"]!;
    expect(cedar.ours).toContain("conceived or even before");
    expect(cedar.practice).toContain("first hoped for");
    expect(`${cedar.ours} ${cedar.practice}`).not.toMatch(/when a child comes/i);
  });

  it("tells the eight days as the app's own calendar by the sun, and says so once", () => {
    const h = copy.LIVING.holidays;
    expect(h.map((x) => x.id)).toEqual(["planting", "bees", "long-fire", "races", "harvest", "ancestors", "long-night", "wreaths"]);
    expect(h.filter((x) => /equinox|solstice/.test(x.when)).length).toBe(4);
    expect(h.filter((x) => /midway/.test(x.when)).length).toBe(4);
    // "Call a gathering for this" puts the first sentence in the note, so it is the app's own and stands alone
    for (const x of h) expect(x.text.split(/(?<=\.)\s/)[0], x.id).not.toMatch(/\bbooks?\b/i);
    expect(copy.YEAR_COPY.lead).toContain("This wheel is the app's own");
    expect(copy.YEAR_COPY.lead).toContain("give no such list");
    // the day of remembrance is the one with a date in the books, and it is told with that date
    expect(h[5].text).toContain("at the beginning of June");
    expect(canon.HOLIDAYS_PANEL.paraphrase.join(" ")).toContain("At the beginning of June came the day of remembrance");
    expect(canon.HOLIDAYS_PANEL.source[0]).toContain("Book 7");
  });

  it("keeps the days after, the games and the welcome to the books' own words, with no health claim", () => {
    const own = [
      ...under(ALL, /^copy\.(DAYS|YEAR_COPY|KINFOLK|GAMES|WELCOME|FIRST_NIGHT|REMEMBRANCE)\./),
      ...under(ALL, /^copy\.LIVING\.(holidays|familyDay)/),
    ];
    expect(own.length).toBeGreaterThan(60);
    // sleep and the ripe list say outright that they are the books' telling and not advice
    expect(hits(own, ["heal", "cure", "prevent", "proven", "guarantee", "scientific", "medical", "disease", "illness", "healthy", "health ", "meat", "slaughter", "diet"])).toEqual([]);
    expect(copy.DAYS.sleep.text).toContain("This is the books' telling.");
    expect(copy.DAYS.ripe.text).toContain("It is not advice about food.");
    expect(copy.DAYS.care.toggleHint).toContain("Off until you turn it on");
    expect(copy.DAYS.care.toggleHint).toContain("this browser");
  });

  it("tells the books' two games with their rules, and offers two more beside them", () => {
    expect(copy.GAMES.items.map((g) => g.id)).toEqual(["brook", "rhymes", "singing", "wrestling"]);
    const [brook, rhymes, ...ours] = copy.GAMES.items;
    expect(brook.how).toContain("The books call it the Rucheyok");
    expect(brook.how).toMatch(/arch.*eyes down.*head of the line/);
    expect(rhymes.how).toContain("The books call it the Chastushka-govorushka");
    expect(rhymes.how).toMatch(/four teasing lines.*stamps twice and claps three times/);
    for (const g of ours) expect(g.how, g.id).not.toMatch(/books (name|call)/);
    // the note goes into the gathering for all four, so it says nothing of the books
    expect(`${copy.GAMES.planNote} ${copy.LAND_COPY.games.planNote}`).not.toMatch(/books/i);
    expect(copy.WELCOME.lead).toContain("sapling");
  });

  it("keeps a land design's living map free of the word wedding in what is added for it", () => {
    const land = [...under(ALL, /^copy\.(LAND_COPY\.living|LIVING\.familyDayLand|YEAR_COPY|DAYS|KINFOLK)/), ...under(ALL, /^copy\.LIVING\.holidays/)];
    expect(land.length).toBeGreaterThan(30);
    expect(hits(land, ["wedding"])).toEqual([]);
  });

  it("fills the door, the notes, the day, the living map and the kin words", () => {
    expect(copy.DOOR.steps.length).toBe(7);
    expect(copy.DOOR.source.length).toBeGreaterThanOrEqual(3);
    expect(copy.DOOR.source.length).toBeLessThanOrEqual(4);
    expect(copy.ELDER_PROMPTS.length).toBe(4);
    expect(copy.ELDER_PROMPTS[0]).toBe("Is there anything here we will never see from the house?");
    expect(copy.PRIVACY_NOTE.length).toBe(4);
    expect(copy.PRIVACY_NOTE.join(" ")).toContain("not end to end encrypted");
    expect(copy.LIVING.holidays.length).toBe(8);
    // the rite for becoming one family asks the child for a yes, and the parent gives a yes too
    expect(copy.KIN_WORDS.toChild.words).toContain("I ask for your yes");
    expect(copy.KIN_WORDS.fromChild.words).toMatch(/^Yes\./);
    expect(copy.KIN_WORDS.fromParent.words).toContain("I say yes too");
  });
});

describe("welcoming a child, learning, who I hope to meet and the ruling bodies", () => {
  const mine = () => under(ALL, /^copy\.(CHILD|LEARN|WHO_MEET|RULING|SETTINGS_MORE|TAKEN_DOWN)(\.|$)/);

  it("has strings to check", () => {
    expect(mine().length).toBeGreaterThan(60);
  });

  it("tells each card as the books' teaching in a sentence or two, with a book and chapter", () => {
    for (const c of [copy.CHILD.first, copy.CHILD.places, copy.CHILD.birth, copy.CHILD.walk, copy.LEARN.skills, copy.LEARN.show]) {
      expect(c.text.startsWith("In the books")).toBe(true);
      expect(c.text.split(/(?<=\.)\s/).length).toBeLessThanOrEqual(3);
      expect(c.source.length).toBeGreaterThanOrEqual(1);
      for (const s of c.source) expect(s).toMatch(/^Book \d/);
    }
    expect(copy.WHO_MEET.source[0]).toContain("Why does love come and go?");
  });

  it("makes no health claim and no claim about a child's growth, and never calls the cards advice", () => {
    expect(hits(mine(), ["heal", "cure", "prevent", "proven", "guarantee", "scientific", "disease", "illness", "healthy", "health ", "milestone", "develop", "hospital", "placenta", "drug", "intervention", "telegony", "virgin"])).toEqual([]);
    expect(copy.CHILD.birth.care).toContain("one voice among the many a family listens to");
    expect(copy.CHILD.birth.care).toContain("I give no medical advice");
    expect(copy.CHILD.birth.care).toContain("Your midwife or doctor is the one to talk with about the birth itself.");
    expect(copy.RULING.care).toContain("matter of belief");
  });

  it("keeps a land design free of the word wedding in everything it can read here", () => {
    expect(hits(mine(), ["wedding", "beloved", "goddess", "elders", "marry", "bride"])).toEqual([]);
    expect(mine().filter((s) => /\bGod\b/.test(s.text)).map((s) => s.path)).toEqual([]);
  });

  it("keeps the books' name for the ancient people inside the canon panels, and the school chapter cited there", () => {
    expect(hits(ALL.filter((s) => !inPanel(s.path)), ["vedruss"])).toEqual([]);
    expect(canon.SCHOOL_PANEL.source[0]).toContain("in the Vedruss school");
    expect(copy.LEARN.skills.source.join(" ")).not.toMatch(/vedruss/i);
  });

  it("words the kept notes so that each begins with its own words, and the line the design's people see is exact", () => {
    for (const p of [copy.CHILD.first.prefix, copy.CHILD.places.cotPrefix, copy.CHILD.places.playPrefix, copy.CHILD.birth.prefix, copy.CHILD.walk.prefix, copy.LEARN.skills.skillPrefix, copy.LEARN.skills.teacherPrefix]) {
      expect(p.endsWith(":")).toBe(true);
    }
    expect(copy.TAKEN_DOWN).toBe("This design is no longer shared. If you wonder why, write to me, Rye.");
    expect(copy.TAKEN_DOWN_BEFORE).toBe("This design is no longer shared. Write to Rye if you wonder why.");
    expect(copy.SETTINGS_MORE.report).toContain("report");
    expect(copy.SETTINGS_MORE.report).toContain("I read each report");
  });

  it("tells what the books say of plants and the sky, and names the story and the herbal the tags come from", () => {
    const t = canon.RULING_PANEL.paraphrase.join(" ");
    // the story added in 2021 gives plants to the Sun and the Moon; no book gives any to another body
    expect(t).toContain("science does not confirm it");
    expect(t).toContain("an English herbal of 1653");
    expect(t).toContain("The tags in this app follow that story where it names a plant.");
    expect(copy.RULING.text).toContain("In a story added to Book 1 in 2021");
    expect(copy.RULING.text).toContain("An English herbal of 1653");
    // no claims of effect are repeated from any chapter: no light measured, no marriage kept loving, no cure
    expect(t).not.toMatch(/ten times|marriage|frequency|medicine|heal|cure|tonic|energy/i);
  });
});
