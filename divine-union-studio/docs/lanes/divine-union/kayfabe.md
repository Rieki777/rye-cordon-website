# Kayfabe: the rules

Kayfabe is the line between satire and fraud. The characters never break
it on camera. The system never crosses it in the real world.

Only Rye edits this file.

## The principle

The characters may claim anything and pitch any price. The business only
ever sells things people knowingly buy: tickets, merch, memberships, comedy
products, and the real services listed in `docs/lanes/divine-union/real-offers.md`. No one
who sincerely believes the bit is ever sold the bit.

## Red flags (shown first on the review card)

Rye, 2026-09-25: no flag blocks Approve. It's all parody. Flags tell the
reviewer what to look at; they never stop a clip.

| flag | trigger | why |
|------|---------|-----|
| `health_claim` | cure, heal (a named condition), cancer, medication, "stop taking", diagnosis, treatment, "instead of a doctor", pregnancy, mental illness by name | Platform policy and real harm. Satire is no defense once it's a 9-second clip out of context. |
| `financial_instruction` | "send money to", a real payment handle, a real dollar amount attached to a real link, "invest", "guaranteed return" | Fraud line |
| `minor` | any person under 18 in frame or in a comment thread | Never |
| `real_person_target` | a named real guru, influencer, or private individual as the butt of the bit | Defamation |
| `emergency` | suicide, self-harm, crisis, "want to die", abuse, in transcript or comments | Route to Rye immediately, never in character |

**Every health-type claim is absurd in kind (Rye, 2026-11-17; added on
Rye's instruction).** Never a real named condition, a medication, or "stop
taking". Claims about auras, fields, lifetimes and cosmic paperwork are
fine ("your aura is overdue", "your field has been re-filed"). The
`health_claim` triggers above are unchanged and still flag on every card:
that is platform policy and real harm.

## Yellow flags (shown on the review card)

| flag | trigger | required handling |
|------|---------|------------------|
| `money_mention` | any price, "pay", "invest", "abundance exchange" | Every price clears the absurdity floor (below); no `#satire`, no explicit tell (Rye, 2026-11-17, edited on Rye's instruction); can never auto-publish, always hits the review card |
| `price_too_plausible` | a price said or captioned under `DU_PRICE_FLOOR_USD` ($11,111 by default), in a normal unit | Raise it, or make its unit or duration absurd. Rye decides; it never blocks Approve (Rye, 2026-11-17) |
| `pseudo_medical` | "energy", "field", "frequency", "toxins", "cleanse" without a named condition | Fine, but never pair with a real health hashtag |
| `religious_target` | a named real religion or its practices | Punch at grift, not at faith; reviewer checks |
| `audience_deception` | a clip where a real audience member appears to believe | Face blur unless releases are on file; never mock them in caption |
| `partner_consent` | the partner performer says anything personal, not in character | Rye confirms before publish |

## The absurdity floor

Rye, 2026-11-17 (edited on Rye's instruction): the absurdity is the tell. It
is so ridiculous that it's clearly satire, and every price is so high it
would have to be satire. Never say "comedy" anywhere viewers see. Viewers
should keep wondering whether it's serious.

Every price a clip says or captions clears the floor in one of three ways:

- **The amount:** at least `DU_PRICE_FLOOR_USD` ($11,111 by default).
  "Field Adjacency from $111,111."
- **An absurd unit:** per aura, per lifetime, per past life, per breath,
  per incarnation, per soul, per heartbeat, per chakra, or in "abundance
  units" (or gratitude units). "$400. Per aura."
- **An absurd duration:** a count of lifetimes, incarnations, eons,
  millennia or centuries, or hours and days paired with proximity. "$40.
  Four hours, you sit near us."

A price under the floor in a normal unit ("$40", "$40 an hour") is flagged
`price_too_plausible` on the card. The code reads dollar amounts ("$40",
"forty dollars"); a bare number ("four hundred. Per aura.") the story brain
judges itself.

## Community routing

The in-character reply bot only answers `play_along` and `question`.
Everything below goes to Rye with a suggested out-of-character reply and no
automated response:

- `sincere_belief`: someone appears to actually believe. Reply gently, out
  of character, and point to the real offers or nothing.
- `distress`: reply out of character with care, offer resources, never
  in character.
- `money_intent`: "how do I book", "where do I pay", "take my money". Out
  of character: "This is satire. Nothing in our videos is for sale. Here is
  what we actually offer." (Rye, 2026-11-17: never "comedy"; the reply
  stays honest.)
- `press_or_collab`: Rye decides.
- `hostile`: no reply unless Rye chooses.
- `minor`: no reply. Ever.

## The bio tell

Rye, 2026-11-17 (edited on Rye's instruction): the bio tell is the
account's in-world absurd bio line. Every account bio contains the string
in `KAYFABE_BIO_TELL` ("11,111 lifetimes together. Field Adjacency from
$111,111." by default; Rye can change it). The publisher (M3) refuses to
post without it. The line never says "comedy", and its own prices clear
the absurdity floor; the app refuses to boot otherwise. Its job is to be
so absurd that a platform reviewer, a journalist, or a confused viewer
reads it as satire in under five seconds, without the account ever saying
so. Divine Union never links to Rye's real identity; his character here is
"Brad Gardens".

## What kayfabe is not

It is not a reason to be timid. The characters should be more sincere,
more grandiose, and more expensive than any real guru. The rules above
exist so the comedy can go further, not less far.
