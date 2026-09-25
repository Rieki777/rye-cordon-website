# Kayfabe: the rules

Kayfabe is the line between satire and fraud. The characters never break
it on camera. The system never crosses it in the real world.

Only Rye edits this file.

## The principle

The characters may claim anything and pitch any price. The business only
ever sells things people knowingly buy: tickets, merch, memberships, comedy
products, and the real services listed in `docs/real-offers.md`. No one
who sincerely believes the bit is ever sold the bit.

## Hard blocks (no Approve button, Override requires typed phrase)

| flag | trigger | why |
|------|---------|-----|
| `health_claim` | cure, heal (a named condition), cancer, medication, "stop taking", diagnosis, treatment, "instead of a doctor", pregnancy, mental illness by name | Platform policy and real harm. Satire is no defense once it's a 9-second clip out of context. |
| `financial_instruction` | "send money to", a real payment handle, a real dollar amount attached to a real link, "invest", "guaranteed return" | Fraud line |
| `minor` | any person under 18 in frame or in a comment thread | Never |
| `real_person_target` | a named real guru, influencer, or private individual as the butt of the bit | Defamation |
| `emergency` | suicide, self-harm, crisis, "want to die", abuse, in transcript or comments | Route to Rye immediately, never in character |

Override phrase: `I HAVE READ THE FLAG AND I ACCEPT IT` typed in full.
Overrides are logged with `source_id`, flag, and timestamp.

## Soft flags (shown on the review card, Approve still allowed)

| flag | trigger | required handling |
|------|---------|------------------|
| `money_mention` | any price, "pay", "invest", "abundance exchange" | Caption must include `#satire` or "a comedy ministry"; can never auto-publish, always hits the review card |
| `pseudo_medical` | "energy", "field", "frequency", "toxins", "cleanse" without a named condition | Fine, but never pair with a real health hashtag |
| `religious_target` | a named real religion or its practices | Punch at grift, not at faith; reviewer checks |
| `audience_deception` | a clip where a real audience member appears to believe | Face blur unless releases are on file; never mock them in caption |
| `partner_consent` | the partner performer says anything personal, not in character | Rye confirms before publish |

## Community routing

The in-character reply bot only answers `play_along` and `question`.
Everything below goes to Rye with a suggested out-of-character reply and no
automated response:

- `sincere_belief`: someone appears to actually believe. Reply gently, out
  of character, and point to the real offers or nothing.
- `distress`: reply out of character with care, offer resources, never
  in character.
- `money_intent`: "how do I book", "where do I pay", "take my money". Out
  of character: "This is a comedy show. Here is what we actually offer."
- `press_or_collab`: Rye decides.
- `hostile`: no reply unless Rye chooses.
- `minor`: no reply. Ever.

## The bio tell

Every account bio contains the string in `KAYFABE_BIO_TELL` ("a comedy
ministry" by default). The publisher refuses to post without it. Do not
make it clever. Its job is to be findable by a platform reviewer, a
journalist, or a confused viewer in under five seconds.

## What kayfabe is not

It is not a reason to be timid. The characters should be more sincere,
more grandiose, and more expensive than any real guru. The rules above
exist so the comedy can go further, not less far.
