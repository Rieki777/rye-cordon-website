# Build board: the Studio

The coordinator session keeps this board. The plan behind it is
`docs/plans/2026-11-17-the-studio.md`, section 8.

**Every package moves through these columns:**
1. `planned`: a plan exists in `docs/plans/wp-<id>.md`.
2. `building`: an agent is working in its own worktree.
3. `review`: tests and the in-build render tests pass; code review is under way.
4. `merged`: merged into the Studio branch.
5. `live`: deployed and checked on Railway.

**Rules for every package:**
- Tests come first.
- Outside APIs are mocked; the contract validator is never mocked.
- Every render test runs on the image's own ffmpeg inside the Docker build.
- No package changes another package's files without the coordinator's say.

## Status, 2026-11-22

Plan v2 items 3, 5, 6, 8 and 9 and the Rye lane fold are live (fcc18a7). Item 7 (Upload-Post) has a reminder for 2026-12-07; item 10 starts about 2026-12-22 once Rye's footage is in.

### Earlier, 2026-11-20

M0 and M1 are complete and live (M1 finished 2026-11-19 with 89aa7a8). On 2026-11-20 a red team, a steelman and an end-to-end QA run went through it; five fix lanes (kayfabe, money, ops, order flow, review UX) shipped every blocker, critical and high finding (live at 2865dda, migrations to 0024). Ranked upgrades: `docs/plans/2026-11-20-upgrades.md`. Next: the M1 acceptance test on Rye's first real order (`docs/plans/m1-drop-and-uplevel.md` section 10), then M2 and the music videos (`docs/plans/2026-11-19-music-videos.md`). What waits on Rye: `docs/setup/RYE-SHORTLIST.md`.

