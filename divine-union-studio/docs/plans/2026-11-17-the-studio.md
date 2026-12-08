# The Studio: Rye's production studio under multiplayer.earth

*Plan, 2026-11-17. This is the master plan. Two earlier plans become parts
of it:*
- *`2026-11-08-film-studio.md`: the film engine (original films and transforms).*
- *`2026-10-15-studio-design.md`: the look, the edit list and the critic.*

*Research behind it, with sources and dates:*
- *`docs/research/2026-11-17/`: inventory, build-vs-adopt, enhance, distribution, infrastructure.*
- *`docs/research/2026-11-08/`: models, transforms, audio, assets, agentic filmmaking, story and platforms.*

## 1. What the Studio is

The Studio is Rye's one production house for every thread he holds:
- Regen Civics (SEEDS merged into it, 2026-11-17);
- Amora;
- the ReGen Ship;
- The Most Divine Union;
- whatever comes next.

It runs under multiplayer.earth, the site that already holds all of those
engagements.

Rye makes content and hands it over. He sends 5 or 6 videos, or one, plus a
prompt about what he wants. The Studio does the rest:
- cleans up the voice and picture to studio quality;
- finds the best moments across all the videos;
- cuts them;
- adds animation, graphics, B-roll, voiceover, music and AI shots where they help;
- packages every piece for every platform, each one optimized for that platform.

Rye approves. It posts. It measures how each piece did and learns, per
lane, per platform, and from every note he gives.

## 2. How an order runs

**Rye's side:** he opens `studio.multiplayer.earth/drop` on his phone, picks 6 videos from Photos, and records a voice note:
- "These are from the Amora build week and the ship.
- Make a YouTube piece on the build.
- Make Amora hiring shorts.
- Make ship shorts with some pirate fun.
- Use my voice for a short narration on the long one."

Uploads go straight to storage, resume if the phone sleeps, and have no 2 GB limit. Telegram still works for one-off videos.

**What the Studio does, step by step:**

1. **Intake.** Each upload is saved, logged and given a working copy:
   - H.264 SDR, with HDR tone-mapped once;
   - constant frame rate;
   - stereo audio.
   Clips shot at the same moment on different phones are synced by their sound.
2. **Understand.**
   - Transcripts, with every word timed and every speaker told apart.
   - Scene and shot detection, faces, loudness, silence.
   - A short description of every shot. Each shot is also indexed into the library, so "search my footage" works forever after.
3. **Order plan (gate G0).** The order planner reads the transcripts, the prompt and each lane's bible. It returns an order sheet:
   - which pieces;
   - for which lane and which platforms;
   - at what length;
   - with what added (graphics, B-roll, voiceover, AI shots);
   - an estimated cost;
   - when it should post.
   Rye approves it, edits it, or kills pieces. This is the cheapest place to steer. It can combine moments from different videos into one piece.
4. **Enhance**, run only on footage the cut keeps.
   - **Voice:** denoise with a safe cap that keeps ambience and music; EQ, de-ess and gentle compression; echo and wind repair through Auphonic for bad rooms like the RV.
   - **Picture:** white balance, exposure, low-light denoise, stabilization, and one color match per phone per scene, so six phones look like one camera.
5. **Direct.** Per piece, the Director writes an edit decision list:
   - cuts;
   - framing for each aspect ratio;
   - captions in the lane's style;
   - graphics beats;
   - B-roll and cutaways;
   - voiceover lines;
   - music and sound;
   - 2 or 3 hook variants.
   Code checks it against the craft rules: cuts on word boundaries, joke holds, reading speed, safe zones, licensed assets only.
6. **Make.** Assets come from these sources:
   - B-roll from Rye's library first, then stock;
   - graphics from the lane's HyperFrames templates;
   - voiceover in Rye's cloned voice or a designed voice;
   - music beds and sound effects;
   - generated cutaways and transforms through the provider layer, inside the order's budget.
