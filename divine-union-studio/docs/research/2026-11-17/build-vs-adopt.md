# Build vs adopt: what already exists for the Studio, and what to use, copy or avoid

Research date: 2026-11-17. Track: build vs adopt. This note builds on the plan
(`docs/plans/2026-11-08-film-studio.md`) and on the earlier research, and doesn't repeat it:
- `2026-10-15/editing.md`: the clip editors, plus the evidence on captions, cut pace and the deadpan grammar.
- `2026-10-15/remotion.md`, `hyperframes.md` and `skills.md`: the render engines and the motion skills.
- `2026-09-28/clip-mining.md`, `publishing.md` and `learning-loop.md`.
- `2026-11-08/*`: generation, audio, B-roll and the agentic systems.

Where those notes already settled a fact, this one cites them and adds only what changed or was missing.

**How to read the sources.**
- A link with no date means the page showed no date of its own, and I read it on 2026-11-17.
- GitHub stars, last push and license come from `gh api repos/<repo>` on 2026-11-17.
- Plugin listings come from the Anthropic plugin directory, read with the session's plugin search on 2026-11-17.
- For the plugin and skill repos, I shallow-cloned them into a scratch folder and **read** them. Nothing was installed or run.
- **[UNCONFIRMED]** marks anything I couldn't verify against a primary source. Section 7 lists them all.

**Volume assumed for the cost math:**
- About 25 raw sources a month (5 or 6 a week), at 3 to 15 minutes each, so about 150 minutes of input.
- Out of that, about 100 shorts and 10 long-form cuts a month across all lanes.

---

## TL;DR

1. **Build the core, adopt the commodities.** Three things are the product:
   - the clip mining and cutting brain;
   - the deadpan and lane-aware edit grammar;
   - the learning loop.

   No vendor sells them, and every clipping vendor's defaults (hype captions, "virality scores", word pop) are what would break the Divine Union joke and blur the lane walls.

   Adopt only these:
   - **ElevenLabs** (voice, music, SFX; already in the plan);
   - **Zernio** for TikTok posting;
   - the free stock APIs;
   - **HyperFrames** (open source);
   - the generation providers already in the plan (fal, Replicate, Gemini).
2. **No clipping API earns a place in the pipeline.**
   - OpusClip's API needs Pro ($29/mo), caps API use at 15 h a month and 4 parallel projects, and charges a 10-credit minimum per project.
   - Klap's API is pay per use: $0.44 per input, $0.32 per short and $0.48 per export. That's about $90 a month at our volume.
   - Submagic's API comes with Business ($41/mo billed yearly, 100 API minutes), and its templates are "Hormozi 2" style.
   - Mirage's API sells only captions ($0.15/min) and avatars.
   - Descript's API can't download a finished video; it only publishes a web link.
   - Riverside has no public API.
   - The one use worth paying for: run Klap or OpusClip once on 2 or 3 sources as a **benchmark** for our story brain (under $30), then stop.
3. **No render API either.**
   - Shotstack is $0.10 to $0.20 a minute, Creatomate about $0.16 per 30-second 720p short, and JSON2Video $0.25 a minute on Professional.
   - Our ffmpeg plus HyperFrames on Railway costs fractions of a cent per short (`2026-10-15/remotion.md` 3.2). Adopting a render API would add $15 to $40 a month for no quality gain.
   - Remotion stays the backup compositor, free for Rye's headcount.
4. **The agentic editors are a parts bin, not a dependency.**
   - **video-use** (31.2k stars, MIT) has the best 12 "hard rules" for cutting correctness. Port them into the Check stage.
   - **IT Reelsmaker** (MIT, very active) has the best measured numbers for talking-head reels: speech-mask edges, virtual-camera rules, face-aware layout and a pitfalls table. Port those too.
   - **OpenMontage** is AGPL, so copy its ideas only. The new ones since 11-08 are its "Backlot" board, which shows per-asset cost on the wall, and its "delivery promise" check, which blocks slideshow-looking renders.
   - **Adobe's** Premiere agent and MCP and **Resolve 21's** MCP are desktop-only. Adobe's MCP reaches customers in early 2027. Resolve's advanced scripting needs Studio and a GPU, and Railway has no GPU.
5. **For Rye's own Claude Code sessions, install:**
   - video-use;
   - IT Reelsmaker;
   - the ElevenLabs skills;
   - the fal skills;
   - the HyperFrames plugin.

   Install the Higgsfield skills only if he uses Higgsfield for looks. Cherry-pick from Social Media Skills: of its 106 skills, 441 files point at one posting vendor (WoopSocial). Skip Creative Claw, which is another credit wallet behind a browser login with no license on its repo.
6. **New fixed spend from this track: about $12 a month** (Zernio for 4 TikTok accounts). Everything else adopted is already in the plan's $100 fixed line, or is pay per use inside the lane budgets. The $450 cap holds.

