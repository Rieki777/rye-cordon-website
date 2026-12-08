# Agentic filmmaking: systems, patterns, and an orchestration plan for Divine Union Studio

Research date: 2026-11-08. Every fact has a source and a date. "Accessed 2026-11-08" means the page showed no date of its own. Anything I couldn't confirm is marked **UNCONFIRMED** and collected in section 8. GitHub numbers come from the GitHub API on 2026-11-08 (`stars`, `pushed_at`, `license.spdx_id`).

Note on method: the session hit its web-search limit near the end. I checked the last few items (FilmAgent, MovieAgent, Mora) by fetching known arXiv pages directly. I didn't search for stock-music MCPs (Epidemic Sound, Artlist, Storyblocks); see section 8.

---

## TL;DR

1. **Every working "one prompt to film" system follows the same order:** bible, then cheap stills, then an animatic, then costly video, then QC with targeted regeneration, then the edit. The "one prompt" is really a long structured brief that an agent expands into a project of hundreds of shots. Our brief contract already works this way.
2. **The best open-source models to copy:**
   - **ViMax** (12.9k stars, MIT) for the idea/script/novel-to-video planning graph.
   - **OpenMontage** (78.7k stars, AGPL-3.0) for budget gates (estimate, reserve, reconcile) and approval checkpoints.
   - **AniMaker** (SIGGRAPH Asia 2025) for "generate N candidates, let a reviewer pick, search only where it's failing".

   OpenMontage is AGPL, so copy its ideas, not its code.
3. **The commercial studios all lead with the same feature:** a reusable reference library that you tag into prompts. Kling calls these Elements, LTX Studio calls them Elements (tagged with `@`), Flow calls them Ingredients, Runway calls them References, and Higgsfield uses Soul ID plus Popcorn storyboards. Our equivalent should be a versioned **asset bible** in R2/MySQL that every shot references by ID.
4. **Third-party MCPs on Railway:** the Agent SDK can call remote HTTP MCP servers with headers. It **won't run an interactive OAuth flow**, and the hosted Higgsfield, ElevenLabs, fal relay and Runway MCPs now all sign in through a browser. On the server, wrap the providers' **REST APIs with API keys** in our own in-process SDK tools. That's also where per-project spend gets enforced. Keep the third-party MCPs for Rye's exploratory work in Claude chat.
5. **`maxBudgetUsd` only bounds Claude tokens.** Generation spend needs its own ledger with a reserve taken before every submit.
6. **Telegram gates:**
   - Pitch + budget
   - Bible
   - Animatic (the big money gate)
   - Budget top-up
   - Shot exceptions
   - Fine cut
   - Publish

   Each gate is a row in MySQL, not a paused agent.
7. **Claude chat control:** expose our own remote MCP server (Streamable HTTP + OAuth) whose tools call the **same gate and redo functions** as the Telegram buttons.

---

## 1. The two reference posts

### 1a. Alber Adilov (Higgsfield): "10-min cinematic documentary in Claude with one prompt"

**I couldn't find the LinkedIn post itself (UNCONFIRMED).** Searches of LinkedIn, the Higgsfield blog and the open web turned up neither the post nor the film. LinkedIn content mostly isn't indexed. What I *could* confirm is the toolchain the brief describes:

