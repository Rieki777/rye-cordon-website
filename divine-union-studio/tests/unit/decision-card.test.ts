// Upgrades v2 item 3: the decision card's words and buttons, and the file's
// schema. Pure; the acceptance test (31-decisions) drives them on Telegram.
import path from "node:path";
import { describe, expect, test } from "vitest";
import { REPO_DOCS_DIR } from "../../shared/config.ts";
import { DECISIONS_FILE, DecisionsFile, loadDecisionsFile } from "../../shared/decisions.ts";
import {
  DECIDE_AT_ONCE,
  answeredCard,
  decideHeader,
  decisionCard,
  decisionsList,
  notePrompt,
  parseDecisionButton,
  type CardDecision,
} from "../../stations/05-review/decision-card.ts";

const GATE = "01JDECXS10N0000000000000AB";

const facebook: CardDecision = {
  question: "Should Divine Union go on Facebook?",
  context: "The social plan says no.",
  kind: "normal",
  options: [
    { key: "no", label: "No, not now" },
    { key: "yes", label: "Yes" },
  ],
  recommended: "no",
  answer: null,
  note: null,
};

describe("decisionCard", () => {
  test("the question, its context, a button per option with the recommended one marked, then Something else", () => {
    const card = decisionCard(facebook, GATE);
    expect(card.text).toBe("Should Divine Union go on Facebook?\nThe social plan says no.");
    expect(card.buttons).toEqual([
      [{ text: "No, not now (recommended)", data: `dc:${GATE}:no` }],
      [{ text: "Yes", data: `dc:${GATE}:yes` }],
      [{ text: "Something else", data: `dc:${GATE}:other` }],
    ]);
  });

  test("destructive and billing cards say so; option details are spelled out above the buttons", () => {
    const suno = decisionCard(
      { ...facebook, question: "Which Suno plan are you on?", context: null, kind: "billing", recommended: null, options: [{ key: "pro", label: "Pro" }, { key: "free", label: "Free", detail: "Free can't be used commercially." }] },
      GATE,
    );
    expect(suno.text).toBe("Which Suno plan are you on?\nThis one is about money.\nFree: Free can't be used commercially.");
    expect(suno.buttons.flat().map((b) => b.text)).toEqual(["Pro", "Free", "Something else"]);
    expect(decisionCard({ ...facebook, kind: "destructive" }, GATE).text).toContain("This one can't be undone later.");
  });

  test("every button's data fits Telegram's 64 bytes and parses back", () => {
    for (const b of decisionCard({ ...facebook, options: [{ key: "a-twenty-char-key-xx", label: "Long" }, { key: "b", label: "B" }] }, GATE).buttons.flat()) {
      expect(Buffer.byteLength(b.data)).toBeLessThanOrEqual(64);
      expect(parseDecisionButton(b.data)).toEqual({ gateId: GATE, option: b.data.split(":")[2] });
    }
    expect(parseDecisionButton(`g:${GATE}:a`)).toBeNull();
    expect(parseDecisionButton("dc:short:yes")).toBeNull();
  });

  test("an answered card shows the answer and nothing to tap; Something else shows his words", () => {
    expect(answeredCard({ ...facebook, answer: "no" })).toBe("Should Divine Union go on Facebook?\nAnswered: No, not now");
    expect(answeredCard({ ...facebook, answer: "other", note: "Only the Page, no posts" })).toBe("Should Divine Union go on Facebook?\nAnswered: Something else: Only the Page, no posts");
    expect(answeredCard({ ...facebook, answer: "yes", note: "but later" })).toContain("Answered: Yes. Note: but later");
    expect(notePrompt(facebook)).toBe("Your answer to: Should Divine Union go on Facebook?\nReply here with it.");
  });

  test("the /decide header says how many wait and how many more come after the first five", () => {
    expect(DECIDE_AT_ONCE).toBe(5);
    expect(decideHeader(0)).toBe("No decisions waiting.");
    expect(decideHeader(1)).toBe("1 decision waiting. Tap one answer on each.");
    expect(decideHeader(7)).toBe("7 decisions waiting. Here are 5; send /decide again for the other 2.");
  });

  test("/decisions lists the open ones and the recent answers", () => {
    expect(decisionsList([], [])).toBe("No decisions yet.");
    expect(decisionsList([facebook], [{ ...facebook, question: "Keep 3 clips?", options: [{ key: "yes", label: "Yes" }, { key: "no", label: "No" }], answer: "yes" }])).toBe(
      ["Open (1):", "- Should Divine Union go on Facebook?", "Answered lately:", "- Keep 3 clips? Yes", "/decide to answer them."].join("\n"),
    );
  });

  test("Rye's words have no em-dashes", () => {
    const all = [decisionCard({ ...facebook, kind: "destructive" }, GATE).text, decisionCard({ ...facebook, kind: "billing" }, GATE).text, decideHeader(7), notePrompt(facebook)].join("\n");
    expect(all).not.toContain("—");
  });
});

