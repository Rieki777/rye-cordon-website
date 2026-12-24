/*
 * One person, one line. A person who brings two stretches of one row holds two
 * claims, and every list that names the people bringing something (the
 * circle, the speech read from the mound, the plant list, print) names them
 * once, with their counts summed: "Karin brings 7", never "Karin brings 5,
 * Karin brings 2".
 *
 * Who a claim belongs to is a short opaque key (`ClaimView.who`), made on the
 * server from the claim's household or guest id. It is one-way: it names a
 * person within one design and cannot be turned back into the id it came
 * from, so it lets nobody act as anyone. Pure: no clock, no network.
 * No em-dashes.
 */

/** FNV-1a over a string, with a starting value, as an unsigned 32-bit number. */
function fnv(s: string, seed: number): number {
  let h = seed >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * The opaque key of whoever made a claim, for the partners' view. A household
 * is one line; a claim the couple entered for someone with no phone is that
 * person, by name (it carries the partner's own browser id, which every such
 * claim shares); anyone else is their browser's guest id. Salted with the
 * design's id, so the same person has different keys in different designs.
 */
export function claimantKey(planId: string, claim: { householdId?: string; guestId: string; byCouple?: boolean; name: string }): string {
  const src = claim.householdId ? `h:${claim.householdId}` : claim.byCouple ? `n:${claim.name.trim().toLowerCase()}` : `g:${claim.guestId}`;
  const s = `${planId}|${src}`;
  return `${fnv(s, 0x811c9dc5).toString(36)}${fnv(s, 0x9747b28c).toString(36)}`.slice(0, 12);
}

/** A short name for a design, for the pages of everyone but the couple: the same every time, and it can't be turned back into the design's id. */
export const designName = (planId: string): string => `d${fnv(`name|${planId}`, 0x811c9dc5).toString(36)}${fnv(`name|${planId}`, 0x9747b28c).toString(36)}`;

/** One person's claims, merged: the name to say, the sum of what they bring, and the claims behind it. */
export interface PersonLine<T> {
  /** the key the claims were merged by */
  key: string;
  /** the name of their first claim (the full name for the partners, a first name for others), or undefined when no name may be shown */
  name?: string;
  /** everything they bring, summed */
  qty: number;
  /** their claims, in the order given */
  claims: T[];
}

/** A claim's person, when no key function is given: the partners' `who`, else the claim itself. */
const defaultKey = (c: { id: string; who?: string }) => (c.who ? `w:${c.who}` : `c:${c.id}`);

/**
 * Merge a list of claims into one line per person, in the order each person
 * first appears, summing their counts. `keyOf` says who a claim belongs to;
 * by default the partners' `who`, so a list without it is never merged by
 * guesswork. A participant's own page can pass
 * `(c) => (c.mine ? "me" : c.who ?? c.id)`.
 */
export function onePerPerson<T extends { id: string; qty: number; name?: string; who?: string }>(claims: readonly T[], keyOf: (c: T) => string = defaultKey): PersonLine<T>[] {
  const out: PersonLine<T>[] = [];
  const at = new Map<string, PersonLine<T>>();
  for (const c of claims) {
    const key = keyOf(c);
    const line = at.get(key);
    if (line) {
      line.qty += c.qty;
      line.claims.push(c);
      if (!line.name && c.name) line.name = c.name;
      continue;
    }
    const fresh: PersonLine<T> = { key, qty: c.qty, claims: [c], ...(c.name ? { name: c.name } : {}) };
    at.set(key, fresh);
    out.push(fresh);
  }
  return out;
}
