# Divine Union Studio: handoff to the next session

*Written 2026-10-01 by the Claude Code session that deployed v1, built v2,
and researched what comes after it. Check `git log` for anything newer than
this file.*

## Start here

1. Read this file, then `CLAUDE.md`, then `PLAN.md`.
2. Read `docs/plans/2026-09-28-v2-cut-and-learn.md` (v2 as built) and
   `docs/research/2026-09-28-social-pipeline.md` (the roadmap after v2).
3. Check the tree is green. From `divine-union-studio/`, run
   `pnpm install --frozen-lockfile && pnpm test && pnpm typecheck`. Expect
   `Test Files  59 passed (59)` and `Tests  404 passed (404)`, and no
   typecheck output.
   - Node 22.18 or newer (Node 25 works). pnpm 10.4.1.
   - The tests start a throwaway MySQL (`mysql-memory-server` downloads one
     on the first run).
   - `tests/integration/` and acceptance test 17 render real video and need
     ffmpeg and ffprobe on PATH; without them they skip.
4. Then pick up "What to do next" below.

## The short version

- **What it is.** A content pipeline for The Most Divine Union, a deadpan
  satirical comedy show. Rye and Rye's partner send raw video (phone clips,
  or Riverside exports as files up to 2 GB) to a private Telegram bot. The
  system transcribes it, finds the bits, cuts finished vertical clips and a
  long-form rough cut, and sends each one back to Rye as a video review card.
  Rye's Approve, Redo and Kill teach it Rye's taste.
- **Where it lives.** Repo `Rieki777/rye-cordon-website` (private), folder
  `divine-union-studio/`, branch `claude/divine-union-starter-kit-xc4lb4`,
  draft PR #2. Nothing outside that folder belongs to this project.
- **Live.** v1 went live on Railway on 2026-09-28 and passed `/check`. v2
  (`abd58ea`) deployed on 2026-10-01 at 21:20 PDT: the log shows
  `Divine Union Studio listening as @DivineUnionStudioBot (big-file mode,
  login kept on the volume)`.
- **Not done yet.** The live test of v2 with real messages (below), marking
  PR #2 ready, and Rye's merge.
- **Next after that.** v2.1 from the research roadmap: multi-pass clip
  mining for dozens of clips per recording, the studio audio chain, and
  face-tracked reframing. Posting (v2.2) waits on Rye's decisions.

## What v2 added

**Station 4, the cut** (`stations/04-cut/`)

- `renderer.ts`: the `Renderer` interface. `ffmpeg.ts`: `FfmpegRenderer`,
  the production renderer. `plan.ts`: the pure planning (kept ranges,
  retiming, caption phrases, ASS and SRT). `station.ts`: the cut stage.
- Each clip of a video upload becomes a 1080x1920 H.264/AAC master at -14
  LUFS, cut exactly as the clip's `edit` says (pace, the pauses that are the
  joke, framing, captions, caption position), with burned-in captions in
  Inter and a 12 ms fade at every jump cut. HDR phone video is tone-mapped.
- A worthwhile long-form with `segments` gets a 1920x1080 rough cut and an
  SRT. Approve still gates it.
- Renders go to `cuts/{source_id}/...` in R2 and `render` in the brief
  points at them. Voice notes and audio files are not cut.
