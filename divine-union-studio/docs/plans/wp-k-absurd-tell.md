# WP K: the absurdity is the tell

*Plan, 2026-11-17. Rye's decision, in his words: "a mix between b and c
where it's SO ridiculous that it's clearly satire and all my pricing is
going to be so high it would have to be satire". Never say "comedy"
anywhere viewers see; viewers should keep wondering whether it's serious.
Divine Union never links to Rye's real identity; his character is "Brad
Gardens". Divine Union lane only.*

## What changes

1. **No explicit tell on captions.** `checkBrief` no longer requires
   `#satire` or "a comedy ministry" on a `money_mention` clip's captions,
   and `applyRequiredHandling` no longer appends `#satire`. `SATIRE_TELL`
   and `Handling.satireTell` go away. Em-dashes still become commas in
   every lane.
2. **The absurdity floor** (`shared/absurdity.ts`, no imports, so
   `config.ts` can use it too). A price is a dollar amount: `$40`,
   `$11,111`, `$2k`, `40 dollars`, `forty bucks`, `four hundred dollars`. A
   bare number with no currency ("four hundred. Per aura.") is not a price
   the code can see; the story brain is told the rule and flags those
   itself. A price clears the floor when any of these hold:
   - the amount is at least `DU_PRICE_FLOOR_USD` (default 11111);
   - an absurd unit follows it within a few words and before the next
     price: per aura, per lifetime, per past life, per breath, per
     incarnation, per soul, per heartbeat, per chakra, or "in abundance
     units" / "gratitude units";
   - an absurd duration follows it: a count of lifetimes, incarnations,
     eons, millennia or centuries, or any hours, days, weeks, months or
     years paired with proximity ("four hours, you sit near us", "in our
     field", "in our presence").
   Anything else is `price_too_plausible`, a new yellow flag. It is one of
   the lane's word triggers, so it runs wherever `money_mention` runs. The
   scan covers what the clip says (its transcript window) and what it
   captions (hook, titles, every platform caption); for the long-form, the
   whole transcript, its titles and its description. Its note names the
   price and where it was: `price_too_plausible: '$40' at 13.0s, under the
   $11,111 floor` or `... in the tiktok caption, under ...`. No flag blocks
   Approve.
3. **Config.** `DU_PRICE_FLOOR_USD` (positive number, default 11111) and
   `KAYFABE_BIO_TELL` (default "11,111 lifetimes together. Field Adjacency
   from $111,111."). Boot fails if the bio tell says "comedy" or carries a
   price under the floor. `bioHasTell(bio, tell)` is the check the M3
   publisher will run.
4. **Health claims stay hard-flagged, exactly as now.** The triggers don't
   change. `kayfabe.md` and the lane's `story-brain.md` add that every
   health-type claim is absurd in kind: never a real named condition, a
   medication or "stop taking"; auras, fields, lifetimes and cosmic
   paperwork are fine.
5. **Docs**, each change marked "(Rye, 2026-11-17)": `CLAUDE.md`
   non-negotiable 2, `kayfabe.md` (the money_mention row, the new flag row,
   the health rule, the bio tell section; this edit is Rye's instruction,
   noted at the change), `story-brain.md`, `voice.md`,
   `narrative-brief.md`, `docs/contract.md`, `PLAN.md`'s bio guard and env
   list, `.env.example`. The social plan's and visual brief's "a comedy
   ministry" lines get a pointer to the new rule.
6. **Unchanged:** the system never sells the fake services; sincere
   believers, distressed people and money intent route to Rye; minors get
   no reply. The suggested out-of-character reply to money intent and
   sincere belief keeps its honesty but drops the word "comedy" ("This is
   satire. Nothing in our videos is for sale."). Rye may want other words.

## Tests (written first)

New:
- a money_mention caption without `#satire` passes the contract;
- `$40` is flagged `price_too_plausible`, spoken and captioned;
- `$111,111`, "$400 per aura", "$40 in abundance units", "$40. Four hours,
  you sit near us" pass;
- health claims are still flagged (the existing trigger tests stay, plus
  one with an absurd price beside a health trigger);
- the contract still validates old briefs: a v1 brief and a brief whose
  captions carry `#satire` both pass;
- config: the defaults, an override, and a bio tell that says "comedy" or
  carries `$40` fails the boot; `bioHasTell`.

Existing tests that asserted the old rule, which Rye changed:
- `tests/unit/contract.test.ts` "money_mention captions carry #satire or
  the bio tell": now asserts the caption passes without it.
- `tests/unit/contract.test.ts` "a sincere lane's money mention needs no
  #satire": kept (still true), and the new Divine Union test sits beside it.
- `tests/unit/kayfabe.test.ts` "required handling: money captions get
  #satire, and em-dashes become commas": now asserts the caption is left
  as written, em-dashes still become commas.
- `tests/unit/kayfabe.test.ts` "a sincere lane's money captions never get
  #satire": folded into the one above (no lane gets `#satire` now).
- `tests/unit/story-brain.test.ts` "code adds #satire and drops em-dashes":
  now asserts only the em-dash fix and that no `#satire` is added.
- `tests/unit/lane-walls.test.ts` expected `#satire` in Divine Union's
  prompt: now expects the absurdity floor's wording.
- Fixture captions in `tests/helpers/builders.ts` (and the card, approve,
  long-form and audio-only tests that echo them) drop "a comedy ministry"
  and `#satire`, so the fixtures show the new rule.
