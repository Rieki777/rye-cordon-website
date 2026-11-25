# The wedding rite: build contract

Read this, then `docs/plans/vedic-wedding-rite-spec.md`, then everything in `shared/wedding/`.
The spec says what to build. This file says how the parts fit, and the rules every lane follows.

## The parts

| Part | Files | Owner |
|---|---|---|
| Shapes | `shared/wedding/types.ts`, `steps.ts`, `terms.ts`, `stages.ts`, `geometry.ts` | lead (do not edit; ask for a change) |
| The rules of change | `shared/wedding/apply.ts`, `view.ts` | lane A |
| Server | `server/wedding/*` | lane A |
| Plants and land rules | `shared/wedding/plants.ts`, `land.ts`, `demo.ts`, tests in `server/wedding/land*.test.ts`, `plants.test.ts`, `demo.test.ts` | lane B |
| Words | `shared/wedding/copy.ts`, `canon.ts`, `server/wedding/copy.test.ts` | lane H |
| Map and kit | `client/src/components/wedding/map/*`, `kit/*`, `client/src/styles/wedding.css` | lane K |
| Client store | `client/src/components/wedding/store.tsx` | lead |
| Screens | `client/src/components/wedding/{journey,plan,circle,day,ring}/*`, `client/src/pages/wedding/*` | wave 2 lanes |
| Wiring | `client/src/App.tsx`, `shared/pageMeta.ts`, `server/_core/*`, `scripts/*`, `.github/*`, `client/public/robots.txt` | lead |

One writer per file. If you need a change in a file you do not own, do not make it: say so in your
final report, with the exact change you need.

## Rules for every lane

- **Tests live under `server/`** (vitest only picks up `server/**/*.test.ts`). Put wedding tests in
  `server/wedding/`. Run `pnpm check` (types) and `pnpm test` before you finish. Both must pass.
- **Copy rules.** `server/copy.test.ts` scans every string in `client/src` and `shared`:
  - No em dashes or en dashes anywhere, in code, comments or strings.
  - American spelling.
  - Never use: delve, tapestry, foster, leverage, vibrant, crucial, groundbreaking, transformative,
    testament to, beacon, unleash, seamless, robust, comprehensive, cutting-edge, empower, utilize,
    embark, "join us on", "be part of something", "together we can", "what if", "not just X but Y".
  - Plain, warm, short sentences. Inside a wedding the voice is the couple's ("we"), or a calm
    guide speaking to them ("you"). No exclamation marks. No emoji.
- **God and Goddess.** Never write bride, groom, husband, wife, he or she for the partners. Ask
  `shared/wedding/terms.ts` (`who`, `coupleTitle`, `beloved`, `openingWords`, `togetherWords`).
- **No money.** No prices, payment links, funds or shop links anywhere.
- **No health claims.** Nothing we write says a practice heals, cures, prevents or is proven.
- **Privacy.** Emails are never shown to guests and never printed. User text is always rendered
  as plain text, never as HTML.
- **Accessibility.** Real `<button>`, `<a>`, `<label>` and `<input>`. Every control reachable by
  keyboard with a visible focus ring. Touch targets at least 44 px. Text contrast at least 4.5 to
  1 (gold `#B8741A` is for fills and borders only, never for text). Respect
  `prefers-reduced-motion`. The site runs axe on every page and fails on serious issues.
- **Phones first.** Every screen works at 390 px wide. No horizontal page scroll.
- **Styling.** Tailwind v4 utility classes, plus the `wr-` classes from
  `client/src/styles/wedding.css` (lane K). Do not edit `client/src/index.css`.
- **No new packages** without asking. React 19, wouter, zod, lucide-react and nanoid are there.
- **Comments.** Each file opens with a short block comment saying what it is, the way the
  existing files do. Comments explain why, in plain words.
- **Commit your work** on your branch when done, with a clear message. Do not push, do not open a
  PR, do not merge. End your final report with: files changed, what you verified and how, and
  anything you could not finish or were unsure about.

## The look (from the mockups)

| Token | Value | Use |
|---|---|---|
| paper | `#FBF6EA` | page ground |
| card | `#FFFDF6` | cards, sheets |
| ink | `#2B2419` | text |
| soft ink | `#4A3F30` | secondary text |
| label | `#5C4A2E` | small caps labels |
| forest | `#2F5236` | primary buttons, selected |
| leaf | `#4F7A3A` | progress, good notes |
| river | `#2C6464`, deep `#1F4A4A` | handwriting, helpful notes |
| gold | `#B8741A` (fills and borders only), wash `#FFF4C9`, pale `#FFF9E3` | the current thing, wishes, offers |
| line | `#E2D6BC`, strong `#B9A77F` | borders |
| sage wash | `#E4EDD6` | selected rows |

