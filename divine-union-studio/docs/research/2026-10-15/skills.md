# Motion-design skills and libraries: research notes

Date of research: 2026-10-14. All repo metadata pulled live with `gh api repos/<r>` and `gh api repos/<r>/commits`; package versions from registry.npmjs.org.
Nothing was installed or executed; only READMEs, SKILL.md files, references and example source were read.
Context checked in our repo (read-only): the current renderer is ffmpeg + libass ASS captions in Inter Bold with two-pass loudnorm (divine-union-studio/stations/04-cut/ffmpeg.ts); the per-clip `Edit` is {pace, keep_pauses, framing, captions: karaoke|plain|none, caption_position} (shared/contract.ts); docs/voice.md sets the register (serene, no exclamation points, never wink).

Contents: 0 metadata, 1 per-repo findings (1.20 summary table), 2 craft worth adopting, 3 proposed rules for our look, 4 licensing, 5 recommendation, 6 sources.

## 0. Raw metadata (gh api, 2026-10-14)

| Repo | Stars | Forks | License (GitHub SPDX) | Created | Last commit | Commits |
|---|---|---|---|---|---|---|
| whaleyxbt/claude-motion | 417 | 50 | MIT | 2026-09-29 | 2026-10-09 | ~11 |
| howseen-ai/claude-motion-design | 529 | 68 | MIT | 2026-09-27 | 2026-10-02 | ~32 |
| charlie947/motion-graphics-skills | 287 | 48 | MIT | 2026-09-26 | 2026-10-11 | ~28 |
| haidrrrry/claude-remotion-skill | 438 | 55 | MIT | 2026-06-13 | 2026-08-12 | few |
| t3knobox/klik-anim-skill-creation | 69 | 14 | NONE (no license file = all rights reserved) | 2026-08-03 | 2026-08-06 | ~18 |
| Sunwood-ai-labs/hyperframes-motion-reel-skill | 132 | 17 | MIT | 2026-09-29 | 2026-09-29 | ~6 |
| AbubakrChan/product-launch-motion | 275 | 43 | MIT (+NOTICE) | 2026-07-27 | 2026-10-14 | ~49 |
| cth9191/animate | 709 | 107 | MIT | 2026-10-04 | 2026-10-05 | ~10 |
| iart-ai/motion-design-skills | 125 | 25 | MIT | 2026-06-22 | 2026-06-22 | ~21 |
| nateherkai/hyperframes-student-kit -> renamed nateherkai/herk-edit-kit | 1499 | 414 | NOASSERTION (custom) | 2026-04-18 | 2026-10-14 | ~14 |
| remotion-dev/skills | 5165 | 570 | none in repo (mirror of remotion-dev/remotion packages/skills) | 2026-01-19 | 2026-10-12 | ~89 |
| LottieFiles/motion-design-skill | 2219 | 143 | MIT | 2026-03-12 | 2026-05-18 | 4 |
| frankxai/awesome-motion-design-agent-skills | 60 | 16 | CC0-1.0 | 2026-06-18 | 2026-10-14 | ~27 |
| Barty-Bart/motion-graphics | 682 | 119 | NOASSERTION (custom) | 2026-09-25 | 2026-10-13 | ~10 |
| 199-biotechnologies/motion-dev-animations-skill | 184 | 32 | MIT | 2025-11-07 | 2026-03-30 | 6 |
| motiondivision/motion | 34139 | 1428 | MIT | 2018-11-16 | 2026-10-15 (UTC) | ~8300 |
| airbnb/lottie-web | 32231 | 2950 | MIT | 2015-02-20 | 2024-11-19 (v5.13.0) | ~2400 |
| greensock/GSAP | 29236 | 2257 | none detected (custom "Standard No Charge" license) | 2012-09-21 | 2026-04-13 (3.15.0) | ~188 |

All 18 exist. One was renamed (hyperframes-student-kit -> herk-edit-kit, GitHub redirects).

---

## 1. Per-repo findings