describe("the decisions file", () => {
  const base = { version: 1, decisions: [{ key: "du-facebook", kind: "normal", question: "Facebook?", options: [{ key: "no", label: "No" }, { key: "yes", label: "Yes" }], recommended: "no" }] };
  const withEntry = (over: Record<string, unknown>) => ({ ...base, decisions: [{ ...base.decisions[0], ...over }] });

  test("the seeded file parses: eighteen decisions, each with 2 to 4 options, button labels that fit a phone, no em-dashes", async () => {
    const file = await loadDecisionsFile(path.join(REPO_DOCS_DIR, DECISIONS_FILE));
    expect(file?.decisions.map((d) => [d.key, d.kind])).toEqual([
      ["seeds-handle-route", "destructive"],
      ["du-look-round-2", "normal"],
      ["du-facebook", "normal"],
      ["kayfabe-money-line", "normal"],
      ["test-fixture-clips", "normal"],
      ["month-1-platform-map", "normal"],
      ["suno-plan-tier", "billing"],
      ["bed-ai-label", "normal"],
      ["civics-threads-x", "normal"],
      ["music-video-singer", "normal"],
      ["du-world-merge", "normal"],
      ["du-cast", "normal"],
      ["du-names-on-camera", "normal"],
      ["du-course-prices", "normal"],
      ["du-products-line", "normal"],
      ["du-sacred-figures", "normal"],
      ["du-look-mystery-school", "normal"],
      ["du-bio-tagline", "normal"],
    ]);
    for (const d of file!.decisions) {
      const words = [d.question, d.context ?? "", ...d.options.flatMap((o) => [o.label, o.detail ?? ""])].join(" ");
      expect(words).not.toContain("—");
    }
  });

  test("refuses 1 or 5 options, a recommendation that isn't an option, a repeated key, an option called other, and an unknown lane", () => {
    expect(DecisionsFile.safeParse(base).success).toBe(true);
    expect(DecisionsFile.safeParse(withEntry({ options: [{ key: "no", label: "No" }] })).success).toBe(false);
    expect(DecisionsFile.safeParse(withEntry({ options: ["a", "b", "c", "d", "e"].map((k) => ({ key: k, label: k })) })).success).toBe(false);
    expect(DecisionsFile.safeParse(withEntry({ recommended: "maybe" })).success).toBe(false);
    expect(DecisionsFile.safeParse(withEntry({ options: [{ key: "other", label: "Other" }, { key: "yes", label: "Yes" }], recommended: "yes" })).success).toBe(false);
    expect(DecisionsFile.safeParse(withEntry({ lane: "tiktok" })).success).toBe(false);
    expect(DecisionsFile.safeParse(withEntry({ default: "no" })).success).toBe(false);
    expect(DecisionsFile.safeParse({ ...base, decisions: [base.decisions[0], base.decisions[0]] }).success).toBe(false);
  });
});
