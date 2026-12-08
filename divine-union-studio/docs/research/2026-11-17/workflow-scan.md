# AI filmmaking workflow scan: Tianyu Xu's novel-to-film workflow, the other workflows shipping complete pieces, and what to weave into the Studio

Research date: 2026-11-17. Track: workflow scan. This note builds on, and doesn't repeat:
- `docs/research/2026-11-08/agentic-filmmaking.md`: the systems (ViMax, OpenMontage, AniMaker, VideoClaw), the commercial studios (Flow, LTX, Higgsfield, Kling, Runway), the core patterns (bible, storyboard first, shot schema, QC layers, gates). It could not find Tianyu Xu's post. This note found it.
- `docs/research/2026-11-17/build-vs-adopt.md`: clipping and render APIs (skip), video-use and IT Reelsmaker rules (port), skills to install for Rye.
- The plans: `2026-11-17-the-studio.md` (packages M0 to M5), `2026-11-08-film-studio.md` (film.json, routes, QC layers, sound), `m1-drop-and-uplevel.md` (1.1 to 1.8).

**How to read the sources.**
- A link with a date in parentheses means the page showed that date. "Read 2026-11-17" means it showed none.
- LinkedIn shows only relative ages ("2w"). I decoded the post date from the activity ID (the first 41 bits of the ID are a millisecond timestamp) and say so.
- GitHub numbers come from `gh api repos/<repo>` on 2026-11-17. For skill repos I read the files through the API. Nothing was installed or run.
- **[UNCONFIRMED]** marks anything I couldn't check against a primary source. Section 7 lists them.

---

## TL;DR

1. **Tianyu Xu's posts are real and public.** Part 1 (2026-11-03) and Part 2 (2026-11-04) are on LinkedIn. The film, "Master Misses You | Journey to the West, Episode 2", is on his YouTube channel. There's no GitHub repo. He pasted the three skills as step lists in his comments, labeled "Adapt before use". **Part 3 (the music studio and the fixes) is linked but I couldn't read it**, so the "AI-coded music studio" is unconfirmed.
2. **His stack is mostly what our plan already does:** a brief skill, reference images, a storyboard-to-prompt skill, Seedance, then an edit in code. Three things are new to us:
   - **The video is made cheap and finished in post.** He ran the whole 17-minute film on Seedance 2.5 at 480p (the cheapest tier) in about 2 hours on Dreamina. Claude Code then took it to 1080p "without an additional AI video model". At ByteDance's own rates, 480p is about $0.103/s against $0.231/s for 720p, a 55% saving.
   - **The brief skill asks before it writes.** It runs short rounds of multiple-choice questions, then checks the brief for a beginning, a turn and a payoff, at least one memorable moment, and a clear message.
   - **The edit skill re-renders only what changed** and recuts the master into vertical episodes, trailers and social versions.
3. **The best reusable artifacts this round are rubrics and validators, not tools.** Our plan has the stations. What it lacks is the hard-won rules:
   - a 7-dimension video QA rubric scored 0/1/2, with timestamps and one bounded repair per failure (seedance-awesome-director);
   - OpenMontage's critique rules: **accurate, complete, constructive**, from an April 2026 arXiv paper;
   - the OSideMedia shotlist rules: tempo budget, monotony audit, off-screen exit line, 15 s envelopes, extend-chain cap of 2;
   - Higgsfield's official faceless skill: voice-first timing windows, "never speed up audio", a script validator before paid work, a seeded-first-frame trim, and a canary clip before the batch;
   - **picture lock with a declared generation-supervision window**, plus color unification first on generated shots.
4. **Code-composed music is a real 2026 practice, but it isn't one tool.** The documented forms are:
   - Python that writes MIDI and renders it through samples (Still Rooms, with its 12 style rules enforced as tests);
   - music21 to MusicXML (mcp-score);
   - Strudel rendered offline to WAV (Strudel AI MCP).

   Our plan already says "Claude-composed MIDI for timed cues". The weave-in is the concrete renderer (FluidSynth plus the MIT FluidR3 SoundFont on the render image) and per-lane rules as tests.
5. **One contradiction to resolve before M4 budgets:** Seedance 2.5 renders natively at **480p and 720p only** (fal, 2026-08-18). The plan's "Seedance 2.5 … Runway API at 1080p" route and its "$850, 1080p hero" tier need checking, because a 1080p SKU from a reseller may be an upscale we could do ourselves for cents.

---

## 1. Tianyu Xu's "From novel to film" workflow

### 1.1 What exists