7. **Render.** Render workers produce the master and every platform variant: 9:16, 4:5, 16:9, and lengths for each platform. The graphics are composited in the same pass.
8. **QC.**
   - Technical checks: loudness, black or frozen frames, sync.
   - Then a vision critic on contact sheets.
   - Failures are fixed and re-rendered, at most twice, before a human sees them.
9. **Package.** Each platform gets a complete, ready-to-post package:
   - the video;
   - cover or thumbnail;
   - title;
   - description;
   - hashtags;
   - captions file;
   - chapters for long-form;
   - the AI-content flag;
   - the made-for-kids answer;
   - a first comment;
   - a posting time.
   All of it follows that platform's profile and that lane's voice.
10. **Review room (gate G-final).** The pieces appear at `studio.multiplayer.earth/review`:
    - **Phone:** a vertical feed, swipe through, Approve or Redo with a voice or text note.
    - **Desktop:** a board for batch approval and side-by-side variants.
    - Notes can be pinned to an exact frame.
    - Telegram pings "Order 14: 23 pieces ready" with a link.
11. **Publish.** Approved packages are scheduled to each lane's own accounts. Rye can post by hand at first (download the package) until he's ready to let it post.
12. **Measure and learn.**
    - Views, retention, saves, shares and comments come back from each platform.
    - Rye's Approve, Redo and Kill calls, his notes, and the numbers all become lessons, scoped by lane, platform and stage.
    - The system tracks how often it predicts his call. Where it's reliably right, it offers to skip that gate. He decides.

A first order of 6 videos should return in hours, not days. Most of the
time goes to rendering and Rye's review.

## 2b. Live spine, AI fills (Rye, 2026-11-17)

How the Studio uses AI generation, in Rye's words: on-screen talking is
always live. Typically he hands over raw video full of talking, and the AI
shots and fillers are laid over it to bring an already-filmed scene to life.

The rules every station follows:

1. **The spine is real footage.** Rye's (and his guests') real talking is
   the backbone of every piece. Its timing, words and performance drive the
   edit. No AI presenter, no AI lip-sync of a real or invented speaker in the
   default flow.