Type: Newsreader (headings and body), IBM Plex Mono (small uppercase labels), Caveat (handwritten
asides and guests' words). All three are already loaded by the site.

## HTTP (lane A builds it, the client store calls it)

All routes are under `/api/w`, take and return JSON, and carry these headers on every answer:
`X-Robots-Tag: noindex, nofollow, noarchive`, `Referrer-Policy: no-referrer`,
`Cache-Control: no-store`.

**Sessions.** A wedding link is `https://multiplayer.earth/w#<key>`. The browser never sends the
part after `#`. The page posts the key once to `/api/w/open` and gets a cookie:

- cookie name `mpe_w_<sid>`, where `sid` is the first 10 characters of base64url(sha256(key))
- value: a signed JWT (HS256, `ENV.cookieSecret`, same fallback as `server/voiceQuest.ts`) with
  `{ wid, kind, role, seat?, hid?, gid, gen }`
- `HttpOnly`, `SameSite=Lax`, `Secure` in production, `Path=/api/w`, 180 days
- every later request names its session with the header `X-Wedding: <sid>`. A changing request
  without that header is refused (this is the cross-site guard). The client never sends a
  wedding id.
- a session dies when its link is replaced: the JWT's `gen` must equal the current number in
  `priv.gens`.

**Keys.** `key = base64url(HMAC-SHA256(secret, "<wid>|<kind>|<id>|<gen>")).slice(0, 24)`, where
kind is `a`, `b`, `invite`, `elder`, `guest` or `hh` (id = household id, else empty). So the
server can always show a partner their links again without storing any key. The lookup object is
`weddings/keys/<sha256 hex of key>.json` = `{ wid, kind, id?, gen }`.

| Route | Who | In | Out |
|---|---|---|---|
| `POST /api/w` | anyone | `{ a: {word, name?}, b: {word, name?}, ownWords?, email?, company?, startedAt? }` (`company` is a honeypot and must be empty) | `{ sid, view, links }` and the cookie for seat a |
| `POST /api/w/open` | anyone | `{ key }` or `{ magic }` | `{ sid, view }` and the cookie. An `invite` key seats partner b once, and from then on that browser holds seat b. A household key stamps `openedAt` the first time |
| `POST /api/w/magic` | anyone | `{ email }` | always `{ ok: true }`. If the email belongs to a partner, mail them a link `/w#m.<token>` good once, for 30 minutes |
| `GET /api/w/me` | session | optional `?v=<plan>.<circle>.<day>.<after>` | the `View`, or 204 when all four versions match |
| `POST /api/w/do` | session | one `Step` (see `shared/wedding/steps.ts`) | `{ view, id? }`, or `{ deleted: true }` |
| `GET /api/w/links` | partner | | `Links` |
| `POST /api/w/report` | session | `{ reason }` | `{ ok: true }`, and an email to Rye with the wedding id, the role, the reason and a signed switch link |
| `GET /api/w/export` | partner | | everything as one JSON download |
| `GET /api/w/switch?t=` | Rye's signed link | | switches a wedding off or on; answers with a tiny plain page |

Errors are `{ error: code }` with: 400 `bad`, 401 `closed` (no session, or its link was replaced),
403 `not-allowed` or `not-yours`, 404 `not-found`, 409 `taken`, `full` or `has-claims`,
423 `resting`, 429 `slow-down`.

**Limits, per address, in memory:** 5 new weddings an hour, 60 claims plus offers plus rhymes an
hour, 5 sign-in emails an hour, 600 steps an hour per wedding.

**Deleting.** `delete.ask` deletes at once when the other partner never joined. Otherwise it
records the ask, both partners see it, and the server deletes the wedding three days later
(checked whenever the wedding is touched, and on an hourly sweep). `delete.cancel` is for the
partner who asked. Deleting removes every object under `weddings/<wid>/` and its key and email
lookups.

**Storage.** One interface, three versions, chosen by `WEDDING_STORE`:
`r2` (the private bucket, objects under `weddings/`, never under `multiplayer/`), `file`
(`.data/weddings/` on disk), `memory`. With no `WEDDING_STORE` set: `r2` when `AWS_BUCKET_NAME`
is set and `NODE_ENV` is production, else `file` in development, else `memory`.

## The client store (lead writes it)

```tsx
import { useWedding } from "@/components/wedding/store";

const { view, act, busy, error, links, sample } = useWedding();
// view:   the View for this role, kept fresh by polling
// act:    (step: Step) => Promise<{ id?: string } | null>   resolves null when refused; error is then set
// links:  () => Promise<Links>  (partners)
// sample: true in the sample wedding, where everything works but nothing is saved
```

Screens are plain components that read `view` and call `act`. They never call `fetch`.
A stage component receives no props: `export default function DesignStage() { const { view } = useWedding(); ... }`.

## The map (lane K writes it, every screen with a map uses it)

```tsx
import LandMap from "@/components/wedding/map/LandMap";

<LandMap
  plan={view.plan}
  season="spring"            // Season
  years={20}                 // Years
  spots={numbers}            // Record<itemId, number>: draw stake numbers
  claimed={claimedById}      // Record<itemId, { label?: string; full: boolean; mine?: boolean }>: glow and names
  planted={ids}              // item ids drawn as planted (the living map)
  highlight={[itemId]}       // gold ring: the selected item, or the plant being spoken
  pins={[{ id, at, kind: "note" | "suggestion", label }]}
  ink={false}                // true for print: ink line on white
  onItem={(id) => {}}        // tap or Enter on an item
  onLand={(point) => {}}     // tap on bare land, in meters
  label="..."                // the accessible description of this map
>
  {/* optional SVG children drawn on top, in meters (the editor's drag handles) */}
</LandMap>
```

## Changes since the first version of this contract

- **Versions.** `view.v` carries a fifth number, `couple`, for partners only (the private document).
  The client echoes all it has: `?v=plan.circle.day.after[.couple]`.
- **Replacing your own link.** When a partner takes `link.rotate` with `kind: "me"`, the answer to
  `/do` also carries a new `sid` and sets its cookie. The store calls `onMoved(sid)` and the page
  moves to `/w/<new sid>/...`.
- **The switch in the report email.** `GET /api/w/switch` only shows a page with a button, because
  mail scanners follow links. `POST /api/w/switch` (a plain form post, the one non-JSON POST) does it.
- **Opening links** is limited to 240 an hour per address.
- **No live stream.** The wedding day refreshes by asking `/me` every 2.5 seconds (`usePace(2500)`).