| Item | Where | Date | Status |
|---|---|---|---|
| Part 1: "A weekend side project: a 17-minute AI film" | [LinkedIn post](https://www.linkedin.com/posts/tianyuxu_a-weekend-side-project-a-17-minute-ai-film-activity-7523324216721600512-4ovw) | 2026-11-03 (decoded from ID; page shows "2w" on 2026-11-17) | Read |
| Part 2: "I produced a 17-minute AI film over the weekend" (the three skills) | [LinkedIn post](https://www.linkedin.com/posts/tianyuxu_i-produced-a-17-minute-ai-film-over-the-weekend-activity-7523708264501391360-4iBJ) | 2026-11-04 (decoded; page shows "1w") | Read, including the author's three skill comments |
| Part 3: "The final part is here" | Shortened link in the Part 2 comments | After 2026-11-04 | **Not readable [UNCONFIRMED]** |
| The film | [YouTube, "Master Misses You \| Journey to the West, Episode 2 \| An AI Film"](https://www.youtube.com/watch?v=LiSsoWPFltY), channel [@TianyuAI](https://www.youtube.com/@TianyuAI) | Title via YouTube oEmbed, read 2026-11-17 | Upload date and description not readable |
| His prompting guide, "The basics of AI video prompting" | [tianyuxu.com/foundations](https://tianyuxu.com/foundations) | Undated, © 2026 | Read |
| His motion-graphics guide (67 styles, GSAP code) | [tianyuxu.com/motion-foundations](https://tianyuxu.com/motion-foundations); [LinkedIn post](https://www.linkedin.com/posts/tianyuxu_how-to-prompt-motion-graphics-i-built-a-activity-7511047628940378112-bx0m) | Post 2026-09-30 (decoded) | Read |
| GitHub | User `TianyuXu` has 0 public repos (`gh api users/TianyuXu`); no repo found under the skill names | Read 2026-11-17 | Not confirmed to be him |

Background from Part 1: the project began as a live demo at his masterclass at a content marketing summit in Seoul. He ran out of time, finished the brief and prompts, and kept going over the weekend. He'd planned 3 minutes and got 17. It covers three chapters, about 3% of the novel.

### 1.2 How each step works

| # | Step (from Rye's image) | What the posts and guide actually say | What's still unknown |
|---|---|---|---|
| 1 | Journey to the West | Three chapters he knows well (he says he has read the novel several times) | |
| 2 | **Idea to Brief** (a `SKILL.md`) | Part 2 comments give the steps: (a) understand the idea and note what's already clear: purpose, audience, characters, setting, tone; (b) **ask short rounds of multiple-choice questions** to fill the gaps; (c) shape a story with a **beginning, turn and payoff**, split into self-contained parts; (d) write the brief with a **consistent look for each character, product and place**, plus each part's mood, with the story **"framed as a camera would see it"**; (e) **check** for missing story elements, **at least one memorable moment** and a clear message; (f) hand off. Input: an idea or brain dump. Output: a production brief ready for a storyboard | The exact `SKILL.md` text and the brief's field list |
| 3 | GPT Image 2.5 (characters and scenes) | He "rebuilt the character sheets" with Claude skills plus GPT Image 2.5. His guide's storyboard example is **one 4x4 image of 16 panels** made in ChatGPT with GPT Image 2.5 | Turnaround format and how many sheets |
| 4 | **Storyboard** (brief to a Seedance skill) | "Brief-to-Seedance": (a) read story, message, length, format; (b) **sort every reference image by role: character, place, product or style**; (c) plan shots: action, who's on screen, camera move, lighting; (d) write **lean, self-contained prompts**, each tied to the right references so characters stay consistent; (e) **split longer videos into parts that join smoothly**; (f) **check each prompt against the brief and the model's limits**. Built for Seedance but meant to carry to other models. His guide gives the single-shot formula: **Camera, Subject, Action, Environment, Style and light, Constraints**, at **60 to 100 words, one action and one camera move**; under 30 words is under-specified; the shot type is "the single most impactful thing you can add" | The per-part length and the multi-shot syntax he used |
| 5 | Seedance 2.5 (generate videos) | On **Dreamina**, at **480p, the cheapest option**, in **about 2 hours at most** for the whole film. In his guide, one storyboard image alone drives a 30 s Seedance 2.5 shot | Take count and total cost (commenters asked and got no reply) |
| 6 | **Claude Code with Opus 5.5** (video editing) | "Video Editing" skill: edits in code, not a timeline app. Claude Code writes and runs scripts that cut, grade and mix, **re-rendering only what changed** and keeping one look. Steps: (a) normalize all clips; (b) **transcribe for word timings so no cut lands mid-sentence**; (c) rough cut in story order; (d) fine cut with trims, transitions, pacing and sound, **removing AI errors and repairing flawed shots where possible**; (e) finish: color, sharpness, subtitles, titles, credits; (f) **balance music and effects under the voices**; (g) **recut versions** (vertical episodes, trailers, social); (h) check length, loudness and picture. He "didn't even open a video editor"; editing took about a day, and most of his time went into directing Claude on story, cuts and edits | Whether he used ffmpeg, Remotion or HyperFrames, and whether there was an EDL file. **The 480p to 1080p method is unstated [UNCONFIRMED]**: "without an additional AI video model" rules out a video upscaler like Topaz Video but not ffmpeg scaling with sharpening or an image upscaler |
| 7 | AI-coded music studio (score) | **Not in Parts 1 or 2.** Rye's image lists it; Part 3 is where it would be | **[UNCONFIRMED]** See section 1.3 |

**What he says about motion graphics in code:** his 67 motion styles are written in **GSAP** ([motion-foundations](https://tianyuxu.com/motion-foundations)). HyperFrames also drives motion with a paused GSAP timeline (`docs/research/2026-10-15/hyperframes.md`), so his styles port to our graphics layer. He **warns that handing an AI his style site makes every video look alike**. Read them as a human study, not as an agent input.

### 1.3 What "AI-coded music studio" can mean, with the evidence for each

The phrase isn't in anything I could read. These are the documented ways people had Claude make music as code in 2026:

| Form | Example | How it works | Fit for us | Source |
|---|---|---|---|---|
| Score as Python, written to MIDI, rendered through samples | **Still Rooms** (Blake Crosley) | Python writes ten Type 1 MIDI files. About 1,000 lines of NumPy/SciPy render a sampled Rhodes, a sine pad and FM bells to per-instrument buses, mastered to -16 LUFS. **Twelve style rules from a study of Hiroshi Yoshimura are enforced as tests**, such as at most 3 pitched voices, 50 to 80 BPM, and no reused melody phrases | High. Rules-as-tests is the pattern for per-lane music bibles | [blakecrosley.com](https://blakecrosley.com/blog/still-rooms-ai-composition-not-ai-generation) (2026-10-20, updated 2026-11-12) |
| Notation as code | **mcp-score** | A Claude Code skill writes music21 Python that exports MusicXML for MuseScore, Dorico or Sibelius. An MCP server edits a live score | Low. It produces notation, not audio | [skovlund-dev.pages.dev](https://skovlund-dev.pages.dev/projects/mcp-score), [repo](https://github.com/tskovlund/mcp-score) (© 2026) |
| Live-coding patterns | **Strudel AI MCP**, MCP Music Studio | The agent writes Strudel code, renders it offline to WAV, and gets back a waveform, spectrogram and BPM report | Medium. Good for loops and beds, weaker for cues on frames | [glama.ai: strudel-ai](https://images.glama.ai/mcp/servers/bowmana/strudel-ai), [socket.dev: mcp-music-studio](https://socket.dev/npm/package/mcp-music-studio) (directory listings, read 2026-11-17) |
| A local generative model behind MCP | **Audio Studio MCP** | Stable Audio 3 running locally for music and SFX | None. It needs a local GPU, and Railway has none | [Enterprise DNA](https://enterprisedna.co/resources/ai-pulse/ai-pulse-2026-10-19-local-audio-tools-for-coding-agents) (2026-10-19) |
| A rendering backend for MIDI | **FluidSynth** with the **FluidR3_GM** SoundFont | `fluidsynth -F out.wav font.sf2 in.mid`. FluidR3 is MIT-licensed | High. CPU only, so it fits `studio-render` | [gist](https://gist.github.com/ryanfb/38099a674976295c4b4ee54d0b780606); license via [FreshPorts](https://www.freshports.org/audio/fluid-soundfont) (read 2026-11-17) |

**Read for us:** whichever one Tianyu built, the transferable idea is the same: **the score is code that reads the edit's timing**. Cues land on cut and word timestamps because the composer reads the EDL, and the music is owned outright, which makes it safe from Content ID.

---

## 2. Other workflows producing complete, polished pieces, mid to late 2026

Only what's new since the 11-08 and build-vs-adopt notes. "Complete" means it ships a finished piece with sound, titles and versions, not a pile of clips.

| Workflow | What makes its output complete and polished | Reusable artifacts | Source |
|---|---|---|---|
| **Higgsfield official skills** (`higgsfield-ai/skills`, MIT, 2,015 stars, pushed 2026-11-05) | `higgsfield-faceless-video` picks **one production mode first**: explainer, channel motion, picture story, children's song, talking characters, presenter or edit. It resolves duration, ratio, voice, music and subtitles **before spending credits**. It **estimates cost**, and **stops before paid work** if any stage is missing. It **checks the first rendered clip before submitting the rest**. **Voice first:** each 10 s block's take must end within **[window − 2.0 s, window − 0.2 s]**; a failing line is rewritten and regenerated, **never sped up**, with at most 3 attempts. Channel mode: a `script.json` with an **arc** (hook, build, turn, payoff) and a **through-line** object (a recurring asset with `progression` and `resolution`), plus 5 shots per block whose sizes alternate (`WIDE:`, `MEDIUM:`, `CU:`, `DETAIL:`). A **script validator gates paid generation**, and a `script.lock` ties assembly to the approved narration | `scripts/validate_motion_script.py`, `measure_narration_takes.py`, `check_voice.sh`, **`trim_static_head.sh`** (detects an image-to-video clip whose first frame is the still it was seeded from, and trims the static head), `assemble_blocks.sh`; `evals/` with a **round template: a regression of more than 15% on score or 2x on time means revert** | [repo](https://github.com/higgsfield-ai/skills); files read 2026-11-17 |
| **Higgsfield Popcorn to Cinema Studio**, as codified by the OSideMedia pack (MIT, 941 stars, final release v3.42.0, "no longer maintained") | **Lock 9 project fields before any tool**, "what must stay consistent" being the load-bearing one. **One job per scene.** **The 80% rule:** keep what worked, fix only the mistake, and turn every diagnosed failure into a new negative rule. **The edit is a loop with a declared exit:** assembly, rough cut, **generation supervision** (re-generate broken shots here and only here), fine cut, then **picture lock, after which there are no new generations**. **"Every generation arrives with its own grade baked in"**, so the colorist unifies first and interprets second | `higgsfield-shotlist-director`: a global **Style Prefix**, an **`@`-asset glossary**, and named per-scene prompts (`1a`, `1b`) in **Style, Characters, Scene, CUT 1..N** form, each a **15 s envelope**. Sequence checks: a **tempo budget** (cut durations sum exactly to runtime, with one 6 to 8 s hero hold) and a **monotony audit** (no 3 consecutive cuts sharing both shot size and camera move). An **off-screen line** (exit side and last state) for each departed character. **Extend chains capped at 2 (hard ceiling 3)**, re-anchored from the original refs and broken up with B-roll. Seedance prompt law: 50 to 80 words is the coherence optimum, over 180 risks the encoder, **no negative prompts in the body** (Seedance reads every token as positive), **ban empty adjectives** ("cinematic", "epic"), **"fast" is the worst-degrading keyword** (describe the physics instead), and never state a character's age. `production-benchmarks.md`: the Hell Grind 90-minute feature ran **108,859 generations, about $400k of generation, 15 people, 14 days, and about 1.0% image and 1.5% video acceptance** | [repo](https://github.com/OSideMedia/higgsfield-ai-prompt-skill) (pipeline skill updated 2026-09-26; pushed 2026-11-16). The Hell Grind numbers are the pack's summary of Higgsfield's "Road to Cannes" videos **[UNCONFIRMED against the videos]** |
| **Kling 3.0 Director Mode** | **Up to 6 cuts in one 15 s pass**: in Smart mode the model places the cuts; in Custom mode you set duration, angle, framing and action per shot. **Subject binding** takes up to 4 reference images, or one 3 to 8 s clip, plus 5 to 30 s of voice. Limits: text warps, the audio is more compressed than Veo's, and color and mix still need an editor | Labeled `Shot 1:` / `Shot 2:` prompt grammar; the subject-binding input spec | [Kling blog](https://kling.ai/blog/kling-3-subject-binding-character-consistency) (2026-06-26); [VizEdits](https://vizedits.com/blog/kling-3-0-multi-shot-storyboard-engine) (2026-07-17). No October or November update found |
| **Google Flow** | Nothing new confirmed since the 11-08 note. Third-party guides claim a "Flow Agent" after I/O 2026 and a Veo 3.1 Fast retirement on 2026-12-05 | None new | [Simpliaxis](https://www.simpliaxis.com/resources/what-is-google-flow) (third party) **[UNCONFIRMED]** |
| **LTX Studio** | A rebuilt Storyboard Generator splits a script into scenes and shots and **extracts Elements automatically**. Canvas for team review (May 2026), Flows node canvas (2026-05-07), Video to Video (2026-05-11), and Seedance 2.0 as a partner model | Pull the bible out of approved frames (already in the 11-08 note) | [LTX blog](https://ltx.io/blog/top-ltx-studio-features); [release notes](https://ltx.io/release-notes) (entries to October 2026; the page wouldn't parse, so via search snippets) |
| **Claude Code plus HyperFrames or Remotion** | The consensus pipeline: footage and assets in one project, a brief turned into a **time-coded storyboard**, a HyperFrames composition, **frame previews inspected before the render**, then human review. Word timestamps from Whisper drive captions and overlays. The consistent limit: **code renders graphics well, but trimming footage and judging pace stay with ffmpeg plus a human or a cutting brain** | Same as our plan; nothing new to adopt | [MindStudio](https://www.mindstudio.ai/blog/ai-video-editing-claude-code-hyperframes); [Nodi](https://nodi.global/en/academy/edit-video-with-claude-code-hyperframes) (read 2026-11-17) |
| **OpenMontage** (AGPL-3.0, 81,391 stars, pushed 2026-11-16) | Now **12 pipelines**: animated explainer, animation, avatar spokesperson, character animation, cinematic, clip factory, **documentary montage**, hybrid, localization dub, **podcast repurpose**, screen demo, talking head. `final_review` schema: the agent **must** produce a review of the rendered file, covering a technical probe, at least 4 sampled frames, an audio spot check, promise preservation and subtitles, before it may call the video complete | `skills/meta/reviewer.md`: **CHAI critique rules: every finding must be Accurate (points at a field, line or frame), Complete (after one critical, scan for the rest of its class) and Constructive (a critical finding without a concrete fix is downgraded to "investigation")**. Severities are critical, suggestion, nitpick and investigation; at most 2 revise rounds, then "pass with warnings". Copy the ideas only (AGPL) | [repo](https://github.com/OpenMontageInc/OpenMontage), files read 2026-11-17; the rules cite [arXiv 2604.21718](https://arxiv.org/abs/2604.21718) (2026-04-22, v2 2026-04-26), which finds that critique quality "directly governs downstream performance" |
| **ViMax, VideoClaw** | No change since 11-08: ViMax v1.2.0 (2026-07-20, pushed 2026-09-30), VideoClaw pushed 2026-08-26 | See the 11-08 note | GitHub API, 2026-11-17 |
| **seedance-awesome-director** (MIT, 0 stars, pushed 2026-11-09; also ships in LearnPrompt/awesome-seedance) | Brief, then storyboard, then generation handoff, then **shot-by-shot QA of the video itself**, with a worked example on Dreamina Seedance 2.5 at 480p | **`qa-rubric.md`: 7 dimensions scored 0/1/2**: shot sequence, identity/product lock, **state handoff** (props, hands, doors and weather change only through visible action), motion/physics, **spatial continuity** (the subject stays on the same side of a threshold; a hinge stays put), audio, output hygiene. Each 0 or 1 gets a **timestamp, the likely controlling input, and one bounded repair; retest after changing only that input**. "A pass on prompt syntax alone is not a pass on the video." **`reference-map.md`: per reference image, what to inherit and what not to** (inherit the face and the coat patch; don't inherit the studio background or the panel borders). Plus `validate_plan.py` | [repo](https://github.com/pursurer/seedance-awesome-director), files read 2026-11-17. Low adoption; take it for the rubric, not for authority |
| **"One prompt" documentaries** | Higgsfield's faceless skill runs research, a narrated script and a fully assembled video **up to 10 minutes**. The "one prompt" is a mode plus resolved choices, then a long agent loop, which matches the 11-08 finding | As in the Higgsfield row | [AlphaSignal](https://alphasignal.ai/news/higgsfield-ai-ships-explainer-to-turn-any-topic-into-a-10-minute-documentary) (read 2026-11-17); repo above |
| **Faceless-channel stacks** | The guides agree on four things: **the script and the voice carry retention**; generic AI voices lose viewers; **pure AI visuals read as low effort**, so mix in real footage, charts and screen captures; batch work weekly. YouTube's monetization stance rewards original research | Nothing to copy beyond our plan's lane bibles and Rye's voice clone | [aistack.sh](https://aistack.sh/stack/faceless-youtube), [StackPicks](https://stackpicks.dev/blog/faceless-youtube-automation-guide-2026) (2026; affiliate sources, so treat the numbers as unconfirmed) |
| **AI music videos** | Song first (Suno or ElevenLabs Music). **Vocal stems** improve Kling lip sync. Cuts on the beat are still assembled by hand in most stacks. Seedance 2.0 is claimed to have native beat sync when given an audio reference | Beat grid from the song drives the EDL (we can do this in code) | [Elser](https://www.elser.ai/blog/best-ai-music-video-creation-stack-2026), [Flik](https://www.flikai.com/blog/how-to-make-ai-music-video) (vendor blogs; beat sync **[UNCONFIRMED]**) |
| **Podcast to clips** | The top stacks are still Riverside Magic Clips, Descript, OpusClip, and Reap for speaker-aware reframing. Nothing changes the build-vs-adopt verdict (skip the clipping APIs) | None | [Kompozy roundup](https://kompozy.io/roundups/best-ai-podcast-clipping-tools-2026), [Reap](https://reap.video/blog/best-podcast-clip-generators) (vendor roundups, 2026) |

**Prices that matter for the weave-ins** (Seedance 2.5):

| Tier | ByteDance worked examples | fal | Other | Source |
|---|---|---|---|---|
| 480p (854x480) | $0.103/s | not stated per second | Segmind $0.1065/s | [dev.to](https://dev.to/lee_315dd1e13420e63e2b813/seedance-25-is-priced-53-above-20-per-token-and-its-480p-frame-shrank-5fki) (Aug 5, year not shown); [Segmind](https://www.segmind.com/models/seedance-2.5/pricing) |
| 720p | $0.231/s | about $0.473/s | Segmind $0.2389/s | same; [fal](https://fal.ai/learn/devs/seedance-2-5-vs-seedance-2-0) (2026-08-18) |
| 1080p | **not published** | **not offered** ("480p or 720p") | Segmind $0.5876/s, Yotta $0.42/s | resellers, read 2026-11-17 |

fal also confirms 4 to 30 s per pass, up to 30 images, 10 videos and 10 audio clips as references, and native audio with quoted lines lip-synced.

---

## 3. Mapping the findings onto the Studio

"Where": **pipeline** = server code in a station; **skill** = a Claude Code skill for Rye's own sessions; **file** = a prompt or rubric file the agents read at runtime (`prompts/`, `docs/lanes/<lane>/`). Cost is running cost. Effort is build days for one agent.

| # | Idea | Studio package | Where | Cost | Effort |
|---|---|---|---|---|---|
| A | Video QA rubric for generated shots: 7 dimensions, 0/1/2, a timestamp, the controlling input, one bounded repair, retest changing one input | M4 QC layers 3 and 4; M2 2.5 cutaways | file (`prompts/shot-qc.md`) plus a zod schema in pipeline | $0 (same single vision call) | 0.5 day |
| B | CHAI critique rules (accurate, complete, constructive; an unfixable critical finding becomes "investigation") for every critic | M1 1.8 critic; M1 1.4 Check; M4 QC | file (`prompts/critic.md` and the lane `critic.md` files) | $0 | 0.5 day |
| C | Seedance prompt compiler and linter: style prefix, `@`-glossary, a reference role map (inherit / don't inherit), Style, Characters, Scene, CUT; 15 s envelopes; 50 to 80 word target, lint at 180; no negatives in the body; banned adjectives; "fast"; age | M4 board and shoot; M2 2.5 | pipeline (deterministic TS from `film.json`) plus a file for the per-model grammar | $0; fewer takes | 2 to 3 days |
| D | 480p finals plus our own upscale, run as a WP 0.8 shadow trial against 720p with a blind compare card | M4 shoot; M2 2.5; plan section 9 money | pipeline (route `performance-480` plus the `Upscale` adapter) | Saves about 55% of Seedance spend; upscale is ffmpeg (free) or Real-ESRGAN/FlashVSR (cents) | 1 to 2 days |
| E | Rye's three skills: idea-to-brief, brief-to-shots and edit, written to emit **our** contracts (`film.json`, the EDL), so a hand-made pilot drops straight into the Studio | M4 (the P0 pilot before the film engine); M5 | skill (in the repo, for Rye's Claude Code) | $0 beyond his Claude plan | 2 to 3 days |
| F | Clarifying rounds as multiple-choice buttons, and a brief check: beginning, turn, payoff; at least one memorable moment; one clear message; a **through-line** asset with progression and resolution | M1 1.2 order planner (its `questions` become buttons at G0); M4 Showrunner and Gate 1 | file (`prompts/order-plan.md`, the showrunner prompt) plus Telegram buttons in pipeline | $0 | 1 day |
| G | Sequence validators: tempo budget, monotony audit, off-screen exit line, extend-chain cap of 2 with re-anchoring to canonical refs | M4 board; monotony also for M2 2.2 B-roll and 2.5 cutaway runs | pipeline (`film.json` validators) | $0 | 1 to 2 days |
| H | Generation supervision window, then picture lock (no new generations after G5 without notice); **color unification pass first** on generated shots | M4 gates and edit; M5 color match; M2 2.5 | pipeline (status rule in `shared/status.ts`; a unify step reusing 1.3's color match) | $0 | 1 day |
| I | Code-composed cues: Claude writes MIDI from the EDL's cut and word times; FluidSynth plus MIT FluidR3 (or a licensed sample set) renders on `studio-render`; per-lane music rules as tests (Still Rooms pattern) | M2 2.4 music and sound; M4 score | pipeline (render) plus a file (`docs/lanes/<lane>/music.md` with testable rules) | $0 per cue; a sample set later, optional | 3 to 4 days |
| J | Voice-first timing: each narration take must end within [window − 2.0, window − 0.2] s; rewrite and regenerate, never time-stretch; 3 attempts, then flag | M2 2.3 voiceover; M4 animatic | pipeline (a check on ElevenLabs takes) | Only extra TTS takes (about $0.08 per 1K characters) | 0.5 day |
| K | Canary first: render and QC one shot per character and location before the batch goes out; the ledger reserves the batch only after the canary passes | M4 shoot; M5 transforms | pipeline | Saves bad batches | 0.5 day |
| L | Seeded-first-frame trim: detect an image-to-video clip whose frame 0 matches its seed still, and trim the static head | M4 shoot; M2 2.5 | pipeline (a QC layer 0 detector) | $0 | 0.5 day |
| M | Fixed eval scenarios for each prompt file, with the revert rule (more than 15% score loss or 2x time) | WP 0.8 trials; every prompt | file plus a small runner | Claude tokens per round | 1 day |
| N | Recut the master into vertical episodes, trailers and social | M1 1.5 variants; M4 versions | already planned | | 0 |
| O | Word-timed cuts so no cut lands mid-sentence | M1 1.4 Check | already planned (video-use rules) | | 0 |
| P | Kling-style sub-shots in one generation (6 cuts per 15 s) | M4 shot schema | already flagged 11-08 | | 0 |
| Q | GSAP motion styles as a human reference for the HyperFrames templates | M1 1.5 graphics | Rye or a designer reads; not an agent input | $0 | none |
| R | Beat grid from a song drives the cut (music-video pieces) | M2 2.4; a new music-video film kind | pipeline (onset detection in ffmpeg/aubio into the EDL) | $0 | 2 days; not top 10 until a lane asks for music videos |

---

## 4. Top 10 weave-ins, ranked by quality and completeness gained per day of effort

| Rank | Weave-in | Why it ranks here | Package | Effort |
|---|---|---|---|---|
| 1 | **A + B: the generated-shot QA rubric and the CHAI critique rules** | Our QC layers say *what* to check; this says *how to report it* so the fix loop converges. It's one prompt edit per critic, and the paper behind it shows critique quality drives output quality | M1 1.8, M4 QC | 1 day together |
| 2 | **F: multiple-choice clarifying rounds and the brief completeness check** (turn, payoff, a memorable moment, a through-line) | The cheapest steering point already exists (G0, Gate 1). This makes it ask better, and it targets the most common failure of complete pieces: a story without a turn | M1 1.2, M4 Showrunner | 1 day |
| 3 | **D: 480p finals plus our own upscale, as a shadow trial** | Potentially doubles what the $150 SEEDS line buys. It's the single largest money lever found. Our trial and compare-card machinery already exists, so the risk is one blind comparison | M4, M2 2.5 | 1 to 2 days |
| 4 | **C: the Seedance prompt compiler and linter** | Takes are the cost driver (Hell Grind accepted about 1.5% of its video). Deterministic prompts from `film.json` with lint rules cut wasted takes and keep 25 prompts in sync when the style prefix changes | M4 board and shoot, M2 2.5 | 2 to 3 days |
| 5 | **E: Rye's three skills, emitting our contracts** | The master plan puts M4 after a P0 pilot. This is the pilot tool: Rye can make the first priestess piece by hand, the way Tianyu did, and its `film.json` becomes the film engine's first test fixture | M4 pilot | 2 to 3 days |
| 6 | **H: generation supervision, then picture lock, plus color unification first** | Without a declared stop, regeneration never ends and sound and color can't start. It's one status rule and a reuse of 1.3's color match | M4, M5, M2 2.5 | 1 day |
| 7 | **G: sequence validators** (tempo budget, monotony audit, exit lines, extend-chain cap) | Polish that a vision critic misses because it lives across shots, not inside one | M4 board, M2 B-roll | 1 to 2 days |
| 8 | **J + K: voice-first timing and the canary shot** | Two half-day checks that stop the two most expensive failures: picture timed to a bad VO take, and a batch generated from a drifted reference | M2 2.3, M4 | 1 day together |
| 9 | **I: code-composed cues on FluidSynth with lane rules as tests** | Completes the score layer the plan only names. Cues land on frames, and the music is owned outright. Divine Union's sincere new-age muzak is an ideal first lane for it | M2 2.4, M4 | 3 to 4 days |
| 10 | **L + M: the seeded-first-frame trim and prompt evals with a revert rule** | A free detector for a visible AI tell, plus a regression net for every prompt file the agents read | M4/M2 QC, WP 0.8 | 1.5 days together |

Total: about 14 to 19 build days, spread over M1 (ranks 1 and 2, about 1.5 days), M2 (parts of 3, 4, 6, 7, 8, 9 and 10) and M4 (the rest). None of it adds fixed monthly spend.

---

## 5. Where findings contradict or stress the current plan

| # | Plan says | Finding | Suggested action |
|---|---|---|---|
| 1 | Route `performance`: "Seedance 2.5 with references (Replicate at 720p, Runway API at 1080p)"; money table "1080p hero quality, about $850" | fal says Seedance 2.5 renders at **480p or 720p** only (2026-08-18). ByteDance publishes no 1080p rate. Reseller 1080p SKUs exist at $0.42 to $1.14/s | Check whether Runway's 1080p Seedance is native or upscaled before M4 budgets. If it's upscaled, drop the 1080p tier and upscale ourselves |
| 2 | 720p as the lean-mix baseline for SEEDS episodes | Tianyu shipped 17 minutes from 480p plus a post upscale | Run weave-in D as a trial before fixing the baseline. Animated, stylized looks probably tolerate it best; photoreal faces least **[UNCONFIRMED until tested]** |
| 3 | `max_takes: 3` per shot, and the money table assumes near-first-take acceptance | Hell Grind's disclosed acceptance is about 1.0% image and 1.5% video at feature grade. Tianyu's approach (and his "fewer takes" article title) bets on planning instead | Keep 3, but treat the board, the compiler and the canary (ranks 4, 7, 8) as what makes 3 realistic. Report the acceptance rate per route in `/costs` |
| 4 | The editor agent writes the EDL unattended; Rye sees the fine cut at G5 | Tianyu says most of his time went into directing Claude on story, cuts and edits, about a day for 17 minutes | Expect several G5 rounds on the first originals. The review room's per-shot notes matter more than the automation |
| 5 | Video models' native audio is never used for recurring characters (plan 4.6) | Seedance 2.5 lip-syncs quoted lines natively at no extra charge (fal) | No change for recurring voices. Native audio is fine for one-off extras and ambience drafts |
| 6 | 11-08 note: "couldn't find this post" | Found: Parts 1 and 2 are public | This note supersedes 11-08 section 1b |

Nothing here argues for adopting a new vendor, a hosted MCP on the server, or a clipping API. The build-vs-adopt verdicts stand.

---

## 6. Suggested next steps

1. Fold ranks 1 and 2 into the M1 1.8 and 1.2 package plans now. They're prompt and contract edits.
2. Put ranks 3, 4, 6, 7, 8 and 10 into the M4 plan when it's written. Rank 3's trial can run in M2 on cutaways first.
3. Ask Rye whether to build rank 5 (his three skills) now, as the P0 pilot tool.
4. Add rank 9 to the M2 2.4 package plan. Confirm the `fluidsynth` and `fluid-soundfont-gm` packages in the trixie image and keep FluidR3's license file in the repo.
5. Ask Rye to send Part 3's link, or a screenshot of it, so the music studio can be confirmed.

---

## 7. Couldn't confirm

- **Part 3 of Tianyu Xu's series** and so the "AI-coded music studio". The link is shortened in a comment and wasn't readable. I found no other copy on LinkedIn, X, YouTube or his site.
- **How he took 480p to 1080p.** He says only "without an additional AI video model".
- **His exact `SKILL.md` text, take counts and total cost.** Commenters asked; no visible reply.
- **The film's upload date and description** (YouTube page content not readable; title confirmed via oEmbed).
- That GitHub user `TianyuXu` is him (0 public repos).
- **Hell Grind's numbers** come from the OSideMedia pack's summary of Higgsfield's "Road to Cannes" videos, not the videos themselves.
- **Google Flow's late-2026 features** ("Flow Agent", a Veo 3.1 Fast retirement on 2026-12-05) come from third-party guides only.
- **Seedance native beat sync** with an audio reference is a vendor claim.
- **Seedance 2.5 480p frame size** (854x480) is a blogger's inference from pricing.
- **Runway's 1080p Seedance 2.5**: native or upscaled.
- **Strudel MCP capabilities** come from directory listings, not the repos.
- **FluidR3_GM's license** is MIT per the package metadata and README. Check the bundled COPYING file before shipping.
