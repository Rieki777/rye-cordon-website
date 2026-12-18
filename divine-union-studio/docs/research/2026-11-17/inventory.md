# Inventory: what exists versus what the Film Studio plan needs

*Read-only audit, 2026-11-17. Compares the code on branch
`claude/divine-union-starter-kit-xc4lb4` (HEAD `1147014`) with
`docs/plans/2026-11-08-film-studio.md` (the plan),
`docs/plans/2026-10-15-studio-design.md` (the Studio design, S1 to S4),
`PLAN.md`, `docs/HANDOFF.md` and `CLAUDE.md`. Paths are relative to
`divine-union-studio/` unless they start with the repo root. No code was
changed.*

## 0. Snapshot

| Fact | Value |
|---|---|
| Live build | `6c7fc40` (per the brief; also the tip of `origin/claude/divine-union-starter-kit-xc4lb4`). HANDOFF's "Current state" table still says deployment `e1f866ab` of `abd58ea`; that row is stale. |
| Local and unpushed | `083d76a` (Studio design and its research) and `1147014` (two HyperFrames brand templates). Both are docs and design files; neither changes runtime code. |
| Uncommitted | `docs/plans/2026-11-08-film-studio.md`, `docs/research/2026-11-08/` (six tracks), `docs/setup/2026-11-08-studio-accounts-prompt.md`. The plan itself is not in git yet. |
| Merged to `main`? | No. The Studio branch is 71 commits ahead of `origin/main` (draft PR #2). Railway's Studio service deploys from the branch. |
| Code size | About 8,900 lines across `app/`, `shared/`, `stations/` and `prompts/`. Stations 01 to 05 exist; 06 to 08 are directories in the CLAUDE.md layout only. |
| Tests | 59 files (42 unit, 16 acceptance, 1 integration). About 413 test cases by a grep of `it(`/`test(` (HANDOFF says 404; the iPhone-source tests came later). No TODO or FIXME comments anywhere in the code. |
| Provider keys in code | None. `.env.example` and `shared/config.ts` know only R2, Telegram, Drive, Deepgram, Anthropic and whisper. No Replicate, fal, Gemini or ElevenLabs. |

## 1. What exists today

### 1.1 Stations

| Station | Files | What it does | Tests (files / cases) | Deployed in `6c7fc40` | Known gaps |
|---|---|---|---|---|---|
| 01 Capture | `stations/01-capture/telegram.ts`, `ingest.ts`, `capture.ts`, `drive.ts` | Telegram ear turns grammY updates into `Inbound` events (video, video note, voice, audio, video/audio/text documents, text, commands, buttons, strangers). `ingest()` is the one mouth: dedupe by `origin+origin_ref` and `content_hash`, insert `uploads`, ack. `captureStation` streams the file to R2 `inbox/{source_id}/...`. Optional Drive poller. Partner senders via `DU_TELEGRAM_SENDER_IDS`. | unit: capture, ingest, telegram-ear, drive, drive-off, local-files, replies (7 / 31); acceptance 01, 02, 03, 04, 10, 11 (6 / 13) | Yes | Only Rye's private chat is "the owner" (`ownerChatId`); groups and Topics are ignored. No door or lane routing; a caption is just a note. Voice notes are captured but never become an "idea" project. |
| 02 Transcribe | `stations/02-transcribe/station.ts`, `deepgram.ts`, `whisper.ts`, `transcriber.ts` | Deepgram (punctuate, utterances, diarize, word timings) with whisper.cpp fallback after two failures; text uploads get a synthetic transcript. Writes `transcripts/{id}.json` and the `transcripts` row. | unit: transcribe, deepgram, whisper, transcript (4 / 12) | Yes | No `filler_words=true`, older diarization settings (HANDOFF v2.1 list). No sentence lines with pause markers, so recordings over 30 minutes lose word timings in the prompt. No speech-to-text for TTS word timings (F6 needs its own). |
| 03 Story brain | `stations/03-story-brain/station.ts`, `prompt.ts`, `redo.ts`, `digest.ts`; `prompts/story-brain.md` | One capped Claude run (12 turns, $2) writes `brief.json` from the transcript, the five learning docs, lessons, recent reviews and a digest of the last 20 briefs. Retry once with validation errors. Redo re-runs one clip window (plus or minus 10 s) with Rye's note. | unit: story-brain, redo, contract, kayfabe (4 / 58); acceptance 05, 09 (2 / 3) | Yes | Single pass over the whole recording (no multi-pass mining, no blind judge). Comedy-only prompt and schema (`laugh_type`, kayfabe flags). No EDL, no Director. |
| 04 Cut | `stations/04-cut/station.ts`, `renderer.ts`, `ffmpeg.ts`, `plan.ts` | Downloads the source once, renders each drafted clip as a 1080x1920 short and a worthwhile long-form as 1920x1080 plus SRT, uploads to `cuts/{id}/{name}-r{n}.mp4`, writes `render` into the brief after each file. Redo renders under the next `r{n}`. | unit: cut-plan, cut (2 / 93); integration render (1 / 7); acceptance 12, 13, 15, 16, 17 (5 / 6) | Yes (trixie ffmpeg 7.1; the Docker verify stage renders the integration tests first) | One source per render; no inserts, overlays, music or grade (see 1.9). Old renders are never deleted. No normalize pass; HDR is tone-mapped on every render. |
| 05 Review | `stations/05-review/review.ts`, `card.ts`, `learn.ts`; `prompts/lessons.md` | Video cards (caption up to 1024 chars) with Approve, Redo (max 3) and Kill; a link card with a 7-day presigned R2 URL when Telegram can't carry the file. Approve sends copy-ready text, and the SRT for a long-form. Kill asks why. Every verdict goes to `feedback`; every 5 reviews (or 24 h) a capped run (4 turns, $0.50) edits `lessons` by small ops. Saturday 9:00 batch. | unit: card, review, feedback, learn, lessons-stage (5 / 54); acceptance 06, 07, 14 (3 / 6) | Yes | Buttons are clip-only (`a:`, `r:`, `k:` plus clip id). No gate type, no estimate, no per-shot Redo, no contact sheets, no hook-variant pick. |
| 06 Publish, 07 Community, 08 Analytics | `prompts/community.md`, `prompts/shoot-sheet.md`, `prompts/analytics.md` only | Nothing runs. | none | No | Bio guard (`KAYFABE_BIO_TELL`) is spec only. |

### 1.2 Shared modules

| Module | What it does | Tests | Gaps for the plan |
|---|---|---|---|
| `shared/db/schema.ts`, `db/client.ts` | Drizzle tables (1.3); `migrateDb` runs at boot | db (3) | No `lanes`, `projects`, shots or ledger. |
| `shared/contract.ts` | Zod `Brief` v2 with v1 upgrade-on-read, `checkBrief` prose rules (clip 5 to 90 s, 3 titles, hook up to 10 words, no em-dashes, flag notes, `money_mention` needs `#satire` or "comedy ministry", word-boundary checks), `plainJsonSchema` for the model | contract (32) | No v3 EDL, no v4 `film.json`. Satire rules are unconditional. |
| `shared/status.ts` | The only writer of `uploads.status` and `clips.state` (1.4) | status (16) | Two entities only. |
| `shared/queue.ts` | Lease-based claims: `claimUpload(status)`, `claimRedoClip`, defer, release | queue (3) | One row per claim; no job table, no provider polling, no per-provider semaphore. |
| `shared/agent.ts` | The only Agent SDK importer. `runAgent()` requires `maxTurns` and `maxBudgetUsd`, enforces the daily ceiling, pre-logs the run at its full cap, 15-minute timeout, fatal API errors stop at once. `tools: []`, `settingSources: []`, structured JSON output only. | agent (14) | `purpose` is a closed union (`story_brain`, `redo`, `lessons`, `check`). No vision input (no image content blocks), no lane or project id. |
| `shared/budget.ts` | `assertDailyBudget`: sum of `agent_runs.cost_usd` since local midnight against `DAILY_CLAUDE_BUDGET_USD` | budget (2), acceptance 09 | Claude only, daily only. No monthly, per-lane or per-project caps, no non-Claude spend. |
| `shared/blob.ts` | `BlobStore` over R2: put, putStream (16 MB parts), get, download to file, presignGet; `putJson`, `getJson`, `putFile` | blob (4) | No list, delete, head or copy (needed for the library, lifecycle and cleanup). |
| `shared/config.ts` | Zod env parsing; blank values count as unset; paired variables | config (11) | No provider keys, routing table or lane config. `PLATFORMS` is a fixed list. |
| `shared/telegram.ts`, `messenger.ts` | `GrammyMessenger`: send (4000-char cut), sendVideo, sendDocument, sendTo, answerButton; `MessageRejected`; local file downloads in big-file mode | messenger (7), local-files (5) | Every send goes to one `chatId`; no `message_thread_id`, no albums (media groups), no voice-sample sends. |
| `shared/bot-api-server.ts` | Runs Telegram's own Bot API server for 2 GB files, supervises restarts, cloud logout bookkeeping in `app_state` | bot-api-server (7), bot-api-supervisor (7) | None for the plan. |
| `shared/kayfabe.ts`, `flags.ts` | Deterministic red and yellow flags from `docs/kayfabe.md`; never removes a model flag; `emergencyNote` | kayfabe (8) | Runs on every brief regardless of tone; must become lane-scoped (plan section 8, rule 7). |
| `shared/learning-docs.ts`, `lessons.ts`, `feedback.ts`, `canon.ts` | Loads canon, voice, what-works, kayfabe, real-offers from `docs/` plus approved canon items, the best 12 lessons, the last 8 reviews and 3 approved and 3 killed examples | feedback (10), canon (4), learn tests above | All global; one set of docs for one show. |
| `shared/checks.ts` | `/check` and `pnpm smoke`: R2, Deepgram, Claude, brief schema, a real 3-second render, Drive | checks (7), smoke (2) | No checks for the new providers. |
| `shared/notify.ts`, `ids.ts`, `repo.ts`, `transcript.ts`, `app-state.ts` | `failLoudly`, muted `Alerter`; ULIDs, `#seq-n` codes; read queries; transcript schema; key-value state | notify (3), ids (3), transcript (3) | Codes are `#upload-clip`; nothing for `p12-s03-sh07`. |
| `app/` (`main.ts`, `build.ts`, `worker.ts`, `commands.ts`, `inbound.ts`, `lifecycle.ts`, `context.ts`) | Wiring: one loop per stage, graceful 90 s shutdown, lease release, cron (Drive poll, Saturday 9:00), command routing, reply routing (Redo prompt, Kill why, card note, ack note) | commands (13), flows (10), inbound (8), lifecycle (5), scripts (1) | No HTTP server at all (no health check, no web page, no MCP endpoint). |
| `scripts/` | `brief-validate`, `brain-dry`, `canon-merge`, `smoke` | scripts (1), smoke (2) | |

### 1.3 Database tables (migrations `drizzle/0000` to `0003`)

| Table | Holds | Notes |
|---|---|---|
| `uploads` | One raw upload: origin, ref, content hash, kind (media or idea), R2 key, mime, bytes, note, status, failed stage, rush, ack message id, lease | `seq` autoincrement gives the `#42` codes |
| `transcripts` | Engine, duration, word count, speakers, R2 key | |
| `briefs` | The brief JSON mirror of `briefs/{id}.json` | |
| `clips` | One review card: n (0 is the long-form), state, card message id, redo count, redo note, lease | |
| `agent_runs` | Every Claude run: source id, purpose, model, turns, cost, outcome | The only spend record |
| `canon_inbox` | Canon suggestions and their status | |
| `drive_seen` | Drive file ids already handled | |
| `app_state` | Key-value facts (cloud logout) | |
| `feedback` | Every verdict with a card snapshot and `approve_odds` | |
| `lessons` | One rule per row; scope enum `clips, edit, captions, longform, general`; source `learned` or `rye`; helpful and harmful counts | Plan wants scope (global, lane, project, character, shot type, provider) and stage |

### 1.4 Status machine (`shared/status.ts`)

| Entity | States | Transitions worth knowing |
|---|---|---|
| Upload | `receiving, received, transcribed, briefed, cut, failed, killed` | `briefed` or `cut` back to `transcribed` re-runs the story brain after a late note; `briefUpload` only moves to `briefed` if the note didn't change mid-run; `failed` remembers its stage and `/retry` goes back one step. |
| Clip | `drafted, in_review, redo, approved, killed` | `redo` back to `in_review` restores a card when a Redo fails. |

### 1.5 Telegram commands (`app/commands.ts`)

| Command | Does |
|---|---|
| `/status` | Last 10 uploads, clip state counts, Claude spend today |
| `/rush 42` | Sends #42's cards now |
| `/reel` | The Saturday batch, now |
| `/kill 42` | Stops an upload and aborts its run |
| `/retry 42` | Re-runs from the failed stage |
| `/idea <text>` | Saves a standalone idea |
| `/canon`, `/canon <text>`, `/canon approve 3`, `/canon reject 3` | Canon inbox |
| `/lessons`, `/lessons drop 3`, `/lessons refresh` | Lessons |
| `/stats` | First-call approval and kill rates, Redos per clip, `approve_odds` accuracy |
| `/check` | Live checks plus a real render |
| anything else | Help text |

Replies also carry meaning: a reply to a Redo prompt is the Redo note, to a "why?" is the Kill reason, to a card is a note, to an ack is a note on that upload. Plain text within 60 minutes of a video attaches to it.

### 1.6 Renderer capabilities (`stations/04-cut/ffmpeg.ts`, `plan.ts`)

| Has | Does not have |
|---|---|
| ffprobe probe with HDR detection, codecs, first audio stream's channels and layout | A normalize pass that makes one clean working copy |
| 1080x1920 shorts and a 1920x1080 long-form with SRT | 4:5, 1:1 or 16:9 shorts; 21:9 |
| Framing: fill, fit on a blurred copy, center crop | Face-tracked or speaker framing |
| Pace `natural`, `tight`, `tighter`; `keep_pauses` protected | An EDL with segments tied to word ids |
| Burned-in ASS captions in Inter (karaoke yellow `#FFE500`, plain, none), low, center or high | Calm captions, emphasis by italics, the brand kit, HyperFrames overlay |
| Overlay hook title for the first 3 seconds | Lower thirds, chapter cards, end cards, disclosure card |
| 12 ms audio fades at every jump cut, frame-exact cuts at 30 fps | Crossfades or dissolves between scenes |
| Two-pass linear loudnorm to -14 LUFS, -1.5 dBTP, with a one-pass fallback | Denoise, compression, de-essing, music bed, ducking, SFX, stems |
| HDR to SDR tone map (zscale and tonemap) at the smallest useful size | Grade, grain, color match |
| Stereo mapping by channel index (mono, multichannel, odd layouts) | More than one input file per render (B-roll, stock, generated shots) |
| Abortable, time-limited ffmpeg runs; libass font reported to `/check` | Stills, contact sheets, animatics (stills timed to audio), QC detectors (black, freeze, silence) |
| Valid on ffmpeg 5.1 and 7.1 (filter list at the bottom of `ffmpeg.ts`) | Any filter newer than 5.1 |

### 1.7 Design work not wired in

| Item | Where | State |
|---|---|---|
| Two brand directions, "The Ministry" (Newsreader, Schibsted Grotesk) and "The Retreat" (Spectral, Commissioner) | `design/exploration-2026-10-15/templates/A-ministry`, `B-retreat`, `shared/engine.js`, vendored `gsap.min.js` | Committed locally (`1147014`), not pushed. HTML plus GSAP prototypes and Python helper scripts; not called by the renderer. Rye hasn't picked one. |
| HyperFrames package | `.claude/worktrees/agent-ac76e5b51284d4503`: `package.json` adds `hyperframes 0.8.160` (uncommitted, 740 lockfile lines) | Experiment only. |

## 2. The plan, mapped to the code

Legend: **exists** (works today), **partial** (a base to extend), **missing** (nothing in code).

### 2.1 Stations F0 to F13

| # | Station | State | What there is | What's missing |
|---|---|---|---|---|
| F0 | Intake and router | partial | `stations/01-capture/*`, `app/inbound.ts`, `stations/02-transcribe/*` capture and transcribe every door's raw input; `/idea` stores text ideas | `projects` row, door choice (Cut, Make more, From nothing), lane choice (hashtag or buttons), voice note as idea, Topics routing |
| F1 | Showrunner | missing | `shared/agent.ts` can run it | Prompt, schema, cost estimate, G1 |
| F2 | Writer | missing | | Script and scenes schema |
| F3 | Bible | missing | | `assets`, `asset_versions`, image provider, albums in Telegram, G2 |
| F4 | Director | missing | The Redo loop and `edit` defaults are the nearest thing | Shot list (v4 shot spec), lessons scoped to shot types |
| F5 | Board | missing | | Keyframes, 2 candidates, vision pick (needs image input in `runAgent`) |
| F6 | Voice | missing | | TTS adapter, locked voice ids, word timings |
| F7 | Animatic | missing | ffmpeg runner and encode settings in `ffmpeg.ts` are reusable | Stills timed to VO, temp music, shot numbers burned in, G3 |
| F8 | Shoot | missing | | Provider layer, job submit and poll, ledger, R2 storage of takes |
| F9 | QC | missing | ffprobe probe, a process runner with limits | Layers 0 to 4 (1.6 and 2.4), G4 batching |
| F10 | Sound | missing | Loudnorm pass | Score, SFX, ambience, ducking, stems, provenance |
| F11 | Edit and Finish | partial | `FfmpegRenderer` cuts real footage and normalizes loudness | EDL v3 multi-source assembly, HyperFrames graphics layer, grade, disclosure end card, G5 |
| F12 | Versions | partial | Story brain mines clips from one recording; cut renders shorts plus long-form | Cutting shorts from a finished film, titles per platform for films, G6 |
| F13 | Learn | partial | `feedback`, `lessons`, `stations/05-review/learn.ts`, `/stats` | Lesson scope and stage, gate decisions and QC verdicts as evidence, per-gate prediction rate, auto-pass offer |

The clip stations 01 to 05 stay, as the plan says. All of them are **exists**.

### 2.2 Tables

| Plan table | State | Nearest today |
|---|---|---|
| `lanes` | missing | Nothing; the one lane is implied by `docs/` and `prompts/` |
| `projects` | missing | `uploads` plays this role for one door |
| `assets`, `asset_versions` | missing | |
| `scenes` | missing | |
| `shots` | missing | `clips` is the per-output review row |
| `takes` (with `recipe_hash`) | missing | Render numbers `r{n}` in `cuts/` keys |
| `qc_results` | missing | |
| `audio_items` | missing | |
| `gates` (with version) | missing | `clips.state` plus `cardMessageId` is a one-kind gate |
| `spend_ledger` | missing | `agent_runs` (Claude only, reserve-then-settle pattern already there) |
| `consents` | missing | `partner_consent` is only a yellow flag |
| `library_items` | missing | |
| `lessons` gains scope and stage | partial | `lessons.scope` exists with clip-only values |
| `agent_runs` gains project id | partial | Has `source_id` |

### 2.3 Contract versions

| Plan item | State | Where |
|---|---|---|
| Brief v2 (clips with `edit`, long-form segments, `approve_odds`, `render`) | exists | `shared/contract.ts`, `docs/contract.md`; v1 upgrades on read |
| Studio EDL, contract v3 (`plan.segments`, framing, captions, beats on word ids, sound, grade, variants) | missing | Sketch only in the Studio design |
| Film `film.json`, contract v4 (project, bible refs, scenes, shots) | missing | Sketch only in the plan, section 4.3 |

### 2.4 Provider layer and QC

| Plan item | State | Notes |
|---|---|---|
| `ImageGen`, `VideoGen` (generate, transform, extend), `Voice`, `Music`, `Sfx`, `LipSync`, `Matte`, `Upscale` | missing | The pattern to copy exists: `Transcriber` (with `FallbackTranscriber`) and `Renderer` are interfaces with fakes in `tests/helpers/` |
| Routing table in config | missing | `shared/config.ts` has none |
| Ledger: estimate, reserve, submit, poll stored job id, reconcile | partial | `runAgent` already reserves at the cap and settles on the result, for Claude only |
| Per-provider semaphore | missing | |
| Recipe cache | missing | |
| QC 0 Technical | missing | Probe exists; no blackdetect, freezedetect, silencedetect |
| QC 1 Identity | missing | |
| QC 2 Text (OCR) | missing | |
| QC 3 Anatomy and 4 Story fit (vision on a contact sheet) | missing | `runAgent` takes text only |
| QC 5 Rye | partial | Review cards |

### 2.5 Gates

| Gate | State | Notes |
|---|---|---|
| G1 Pitch, G2 Bible, G3 Animatic, G4 Shot exceptions, G5 Fine cut, G6 Publish | missing | The card machinery (buttons, force-reply notes, verdict saved before any send, link-card fallback) is the base |
| Budget gate at 80% (Raise, Hold, Finish) | missing | Only the daily Claude ceiling, which defers work silently after one alert |
| Gate version so Telegram and MCP can't both decide | missing | Today's guard is the conditional `UPDATE ... WHERE state IN (...)` in `transitionClip`, which is the right idea |

### 2.6 MCP, lanes, library, Telegram

| Plan item | State | Notes |
|---|---|---|
| Our own MCP server (Streamable HTTP, OAuth, one account) with `list_projects`, `get_project`, `new_project`, `get_gate`, `decide_gate`, `redo_shot`, `rewrite_shot`, `set_budget`, `get_shot`, `add_lesson`, `import_asset` | missing | The app has no HTTP listener at all |
| Lanes and lane bibles (Divine Union, SEEDS, Regen Civics, Amora, `/lane new`) | missing | Everything assumes Divine Union (section 5) |
| Walls between lanes | missing | |
| Library ("search my footage", embeddings, `/find`) | missing | No list or delete in `BlobStore`, no vector storage |
| `/projects`, `/budget`, `/redo 12 sh07`, `/find`, `/consent`, `/look`, `/titles`, `/compare`, `/lane new` | missing | `/stats`, `/lessons` exist |
| Topics (one group, a thread per lane) | missing | Owner is a private chat; `message_thread_id` is never sent |
| Big files as a 7-day link | exists | `sendLinkCard` in `stations/05-review/review.ts` |
| Disclosure (label, description line, end card); C2PA test | missing | |

### 2.7 Studio design items (S1 to S3)

| Phase | Item | State |
|---|---|---|
| S1 | Normalize (H.264, SDR once, CFR 30, keyframe per second, stereo 48 kHz, denoise) | missing (stereo mapping and tone map happen per render) |
| S1 | Brand kit tokens and templates | partial (two prototypes in `design/exploration-2026-10-15`, not chosen, not wired) |
| S1 | HyperFrames graphics layer composited by ffmpeg | missing (dependency only in a worktree) |
| S1 | Studio audio chain (DeepFilterNet, compression, de-ess, bed 11 to 14 dB under) | partial (loudness only) |
| S1 | Grade and grain | missing |
| S1 | QC on the final file | missing |
| S1 | libass fallback | exists (it's the only caption path today) |
| S2 | Director and EDL | missing |
| S2 | Check validator (craft rules) | partial (`checkBrief` does contract rules, not craft rules) |
| S2 | Preview stills and the vision critic | missing |
| S2 | Hook variants and a pick on Approve | missing |
| S2 | Chapter cards, signature move, curated CC0 sound kit | missing |
| S3 | Multi-pass mining, pause-marked transcripts, filler words, face tracking, progressive delivery | missing |

## 3. What the multiplayer.earth site offers the Studio

The site lives at the repo root and deploys from `main` (`origin/main` is
`217a1ea`). The Studio branch's own copy of the root is old, so these paths
are read from `origin/main`. **The site's Railway service sits in the ReGen
Civics project, and its bucket (`AWS_BUCKET_NAME`, with a `multiplayer/`
prefix) is shared ground.** CLAUDE.md rule 4 forbids sharing tokens or
buckets and importing from outside `divine-union-studio/`, so every item
below is a pattern to copy into the Studio, not a module to import or a
credential to share.

| Piece | Where (`origin/main`) | What it does | Use for the Studio |
|---|---|---|---|
| R2 client and helpers | `server/voiceQuest.ts` (`s3()`, `put`, `getText`, `ListObjectsV2` paging), `server/storage.ts` | Lazy S3 client from env, put and read text, prefix listing | The Studio's `shared/blob.ts` is already better (streaming, presign). The listing loop is what `BlobStore` lacks for the library and cleanup. |
| Range streaming of private media | `server/voiceQuest.ts`, `GET /api/inbox/clip/:id/:n` | Pipes an R2 object with `Range`, 206 and `Accept-Ranges`, so audio and video seek in the browser | A review page that plays renders without presigned links |
| Prefix-guarded public proxy | `server/storage.ts` (`/storage/*`, only `multiplayer/`, no `..`) | Serves only one prefix, cached immutable | Pattern for serving approved assets only |
| Signed link to cookie login | `server/voiceQuest.ts` (`makeInboxToken`, `isInboxToken`, `/inbox/enter?t=`, 60-day httpOnly `mpe_inbox` cookie, `jose` HS256) | One-person auth with no accounts: the email carries a signed link | The cheapest auth for a Rye-only review page: the bot sends the signed link in Telegram |
| Voice recording in the browser | `client/src/components/quest/VoiceAnswer.tsx` | MediaRecorder with codec pick, live level bars, Web Speech live transcript, playback, re-record, type instead, 8-minute cap | Notes on a gate or a shot by voice from the review page; voice ideas for "Make it from nothing" |
| Voice upload endpoint | `server/voiceQuest.ts` `POST /api/quest` | Base64 audio in JSON, mime allowlist, size caps, honeypot, per-IP rate limit, R2 `inbox/{id}/clip-n.ext` plus `meta.json` | Shape of a "send a voice note from the web" door. Big video should not travel as base64; use presigned PUT instead. |
| Private inbox page | `client/src/pages/Inbox.tsx` | Locked view, newest first, play in place, mark heard, `noindex` | Closest existing thing to a gate review list |
| Email out | `emailRye()` in `server/voiceQuest.ts` (Resend) | HTML and text email with attachments | Not needed; Telegram is the Studio's mouth |
| Field Journal design system | `client/src/index.css` lines 709 to 866 (the `.mpe` tokens: kraft `#efe4cc`, paper `#f8f2e3`, ink `#24261d`, blue ink `#2b5672`, rust; `.mpe-display` Newsreader, `.mpe-mono` IBM Plex Mono, `.mpe-hand` Caveat, `.mpe-card`, `.mpe-btn`), `client/src/components/ScrollPainting.tsx`, `client/src/components/expedition/Trail.tsx` | Rye's chosen look for the site | A Studio review page in the same family. Note: Newsreader is also the A "Ministry" display face, so they can share type. |
| UI kit | `client/src/components/ui/*` (shadcn on Radix, about 50 components), Tailwind 4, wouter, tRPC, react-query | Dialog, tabs, table, slider, sonner toasts and more | Gate cards, shot tables, budget sliders |
| Health check | `server/_core/index.ts` `/health`, root `railway.toml` `healthcheckPath` | Gates promotion on a response | The Studio has no HTTP listener and no health check |
| Auth beyond that | `server/_core/context.ts` says "No login on this site" | | Nothing more to reuse |

**Where a `studio.multiplayer.earth` review page could live**

| Option | How | For | Against |
|---|---|---|---|
| **A. Inside the Studio service (recommended)** | Add a small HTTP server to `divine-union-studio/app/` (one port next to the bot), serve a static review page built inside `divine-union-studio/`, and attach `studio.multiplayer.earth` as a custom domain on the Divine-Union-Studio Railway service. The same listener can host `/health` and later the MCP endpoint (P6). | Keeps the wall: the Studio's own DB, R2 and bot; one codebase; MCP and the page share the same functions as the Telegram buttons | Needs a web build step in the Studio image; copy, don't import, the Field Journal CSS and `VoiceAnswer.tsx` |
| B. A `/studio` route on the multiplayer.earth site | New pages in `client/src/pages/`, routes in `server/` | The design system and auth are right there | The site runs in the ReGen Civics Railway project and would need the Studio's DB and R2 keys. Breaks CLAUDE.md rule 4. |
| C. A separate Studio web service | Its own Railway service in the Studio project | Clean separation | A third deploy to keep in sync; most work |

Only DNS (a CNAME on `multiplayer.earth`) is shared in option A, and that's Rye's step in Cloudflare.

## 4. Worktrees and branches

`git worktree list`:

| Worktree | Branch | HEAD | State |
|---|---|---|---|
| repo root | `claude/divine-union-starter-kit-xc4lb4` | `1147014` | The Studio's working tree; 3 untracked doc paths (section 0) |
| `.claude/worktrees/agent-ac76e5b51284d4503` | `worktree-agent-ac76e5b51284d4503` | `1147014` (same as the Studio branch) | Uncommitted: `hyperframes 0.8.160` added to `divine-union-studio/package.json` and the lockfile. The HyperFrames trial from 2026-10-15. Keep it if S1 starts from it; otherwise it's safe to drop after Rye says so. |
| `.claude/worktrees/multiplayer-earth-overhaul-1c6dea` | `claude/trailhead-copy` | `025cedf` | Website work, merged to `origin/main` as PR #12. Clean. Nothing for the Studio. |
| `.claude/worktrees/agent-a14b62f39708f6937` (folder only) | none registered | | A leftover folder from 2026-09-28; `git worktree list` doesn't show it. Its branch `worktree-agent-a14b62f39708f6937` (`b302b62`) is already in the Studio branch. Cleanup is Rye's call. |

Branches:

| Branch | Relevant to the Studio? | Notes |
|---|---|---|
| `claude/divine-union-starter-kit-xc4lb4` | Yes, the Studio | 71 ahead of `origin/main`; `origin` stops at `6c7fc40`; local has 2 more commits |
| `worktree-agent-a14b62f39708f6937` | Merged into the Studio branch | Stale; deletable |
| `worktree-agent-ac76e5b51284d4503` | HyperFrames trial | See above |
| `claude/voice-quest`, `claude/field-journal`, `claude/expedition`, `claude/trailhead-copy`, `claude/site-*`, `claude/multiplayer-earth-overhaul-1c6dea` | Website only; none touch `divine-union-studio/` | All merged to `origin/main`. The local `main` ref is stale (`15024f2`, 2026-09-25); use `origin/main`. `server/voiceQuest.ts` exists only on these branches and `main`, not on the Studio branch. |

## 5. Risks in the current code for many lanes and batch orders

### 5.1 Single-tenant assumptions

| Where | Assumption | Why it matters | Smallest fix |
|---|---|---|---|
| `shared/config.ts` `telegram.ownerChatId`; `shared/telegram.ts` `GrammyMessenger` sends every message to one chat | One person, one chat | Topics per lane, a partner reviewing a lane, or gates sent to the web all need a destination per message | Give `send` a destination (chat plus thread) resolved from the project's lane |
| `stations/01-capture/telegram.ts` access check: only `ownerChatId` or listed private chats | No groups | A Topics group is a different chat id; every update there would be dropped | Allow the Studio group id and read `message_thread_id` |
| `uploads.seq` and `#42-3` codes (`shared/ids.ts`) | One global numbering of uploads and clips | Shots, takes and gates need codes like `p12 sh07`; batch orders create many projects from one message | A project code scheme next to the upload one |
| `shared/budget.ts` | One daily Claude ceiling | The plan's money is monthly, per lane and per project, and mostly non-Claude | The ledger table, with the daily Claude ceiling as one rule inside it |
| `app/build.ts` loops: one loop per stage, each claims one row | One job per stage at a time in one process | A batch of 20 shorts with cutaways, or 100 shots polling providers, serializes behind one row; a 60-minute cut lease (`LEASE_MS.cut`) holds a whole upload | Per-item jobs (one shot, one take) with their own leases; polling loops that don't hold a worker while a provider renders |
| `stations/04-cut/station.ts` renders every clip of an upload in one lease, one at a time | Small uploads | Many clips per recording (S3) make one long job; a crash restarts only after the last saved brief, which is good, but no other upload's cut runs meanwhile | Claim clips, not uploads, for rendering |
| `saturdayBatch` cron (`app/main.ts`) | One weekly review moment for everything | Gates need to go out as they open, per lane | Gates send at once; the batch stays for clip cards in the Divine Union lane |
| `runAgent` purposes are a closed union; `agent_runs` has no project or lane | One kind of work | Spend per lane can't be reported; new agents need code changes in the one guarded file | Add `projectId` and `laneId` to the request and the row |
| Model ids: only `STORY_BRAIN_MODEL` and `STORY_BRAIN_MODEL_LONG` | One agent family | Showrunner, Writer, Director, critic and prompt writer want different tiers | Per-purpose model variables (still env only, per the rule) |

### 5.2 Hardcoded Divine Union and kayfabe assumptions

| Where | Assumption |
|---|---|
| `prompts/story-brain.md`, `prompts/lessons.md` | Open with "The Most Divine Union, a deadpan satirical comedy show" |
| `shared/learning-docs.ts` | Reads one `docs/canon.md`, `voice.md`, `what-works.md`, `kayfabe.md`, `real-offers.md` for every run |
| `stations/03-story-brain/station.ts` | Calls `applyKayfabe` and `applyRequiredHandling` on every brief |
| `shared/contract.ts` | `LAUGH_TYPES` in the schema; `SATIRE_TELL` (`#satire` or "comedy ministry") required on `money_mention` captions; `real_offer` CTA checked against `docs/real-offers.md` |
| `shared/flags.ts`, `shared/kayfabe.ts` | Flag set and triggers for a parody show (`pseudo_medical` fires on "energy", "field", "frequency"), which would flag sincere SEEDS and Regen Civics narration constantly |
| `shared/feedback.ts`, `stations/05-review/card.ts` | Snapshots and cards carry `laugh_type` and hook modes |
| `stations/03-story-brain/digest.ts` | Continuity reads the last 20 briefs of any kind; with lanes, a SEEDS brief would land in the Divine Union prompt, the exact leak section 5 forbids |
| `shared/lessons.ts` `activeLessons` | The best 12 lessons, globally; a lesson learned in one lane steers every lane |
| `stations/04-cut/plan.ts` `LAYOUT` | Inter, yellow karaoke highlight; one look for all output |
| `shared/config.ts` | `R2_BUCKET` default `divine-union`, `DIVINE_UNION_DRIVE_FOLDER_ID`, `DU_` prefixes (cosmetic; the plan keeps names for now) |
| `CLAUDE.md` rule 4 wording | "Separate from ReGen Civics" reads as a ban on a Regen Civics lane; the plan suggests rewording it (decision 3) |

### 5.3 Telegram-only paths

| Where | Why it blocks MCP or a web page |
|---|---|
| `stations/05-review/review.ts` `onButton` | The decision logic (transition, feedback, follow-up message) is fused with `answerButton` and force-reply prompts. MCP `decide_gate` needs the same function without Telegram ids. |
| Redo and Kill notes arrive as replies matched by message id (`findClipByRedoPrompt`, `askedWhy`, `findClipByCard`) | A note from MCP or the web has no Telegram message to reply to |
| `uploads.ackMessageId`, `clips.cardMessageId`, `redoPromptMessageId`, `feedback.promptMessageId` | State is keyed by Telegram message ids |
| `stations/01-capture/capture.ts` | The only download sources are Telegram files and Drive; a web upload or a library import has no path |
| No HTTP listener (`app/main.ts`) | MCP, a review page and a health check all need one |
| Callback data `a:<clipId>` (`card.ts`) | Clip ids are 30 bytes; a gate id plus version must stay under Telegram's 64-byte limit |

### 5.4 Other risks seen in passing

| Risk | Where |
|---|---|
| R2 grows without bound: raw uploads, every render, and every Redo's render are kept; the library will add takes "kept even when rejected" | No lifecycle rules; `BlobStore` has no delete (HANDOFF v2.1 list) |
| The Studio image has no browser, so HyperFrames rendering needs Chromium in the Dockerfile and more memory (the 6 GB raise is Rye's step) | `Dockerfile` runtime stage |
| `runAgent` gives the model no tools and text only; vision QC, the critic and Board picks need image input through the same guarded wrapper | `shared/agent.ts` |
| The plan's ffmpeg work (crossfades, ducking with `sidechaincompress`, detectors) must stay on the 5.1 filter list or the rule changes | `stations/04-cut/ffmpeg.ts` notes |
| The live test of v2 with real footage, PR #2 and the merge are still open | `docs/HANDOFF.md` "What to do next" |

## 6. Reading of the gap

- Stations 01 to 05, the contract discipline, the lease queue, the guarded agent wrapper and the review-and-learn loop are solid and tested. They are the right base for lanes and gates.
- Everything in the plan beyond clips is missing in code: no `lanes`, `projects`, ledger, provider layer, shots, gates, QC, library, MCP or web page.
- P1 has three foundations to lay before any provider adapter: a `lane_id` on everything that reads docs, lessons and briefs (5.2); a ledger that generalizes `runAgent`'s reserve-and-settle to every paid call; and decision functions split out of the Telegram handlers so MCP and a web page can call them (5.3).
- The site gives a ready pattern for a Rye-only web page (signed link to cookie, Range streaming, voice notes, Field Journal tokens). It should be copied into the Studio service, not hosted on the site.

## Handoff Breakdown

| YOU (Rye) | CLAUDE CODE | WAITING ON YOU |
|---|---|---|
| Decide whether the leftover `agent-a14b...` folder and the HyperFrames worktree can go | Wrote this inventory; changed no code | Commit and push of the plan, research and this inventory |
| If option A is chosen, add a `studio.multiplayer.earth` CNAME in Cloudflare later | Plan P1 from section 6 when asked | Where the review page lives (section 3) |