2. **AI fills, it doesn't replace.** Generated shots, images and graphics
   appear as:
   - cutaways that show what Rye is describing;
   - B-roll and scene-setters;
   - transitions;
   - illustrated moments (the RV becoming a pirate ship, a forest-garden village he's talking about);
   - overlays such as sacred geometry behind him or a map;
   - short filler shots that cover a jump cut.
   They sit on top of, or between, the live spine and never cover a punchline or a face mid-line.
3. **Director mode for ideas.** When Rye talks out an idea instead of sending footage (a voice note or text brief for an original), the Studio acts as his director. It proposes:
   - **what to film live:** a shoot list with the talking parts, the angles, which phone, where, and roughly how long;
   - **what the Studio will generate around it.**
   Rye films, drops the footage, and the normal order flow takes over. Fully generated pieces are the exception, used only when Rye asks or when a moment has no possible live version, and never with fake on-screen talking.
4. **Budget follows the spine.** Because generation covers only the
   illustrated moments, the lean recipe (W11) is the default everywhere: real
   footage, stock, stills with parallax and graphics first, then AI video
   only where motion and characters truly matter.

What this changes in the build:
- **M2's AI cutaways (2.5) are the main way generation reaches Rye's content.** This is the scene-augmentation engine: find visual moments in the transcript, decide fill type (library, stock, graphic, still plus parallax, AI image, AI video), generate cheaply, color-match to the live footage, and composite on word boundaries.
- **M4 becomes "Director mode plus scene augmentation."** It keeps the film engine's bible, board and money gate for the generated parts. It adds the shoot-list output for Rye's live parts, and it drops AI presenters and lip-sync from the default path.
- **The order planner (1.2) and Director (1.4) plan "fill intents" on each piece** (where a cutaway or overlay would help, and why), even before M2 can execute them, so the review room can show the planned fills.

## 3. Lanes

A lane is one engagement with its own audience. Lanes share the engine, the
library and the budget, and nothing that the audience sees.

| Lane | What it makes | Tone | Accounts owned by |
|---|---|---|---|
| **Regen Civics** | Civic and regenerative movement explainers, stories, calls to join; the land, homestead and forest-garden films; the priestess time-travel series (`#priestess`) | Sincere; land films and the priestess series for family co-viewing | Studio; its YouTube home is the former SEEDS channel |
| **Amora** | Amora (amora.cr), the Amora Game, hiring | Sincere | Amora; the Studio gets partner access |
| **ReGen Ship** | The solar pirate ship: build, voyages, the pirate fun | Playful | Studio; runs as a series on Regen Civics (`#ship`) |
| **Divine Union** | The Most Divine Union | Deadpan satire, kayfabe rules | Studio |
| **Rye / multiplayer.earth** | Rye's own voice across all of it | Personal | Rye |
| **New lanes** | `/lane new` plus a description: Claude drafts the bible, Rye approves | Set per lane | Set per lane |

**SEEDS merged into Regen Civics** (Rye, 2026-11-17): "ReGen Civics is my
evolution of SEEDS." All regeneration content, the ReGen Ship and the
priestess series go to Regen Civics, and the SEEDS YouTube channel becomes
its YouTube home. `#seeds` still works and means Regen Civics
(`docs/plans/wp-l-seeds-merge.md`).

**Each lane has a bible** in `docs/lanes/<lane>/`:
- audience and promise;
- tone;
- canon and voice docs;
- banned moves;
- brand kit (fonts, colors, caption style, graphics templates, music themes);
- characters and voices;
- formats;
- accounts;
- disclosure line;
- monthly budget;
- its own lessons.

Lanes map to the engagements on multiplayer.earth, so a new engagement on
the site can start a new lane draft.

**Walls:**
- **Every agent run loads one lane's bible and lessons.** Kayfabe and the satire flags run only in Divine Union, and sincere lanes never see them.
- **Library items are lane-private by default.** Rye's real land, ship and travel footage is tagged `shared`.
- **Publishing refuses any piece going to another lane's account.**

The inventory found the current code assumes Divine Union everywhere: kayfabe on every brief, laugh types in the schema, show-specific prompts, one global lesson set. Pulling those into lane scope is the first build package (section 8).

## 4. Studio quality

The research's main finding: almost all of it can run automatically, on
CPU, for cents.

**Voice.**
1. DeepFilterNet3 with a 12 to 18 dB cap. Uncapped, it erases music and ambience.
2. Then an ffmpeg chain: high-pass, presence EQ, de-ess, gentle compression.
3. Then the existing two-pass loudness pass.
4. Clips that score badly, like RV echo, wind or crowds, are routed to Auphonic: dereverb, leveler, AutoEQ, its new Studio Voice rebuild. About $1 an hour of audio.
5. ElevenLabs Voice Isolator ($0.12 a minute) is the last resort.
6. A bake-off on Rye's own clips picks the defaults.

Adobe Podcast has no public API, and Dolby's enhance API is gone.

**Picture.** All of these run in ffmpeg on CPU:
- white balance;
- exposure with temporal smoothing;
- low-light denoise;
- stabilization;
- face-tracked reframing;
- per-camera color match.

Upscaling and relighting go only on chosen hero shots, through GPU jobs on Modal or Beeble. A note on "lighting": no API relights a talking head well yet. So studio light in post means color correction plus a lane grade, done carefully. The biggest lighting gain is a $30 light on set. Section 10 has a one-page shooting guide for Rye.

**Multi-camera.** Clips are synced by their sound with a small, dependency-free routine (tested to the millisecond). Then one color match is fitted per phone per scene.

**Safe vs taste.** Denoise caps, levels, loudness, stabilization and white
balance run automatically. Grades, relights, voice rebuilds and upscales
show up in review as a before/after toggle, so Rye's eye decides, and his
calls teach the defaults.

Cost: about $0.05 to $0.40 per raw hour automatically, $25 to $40 a month
at 10 raw hours. The full recipe is in `docs/research/2026-11-17/enhance.md`, section 6.

## 5. Packaging and publishing

**Platform profiles** are data, one per platform:
- size;
- length;
- safe zones;
- caption style;
- loudness;
- title, description and hashtag limits;
- cover rules;
- chapters and captions files;
- AI-label field;
- made-for-kids answer.

The platforms: YouTube long and Shorts, TikTok, Instagram Reels and feed, Facebook, LinkedIn, X, Threads, Pinterest, Bluesky. The research has the full table (`distribution.md`, section 2). A platform changes its rules, we edit one profile.

**What changed since September:**
- YouTube no longer needs its API audit before public uploads (November 2). Our own Google Cloud project can publish from day one.
- YouTube Shorts thumbnails can be set by API (November 3).
- Instagram, Facebook Reels and X now take an AI-label flag through their APIs.

**The publishing stack, about $32 a month:**
- **Our own adapters** for YouTube and Meta (Instagram, Facebook, Threads). We need full control there: caption tracks, translated titles, Trial Reels, insights, the bio check.
- **Upload-Post** ($26 a month, billed yearly, priced per lane rather than per account) for TikTok, LinkedIn and Pinterest, and as the fallback for everything.
- **Bluesky** direct, free. **X** pay-per-use, about $2 a month.

Zernio was the September pick, but at about 27 accounts it would cost about $99 a month.

**Kept by hand in YouTube Studio:** Test & Compare thumbnails and dubbed audio tracks have no API. The Studio prepares them, and Rye adds them in a few taps.

**Accounts.** The full map is in `distribution.md`, section 6.5.
- One YouTube Brand Account channel per lane under one Studio root Google account, with Rye's personal account as a second owner.
- One Meta Business Portfolio with two admins.
- A TikTok account per lane: Creator accounts keep music and creator rewards, Business accounts suit organizations like Amora.
- LinkedIn Pages for Regen Civics and Amora.
- Email aliases on multiplayer.earth.
- A Bitwarden vault with a collection per lane, and hardware keys on root accounts.
- Amora owns Amora's accounts and gives the Studio partner access. Nobody shares a password.

**Start now** (`docs/setup/2026-11-17-lane-accounts-prompt.md`):
- reserve handles everywhere;
- lock and auto-renew the domain;
- request YouTube Advanced Features on each channel. Chapters, pinned comments, Test & Compare and multi-language audio wait on it.

## 6. What we adopt, borrow and build

| Capability | Decision | Why |
|---|---|---|
| Clip mining, cutting, lane grammar, order planning, learning | **Build** (exists in part) | No vendor sells taste per lane. Their defaults (hype captions, virality scores, silence removal) would break Divine Union's timing and flatten the sincere lanes |
| Cut rules | **Borrow** from video-use (MIT) and IT Reelsmaker (MIT) | Their hard cutting rules and measured timings become our validators |
| Graphics | **Build** on HyperFrames (Apache-2.0) | Remotion stays the backup. Render APIs cost 10 to 50 times more than our own renders |
| Voice cleanup | **Adopt** Auphonic for bad rooms | DeepFilterNet3 and ffmpeg cover the rest |
| Voiceover, music, sound effects | **Adopt** ElevenLabs | Plus Lyria and stock libraries for music |
| Stock and embeddings | **Adopt** Pexels, Pixabay, Coverr and Gemini embeddings | Free or nearly free |
| AI shots and transforms | **Adopt** through our provider layer | Replicate, fal, Gemini, Runway, Beeble, behind one interface so models swap by config |
| Publishing | **Adopt** Upload-Post; **build** YouTube and Meta adapters | Section 5 |
| Review room, drop page | **Build** at studio.multiplayer.earth | Frame.io would split decisions across two systems |
| GPU jobs | **Adopt** Modal | $30 of free credit a month likely covers us |
| Clipping APIs (OpusClip, Klap, Submagic) | **Skip** | Only a one-time $10 Klap benchmark against our own picks. OpusClip's terms take a permanent license on uploads, a problem for friends' footage |

**For Rye's own Claude Code sessions,** when he wants to edit by hand with Claude, worth installing:
- video-use;
- IT Reelsmaker;
- the ElevenLabs and fal skills;
- the HyperFrames plugin.

The Studio's server pipeline doesn't depend on any of them.

## 7. Architecture

```
 Rye: phone / laptop / Claude app
   |  Telegram (pings, quick taps)   studio.multiplayer.earth (/drop /review /costs)   Claude chat (our MCP)
   v
 studio-api      bot + Bot API server, web pages, auth, presigned uploads, gate decisions, MCP
 studio-worker   stations, agent runs (capped), provider jobs, the ledger
 studio-render   ffmpeg 7.1 + headless Chrome (HyperFrames), 1 to 3 replicas
 MySQL           jobs, orders, deliverables, gates, ledger, lanes, lessons, library index
 Cloudflare R2   every media byte; raw to cheaper storage at 30 days, deleted at 180 (originals stay in iCloud; Rye, 2026-11-17)
 Modal           GPU jobs (heavy denoise, mattes, upscales), called with presigned links
 Providers       Deepgram, Claude, ElevenLabs, Auphonic, Gemini, Replicate, fal, Upload-Post, YouTube, Meta
```

**Rules that carry over:**
- Stations share state only through the contract files: `brief.json` today, the order and edit-list contracts next.
- Statuses change only in `shared/status.ts`.
- Every Claude run has turn and budget caps.
- Every paid call reserves budget in the ledger before it runs.
- Gates are database rows, so nothing waits in memory for Rye.
- Decisions run through one function, whether they come from Telegram, the review room or Claude chat.

**Orchestration.** We harden our own MySQL queue into one jobs table:
heartbeats, retries, dead-letter alerts, waiting on child jobs, idempotent
paid calls. That takes 3 to 5 days, with no second source of truth.
Temporal Cloud stays the measured fallback.

**Where it lives.** The Studio keeps its own Railway project. The web pages
are served by `studio-api` at `studio.multiplayer.earth`, a custom domain.
That keeps the Studio walled from the ReGen Civics Railway project, where
the multiplayer.earth site runs. Useful site code gets copied, not imported:
- the signed-link login;
- R2 streaming;
- the voice recorder;
- the Field Journal design tokens.

## 8. The build: milestones and packages

This session is the coordinator. Every package follows the same loop:
1. A written implementation plan.
2. Built in its own worktree by an agent, test-first.
3. Every render test runs on the server's own ffmpeg inside the Docker build.
4. Code review.
5. Merged, then deployed.

I keep the board in `docs/BUILD.md`. Rye gets one short decision list per
milestone, and a demo on his own footage at the end of each.

| Milestone | What Rye can do when it lands | Packages |
|---|---|---|
| **M0 Foundations** (about 1.5 weeks) | Same bot, sturdier; costs visible | 0.1 lanes in the code (lane id everywhere, Divine Union rules scoped to its lane, lessons by lane and stage); 0.2 jobs table; 0.3 ledger for every paid call plus `/costs`; 0.4 decisions out of Telegram (one `decideGate()`); 0.5 split into api, worker and render, plus Sentry; 0.6 provider layer with fakes |
| **M1 Drop and up-level** (about 3 to 4 weeks) | **Drop 5 or 6 videos plus a prompt; get studio-cleaned, cut, captioned, branded pieces for every platform, packaged and approved in the review room** | 1.1 drop page; 1.2 orders and the order planner (G0); 1.3 normalize, sync, enhance; 1.4 multi-video mining and the lane-aware Director with checks (Studio S1 and S2); 1.5 render service and variants; 1.6 platform profiles and packaging; 1.7 review room v1; 1.8 QC and the critic |
| **M2 The magic** (about 3 weeks) | Pieces with B-roll, graphics depth, his voice or a designed voice, music, sound, and AI fills over his live footage (section 2b) | 2.1 library and `/find`; 2.2 B-roll station; 2.3 voiceover and voice clone; 2.4 music and sound; 2.5 AI cutaways through the provider layer; 2.6 hook variants and lessons per lane |
| **M3 Out to the world** (about 2 to 3 weeks, overlapping M2) | Approved pieces post themselves on schedule; numbers come back and teach | 3.1 YouTube and Meta adapters; 3.2 Upload-Post adapter, Bluesky, X; 3.3 the calendar per lane; 3.4 analytics into lessons; 3.5 comment intake (replies stay manual); 3.6 our MCP server for Claude chat |
| **M4 Director mode plus scene augmentation** (about 4 weeks) | Idea in: a shoot list for Rye's live parts plus generated scenes around them (section 2b); the Regen Civics priestess series as stylized generated scenes narrated live | The film engine from the November 8 plan, reshaped: showrunner, shoot list, bible, board, animatic (the money gate), generate fills, QC, edit, versions. Lean recipe (W11) and the scan's weave-ins (W3 to W10) built in. No AI presenters or lip-sync by default |
| **M5 Transform** (about 3 weeks) | Real footage plus a prompt: the ReGen Ship pirate piece | Consent registry, identity-first transforms, VFX elements and mattes, color match |

**Order and timing:**
- M0 and the start of M1 can overlap.
- M2 and M3 can run side by side.
- About 3 to 4 months to all of it, with M1 (his core ask) live in about 5 weeks.

**The final acceptance test:** Rye's real order of 5 or 6 videos with a prompt
that asks for everything, run end to end, and posted after his approval.

## 9. Money (Studio tier, cap about $450 a month)

Recomputed with real volume. The infrastructure research assumed 2 TB of raw
footage a month. Six videos a week at 1 to 4 GB is about 0.1 to 0.4 TB.

| Running cost | Monthly |
|---|---|
| Railway: api, worker, render, MySQL, a little egress | $45 to $60 |
| R2 storage, with the 30/90-day rules | $10 to $20 |
| Claude: order planning, Director, critic, packaging copy | $40 to $60 |
| Deepgram | $5 to $10 |
| ElevenLabs Creator | $22 |
| Enhance (Auphonic for bad rooms; Modal on free credits) | $10 to $25 |
| Publishing: Upload-Post (yearly), X, Bitwarden | about $32 |
| Sentry, Langfuse | $0 (free tiers) |
| **Running total** | **about $165 to $230** |

That leaves about $220 to $285 a month for AI generation. Suggested split:
- Regen Civics: $180 (SEEDS' $150 plus its own $30, merged 2026-11-17);
- Amora: $25;
- Divine Union: $20;
- reserve (Ship transforms, retakes): $30.

That buys a 5 to 7 minute original land or priestess piece a month on the lean mix,
or a 10-minute episode every other month. During the M0 to M3 build months,
generation spend is close to zero, so the real bill runs about $200.

**One-time costs:**
- two hardware security keys, about $110;
- Upload-Post billed yearly, $312 up front (or $39 a month, billed monthly).

## 10. A Studio that keeps getting better

*Rye's addition, 2026-11-17: the whole system should learn from him and
keep evolving as new tools come out.*

**1. Built in swappable pieces.**
- Every station sits behind an interface: Enhance, Direct, Graphics, Voice, Music, B-roll, Generate, Package, Publish.
- Each has a versioned recipe and a routing entry in config, so a better tool replaces an old one in one place.
- **New tools are tried before they're trusted.** A candidate runs in shadow mode on a slice of real work next to the current tool. Rye sees both side by side in the review room, and the better one wins on his eye and the numbers, not on a vendor's claims.

**2. Feedback everywhere.** Rye can react at every point, by tap, text or voice note:
- the order sheet;
- the enhance before/after;
- each edit;
- each piece;
- the titles, covers and thumbnails;
- the posting times;
- after posting ("how did that land?").

There's also a standing "process" door: `/feedback` in Telegram, or a button on every review room page, for notes about the workflow itself. For example "too many cards", "captions feel cheap", or "I want to approve whole orders at once".

The Studio sorts each note:
- **Taste** becomes a lesson.
- **Process** goes on the build backlog.
- **A bug** goes on the fix list.

It confirms what it heard in one line.

**3. A memory engine.**
- Every piece of feedback is stored as an event, with lane, platform, stage, the exact thing it was about, and the words or voice note.
- Events are distilled into lessons through small, reviewable edits (add, edit, confirm, contradict, retire), each scoped by lane, platform and stage.
- Every agent run loads the lessons for its scope. Each lesson keeps a helpful-or-harmful count from Rye's later calls, so weak lessons fade and strong ones stick.
- Per stage, the Studio tracks:
  - first-pass approve rate;
  - redo rate;
  - time to approve;
  - cost per piece;
  - how posted pieces perform.
- `/lessons` shows and edits the memory per lane. Nothing in it is hidden from Rye.

**4. A monthly evolution review.** On the 1st of every month, a scheduled Claude session runs the Evolve review:
- It reads the month's digest: feedback, lessons, stage metrics, costs, platform numbers.
- It scouts for new tools, models and prices for every station.
- It checks the platforms' rule changes.
- It writes `docs/evolve/<year-month>.md`: what worked, what Rye kept correcting, and ranked upgrade proposals with cost, risk and a shadow-test plan for each.

Rye approves proposals, and approved ones become build packages on the board. The review proposes; it never changes the live Studio by itself.

## 11. Decisions for Rye

1. **Regen Civics accounts:**
   - (a) a new Studio-owned set, or
   - (b) partner access to the existing ReGen Civics accounts.
   Either way, the project's rule 4 gets reworded. Proposed: "No shared tokens, buckets, bots, Railway projects or code with the ReGen Civics platform. A Regen Civics lane that makes videos about regen civics is allowed."
2. **ReGen Ship:** a series on Regen Civics (Rye, 2026-11-17, with the SEEDS merge).
3. **Standing permission to deploy** (suggested):
   - I push and deploy the Studio branch whenever all tests and the in-build render tests pass.
   - I still ask before anything destructive, any account or billing change, and merging into `main`.
   - This is what lets the build run without waiting on you.
4. **Raw footage retention:** delete raw uploads from R2 after 90 days, since your originals stay in iCloud Photos.
5. **Amora:** confirm Amora owns its accounts and gives the Studio partner access, and who on Amora's side admins them.
6. **Shoot guide:** yes or no to a one-page guide for capture. Light, phone settings, mic, room tone. It's the cheapest quality jump there is.
7. **Still open from earlier:**
   - the P0 pilot (the priestess opening, now on Regen Civics);
   - the priestess's name and series title;
   - your voice clone;
   - the Divine Union look and character titles.

## Handoff Breakdown

| YOU (Rye) | CLAUDE CODE (coordinator) | WAITING ON YOU |
|---|---|---|
| Run the provider walkthrough (`docs/setup/2026-11-08-studio-accounts-prompt.md`): four keys, memory to 6 GB | Wrote this plan, five new research reports, the build board and the lane accounts walkthrough | Decisions 1 to 7 above |
| Run the lane accounts walkthrough (`docs/setup/2026-11-17-lane-accounts-prompt.md`), starting with handles, the domain and YouTube verification | On your go: commit and push these docs, then start M0 (plan each package, build in worktrees, test, merge, deploy) | "Accounts done" messages, with names only |
| Gather the 5 or 6 videos for the final test | Report one decision list per milestone, with a demo on your footage | Your standing permission to deploy |
