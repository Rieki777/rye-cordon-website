// The Divine Union pre-post checklist (upgrades v2 item 5). Pure. Each of a
// Divine Union item on the "post today" list carries it, worked out from the
// package itself where the code can see it:
//
//   the bio      the account's bio passed /bio against the tell in force now
//                (KAYFABE_BIO_TELL); the code can't read a bio, so Rye pastes it
//   AI label     on when the package says so (computed, never typed)
//   no tell      nothing viewers read names the joke (the package lint ran too)
//   no Rye       nothing names or links to Rye's real identity (Brad Gardens here)
//   not for sale nothing books, takes payment, gives contact details or links:
//                Divine Union is not booking (2026-11-21), so no link passes
import { tellsIn } from "../../shared/absurdity.ts";
import { identityIn, sellingIn } from "../../shared/kayfabe.ts";
import type { PackageFields } from "../../shared/packages.ts";
import type { BioCheck } from "../../shared/posting.ts";
import { hasLintErrors } from "../16-package/lint.ts";

export type CheckLine = { ok: boolean; text: string };

export type ChecklistInput = {
  fields: Pick<PackageFields, "title" | "description" | "hashtags" | "first_comment" | "alt_text" | "ai_label">;
  lint: readonly string[];
  /** The account's (or the lane's) last passing /bio, or null. */
  bio: BioCheck | null;
  /** KAYFABE_BIO_TELL now. */
  tell: string;
  /** "TikTok": the account the bio belongs to. */
  account: string;
  timeZone: string;
};

/** What viewers read, by field. */
function viewerText(f: ChecklistInput["fields"]): [field: string, text: string][] {
  return (
    [
      ["title", f.title ?? ""],
      ["caption", f.description],
      ["hashtags", f.hashtags.join(" ")],
      ["first_comment", f.first_comment ?? ""],
      ["alt_text", f.alt_text ?? ""],
    ] as [string, string][]
  ).filter(([, t]) => t.trim() !== "");
}

const day = (iso: string, timeZone: string): string => new Date(iso).toLocaleDateString("en-US", { timeZone, month: "short", day: "numeric" });

export function divineUnionChecklist(input: ChecklistInput): CheckLine[] {
  const { bio, tell } = input;
  const bioLine: CheckLine =
    bio && bio.tell === tell
      ? { ok: true, text: `Bio carries the tell (checked ${day(bio.at, input.timeZone)})` }
      : bio
        ? { ok: false, text: `Bio was checked against an old tell. Paste it again: /bio du ${input.account.toLowerCase()} <bio>` }
        : { ok: false, text: `Bio not checked yet. Paste the ${input.account} bio: /bio du ${input.account.toLowerCase()} <bio>` };
  const texts = viewerText(input.fields);
  const tells = [...new Set(texts.flatMap(([, t]) => tellsIn(t)))];
  const who = [...new Set(texts.flatMap(([, t]) => identityIn(t)))];
  // Nothing is offered (2026-11-21), so no link is allowed, not even one real-offers.md lists.
  const sells = texts.map(([field, t]) => sellingIn(t, { allowedLinks: [] }, field === "first_comment")).find((x) => x !== null) ?? null;
  return [
    bioLine,
    input.fields.ai_label ? { ok: true, text: "AI label on" } : { ok: true, text: "AI label off: nothing in it is generated" },
    tells.length || hasLintErrors(input.lint)
      ? { ok: false, text: tells.length ? `The words name the joke: ${tells.map((t) => `"${t}"`).join(", ")}` : "The package lint has an error: fix it in the review room" }
      : { ok: true, text: "No caption tell (the package lint passed)" },
    who.length ? { ok: false, text: `Names Rye: ${who.map((w) => `"${w}"`).join(", ")}. He is Brad Gardens here` } : { ok: true, text: "No link to Rye" },
    sells ? { ok: false, text: `Offers something: it ${sells}. Divine Union isn't booking` } : { ok: true, text: "Nothing for sale" },
  ];
}

/** The checklist as the card shows it. */
export function checklistText(lines: readonly CheckLine[]): string {
  return ["Before you post (Divine Union):", ...lines.map((l) => `${l.ok ? "OK" : "CHECK"}  ${l.text}`)].join("\n");
}