### 1.1 remotion-dev/skills (official Remotion agent skills)
- What: router skill `remotion-best-practices` plus sub-skills (create, markup, studio, render, maps, captions, saas, interactivity, docs, upgrade, multimedia). Version-locked to Remotion 4.0.535. Install `npx skills add remotion-dev/skills`.
- Engine: Remotion only.
- License: no LICENSE in the mirror repo; it is generated from remotion-dev/remotion `packages/skills` (Remotion License: free for individuals and companies up to a size threshold, paid company license above). Treat as Remotion-licensed.
- Quality: API-correctness guidance, not design craft. Good technical rules: drive everything from `useCurrentFrame()` + `interpolate()`, never CSS transitions/Tailwind animate; default easing `Easing.bezier(0.16, 1, 0.3, 1)`; `Easing.spring({damping: 200})` for a push with no bounce; `output: 'perceptual-scale'` for scale tweens (linear scale looks like it slows down as it grows); `posterize: n` for intentional low frame rate; premount every timed item 1 s (`premountFor={fps}`); `@remotion/captions` Basic Captions element with word-level `Caption` objects (startMs, endMs, timestampMs), captions kept inside the same Sequence as their clip so trims and speed changes move both; `@remotion/rough-notation` for highlight/circle/underline annotations driven by `progress`; `@remotion/lottie` with delayRender/continueRender; `@remotion/effects` has built-in vignette, grain/noise, light leak, glow, LUT, etc.
- Leans interactive: "don't render unless explicitly asked, open Studio preview" and Studio write-back (Interactive.withSchema). For a server pipeline you would ignore the Studio parts and use `npx remotion render` / renderMedia.
- Unattended: the knowledge is usable unattended; the default workflow is interactive.
- Verdict: reference for whoever implements Remotion (other agent's track). Little taste guidance.

### 1.2 LottieFiles/motion-design-skill
- What: one skill `motion-design` (SKILL.md under 500 lines) + director/, patterns/, reference/ files. Philosophy-first, engine-agnostic. MIT. 2.2k stars. Last commit May 2026 (README only); content from March 2026.
- Engine: agnostic (CSS, Framer Motion, GSAP, Lottie, springs). UI-centric (durations in ms for UI, not video).
- Craft worth adopting:
  - 8-step pre-animation checklist: emotional target, personality, primary property, duration, easing family, hero element, secondary/ambient layers, 1/3 rules. This is a planning step before code.
  - Motion personality archetypes; pick ONE per project. "Premium/Luxury": 350-600 ms, cubic-bezier(0.4, 0, 0.2, 1), 0% overshoot, never squash/stretch, slow fades, subtle scale 98%->100%, generous pauses, minimal properties (opacity + one). Duration palette for Premium: 350 / 500 / 800 ms. Entrance pattern: slow fade + scale 98->100%.
  - Brand motion identity = 3 constants: one signature easing for 80% of animations, a 3-step duration palette, one entrance pattern.
  - Emotion map: Calm/Serenity = smooth, gentle curves, sine ease-in-out, 500-1000 ms; Elegance = (0.4,0,0.2,1) 400-700 ms; Tenderness = soft ease-in-out 600-1000 ms.
  - Directional easing: entrances decelerate (ease-out), exits accelerate (ease-in), on-screen moves ease-in-out, ambient loops sine.
  - Enter longer than exit (30-50%). Distance scales duration (100 px = 1x, 200 px = 1.3x, 400 px = 1.6x).
  - 1/3 rules: no unbroken move over 1/3 of the frame; no more than 1/3 of elements moving at once. Stagger budget total < 500 ms.
  - Ambient layer: breathing scale 0.98-1.02 at 3-4 s per cycle (sine), floating +/-5-15 px over 3-5 s, gradient shift 8-20 s per cycle "imperceptible at a glance", layered floats at different periods so they never sync; ambient energy max 20% of primary.
  - Four-act micro-narrative per animation: anticipation 10-20%, action 30-50%, reaction 10-20%, resolution 20-30%; 100-200 ms of breathing room before the next motion.
  - Premium failure modes: too subtle = invisible, too slow = waiting.
  - Quality checklist incl. "appropriate on the 100th viewing".
- Weakness: no video-specific guidance (no safe zones, captions, type scale for 1080x1920, verification of rendered frames). Some rules (three motion layers always, never opacity-only) are UI dogma that would fight a deadpan look if applied literally.
- Unattended: yes, it is pure guidance text; easy to paste into a prompt.
- Verdict: ADOPT selectively (personality/brand-motion-identity framing, Premium + Calm numbers, ambient numbers).

### 1.3 whaleyxbt/claude-motion
- What: "motion design toolkit for coding agents" on Remotion: 4 skills (motion-design taste rules, review-loop, sound-design, web-sims), an example 22 s piece, a pure-Python-stdlib sound engine (synth generators + mixer + mastering to -14 LUFS, no samples), contact-sheet and waveform tools, and a web-sims pipeline (one HTML page with pure `render(t)`, Playwright steps it frame by frame to 60 fps). MIT (Remotion's own license still applies for Remotion).
- Engine: Remotion (main), plain HTML/three.js + Playwright capture (sims).
- Quality: HIGH. Rules with numbers, derived from a shipped piece, explicitly "defaults you deviate from on purpose".
  - Time lives in one `timeline.json` (named beats in seconds per scene); components and sound cue sheets both read it; retiming = editing the JSON. No hardcoded start times.
  - Easing table: easeOut bezier(0.16,1,0.3,1) for anything arriving; easeIn bezier(0.6,0,0.9,0.35) for exits; easeInOut bezier(0.65,0,0.35,1) for state-to-state; overshoot bezier(0.55,0,0.2,1.12) only for a value that "lands". Linear only for continuous motion (drift, rotation, grain).
  - Springs (damping/stiffness/mass): default 14/140/0.8; heavy calm 15-20/140-240/0.6-1; pop 9-11/200-230/0.7; elastic accent 8/200 "one hero moment per video, not more". Springs for physical objects, bezier for type and camera.
  - Timing: stagger words ~0.09 s, list items 0.2-0.25 s; masked word reveal ~0.8 s; exits about half the entrance (0.35-0.55 s vs 0.7-1.25 s); overlap scenes (next starts drawing before previous has left; hard gaps read as "loading"); typing 0.035 s/char.
  - Reading holds: >= 1 s for a short phrase, +0.25 s per word beyond three, >= 2 s for the final hook. "When in doubt, hold longer and animate less."
  - Type: max 3 families (display serif, UI sans, mono labels); display about 138 px on a 1080 canvas, tracking -0.02em, line-height 1; one accent word per line (italic, accent color); mono labels uppercase with 0.2-0.24em letter-spacing, muted, decorative only; phone test at 360 px wide.
  - Color: palette tokens in one object; no new hex in components; ONE accent color that means something.
  - Texture: grain overlay ~0.09 opacity reseeded on twos; vignette + slowly drifting dot grid; idle elements breathe. "Nothing is dead-still."
  - Continuity: persistent objects over cuts; every transition motivated by an object on screen; no generic wipes; one hero moment per video.
  - Anti-patterns: everything fading in at once or with the same duration; linear on anything that starts/stops; text moving while it should be read; more than one focal point; content within ~60 px of the edge; black/empty frame 0 (first frame is the autoplay thumbnail).
  - Review loop: half-res draft render -> contact sheet with one frame per timeline beat taken 0.3 s after the beat (so motion has settled), tiled 4x2 with timestamps -> check composition/type/timing/consistency/sound -> scrub transitions with `--from --to --every 0.2` -> fix -> repeat until a full pass is clean. "Don't claim a fix you haven't re-rendered and looked at." Sound check: transients on beat lines, -14 LUFS +/-1, true peak <= -1 dBFS.
- Unattended: the render, sheet and sfx scripts are CLI; the "look at the sheet" step needs a vision model call, which our pipeline can do (Claude API with images). Storyboard/approval steps assume a human but can be replaced by the story brain.
- Verdict: ADOPT (the timeline-as-single-source-of-truth idea, review loop, reading-hold formula, frame-0 rule, one-accent rule). Their sound engine is a nice idea (no licensing) but optional.

### 1.4 howseen-ai/claude-motion-design
- What: one big personal skill (34 KB SKILL.md) from a founder (Howseen), for code-only films: one HTML file exposing `window.seek(t)`, Playwright screenshots frame by frame, ffmpeg encode, subframe motion blur, Mixkit music/SFX placed by measured peak, -14 LUFS. MIT. Includes a "remake mode" (frame-locked copy of someone else's launch video) and meme-download tooling.
- Engine: bare HTML/CSS/JS/Canvas + `seek(t)` (no framework). Mentions GSAP/WAAPI/Lottie/anime.js/Theatre.js seeking recipes.
- Quality: HIGH on craft and QA, but very personal (hardcoded paths, Mixkit IDs, Raphael's preferences) and mixes in things we must not copy (remake of third-party videos, yt_dlp meme downloads, AI-generated faces from thispersondoesnotexist). Treat as a quarry, not as a skill to install.
- Craft worth adopting:
  - Flow, always in order: inputs -> beat map -> 4 stills reviewed -> full render -> pop scan -> audio -> mux -> true caption.
  - Director's brief before any code: duration, master format, deliverables from the SAME timeline (16:9, 1:1, 9:16), one-line promise, audience, channel, a NAMED reference style (never "premium modern"), timestamped states, layer list, sound plan; then stop for OK.
  - Anti-"AI motion" rules: one accent color; one thing moves at a time; one shape/visual system from start to end (transformations, not cuts); springs with damping ratio >= 0.72, tiny overshoot, never cartoon bounce; banned: rainbow gradients, particles, glowing chrome, emoji, lorem ipsum, gratuitous 3D flips; type big enough for a phone; "9:16 safe zone decided at storyboard (text inside the centre 1080x1080)".
  - "Silent one-sentence test": a viewer watching muted should summarize it in one sentence. Variant for agents: a fresh agent restates the message from the frames alone; if it can't, the film fails.
  - Judge != builder: critique runs as a separate read-only agent that defaults to reject; fix only shots scoring <= 7, leave 9+ alone.
  - Critique contact sheets via ffmpeg: overview `fps=2,scale=270:-1,tile=6x5`; strip of 12 frames around a fast move; phone-readability sheet `fps=1,scale=360:-1,tile=5x3`; score 1-10 on hook in first 2 s, readability at 360 px, motion quality, variety (something new every 2-4 s), composition, accuracy, sound sync; repeat until all >= 8.
  - Render QA: "pops" = frame-diff spikes > 3x neighbours; one-frame flash detector; loop seam check in position AND velocity.
  - Render hygiene for headless Chromium: wait `document.fonts.ready`, pause `document.getAnimations()`, kill CSS transitions, wait 2 rAF after each seek before screenshot; deterministic flags `--deterministic-mode --run-all-compositor-stages-before-draw --disable-threaded-animation --disable-checker-imaging --font-render-hinting=none --force-color-profile=srgb`; SwiftShader/ANGLE flags for WebGL in headless; draft at 960x540/30 fps before master; supersample 2x for razor text.
  - Motion blur: N subframes per frame over a 180 degree shutter blended with ffmpeg `tmix`; adaptive (static = 1 sample, <= 20 px/frame = 4, above = ceil(px/5) up to 64); never blur across a hard cut; never blur text meant to be read.
  - Seeking third-party libs: GSAP `tl.pause(); tl.totalTime(t+0.001,true); tl.totalTime(t,true)` (GSAP skips redraw for same time); WAAPI `getAnimations().forEach(a=>{a.pause(); a.currentTime=t*1000})`; Lottie `goToAndStop(t*1000)`; anime.js `seek`; never use libs that only animate in real time.
  - Captions (credited to HyperFrames/Kimeur): pop 1-3 words or karaoke 3-7, >= 0.7 s on screen, <= 17 chars/s, no 1-3 frame gaps, a word lights on its start frame never before; drop Whisper words hallucinated over trailing silence.
  - Spring presets (k/d): snappy UI 320/30, containers/camera 170/26, heavy type/logos 120/24, playful 180/12.
  - Camera: one transform on a container; zoom interpolated in log space; never zoom in then out back-to-back.
  - Formats: write scenes against a layout function and render 9:16, 1:1, 16:9, 4:5 from the same timeline, reframing (never crop). Product-film mode: safe margins 110 px (16:9) / 80 px (9:16); every title on ONE line; muted-first (kinetic type carries the message).
  - "Fight the fingerprint": Claude's default font and crowded vertical layouts are recognizable; always set the brand font; on 9:16 talking heads keep speaker bottom / one graphic top / captions, nothing else.
  - Logo reveal trick: squash the real mark vertically scaleY 0.014 -> 1 ("eye opening") with a solid line for the first 12%; never crossfade a drawn version into the PNG.
  - "No frozen frame anywhere except the final hold (keep a micro settle/drift alive, also on end cards)."
  - Minimal sound design for "premium/Apple" films: a handful of soft hits.
  - Honesty: illustrative data labelled "Example data"; captions must stay true.
- Unattended: the scripts are CLI and deterministic; the workflow assumes AskUserQuestion and a human OK at the brief and the stills, replaceable by our story brain + a critic call.
- Verdict: ADOPT ideas (QA loop, render hygiene, caption rules, anti-AI-motion list, director's brief). IGNORE remake mode, meme scraping, generated faces.

### 1.5 charlie947/motion-graphics-skills (Charlie Hills, MarTech AI newsletter)
- What: 15 skills (README says 15, repo description says 13; the tree has 15 SKILL.md): brand-intake, motion-brief-writer, reference-to-motion, motion-prompt-writer, launch-video, apple-launch-film, vox-explainer, animated-chart, milestone-reveal, motion-effects (16 effects), title-sequence-3d (three.js), model-showdown, newsletter-promo, loop-cover, reel-export. Plus prompts/. MIT. Each skill is short (2.5-8 KB) and written as a step list "ask 4 things, then wait".
- Engine: one self-contained HTML file with `window.seek(seconds)`; export via HyperFrames (`npx hyperframes render`) or any frame-stepper + ffmpeg. three.js for the 3D opener.
- Quality: MEDIUM-HIGH. Less numeric than klik-anim/claude-motion but very practical for a content pipeline:
  - brand-intake writes two files every other skill reads: `brand.md` (who, audience, offer, feeling, assets, never) and `MOTION.md` (every hex and its role, fonts and sizes, timing in/hold/out, frame rate + easing + handmade quality, texture/finish, five NEVERs, one shot-by-shot example of it done right). Unknowns are written as "ASK ME", never guessed. Typed hex codes beat hex sampled from JPEGs (sampling drifts).
  - A read-first rule in CLAUDE.md, including "the file sets the look, not the ambition" (without it the output came out "too polite").
  - motion-prompt-writer: an 8-part prompt (The bar / Format / The one rule / Look / Motion / Never / Before you finish / The scene). Parts 1-7 are a reusable per-brand brief; only part 8 (the scene, 2-3 sentences, ONE moment) changes per video. Numbers inside: hero object 60-70% of frame; hero word/number >= 120 px; labels never under 34 px; max 5 words on screen; hold the after-state >= 1.2 s; render a still every 1 s and judge it again at 200 px wide.
  - House rules: facts first (every name/number from an approved list); banned defaults: typewriter text, glow, bounce, gradients on text, purple-to-blue backgrounds; motion on twos (hold each pose 2 frames at 24 fps) for hand-made feel; first 3 s carry the hook, empty first frame = cut; check one frame from the middle of every shot before export; real assets only (never redraw a logo from memory).
  - reel-export 9:16 safe zone: keep all words/logos between y=360 and y=1420 on 1080x1920 (nothing in the bottom 500 px) and out of the right 120 px. Encode H.264 high, yuv420p, limited/TV range, bt709 tags, +faststart, add a silent AAC track if none; verify with ffprobe (h264, 1080x1920, yuv420p, color_range=tv, bt709, one aac). Logos over footage go on their own dark rounded tile.
  - polish: "fix one thing only, keep motion/timing/loop exactly, tell me what you changed" (prevents regressions on iteration); third-party components are "structural donors only": keep engineering, replace copy, translate every color/border/shadow/font/timing to MOTION.md.
  - vox-explainer shot-type menu (kinetic statement, paper cards, before/after, label call-out, counter, grid) and "say 'looks like', never 'is', when research only shows a similarity".
- Unattended: the skills are written as interviews ("ask, then wait"), so interactive by design; the templates (MOTION.md structure, 8-part prompt, reel-export ffmpeg/ffprobe gate) are easy to run unattended once filled.
- Verdict: ADOPT the brand.md/MOTION.md pattern and the reel-export gate; the 8-part prompt structure is a good shape for our per-clip edit prompt.
- Side note: several repos (charlie947, howseen) talk about "Claude Motion" prompts and "Motion chats"; this appears to be a Claude product surface, not an open-source engine (see section on Claude Motion if verified).

### 1.6 haidrrrry/claude-remotion-skill
- What: one skill `remotion-motion-graphics` (SKILL.md + design-rules.md + motion-patterns.md with 17 copy-paste components + theme.ts) and an examples project. MIT. Last commit 2026-08-12.
- Engine: Remotion.
- Quality: MEDIUM. Ten "non-negotiable" rules; a clear generic-vs-good table. Useful bits:
  - Theme object as single source of truth (colors, easings, springs, fonts); never inline a hex or easing. Easings: out = bezier(0.16,1,0.3,1), inOut = bezier(0.83,0,0.17,1) (moves, Ken Burns), in = bezier(0.7,0,0.84,0) (exits). Springs: snappy 14/160/0.6, smooth 20/90/1, bouncy 11/170/0.7.
  - Exits faster than entrances (~10 vs ~20 frames). Stagger 3-6 frames (words 3, cards 4-5, big blocks 6).
  - "Holds are a design tool: fast move -> complete stillness -> next move. Constant motion reads amateur; contrast reads expensive." Scene rhythm HIT -> hold 15-20 frames -> build -> HIT; something moves in the first 15 frames; a new visual element at least every 90 frames.
  - 30 s Reel skeleton: hook 0-1.5 s, context 1.5-3 s, body 3-22 s (3-4 beats), payoff 22-27 s, CTA 27-30 s (calm).
  - Type: hero 80-140 px at 1080 wide (9:16), 100-160 px at 1920 (16:9); weight 600-800, tracking -0.03em, line-height 1.05; ONE highlighted word per headline. Use px gaps around big type (em gaps resolve against the parent font-size, a common spacing bug).
  - Color 60/30/10 with the hero color on at most one element per frame; glow on the hero only.
  - Captions: `createTikTokStyleCaptions` from @remotion/captions, 2-4 words per page, active word in hero color, placed at ~65% of frame height. 9:16 safe zone = middle ~75% vertically.
  - Sound: SFX start 2-3 frames BEFORE the visual lands ("early feels synced; late feels broken"); music bed ~0.2-0.3; cuts on beats (framesPerBeat = fps*60/BPM). If no SFX library, synthesize a 10-file kit as WAVs.
  - Verify: render, extract frames (`npx remotion still --frame N` or ffmpeg -ss), look, fix; preview suspicious easing at 0.25x speed.
  - Failure modes: emoji as icons (full-color glyphs break the palette); default system font for hero text; durationInFrames mismatch (dead air); inspecting a stale file (forgot --overwrite).
- Conflicts with our look: it mandates a "five-layer stack" with drifting gradient mesh, grade, grain and vignette in EVERY scene and Ken Burns on every still. That is the generic "premium tech" look; a serene guru brand wants calm grounds and stillness, so take the theme/verification discipline, not the stack.
- Unattended: yes (CLI render + still extraction).
- Verdict: MINOR SOURCE (checklist and caption numbers). Mostly superseded by claude-motion and klik-anim.

### 1.7 t3knobox/klik-anim-skill-creation (Klik Motion-Graphics System)
- What: three skills: `klik-anim` (element craft laws A0-A18 + Remotion layer + style hooks + 33-item pre-flight; 59 KB), `klik-cam` (camera dial and grammar), `klik-remotion-method` (prompt -> discovery SSOT -> storyboard approved as rendered stills -> frozen execution plan -> build -> QA in a fresh context). Plus references (effects, kinetic-type, layout, motion-library, music-motion), templates (SSOT, storyboard.html, EXECUTION_PLAN, PROGRESS), scripts (lint-motion.mjs, analyze-audio.py, measure-motion.py). 69 stars, last commit 2026-08-06.
- LICENSE: NONE. No license file and GitHub reports none, so default copyright applies: we may read and learn the ideas but must not copy the text or scripts into our repo. Summarize in our own words only.
- Engine: Remotion (defers all API details to remotion-dev/skills).
- Quality: VERY HIGH, the most rigorous craft document in the set. Ideas worth encoding (paraphrased):
  - Reading-hold arithmetic per LINE (not per scene): legibility floor = max(0.70 s, 0.25 s + characters/17) (17 chars/s = the Netflix adult subtitle rate); comprehension target for a standalone hero line read cold = 0.3 s x words + 1.5 s. Reveal and exit frames do not count as hold. Run the feasibility sum (sum of holds vs duration) before animating anything; if it does not fit, cut words, never reading time.
  - Text read while moving: speed cap v_crit = height_px x fps / k (k 1.5-2); rotation within +/-15 degrees while being read; animated body text >= 24 px rendered height; rotation past 15 degrees stretches the hold by (1 + |angle|/90).
  - Rest ratio: 40-60% of the piece's duration should be holds (only idle life moving); zero fully static frames (idle life at micro amplitude).
  - Hierarchy: one boss per frame, at most one secondary; attractor pull order motion > size > contrast > saturation/glow > position; peaks (contrast, saturation, glow) reserved for the boss; 60/30/10 color weight; type sizes on one ratio (golden 1.618 for display-led frames, 1.25-1.414 for dense ones), max 3 levels per frame, nothing close-but-different; leading ~1.6 for reading text, 0.95-1.1 for stacked display type; the boss enters first and leaves last; squint/thumbnail test.
  - Negative space: nothing readable within 5% of an edge (96 px at 1920), hero copy 120-160 px; elements either respect the margin or bleed decisively; one word holding in 70% emptiness is a designed frame; if things must shrink to fit, cut content or split the beat; spacing on a multiple-of-8 scale; one corner-radius system; optical center at 45-48% of frame height.
  - Easing default: thin-peak in-out cubic-bezier(0.83, 0, 0.17, 1); exits 60-70% of entry duration with ease-in; never enter from scale(0) (start at 0.90-0.97 with opacity 0); "morph over cut, cut over crossfade"; one signature transition motif reused for entries, exits and internal cuts.
  - Duration bands (ms): micro 120-240; small element 320-480; panel/card 560-880; scene move 800-1200; camera phrase 1.6-3.6 s.
  - Pacing dial 1-5 (1 Stately: top of each band, holds +20%, shallow curves, long holds, sparse cuts; 3 Measured default; 5 Slammed). Set once globally; local deviations one step, recorded. The craft floor (easing shape, anticipation, settle) does not move with the dial.
  - Motion must agree with the words (semantic alignment): Authority = slow, centered, long holds (> 3 s); Elegance = smooth curves, soft fades, 1-2 s eases; slow = weight/calm/authority; legato = elegant; steadfast forms = permanence. Forceful copy on a gentle fade refutes itself, and vice versa.
  - "A face per voice / face weight is mass": high-contrast Didot-class serif pairs with staggered letter fades (its "fade" preset: 2.5-frame letter stagger, 12-frame ease, no movement); heavy faces with heavy springs.
  - Copy discipline: only the script's words go on screen; explicit inventory of things agents invent to look designed (eyebrow labels, 01/02/03 numbering, version stamps, timecode HUDs, "35mm f/1.4" metadata strips, decorative dots and crosshair grids, fake UI from rectangles).
  - Device ledger: no reveal/transition reused unvaried; verify variation in rendered frames, not parameters.
  - Boundaries continue: never exit -> empty gap -> entrance; shared origin; exits performed by the elements, not by moving the whole scene container; the incoming scene has something on stage within ~2 frames of a cut.
  - Energy arc: one designed arc per piece (ramp, wave, cold open, plateau-drop); holds in the valleys, hero devices at peaks; measured from the render by frame differencing against the p10 baseline (grain raises the floor).
  - Method gates: "prose gates facts, pixels gate aesthetics"; storyboard approved as rendered stills (cheap half-scale stills), plan frozen before build, a proof scene first, QA always in a separate context that did not write the code; planning docs on disk with Status DRAFT/APPROVED and a PROGRESS.md for resumable runs.
  - lint-motion.mjs idea: machine-check the mechanical laws (no Math.random/Date.now, no linear easing, no curves outside motion.ts, unclamped interpolate, animated layout props, a component reused 3+ times with identical props).
- Unattended: the laws are prompt text; the method assumes a human at every gate and a Fable 5 (planning) / Opus (build) model split. Our pipeline can replace human gates with a critic model.
- Verdict: ADOPT IDEAS (reading-hold formulas, rest ratio, hierarchy and margin numbers, pacing dial, semantic alignment, copy discipline, critic-in-fresh-context). Do not vendor files (no license).

### 1.8 Sunwood-ai-labs/hyperframes-motion-reel-skill
- What: a single Japanese-language SKILL.md (26 KB) plus a bilingual VitePress docs site; the HyperFrames port of the author's "remotion-motion-reel" skill. Goal: Behance/OFFF/Awwwards showreel-grade 15 s pieces at 120 BPM / 60 fps with code-synthesized audio (Node built-ins writing WAV). MIT. 6 commits, all on 2026-09-29 (one-day project, no updates since).
- Engine: HyperFrames (HTML + GSAP paused timeline + SVG + Canvas 2D + CSS 3D).
- Licensing stance (from its docs): HyperFrames is Apache-2.0 (free commercially at any company size); GSAP "free, including commercial use"; Remotion needs a paid Company License for for-profit companies with 4+ employees, which is why it exists.
- Quality: MEDIUM for craft (the creative direction is "maximal showreel": overshoot back.out(2), elastic, particles, aggressive push-ins; the opposite of our deadpan brief), HIGH for HyperFrames engineering gotchas worth handing to whoever builds on HyperFrames:
  - exactly one timeline, `paused: true`, registered on `window.__timelines["main"]` only after it is fully built; never `tl.play()`, never `repeat: -1`;
  - do not tween autoAlpha/visibility/display on `.clip` elements (anything with data-start); animate children;
  - properties written only on the `from` side of a `fromTo` are lost when parallel render workers seek mid-timeline (looks right in snapshot, element vanishes in the real render): write them on both sides;
  - put CSS in an inline `<style>`; an external stylesheet's font-family is not picked up by the compiler's font embedding, so the render silently falls back (check the log for "Injected deterministic @font-face");
  - root `data-width/height/duration` are static compile-time attributes; keep one CFG object and sync it to the attributes;
  - a beat helper `b(n) = n * 60/BPM` and no literal seconds for cuts/impacts;
  - continuous effects via one `ease: "none"` proxy tween across the whole timeline calling a pure `render(t)`;
  - workflow: `npx hyperframes lint` -> `npx hyperframes check` (lint/runtime/layout/motion/contrast must reach 0 findings) -> `npx hyperframes snapshot --at <t>` and look at the stills -> `render --quality draft` -> `render --quality delivery` -> ffprobe + extract frames from the real MP4 (snapshot and render can differ).
  - Minimum text sizes: headings 60 px+ and body 20 px+ for full-screen viewing; headings 90 px+ for social feeds. Mark intentional overflow with `data-layout-bleed="true"` so the overflow audit can tell intent from bugs.
  - DESIGN.md at project start (main, accent, background colors, typography, grid, shape language, motion language), consumed by the HyperFrames skills as brand truth.
- Unattended: yes, the whole flow is CLI (HyperFrames is built for headless render).
- Verdict: USE AS A HYPERFRAMES GOTCHA LIST only (hand to the HyperFrames benchmark agent); ignore its creative direction.

### 1.9 AbubakrChan/product-launch-motion
- What: v2 SKILL.md (personal creative direction of "Chan" for launch films) + references/prompts.md (verbatim prompts and review notes) + references/technique.md (code patterns), and a `legacy/` v1 skill with 12 reference files (renderer contract, story and truth, word-locked sync, motion grammar, camera/cursor, look and grade, sound and master, QA and direction, shot catalog, 34 traps, creative direction, deliverables) plus scripts and evals. MIT for the text; an exemplary NOTICE file that carves out the sample films, client logos and stills (you may not reuse them). Very active (last commit 2026-10-14; it also sells a $20 service at launchvideos.app).
- Engine: v2 = plain HTML + closed-form springs in `seek(t)`, Playwright subframes, ffmpeg tmix motion blur, numpy beat grid. v1 (legacy) = GSAP + HyperFrames, voiceover-led.
- Quality: HIGH. v2 is product-UI-specific (one morphing shape, cursor drives every change, "something happens on every beat", no dead time) and its energy is wrong for us. The legacy v1 references are the most useful part for a talking-head comedy pipeline:
  - Word-locked sync: every reveal is cued to the measured start time of the word it illustrates (Whisper word timestamps -> one cue table, frame-relative); a chip 200 ms late reads as lag. Cue the meaning word (verb/emphasis), not the noun. Elements to be READ may start 0.02-0.06 s early; HITS fire exactly on the word. One word can carry two cues, never three. Weight reveals to the back half of a shot. Write the cue table as a comment with the word next to each time.
  - Frame duration = narration length + tail hold (0.2-0.5 s, longer before a hero beat) + transition pad.
  - Without narration: title card hold >= ~0.35 s per word + 0.3 s settle, never under 1.2 s.
  - Voice choice: human recording is "the only option that can carry irony" (relevant: our clips are real performances; never replace the actors' delivery with TTS).
  - Motion grammar, Law 7 "nothing ends moving": every frame lands and holds. Two failure modes to avoid: "slideshow" (everything dumped at t=0, then frozen) and "screensaver" (six elements on endless independent loops). During a hold at most ONE element may keep residual life, and it should be the hero; bound every loop with an envelope so it decays to rest before the cut.
  - Entrances 0.24-0.38 s, opacity + 10-28 px of meaningful travel (never opacity alone; scale 0.86-0.99 as an optional third channel); default ease power3.out; back.out overshoot rationed (~1 in 6, only for state flips/confirmations); exits power2.in; long travel power1/2.inOut; counters power2.out with snap to integers and tabular-nums; typewriters/blinks on ease none.
  - Stagger table: 0.02 s within one object, 0.03-0.04 s for a row, 0.05-0.06 s for a list, 0.10-0.15 s only for 2-4 items you want counted; check offset x (n-1) + duration finishes before the next word cue.
  - Kinetic type: line by line, cued to words; demote spent lines to ~0.30 opacity and nudge the stack up ~10 px per new line; masked baseline reveal for title cards; blur-in at most once per film; tracking-in only on one short headline.
  - Text swaps are sequential (old out on power2.in, new in after), never overlapped (double print).
  - Usually do not exit anything: cut. A fade-out before a cut spends 0.2-0.3 s saying nothing. Exit only when departure is the content. Nothing mid-tween at a cut (leave >= 0.15 s after the last tween; verify first/last frames of each shot in the delivered file).
  - Pace: their v2 cut was technically perfect but too fast; v3 only extended holds (40.3 s -> 44.2 s) "and got better". Expect to lengthen holds after the first cut.
  - Look and grade: "two grounds, one accent, a grade thin enough that nobody can name it"; light pools as 5-6% alpha radial gradients (a lighting decision, not content); lifted near-black instead of #000; grain and vignette are optional switches, not defaults; `backdrop-filter` and `mix-blend-mode` can silently fail in per-track compositing renderers (fake glass with masked padding bands).
  - Creative direction dials (energy, density, ground, depth, camera, type, texture, colour, product, sound, voice); extremes beat centres; "sameness hides in structure" (same 3-act skeleton, same drain-to-wordmark ending, same climax mechanic = house style even with different palettes). The SIGNATURE MOVE: one move that expresses the claim, appears 2-3 times (early, middle, end), cheap enough to do perfectly. Worked direction "Skincare DTC: macro and daylight" (editorial serif, generous leading, slow push, never a cut inside a shot, desaturated palette, room tone, a recurring match-cut on one circular form) is the closest existing recipe to a serene guru brand.
  - v2 technique worth porting regardless of engine: closed-form damped spring step response; a "Track" that sums one spring per target change (no restarts); damping ratio 0.72-0.9 for tiny overshoot, 1.0 for camera and text; targets that must ARRIVE at T are issued ~0.3 s early; content swap = short blur + small translate with exit short and early; never `will-change` on anything the camera scales (blurry text); odometer digits in slots sized to their final glyph.
  - QA: one frame per beat contact sheet before full render; transitions at +/-0.1 s; 1-per-second storyboard from the final MP4; frame-difference scan for seams and glitch frames; report what is real vs invented data and list every creative DECISION so the client can overturn it in one reply.
- Unattended: yes for render/QA scripts; the direction assumes a human client reviewing.
- Verdict: ADOPT the legacy word-locked sync + motion grammar + creative-direction-dials ideas. IGNORE the v2 "something on every beat, one shape never cut" energy.

### 1.10 cth9191/animate
- What: a Claude Code plugin skill for short procedural canvas animations (one `<canvas>`, deterministic, synthesized score, Playwright + ffmpeg export) with 7 shipped styles (cut paper, crosshatch ink, riso, sketchbook, manim-style math, pixel, isometric) and a "make a style from your references" path. Intake -> story check (text) -> look check (2-4 style frames) -> storyboard check (every beat) -> build -> measured review -> deliver -> learn (append rules). MIT. 709 stars, 107 forks; created 2026-10-04, last commit 2026-10-05.
- Engine: Canvas 2D in a single HTML file (no external files; build tool enforces it), own kit (springs, hand-drawn line boil on 2s, cameras), ffmpeg.
- Quality: HIGH, with the best automated QA in the set:
  - `review.mjs`: per-shot contact sheets every 0.25 s (9:16 renders get the phone-UI safe zones drawn in red); cut timing vs beat grid confirmed by pixel difference; dead-beat scan (stretches > 3 s where the picture barely changes; silence acts exempt); story-arc table per act (cut rate, motion, loudness) checked against act roles build/journey/peak/silence/gift/goodbye; narration words-per-second per line and whether stressed words land on cuts; the loudest 100 ms window and the silence before it; LUFS and true peak; a phone sheet (one frame per second at 360 px wide).
  - `textcheck.mjs`: wraps `fillText/strokeText` to trace every drawn string to screen space on sampled frames (plus the first and last frame of every shot) and flags text cut off by the frame edge, text overlapping other text, and text under the phone UI. "A model reviewing contact sheets by eye misses these (a cropped label reads as fine at thumbnail size)." Deliberate crowding is whitelisted per time range with a reason. This is the idea to copy: machine-check text geometry, do not rely on the vision pass alone.
  - Craft rules: something new every 2-4 s; silence (0.5-4 s on a held image) before the payoff, the single loudest hit on the payoff; the busiest moment is just before the silence, not at the payoff; the end is the start, changed; one colour means one thing for the whole piece; one constant the eye can hold; captions >= 50 px at 1080 wide, anything that matters >= ~100 px; captions on screen >= 1.25 s and <= 3.5 words/s; a voice-over script <= 3.5 words/s; with a voice, "the voice is the clock" (beats start ~0.3 s after the previous sentence ends) and the payoff hit goes in a pause, because a hit under speech gets ducked away.
  - 9:16 phone-safe box: x 60-940, y 250-1500 on 1080x1920.
  - Banned defaults: a centred title on a gradient; everything fading in; labels or frame borders in the corners; glows on UI chrome; generic particle bursts; a logo sting as the only ending.
  - Formats: one piece rendered to 9:16, 1:1, 16:9 by layout functions (LX/LY fractions, UNIT size, PORTRAIT/WIDE branches), never by cropping; text check per format.
  - Honest "what's proven" section (which formats and styles have carried full pieces).
- Unattended: the tools are CLI and deterministic; the skill itself is check-in driven (AskUserQuestion with a recommended default first). The review tooling is directly reusable as a pattern.
- Verdict: ADOPT the QA design (text geometry check, dead-beat scan, phone sheet, arc/loudness table) and the 9:16 safe box. The hand-drawn styles are off-brand for us.

### 1.11 iart-ai/motion-design-skills
- What: 9 skills (animation-principles, color-motion, shot-composition, motion-art-direction, after-effects, beat-sync-editing, remotion-video, logo-animation, motion-background) packaged as a Claude Code plugin. MIT. Created and last committed on the same day (2026-06-22); the last commits add UTM tracking links funnelling to iart.ai ("the full agent runs at iart.ai") and cross-promote 13 other iart packs.
- Engine: agnostic + After Effects + Remotion.
- Quality: MEDIUM, textbook level. Much of animation-principles / motion-art-direction reuses the LottieFiles framing almost verbatim in structure (three pillars, three motion layers, the same four personality presets with the same numbers). Useful extras:
  - motion-language spec table: pick ONE easing family (for ~90% of moves), a base timing unit with other durations as multiples, one transition family, one stagger rhythm, a motion-intensity budget (travel <= 24 px, scale 0.96->1.0, overshoot <= 2% in their calm example), and a hold discipline (>= 0.3 s of stillness after each beat). Two eases maximum.
  - Tone/energy matrix: Calm-Soft = "luxury, wellness, editorial: slow, long eases, generous holds, minimal stagger" (our cell).
  - Restraint list: do not animate the whole frame at once; do not transition the transition; no looping text the viewer is reading; no overshoot on serious content (reads as toy-like); one wow moment per piece.
  - 9:16 title-safe: top ~12-14%, bottom ~18-20%, sides ~6%. 16:9 ~5% all sides. Restack (do not crop) when going 16:9 -> 9:16. Symmetry/centering is legitimate "for stillness/formality".
  - Easing quick reference: enter (0.16,1,0.3,1) 300-500 ms; exit (0.7,0,0.84,0) 200-300 ms; move (0.65,0,0.35,1).
- Unattended: yes (pure guidance text).
- Verdict: MINOR SOURCE (motion-language spec table and the calm-soft cell). Treat as marketing for iart.ai.

### 1.12 nateherkai/hyperframes-student-kit -> now nateherkai/herk-edit-kit ("Herk Edit Kit")
- Status: renamed on 2026-10-14 (commit "Rename the kit to Herk Edit Kit"); the old URL redirects. 1,499 stars, 414 forks, last commit 2026-10-14.
- License: MIT for Nate's code and docs, plus a note that the AI Automation Society (AIS) brand assets are not licensed for reuse (that note is why GitHub shows NOASSERTION). The bundled HyperFrames skills are HeyGen's, Apache-2.0 (NOTICE.txt in each). THIRD_PARTY_NOTICES.md present.
- What: 15 skills for Codex and Claude Code: edit-video, cut-silences, cut-mistakes, short-form-edit, short-form-video, video-storytelling, make-a-video, motion-showreel, style-library (406 draft motion-graphics cards), website-to-hyperframes, plus mirrored HyperFrames skills (hyperframes, hyperframes-cli, hyperframes-registry, gsap). Transcription (ElevenLabs Scribe or Whisper), silence and mistake detection, EDL review, beat-sync validation, plan/footage validators, an editing playbook measured from Nate's top 27 reels.
- Engine: HyperFrames + GSAP.
- Quality: HIGH and the closest match to our use case (talking-head footage -> reels with captions, B-roll and graphics), with two caveats: (a) Nate's measured house style is fast educational hype (shots 1.1-1.4 s, all-caps Montserrat ExtraBold captions, colour on 25-45% of chunks) and MOTION_PHILOSOPHY.md is a black/chrome fintech spot ("camera never sleeps, static = death", chrome gradient on all headlines): wrong for deadpan; (b) parts depend on paid services (ElevenLabs, Kie.ai).
  What transfers directly:
  - The loop: every reviewer note becomes a permanent rule/check/script change in the skill (note + resulting rule recorded together).
  - Cutting: cut between phrases (a phrase = one breath), never inside one; drop a filler only with silence on both sides; never speed the voice up; cut only after a word fully decays (transcripts end words 40-80 ms before the consonant dies); keep the last clean take.
  - Lip sync lesson: encoding segments separately and concatenating drifted lip sync by about a frame at half the joins; select exact frame numbers in one pass. Verify by matching cut frames against the raw.
  - Captions: one look for the whole reel; never white on light (measure the pixels behind every caption; a dark box needs a thin light edge to survive dark footage); never over the mouth or chin, especially in the first second; a caption that runs across a cut moves with the cut; captions appear ~2 frames before the first word and hard-swap (in their style); keyword emphasis must preserve the speaker's wording; captions within 2 frames of word onset, at most 0.15 s of deliberate anticipation.
  - Phone-safe text region for 1080x1920: x 90-930, y 200-1600 (reserve right edge and bottom for platform UI); adjust captions to the actual face position per layout.
  - Short-form gates (quality-gates.md): first-3-seconds "reason to stay" gate inspected frame by frame on the ENCODED file; open-loops file (viewer question, planted state, partial answers, closure before CTA); three materially different rough openings compared before polish; low-res moving animatic before polish; separate entertainment review distinct from technical QA (never fabricate retention scores); no >2.2 s gap without a deliberate story hold; duration ledger of footage vs graphics; each B-roll scene used once (hash + interval ledger); contain framing by default.
  - plan.json schema: scenes (id, start, end, layout, kind, anchor phrase + time, optional holdReason), events (time, type, visual, anchor), captions with per-word start/end and sourceStart/sourceEnd; edit-decisions.json keeps with source and edited ranges and removal reasons; validators check that every retained word maps to one kept range. Validators are calibrated with NEGATIVE CONTROLS (a caption shifted 0.3 s, a one-frame gap, an omitted word must fail).
  - Audio: bed ~11 dB under the voice (working range 9-14 dB; short-form-edit says start 14-20 dB under and adjust), duck under speech; master near -14 LUFS with true peak <= -1.5 dBTP measured on the final encoded stereo file (a mono file reads ~3 dB lower); never fade the last spoken word; SFX only on visible actions (soft taps, dry clicks, paper, air), not a whoosh on every cut; vary the actual files for repeated items.
  - QA: frame strips across every cut (10 frames each side) catch one-frame empty panels that single screenshots miss; transcribe the final render and compare words at every cut with the raw; AI "watch tests" are noisy and hallucinate, verify every complaint on real frames; a persona panel ("would this viewer finish? where did they stop?") beats a 1-10 score; the human is the final gate (Nate caught a lip-sync drift every automated check missed).
  - "Raw reel" variant (no B-roll, no music, one word on screen at a time, small, lower middle, synced to the exact word) is the closest of their formats to a deadpan look.
  - From the bundled HeyGen HyperFrames skills (Apache-2.0): caption style by tone (storytelling = serif/elegant 400-500 weight, slow fade power2.out 0.5-0.6 s, warm muted tones, 44-56 px; "measured/calm" grouping 4-6 words per caption; high energy 2-3); portrait captions ~600-700 px from the bottom; one caption group visible at a time; every group gets a hard visibility kill at its end time plus a self-lint; `fitTextFontSize` with maxWidth 900 on portrait; container `overflow: visible`, never `left:50%; translateX(-50%)` centering (clips at edges). Typography guardrails: banned "LLM default" fonts (Inter, Roboto, Open Sans, Noto Sans, Lato, Poppins, Outfit, Sora, Playfair Display, Cormorant Garamond, Bodoni Moda, EB Garamond, Cinzel, Prata, Syne...); do not pair two sans-serifs; one expressive font per scene; extreme weight contrast (300 vs 900); video sizes (body >= 20 px, headlines >= 60 px); "3 seconds on screen = must be readable in 2"; display tracking -0.03 to -0.05em; tabular-nums for changing digits; on dark grounds drop body weight ~50 and add 0.05-0.1 line-height.
  - HyperFrames gotchas from MOTION_PHILOSOPHY: a sub-composition is hidden the moment `timeline.duration()` < `data-duration` (black-frame flash), so pad every timeline with `tl.to({}, {duration: SLOT}, 0)`; bracket `<video>` with poster and last-frame stills to avoid start flicker and end black frames; captions as body-level siblings outside sub-compositions; snap tween end times to multiples of 1/fps (steep ease-ins alias at sub-frame boundaries).
- Unattended: partly. Scripts and validators are CLI; the skills assume an operator at review gates and "user authorization persists" for local iteration. Good template for our own unattended gates.
- Verdict: ADOPT (cutting rules, caption rules, plan schema + validators with negative controls, audio levels, QA strips). IGNORE the house hype style and MOTION_PHILOSOPHY aesthetics.

### 1.13 remotion-dev/skills -> see 1.1.

### 1.14 frankxai/awesome-motion-design-agent-skills
- What: an "awesome list" plus 5 thin skills (motion-director, site-motion-excellence-director, remotion-video-agent, generative-media-director, web-motion-auditor), rubrics, templates, provider-routing JSON. CC0-1.0. 60 stars, active (last commit 2026-10-14).
- Engine: web UI motion first (Motion, GSAP, Rive, Lottie), Remotion for video.
- Quality: LOW-MEDIUM, mostly boilerplate and self-promotion ("premium Arcanea/Starlight surfaces" are the author's brands). Useful pointers only: official greensock/gsap-skills (MIT, 16.4k stars, last push 2026-07-29) exists; LottieFiles' dotlottie-web is the modern Lottie player; "lottie-web is open source but individual animation assets may not be"; GSAP review advice for builder/editor products; a 0-3 rubric (purpose, timing, hierarchy, brand fit, accessibility, performance, implementation); asset-rights fields (source, license, editable, redistributable, commercial-safe, includes third-party marks).
- Unattended: n/a.
- Verdict: IGNORE (use only as a link list).

### 1.15 Barty-Bart/motion-graphics
- What: 6 skills: motion-broll (talking-head + transcript -> motion-graphic B-roll clips timed to words, one-shape-never-cuts style, ProRes 4444 alpha panels), object-separation (local background removal), explainer-high-energy, explainer-default, explainer-engaging, sound-effects. MIT (+ OFL Geist fonts, ISC Lucide paths, CC0 bundled SFX), which is why GitHub reports NOASSERTION. 682 stars, last commit 2026-10-13. Funnels to a paid Skool community.
- Engine: own HTML engine (motion.js), Playwright frame-by-frame with motion blur, ffmpeg; Python helpers.
- Quality: MEDIUM-HIGH, practical, talking-head specific:
  - Cutaway rules: full-frame cutaways only when the line describes something to SEE (product, process, number, comparison), 3-10 s, then give the face back; never cut away in the first second of the hook or on personal, emotional or opinion lines; leave >= ~2 s of face between cutaways; density presets light 2-4 / medium 4-7 / heavy per minute; "panel in the empty space" when the edit leaves room (sized to stay clear of the speaker box at every moment).
  - Pace to speech, not music: one change per spoken beat, ~0.4-1.2 s apart. SRT word times are +/-0.2 s estimates; put important changes on the first or last word of a cue.
  - Deliverables: clips named by timeline in-point, TIMING.md (in/out, line, treatment, what is illustrative), preview composite, viewer.html and compare.html (before/after synced).
  - sound-effects: "Claude can't hear", so measure everything and hand the human the 5 riskiest timestamps to check with headphones; never claim "it sounds good"; cue list from the composition timeline; librosa beat grid verified against low-passed kicks (it locks onto off-beats); bed ~-12 dB under SFX and ducked 8-12 dB under voice; -16 LUFS integrated, true peak below -4 dBFS measured on the exported MP4 (and a mono check); per-source license check before export with a table (Mixkit music allows YouTube/social/online ads, not TV/radio/games/CDs, no Content ID registration; Mixkit forbids redistribution inside a tool or template, so files are downloaded at runtime and never committed); writes CREDITS.txt. Rule "never synthesize SFX in code" (contradicts claude-motion's synth engine; for a premium look real recorded foley is the safer bet).
- Unattended: scripts yes; skills are interview + plan approval.
- Verdict: ADOPT the cutaway and sound-licensing rules.

### 1.16 199-biotechnologies/motion-dev-animations-skill
- What: one skill for Motion.dev (Framer Motion successor) in React/Next/Svelte/Astro web UIs: entrance, hover, scroll, layout animations with springs; plus ACTIVATION_TEST.md, DEPLOYMENT_STATUS.md, VALIDATION_V3.md, RESEARCH_SYNTHESIS.md. MIT. 184 stars, last commit 2026-03-30 (README/licence only); content from November 2025.
- Engine: Motion (web UI, real-time).
- Quality: LOW for us: generic boilerplate ("Apple/Jon Ive principles", ">= 60 fps in DevTools", "CLS = 0"), web-page oriented, real-time playback model. Nothing about frame-exact rendering.
- Verdict: IGNORE.

### 1.17 motiondivision/motion (Motion, formerly Framer Motion)
- What: animation library for React, JS and Vue. MIT (LICENSE.md, Copyright Motion B.V.). 34.1k stars, latest npm `motion` 14.2.0 published 2026-10-13. Commercial add-ons: Motion+ (one-time Personal licence or annual per-seat Business plan: 450+ examples, premium APIs like Cursor and Ticker, transition editor, AI Kit), Motion Studio (visual editor). Free agent tooling: `npx motion-ai` skill + MCP server mcp.motion.dev + llms.txt (README says the skill is MIT; the motiondivision/ai-kit repo shows no license file).
- Fit for a video renderer: designed for real-time UI (requestAnimationFrame, gestures, layout). It can be paused and scrubbed (animation controls expose time), but frame-exact headless capture is not its design goal; the code-only video skills explicitly avoid "libs that only animate in real time (framer-motion live)". Use it for the website, not the video renderer.
- Verdict: IGNORE for the pipeline; fine for the studio website.

### 1.18 airbnb/lottie-web
- What: the reference web Lottie renderer (SVG/canvas/HTML). MIT. 32.2k stars, 858 open issues; last code commit 2024-11-19 (v5.13.0), npm 5.13.0 published 2025-05-21, last push 2025-09-01. Effectively in maintenance mode; LottieFiles' dotlottie-web (MIT, Rust/ThorVG compiled to WASM, v0.81.0 on 2026-10-06) is the actively developed player.
- Seekable: `loadAnimation({autoplay:false, loop:false})` then `goToAndStop(frameOrMs, isFrame)`; this is how Remotion's @remotion/lottie and HyperFrames' lottie adapter make it deterministic.
- Verdict: USE (through the chosen engine's adapter) for Lottie stickers/end cards; see licensing section.

### 1.19 greensock/GSAP
- What: GSAP 3, now owned by Webflow. 29.2k stars; latest 3.15.0 (repo commit and npm publish 2026-04-13). npm license field: "Standard 'no charge' license: https://gsap.com/standard-license". All formerly paid plugins (SplitText, MorphSVG, etc.) are included free. Official agent skills: greensock/gsap-skills (MIT).
- Seekable: paused timelines + `totalTime(t)`/`seek`; GSAP skips a redraw when asked for the same time, so seek t+epsilon then t when stepping (howseen tip). HyperFrames is built on it.
- Verdict: USE if the HyperFrames route wins; license terms below.

### 1.20 Summary table

| Repo | Engine | License | Craft quality | Unattended? | Verdict |
|---|---|---|---|---|---|
| whaleyxbt/claude-motion | Remotion (+ HTML sims) | MIT | High, numeric | Yes (CLI + vision check) | Adopt ideas |
| howseen-ai/claude-motion-design | Bare HTML seek(t) + Playwright | MIT | High but personal; risky extras | Yes (CLI) | Quarry: QA, render hygiene |
| charlie947/motion-graphics-skills | HTML seek() -> HyperFrames export | MIT | Medium-high, practical | Templates yes; skills are interviews | Adopt brand.md/MOTION.md, reel-export gate |
| haidrrrry/claude-remotion-skill | Remotion | MIT | Medium | Yes | Minor |
| t3knobox/klik-anim-skill-creation | Remotion | NONE (all rights reserved) | Very high | Laws yes; method gated by human | Adopt ideas, never copy text |
| Sunwood-ai-labs/hyperframes-motion-reel-skill | HyperFrames | MIT | Showreel-maximal; good HF gotchas | Yes | Gotchas only |
| AbubakrChan/product-launch-motion | v2 HTML springs; v1 GSAP+HyperFrames | MIT (+NOTICE carve-outs) | High (legacy refs best) | Yes | Adopt legacy grammar + dials |
| cth9191/animate | Canvas 2D single file | MIT | High; best automated QA | Tools yes; skill check-ins | Adopt QA design |
| iart-ai/motion-design-skills | Agnostic, AE, Remotion | MIT | Medium, textbook, funnel | Yes | Minor |
| nateherkai/herk-edit-kit (ex hyperframes-student-kit) | HyperFrames + GSAP | MIT (+AIS assets excluded; HF skills Apache-2.0) | High for talking-head reels | Partly | Adopt cutting/caption/QA/schema |
| remotion-dev/skills | Remotion | Remotion License (mirror, no file) | API correctness, little taste | Knowledge yes; default flow interactive | Only if Remotion wins |
| LottieFiles/motion-design-skill | Agnostic (UI) | MIT | Medium-high philosophy, UI ms | Yes | Adopt personality/brand-identity framing |
| frankxai/awesome-motion-design-agent-skills | Web UI | CC0 | Low-medium | n/a | Ignore |
| Barty-Bart/motion-graphics | Own HTML engine | MIT (+OFL, ISC, CC0) | Medium-high, talking-head | Scripts yes | Adopt cutaway + sound-licence rules |
| 199-biotechnologies/motion-dev-animations-skill | Motion (web UI) | MIT | Low (boilerplate) | n/a | Ignore |
| motiondivision/motion | Library (real-time UI) | MIT (Motion+ paid extras) | n/a | Not built for frame capture | Website only |
| airbnb/lottie-web | Library (Lottie) | MIT | n/a | Yes via adapters | Use via adapter; maintenance mode |
| greensock/GSAP | Library | Standard "No Charge" (Webflow) | n/a | Yes (paused timeline) | Use if HyperFrames |

---

## 2. Craft worth adopting, regardless of engine

### 2.1 Timing and easing: what the sources agree on
- Never linear for anything that starts or stops; linear only for continuous drift/rotation/clocks (all sources).
- Entrances decelerate, exits accelerate, on-screen moves ease in-out (LottieFiles, iart, claude-motion, haidrrrry, AbubakrChan).
- Common curves: entrance bezier(0.16, 1, 0.3, 1) (remotion-dev default, claude-motion, haidrrrry, iart); exit bezier(0.6,0,0.9,0.35) or (0.7,0,0.84,0); in-out (0.65,0,0.35,1) or (0.83,0,0.17,1); GSAP equivalents power3.out (entrance default), power2.in (exit), power1/2.inOut (long travel).
- Premium/calm presets: LottieFiles Premium = 350-600 ms, cubic-bezier(0.4,0,0.2,1), 0% overshoot, slow fades, scale 98%->100%; Calm/Serenity = sine ease-in-out 500-1000 ms; Elegance 400-700 ms (UI numbers; video sits at the slow end or above). klik pacing dial 1 "Stately" = top of every duration band + 20% holds, shallow curves, sparse cuts; "Authority = slow, centered, long holds (> 3 s)"; "Elegance = smooth curves, soft fades, 1-2 s".
- Exits shorter than entrances: ~50% (claude-motion), 60-70% (klik-anim), "30-50% longer entrances" (LottieFiles).
- Overshoot: none on serious/premium content (iart, LottieFiles Premium); springs with damping ratio >= 0.72 (howseen), 0.72-0.9 tiny overshoot / 1.0 for camera and text (AbubakrChan); elastic "one hero moment per video, not more" (claude-motion).
- Stagger: words ~0.09 s (claude-motion), 2-8 frames (klik), 0.02-0.06 s by grouping, 0.10-0.15 s only for 2-4 counted items (AbubakrChan); whole group should finish as one phrase (< ~0.5-0.8 s).
- Never enter from scale(0); start at 0.90-0.97 (klik) or 0.98 (Premium) with opacity 0, plus 10-28 px of meaningful travel, never opacity alone (AbubakrChan, LottieFiles).
- Holds are the design: "fast move -> complete stillness -> next move; constant motion reads amateur" (haidrrrry); rest ratio 40-60% of the piece (klik); "nothing ends moving, every frame lands and holds"; at most one element alive during a hold (AbubakrChan). Two schools exist: "zero static frames, always idle life" (klik, claude-motion, herk) vs "lands and holds, residual life rationed" (AbubakrChan). For deadpan, the second is right: stillness is the joke's straight face.
- Sound sync: SFX starts 2-3 frames before the visual lands (haidrrrry, Barty-Bart whoosh 2 frames early); a hit under speech gets ducked away, so payoff hits go in a pause (cth9191); silence 0.5-4 s before the payoff, loudest hit on the payoff (cth9191).

### 2.2 Reading holds and caption timing (formulas to implement as code checks)
- Per-line legibility floor: max(0.70 s, 0.25 s + characters / 17) (klik-anim; 17 chars/s = Netflix adult subtitle rate). Same 17 cps / 0.7 s minimum appears in howseen's caption rules.
- Standalone hero line read cold: 0.3 s x words + 1.5 s (klik-anim).
- Simpler variants: >= 1 s for a short phrase + 0.25 s per word beyond three, >= 2 s for the final hook (claude-motion); title card >= 0.35 s/word + 0.3 s, never < 1.2 s (AbubakrChan legacy); after-state hold >= 1.2 s (charlie947); captions >= 1.25 s and <= 3.5 words/s (cth9191); "3 s on screen must be readable in 2" (HyperFrames typography).
- Hold counts only fully legible frames (reveal and exit excluded); budget per line, not per scene; run the feasibility sum before animating; if it does not fit, cut words, never reading time (klik).
- Captions: a word never lights before it is spoken (howseen/HyperFrames); within 2 frames of onset, <= 0.15 s anticipation (herk); one caption group visible at a time with a hard kill at its end (HyperFrames); group size by tone: high energy 2-3 words, conversational 3-5, measured/calm 4-6 (HyperFrames); break on sentence boundaries or 150 ms+ pauses.
- Comedy-specific consequence (our addition): a caption page must never contain the punchline before it is spoken. Force a page break before the punchline word(s) and let the punchline page appear on its first word's onset.

### 2.3 Type scale and type rules
- Sizes on 1080-wide vertical: hero/display 120-140 px (charlie947 >= 120, claude-motion ~138, haidrrrry 80-140), captions >= 50 px (cth9191), labels >= 34 px (charlie947), anything important >= ~100 px (cth9191); HyperFrames: body >= 20 px, headlines >= 60 px full-screen, >= 90 px for social feeds.
- One ratio per project: golden 1.618 for display-led frames, 1.25-1.414 for dense frames; <= 3 levels per frame; nothing close-but-different (klik). Example on 1080x1920: 35 / 56 / 90 / 146 px.
- Display tracking -0.02 to -0.05em; display leading 0.95-1.1; reading leading ~1.6 (klik, claude-motion, HyperFrames).
- Max 3 families; one expressive face per scene; do not pair two similar sans-serifs; extreme weight contrast in video (300 vs 900) (HyperFrames typography, claude-motion).
- "Fight the fingerprint": Claude's default fonts are recognizable (howseen); HyperFrames bans LLM-default fonts incl. Inter, Playfair Display, Cormorant Garamond, Bodoni Moda, EB Garamond, Cinzel, Prata, Syne. Note: our current renderer burns captions in Inter Bold (stations/04-cut/ffmpeg.ts, DEBIAN_INTER_DIR); Cinzel/Cormorant are exactly what a fake guru brand would reach for, so pick and license a less default pair deliberately.
- One accent word per line max (claude-motion, haidrrrry); tabular-nums for any changing digits (AbubakrChan, HyperFrames).

### 2.4 Safe zones for 9:16 (1080x1920)

| Source | Safe box for text/logos |
|---|---|
| charlie947 reel-export | y 360-1420; nothing in bottom 500 px; out of right 120 px |
| cth9191/animate | x 60-940, y 250-1500 |
| herk-edit-kit short-form-edit | x 90-930, y 200-1600; adjust captions to face position |
| iart-ai shot-composition | top 12-14%, bottom 18-20%, sides ~6% (~x 65-1015, y 270-1540) |
| haidrrrry | middle ~75% vertically |
| howseen | decide at storyboard; text inside centre 1080x1080; product films 80 px margins on 9:16, every title on one line |
| claude-motion / klik-anim | nothing important within ~60 px / 5% of any edge |
| HyperFrames captions | portrait captions ~600-700 px from the bottom |

Conservative intersection to encode: titles, lower thirds, logos, CTA inside x 90-930, y 250-1420; captions in a band ending at y <= 1420 (relax to 1500 only if the face forces it), never over mouth or chin (check every face shot's first frame and the first 2.5 s), and keep the right 120 px free of anything that must be read. 16:9: ~5% margins (96 px at 1920), hero copy 120-160 px from edges; reframe/restack per format, never crop one into the other.

### 2.5 Scene and storyboard structure
- One timeline file as the single source of truth: named beats in seconds (claude-motion timeline.json), or a plan.json with scenes (anchor phrase + time), events and word-level captions mapped back to source time (herk). Picture, sound and QA all read it; no hardcoded start times in components.
- Word-locked cues: every reveal cued to the measured start of the word that earns it, with a cue table (word + time) in the file (AbubakrChan). Without a voice: cue to a physical event or to reading time.
- Shapes of a short: hook 0-1.5 s, context, body beats, payoff, CTA (haidrrrry); hook / open loop / escalation / evidence / payoff / CTA with an OPEN-LOOPS file (herk); story arc roles build/journey/peak/silence/gift/goodbye with silence before the payoff and "the end is the start, changed" (cth9191); one designed energy arc per piece (klik).
- Director's brief before code: duration, master format, deliverables from the same timeline, one-line promise, a NAMED reference style, timestamped states, layer list, sound plan (howseen); direction dials + a signature move that expresses the claim, appears 2-3 times, cheap enough to do perfectly (AbubakrChan legacy).
- Continuity: persistent objects over cuts; every transition motivated by an on-screen object; one signature transition motif; no exit -> empty gap -> entrance; velocity-matched cuts; nothing mid-tween at a cut (claude-motion, klik, AbubakrChan).
- Talking-head specifics: never cut away in the first second of the hook or on personal/emotional/opinion lines; >= 2 s of face between cutaways (Barty-Bart); speaker never gone > ~3.5 s (herk house style); cut between phrases, never inside one; keep natural beats (herk).

### 2.6 How agents are made to plan before animating
- Gates: story (text) -> look (2-4 style frames) -> storyboard (every beat as a still) -> build -> measured review (cth9191); discovery SSOT -> storyboard approved as rendered stills -> frozen execution plan -> build with a proof scene first -> QA in a fresh context; "prose gates facts, pixels gate aesthetics" (klik); director's brief then STOP for OK (howseen); three rough openings + moving animatic before polish (herk); 8-part prompt with only "the scene" changing per video (charlie947).
- Arithmetic before pixels: feasibility sum of reading holds vs duration on day one (klik).
- Pre-animation checklist: emotional target, personality, primary property, duration, easing family, hero element, layers, 1/3 rules (LottieFiles).
- Decisions logged: every creative DECISION listed so a human can overturn it in one reply (AbubakrChan); every human note turned into a permanent rule (herk).
- For our unattended pipeline: the story brain writes the brief/plan as structured JSON, code validates it (holds, safe zones, word anchors), a cheap still pass is rendered and judged by a separate critic call before the full render.

### 2.7 Verification patterns
- Look at frames, never describe an unopened render (all). Contact sheet of one frame per beat, taken ~0.3 s after the beat so motion has settled (claude-motion); strips of contiguous frames across every cut (10 each side, herk; 12-frame strip, howseen); a phone-width sheet (360 px wide, 1 fps) (cth9191, howseen); full-res still for suspicious moments.
- Machine checks beat eyes for geometry: trace every drawn string to screen space and flag cut-off, overlap and under-phone-UI text (cth9191 textcheck); caption contrast measured from the pixels behind each caption (herk); ink-bounds measurement, not CSS boxes (klik); HyperFrames `check` (layout/overflow/contrast audits) and caption self-lint (still visible after its end?).
- Signal checks: frame-difference "pop" scan and one-frame flash detector (howseen); dead-beat scan (cth9191); measured energy arc and rest ratio (klik); loop seam in position and velocity (howseen); lip sync vs raw frames, fresh ASR of the final render compared at every cut (herk); LUFS/true peak on the delivered file (all).
- Critic separate from builder: read-only critic that defaults to reject, fixes only shots scoring <= 7 (howseen); QA in a context that did not write the code (klik); a fresh agent restates the message from frames alone, if it can't the film fails (howseen); persona panel over 1-10 scores, AI watch tests are noisy (herk); calibrate validators with negative controls (herk); hand the human the 5 riskiest timestamps to check by ear (Barty-Bart). Report honestly what was not verified ("audio unheard").

### 2.8 Design tokens and brand kits
- brand.md + MOTION.md (charlie947): every hex and its role, fonts and sizes, timing in/hold/out, frame rate + easing, texture/finish, five NEVERs, one shot-by-shot example; unknowns written as "ASK ME"; typed hex beats sampled hex; a read-first rule.
- Brand motion identity = signature easing (80% of moves) + 3-step duration palette + one entrance pattern (LottieFiles); motion-language spec: one easing family, base timing unit, one transition family, stagger rhythm, intensity budget, hold discipline (iart).
- Single palette/theme object in code; no new hex or easing inline (claude-motion, haidrrrry); DESIGN.md read by HyperFrames skills as brand truth (Sunwood, herk).
- Colour means one thing for the whole piece; one accent that marks the point; 60/30/10 (claude-motion, cth9191, klik, haidrrrry).

### 2.9 Consolidated anti-patterns
Everything fading in at once or with one duration; lone opacity fades; linear on start/stop; text moving while being read; more than one focal point; elements grazing edges; black/empty frame 0 (it is the thumbnail); centred title on a gradient; corner labels and frame borders; glows, particles, rainbow/purple-blue gradients, chrome text, emoji-as-icons, typewriter by default, bounce by default; invented copy (eyebrow labels, 01/02/03, version stamps, timecode HUDs, metadata strips); fake UI from rectangles; small object floating in empty space; repeated identical device ("lazy"); exit -> gap -> entrance; container-level exits; a whoosh on every cut; laser/zap/pitch-drop SFX; music masking the voice; fading the last spoken word; captions over the mouth; white captions on light footage; reusing the same B-roll; blurring text meant to be read; motion blur across a hard cut.

---

## 3. Proposed motion rules for The Most Divine Union (deadpan, serene, expensive guru brand)
Derived from the sources above; numbers are starting values to tune on real renders.

1. Personality: Premium/Calm, pacing dial 1-2 (Stately/Relaxed). One signature curve for ~80% of moves: an ease-out with a long, soft landing (e.g. bezier(0.22, 1, 0.36, 1) or (0.4, 0, 0.2, 1)); exits ease-in at ~60% of the entrance. No overshoot anywhere: springs critically damped (ratio 1.0) for type, logos and lower thirds.
2. Duration palette for video: quick 0.35 s (exits, caption swaps), standard 0.7 s (lower thirds, captions-in), slow 1.4 s (title cards, end card); camera drift spans the whole shot.
3. Intensity budget: travel <= 24 px, scale 0.98 -> 1.00, opacity + one property only. One thing moves at a time. Ambient life, if any, at most one element (a very slow light-pool drift or a 1.00 -> 1.02 push over a whole shot); never the "screensaver".
4. Stillness is the straight face: target the upper end of klik's 40-60% rest ratio; every element lands and holds; holds per line computed with max(0.70, 0.25 + chars/17) and hero cards with 0.3 x words + 1.5 s.
5. Motion never comments on the joke ("never wink" translated to motion): no punch-in zoom on a punchline, no shake, no record-scratch or meme SFX, no bounce, no emoji reaction stickers, no colour flash. The performers carry the joke; graphics behave like a sincere wellness brand's.
6. Protect comedic timing: keep the pause before a punchline (already modelled as `keep_pauses`); never cut away from the faces on the punchline or the reaction; caption pages break before the punchline and the punchline page appears exactly on its first word; no visual leads the audio on a punchline (herk's "lead the visual 0.2 s on punchlines" is right for hype, wrong for deadpan).
7. Captions: phrase captions, measured/calm grouping (4-6 words, sentence case, no all-caps), short soft fade (~0.15-0.2 s) starting <= 2 frames before the first word, one group on screen, consistent position and box for the whole clip, contrast measured, never over mouth or chin. Replace TikTok-style karaoke colour pops with plain phrase captions (or at most a subtle opacity step on the active word, which still must not pre-reveal the punchline).
8. Type: an editorial serif for display (titles, lower-third names, end card) + one restrained sans or mono for captions/labels; avoid the LLM-default list (Cinzel, Cormorant, Playfair, Inter...) so the brand does not look generated; one ratio (1.618): 35 / 56 / 90 / 146 px on 1080x1920; display tracking -0.02em; one accent word per line at most.
9. Colour and ground: warm ivory/cream ground and lifted near-black ink, one muted accent (e.g. a gold or sage) that always means "the Divine Union"; light pools as 5-6% radial gradients rather than visible gradients; grain off or barely visible; no glows.
10. Lower third: name + title ("Her Radiance" style titles per voice.md rule 7) in serif/sans pair, enters once per clip with the signature curve, holds >= its reading floor, exits by the same path reversed; safe box x 90-930, y 250-1420.
11. Signature move (pick one, use 2-3 times per video): e.g. a slowly drawn circle/halo that opens the intro, underlines the lower third and closes the end card; or the lifetime counter (tabular figures) settling on "11,111". It must express the claim and be cheap enough to do perfectly.
12. Sound: room tone and one or two soft recorded hits (a singing-bowl style tone as the signature sound), no whooshes on cuts; bed 11-14 dB under the voice; -14 LUFS, true peak <= -1.5 dBTP measured on the final MP4; never fade the last word.
13. Intro/outro: no logo bumper before the hook; first frame is a meaningful image of the couple (it is the thumbnail); end card holds >= 2 s with residual life limited to the signature element, and "the end is the start, changed".
14. Lottie stickers/animated emoji: off-brand by default; allowed only where a real guru brand would use them (a single sincere sparkle in an end card), never as reaction stickers.

---

## 4. Licensing facts

### 4.1 GSAP (greensock/GSAP)
- Owner: Webflow (acquired GreenSock in 2024). Current terms: Standard "No Charge" GSAP License, effective April 30, 2025, last modified May 30, 2025 (gsap.com/standard-license). npm `gsap` 3.15.0 (2026-04-13) declares "Standard 'no charge' license".
- Free for everyone including commercial use; formerly paid "Club" plugins (SplitText, MorphSVG, etc.) included at no charge (licensing FAQ).
- Permitted use: "any website, web application, or digital interface", by anyone, including Webflow competitors in other lines of business.
- Prohibited use (needs prior written consent): using GSAP in tools that let users build visual animations without code when that encourages, induces or materially assists a solution that competes with Webflow's visual animation builder ("Competitive Products" = software that lets people make/edit/manage animations through a visual interface resembling Webflow's). Also: no reverse engineering to create Competitive Products; do not remove or alter proprietary notices/branding.
- FAQ: AI-generated GSAP code is not a Prohibited Use; non-competing visual tools (e.g. WordPress plugins) are encouraged; contact them if unsure.
- Webflow may amend at any time (continued use = acceptance; if you reject a revision you may keep using earlier versions under their original terms) and may terminate for non-compliance. It is a proprietary, source-available license, not OSI open source.
- Video rendering is not mentioned either way. Our use (rendering our own shorts in a headless browser, e.g. via HyperFrames) is not a no-code visual animation builder, so it sits on the permitted side; the risk appears only if Divine Union Studio ever ships a user-facing visual animation editor. HyperFrames (Apache-2.0) itself runs on GSAP; GSAP's terms still apply to the GSAP copy.

### 4.2 Lottie, dotLottie and lottie-web
- lottie-web: MIT (Copyright 2015 Bodymovin). Maintenance mode: last code commit 2024-11-19 (5.13.0), npm 5.13.0 published 2025-05-21, 858 open issues.
- Lottie format: Lottie Animation Community (under the Joint Development Foundation, a Linux Foundation project) published the Lottie v1.0 JSON specification on 2024-09-17 (JSON schema, docs, IANA registration, ".lot" extension). Spec under the Community Specification License 1.0; code in the spec repo under MIT.
- dotLottie: a ZIP (Deflate) container, extension .lottie, MIME application/zip+dotlottie, with a manifest, one or more Lottie animations, optional images, themes and state machines. v2.0 is "Latest, Recommended" (folders renamed a/ and i/, breaking for v1 readers); v1.0 "widely supported". Maintained by LottieFiles (dotlottie.io).
- Players: @lottiefiles/dotlottie-web (MIT, Rust + ThorVG compiled to WASM, 0.81.0 on 2026-10-06); dotlottie-rs (MIT, Rust with C/C++ bindings); ThorVG (MIT).
- Asset licenses are separate from the code: LottieFiles free animations use the "Lottie Simple License" (commercial use allowed, attribution not required but encouraged; no reselling or redistributing the files standalone; no compiling them into a competing service; some creators add restrictions, check each page). Google's Animated Noto Emoji are CC BY 4.0 (attribution required), offered as Lottie JSON, WebP and GIF, Lottie at fonts.gstatic.com/s/e/notoemoji/latest/<codepoint>/lottie.json (no bulk download; not every emoji animated).

### 4.3 Motion (motion.dev)
- `motion` (formerly Framer Motion): MIT, Copyright Motion B.V.; 14.2.0 published 2026-10-13. Paid extras: Motion+ (one-time Personal licence or annual per-seat Business plan: examples, premium APIs such as Cursor/Ticker, transition editor, AI Kit) and Motion Studio. Free: `npx motion-ai` agent skill, MCP server mcp.motion.dev, llms.txt. Not designed for frame-exact headless capture.

### 4.4 Other licences that matter for the shortlist
- HyperFrames (heygen-com/hyperframes): Apache-2.0. Remotion: free for individuals, for-profit organizations with up to 3 employees and non-profits; a Company License otherwise (remotion.pro); a license change is announced for Remotion 5.0.
- t3knobox/klik-anim-skill-creation: no license (all rights reserved): read, do not copy.
- nateherkai/herk-edit-kit: MIT, except AIS brand assets (not licensed for reuse); bundled HyperFrames skills Apache-2.0.
- AbubakrChan/product-launch-motion: MIT for text/code; sample films, client logos and stills explicitly not licensed.
- Barty-Bart/motion-graphics: MIT; bundled SFX CC0; Mixkit files downloaded at runtime only (Mixkit forbids redistribution in a tool/template; Mixkit music allows YouTube/social/online ads, not TV/radio/games/CDs, no Content ID registration).
- remotion-dev/skills: mirror of remotion-dev/remotion packages/skills; no license file in the mirror; treat as Remotion-licensed.

### 4.5 Rendering Lottie server-side into video frames
Yes, routinely. Options:
1. Inside the chosen engine (preferred if we adopt one): HyperFrames' lottie runtime adapter seeks lottie-web with `goToAndStop(timeMs, false)` and dotLottie players by frame/percentage; register each player on `window.__hfLottie`, `autoplay:false`, explicit `loop`; gotcha: every registered animation plays against composition time with no per-animation start offset (author the offset into the file or the composition); local assets only; test unsupported AE effects in a browser first; validate with `npx hyperframes lint` / `check`. Remotion: `@remotion/lottie` (Remotion License) renders lottie-web in sync with the current frame, loading JSON under delayRender/continueRender.
2. Headless browser pre-render (works with our current ffmpeg renderer): load the JSON with lottie-web or dotlottie-web, `autoplay:false`, step every output frame (`goToAndStop(frame, true)` / `setFrame`), screenshot with a transparent background (omit background) or read the canvas, encode once to an alpha intermediate (ProRes 4444 `.mov`, VP9 with yuva420p, or a PNG sequence), cache by asset hash, then `overlay` it in ffmpeg at the cue time. puppeteer-lottie (MIT) does this but is unmaintained (last release 2020).
3. Native, no browser: ThorVG (MIT, C++/C API; Lottie loader; Debian `thorvg-tools` ships `tvg-lottie2gif`, GIF only, so use the API for frame buffers); dotlottie-rs (MIT; C API; renders frames to a pixel buffer, supports .lottie v2); rlottie (Samsung; MIT core with bundled FreeType/pixman/stb/rapidjson/Skia-derived code under their own permissive licences; renders a frame into an ARGB buffer; the Telegram sticker renderer; narrower feature coverage; Python ctypes binding rlottie-python is LGPL-2.1); Skia Skottie (BSD-3; `skottie_tool` writes PNG frames, `tools/skottie2movie` writes MP4; most complete but a heavy build). Avoid python-lottie for a server pipeline (AGPL-3.0/GPL-3.0+ per libraries.io).
Fidelity varies by renderer (expressions, text layers, effects, mattes); render each asset once per renderer and inspect before trusting it.

---

## 5. Recommendation

Encode ideas from these five (paraphrased into our own prompts, templates and code checks):
1. t3knobox/klik-anim (ideas only, no license): reading-hold formulas, rest ratio, hierarchy/margin/type-ratio numbers, pacing dial, "motion must mean what the words mean", copy discipline, QA in a fresh context.
2. nateherkai/herk-edit-kit short-form-edit + EDITING-PLAYBOOK + its HyperFrames caption/typography references (MIT/Apache): talking-head cutting rules, caption placement/contrast/mouth rules, plan.json schema with word anchors and validators calibrated by negative controls, audio levels, frame strips across cuts.
3. whaleyxbt/claude-motion (MIT): one timeline file for picture, sound and QA; numeric easing/spring/timing defaults; contact sheet per beat 0.3 s after it; frame 0 is the thumbnail; one accent.
4. AbubakrChan/product-launch-motion legacy references (MIT text): word-locked cue tables, "lands and holds" grammar (no screensaver), entrance/stagger tables, creative-direction dials and the signature move; plus LottieFiles/motion-design-skill (MIT) for the Premium/Calm personality and the 3-constant brand motion identity.
5. cth9191/animate (MIT): machine text-geometry check (cut off / overlap / under phone UI), dead-beat scan, phone-width sheet, silence before the payoff, honest "what was not verified" report.

Borrow specific items from: howseen (render hygiene flags, adaptive motion blur, critic scoring, caption cps rule), charlie947 (brand.md/MOTION.md structure, reel-export ffprobe gate), Barty-Bart (cutaway rules, sound licence table), Sunwood (HyperFrames gotcha list, for the HyperFrames benchmark agent).

Ignore: frankxai (link list), 199-biotechnologies (web UI boilerplate), iart-ai (redundant with LottieFiles, marketing funnel), haidrrrry (superseded; its five-layer gradient/grain stack is the generic look we avoid), motiondivision/motion for the renderer (website only), remotion-dev/skills unless the Remotion route wins, Sunwood's and AbubakrChan v2's maximal energy, herk's hype house style and MOTION_PHILOSOPHY, and howseen's remake mode, meme downloading and generated faces.

Side note for the lead: Anthropic launched "Claude Motion" (beta, Team/Enterprise, 2026-10-08) for code-based animations exported as MP4 from a Claude chat; several of these repos write prompts for it. It is an interactive artifact surface, not a server API, so it does not fit the unattended pipeline (support.claude.com/en/articles/17454997).

---

## 6. Sources (all read 2026-10-14)
Repos: github.com/whaleyxbt/claude-motion; github.com/howseen-ai/claude-motion-design; github.com/charlie947/motion-graphics-skills; github.com/haidrrrry/claude-remotion-skill; github.com/t3knobox/klik-anim-skill-creation; github.com/Sunwood-ai-labs/hyperframes-motion-reel-skill; github.com/AbubakrChan/product-launch-motion; github.com/cth9191/animate; github.com/iart-ai/motion-design-skills; github.com/nateherkai/herk-edit-kit (formerly hyperframes-student-kit); github.com/remotion-dev/skills; github.com/LottieFiles/motion-design-skill; github.com/frankxai/awesome-motion-design-agent-skills; github.com/Barty-Bart/motion-graphics; github.com/199-biotechnologies/motion-dev-animations-skill; github.com/motiondivision/motion; github.com/airbnb/lottie-web; github.com/greensock/GSAP.
Licensing and rendering: gsap.com/standard-license; gsap.com/licensing; github.com/remotion-dev/remotion/blob/main/LICENSE.md; github.com/heygen-com/hyperframes (skills/hyperframes-animation/adapters/lottie.md); github.com/lottie/lottie-spec; linuxfoundation.org/press/lottie-animation-community-announces-lottie-v1.0-specification; dotlottie.io/spec/2.0; github.com/LottieFiles/dotlottie-web; github.com/LottieFiles/dotlottie-rs; github.com/thorvg/thorvg; dyn.manpages.debian.org/unstable/thorvg-tools/tvg-lottie2gif.1.en.html; github.com/Samsung/rlottie; github.com/google/skia (tools/skottie2movie.cpp, modules/skottie/src/SkottieTool.cpp); help.lottiefiles.com/animation-licensing-basics-; googlefonts.github.io/noto-emoji-animation; libraries.io/pypi/lottie; registry.npmjs.org (lottie-web, gsap, motion, @lottiefiles/dotlottie-web, @remotion/lottie, puppeteer-lottie); support.claude.com/en/articles/17454997-get-started-with-claude-motion.
