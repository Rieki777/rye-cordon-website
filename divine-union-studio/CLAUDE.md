# CLAUDE.md: Divine Union Studio

Content pipeline for The Most Divine Union, a deadpan satirical comedy show
(a "supremely divine union" couple: 11,111 incarnations, field-transmission
healing, abundance by proximity). The characters never wink. The joke is
total sincerity applied to absurd claims.

Rye records raw material on his phone. This system does everything else.

For now this project lives in `divine-union-studio/` inside the
rye-cordon-website repo. Run every command from this folder, and never
import anything from outside it.

## Read first

- `docs/HANDOFF.md`: where the build stands and what to do next. It is
  dated; check `git log` for anything newer.
- `PLAN.md`: the spec. Stations, contract, build order, acceptance tests.
- `docs/contract.md`: the `brief.json` schema every station obeys.
- `docs/kayfabe.md`: hard rules. Violating these is a production incident.
- `docs/canon.md`, `docs/voice.md`, `docs/what-works.md`: the learning
  layer. Prompts read these at runtime. Never inline their contents. The
  lessons learned from Rye's reviews live in the database (`feedback` and
  `lessons` tables) and are read at runtime the same way.
- `docs/plans/2026-09-28-v2-cut-and-learn.md`: v2 (cuts, video cards,
  learning), and `docs/research/2026-09-28-social-pipeline.md`: the roadmap
  after it.
- `docs/real-offers.md`: the only things ever actually sold. Rye edits it.

## Non-negotiables

1. **Kayfabe.** Characters may pitch absurd prices on camera. The system
   never sells the fake services. Health claims and the other kayfabe
   triggers are flagged on the review card, never silently passed; no flag
   blocks Approve (Rye's call: it's all parody). Sincere believers,
   distressed people, and money intent are always routed to Rye, never to
   the in-character reply bot. See `docs/kayfabe.md`.
2. **Bio guard (v2, with publishing).** No publish to any account whose
   bio lacks `KAYFABE_BIO_TELL`.
3. **Human gate on long-form.** Shorts may auto-schedule after approval.
   Long-form never publishes without Rye's Approve on that specific cut.
4. **Separate from ReGen Civics.** No shared tokens, buckets, bots, or
   accounts. If you find yourself importing from that repo, stop.
5. **Budget caps on every unattended Claude run.** `maxTurns` and
   `maxBudgetUsd` are required parameters, not defaults.

## Stack

TypeScript, Node 22 (fnm), Railway service + MySQL, Drizzle ORM, Cloudflare
R2, grammY with Telegram's own Bot API server (big-file mode), Google Drive
API (optional door), Deepgram, Claude Agent SDK, ffmpeg with libass and the
Inter font (Station 4 cuts, v2). Posting (v2.2) is being re-planned; see the
research doc.

## Layout

```
stations/
  01-capture/    telegram bot (+ optional drive poller) -> uploads table + R2 inbox
  02-transcribe/ deepgram + whisper fallback
  03-story-brain/ agent sdk run -> brief.json
  04-cut/        ffmpeg renderer behind a Renderer interface: shorts, long-form rough cut (v2)
  05-review/     telegram video cards, state machine, feedback, the lessons stage
  06-publish/    posting client, slot scheduler, bio guard (v2.2, being re-planned)
  07-community/  comment sweep + classification (v3)
  08-analytics/  weekly metrics, what-works, shoot sheet (v4)
shared/          db schema, contract, status, queue, agent wrapper, kayfabe
app/             wiring: inbound routing, commands, worker loops, main.ts
scripts/         brief-validate, brain-dry, canon-merge, smoke
drizzle/         generated migrations (pnpm db:generate)
prompts/         story-brain.md, lessons.md, community.md, shoot-sheet.md, analytics.md
docs/            canon.md, voice.md, what-works.md, kayfabe.md, contract.md,
                 real-offers.md
docs/plans/      decisions and implementation plans (writing-plans output)
docs/research/   dated research with sources (what to build next, and with what)
tests/           unit/, acceptance/ (one file per PLAN.md section 6 test),
                 integration/ (real ffmpeg on generated media; skipped
                 without ffmpeg), helpers/ (fakes for every external API)
```

## Operating principles

- Planning happens in one session, execution in another. Gate every plan
  with `/plan-ceo-review` before executing.
- Parallel work runs in separate git worktrees.
- TDD. Every acceptance test in `PLAN.md` gets a real test before the
  station is considered done. Mock external APIs; never mock the contract
  validator.
- Every station reads and writes `brief.json` and nothing else across
  station boundaries. If two stations need to share state, it goes in the
  contract, not in a side channel.
- Status transitions live in one place: `shared/status.ts`. No station
  writes `uploads.status` directly.
- Log every unattended Claude run: `source_id`, model, turns, cost, outcome.
- Fail loudly to Telegram. Silent failures are worse than crashes.

## Commands

```
pnpm dev              run all stations locally (long polling on a dev bot)
pnpm test             run all tests (offline; starts a throwaway MySQL)
pnpm test:accept      run only tests/acceptance (live staging is deferred)
pnpm test:integration run only tests/integration: real ffmpeg, no database
                      (every Railway build runs it on the image's own ffmpeg)
pnpm typecheck        tsc, no emit (Node runs the .ts files directly)
pnpm db:generate      drizzle migration from schema changes
pnpm db:migrate       apply migrations by hand (the app also runs them at boot)
pnpm brief:validate <path>   validate a brief.json against the contract
pnpm brain:dry <source_id>   run the story brain and print the brief, no writes
pnpm canon:merge      fold approved canon-inbox items into docs/canon.md
pnpm smoke            one live call to each outside service (keys in .env)
```

In Telegram, `/check` runs the same live checks from inside the deployed app,
plus a real 3-second render on the image's ffmpeg. `/lessons` and `/stats`
show what Rye's reviews taught the story brain and how well it guesses
Rye's calls.

Local renders need ffmpeg and ffprobe on PATH (the integration tests skip
without them). Production is Debian trixie's ffmpeg 7.1, and the renderer
stays valid on bookworm's 5.1 too: use no filter or option newer than 5.1, and
check `stations/04-cut/ffmpeg.ts`'s notes before adding one. The Dockerfile's
verify stage runs the integration tests on the image's own ffmpeg, so a
renderer that fails there fails the build and never deploys.
Once the production bot runs in big-file mode, never use its token anywhere
but Railway: a call to Telegram's cloud server pulls it off its own server.

## Human handoff

Rye does anything needing Railway, Cloudflare, Google Cloud, Telegram
BotFather, my.telegram.org, platform logins, or env vars. End every session summary with a
Handoff Breakdown table: YOU / CLAUDE CODE / WAITING ON YOU. See
`PLAN.md` for the pattern.

## Writing style for anything Rye sees

No em-dashes. American spelling. No AI-writing tells (no "delve", no
"it's worth noting", no triple adjectives). Telegram messages are short:
lead with the fact, one line of context, done.
