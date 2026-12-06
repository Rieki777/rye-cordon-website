# QA round routing table (R-23), opened 2026-12-06

Every finding from the QA audit lanes, where it goes, and why. The full reports are in the lanes' notes folder (`qa-N-*-report.md`); the ids below are theirs. Base for every finding: main `37da4a6`, live.

Verdicts: **FIX** (a fix lane does it), **ASK** (Rye's call; the default in brackets is what the lane builds unless he says otherwise), **HOLD** (waits for a named landing), **NOT** (not a finding, with the reason).

## Fix lanes and their file zones (no file in two zones)

| Lane | Zone | Holds |
|---|---|---|
| Fix-S | `shared/wedding/apply.ts` (the circle's limits only), `shared/wedding/types.ts` (`LIMITS` only), `server/**` (not `server/copy.test.ts`, `server/_core/vite.ts`, `server/_core/http.ts`, `server/storage.ts`), `package.json` and `pnpm-lock.yaml` | the server's limits, the reading's cap, unused doors, dependency bumps |
| Fix-W1 | the app's words: `client/src/components/wedding/**` except `plan/**` and `map/**`, `client/src/pages/wedding/**`, `shared/wedding/**` copy and demo files (not `apply.ts`, `types.ts`, `steps.ts`, `view.ts`, `outline.ts`, `healing.ts`, `land.ts`), `server/wedding/copy.test.ts`, `server/wedding/lint.test.ts` | every QA-4 finding inside the app |
| Fix-W2 | the main site: `client/src/pages/*.tsx` (not `pages/wedding`), `client/src/components/**` outside `wedding/`, `client/src/data/**`, `client/index.html`, `client/public/**`, `shared/pageMeta.ts`, `server/copy.test.ts`, and from 2026-12-06 01:35 UTC `server/_core/vite.ts`, `server/_core/http.ts`, `server/storage.ts` | QA-4 findings on the site's own pages, the Google Fonts dependency, and QA-1 and QA-3 findings on these files as they arrive |
| Lane 4 (not a QA lane) | `client/src/components/wedding/plan/**`, `client/src/components/wedding/map/**`, the shape and outline files, `scripts/e2e-tools.mjs`, `scripts/e2e-kit.mjs` | PR 64, PR 62, PR C. Words found in its files wait for it to land |

Seam: Fix-S and PR 62 both change `shared/wedding/apply.ts` (Fix-S: the counts in `claim.add`, `journal.add`, `note.reply`, offers and rhymes; PR 62: R-21's refusal of a healing whole as a gift, in the same claim and offer steps). Fix-S lands first, with its hunks as small as it can make them; lane 4 rebases PR 62 onto it.

## QA-2, security and privacy (2 high, 5 med, 4 low, 10 not measured)

| Id | Sev | Finding (harm) | Verdict |
|---|---|---|---|
| QA2-01 | HIGH | released gift claims still count toward the 3000 cap: a guest link can kill a wedding's registry for good | FIX, Fix-S |
| QA2-02 | HIGH | guests can fill the journal's 3000 and lock the partners out of their own notes | FIX, Fix-S |
| QA2-03 | MED | the circle can fill rhymes, offers and photos for everyone | FIX, Fix-S |
| QA2-04 | MED | map-note replies have no ceiling; no byte ceiling on a design | FIX, Fix-S |
| QA2-05 | MED | `contact.submit` (no caller) and `newsletter.subscribe` have no limit; contact mails Rye through the same Resend key as sign-in links | FIX, Fix-S (delete `contact.submit`; a limit on the newsletter) |
| QA2-06 | MED | one person can spend the site-wide daily budgets for plant and weather lookups (read) | FIX, Fix-S (a per-address budget beside the per-design one) |
| QA2-07 | MED | no site-wide ceiling on stored bytes (read) | FIX, Fix-S (per-address daily bytes on `/photo` and `/image`; a lower per-design photo cap) |
| QA2-08 | LOW | one secret signs everything, no rotation | FIX if cheap (a separate secret for the inbox, switch and take-down tokens, falling back to the old one so nothing breaks); otherwise listed for Rye |
| QA2-09 | LOW | the quest's "link" can be any text and becomes an `href` | FIX, Fix-S |
| QA2-10 | LOW | Google Fonts on every page, private ones included | FIX, Fix-W2 (self-host; also speed and the e2e page-load timeouts, lane 4's note) |
| QA2-11 | LOW | advisories in dependencies | FIX, Fix-S (bump express, the AWS SDK, drizzle-orm; full gates) |
| R-25 | - | the reading's site cap 60 → 12 a day | FIX, Fix-S; plus 3 a day per address in memory (QA-2's suggestion, coordinator's default, told to Rye) |

## QA-4, the words (2 high, 10 med, 14 low, 14 not read)

| Id | Sev | Finding | Verdict |
|---|---|---|---|
| QA4-01 | HIGH | /book says "Sent. Check your inbox" and nothing is sent | FIX, Fix-W2 (the words: the PDFs are right there; an honest failure). ASK whether he uses the newsletter list at all [default: keep the sign-up, true words] |
| QA4-02 | HIGH | /journey dates the travel 2012 to 2014 "after serving", against his bio's 2014 homecoming | R-26, the default: the card says 2014 and the Heart Collaborative card follows → Fix-W2 |
| QA4-03 | MED | "Bringing 4 of dig the pond" | FIX, Fix-W1 |
| QA4-04 | MED | footer Join and blog Subscribe fail silently | FIX, Fix-W2 |
| QA4-05 | MED | "No signal just now. Your printed pages have everything you need." on every failure | FIX, Fix-W1 |
| QA4-06 | MED | "That one is for the couple to do." said to land designs | FIX, Fix-W1 |
| QA4-07 | MED | non-plants counted as plants; "1223" without its comma | FIX, Fix-W1 |
| QA4-08 | MED | "I" means the app in one line and the person in the next | FIX, Fix-W1 |
| QA4-09 | MED | /sources points at a count the home page no longer shows | FIX, Fix-W2 |
| QA4-10 | MED | "this phone", "this browser", "this device" for one place, said to desktop readers | FIX, Fix-W1 (its zone); strings in `plan/**` and `map/**` listed for lane 4 |
| QA4-11 | MED | /book invites to "The Quest", which is nowhere | ASK [default: "Want to write one? Write to me." linking /contact] → Fix-W2 |
| QA4-12 | MED | jargon with no help in the charts, the together view, the place stage | FIX, Fix-W1 |
| QA4-13 to 15, 20, 21, 23, 26 | LOW | refusals with numbers in words; Dry and Arid; the elder's list; 2.47 and 2.5 acres; one act, several words; "Coloured"; praise in the third person in the sample | FIX, Fix-W1 |
| QA4-16, 17, 19, 22, 24, 25 | LOW | "Speaking & Media"; "Field Notes" for three things; hyphens; title case mixed; two buttons to one address; a card promising a draft document | FIX, Fix-W2 (25: retitle the card unless he has the draft) |
| QA4-18 | LOW | emoji left on the Media page's filters | ASK [default: they follow R-2 and go] → Fix-W2 |
| Rye's choice | - | Hypha "proved"; founder wording; /anastasia's "not X but Y"; NeighbourGood spelling; the blog's food claim; health lines on his coaching pages; a price label in his own mail | ASK, listed for him; default: leave as they are |

## QA-1, routes, links, pictures, share cards (0 high, 2 med, 9 low, 11 not measured)

| Id | Sev | Finding | Verdict |
|---|---|---|---|
| QA1-01 | MED | `/Games` and any route typed with a capital: the server says 404 "Page not found" (tab title, chat preview, search) while the app draws the page | FIX, Fix-W2 (a 301 to the lower-case path for fixed segments, slugs left exact) |
| QA1-02 | MED | pictures many times their box: a 754 KB icon at 40 px, 1 MB cards and backgrounds, 1 to 1.5 MB book spreads, a `-sm` version existing and unused | FIX, Fix-W2 |
| QA1-03 | LOW | every blog post and both books share with the same village picture | FIX, Fix-W2 |
| QA1-04 | LOW | sitemap misses `/speaking/one-sheet`; dates stale | FIX, Fix-W2 |
| QA1-05 | LOW | an unknown shared design or settlement answers 200 with an indexable card | FIX, Fix-W2 (404 or at least noindex when the lookup finds nothing) |
| QA1-06 | LOW | the sample wedding's stage is blank for 8 to 15 s with nothing saying so | FIX, Fix-W1 (`pages/wedding`), a marked waiting state that the e2e `ready()` already understands |
| QA1-07 | LOW | four legacy pictures are WebP served as JPEG or PNG | FIX, Fix-W2 (`server/storage.ts` sends the true type) |
| QA1-08 to 10 | LOW | long card titles; a mistyped book address reads as "not on the shelf yet"; two theme colours | FIX, Fix-W2 (the theme colour of `index.html` wins) |
| QA1-11 | LOW | stored files ignore Range requests (the 3.2 MB PDF) | FIX, Fix-W2 |
| passed on | - | `/inbox` has a canonical and no `noindex` | FIX, Fix-W2 |
| passed on | - | `/health` names the store; `/api/reel` lists views and likes | NOT: nothing private (the counts are shown on the Media page) |
| passed on | - | a blog card title "ONC: A New Coin for a New Society: A Solution for UBI…" against his no-UBI-claim rule | ASK [default: leave his archive as it is] |

## QA-3, accessibility and speed (0 high, 5 med, 11 low, 12 not measured)

| Id | Sev | Finding | Verdict |
|---|---|---|---|
| QA3-01 | MED | on a phone a thing's panel covers the screen but focus and screen-reader order stay on the list behind it | HOLD for lane 4 (`plan/DetailSheet.tsx`, `ItemPanel.tsx`, `DesignStage.tsx`), after PR C |
| QA3-02 | MED | the household's "Skip the map" link sits outside the zoomed map: focus lands on nothing visible | HOLD for lane 4 (`map/overlays.tsx`), after PR C |
| QA3-03 | MED | gold and brown section labels at 1.9 to 3.8:1 on cream and on panels over paintings | FIX, Fix-W2 third PR (the uses on light grounds; a token change only if every use is measured) |
| QA3-04 | LOW | 9 px tagline, 11 px nav buttons and eyebrows on every page | FIX, Fix-W2 third PR |
| QA3-05 | LOW | Media page: five videos all named "Play ReGen Civics: Open Session"; 135 Tab stops and no way past | FIX, Fix-W2 third PR |
| QA3-06 | LOW | the charts' tab bars ignore Home and End | FIX, Fix-W1 second PR (`love/Charts.tsx`, `love/Practice.tsx`, `pages/wedding/Library.tsx`) |
| QA3-07 | LOW | "Skip the map" is 88 by 22 px | HOLD for lane 4 (`map/overlays.tsx`) |
| QA3-08 | LOW | the sky ship's tag still moves under reduced motion | NOT: kept on purpose in `index.css`, finite and small |
| QA3-S1 | MED | about 500 KB of Google Fonts, 8 families, on every page behind a blocking stylesheet | FIX, Fix-W2 PR 65 (to verify it covers all 8 families, not 2) |
| QA3-S2 | MED | phone-class CPU: the home page blocks taps for about 4 times as long as on desktop | OPEN after PR 70: profiled, 944 ms blocking on main and 965 on the branch, the cost is the first render of about 1,200 elements (not animations, not the shader); the fix is mounting the lower sections later, which touches the trail's pin measuring: a lane of its own, for the closing list; was: FIX, Fix-W2 third PR, measure first (`Home.tsx`, `ScrollPainting.tsx`, `DayArc.tsx`; `LiveGameStrip.tsx` is imported nowhere) |
| QA3-S3 | LOW | layout shift of 0.10 on every text page: the footer shows during the loading fallback and drops away | FIX, Fix-W2 third PR (`client/src/App.tsx` joins its zone) |
| QA3-S4 to S6 | LOW | home and Media load every blog post's text; Media pulls 1.1 MB of paintings; Story loads avatars at full size | FIX, Fix-W2 third PR |
| QA3-S7 | LOW | designer first load 2 MB, five palette pictures of 118 to 144 KB | HOLD for lane 4 after PR C: re-encoding the atlases visibly degrades the sprites (Fix-W2, PR 70); the fix is loading each atlas when its tab opens, in `plan/**` |

## Not yet in

- `scripts/a11y.mjs` checks WCAG 2.1 only, drops moderate and minor, and covers no keyboard, no target size, no zoom, no print view (QA-3). A gap in the gates, not a defect a person meets: for the closing decision list.
- Wave B (QA-5 to 7): waits for PR 64, PR 62 and PR C.

## Non-findings

- QA-2's "clean" list stands as measured (roles 190 of 190, links as 144-bit keys, the reading sends no birth data, headers, cookies, static serving, the built client carries no server name).
- An unknown `/api/...` path answering the site's HTML with 404 (QA-2 for QA-1): to be judged by QA-1.
