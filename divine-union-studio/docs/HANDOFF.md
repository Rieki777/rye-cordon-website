# Divine Union Studio: handoff to the next session

> **Update, 2026-10-01.** Much of the state below is out of date. Since it was
> written: v1 deployed on Railway and passed `/check` (2026-09-28), the stray
> ReGen Civics service was deleted, and v2 was built: in-house ffmpeg cuts,
> video review cards, the long-form rough cut, and learning from Rye's
> reviews (`docs/plans/2026-09-28-v2-cut-and-learn.md`). The roadmap after v2
> is `docs/research/2026-09-28-social-pipeline.md`. Check `git log` and the
> top of this file for the newest state; the rest of this file is the
> 2026-09-28 handoff, and its rules and gotchas still hold.

*Written 2026-09-28 by the Claude Code session that planned and built v1 and big-file mode. That session ran in a Claude cloud container, and it has stopped watching PR #2. Check `git log` for anything newer than this file.*

## Start here

You're taking over a build that is written, tested and pushed, but not yet running. What's left:

- get it deployed on Railway
- prove it live with Rye's real videos
- merge it

1. Read this file, then `CLAUDE.md`, then `PLAN.md`.
2. Read the last part of `docs/plans/2026-09-28-telegram-inbox-and-railway.md`, from "After Task 10: set up Railway from a phone" to the handoff table at the end.
3. Check the tree is green. From `divine-union-studio/`, run `corepack enable && pnpm install --frozen-lockfile && pnpm test && pnpm typecheck`. You should see `Test Files  45 passed (45)` and `Tests  214 passed (214)`, and the typecheck should print nothing.
   - The tests need Node 22.18 or newer.
   - They start a throwaway MySQL. `mysql-memory-server` downloads one on the first run.
4. Then work through "What to do next" below, in order.

## The short version

- **What it is.** A content pipeline for The Most Divine Union, a deadpan satirical comedy show. Rye and Rye's partner send raw video, voice notes and text to a private Telegram bot from their phones. The system transcribes it, finds the story, and sends review cards back to Rye in Telegram.
- **Where it lives.** Repo `Rieki777/rye-cordon-website` (private), folder `divine-union-studio/`, branch `claude/divine-union-starter-kit-xc4lb4`, draft PR #2. Nothing outside that folder belongs to this project; the rest of the repo is Rye's website.
- **Done.** The v1 build (22 tasks), a shutdown fix, and the Telegram inbox and Railway plan (10 tasks). That's 45 test files and 214 tests, with a clean typecheck. Two Dockerfile fixes followed from the first build logs (`888611f`, `e0a501c`).
- **Not done.** The app has never run with real keys. The first Railway builds failed. A session on Rye's computer read the logs and pushed the two fixes above. Whether the next build passes isn't known yet.
- **Next.** Check the latest Railway build, and fix whatever it shows, in the settings or the code. Deploy and send `/check`. Then run the live test with Rye's videos, then merge.

## What we're building

The show is about a "supremely divine union" couple: 11,111 incarnations, field-transmission healing, abundance by proximity. The characters never wink. The joke is total sincerity applied to absurd claims. Rye records raw material and the system does everything else.

`PLAN.md` is the spec. It describes eight stations connected by one contract, `brief.json` (see `docs/contract.md`).

**What v1 does (built):**