| ID | Package | Depends on | Status | Notes |
|---|---|---|---|---|
| 0.1 | Lanes in the code: lane id on uploads, briefs, lessons and agent runs; Divine Union rules (kayfabe, laugh types, prompts) scoped to its lane; lessons by lane and stage; `docs/lanes/<lane>/` bibles | n/a | live (ce88345) | The inventory (section 5.2) lists every hardcoded spot |
| 0.2 | Jobs table: claim with SKIP LOCKED, heartbeat, backoff, dead letters, fan-in, idempotency keys; port the station loops | n/a | live (dabeb12) | infrastructure.md, section 3.3 |
| 0.3 | Ledger for every paid call (estimate, reserve, actual, release); per-lane monthly budgets; `/costs` | 0.1 | live (9891a93) | Extends `runAgent`'s reserve and settle |
| 0.4 | `decideGate()` out of the Telegram handlers; a `gates` table with versions | 0.2 | live (3b54c9e) | The review room and MCP call the same function |
| 0.5 | Split into studio-api, studio-worker and studio-render (one image, a ROLE variable); Sentry | 0.2 | live (9bda88d); runs as one service until Rye adds studio-worker and studio-render | Rye creates the Railway services |
| 0.6 | Provider layer: interfaces, routing table, fakes; adapters for ElevenLabs, Gemini, Replicate, fal, Auphonic, Modal | 0.3 | live (cec114d) | Real calls need the keys |
| 0.7 | Feedback and memory engine core: `feedback_events` (lane, platform, stage, target, text or voice); the taste, process and bug sorter; scoped lessons with ops and helpful/harmful counts; per-stage metrics; `/feedback`; feedback hooks every later package must call | 0.1, 0.4 | live (267ec49) | Plan section 10; `docs/plans/wp-0.7-memory.md`. Later packages call `recordFeedback()` |
| 0.8 | Swappable stations: versioned recipes and routing per station; shadow-mode trials with side-by-side review | 0.6 | live (6804512) | Plan section 10 |
| E | Monthly Evolve review: the Studio writes a monthly digest (feedback, lessons, metrics, costs) that the scheduled review reads; proposals land in `docs/evolve/` | 0.7 | scheduled (1st of each month) | The review runs from Rye's machine; it first runs `pnpm evolve:digest` (WP 0.7), which writes `docs/evolve/inputs/YYYY-MM.json` |
| 1.1 | Drop page at studio.multiplayer.earth/drop: Uppy multipart to R2, resume, voice or text brief, magic link | 0.5 | live (3a45f5b) | Rye adds the domain and the DNS record |
| 1.2 | Orders and the order planner; G0 order sheet | 0.1, 0.4 | live (320500b), with W2, fill intents and director mode | |
| 1.3 | Normalize, sound sync, the Enhance station (voice and picture), Auphonic routing | 0.6 | live 2026-11-18 (2749d10; the first deploy failed: the image left out tests/helpers) | enhance.md, section 6; bake-off on Rye's clips |
| 1.4 | Multi-video mining; the lane-aware Director, its edit list (contract v3) and the Check validators; per-lane brand kits in HyperFrames | 0.1, 1.2 | live 2026-11-18 (3f5c18b; migration 0015_edl) | Ports the video-use and IT Reelsmaker rules |
| 1.5 | Render service: master plus platform variants, the graphics composite | 0.5, 1.4 | live 2026-11-19 (0062f94; migration 0017_renders; HyperFrames verified in the image; Chrome pinned by SHA-256) | |
| 1.6 | Platform profiles and the packaging station | 1.5 | 1.6a live; 1.6b live 2026-11-19 (89aa7a8; migration 0019_packages) | distribution.md, section 2 |
| 1.7 | Review room v1: phone feed, desktop board, batch approve, frame notes, per-order Telegram pings | 0.4, 1.5 | live 2026-11-18 (3398a81; migration 0016_review). Follow-up live: a failed re-edit reopens review; a successful Redo re-renders | |
| 1.8 | QC (technical) and the vision critic on contact sheets | 1.5 | live 2026-11-19 (ea42a84; migration 0018_qc; Check C24 to C26). Follow-up live: the review room shows the renders' media (78fc076) | |
| v2.3 | Decision buttons: `docs/setup/decisions.json` upserted at boot, `/decide` (5 at a time), `/decisions`, `pnpm decisions`; nothing answers itself | 0.4 | live 2026-11-22 (fcc18a7; migration 0025_decisions) | Boot log: 10 decisions added |
| v2.5 | Hand posting: daily post-today list (8:00 HST), Mark posted, the `posts` table (spacing, C21's 90-day look-back), per-lane switch (Regen Civics on, Divine Union off), the Divine Union checklist, `/bio`, `/today`, `/posted` | 1.6 | live 2026-11-22 (fcc18a7; 0026_posts) | Upload-Post replaces the posting later; reminder 2026-12-07 |
| L2 | The Rye lane folds into Regen Civics (`#rye` still works) | 0.1 | live 2026-11-22 (fcc18a7; 0027_rye_fold, data only) | `docs/plans/wp-l-rye-fold.md` |
| v2.6 | Music beds made with Suno: bed library, `#bed` intake, `/beds sheet`, the pick in the edit (Divine Union silent by default), ducking under the voice, Eleven Music fallback off | 1.5 | live 2026-11-22 (fcc18a7; 0028_music_beds) | Needs Rye's beds and his Suno plan tier |
| v2.8 | Divine Union launch kit: bios, reply guide, first nine, look swap (`pnpm look:swap`), `/reply` | 0.1 | live 2026-11-22 (fcc18a7) | The look waits on Rye's C, D or E and the look's font files |
| v2.9 | Weekly numbers: YouTube adapter, Sunday 9:00 digest, `/numbers`, outliers into feedback events, `pnpm youtube:auth` | v2.5 | live 2026-11-22 (fcc18a7; 0029_post_metrics) | YouTube waits on Rye's Google OAuth setup |
| fix | A Redo on a fallback keeps the warnings the edit before carried (QA test 26 seam) | 1.4 | live 2026-11-22 (fcc18a7) | `keepInherited` in Check |
| M2 | Library and `/find`, B-roll, voiceover and clone, music and sound, AI cutaways, hook variants | M1 | not started | |
| M3 | Publishing adapters, calendar, analytics, comment intake, our MCP server | M1 | not started | |
| M4 | Film engine (originals); P0 pilot first | M2 | not started | 2026-11-08 plan |
| M5 | Transforms (ReGen Ship) | M4 | not started | |

## Weave-ins from the workflow scan (docs/research/2026-11-17/workflow-scan.md)

Approved by Rye on 2026-11-17 ("build them into our workflow"). Each lands in the package named below.

| # | Weave-in | Goes into | Effort |
|---|---|---|---|
| W1 | Shot rubric: 7 dimensions scored 0 to 2, each failure with a timestamp and one fix; every critique must point at the problem and propose a fix | 1.8 critic; M4 QC | 1 day, prompt files |
| W2 | Multiple-choice clarifying questions plus a brief check (turn, payoff, one memorable moment, recurring motif) | 1.2 G0 (folded into its review fixes); M4 pitch gate | 1 day |
| W3 | Generate at 480p, upscale ourselves; blind trial against 720p | M4; M2 2.5 | 1 to 2 days |
| W4 | Seedance prompt compiler and linter from film.json: one style block, tagged references, 15 s chunks, lint rules | M4 board and shoot | 2 to 3 days |
| W5 | Three Claude Code skills for Rye's own sessions (idea to brief, brief to shots, edit) that output our contracts | M4 pilot tool | 2 to 3 days |
| W6 | A set window for regenerating broken shots, then picture lock, with a color-match pass on generated shots first | M4, M5 | 1 day |
| W7 | Checks across the sequence: durations add up, no three same-size same-move cuts in a row, exit lines, extensions capped at 2 | M4; M2 B-roll | 1 to 2 days |
| W8 | VO timing windows that never speed up the audio, plus one test shot before each batch | M2 2.3; M4 | 1 day |
| W9 | Cues composed in code: MIDI from the edit's timings, FluidSynth with a free MIT-licensed SoundFont, lane music rules as tests | M2 2.4 | 3 to 4 days |
| W10 | Trim the frozen first frame on image-to-video clips, plus fixed test cases for every prompt file | 1.8; M4 | 1.5 days |
| W11 | Lean film recipe as the M4 default. Generate video only for about 30 to 40% of runtime; the rest is real footage, stock, still images with parallax, and graphics. 480p plus our own upscale. Cheap engines for scenery (Wan, MiniMax, LTX on Modal). Narration over lip-sync. Series reuse of characters, places and the theme. Code-composed music. Target: about $60 to $80 per 10 to 12 minute episode, against about $350. Every saving is confirmed by a blind trial (Rye, 2026-11-17) | M4 | built into the M4 plan |

Plan corrections from the scan:
- Seedance 2.5 renders only at 480p and 720p (per fal), so the 1080p tier and the "Runway at 1080p" route need re-checking before M4.
- `max_takes: 3` is optimistic.
- Expect several fine-cut rounds on the first originals.

## Publish targets waiting for M3

| Target | Contract | Notes |
|---|---|---|
| multiplayer.earth reel ("📽️ & 📜", /reel) | POST https://multiplayer.earth/api/reel/publish with `Authorization: Bearer $REEL_PUBLISH_TOKEN`. Body is one item or an array: id (stable), title, url (https), plus optional kind, caption, youtubeId, videoUrl, thumbnail, lane, platform, publishedAt. Re-sending an id replaces it; DELETE /api/reel/publish/<id> removes one. Spec: docs/REEL-PUBLISH.md on branch claude/living-ground (PR #14, not merged yet) | Rye asked that every published video go there. **Lane wall: Divine Union never publishes to the reel**, because it has no link to Rye's real identity. REEL_PUBLISH_TOKEN is set on both services (Rye asked the website session to set it, 2026-11-17; checked by name). The door goes live when PR #14 merges. It's a narrow, publish-only token, so it isn't a shared platform credential under rule 4 |

## Decisions log

| Date | Decision | By |
|---|---|---|
| 2026-11-08 | Studio budget tier, cap about $450 a month | Rye |
| 2026-11-08 | Lanes, with walls between them | Rye |
| 2026-11-08 | Raise memory 3 to 6 GB (Rye applies it himself) | Rye |
| 2026-11-17 | The Studio serves every engagement under multiplayer.earth; this session coordinates the build to production | Rye |
| 2026-11-17 | Standing permission: push and deploy the Studio branch when all tests and in-build render tests pass. Still ask before destructive steps, account or billing changes, and merges into main | Rye |
| 2026-11-17 | ReGen Ship runs as a series on SEEDS | Rye |
| 2026-11-17 | Amora lane on hold; any Amora content comes through the Regen Civics lane for now | Rye |
| 2026-11-17 | Start M0 | Rye |
| 2026-11-17 | Studio root Google account: multiplayerearthstudio@gmail.com. Email aliases studio@, du@, seeds@, civics@, ship@multiplayer.earth forward to rieki@pm.me (Namecheap) | Rye |
| 2026-11-17 | Accounts: keep the existing SEEDS YouTube channel and the Divine Union TikTok; every other lane account is new (including new Instagram for Divine Union and Regen Civics). Regen Civics lane gets its own Studio-owned accounts, not the ReGen Civics platform's. Rye links accounts himself later | Rye |
| 2026-11-17 | Meta Business Portfolio "Multiplayer Earth Studio" created (Rye full control), separate from The HEART Collaborative | Rye |
| 2026-11-17 | Raw uploads are deleted from R2 after 180 days (originals stay in iCloud) | Rye |
| 2026-11-17 | YouTube: new Brand channels The Most Divine Union (@TheMostDivineUnion) and Regen Civics (@RegenCivics) under rieki.cordon@gmail.com, next to SEEDS (@SEEDSRegenerativeEconomies); the Studio account gets owner access later | Rye |
| 2026-11-17 | Approved downloads: deep-filter 0.5.6 binary, onnxruntime-node 1.31.1, YuNet face model (for package 1.3) | Rye |
| 2026-11-17 | Divine Union look reopened: liked A1 (bare serif hook card), B3 (11,111 counter), B4 (quiet greige end card); disliked A2 and B2 (caption and lower third); "not in love" overall. A narrative brief plus a fresh visual direction brief come first; brand kits stay swappable until then | Rye |
| 2026-11-17 | Social accounts wait for a social media plan (lane x platform, unique content per platform; first audiences TikTok, YouTube, LinkedIn, Instagram/Facebook) | Rye |
| 2026-11-17 | Generated video at 720p is fine; don't pay a premium for 1080p generation. Final masters render at platform size, and generated shots are upscaled only when it's cheap and passes a blind trial (W3) | Rye |
| 2026-11-17 | Live spine, AI fills: on-screen talking is always live; AI shots and fillers are laid over real footage to bring filmed scenes to life. Director mode for ideas proposes a live shoot list plus generated fills. No AI presenters or lip-sync by default. Planner and Director plan fill intents; M2 2.5 is the scene-augmentation engine; M4 is reshaped (plan section 2b) | Rye |
| 2026-11-17 | Weave-ins W1 to W11 (scan plus lean film recipe) approved | Rye |
| 2026-11-17 | Social plan answers: hold the lane x platform map for now; pace 2 to 5 posts a week per platform; no posting or testing until the whole workflow is built; 20 minutes a day of comments is fine; SEEDS handles follow the YouTube handle; Amora later | Rye |
| 2026-11-17 | Divine Union is fully separate from Rye: his character there is "Brad Gardens"; his personal LinkedIn carries only Regen Civics, the ReGen Ship and regenerative content | Rye |
| 2026-11-17 | Divine Union tell: the absurdity is the tell. Never say "comedy"; prices clear an absurdity floor ($11,111+ or absurd units); health-type claims are always absurd in kind and stay hard-flagged; the bio carries an in-world absurd line. Package K builds it | Rye |
| 2026-11-17 | SEEDS merges into Regen Civics ("ReGen Civics is my evolution of SEEDS"). All regeneration content, the ReGen Ship and the priestess series go to Regen Civics. The SEEDS YouTube channel (2,220 subscribers) becomes Regen Civics' YouTube home; handle "regencivics" on the other platforms. Package L merges the lanes in code | Rye |
| 2026-11-17 | One-month services and cost audit scheduled for 2026-12-17; monthly Evolve review on the 1st | Rye |
| 2026-11-19 | Approved the chrome-headless-shell download (152.0.7977.30, to pin its SHA-256) | Rye |
| 2026-11-19 | Music videos and Suno join the Studio; quality bar "Working as Intended" (Telosapien); the hymns first, in Regen Civics. Plan: docs/plans/2026-11-19-music-videos.md, decisions in its section 12 | Rye |
| 2026-11-21 | Render service yes: `studio-render` (ROLE=render, 8 GB, 8 vCPU, one replica); the main service runs as ROLE=core (api and worker) | Rye |
| 2026-11-21 | Divine Union is not booking: the end card reads "The Field is at capacity. Remain adjacent."; for now the lane grows followers and makes the content | Rye |
| 2026-11-21 | #funny, #skit, #sketch and #humor give the joke away (now refused by default); hashtags lean further into the sincerity (#purewisdom, #divineguidance) | Rye |
| 2026-11-21 | Default lane is Regen Civics (all regeneration: the ReGen Ship, his site and more), then Divine Union | Rye |
| 2026-11-21 | "apply", "schedule", "buy" and "DM" stay refused in every Divine Union field for now | Rye |
| 2026-11-22 | Posting freeze lifted for Regen Civics (Divine Union stays frozen until its look is approved and its bios carry the tell) | Rye |
| 2026-11-22 | The Rye lane folds into Regen Civics, as SEEDS did; two lanes remain | Rye |
| 2026-11-22 | No Railway MySQL backups yet; the nightly R2 copy stays the only backup | Rye |
| 2026-11-22 | Build now from plan v2: decision buttons (3), hand posting (5), music beds made with Suno (6), Divine Union launch kit (8), weekly digest (9). Upload-Post (7): remind him on 2026-12-07. Library, B-roll and voiceover (10): starts about 2026-12-22 once his content is in. The canary (2) and the rest wait until he asks. EDL export to Resolve stays on the list (deferred, not cut) | Rye |