| Claim in the brief | What I could verify | Source |
|---|---|---|
| Claude drives Higgsfield through MCP | Hosted MCP at `https://mcp.higgsfield.ai/mcp`, "35+ models and tools", clients listed: Claude, ChatGPT, Claude Code, Telegram, CLI | [higgsfield.ai/mcp](https://higgsfield.ai/mcp), assets dated 2026-09-25 to 2026-10-17 |
| Location plates in **Soul Cinema** | Soul Cinema is Higgsfield's cinematic-still model. Its own guide uses it for "a location reference image that gets reused across scenes" | [Higgsfield blog, AI documentary videos](https://higgsfield.ai/blog/ai-documentary-videos-2026), metadata 2026-08-12 |
| Species sheets in **Seedream 5.0 Pro**, 4-angle | A community Higgsfield skill routes "character sheet … → Seedream 5.0 Pro (seedream_v5_pro)" | [OSideMedia/higgsfield-ai-prompt-skill, image-models.md](https://github.com/OSideMedia/higgsfield-ai-prompt-skill/blob/main/image-models.md), accessed 2026-11-08 |
| Higgsfield's own film recipe | Soul 2.0 face ref + Soul Cinema location ref, then Cinema Studio 4.0 settings (genre, era, lens, aperture, palette, lighting), then clips up to 30 s, then a 3-min film assembled in an editor. About **$60 of credits** for 3 minutes | [Higgsfield blog](https://higgsfield.ai/blog/ai-documentary-videos-2026), 2026-08-12 |

**The workflow as Rye relayed it,** read as a pipeline. It's a single structured prompt with 10 sections, each of which is really a stage:

| # | Section | What it really is |
|---|---|---|
| 1 | STORY | Treatment and narration script |
| 2 | LOCATIONS | 13 location plates. These fix the environments before any shot exists |
| 3 | SPECIES SHEETS | 4-angle turnarounds per creature. These are the identity anchors |
| 4 | CAMERA | Shot list with framing and movement per shot |
| 5 | NARRATION | TTS voice-over, which sets the timing |
| 6 | MUSIC | Score |
| 7 | SOUND DESIGN | Ambience and SFX layers |
| 8 | EDIT | Crossfades, loudness normalized to -16 LUFS |
| 9 | TITLES | Text overlays rendered in post, never generated in-frame |
| 10 | QC | Frame-level checks for morphing and extra limbs; regenerate the broken shots |

The takeaway is that "one prompt" means one *brief*. Claude ran a long agent loop that issued many generation calls. A 10-minute documentary is on the order of 80+ shots; Kompozy's 10-minute workflow cites about 80 ([Kompozy](https://kompozy.io/how-to/ai-movie-pipeline-claude-code-seedance), verified 2026-07-21).

### 1b. Tianyu Xu: "From novel to film: my AI filmmaking workflow" (17-minute film)

**I couldn't find this post either (UNCONFIRMED).** Searches on the title, the author, "Journey to the West" plus Seedance, and the 17-minute runtime all came up empty. It's probably on X, LinkedIn or a Chinese platform that isn't indexed. The tools it names do exist:
- GPT Image 2.5, Seedance 2.0/2.5 and Soul 2.0 appear in Higgsfield's CLI model list ([higgsfield.ai/cli](https://higgsfield.ai/cli), accessed 2026-11-08).
- Seedance 2.5 renders up to about 30 s per pass ([claudecodeclub](https://www.claudecodeclub.ai/free-resources/seedance-ai-film-workflow), updated Nov 2026).

The workflow as relayed:

| # | Stage | Detail |
|---|---|---|
| 1 | Source novel | |
| 2 | Idea to brief | A `SKILL.md` that writes a creative brief |
| 3 | Characters and scenes | GPT Image 2.5 |
| 4 | Storyboard | A skill that turns the brief into a Seedance storyboard |
| 5 | Video | Seedance 2.5 |
| 6 | Edit | Claude Code / Opus 5.5 |
| 7 | Music | A music studio the author coded with AI |

**Closely matching public write-ups that I could verify:**
- **Kompozy's 10-minute workflow** ([Kompozy](https://kompozy.io/how-to/ai-movie-pipeline-claude-code-seedance), verified 2026-07-21). Claude Code orchestrates, writes the brief file and the numbered shot list, and locks character anchors and location plates. It then makes one start frame per shot, writes TTS keyed to shot numbers, builds a **stills-plus-audio animatic and iterates on it**, renders Seedance clips in batches of 3-6 s, layers music, assembles in ffmpeg, and runs "director-notes passes".
- **claudecodeclub's Seedance film workflow** ([claudecodeclub.ai](https://www.claudecodeclub.ai/free-resources/seedance-ai-film-workflow), updated Nov 2026). The stages are:
  - premise with a turn
  - beat sheet of 8-15 shots
  - character sheets on neutral grey with no mood baked in
  - environment plates with no characters
  - a "look paragraph" extracted from a reference still
  - **one multi-panel storyboard image**
  - continuity fix pass
  - a 9-block production brief (premise, arc, assets, **invariants**, beats, look, timing, sound, exclusions)
  - a 480p test render, then a 720p final
- **drama-director-skill.** A Claude Code skill: GPT Image 2 makes a 9-panel storyboard, then Seedance 2.0 makes a 15 s episode. Prompted with "Turn this novel passage into a comic drama" ([kianaliang-dev/drama-director-skill](https://github.com/kianaliang-dev/drama-director-skill), accessed 2026-11-08; tied to Atlas Cloud endpoints).
- **Seedance2-Storyboard-Generator.** A novel-to-multi-episode storyboard skill (2.8k stars, pushed 2026-10-31, no license) ([liangdabiao/Seedance2-Storyboard-Generator](https://github.com/liangdabiao/Seedance2-Storyboard-Generator)).

**What both posts share, and what we should copy:**
- A written brief or skill file comes first.
- Identity and location references are generated **before** any shot.
- The storyboard is made of stills.
- Video is generated per shot.
- Audio is a separate pipeline, because Seedance clips "arrive silent with no text" ([Kompozy](https://kompozy.io/how-to/ai-movie-pipeline-claude-code-seedance)).
- The edit happens in code (ffmpeg, Remotion or HyperFrames), driven by Claude.

---

## 2. Open-source multi-agent film and video systems

GitHub numbers are from the API on 2026-11-08.

### 2a. Research and multi-agent frameworks

| Project | Repo | Stars | Last push | License | What it does | Pattern worth taking |
|---|---|---|---|---|---|---|
| **ViMax** (HKUDS) | [HKUDS/ViMax](https://github.com/HKUDS/ViMax) | 12,877 | 2026-09-30 | MIT | Pipelines: Idea2Video, Script2Video, **Novel2Video** (long fiction to episodes with compression and character tracking), AutoCameo. Agent loop + TUI + Web UI (v1.2.0, 2026-07-20). Supports Nano Banana, GPT Image 2, Veo, Seedance 2.0 Fast | **Two keyframe candidates in parallel, picked by a vision model** (`image_selection.num_candidates`); render checkpoints; session resume |
| **AniMaker** (HIT Shenzhen) | Paper [arXiv 2506.10540](https://arxiv.org/abs/2506.10540) (Jun 2025, SIGGRAPH Asia 2025); code via [animaker-dev.github.io](https://animaker-dev.github.io/) | n/a (no repo confirmed) | n/a | n/a | Director (storyboard), Photography (clips), **Reviewer**, Post-Production (edit, VO) agents. **MCTS-Gen** explores candidate clips efficiently. **AniEval** scores multi-shot story consistency and action completion | Treat generation as a **search**: spend extra takes only where the reviewer scores low |
| **MovieAgent** (Show Lab, NUS) | [showlab/MovieAgent](https://github.com/showlab/MovieAgent) | 372 | 2025-03-26 (stale) | none listed | Script + **character bank** in, multi-scene multi-shot film out. Hierarchical CoT planning across director, screenwriter, storyboard artist and location-manager agents ([arXiv 2503.07314](https://arxiv.org/abs/2503.07314), 2025-03-10) | Plan hierarchically: scene, then shot, then camera. Have a location-manager role |
| **FilmAgent** (HITsz-TMG) | Paper [arXiv 2501.12909](https://arxiv.org/abs/2501.12909) (2025-01-22). The repo `HITsz-TMG/FilmAgent` now **redirects to [HITsz-TMG/VideoClaw](https://github.com/HITsz-TMG/VideoClaw)** | 1,895 (VideoClaw) | 2026-08-26 | MIT | Director, screenwriter, actor and cinematographer agents in 3D virtual spaces. Iterative feedback cuts script hallucination; GPT-4o multi-agent beat single-agent o1. VideoClaw (v1.0, 2026-03-27) is the successor: script, then character/scene design, then storyboard, then reference images, then video (first-frame, first+last-frame, or reference-to-video), then edit, with every stage editable | **Every intermediate asset is viewable and editable**; there's a choice of conditioning mode per shot |
| **StoryAgent** | Paper [arXiv 2411.04925](https://arxiv.org/abs/2411.04925) (2024-11-07) | Code **UNCONFIRMED** (paper points to an anonymous link) | n/a | n/a | Story design, storyboard, video creation, coordination and evaluation agents. LoRA-BE custom image-to-video for protagonist consistency | Evaluation is a first-class agent |
| **MM-StoryAgent** (Alibaba X-PLUG) | [X-PLUG/MM_StoryAgent](https://github.com/X-PLUG/MM_StoryAgent) | 310 | 2024-08-23 (stale) | Apache-2.0 | Narrated storybook videos across text, image and audio | Audio and text are treated as equal modalities |
| **Mora** | [lichao-sun/Mora](https://github.com/lichao-sun/Mora) | 1,591 | 2024-10-10 (stale) | none listed | Multi-agent "generalist video generation" built from open modules ([arXiv 2403.13248](https://arxiv.org/abs/2403.13248), v3 2024-10-03) | Historical interest only |

### 2b. OpenMontage-style "your coding agent is the studio" projects

| Project | Repo | Stars | Last push | License | Notes |
|---|---|---|---|---|---|
| **OpenMontage** | [OpenMontageInc/OpenMontage](https://github.com/OpenMontageInc/OpenMontage) | 78,684 | 2026-11-08 | **AGPL-3.0** | Details below this table |
| pai-code (Utopai) | [Utopai-Research/pai-code](https://github.com/Utopai-Research/pai-code) | 352 | 2026-09-29 | NOASSERTION | "Local AI filmmaking studio: skills, canvas, timeline, driven from your coding agent". Utopai is also behind the AI *Journey to the West* series ([Utopai](https://www.utopaistudios.com/news/utopai-studios-chinas-huace-team-on-fully-ai-generated-series-journey-to-the-west)) |
| OpenCinema | [junjamrk/OpenCinema](https://github.com/junjamrk/OpenCinema) | 196 | 2026-11-01 | MIT | Local-first canvas for agents: plan, generate, edit |
| vibeframe | [vericontext/vibeframe](https://github.com/vericontext/vibeframe) | 185 | 2026-11-07 | MIT | Seedance/Runway/Veo/Kling for coding agents on your own keys "behind a hard" spending cap (description truncated) |
| SeeReel | [feifeibear/SeeReel](https://github.com/feifeibear/SeeReel) | 17 | 2026-09-08 | MIT | "CLI for AI, canvas for human". A good split of roles |
| film-studio-skills | [machina-exm/film-studio-skills](https://github.com/machina-exm/film-studio-skills) | 172 | 2026-08-14 | none | 7 skills, "script to locked" |
| AdCraft | [GML-MMGroup/AdCraft](https://github.com/GML-MMGroup/AdCraft) | 641 | 2026-11-05 | NOASSERTION | Agentic ad production with shot-by-shot remake of references |

OpenMontage in detail ([README](https://github.com/OpenMontageInc/OpenMontage), accessed 2026-11-08):
- There's no code orchestrator; the coding agent orchestrates.
- YAML pipeline manifests describe the stages; Markdown "director skills" describe how to do them.
- Every pipeline runs research, then proposal, then script, then scene plan, then assets, then edit, then compose.
- **Budget:** an estimate, reserve and reconcile cycle with three modes (observe, warn, cap). Any single action over $0.50 needs approval, and the default total cap is $10.
- **Approval gates:** proposal, script, scene plan, assets and publish. The checkpoint writer **refuses to mark a gated stage complete without a recorded approval**.
- **QC after render:** ffprobe, frames sampled at 4 positions, audio levels, and subtitles.
- **Provider choice** is scored on 7 weighted dimensions, and the decision is logged.
- It renders through Remotion, HyperFrames or FFmpeg.

### 2c. Agent skills for video (Claude Code, Remotion, HyperFrames)

| Skill / kit | Repo | Stars | Last push | License | Use for us |
|---|---|---|---|---|---|
| Remotion agent skills | [remotion-dev/skills](https://github.com/remotion-dev/skills) | 6,616 | 2026-11-05 | none listed | Titles, lower thirds, motion graphics in React. See our [remotion.md](../2026-10-15/remotion.md). Remotion itself has 71.8k stars; its license is non-OSI, so company use needs a check |
| HyperFrames | [heygen-com/hyperframes](https://github.com/heygen-com/hyperframes) | 81,099 | 2026-11-09 | Apache-2.0 | "Write HTML. Render video. Built for agents." Already our design-template engine (see [hyperframes.md](../2026-10-15/hyperframes.md)) |
| Higgsfield skills | [higgsfield-ai/skills](https://github.com/higgsfield-ai/skills) | 1,923 | 2026-11-05 | MIT | Model-specific prompt know-how; `npx skills add higgsfield-ai/skills` ([higgsfield.ai/cli](https://higgsfield.ai/cli)) |
| Runway skills | [runwayml/skills](https://github.com/runwayml/skills) | 74 | 2026-10-30 | MIT | 7 skills for the Runway Dev API (models, routers, workflows, recipes) ([dev.runwayml.com/agents](https://dev.runwayml.com/agents)) |
| video-shotcraft | [Vincentwei1021/video-shotcraft](https://github.com/Vincentwei1021/video-shotcraft) | 17,906 | 2026-10-29 | Apache-2.0 | Remotion promos built from 124 "shot recipe" cards. The idea of a shot-recipe library is worth copying |
| ffmpeg-skill | [kajisho5/ffmpeg-skill](https://github.com/kajisho5/ffmpeg-skill) | 4,826 | 2026-11-07 | MIT | 42 FFmpeg tools "with a machine-readable contract" plus an MCP server. A useful reference for typing our editor tools |
| herk-edit-kit | [nateherkai/herk-edit-kit](https://github.com/nateherkai/herk-edit-kit) | 2,660 | 2026-10-14 | NOASSERTION | 15 editing skills for reels and Shorts |
| seedance2-skill | [dexhunter/seedance2-skill](https://github.com/dexhunter/seedance2-skill) | 4,431 | 2026-09-19 | MIT | Seedance prompt writing |
| awesome-seedance | [LearnPrompt/awesome-seedance](https://github.com/LearnPrompt/awesome-seedance) | 2,482 | 2026-11-09 | MIT | 840+ prompt cases traced to source, with cross-model retests |
| director-skills | [kangarooking/director-skills](https://github.com/kangarooking/director-skills) | 272 | 2026-10-20 | MIT | Director-role skills for AI video |
| awesome-claude-video-skills | [zhuyansen/awesome-claude-video-skills](https://github.com/zhuyansen/awesome-claude-video-skills) | 1,772 | 2026-11-08 | NOASSERTION | Index of about 180 repos |

**Take:**
- Use skills as **knowledge files** that our agents load: model-specific prompt grammars and shot recipes.
- Don't adopt them as runtime. Our stations stay deterministic TypeScript.

---

## 3. Commercial studios: what each does well

| Studio | What it does well | Pattern to copy | Source |
|---|---|---|---|
| **Google Flow** (Veo 3.1) | **Ingredients to Video**: several reference images control characters, objects and style. Frames to Video (first and last frame). Extend. Native audio on all of these. Scenebuilder sequences shots. Object insert and remove on clips | References are typed (character, object, style). The **first+last-frame** conditioning mode controls transitions between shots | [Google blog, Veo 3.1 in Flow](https://blog.google/technology/ai/veo-updates-flow/), 2025-10-15; [9to5Google](https://9to5google.com/2025/10/15/veo-3-1/), 2025-10-15. Flow pricing and access claims conflict between sources (**UNCONFIRMED**) |
| **LTX Studio** | Script to scenes to **storyboard thumbnails with suggested framing**, then video. **Elements**: characters, objects and locations pulled out of the storyboard, saved once, and tagged with `@` in any shot. Retake. Storyboard Builder (2026-01-06) | `@element` tagging is exactly our `asset_id` reference. Pulling Elements *out of* storyboard frames means the bible can grow from approved keyframes | [LTX blog, top features](https://ltx.studio/blog/top-ltx-studio-features), accessed 2026-11-08; [release notes](https://website.ltx.studio/release-notes) |
| **Higgsfield Popcorn + Cinema Studio** | Popcorn: storyboards of up to 8 frames that keep identity, lighting and atmosphere. Frames go into Cinema Studio as references, along with genre, lens, focal length, aperture and a lighting preset. Cinema Studio 4.0 (changelog 2026-08-12) has 30 s generations. Soul ID trains a face once and reuses it | The **camera rig is a structured enum** (genre, era, lens, aperture, palette, lighting), not free text. Put these fields in our shot schema | [Higgsfield help: Popcorn](https://higgsfield.ai/creator-hub/help-center/ai-models/how-do-i-use-popcorn), accessed 2026-11-08; [Higgsfield blog](https://higgsfield.ai/blog/ai-documentary-videos-2026), 2026-08-12; Cinema Studio 4.0 date via [Creatify review](https://creatify.ai/es/blog/higgsfield-ai-review-(2026)-is-it-worth-it) (third-party) |
| **Runway** | Gen-4.5 with **References** for consistent characters and locations. Featured **Workflows**: Character Creator and Storyboard Creator. **Aleph** edits existing footage (new angles, "next shot", environment changes). Hosted MCP for chat apps. Dev API with **Model Routers** | "Generate the next shot from this shot", for coverage. Saved model routers mean routing lives in config, not in prompts | [Runway Academy](https://academy.runwayml.com/gen4), accessed 2026-11-08; [runway.com/mcp](https://runway.com/mcp), accessed 2026-11-08; [dev.runwayml.com/agents](https://dev.runwayml.com/agents). Aleph 2.0 date conflicts (May vs June 2026, **UNCONFIRMED**) |
| **Kling 3.0** (Feb 2026) | **Elements 3.0**: up to 4 reference images or a short clip lock a subject, and a voice can be bound to it. **Custom Multi-Shot** sets duration, shot size, perspective, content and camera move per shot inside one generation (up to about 15 s) | A multi-shot generation is a *sequence* inside one take, so the shot schema should allow "sub-shots". Bind voice to character | [Kling 3.0 user guide](https://kling.ai/quickstart/klingai-video-3-model-user-guide), accessed 2026-11-08; [Kling blog, Director Mode](https://kling.ai/blog/kling-video-3-director-mode-multi-shot-tutorial). An independent tester says multi-shot "is real" but not yet seamless ([Magic Hour review](https://magichour.ai/blog/kling-30-review)) |
| **OpenArt** | **One-Click Story**: about a 1-minute video with a full arc, from templates (Character Vlog, Music Video, Explainer). A consistent character from one image. "OpenArt Director" refines through conversation | **Templates per format**: our "film kinds" (documentary, sketch, parable) should be templates with default structures | [AOL/Benzinga](https://www.aol.com/finance/former-google-employees-ai-startup-161606967.html) (2025); [OpenArt on Product Hunt](https://www.producthunt.com/products/openart/launches/openart), accessed 2026-11-08 |
| **Hedra** | Character-3, an omnimodal model (text + image + audio) for **talking performance**, launched with Hedra Studio in March 2025. 2026 agent layer goes from sentence/image/URL to a plan; 30+ models in one subscription | Route **dialogue close-ups** to a performance model, not a general video model | [SiliconANGLE](https://siliconangle.com/2025/05/15/ai-video-platform-hedra-raises-32m-build-digital-character-foundation-models/), 2025-05-15; [fal case study](https://fal.ai/customer-case/hedra-and-fal). "No public MCP" comes from a third-party review (**UNCONFIRMED**) |

**What all seven have in common:**
1. A persistent reference library tagged into shots.
2. A storyboard before video.
3. Structured camera controls.
4. Per-shot retake and extend instead of re-rendering the scene.
5. Several models behind one interface.

None of them does automated QC well. Hell Grind's "slot machine" 64:1 ratio, covered in section 6, is the evidence. That's where an agent pipeline can add value.

---

## 4. MCP servers an agent can use

| Server | Endpoint / install | Auth | Status | Server-side (Agent SDK on Railway)? | Source |
|---|---|---|---|---|---|
| **Higgsfield MCP** | `https://mcp.higgsfield.ai/mcp` | Browser sign-in ("no API key required"). CLI: `higgsfield auth login` in a browser | Active; paid plan required; spends plan credits | **Not cleanly.** Browser sign-in only. Use the **Higgsfield Cloud API** instead: key ID + secret, pay-as-you-go in USD, $5 minimum top-up, Python/TS SDK, async submit/status with webhooks | [higgsfield.ai/mcp](https://higgsfield.ai/mcp); [help: connect to agents](https://higgsfield.ai/creator-hub/help-center/integrations/how-do-i-connect-higgsfield-to-ai-agent), modified 2026-09-24; [API help](https://higgsfield.ai/creator-hub/help-center/integrations/what-is-the-higgsfield-api); [docs auth](https://docs.higgsfield.ai/docs/authentication.md). API hostname conflicts between sources (**UNCONFIRMED**) |
| **fal MCP** | `https://mcp.fal.ai/mcp-relay` (generation); `https://fal.ai/docs/mcp` (docs only) | Current docs: **OAuth** over Streamable HTTP. The earlier blog showed `Authorization: Bearer $FAL_KEY` | Active. 11 tools: `search_models`, `get_model_schema`, `get_pricing`, `recommend_model`, `run_model`, `submit_job`, `check_job`, `get_job_result`, `cancel_job`, `upload_file`, `search_docs`. "Each new `run_model` or `submit_job` call creates a new billable job" | Use the **fal REST/queue API with `FAL_KEY`** server-side. The docs MCP (no auth) is safe to give agents for model lookup | [fal MCP docs](https://fal.ai/docs/model-apis/mcp), accessed 2026-11-08; [fal blog](https://blog.fal.ai/connect-your-ai-to-1-000-models-with-the-fal-mcp-server) |
| **ElevenLabs MCP** | Hosted `https://api.elevenlabs.io/v1/mcp`. Local `elevenlabs/elevenlabs-mcp` is **deprecated and archived** (1,549 stars, MIT) | Hosted uses OAuth. Local used `ELEVENLABS_API_KEY` | Local server's output modes (files, resources, both) are a nice design | Use the **ElevenLabs REST API** (`xi-api-key`) server-side. Whether the hosted MCP accepts an API-key header is **UNCONFIRMED** | [elevenlabs/elevenlabs-mcp](https://github.com/elevenlabs/elevenlabs-mcp), accessed 2026-11-08 |
| **Runway** | Hosted MCP for chat apps ([runway.com/mcp](https://runway.com/mcp)) plus a **Runway Dev MCP** for developers. Old `runwayml/runway-api-mcp-server` **archived 2026-09-30** | Chat MCP: Runway account sign-in. Dev API: keys stay "in the app's server environment" | The Dev MCP *doesn't generate media*. Its tools are `list_models`, `create_model_router`, `update_model_router`, `get_task` and `get_credit_balance` | Server-side: **Runway Dev API with key**. The Dev MCP is fine for agents that look up costs and models | [dev.runwayml.com/agents](https://dev.runwayml.com/agents); [archived repo](https://github.com/runwayml/runway-api-mcp-server), accessed 2026-11-08 |
| **Luma** | `lumalabs/luma-api-mcp` (26 stars, MIT, last push **2025-04-18**: stale) | API key | No official hosted MCP found (**UNCONFIRMED**) | Use the Luma API directly if we use Ray at all | [lumalabs/luma-api-mcp](https://github.com/lumalabs/luma-api-mcp) |
| **Stock: Pexels / Pixabay / Unsplash** | Community servers: [garylab/pexels-mcp-server](https://github.com/garylab/pexels-mcp-server) (29 stars), [jeanpfs/stock-images-mcp](https://github.com/jeanpfs/stock-images-mcp) (5 stars, MIT, Pexels + Unsplash + Pixabay) | API keys | Small, community-run | Trivial to wrap ourselves; the stock APIs are simple REST | GitHub API, 2026-11-08. OpenMontage also ships Pexels, Pixabay, Unsplash, Archive.org, NASA and Wikimedia ([README](https://github.com/OpenMontageInc/OpenMontage)) |
| **Stock music (Epidemic, Artlist, Storyblocks)** | Not researched; search budget exhausted (**UNCONFIRMED**) | | | | |

### Can these MCPs run from a server-side Agent SDK process?

**Technically yes, but mostly not as they ship today.** The Agent SDK docs ([code.claude.com/docs/en/agent-sdk/mcp](https://code.claude.com/docs/en/agent-sdk/mcp), accessed 2026-11-08) say:
- It supports stdio, SSE, Streamable HTTP and in-process SDK servers. Remote servers take `headers: { Authorization: "Bearer …" }`.
- "The SDK doesn't open a browser or run an interactive OAuth flow." A server that needs OAuth reports `needs-auth`, "the agent run continues without that server's tools", and you must "complete the OAuth flow in your own application and pass the resulting access token in the server's `headers`".
- MCP tool results over 25,000 tokens get spilled to a file. Tool search defers tool definitions by default.

The hosted Higgsfield, ElevenLabs, fal-relay and Runway-chat MCPs all now use browser sign-in. So on Railway we would have to:
- (a) build an OAuth client per vendor and refresh tokens, or
- (b) sign in from an interactive Claude Code session on the same machine first. That's not workable in a container.

**Recommendation:**
- **In production (Railway):** write our own **in-process SDK MCP tools** (`createSdkMcpServer`) that call each vendor's REST API with keys from Railway env vars: `fal_submit`, `higgsfield_submit`, `runway_submit`, `tts_line`, `check_take`.
  - The tools enforce the project budget, write `takes` rows, upload results to R2, and return R2 keys, never video bytes.
  - Every generation goes through one code path we control.
- **In Claude chat (Rye exploring):** connect the vendors' hosted MCPs (Higgsfield, Runway, fal, ElevenLabs) as Claude connectors for sketching looks and testing prompts. They bill his plan credits; that's fine for exploration.
- **For lookups:** the fal docs MCP and the Runway Dev MCP (costs, models) are harmless for agents to read.

---

## 5. Core patterns

### 5.1 Story bible, character sheets, location plates

**What works:**
- **Character sheets go on neutral grey with no baked-in mood or lighting.** Lighting belongs to the shot ([claudecodeclub](https://www.claudecodeclub.ai/free-resources/seedance-ai-film-workflow)).
- **Environment plates are empty** (no characters) and share one "look paragraph" ([same](https://www.claudecodeclub.ai/free-resources/seedance-ai-film-workflow)).
- **Multi-angle turnarounds.** The Adilov brief describes 4 angles. Kling Elements take "up to four reference images or a short video clip" ([Kling blog](https://kling.ai/blog/kling-video-3-director-mode-multi-shot-tutorial)). Runway References and Flow Ingredients work the same way.
- **A master style reference image is more reliable than text alone.** A fixed style header goes in front of every prompt. Describe **only what changes** in a shot, not what the reference already shows ([Echoes of the Sun](https://flick.art/blog/echoes-of-the-sun), May 2026).
- **An invariants block** (facts that must never change, such as scale, wardrobe and handedness) stops silent drift ([claudecodeclub](https://www.claudecodeclub.ai/free-resources/seedance-ai-film-workflow)).
- **Bind voice to character** (Kling 3.0 user guide). For us, each character has a fixed ElevenLabs `voice_id` plus settings.

**For us:**
- An `assets` table with these kinds: `character | location | prop | style | voice | music_theme`.
- Each asset has versioned images in R2 and an `approved_version`.
- Every shot references assets by ID. A prompt writer turns the IDs into model-specific inputs: `@element` for Kling, `@image` for Seedance, reference-image arrays for Veo and Runway.
- The bible is *canon* for a project, just as `canon.md` is for the comedy universe.

### 5.2 Storyboard-first: cheap keyframes before costly video

The single biggest cost lever everyone reports:
- Kompozy calls the **stills-and-audio animatic** the place "where creative decisions get made", and lists skipping it as the top cost failure ([Kompozy](https://kompozy.io/how-to/ai-movie-pipeline-claude-code-seedance)).
- claudecodeclub renders the board as **one multi-panel image**, which costs "a couple of credits" ([claudecodeclub](https://www.claudecodeclub.ai/free-resources/seedance-ai-film-workflow)).
- Both Popcorn and LTX Studio put a storyboard in front of video.
- ViMax makes **two keyframe candidates** and a vision model picks one ([ViMax](https://github.com/HKUDS/ViMax)).

**For us, three tiers of cost:**
1. **Board.** One start frame per shot, at low resolution, two candidates, picked by a vision model.
2. **Animatic.** Board frames held for each shot's planned duration, over the real TTS narration and temp music, rendered with ffmpeg at about $0 generation cost. **Rye approves this in Telegram.** It's the money gate.
3. **Video.** Only for approved shots. Use a cheap draft model or 480p test first if the shot is complex (claudecodeclub's 480p-then-720p), then the final model.

### 5.3 Shot-list JSON schema

None of the sources publishes a canonical schema. ViMax, MovieAgent and VideoClaw each use their own. Below is a design that combines the fields the studios expose:
- Higgsfield's camera enums
- Kling's per-shot duration, size, perspective and move
- Flow's first/last-frame and ingredients
- claudecodeclub's invariants and exclusions

This would be contract **v4** (film), next to the clip brief (v2) and the Studio EDL (v3).

```jsonc
{
  "schema_version": 4,
  "project_id": "01K…",
  "scene_id": "01K…-s03",
  "shot_id": "01K…-s03-sh07",
  "order": 7,
  "duration_sec": 4.5,                     // 3-6 s is the sweet spot per Kompozy
  "purpose": "reveal",                     // establish | reveal | reaction | insert | transition | dialogue
  "beat": "The monk sees the river is flowing backwards",
  "narration_line_ids": ["n-0031"],        // timing comes from the TTS, not the other way round
  "dialogue": [{ "character": "a-monk", "line": "…", "lipsync": true }],
  "assets": {                              // IDs into the bible; versions pinned at generation time
    "characters": ["a-monk@v3"], "location": "l-riverbank@v2", "props": [], "style": "st-ink-dawn@v1"
  },
  "camera": {
    "size": "wide" | "medium" | "close" | "extreme_close" | "insert",
    "angle": "eye" | "low" | "high" | "overhead" | "dutch",
    "move": "static" | "push_in" | "pull_out" | "pan_l" | "pan_r" | "tilt_up" | "tilt_down" | "orbit" | "handheld" | "crane",
    "lens_mm": 35, "aperture": "f/2.8"
  },
  "screen_direction": "L->R",              // continuity: which way subjects face or move
  "continuity": { "in_from": "01K…-s03-sh06", "match": "action" | "eyeline" | "graphic" | "none" },
  "conditioning": "text" | "first_frame" | "first_last_frame" | "reference" | "extend_prev",
  "keyframe": { "board_take_id": "…", "approved": true },
  "invariants": ["monk holds staff in LEFT hand", "river flows right-to-left"],
  "exclusions": ["no on-screen text", "no extra people"],
  "audio": { "sfx": ["water reversed"], "music_cue": "m-02", "duck_under_vo": true },
  "model_hint": { "route": "general" | "performance" | "motion_graphics", "provider": null },
  "qc_profile": "humans" | "creatures" | "landscape" | "text_overlay",
  "max_takes": 4,
  "status": "planned" | "boarded" | "approved" | "generating" | "qc_pass" | "needs_rye" | "locked" | "cut"
}
```

**Design rules:**
- Text, titles and captions are **never generated in-frame**. They're added in post (Remotion/HyperFrames), so `exclusions` always carries "no on-screen text". This matches Seedance clips "arriving silent with no text" ([Kompozy](https://kompozy.io/how-to/ai-movie-pipeline-claude-code-seedance)).
- **One prompt grammar per model, never mixed** ([Echoes of the Sun](https://flick.art/blog/echoes-of-the-sun)). The prompt is a *derived* artifact stored on the take, not on the shot.

### 5.4 Regenerate only the broken shot

- The unit of retry is the **take**, under a **shot**, never the scene or film. ViMax checkpoints renders and resumes sessions ([ViMax](https://github.com/HKUDS/ViMax)). OpenMontage writes JSON checkpoints ([OpenMontage](https://github.com/OpenMontageInc/OpenMontage)).
- **Search, don't loop.** AniMaker's MCTS-Gen spends extra candidates only on branches that score badly ([arXiv 2506.10540](https://arxiv.org/abs/2506.10540)). In practice:
  - Generate 1 take, QC it.
  - On fail, rewrite the prompt using the QC finding, plus one more take.
  - Escalate to Rye after `max_takes`.
  - "If a shot needs 5+ rolls, the prompt is the problem, not the model" (a 2026 guide quoted in search results; exact URL **UNCONFIRMED**).
- **Don't re-check by resubmitting.** fal warns that every `submit_job` is a new billable job ([fal MCP docs](https://fal.ai/docs/model-apis/mcp)). Poll the job ID stored on the take.
- Renders are **content-addressed**: the take key is a hash of (model, prompt, refs@versions, seed, duration). Re-running a plan skips takes that already exist.

### 5.5 Automated QC with vision models

**State of the art, honestly:**
- General multimodal LLMs are **weak at spotting generative artifacts**, because their pretraining data is mostly clean natural imagery. GenVID (80k annotated generated videos) and DVAR are attempts to fix that ([arXiv 2601.20297](https://arxiv.org/abs/2601.20297), Jan 2026).
- Artifact-Bench reports basic limits in how MLLMs perceive artifacts ([arXiv 2605.18984](https://arxiv.org/pdf/2605.18984)).
- Skyra (Qwen2.5-VL-7B) localizes artifacts in space and time, but sees only 16 frames per clip ([arXiv 2512.15693](https://arxiv.org/html/2512.15693)).
- **VBench-2.0** adds a *Human Fidelity* group: **Human Anatomy, Human Identity, Human Clothes**. These are measured with MLLMs, anomaly detectors and human-validated pipelines, and can run on custom videos ([arXiv 2503.21755](https://arxiv.org/abs/2503.21755); [Vchitect/VBench](https://github.com/Vchitect/VBench), 1,841 stars, Apache-2.0, pushed 2026-08-21).
- VBench (v1) also has *subject consistency* (DINO features), *background consistency* (CLIP), *motion smoothness*, *temporal flickering* and *aesthetic/imaging quality*. That list comes from my prior knowledge of the repo and wasn't re-fetched today (**UNCONFIRMED** detail).

So QC should be a **layered filter**:

| Layer | Check | How | Cost |
|---|---|---|---|
| 0. Technical | Duration, resolution, fps, codec, black frames, frozen frames, silence | `ffprobe`; ffmpeg `blackdetect`, `freezedetect`, `silencedetect` | ~free |
| 1. Identity drift | Face or creature similarity to the bible asset | Face embeddings (e.g. InsightFace/ArcFace) vs the approved character sheet; DINO/CLIP similarity for creatures and locations (VBench's approach). Threshold per character, calibrated on approved takes | Cheap, local CPU. Model choice **UNCONFIRMED** for Railway CPU speed |
| 2. Text artifacts | Gibberish text, watermarks | OCR on sampled frames. Any text is a fail, because text is always added in post | Cheap |
| 3. Anatomy / morphing / physics | Extra limbs or fingers, melting faces, object morphing, wrong handedness, broken screen direction, invariant violations | **Claude vision on a contact sheet**: 8-16 frames per take tiled into one image, plus a short per-frame "diff strip" for morphing. The prompt includes the shot's `invariants` and `exclusions`. Structured output: `{pass, defects:[{type, frame_idx, bbox?, severity}], prompt_fix}` | One small vision call per take |
| 4. Story fit | Does the shot do its `purpose` and `beat`? | Same call, rubric item | n/a |
| 5. Human | Rye sees only flagged or low-confidence shots, plus the fine cut | Telegram | Rye's time |

- Log every QC verdict. When Rye later Redoes a shot that QC passed, that's a **false negative**: feed it to the lessons loop and tighten that check's prompt or threshold.
- Contact sheets keep image tokens per take bounded.
- Tool results over 25k tokens spill to file ([Agent SDK MCP docs](https://code.claude.com/docs/en/agent-sdk/mcp)). Send one composited image per call, not raw frames.

### 5.6 Cost control and per-project budgets

- **`maxBudgetUsd` covers Claude only.** The SDK's `total_cost_usd` is "a client-side estimate" of *Claude token* spend, computed "from a price table bundled at build time" ([Agent SDK cost tracking](https://code.claude.com/docs/en/agent-sdk/cost-tracking), accessed 2026-11-08). Generation credits on fal, Higgsfield or Runway aren't in it. We need our own ledger.
- **OpenMontage's pattern** ([README](https://github.com/OpenMontageInc/OpenMontage)):
  - estimate, then reserve, then reconcile
  - modes: observe, warn, cap
  - per-action approval above a threshold
  - a total cap
- **For us:**
  - `projects.budget_usd` is set at the Pitch gate.
  - A `spend_ledger` row is reserved *inside the generation tool* before submit, then reconciled with the actual cost on completion.
  - fal exposes `get_pricing` and Runway's Dev MCP exposes `list_models` with costs, so estimates can come from the vendors ([fal](https://fal.ai/docs/model-apis/mcp); [Runway](https://dev.runwayml.com/agents)).
  - Our existing daily ceiling (`shared/budget.ts`) extends to cover generation spend as well as Claude spend.
- **Budget levers, ranked:**
  1. Lock the animatic before video (5.2).
  2. Short clips of 3-6 s; long clips "cost more and often look worse" ([Kompozy](https://kompozy.io/how-to/ai-movie-pipeline-claude-code-seedance)).
  3. Low-res test renders.
  4. Cap takes per shot.
  5. Route by need (performance model only for lip-sync, cheap model for inserts and landscapes).
  6. Content-addressed cache.
- **Concurrency.** Around 8 Seedance jobs at once on some providers ([Kompozy](https://kompozy.io/how-to/ai-movie-pipeline-claude-code-seedance)). fal follows the same concurrency limits as its API ([fal](https://fal.ai/docs/model-apis/mcp)). Run a per-provider semaphore in the worker.

### 5.7 Human approval gates

- OpenMontage refuses to mark a gated stage complete without a recorded approval, and archives superseded checkpoints ([README](https://github.com/OpenMontageInc/OpenMontage)).
- VideoClaw makes every stage's output viewable and editable before the next stage ([VideoClaw](https://github.com/HITsz-TMG/VideoClaw)).
- **Agent SDK mechanics:**
  - `canUseTool` "can stay pending indefinitely".
  - For long human waits, a `PreToolUse` hook can return a **`defer`** decision "so the process can exit and resume later from the persisted session" ([Agent SDK user input](https://code.claude.com/docs/en/agent-sdk/user-input), accessed 2026-11-08).
  - The cleaner fit for us is to keep gates **between** stations in MySQL, as the clip pipeline does today, so no agent process ever waits on Rye.
- **Telegram mechanics:**
  - Inline keyboards with callback data carrying the gate ID and option. Example format `apr:{request_id}:{option_index}` ([astrid-telegram](https://docs.rs/crate/astrid-telegram/0.1.0/source/src/approval.rs)).
  - HMAC-signed callbacks before acting ([PraisonAI PR](https://gh.hhj520.top/MervinPraison/PraisonAI/pull/1518)).
  - Telegram callback data is capped at 64 bytes. That's from my prior knowledge of the Bot API, not re-verified; we already use compact IDs.

### 5.8 Learning from feedback (preference memory)

- We already store lessons from Approve/Redo/Kill.
- Extend lessons with a **scope**: `global | project | character:<id> | shot_type:<purpose> | provider:<model>` and a **stage**: `story | board | shot | edit`. Agents then load only the relevant lessons. This is like progressive disclosure, and keeps prompts small.
- **Record three things per Redo:** the human note, the QC verdict at the time, and the take's full recipe. That turns every Redo into (a) a prompt-writer lesson and (b) a QC calibration example.
- Track **approve odds per stage**, as the story brain already does with `approve_odds`, so the system can learn when it's safe to skip a gate. For example, auto-lock shots once QC confidence and approve odds are both high.
- Nobody publicly documents a formal preference-learning loop for agentic film pipelines. This is our edge, not an industry pattern (**UNCONFIRMED** that none exists).

---

## 6. Run time and failure modes from real 5-20+ minute projects

| Project | Length | Team / time | Generations, cost | Reported problems | Source |
|---|---|---|---|---|---|
| **Hell Grind** (Higgsfield) | 95 min | 15 people in Almaty; about **2 weeks** of execution (script developed over years) | First 25 min: **16,181 generations for 253 final shots (64:1)**. Under $500k total, mostly compute | Multi-character scenes still hard. Some shots need **hundreds** of iterations for spatial logic and placement. CEO: "a feeling of a slot machine" | [Screen Daily](https://www.screendaily.com/news/in-pictures-higgsfield-unveils-fully-ai-generated-feature-hell-grind-in-cannes/5216871.article), 2026-05-19 |
| **Kompozy reference workflow** | 10 min (about 80 shots); reference film 11 min | **Multiple days**. A 3-min animated short took **20-40 hours hands-on**. The 11-min film needed about **15 iteration passes** | 2-3 min shorts: about **$140-200** | Skipping the animatic; character drift that spreads; long clips; ~8-job concurrency caps; silent clips with no text; underestimating scale; music licensing and AI-disclosure rules | [Kompozy](https://kompozy.io/how-to/ai-movie-pipeline-claude-code-seedance), verified 2026-07-21 |
| **Higgsfield 3-min recipe** | 3 min | n/a | About **$60** credits (six 30 s 720p clips + refs) | n/a | [Higgsfield blog](https://higgsfield.ai/blog/ai-documentary-videos-2026), 2026-08-12 |
| **claudecodeclub Seedance film** | ≤30 s, 8-15 shots | 1-2 h for a first film | 720p costs about 2x the 480p test | Video before a finished board; mood baked into sheets; no shared look; no turn in the premise; vague notes; no invariants block | [claudecodeclub](https://www.claudecodeclub.ai/free-resources/seedance-ai-film-workflow), Nov 2026 |
| **Echoes of the Sun** | Two-part short; 40+ shots; a 14-shot sequence | n/a | n/a | Motion that isn't described freezes; carried bodies bounce or go rigid; props break screen geography; generic words give generic results; environments drift without an environment block; prompts don't transfer between models; hours wasted forcing the last 5% by prompt (finished in a traditional tool); "AI can't judge when an image stops looking believable" | [flick.art](https://flick.art/blog/echoes-of-the-sun), May 2026 |
| **Kling 3.0 multi-shot** | ≤15 s | n/a | n/a | Multi-shot "is real" but not yet seamless; depends on a tight storyboard and bound assets | [Magic Hour review](https://magichour.ai/blog/kling-30-review), accessed 2026-11-08 |

**Planning numbers for one of our 10-minute films:**
- About 80-120 shots.
- At a 3-5 takes average with QC, that's **300-600 video generations** after a board of 160-240 stills. Hell Grind's 64:1 is the no-QC, feature-film worst case.
- Multiply by the per-clip price from `get_pricing` or `list_models` at run time. I haven't put in per-second prices because they vary by provider and resolution and kept changing across sources (**UNCONFIRMED**).
- Wall-clock: board and animatic in hours; video in 1-3 days, limited by provider concurrency and Rye's gate latency rather than by compute.

**Failure modes our design must handle:**
1. Identity drift across shots.
2. Physics and anatomy errors.
3. Screen-direction and continuity breaks.
4. In-frame gibberish text.
5. Prompt grammar that doesn't port across models.
6. Runaway regeneration (the slot machine).
7. Concurrency throttling and job timeouts.
8. Silent clips that need a full audio pipeline.
9. Licensing and AI-disclosure for publishing.
10. Scale shock: 10 minutes is about 80 shots, not "a long clip".

---

## 7. Recommended orchestration architecture for Divine Union Studio

Our stack: Node 22/TypeScript on Railway, MySQL via Drizzle, R2, ffmpeg, Agent SDK with mandatory `maxTurns`/`maxBudgetUsd` in `shared/agent.ts`, and leased queue rows in `shared/queue.ts`. The design below keeps those rules:
- Stations are deterministic workers that claim rows.
- Agents are short, bounded, structured-output runs inside stations.
- Gates are rows, not waiting processes.

### 7.1 Stations

Stations 01-05 (capture, transcribe, story brain, cut, review) stay as they are for clips. The film track adds:

| # | Station | Input → Output | Agent? | Gate after |
|---|---|---|---|---|
| F0 | **Intake** | Telegram idea text, voice note, or uploaded video, which reuses 01-capture and 02-transcribe → `projects` row + raw brief | No | n/a |
| F1 | **Showrunner** | Raw brief + canon + lessons → logline, treatment, format template (documentary, sketch, parable, music video), target runtime, **cost estimate** | Yes (Opus-class; structured output) | **G1 Pitch** |
| F2 | **Writer** | Treatment → script (narration + dialogue), `scenes` rows | Yes | (folded into G3) |
| F3 | **Bible** | Script → `assets` list (characters, locations, props, style, voices) → generates sheets/plates (2 candidates each) → vision pick | Yes for the asset list and picking; generation is code | **G2 Bible** |
| F4 | **Director / shot planner** | Script + bible → `shots` rows (schema 5.3), with lessons scoped to shot types | Yes | n/a |
| F5 | **Board** | Each shot → 2 keyframe candidates (cheap image model, pinned refs) → vision pick → `takes(kind=board)` | Picking only | n/a |
| F6 | **Voice & temp score** | Narration and dialogue → TTS per line (character `voice_id`), timings; temp music bed | No (code) | n/a |
| F7 | **Animatic** | Board frames timed to TTS → low-res MP4 with burned-in shot numbers (ffmpeg) | No | **G3 Animatic** (money gate) |
| F8 | **Generate** | Approved shots → model-specific prompt (prompt-writer agent, per-model grammar) → submit via our provider tools → poll → R2 | Prompt writer: yes (Sonnet-class) | n/a |
| F9 | **QC** | Each take → layers 0-4 (5.5) → `qc_results` → pass, or retry with `prompt_fix`, or `needs_rye` after `max_takes` | Vision critic: yes | **G4 Shot exceptions** (batched) |
| F10 | **Edit** | Locked takes + VO + music + SFX → EDL (extends the Studio contract v3) → Remotion/HyperFrames titles → ffmpeg mix → loudness pass. The -16 LUFS target is from the Adilov brief; set per-platform targets in config | Editor agent writes the EDL; rendering is code | **G5 Fine cut** |
| F11 | **Versions** | Fine cut → platform cuts (16:9 long, 9:16 trailer, clips) reusing station 04 | Reuses story brain for clip picks | **G6 Publish** |
| F12 | **Learn** | All gate decisions + QC verdicts → scoped lessons | Yes (existing lessons agent, extended) | n/a |

### 7.2 Data model (MySQL / Drizzle)

```
projects        id, kind(film|clip_batch), title, format_template, status, target_runtime_sec,
                budget_usd, reserved_usd, spent_usd, bible_version, created_by, created_at
assets          id, project_id, kind(character|location|prop|style|voice|music_theme), slug,
                spec_json (invariants, description), approved_version, status
asset_versions  id, asset_id, version, r2_keys_json (angles/plates), recipe_json, cost_usd, approved_at
scenes          id, project_id, order, slug, summary, script_md, status
shots           id, scene_id, order, spec_json (schema v4), status, max_takes, locked_take_id
takes           id, shot_id, kind(board|draft|final), provider, model, prompt, refs_json (asset@version),
                seed, duration_sec, recipe_hash (unique), job_id, r2_key, cost_usd, status
                (queued|running|done|failed|qc_pass|qc_fail|selected|rejected), created_at
qc_results      id, take_id, layer, pass, score, defects_json, prompt_fix, model, cost_usd
audio_items     id, project_id, kind(vo|dialogue|music|sfx), ref (line id / cue), r2_key, duration_sec, recipe_json
gates           id, project_id, kind(pitch|bible|animatic|budget|shot_exceptions|fine_cut|publish),
                subject_ref, payload_r2_key, status(open|approved|redo|killed|expired), decision_note,
                decided_by, decided_via(telegram|mcp), tg_message_id, version, opened_at, decided_at
spend_ledger    id, project_id, take_id?, agent_run_id?, provider, kind(estimate|reserve|actual|release),
                amount_usd, created_at
lessons         (existing) + scope, stage, evidence_refs_json
agent_runs      (existing) + project_id
```

**Rules:**
- `recipe_hash` is unique, which is the content-addressed cache.
- `takes` are never deleted; rejected ones stay for learning.
- `gates.version` gives optimistic concurrency, so a Telegram tap and an MCP call can't both decide the same gate.
- Every R2 key is under `projects/{id}/…`.
- **Contract rule (from CLAUDE.md):** stations share state only through the contract. So the film track gets a `film.json` contract (schema v4, validated with zod in `shared/contract.ts`), stored at `projects/{id}/film.json` in R2. It holds the project, bible refs, scenes and shots. The tables above mirror it, just as `briefs` mirrors `brief.json` today. Takes, QC results, the ledger and gates are operational rows owned by one station each. Status changes for projects and shots go through `shared/status.ts`.

### 7.3 Where Claude agents sit

| Agent | Runs in | Model tier | Tools | Caps (suggested) |
|---|---|---|---|---|
| Showrunner | F1 | Top (Opus-class) | Read canon, lessons, the fal docs MCP and Runway Dev MCP for pricing; structured output only | Low turns; small budget per run |
| Writer | F2 | Top | None (structured output) | |
| Bible lister + picker | F3 | Mid | `pick_candidate` (vision) | |
| Director / shot planner | F4 | Top | None (structured output: `shots[]`) | |
| Prompt writer | F8 | Mid | Per-model grammar skills (Higgsfield, Seedance, Kling, Runway skill files as knowledge) | Per shot, very small |
| QC critic | F9 | Mid, vision | None (contact sheet in, verdict JSON out) | Per take, very small |
| Editor | F10 | Mid/top | None (EDL JSON out); render is code | |
| Lessons | F12 | Existing | Existing | Existing |

- **No agent submits paid generations on its own initiative.** Generation happens in station code (F5, F8) from approved rows.
- If we later let an agent drive generation interactively (for example a "director's chair" mode from Claude chat), it does so only through our in-process tools, which reserve budget first.
- This keeps every `runAgent()` call bounded by `maxTurns`/`maxBudgetUsd`, and keeps paid spend under the ledger.

### 7.4 Telegram gates

Keep them few, batched and media-rich. Each message has Approve / Redo (with a reply note) / Kill, and callbacks carry `g:{gate_id}:{a|r|k}:{version}`.

| Gate | What Rye sees | Why it's a gate |
|---|---|---|
| **G1 Pitch** | Logline, 5-line treatment, format, runtime, **estimated cost range** and the budget it will reserve | Cheapest place to say no |
| **G2 Bible** | One album per asset kind (character turnarounds, location plates, style frame) + voice samples | Every later shot depends on these. Redo works per asset |
| **G3 Animatic** | Low-res animatic MP4 with shot numbers + the shot count + the video cost estimate | **The money gate.** Notes like "Redo sh07: wrong angle" map to shot IDs |
| **G-B Budget** (only when needed) | "Project at 80% of budget; 14 shots left; estimate +$X." Buttons: Raise / Hold / Finish with what we have | OpenMontage-style cap |
| **G4 Shot exceptions** (batched) | Only shots QC couldn't pass in `max_takes`: best take + defect list. Buttons: Accept / Cut shot / Rewrite shot | Rye isn't asked about the shots that are fine |
| **G5 Fine cut** | Full film (or R2 link if over Telegram's upload limit; the existing bot-api-server path handles big files) | Taste |
| **G6 Publish** | Platform cuts, titles, captions, disclosure flag | Kayfabe and risk flags, as today |

Everything else is automatic and only notified: script draft, board, generation progress, QC passes.

### 7.5 Control from Claude chat: our own MCP server

Expose a **remote MCP server** from the Railway app (Streamable HTTP, `/mcp`) so Rye can add it as a Claude custom connector:
- Claude supports authless and OAuth remote servers.
- Connections come from Anthropic's cloud, so the server must be publicly reachable.
- The OAuth callback is `https://claude.ai/api/mcp/auth_callback`, per secondary sources.
- SSE is being deprecated in favor of Streamable HTTP.
- Connectors added on the web also work on desktop and mobile.

Those connector facts come from secondary sources ([Boomi guide](https://help.boomi.com/docs/Atomsphere/Connect/MCPSetup/Connect_claude_setup); [Anthropic connector docs mirror](https://claude.com/docs/connectors/building.md)). Anthropic's help article 11503834 returned 404 when fetched, so **UNCONFIRMED** at first hand.

**Auth:** use OAuth, with a single allowed identity (Rye). The server exposes approval and spend actions, so never run it authless.

**Tools.** Each is a thin wrapper over the *same* functions the Telegram handlers call:

| Tool | Effect |
|---|---|
| `list_projects`, `get_project(id)` | Status, budget, spend, open gates |
| `new_project(idea, format?, runtime?)` | Creates a project and queues F1 |
| `get_gate(id)` | Payload summary + R2 links (signed, short-lived) |
| `decide_gate(id, decision, note?, version)` | Same as a Telegram tap; optimistic version check |
| `redo_shot(shot_id, note)` / `rewrite_shot(shot_id, spec_patch)` | Re-queues F8 for one shot |
| `set_budget(project_id, usd)` | Writes the ledger and audit row |
| `get_shot(shot_id)` | Spec, takes, QC verdicts, contact sheet link |
| `add_lesson(scope, text)` | Direct preference memory |

**Rules for the MCP surface:**
- Return R2 URLs, not media bytes; MCP results over 25k tokens are spilled to file ([Agent SDK MCP docs](https://code.claude.com/docs/en/agent-sdk/mcp)).
- Every decision is logged with `decided_via = 'mcp'`.
- Both surfaces post a confirmation to Telegram, so the bot stays the single source of the decision history.

From the same chat, Rye can also connect the vendors' own MCPs (Higgsfield, Runway, fal, ElevenLabs) to sketch looks and test prompts by hand. Our MCP's `import_asset(project_id, kind, url)` tool can then pull a look he likes into the bible as a new asset version.

### 7.6 Build order

1. **Data model + `F1-F4` + G1/G2**: no video spend. Proves story quality and bible consistency.
2. **F5-F7 + G3**: board and animatic. A full film is "watchable" as an animatic at near-zero generation cost.
3. **Provider tools (fal first, since it's the broadest catalog with API-key auth) + ledger + F8**.
4. **F9 QC layers 0-2** (cheap, deterministic), then **layer 3** (vision), calibrated against Rye's Redos.
5. **F10-F11**, reusing the Studio EDL and station 04.
6. **Own MCP server**, read-only tools first, then `decide_gate`.

---

## 8. What I couldn't confirm

| Item | Status |
|---|---|
| Alber Adilov's LinkedIn post and the 10-min documentary | Not found; workflow summarized from Rye's description only; toolchain pieces verified |
| Tianyu Xu's "From novel to film" post and the 17-min Journey to the West film | Not found; workflow summarized from Rye's description; tools verified to exist |
| AniMaker and StoryAgent official code repos | AniMaker points to animaker-dev.github.io; StoryAgent's link is anonymous; no repo stats |
| Higgsfield Cloud API hostname and exact auth header | Sources conflict (api / platform / open / console subdomains) |
| Whether the hosted ElevenLabs MCP accepts an API key | Only OAuth documented by secondary sources |
| Official Luma hosted MCP | None found; the only official repo is stale (2025-04) |
| Stock-music MCPs (Epidemic Sound, Artlist, Storyblocks) | Not searched; budget exhausted |
| Google Flow pricing and access tier | Sources conflict |
| Runway Aleph 2.0 release date; Gen-4.5 reference-image limit | Sources conflict (May vs June 2026; 3 vs 5 refs) |
| Kling 3.0 exact multi-shot limits | Sources differ (up to 6 cuts, ≤15 s) |
| Hedra "no public MCP" | Third-party review only |
| Anthropic's own custom-connector requirements page | Help article returned 404; facts taken from secondary docs |
| VBench v1 dimension implementation details (DINO/CLIP) | From prior knowledge, not re-fetched |
| Telegram callback-data 64-byte limit | From prior knowledge, not re-fetched |
| Per-second video generation prices | Deliberately omitted; read them live from vendor pricing tools |
| A formal preference-learning loop in any public film pipeline | None seen; may exist |