- Production runs Debian trixie's ffmpeg 7.1 (since 2026-10-15), and the
  renderer stays valid on 5.1: every filter used was checked against 5.1's
  sources; the notes at the bottom of `ffmpeg.ts` list them. The Dockerfile's
  verify stage renders the integration tests on the image's own ffmpeg, so a
  renderer that fails there never deploys. (On 2026-10-03, bookworm's 5.1
  failed Rye's first real video in the loudness pass; see `git log`.)
  `/check` renders a real 3-second short and names the font libass
  used, which should be `Inter-Bold`.

**Station 5, review** (`stations/05-review/`)

- Cards are the videos themselves (caption up to 1024 characters, Approve,
  Redo, Kill). Approve sends the copy-ready captions; a long-form's Approve
  also sends its SRT. A render too big for Telegram, or one Telegram
  refuses, becomes a text card with a 7-day R2 link.
- Redo computes the new clip, renders it, and only then saves the brief and
  sends the new card, so a failed render leaves the old card working.
- Kill asks "Why? One line teaches the system. Or skip it."

**Learning from Rye's reviews**

- `feedback` saves every Approve, Redo note, Kill reason and reply to a
  card, with a snapshot of the card and the story brain's hidden
  `approve_odds`.
- `learn.ts` is the lessons stage: every 5 reviews (or a day after one), a
  capped Claude run (`maxTurns: 4`, `maxBudgetUsd: 0.5`) changes `lessons`
  by small operations (add, edit, confirm, contradict, retire) with counts
  for and against. Rye's own rules are kept word for word. The story brain
  reads the best 12, the last 8 reviews, and 3 approved and 3 killed
  examples on every run.
- `/lessons`, `/lessons drop 3`, `/lessons refresh`, and `/stats` (approval
  rate, kill rate, Redos per clip, and how well `approve_odds` guesses).

**Pipeline and contract**

- Contract v2: `clips[].edit`, `longform.segments`, `approve_odds`, and
  `render`. v1 briefs upgrade on read.
- Status flow: `receiving -> received -> transcribed -> briefed -> cut`.
  Cards go out only from `cut`. The story brain moves to `briefed` only if
  Rye's note didn't change mid-run (`briefUpload`), so the cut never renders
  a stale brief.
- Migrations: `0002_upload_cut` (the status) and `0003_feedback_lessons`
  (two tables). The app migrates at boot.

**Big-file mode** (unchanged from v1; details in
`docs/plans/2026-09-28-telegram-inbox-and-railway.md`). With
`DU_TELEGRAM_API_ID` and `DU_TELEGRAM_API_HASH` set, the app runs
Telegram's own Bot API server next to itself, so files up to 2 GB come
through. Its login lives on the Railway volume at `/data`. The bot was
logged out of Telegram's cloud server once; never use the production token
anywhere but Railway, or messages can go missing.

## Current state (2026-10-01)

| Thing | State |
|---|---|
| Railway project Divine-Union-Studio | Service `divine-union-studio` runs deployment `e1f866ab` of `abd58ea` (v2), with MySQL and the `/data` volume. The account is on Railway Pro. |
| ReGen Civics | The stray `divine-union-studio` service was deleted on 2026-09-28 (a deletion Railway had only staged until then). Nothing else there was touched. |
| Railway CLI on Rye's machine | `divine-union-studio/` is linked to the Divine-Union-Studio project, but the CLI login had expired on 2026-10-01; `railway login` is Rye's step. The dashboard in Chrome works. |
| Telegram Web in Chrome | Logged out on 2026-10-01; logging in is Rye's step (QR code from the phone). |
| MySQL service | Shows a warning badge in Railway that hasn't been read yet. |
| PR #2 | Draft. Its description predates v2. |

## What to do next

1. **Live test of v2**, from Telegram (steps in the v2 plan's "Live test"):
   `/check` (six PASS lines, the render line naming Inter-Bold), a short
   video and a long one as files, `/rush`, Approve, Redo with a note, Kill
   with a reason, `/lessons`, `/stats`, and `/status` against the Anthropic
   console. Two generated test videos (computer voices, about 95 s and 213
   s) can stand in for real footage; real footage is the real test.
2. **Fix what it finds.** Failing test first, one commit per fix.
3. **PR #2.** Update its description, mark it ready; Rye merges. Then switch
   the Railway service's source branch to `main` before the old branch is
   deleted.
4. **Rye's content.** `docs/canon.md`, `docs/voice.md` and
   `docs/real-offers.md` are still placeholders; the story brain writes far
   better once they are real.
5. **v2.1** from `docs/research/2026-09-28-social-pipeline.md`: multi-pass
   clip mining (and transcripts as sentence lines with pause markers, which
   also fixes recordings over 30 minutes losing their word timings), the
   studio audio chain, face-tracked reframing, and these small fixes:
   - Deepgram `filler_words=true` and its current diarization model.
   - R2 lifecycle rules (raw uploads and old renders pile up).
   - Prebuild the Telegram server stage as a public image in GitHub Actions,
     so a lost build cache can't run into Railway's build limit.
   - Old renders after a Redo or a re-run are never deleted.

## Rules that don't bend

**From `CLAUDE.md`** (read it in full):

- Keep this separate from ReGen Civics: no shared tokens, buckets, bots or
  accounts, and never import from that repo.
- Every unattended Claude run carries `maxTurns` and `maxBudgetUsd`. Only
  `shared/agent.ts` imports the Agent SDK.
- Only `shared/status.ts` writes statuses.
- Never mock the contract validator.
- TDD: write the failing test first.
- Fail loudly to Telegram.
- Only Rye edits `docs/kayfabe.md`.
- Model IDs live only in env vars: never in code, docs, commits or PRs.
- In anything Rye reads: no em-dashes, American spelling, short and plain.
  Telegram messages lead with the fact.
- Production ffmpeg is 7.1, but keep the renderer valid on 5.1: nothing newer.

**From working with Rye:**

- **Secrets.** Never ask Rye to paste a key, token or password into chat,
  and never print one. Keys go straight from the page that shows them into
  Railway's variables.
- **What still needs Rye.** Ask before deleting anything, before any payment
  or plan change, before sending anything from Rye's accounts, and before a
  push that deploys. Hand over every login, code and CAPTCHA.
- **How to reply.** Rye is often on a phone. Short replies, numbered steps,
  one thing at a time.
- **How to refer to Rye.** By name, or as "you". In writing about Rye, use
  they/them.
- **Budget.** Free and open source first; a paid tool only if it is under
  about $20 a month and clearly worth it.

## Gotchas already hit

- **Railway stages changes**, deletions included: nothing happens until
  Deploy is clicked, and a destructive change asks for the name again. Check
  the staged list, deploy, then confirm on the canvas.
- **The root `railway.toml` is the website's.** A service without its config
  file path set to `/divine-union-studio/railway.json` builds the website.
- **Blank variables count as unset**, and a required one fails at boot with
  its name in the error.
- **The production bot token stays on Railway** (see big-file mode). If it
  leaks into a cloud call, delete the `telegram_cloud_logout:<bot id>` row
  from `app_state` and redeploy.
- **`pnpm smoke` skips its Telegram check in big-file mode.** Use `/check`.
- **Without a volume, deploys overlap.** Keep the volume.
- **libass falls back silently** when a font is missing. `/check` names the
  font so a fallback shows.
- **HDR phone video** costs about a minute of render time per minute of
  footage to tone-map. Turning off HDR Video on the phone avoids it.
- **Telegram caps a video's caption at 1024 characters**, so per-platform
  captions arrive on Approve, not on the card.
- **On Windows**, the git author shows as "ReGen Civics Core"; harmless.
  Two old config tests failed on Windows path separators until the volume
  path moved to `path.posix.join`.

## Where to read more

| File | What's in it |
|---|---|
| `PLAN.md` | The spec: stations, contract, build order, acceptance tests 1 to 17, env vars |
| `docs/contract.md` | The `brief.json` schema, v2, with the migration from v1 |
| `docs/kayfabe.md` | Hard rules for the characters and flags (Rye edits it) |
| `docs/plans/2026-09-28-v2-cut-and-learn.md` | v2: decisions, the renderer as built, feedback and lessons, the live test |
| `docs/research/2026-09-28-social-pipeline.md` | Six research tracks, the roadmap, the monthly bill, and Rye's open decisions |
| `docs/plans/2026-09-28-telegram-inbox-and-railway.md` | Big-file mode, the partner, `/check`, the Railway steps, known limits |
| `docs/plans/2026-09-27-v1-pipeline.md`, `2026-09-25-v1-decisions.md` | The v1 plan and decisions |
| [PR #2](https://github.com/Rieki777/rye-cordon-website/pull/2) | The PR and its deploy statuses |

## Handoff Breakdown: Who Does What

### YOU (Rye)

| # | Task | Where |
|---|---|---|
| 1 | Log in to Telegram Web in Chrome when a session needs to run tests there, and `railway login` for the CLI | Chrome, terminal |
| 2 | Send real footage and review the video cards | Telegram |
| 3 | Fill in `docs/canon.md`, `docs/voice.md` and `docs/real-offers.md` | Repo |
| 4 | Answer the decisions at the end of the research doc (Instagram Creator account, YouTube audit, TikTok path, disclosure line, HDR setting) | Chat |
| 5 | Merge PR #2 once the live test passes | GitHub |

### CLAUDE CODE (the next session)

| # | Task |
|---|---|
| 1 | Run or finish the v2 live test and fix what it finds |
| 2 | Update PR #2's description and mark it ready |
| 3 | v2.1 from the research roadmap |

### WAITING ON YOU

- A Telegram Web login (or your own taps) for the live test, then real
  footage.
