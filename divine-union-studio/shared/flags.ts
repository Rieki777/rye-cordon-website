// Mirrors the two tables in docs/lanes/divine-union/kayfabe.md. tests/unit/kayfabe.test.ts
// fails if the doc and this list disagree.
export const RED_FLAGS = ["health_claim", "financial_instruction", "minor", "real_person_target", "emergency"] as const;
export const YELLOW_FLAGS = [
  "money_mention",
  // Rye, 2026-11-17: a price under the absurdity floor (shared/absurdity.ts).
  "price_too_plausible",
  "pseudo_medical",
  "religious_target",
  "audience_deception",
  "partner_consent",
] as const;
export const FLAGS = [...RED_FLAGS, ...YELLOW_FLAGS] as const;
export type Flag = (typeof FLAGS)[number];

export const isRedFlag = (flag: Flag): boolean => (RED_FLAGS as readonly string[]).includes(flag);