1. **Capture.** The Telegram bot takes video, voice notes, audio and text.
   - It accepts messages from Rye and from anyone listed in `DU_TELEGRAM_SENDER_IDS` (Rye's partner).
   - It acks within seconds, then copies the file into R2 (`inbox/{source_id}/...`) in the background.
   - Duplicates are caught.
   - Rye's plain text becomes a note on the latest upload or a standalone idea.
   - A Google Drive folder is an optional second door.
2. **Transcribe.** Deepgram (`nova-3`, with word timestamps), with a whisper.cpp fallback built into the image.
3. **Story brain.** One Claude Agent SDK run per upload.
   - It reads `prompts/story-brain.md` and the learning docs (`docs/canon.md`, `voice.md`, `what-works.md`, `kayfabe.md`, `real-offers.md`).
   - It writes a `brief.json`, validated against the contract. The brief holds clips, hooks, captions, kayfabe risk flags, canon updates and shoot gaps.
   - Every run is capped, and a daily Claude budget applies (`DAILY_CLAUDE_BUDGET_USD`, default 10).
4. **Review.** Cards go out at 9am Saturday, or at once with `/rush`.
   - There is one Telegram card per clip, with the edit list, captions and flags in plain language.
   - Each card has Approve, Redo and Kill buttons. Flags never block Approve.
   - Approve replies with copy-ready text, and Rye posts by hand.
5. **Commands.** `/status`, `/rush`, `/reel`, `/kill`, `/retry`, `/idea`, `/canon`, `/check`.

**Later (not built):**

- v2: publishing through Upload-Post with the bio guard (acceptance test 8), OpusClip cuts with an ffmpeg fallback, and the Sunday shoot sheet.
- v3: in-character community replies.
- v4: analytics.

Don't start any of these before v1 is live.

**Why big-file mode exists.** Telegram's cloud Bot API only lets a bot download 20 MB per file, so the v1 plan made the Drive folder the way in for big files. Rye couldn't upload to Drive from a phone. The second plan (`docs/plans/2026-09-28-telegram-inbox-and-railway.md`) runs Telegram's own Bot API server next to the app. That server downloads anything Telegram carries, up to 2 GB per file, so the bot becomes the one way in for both partners. Rye chose Railway to hold the keys because its dashboard works from a phone.

## How it fits together

**Code layout:**

- `app/main.ts` is the production entry, run as `node app/main.ts`. Node 22 runs the TypeScript directly, so there is no build step. It:
  - loads the config and runs migrations
  - starts the Bot API server in big-file mode
  - wires everything together
  - handles shutdown
- `app/` holds inbound routing (`inbound.ts`), commands (`commands.ts`), worker loops with leases (`worker.ts`) and the shutdown sequence (`lifecycle.ts`).
- `shared/`:

  | File | What it does |
  |---|---|
  | `config.ts` | Reads every env var |
  | `db/` | Schema and database client |
  | `contract.ts` | The contract validator. Never mock it. |
  | `status.ts` | The only code that writes `uploads.status` |
  | `agent.ts` | The only code that imports the Agent SDK; every call carries `maxTurns` and `maxBudgetUsd` |
  | `telegram.ts` | Telegram messaging and file downloads |
  | `bot-api-server.ts`, `app-state.ts` | The Bot API server supervisor and the cloud-logout record |
  | `checks.ts` | The live checks behind `/check` and `pnpm smoke` |

- `stations/01-capture`, `02-transcribe`, `03-story-brain`, `05-review` are the four stations built so far.
- `Dockerfile` has three stages:
  1. `whisper` builds whisper.cpp v1.7.6 and downloads the `base.en` model from Hugging Face.
  2. `botapi` compiles `telegram-bot-api` at commit `e3e9dd8e` (Bot API 10.3).
  3. The last stage is `node:22-bookworm-slim` with ffmpeg and both binaries.
- `railway.json` sets the Dockerfile builder and restart-on-failure.
- `drizzle/` holds the migrations: `0000` (the v1 tables) and `0001_app_state`. The app migrates at boot.
- `tests/` has three folders:
  - `unit/`
  - `acceptance/`, with PLAN.md tests 1 to 7 and 9 to 11 (test 8 is v2)
  - `helpers/`, with fakes for every outside API

**Big-file mode in brief.** The details are in the second plan's decisions D1 to D11.

- **Turning it on.** Big-file mode is on when `DU_TELEGRAM_API_ID` and `DU_TELEGRAM_API_HASH` are set. The app then starts `telegram-bot-api --local` on 127.0.0.1:8081 and points grammY at it.
- **Storage.** With a Railway volume mounted at `/data`, the server keeps its login and message queue in `/data/telegram-bot-api`. Downloads go to `/tmp/telegram-bot-api-files` and are deleted once they are in R2.
- **Leaving the cloud.** The bot is logged out of Telegram's cloud server once, and only after the local server accepts it (`getMe`). The logout is recorded in the `app_state` row `telegram_cloud_logout:<bot id>`.
- **Keep the production token on Railway.** After that logout, never use the production bot token anywhere but Railway, including `pnpm dev` and `pnpm smoke`. Any call to the cloud server logs the bot back in there, and messages can go missing. Use a separate dev bot locally.
- **Build cost.** The first Docker build compiles the server. That takes about 25 minutes with 4 jobs, and the largest file alone needs 2.6 GB of memory to compile. Later builds reuse the cached layer.

## Current state (2026-09-28, about 17:30 UTC)

**Code.** Complete for v1 plus big-file mode, pushed, and green locally. PR #2 is a draft. Its description predates the two Dockerfile fixes.

**Railway.** Not running. Two projects have tried to deploy this branch:

| Project | Service | What happened | What to do |
|---|---|---|---|
| Divine-Union-Studio (`029b25c1-d31a-4369-94b5-836d58c387a5`) | `rye-cordon-website` (`b5865e88-ce12-4dc9-9cee-01e84cb5a6b5`) | The builds of `ca3fdc3` and `888611f` failed; see "What the build logs showed" below. A build of `e0a501c` should follow. | This is the real project. Check its latest deployment first. |
| ReGen Civics (`1b47f872-03c6-4c22-9ab7-a42c81d11e51`) | `divine-union-studio` (`91cf5045-50f1-42ee-9316-e85108f184c7`) | Failed about 1.5 minutes after the push, and on `a105c66` before that. | It doesn't belong there (CLAUDE.md, rule 4). Delete this one service after Rye confirms. |

The first failed deployments:

- Divine-Union-Studio (`ca3fdc3`): https://railway.com/project/029b25c1-d31a-4369-94b5-836d58c387a5/service/b5865e88-ce12-4dc9-9cee-01e84cb5a6b5?id=70ea6178-03b7-4427-9332-250cb0044a50&environmentId=e038f704-0fbf-4077-839d-80d9350e6c15
- ReGen Civics: https://railway.com/project/1b47f872-03c6-4c22-9ab7-a42c81d11e51/service/91cf5045-50f1-42ee-9316-e85108f184c7?id=d1533fd5-8348-4f55-902c-89d63bd6cf18&environmentId=517c3df8-e298-4c1b-8e8b-6a4ec1c738c0

**What the build logs showed.** This comes from the two fix commits.

1. **Fixed in `888611f`: out of memory (exit 137).** The `whisper` stage compiled with an unlimited `-j`, while the `botapi` stage compiled at the same time with 4 jobs. The whisper compile is now capped at `-j2`.
2. **Fixed in `e0a501c`: the model download failed with `can't cd to /models`.** whisper.cpp's `download-ggml-model.sh` changes into the target folder, and that folder didn't exist. The stage now runs `mkdir -p /models` first.

**If the next build fails anyway,** these are the likeliest causes, most likely first:

1. **`botapi` runs out of memory later in its 25-minute compile.** Its heaviest files need 2.6 GB each, with 4 jobs running at once.
   - Signs: `Killed signal terminated program cc1plus`, or `exit code: 137`.
   - Fix: `-j2` there too, which makes the build longer.
2. **Railway's build time limit.** The limit isn't known, and the compile takes 25 to 50 minutes.
   - Fix: build the binary once somewhere else and copy it into the image, for example from a GitHub Actions job that publishes it.
3. **Service settings not applied.** Without Root Directory `/divine-union-studio` and config file `/divine-union-studio/railway.json`, Railway builds the website from the repo root's `railway.toml`. That means nixpacks, `pnpm run build`, start command `node dist/index.js`, and a health check on `/health`.
   - The ReGen Civics failure was almost certainly this: nixpacks ran `pnpm run build`, and this package has no build script.
4. **The build passes but the app stops at boot.** Read the deploy log, not the build log. A missing variable is named there, and so is the api-id/api-hash error (see step 4 below).

Read the first error in a log, not the last.

**Keys.**

- Rye has the Telegram values: the bot token, the owner chat ID, and probably the my.telegram.org `api_id` and `api_hash`.
- The R2, Deepgram and Anthropic keys may not exist yet.
- Rye may have typed some Divine Union variables into the ReGen Civics `multiplayer.earth` service by mistake. List the variable names there and let Rye choose what to delete. ReGen uses some of the same names (for example `DATABASE_URL`), so never delete anything there on your own.

**The previous sessions.** The cloud session that wrote this file is going away. Its PR watch and check-ins are off. Its scratch files (reference worktrees and replay logs) aren't needed; everything that matters is in the repo. The two Dockerfile fixes came from a session on Rye's computer. Only one session should push to the branch at a time.

## What to do next

1. **Check the latest deployment** in the Divine-Union-Studio project (of `e0a501c` or newer). The first build takes about 30 minutes. If it failed, read its build log. There are three ways to get it:
   - Through Chrome (`/chrome`), in the Railway dashboard: open the service, then Deployments, the failed deployment, and Build Logs.
   - With the Railway CLI: `railway login` (Rye signs in), `railway link`, then `railway logs --build`. Check `railway logs --help` first. Never run commands that print variable values.
   - Ask Rye to paste the last 30 lines. Build logs don't contain secrets.
2. **Fix what the log shows.**
   - If it's the settings, step 3 covers them.
   - If it's the code (for example the Dockerfile), make the smallest change that fixes it, run `pnpm test && pnpm typecheck`, commit, and push to the branch. Railway rebuilds on push.
   - If Docker is installed locally, `docker build -t du-check .` from `divine-union-studio/` tests the image before Railway does. On an Apple Silicon Mac it builds for arm64, while Railway builds for amd64. It also needs Docker's memory limit raised to 8 GB or more.
3. **Set up Railway**, following the Railway steps in the plan. With Chrome you can do them for Rye, who has given permission.
   - **ReGen Civics project:** delete only the `divine-union-studio` service, and only after Rye confirms. Touch nothing else there.
   - **Divine-Union-Studio project:** rename the service `rye-cordon-website` to `divine-union-studio`. In its Settings, set:

     | Setting | Value |
     |---|---|
     | Source branch | `claude/divine-union-starter-kit-xc4lb4` |
     | Root Directory | `/divine-union-studio` |
     | Config as code | `/divine-union-studio/railway.json` |
     | Watch paths | `/divine-union-studio/**` |
     | Replicas | 1 |

   - **Database and volume:** create a MySQL database and keep its name `MySQL`. Attach a volume to the service at `/data`.
   - **Variables.** There are 13:
     - `DATABASE_URL=${{MySQL.MYSQL_URL}}`
     - `RAILWAY_DEPLOYMENT_DRAINING_SECONDS=120`
     - `DU_TELEGRAM_BOT_TOKEN`, `DU_TELEGRAM_OWNER_CHAT_ID`, `DU_TELEGRAM_API_ID`, `DU_TELEGRAM_API_HASH`
     - `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`
     - `DEEPGRAM_API_KEY`, `ANTHROPIC_API_KEY`
     - `STORY_BRAIN_MODEL`, `STORY_BRAIN_MODEL_LONG`: the current Sonnet and Opus model IDs. Look them up, and never write them into the repo.
   - **New keys, for this project only,** each named `divine-union-studio`:
     - An R2 bucket named `divine-union`, plus an Object Read & Write token scoped to that bucket only.
     - A Deepgram key.
     - An Anthropic key. If the console offers workspaces, put it in its own workspace with a monthly spend limit Rye chooses.
   - **Deploy.** Railway holds changes as staged until you click Deploy.
4. **Watch the first build.** It takes about 30 minutes.
   - The deploy log should show `Divine Union Studio listening as @<bot> (big-file mode, login kept on the volume)`.
   - If it says `Telegram's Bot API server won't run the bot: ... invalid api-id/api-hash`, the two my.telegram.org values are wrong. The bot hasn't left the cloud server yet, so fix the values and redeploy.
5. **Send `/check` to the bot.** Rye can send it, or you can through Telegram Web.
   - Expected: `All good.` and five PASS lines: telegram, r2, deepgram, claude, claude-brief-schema.
   - A FAIL line names the service and the error.
6. **Add the partner.**
   - The partner messages the bot.
   - Rye gets `<name> messaged the bot. Their Telegram ID is <id>. ...`.
   - Set `DU_TELEGRAM_SENDER_IDS=<id>` and click Deploy.
7. **Run the live test with Rye's videos.** It's the 10 steps under "First live test" in the plan:
   - a short video
   - a big file sent as a file
   - the same file again, as a duplicate
   - a video from the partner
   - `/rush`, then Approve on a card
   - `/idea`
   - `/status`, compared against the Anthropic console
   - a deploy while a brief is running
8. **Wrap up.**
   - Fix anything the live test finds. Write the test first, and make one commit per fix.
   - Mark PR #2 ready for review.
   - Once Rye merges it, switch the Railway service's source branch to `main` before the old branch is deleted.
9. **After v1 is live.** Rye fills in `docs/canon.md`, `docs/voice.md` and `docs/real-offers.md` (H10 in the handoff table). Then plan v2.

## Rules that don't bend

**From `CLAUDE.md`** (read it in full):

- Keep this separate from ReGen Civics: no shared tokens, buckets, bots or accounts, and never import from that repo.
- Every unattended Claude run carries `maxTurns` and `maxBudgetUsd`. Only `shared/agent.ts` imports the Agent SDK.
- Only `shared/status.ts` writes statuses.
- Never mock the contract validator.
- TDD: write the failing test first.
- Fail loudly to Telegram.
- Only Rye edits `docs/kayfabe.md`.
- Model IDs live only in env vars: never in code, docs, commits or PRs.
- In anything Rye reads: no em-dashes, American spelling, short and plain. Telegram messages lead with the fact.

**From working with Rye:**

- **Secrets.** Never ask Rye to paste a key, token or password into chat, and never print one. Keys go straight from the page that shows them into Railway's variables.
- **What Rye has allowed.** Rye has said Claude may drive their browser to create keys and set variables, and that they will rotate the keys later.
- **What still needs Rye.** Ask before deleting anything and before any payment or plan change. Hand over every login, code and CAPTCHA.
- **How to reply.** Rye is often on a phone. Use short replies, numbered steps, and one thing at a time.
- **How to refer to Rye.** By name, or as "you". In writing about Rye, use they/them.
- **Other credentials.** Ignore any unrelated cloud credentials you find in an environment.

## Gotchas already hit

- **The root `railway.toml` is the website's.** A service without its config file path set to `/divine-union-studio/railway.json` builds the website, not this app.
- **Blank variables count as unset.** Railway's raw editor leaves `NAME=` for an empty value. A required variable that is blank fails at boot, and the error names it.
- **Railway stages changes.** Variable and settings changes wait until you click Deploy.
- **The production bot token stays on Railway** once big-file mode has run (see "Keep the production token on Railway" above). If it leaks into a cloud call, delete the `telegram_cloud_logout:<bot id>` row from `app_state` and redeploy.
- **`pnpm smoke` skips its Telegram check in big-file mode,** for the same reason. Use `/check` instead.
- **Without a volume, deploys overlap** and each start logs in fresh. Attach the volume.
- **Commits from Rye's computer show the git author "ReGen Civics Core".** That's harmless. If Rye wants the projects visibly separate, set a per-repo `git config user.name`.
- **Not verified yet:**
  - the Docker image build itself
  - Railway's build time limit, against a 30-minute compile
  - Debian bookworm's GCC 12, since the verification build used GCC 13
  - every live call to an outside service

## Where to read more

| File | What's in it |
|---|---|
| `PLAN.md` | The spec: stations, contract, build order, acceptance tests, env vars |
| `docs/contract.md` | The `brief.json` schema |
| `docs/kayfabe.md` | Hard rules for the characters and flags (Rye edits it) |
| `docs/plans/2026-09-25-v1-decisions.md` | Every v1 decision and who made it |
| `docs/plans/2026-09-27-v1-pipeline.md` | The v1 plan (22 tasks), as executed |
| `docs/plans/2026-09-28-telegram-inbox-and-railway.md` | Big-file mode, the partner, `/check`, the Railway steps, the live test, known limits, the review findings |
| [PR #2](https://github.com/Rieki777/rye-cordon-website/pull/2) | The PR description, and comments on the failed deploys |

## Handoff Breakdown: Who Does What

### YOU (Rye)

| # | Task | Where |
|---|---|---|
| 1 | Sign in when asked: Railway, Cloudflare, Deepgram, Anthropic, GitHub, and the my.telegram.org code | Browser |
| 2 | Confirm deleting the stray `divine-union-studio` service in ReGen Civics, and say which `multiplayer.earth` variables are Divine Union's | Chat |
| 3 | Pick the Anthropic monthly spend limit | Chat |
| 4 | Send `/check`, then the live-test videos | Telegram |
| 5 | Ask your partner to message the bot | Telegram |
| 6 | Merge PR #2 once the live test passes | GitHub |
| 7 | Fill in `docs/canon.md`, `docs/voice.md` and `docs/real-offers.md` | Repo |

### CLAUDE CODE (the next session)

| # | Task |
|---|---|
| 1 | Check the latest build; if it failed, read the log and diagnose it |
| 2 | Fix the Dockerfile or code if the log points there; test; push |
| 3 | Set up Railway through Chrome, with Rye's OK at each login and deletion |
| 4 | Create the R2, Deepgram and Anthropic keys and put them straight into Railway |
| 5 | Watch the first deploy, and report the log line and the `/check` result |
| 6 | Run the live test with Rye and fix what it finds |
| 7 | Keep PR #2's description current, and mark it ready once the live test passes |

### WAITING ON YOU

- Logins and codes for each service, and the confirmations above. Nothing deploys until the 13 variables are set and the problem in the build log is fixed.