---

## 1. Video APIs we could hand work to

### 1.1 Clipping and repurposing APIs

| Vendor | What the API does | Price and plan needed | Limits | Terms and fit | Source |
|---|---|---|---|---|---|
| **OpusClip** | Create a clip project from a URL with `curationPref`: time range, clip lengths, topic keywords, genre. Also query clips, brand templates, social posting, webhooks, and Edit Clips (trim, extend, caption typos). SDKs in 6 languages, an MCP server and an OpenAPI spec | API on **Pro ($29/mo)**, Max and Business. 1 credit = 1 min; **10-credit minimum per API project** | **15 h of API video a month** on Pro and Max. 30 requests/min. **4 parallel projects** on Pro/Max, 50 on Business. Source up to 10 h / 30 GB; projects expire after 30 days | Uploads grant a "perpetual… irrevocable" license to operate the service, and deleting content may not remove it from their records. That's a poor fit for friends' footage under the consent rules | [API overview](https://help.opus.pro/api-reference/overview.md); [opus.pro/api](https://www.opus.pro/api); [pricing](https://www.opus.pro/pricing); [terms](https://www.opus.pro/terms-of-service) |
| **Vizard** | Submit for clipping, retrieve clips, delete. AI social captions; publish to one or many accounts. A short-video editor for clips under 3 min (subtitles, B-roll, emoji, headline) | API on **Creator and Business**; it uses the plan's upload minutes. Creator was about $14.5 to $19.5/mo billed yearly per secondary sources **[UNCONFIRMED: the live page didn't render prices]** | Source up to 600 min / 10 GB, 4K. Rate tiers of 1/min (10/h), 3/min (20/h) and 10/min (60/h), mapping to plans **[UNCONFIRMED]** | "Full-context" clip model (whole setup to payoff), the one idea worth keeping (already in `editing.md`) | [docs pricing, updated 2025-04-13](https://docs.vizard.ai/docs/pricing); [pricing](https://vizard.ai/pricing); [docs index](https://docs.vizard.ai/) |
| **Klap** | `video-to-shorts` and `video-to-video` tasks: virality score, active-speaker reframe, captions, B-roll, hook titles | **API is pay per use**, apart from the app plans: **$0.44 per input video, $0.32 per short, $0.48 per export**. App plans from $29/mo (100 clips), updated 2026-11-04 | Rate limits not published | About **$91/mo** at our volume (25 inputs, 100 shorts, 100 exports). Fine for a one-off benchmark | [API pricing](https://docs.klap.app/pricing); [plans, updated 2026-11-04](https://klap.app/pricing) |
| **Submagic** | `POST /v1/projects` with `templateName` (e.g. "Hormozi 2"): captions, emoji, effects. Magic Clips from YouTube. MCP server | API minutes come with plans: Starter $12 and Pro $23 (10 min/mo each), **Business $41 (100 min/mo)**, all billed yearly. Packs from 250 min at $57 ($0.23/min) to 10,000 min at $1,000 ($0.10/min) | 500 uploads/h, **50 exports/h** | Hype templates, the look `editing.md` says gives the joke away | [docs](https://docs.submagic.co/); [pricing](https://www.submagic.co/pricing) |
| **Captions / Mirage** | **Only two API products:** Add Captions and Mirage Avatar X. "AI Edit", eye contact and Lipdub aren't on the API price list | Captions **$0.15/min**, rounded up per minute; Avatar X $0.15/s in 6 s steps | Not stated | A captions fallback at most. We already burn better deadpan captions with libass | [API pricing](https://captions.ai/help/docs/api/pricing) |
| **Descript** | One agentic endpoint (Underlord): import, captions, filler removal, Studio Sound, scenes, highlight reels, prompts to projects. Transcripts export as SRT/DOCX/etc. | Uses the plan's media minutes and AI credits (HTTP 402 when they run out). Plans from $16/mo yearly (`editing.md`) | **No finished video or audio download through the API; publish to a web link only.** No YouTube URLs as sources. Jobs kept 30 days | Open beta since 2026 (press release 2026-05-14; Descript's own post says March). Useful by hand; weak as a headless step | [help article](https://help.descript.com/hc/en-us/articles/43370311322509); [Descript blog, updated 2026-06-23](https://www.descript.com/blog/article/dont-ship-your-api-as-an-mcp); [Newsfile 2026-05-14](https://www.newsfilecorp.com/release/297461/Descript-Launches-API-in-Open-Beta-with-Editing-and-Workflow-Updates) |
| **Riverside** | Magic Clips, Magic Segments and Co-Creator in the web app only | Magic Clips on the free plan with a watermark (`editing.md`) | **No public clip API found** | Its value is the per-speaker tracks for diarization, already noted in `editing.md` | [Magic Clips help](https://support.riverside.com/hc/en-us/articles/12124048765981-AI-Magic-Clips) |

**What to borrow:**
- **OpusClip's B-roll suggestion schema:** phrase, concept, duration, confidence, license, and a minimum gap. `assets-broll.md` already adopts it.
- **Vizard v2's full-context selection.**
- **OpusClip's `curationPref`:** a topic-keyword and length brief per source. That's essentially our "one prompt", and the shape is a good model for the intake form.
- **Klap's pricing unit:** input, short, export. It's a clean way to show Rye cost per piece.

### 1.2 Render and edit APIs

| Option | Price | What you get | Fit for us | Source |
|---|---|---|---|---|
| **Shotstack** | Pay as you go $10 for 50 min (20¢/min); **Starter $39/mo, 250 min (15.6¢)**; Pro $99/mo, 750 min, 4K; Scale $199/mo, 2,000 min. Minutes roll over 3 months. 10 free credits plus a sandbox | A JSON timeline edit API, 1080p on Starter | It works, but it duplicates our ffmpeg renderer at about $15 to $40/mo for our minutes. Rate limits not found (the docs page 404'd) **[UNCONFIRMED]** | [pricing](https://shotstack.io/pricing/) |
| **Creatomate** | **Essential $45/mo, 2,000 credits**; Growth $108/mo, 10k credits. A 30 s 720p 25 fps short is about **6.91 credits** (about 289 shorts on Essential, about $0.16 each). Free: 50 credits, 480p previews | Template plus JSON renders, API on every plan | Same verdict. 1080p credit cost not shown **[UNCONFIRMED]** | [pricing](https://creatomate.com/pricing) |
| **JSON2Video** | 1 credit per second at any resolution. **Professional $49.95/mo, 12,000 credits (200 min)**; Hobby $199.50/yr (50 min/mo). Free 600 credits with a watermark | JSON scenes, up to 30 min a video | Same verdict | [pricing](https://json2video.com/pricing/) |
| **Remotion Lambda** | About **$0.017 per render** in Lambda compute, plus logs. License free for teams of 3 or fewer; above that, $0.01 per render with a $100/mo minimum | Remotion on AWS, fast and parallel | Needs an AWS account, and Rye's volume doesn't need the speed. Railway CPU is cheaper per short | [cost example](https://remotion.dev/docs/lambda/cost-example); [license FAQ](https://www.remotion.dev/docs/license/faq) |
| **Remotion on Railway** | $0 license for Rye's 2-person company; CPU time only | Benchmarked 2026-10-15: about 1 to 1.5 min per 30 s short on 8 vCPU, adding 0.6 to 0.8 GB to the image | **Keep as the backup compositor.** HyperFrames stays primary. Remotion 5.0 is still unreleased per the FAQ | `2026-10-15/remotion.md` 0, 1.2, 1.8 |
| **HyperFrames** (open source) | $0, Apache-2.0 | HTML to MP4 with alpha, built for agents. 85,944 stars, pushed 2026-11-17 | **Adopt (already planned)** | [repo](https://github.com/heygen-com/hyperframes); `2026-10-15/hyperframes.md` |

---

## 2. Agentic video-editing projects, 2025 to 2026

| Project | Status (2026-11-17) | What it is | Worth borrowing | Avoid |
|---|---|---|---|---|
| **video-use** ([browser-use/video-use](https://github.com/browser-use/video-use)) | **31,202 stars, MIT**, pushed 2026-10-08 | A Claude Code skill: raw footage in a folder, chat, get `final.mp4`. The LLM reads a packed word-level transcript and asks for a filmstrip plus waveform PNG (`timeline_view`) only at decision points. Self-evaluates every cut boundary on the render, up to 3 fix rounds | **Its 12 hard rules** (section 2.1), ported as validators. The "text first, pictures on demand" reading view, which matches our transcript-first brain. Animations from parallel subagents, one per overlay | It uses ElevenLabs Scribe for ASR; we keep Deepgram. Its default subtitles are "2-word UPPERCASE chunks", the wrong look for deadpan |
| **OpenMontage** ([OpenMontageInc/OpenMontage](https://github.com/OpenMontageInc/OpenMontage)) | **81,335 stars, AGPL-3.0**, pushed 2026-11-16 | The coding agent as studio: YAML pipeline manifests, Markdown director skills, 12 pipelines including Clip Factory, Talking Head and Documentary Montage. Renders through Remotion or HyperFrames | From 11-08: estimate, reserve and reconcile budgets; gated stages that refuse completion without a recorded approval; 7-factor provider scoring. **New since then:** "Backlot", a board that shows stages, scene cards, provider decisions and **every dollar spent**; storyboard contact sheets with per-asset cost and quality score as the approval gate; "**delivery promise enforcement**", which blocks slideshow-looking renders; pre-compose validation | **AGPL: no code.** Python runtime |
| **ViMax** ([HKUDS/ViMax](https://github.com/HKUDS/ViMax)) | 12,946 stars, MIT, last push 2026-09-30 (quiet for 7 weeks) | Idea, script or novel to video, with director, screenwriter and producer agents | Two keyframe candidates with a vision pick; render checkpoints and session resume (in `agentic-filmmaking.md`) | Its generator choices are dated (Veo, Seedance 2.0 Fast) |
| **VideoClaw** ([HITsz-TMG/VideoClaw](https://github.com/HITsz-TMG/VideoClaw)) | 1,912 stars, MIT, last push 2026-08-26 (slowing) | The FilmAgent successor: script, design, storyboard, references, video, edit, every stage editable | **Every intermediate asset viewable and editable**; a conditioning mode chosen per shot (already in contract v4) | Its momentum. Watch it, don't depend on it |
| **Eddie AI** (commercial) | v4. Credit packs: **$10 per 1,000**, $45 per 5,000, $120 per 15,000; 500 free. About **250 credits per hour of source imported**; a first assembly can cost hundreds; one 3-hour example spent 100 credits on export | Assembles rough cuts from lots of footage. **Exports native Premiere `.prproj`, Resolve `.drp` and FCPXML** that relink to camera originals. An MCP connector at `mcp.heyeddie.ai` with account sign-in. Integrates with Frame.io, Drive and Dropbox. v4 adds C2PA | **NLE export:** emit FCPXML or OTIO from our EDL so Rye can open any Studio cut in an editor when he wants to finish by hand (auto-editor already does this, `clip-mining.md`). The overnight batch idea ("Night Shift"). Its C2PA support is a reference for the plan's C2PA test | Its sign-in MCP can't run headless. Credits for every edit add up; at about 250 credits an hour, our 150 min a month is about $6 to import before any edits. Public API docs gated **[UNCONFIRMED]** |
| **Adobe Premiere agent and Firefly** | AI Assistant in public beta since 2026-06-18. At MAX (2026-11-10): multi-step edits across a sequence, mask tracking, color across a sequence; Premiere mobile agent in private beta; **MCP for Claude and ChatGPT in preview, reaching Creative Cloud customers in early 2027, running locally on native project files** | A desktop app agent | Revisit in 2027 for Rye's hand finishing: Claude driving his Premiere project over MCP | **Not a server tool.** The Firefly Services API is enterprise and sales-led; a third party reports about a $1,000/mo minimum **[UNCONFIRMED]** |
| **DaVinci Resolve 21 scripting** | Resolve Studio 21.1 readme, updated 2026-09-08: "Advanced scripting now requires DaVinci Resolve Studio"; Python 2 dropped; **"Native MCP server for interacting with AI assistants"**; Linux needs a discrete GPU, and **32 GB RAM plus 12 GB VRAM for background rendering** | Python and Lua scripting of projects, timelines and render queues | Same as Adobe: a possible desktop finishing path for Rye through its MCP | **Can't run on Railway** (no GPU). Headless `-nogui` behavior on 21 is disputed **[UNCONFIRMED]** |

Sources for the table:
- Eddie: [pricing](https://www.heyeddie.ai/pricing); [CineD on pay-as-you-go and the Claude MCP](https://www.cined.com/eddie-ai-overhauled-pay-as-you-go-pricing-editing-from-claude-and-chatgpt-and-an-iphone-app/); [RedShark on v4, C2PA and Avid](https://www.redsharknews.com/eddie-ai-v4-avid-c2pa-generative-features).
- Adobe: [RedShark, 2026-11-10](https://www.redsharknews.com/adobe-max-2026-premiere-color-mode-mcp); [Digital Production, 2026-11-10](https://digitalproduction.com/2026/11/10/adobe-max-2026-ai-video-audio-premiere-creative-agent/); [Adobe community, the AI Assistant beta](https://community.adobe.com/announcements-727/meet-your-new-assistant-editor-ai-assistant-in-premiere-pro-is-now-in-public-beta-1629317); [Firefly Services rate card](https://helpx.adobe.com/business/enterprise/kb/fireflyservices-ratecard-ver-a.html).
- Resolve: [readme](https://www.blackmagicdesign.com/support/content/readme/baf7c071c0524fbf8ccc961925c9f443); [older API readme on `-nogui`](https://resolvedevdoc.readthedocs.io/en/latest/readme_resolveapi.html).

### 2.1 video-use's hard rules, mapped to our validators

These are correctness rules, not taste. Each becomes a code check in Station 4's Check stage (or in `ffmpeg.ts`), not a prompt.

| # | video-use rule (paraphrased from `SKILL.md`) | Our check |
|---|---|---|
| 1 | Subtitles are the last layer in the filter chain, after every overlay | The renderer orders layers: base, B-roll, graphics, captions. A test asserts the order |
| 2 | Extract per segment, then concat losslessly; no single giant filtergraph | Already roughly our approach. Keep it when the HyperFrames layer is added |
| 3 | A 30 ms audio fade at every segment boundary | EDL lint: every cut has a fade between 20 and 40 ms |
| 4 | Overlays shift their frame 0 to the window start (`setpts=PTS-STARTPTS+T/TB`) | Integration test: an overlay's first frame shows at its start time |
| 5 | Caption times are on the output timeline after the concat | A unit test on the caption mapper |
| 6 | Never cut inside a word; snap to word boundaries | EDL lint against Deepgram word times |
| 7 | Pad every edge by 30 to 200 ms (ASR drifts 50 to 100 ms) | Lint: pad in range, set per lane (tight for SEEDS energy pieces, loose for deadpan) |
| 8 | Word-level verbatim ASR only; never drop fillers | We already need Deepgram `filler_words=true` (`clip-mining.md`) |
| 9 | Cache transcripts per source | Already true |
| 11 | Confirm the strategy before cutting | That's our review card; for long-form it's the human gate |

### 2.2 IT Reelsmaker's measured numbers, worth porting

Read from [itpartypattaya/reels-montage](https://github.com/itpartypattaya/reels-montage): MIT, 10 GitHub stars, pushed 2026-11-17, with CI on three operating systems and an eval suite. The `README` claims "16,000+ installs" from the directory, a self-reported figure **[UNCONFIRMED]**.

**Cutting edges** (`scripts/speech_mask.py`):
- **First speech minus 20 ms, last speech plus 30 ms.**
- Speech is detected on a 10 ms RMS envelope, and a span counts only at 110 ms or more.
- Voiceless endings within 250 ms are picked up, and so are plosive onsets up to 200 ms before a span.

**Pause compression:**
- "Tight" squeezes inner pauses of 160 ms or more to 50 ms. "Natural" squeezes 400 ms or more to 220 ms.
- **The Divine Union lane must never use either preset.** There the pause is the joke, and `keep_pauses` stays the rule. SEEDS and Regen Civics can use "natural".

**Speech leveling across takes:**
- Their real case found a 4.5 LUFS gap between a garden take and an indoor take.
- Level each piece before the master, then `amix … normalize=0`, then bring the result to -14 LUFS again.

**Virtual camera** (`references/camera.md`):
- Clamp the window to the frame, and put the frame center slightly below the eyes.
- Change shots only in a word gap of 0.1 s or more, or at a join. Hold one shot size no longer than 3.5 s.
- Use at least three shot sizes, and never open on a static wide shot.
- Push in on the main thought, go close on personal lines, go wide on context.
- For our lanes, the 3.5 s ceiling becomes a lane setting. Deadpan holds are longer on purpose (`editing.md`).

**Face-aware layout** (`assets/reel-defaults.json`):
- Safe area on 1080x1920: top 220, bottom 420, right 120, left 40.
- Subtitle band at y 1250 to 1430, with a 60 px face margin.
- Filter false faces (knees, folded hands) by confidence and shape.
- Audit the render for text on faces.

**Brand-tone ceilings:**
- "premium" (luxury, finance, law) allows no memes, no flashes and no whips, only cut and fade, at most one full-frame scene, calm motion and sparse SFX.
- "warm" (wellness, family) is similar.
- These map almost one to one onto lane bibles: Divine Union is "premium", SEEDS is "warm". Copy the idea of **ceilings that a validator enforces**, not targets.

**`references/pitfalls.md`:** a symptom, cause and fix table built from real edits. Several rows are bugs we could hit:
- AAC concat shifting video by about 0.02 s;
- Remotion's video cache shrinking when RAM is low;
- a word heard twice when an edge lands in a 30 to 60 ms dip inside a word;
- 15 to 25 % caption darkening failing on white shirts, where 42 to 60 % is needed;
- `amix` without `normalize=0` quietly dropping the voice;
- a word anchor matching an earlier occurrence of the same word.

Copy these into `stations/04-cut` test cases.

---

## 3. Claude Code plugins and skills

All five named plugins exist in the Anthropic plugin directory (session plugin search, 2026-11-17). All are "community" tier with "directory_review".

| Plugin / skill pack | Repo, license, health | What's inside | For Rye's sessions | Rules to port into the server pipeline |
|---|---|---|---|---|
| **Remotion** (directory, by Remotion, v4.0.528) | [remotion-dev/skills](https://github.com/remotion-dev/skills): 7,427 stars, pushed 2026-11-16, **no LICENSE file** (covered by the Remotion License) | 12 skills: best practices, captions, render, maps, studio, license and more | Install only when he works in Remotion. HyperFrames is primary | Already harvested in `skills.md` 1.1: frame-driven animation, the easing defaults, premount, captions inside the clip's Sequence |
| **IT Reelsmaker** (directory v1.6.1) | [itpartypattaya/reels-montage](https://github.com/itpartypattaya/reels-montage): MIT, pushed 2026-11-17, CI plus evals, privacy policy dated 2026-10-02 (no telemetry; local faster-whisper by default) | One skill, 27 reference files, 45 Python scripts and a Remotion kit. Talking-head reels: audio-based cutting, virtual camera, face-aware layout, designed scenes, -14 LUFS, a report in numbers | **Install.** It's the best local tool for Rye's one-off reels (Amora, ReGen Ship promos). It renders with Remotion (free for his headcount) | **Yes, heavily.** Section 2.2. Also its "plan, then your yes, then cut" flow and its report card (silence left, loudness, cuts removed) for the review card |
| **Motion Reel** (directory, by Aries Spring, v1.3.0) | [Aries-Spring/motion-reel](https://github.com/Aries-Spring/motion-reel): MIT, 6 stars, pushed 2026-10-16, one author | Code-rendered canvas and three.js films, a synthesized score and SFX, mastered at -14 LUFS / -1 dBTP. **A critique loop of at least 3 rounds on contact sheets and phone-size sheets**, with no showing until every score is 8 or more. Optional ElevenLabs voice add-on | Optional, for title sequences or ReGen Ship promos | **Port the critique rubric** (`prompts/critique-pass.txt`) into our critic: six 1 to 10 scores (hook, readability at phone size, motion, variety, brand, sound sync within 20 ms), pass/fail checks (no gap over 4 s without an event; each format laid out for its shape, not cropped; the end card held 1.5 s or more), "worst three, with a concrete fix", and **phone-size contact sheets**. Lower the variety and motion rules for deadpan |
| **Social Media Skills** (directory v1.0.1, by Frank Heijdenrijk) | [social-media-skills/skills](https://github.com/social-media-skills/skills): MIT, 333 stars, pushed 2026-10-15 | 106 skills: platform growth, scripts, hooks, thumbnails, YouTube metadata, publishing. **441 of its files reference WoopSocial**, which it uses as the posting backend | **Don't install all 106.** That many skill descriptions crowd routing in every session. Install only `youtube-publishing-and-metadata`, `thumbnail-design`, `hook-writer` and `platform-specs-and-validation` if he wants them | **Yes, as packaging rules.** From YouTube metadata: primary keyword in the first ~40 characters, 50 to 60 characters total; description value line first, keyword in lines 2 and 3, keyword-named chapters. From its validation rule: `madeForKids`, branded-content and AI-disclosure flags are **truthful declarations, never flipped to pass validation**, which matches our kids and disclosure rules. Treat every engagement number in it as a heuristic |
| **Creative Claw** (directory v0.7.33) | [CreativeClawCo/creative-claw-marketplace](https://github.com/CreativeClawCo/creative-claw-marketplace): **no license**, pushed 2026-11-16 | A hosted MCP with about 16 skills: Seedance 2.5, Gemini Omni, Nano Banana 2, ElevenLabs, Mureka music. Credits at $10 per 1,000 (vendor) with 100 free; Google sign-in through a browser | **Skip.** It's another wallet and a markup over the fal, Replicate and ElevenLabs keys Rye already has | Nothing unique. Its example costs ($4.61 for a 15 s 3-shot ad; $5.69 for a 4-scene film) are a sanity check on our estimates |
| **Higgsfield skills** (`npx skills add higgsfield-ai/skills`) | [higgsfield-ai/skills](https://github.com/higgsfield-ai/skills): MIT, 2,012 stars, pushed 2026-11-05, v0.14.0 | 9 skills driving the `higgsfield` CLI: generate (30+ models), Soul ID, faceless video, YouTube thumbnail, Virality Predictor scoring. Auth is `higgsfield auth login` | Install if he uses Higgsfield to explore looks (the plan's optional path). Interactive only | The **youtube-thumbnail** skill's "truthful information gap" rule: brainstorm 5 or more truthful concepts, one focal subject, readable in under 1 s at about 120 px wide. Port it to the packaging critic. Virality Predictor is opaque; don't use it as a gate |
| **fal skills** | [fal-ai-community/skills](https://github.com/fal-ai-community/skills): MIT, 273 stars, pushed 2026-11-07, 37 skill folders | Knowledge layers over the `genmedia` CLI: model catalog, model routing, family prompt craft (Kling, GPT Image 2), recipes (lipsync, restoration, storytelling), character sheets, cinematography. **Key-based**, so it also works headless | **Install** (he has a fal key) | **Yes:** `fal-prompting` and `model-routing` become reference files for our F8 prompt writer. Re-check them monthly, since models move |
| **ElevenLabs skills** | [elevenlabs/skills](https://github.com/elevenlabs/skills): MIT, 572 stars, pushed 2026-11-16, official | 12 skills: TTS, STT, music, SFX, voice changer, voice isolator, dubbing, agents | **Install** | API-usage notes for our Voice, Music and Sfx adapters. **Voice isolator** is a candidate enhancement step (section 4) |
| **video-use** (not in the directory; clone and symlink) | MIT, 31.2k stars | Section 2 | **Install** | Section 2.1 |
| **HyperFrames plugin** (`claude plugin marketplace add heygen-com/hyperframes`) | Apache-2.0 | Official HyperFrames skills (`hyperframes.md`) | **Install** (it's our graphics engine) | Already the basis of the graphics layer |

**Where the vendor skills stop.** Higgsfield's CLI login, Creative Claw and Eddie all sign in through a browser. That fits the 11-08 finding: hosted MCPs and login-based CLIs stay in Rye's interactive sessions, and the bot calls REST APIs with keys (`agentic-filmmaking.md` TL;DR 4). The fal and ElevenLabs skills are the exception, because they are key-based.

---

## 4. Recommendation, one row per Studio capability

Adopt = a vendor or API runs it. Borrow = copy ideas or rules into our code and prompts. Build = our TypeScript. "Monthly" is the cost at the volume assumed above. Anything already in the plan's $100 fixed line is marked "in plan".

| Capability | Call | What exactly | Monthly cost | Why |
|---|---|---|---|---|
| **Clip mining** | **Build + borrow** | Multi-pass story brain (`clip-mining.md`). Borrow Vizard's full-context selection and OpusClip's `curationPref` brief shape. One-off benchmark: Klap API on 2 or 3 sources | $0 ongoing (Claude tokens in plan); **benchmark under $10 once** (3 inputs, about 20 shorts with exports at Klap's rates) | The taste and the lane walls are the product. Vendors' scorers are opaque (`editing.md`) |
| **Cutting** | **Build + borrow** | ffmpeg renderer. Port video-use's hard rules (2.1) and IT Reelsmaker's edge and leveling numbers (2.2) as validators and tests. Per-lane pause policy | $0 | Deadpan pauses can't be handed to a "remove silences" vendor |
| **Captions** | **Build** | libass with the deadpan rules (a punchline never shows early). HyperFrames caption blocks for sincere lanes. Fallback only: Mirage $0.15/min | $0 | Vendors sell the look we must avoid |
| **Reframing** | **Build + borrow** | Face tracking plus IT Reelsmaker's virtual-camera rules, safe zones and the face audit; reaction-aware framing (`editing.md` 5) | $0 | Every clip vendor has it, but none knows the listener's non-reaction is the joke |
| **B-roll** | **Adopt (sources) + build (matching)** | Pexels, Pixabay and Coverr free; Gemini embeddings; AI cutaways through fal/Replicate (`assets-broll.md`). Borrow OpusClip's suggestion schema | About **$4 to $13** for stock search and embeddings (25 sources at $0.15 to $0.50). Cutaways come out of the lane budgets | Already designed |
| **Motion graphics** | **Adopt (OSS) + borrow** | HyperFrames (Apache-2.0); Remotion as backup. Port Motion Reel's critique rubric and phone-size contact sheets | $0 | Rendering on Railway costs cents |
| **Voiceover** | **Adopt** | ElevenLabs Creator: designed voices and Rye's own clone (`audio.md`) | **$22, in plan** | Best quality; default voices expire 2026-12-31 |
| **Music** | **Adopt + build** | Lane themes chosen or composed by a human; ElevenLabs Music for beds (inside Creator credits); Lyria at $0.08 a song; Claude-composed MIDI for timed cues | **$0 extra** (Creator) plus about $1 to $3 of Lyria | Content ID provenance stays ours (`audio.md`) |
| **Enhancement (voice)** | **Build, adopt optional** | DeepFilterNet plus two-pass loudnorm (`editing-studio-quality.md`). Optional: ElevenLabs Voice Isolator on bad takes (Creator credits), or Auphonic, whose API is on every tier with 2 h a month free | $0 (Auphonic's paid plan prices didn't load **[UNCONFIRMED]**) | Free tools already measured well on CPU |
| **Enhancement (lighting)** | **Build (limited)** | Measured white balance and exposure per place before the brand LUT (copy IT Reelsmaker's `balance.py` approach: gray-reference eyedropper, per-location looks), plus a shooting checklist for Rye | $0 | **No talking-head relighting API exists:** Beeble says SwitchLight is "not yet available through the API". "Studio lighting" in post can only be correction plus grade. Real gains come from shooting (a window key and one bounce card) |
| **Packaging** | **Build + borrow** | Claude writes titles, descriptions, chapters, hooks and thumbnail briefs per platform. Port the Social Media Skills metadata rules and Higgsfield's truthful-thumbnail rule into prompts and a lint. Thumbnails from an image model | Cents (Claude in plan; images about $0.05 each) | Must carry each lane's voice and the disclosure lines |
| **Publishing** | **Adopt (TikTok) + build** | **Zernio** for TikTok (our own app can't post publicly); our own Instagram and YouTube apps; our MySQL queue and bio guard (`publishing.md`) | **About $12:** 4 lanes x 1 TikTok account = 2 free + 2 x $6. All platforms through Zernio would be 16 accounts, about $66 | Zernio pricing: 1 to 2 accounts free, 3 to 10 at $6 each, unlimited posts, API and analytics included ([pricing](https://zernio.com/pricing)) |
| **Review UI** | **Build + borrow** | Telegram cards and gates (built); later our own MCP (P6). Borrow OpenMontage Backlot's idea: one page per project showing stages, takes, per-asset cost and spend. Borrow Eddie's NLE export: FCPXML or OTIO from the EDL | $0 | Rye's taste loop lives here |
| **Analytics** | **Build** | YouTube Analytics and Instagram Insights direct; TikTok through Zernio's included analytics; feeds the lessons (`learning-loop.md`) | $0 | Included with publishing |

**What this track adds to the plan's money:**

| Item | Monthly |
|---|---|
| Zernio, 4 TikTok accounts (the plan said $0 to $6) | **about $12** |
| Klap benchmark, once | under $10, one time |
| Everything else adopted | already in the plan's fixed $100 or in the lane budgets |

The Studio cap of about $450 holds. The fixed line moves from about $100 to about $106.

---

## 5. What to avoid, and why

- **Handing raw footage to clipping vendors by default.**
  - Their licenses are broad: OpusClip's is "perpetual" and "irrevocable".
  - Friends' faces fall under our consent rules.
  - Their templates fight the deadpan grammar.
  - Their scores would replace the lessons loop we already have.
- **Render APIs.** They duplicate a renderer we already have and add a monthly fee.
- **OpenMontage code.** The AGPL license would reach our server.
- **Installing 100+ skills at once.** Skill routing gets noisy, and a vendor funnel (WoopSocial) comes along.
- **Creative Claw and Eddie in the pipeline.** Both sign in through a browser and bill through their own wallets.
- **Resolve and Premiere automation on the server.** Both are desktop-only: Resolve needs a GPU and Studio, and Adobe's MCP is desktop and arrives in 2027.

---

## 6. Suggested next steps (for the P1 and P2 plans)

1. In P1, add a `tests/unit/edl-lint` suite with video-use's rules 1 to 7 and IT Reelsmaker's edge and leveling checks. Add the pitfalls rows as integration cases.
2. In P2, the critic prompt gets Motion Reel's rubric, adapted per lane:
   - Divine Union: lower the variety and motion ceilings, and raise the hold and timing checks (timing is judged by code and by Rye, not the VLM; `editing.md` 5).
   - Render phone-size contact sheets.
3. Lane bibles gain "tone ceilings" (IT Reelsmaker's idea). Divine Union is "premium", SEEDS is "warm". A validator enforces them.
4. The packaging prompt and lint get the YouTube metadata rules and the truthful-thumbnail rule.
5. Rye installs video-use, IT Reelsmaker, the ElevenLabs skills, the fal skills and the HyperFrames plugin for his own sessions.
6. Optional: run the Klap benchmark on 2 or 3 sources and compare its picks with the story brain's on Rye's review cards.

---

## 7. Couldn't confirm

| Item | Status |
|---|---|
| Vizard plan prices, and which rate tier maps to which plan | The live pricing page didn't render prices; the API docs page is dated 2025-04-13 |
| Shotstack API rate limits | The docs URL returned 404 |
| Creatomate credit cost at 1080p | Not on the pricing page |
| Auphonic recurring plan prices | Hours are listed, prices didn't extract |
| Eddie AI public API docs | A third-party audit says they're gated |
| Adobe Firefly Services minimum spend (about $1,000/mo) | Third party only |
| Resolve 21 headless (`-nogui`) on Linux | Older docs say yes; a recent skill page says no. Moot on Railway |
| IT Reelsmaker's "16,000+ installs" | Self-reported in its README |
| OpusClip's Pro credit allowance | The pricing page shows "up to 300 credits/mo" only for Zapier |
| Submagic's API endpoints for Magic Clips and export | Only referenced in the docs, not documented |
| Whether any vendor trains on uploads | OpusClip's terms are silent on training; Submagic's terms page 404'd |
