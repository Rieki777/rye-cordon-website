# Tools scan: repos, skills, MCP servers and services that would make the Studio better

Research date: 2026-12-05. Track: tools scan. Read-only. Nothing was installed, cloned, downloaded or run.

This builds on the earlier research and doesn't repeat it: `2026-09-28/*` (clip mining, learning loop, editing quality, publishing), `2026-10-15/*` (editing, Remotion, HyperFrames, motion skills), `2026-11-08/*` (agentic filmmaking, B-roll, audio, video models, VFX) and `2026-11-17/*` (build vs adopt, enhance, infrastructure, distribution, workflow scan). Where something was already picked or rejected there, it shows up under "Already covered" or with a note on what changed.

**How to read the facts.**
- GitHub stars, last push, licence and archived state come from `gh api repos/<repo>` on 2026-12-05.
- npm versions come from `npm view` on 2026-12-05.
- Prices come from the vendor's own page on 2026-12-05.
- **[UNVERIFIED]** marks a fact I couldn't check on a primary source.

**What the code already does (checked, so the picks avoid it).** Technical QC (`stations/15-qc/technical.ts`) already runs blackdetect, freezedetect, silencedetect, ebur128 with true peak, flicker, cut rate, face luma and an A/V offset by GCC-PHAT. The vision critic scores contact sheets on a 7-dimension rubric. Lessons carry helpful and harmful counts (the ACE fix from September is in). Shadow trials (`shared/trials.ts`) run a candidate recipe beside the real one and send a blind compare card. Integration tests render real ffmpeg output from synthetic lavfi sources (`tests/integration/media.ts`). Nothing compares a render against a stored known-good one, nothing lints the HyperFrames templates, and no real footage is used in tests. That's where most of the new picks land.

---

## Top 10, in priority order

| # | Pick | Verdict | Effort | One line |
|---|---|---|---|---|
| 1 | `hyperframes check` on every lane template | adopt | S | Already installed (0.8.160): lint, layout overflow, motion and WCAG contrast in one browser pass; run it in the integration tests on each template and cover. |
| 2 | Golden-frame regression tests with ffmpeg's `ssim` filter | adopt | M | Store known-good frames of a fixed render and of each template, then fail the build when SSIM drops below a band; no new dependency. |
| 3 | Deepgram keyterm prompting from each lane's canon | adopt | S | Nova-3's `keyterm` parameter (up to 500 tokens, $0.0013/min) so invented names and products transcribe right, which keeps word-id EDLs and captions right. |
| 4 | An offline replay eval for prompts and lessons | adopt | M | Re-run a candidate prompt on past decided gates and score agreement with Rye's verdicts before paying for a live shadow trial. |
| 5 | A fixture footage kit | adopt | S | A handful of short, consented phone clips (HDR vertical, SDR landscape, two speakers, noisy room) kept in R2 for the integration tests, plus public-domain talking-head clips for the face tests. |
| 6 | ElevenLabs Scribe v3 as a shadow trial against Deepgram | trial | S | Scribe moved to v3 since the September A/B idea; it tags laughter as `audio_event`, and the trial plumbing now exists. |
| 7 | An approval predictor that decides what to ask | trial | M | A small logistic regression on Rye's verdicts; ask questions and show compare cards only where it's unsure. |
| 8 | Upgrade HyperFrames 0.8.160 to 0.10.x behind the golden tests | trial | S | Two minor versions behind; the breaking changes are in cloud rendering the Studio doesn't use, plus Node 22.19. |
| 9 | Playwright end-to-end tests for the drop page and review room | trial | M | jsdom can't test multipart uploads to R2 or real `<video>` playback; the installed `webapp-testing` skill already drives Playwright. |
| 10 | C2PA read and sign with `c2patool` | trial | M | Settle the plan's open "do our renders strip C2PA" test, and optionally sign pieces with AI fills so TikTok can label them from metadata. |

---

## 1. Other automated or agentic video studios

The 11-08 and 11-17 notes already mined OpenMontage, ViMax, video-use and IT Reelsmaker. The Studio has since built what they offer (gates as rows, per-order cost estimates, a checked EDL, a critic loop, Resolve export). The new repos since 11-17 add little.

### OpenMontage
- **URL:** https://github.com/calesthio/OpenMontage
- **What it does:** Agentic video production run by your coding agent: 11 to 12 pipelines, gates at proposal, script, scene plan, assets and publish.
- **Licence:** AGPL-3.0.
- **Maintenance:** pushed 2026-12-01; 85,766 stars (about 45k in mid-2026 per a third-party post).
- **Stage:** plan, review gates, QC.
- **What changed since 11-17:** a storyboard approval gate on its Backlot board, and it now offers 2 or 3 concepts with costs and a sample before full production. Its post-render self-review samples 4 frames for black frames and broken overlays; ours already does more. It still has no taste memory across projects.
- **Verdict:** skip. AGPL, and the Studio's G0 plan card, clarifying questions and critic already cover these patterns.
- **Effort:** n/a.

### OpenEdit (VEED)
- **URL:** https://github.com/veedstudio/open-edit
- **What it does:** An agent-driven editing pipeline installed as a skill: transcribe, compose each piece as an HTML page, render it in a browser, review frames, deliver. Re-renders only the stretch that changed.
- **Licence:** Apache-2.0.
- **Maintenance:** pushed 2026-11-24; 1,875 stars. The README says CI covers macOS only.
- **Stage:** render, captions.
- **Verdict:** skip. It does the same job as HyperFrames, which the Studio already runs, and it's less tested on Linux.
- **Effort:** n/a.

### OpenChatCut, MakeMyClip editor, vidpipe
- **URLs:** https://github.com/0xsline/OpenChatCut (AGPL-3.0, 3,500 stars, pushed 2026-12-02); https://github.com/MakeMyClip/editor (MIT, 78 stars, pushed 2026-12-06); https://github.com/htekdev/vidpipe (no licence on the repo, 237 stars, pushed 2026-11-19).
- **What they do:** timeline editors or CLIs an agent drives: silence and retake removal, captions, NLE export.
- **Verdict:** skip all three. AGPL or no licence, and the Studio already does each step with deadpan-aware rules (auto-editor-style silence cutting was rejected in September because the pauses are the joke).
- **Effort:** n/a.

### browser-use/video-use
- **URL:** https://github.com/browser-use/video-use
- **Maintenance:** MIT, 31,961 stars, last push 2026-10-08. Nothing new since the 11-17 port of its hard rules.
- **Verdict:** already covered.

**One pattern still worth borrowing:** OpenMontage and the 11-17 Higgsfield notes both run a cheap sample before paying for a batch. The Studio's Blender station does this with a preview still. The planned AI fills should do the same (one short canary take per piece before the rest). This is already in `workflow-scan.md`; it's listed here so it isn't lost.

---

## 2. Tools per station

Most stations are already built on tools the earlier research checked. Two changes are worth making, and one upgrade.

### Deepgram keyterm prompting (transcribe)
- **URL:** https://developers.deepgram.com/docs/keyterm ; price on https://deepgram.com/pricing
- **What it does:** Biases Nova-3 toward a list of terms sent as repeated `keyterm=` query parameters.
- **Licence:** commercial API (already in use).
- **Facts:** Nova-3 and Flux only; up to 500 tokens of terms a request (Deepgram suggests 20 to 50 terms); works on pre-recorded audio; $0.0013/min extra on pay as you go, on top of $0.0043/min. At about 150 minutes a month that's about $0.20.
- **Stage:** 02 transcribe. `stations/02-transcribe/deepgram.ts` sends `model`, `punctuate`, `smart_format`, `utterances`, `diarize` and `filler_words`, with no keyterms.
- **Why it matters here:** the lanes are full of invented names, products and numbers that a general model mishears. A wrong word breaks the word-id EDL, the captions and the package lints.
- **How:** build the list per lane from its canon and brand kit (names, products, series tags), cap it at about 50 terms, and record the list's hash in the transcribe recipe so a change shows in `/recipes`.
- **Verdict:** adopt. Cheap and direct.
- **Effort:** S.

### ElevenLabs Scribe v3 (transcribe, mine)
- **URL:** https://elevenlabs.io/docs/overview/capabilities/speech-to-text ; https://elevenlabs.io/pricing/api
- **What it does:** Batch speech to text with word timings, up to 32 speakers, `audio_event` tags for laughter and applause, keyterms (up to 1,000), multichannel up to 5 channels, files up to 5 GB or 15 hours.
- **Licence:** commercial API. `ELEVENLABS_API_KEY` is already set on Railway.
- **Price:** Scribe v2 batch is $0.20/h, keyterms $0.05/h extra. **Scribe v3's price wasn't on the pricing page [UNVERIFIED].**
- **What changed:** September's `clip-mining.md` listed Scribe v2 as a "later" A/B. Since then Scribe v3 shipped, and the Studio built shadow trials, so the A/B now costs one `TrialPlugin` and a few dollars.
- **Stage:** 02 transcribe; its laughter tags feed 11 mine (corpse flags and partner reactions), which could replace the "later" sherpa-onnx laughter tagger from September.
- **Verdict:** trial. Run it on 1 in 5 transcripts with a $5 cap and compare on word error against Rye's corrected captions and on whether laughter tags match.
- **Effort:** S.

### HyperFrames 0.10.x (render, package)
- **URL:** https://github.com/heygen-com/hyperframes ; npm `hyperframes`
- **What it does:** HTML to MP4 graphics, the Studio's graphics and cover engine.
- **Licence:** Apache-2.0.
- **Maintenance:** 96,337 stars, pushed 2026-12-06. npm latest is 0.10.15 (2026-12-04). The Studio pins 0.8.160.
- **Breaking changes on the way (from the release notes):** 0.9.0 (2026-11-02) removed the Plan v1 distributed transport for Lambda and Cloud Run; the Studio renders locally, so this doesn't touch it. 0.10.0 (2026-11-30) needs Node 22.19 or later; `package.json` says `>=22.18.0`, so bump the engine and the Dockerfile's Node first.
- **Stage:** 14 render, 16 package (covers).
- **Verdict:** trial. Upgrade only after pick 2's golden frames exist, so any change in how a template draws shows up as a failed test.
- **Effort:** S.

### Others checked and skipped
| Tool | URL | Licence and maintenance | Verdict and reason |
|---|---|---|---|
| PySceneDetect | https://github.com/Breakthrough/PySceneDetect | BSD-3-Clause, 5,765 stars, pushed 2026-12-05 | Skip. Phone footage is mostly single takes; ffmpeg `scdet` already covers shot changes in `analyze.ts`. Python sidecar for no gain. |
| HyperFrames `remove-background` | in the CLI above | Apache-2.0 | Skip for now. Could replace the opt-in RVM background blur on Modal, but CPU speed on the render box is unknown **[UNVERIFIED]**. Revisit if a lane asks for blur. |
| VideoDB MCP | https://mcp.videodb.io/mcp (Anthropic connector directory) | commercial | Skip. Moment search in a hosted copy of the footage; mining is built, and the consent rules argue against another copy. |

---

## 3. Learning from Rye's feedback

The September note set the plan: delta lessons (done), a small reward model after about 150 to 200 verdicts, a replay eval, GEPA only after that. The parts that aren't built are the replay eval and the reward model. Nothing found this round beats doing those two in our own code.

### An offline replay eval
- **What it is:** a script that takes the last N decided gates for a stage (inputs from R2 checkpoints, Rye's verdict from `gates`), re-runs a candidate prompt or lesson set on them under a hard cap, and reports agreement with Rye (accuracy and a confusion table) beside the current recipe.
- **Why now:** shadow trials compare on new jobs and need Rye's blind pick every time. A replay screens candidates against verdicts he has already given, so only the promising ones reach a live trial and his compare cards. `/stats` already measures the live guess rate, so the replay can report on the same scale.
- **Tools considered:** promptfoo (https://github.com/promptfoo/promptfoo, MIT, 28,045 stars, pushed 2026-12-06) has custom TypeScript providers and a viewer. **Skip it:** it adds a second config format and calls models outside `runAgent`, the ledger and the trial caps. A `scripts/replay.ts` that goes through `runAgent` keeps the budget rules in one place.
- **Stage:** 05 review (lessons), 11 mine (judge), 12 direct, 15 qc (critic).
- **Verdict:** adopt.
- **Effort:** M.

### An approval predictor that decides what to ask
- **What it is:** September's 2.4 reward model (L2 logistic regression on rubric subscores, timing features and a few embedding components, trained on approve and kill), used for one more thing: picking what to ask Rye.
  - Sort review cards so the ones the model is least sure about come first.
  - Ask a clarifying question or send a compare card only when the predicted approval sits near 0.5, and skip asking when it's confident.
  - Prefer pairwise picks (A or B) to scores. Recent work on LLM preference elicitation picks pairwise questions by expected information and reports needing several times fewer questions: OPEN (https://arxiv.org/abs/2403.05534) and Pep (https://arxiv.org/abs/2602.15012, Feb 2026). Neither is about creative taste, so expect smaller gains on taste.
- **Tools:** write the regression in TypeScript (about 40 lines). `ml-logistic-regression` (npm 2.0.0) hasn't changed since 2022 (repo pushed 2022-03-03), so it isn't worth a dependency. Embeddings can use the `gemini-embedding-2` route that `shared/providers/routes.ts` already has for library search, at about $0.15 per million tokens.
- **Gate:** start once a lane has about 150 decided first-pass gates; `/stats` shows the count.
- **Verdict:** trial.
- **Effort:** M.

### Ax (TypeScript GEPA)
- **URL:** https://github.com/ax-llm/ax
- **Licence and maintenance:** Apache-2.0, 3,001 stars, pushed 2026-12-05. Has an Anthropic profile and `AxGEPA` with `maxMetricCalls`.
- **What changed:** it's actively maintained, which September couldn't say for sure.
- **Verdict:** skip for now, as September said. It needs the replay eval as its metric, and it calls Claude outside the ledger. Revisit after the replay has run for a month.
- **Effort:** M when it's time.

---

## 4. Claude Code skills, plugins and MCP servers

The production rule from 11-08 holds: hosted MCPs need browser sign-in, so the bot calls REST APIs with keys, and MCPs stay in interactive sessions. Nothing here changes that.

| Name | URL | What it does | Licence, maintenance | Stage | Verdict and reason | Effort |
|---|---|---|---|---|---|---|
| DaVinci Resolve community MCP | https://github.com/samuelgursky/davinci-resolve-mcp | MCP server over Resolve Studio's scripting API | MIT, 4,611 stars, pushed 2026-12-06 | 18 Resolve room | Skip. `resolve-room/CLAUDE.md` already uses Resolve Studio's native MCP (File > Setup AI Assistants), and Resolve 21.1 needs Studio for scripting either way. | n/a |
| blender-mcp | https://github.com/ahujasid/blender-mcp | Lets an LLM drive Blender by running Python inside it | GPL-3.0, 37,463 stars, pushed 2026-12-04 | 19 Blender | Skip for the station: it runs model-written code, which the Blender station forbids. At most a laptop aid when designing new kit elements by hand. | n/a |
| Kinocut (formerly mcp-video) | https://github.com/KyaniteLabs/mcp-video | ffmpeg and HyperFrames editing tools as an MCP server, with guardrails | Apache-2.0, 297 stars, v2.2.0 on 2026-11-25 | none | Skip. The Studio's ffmpeg code carries version rules (`ffmpeg.ts` notes, 5.1 compatibility) a generic MCP won't follow. | n/a |
| Remotion plugin (Anthropic directory) | listed as "Remotion" in the Anthropic plugin directory; source https://github.com/remotion-dev/skills | 12 Remotion skills | repo pushed 2026-12-02, 8,849 stars; no licence file found by the API **[UNVERIFIED]** | render | Skip. Remotion is the backup compositor; HyperFrames is primary (10-15 research). | n/a |
| ffmpeg-llm plugin (Anthropic directory) | community plugin, v0.1.0 | Generates ffmpeg commands from plain language | community, no repo stats | render | Skip. Same reason as Kinocut. | n/a |
| vidIQ MCP | https://vidiq.com/mcp/ ; server `https://mcp.vidiq.com/mcp` | Read-only YouTube, Instagram and TikTok research: outliers, trends, keywords | commercial; vidIQ's pages say every plan includes it, one page says only the top plan **[UNVERIFIED]**; credits per call | 08 analytics, shoot sheet | Optional for Rye's own Claude chat when planning shoots. Not for the bot. Low priority. | S |
| TubeAlfred YouTube (Anthropic directory) | listed in the Anthropic plugin directory | 15 read-only YouTube skills over a hosted API | community | 08 analytics | Skip. Overlaps vidIQ and the Studio's own YouTube read. | n/a |

---

## 5. End-to-end testing for the media pipeline

This is the biggest gap. The suite is strong on logic and on "did ffmpeg produce a valid file with the right timings", but it can't tell when a render, a template or a cover starts looking different.

### `hyperframes check` on every lane template (pick 1)
- **Where:** already in `node_modules/hyperframes` 0.8.160 (`dist/check-*.js`). Its own description: "Run lint, runtime, layout, motion, and WCAG contrast verification in one browser session."
- **Useful flags (from the installed source):** `--json`, `--samples` (default 9), `--at`, `--strict` (fail on warnings), `--no-browser-gpu` for deterministic SwiftShader capture, a pixel overflow tolerance (default 2), `--snapshots` to save the contrast PNGs.
- **How:** an integration test that builds each template in `stations/14-render/graphics/templates/` and each cover template with sample brand values, long and short titles, and runs `check --json --strict --no-browser-gpu`. Text spilling out of a safe zone or low contrast on a lane color then fails the Docker verify stage, like a broken render does today.
- **Licence:** Apache-2.0. **Cost:** CPU seconds per template.
- **Verdict:** adopt.
- **Effort:** S.

### Golden-frame regression tests (pick 2)
- **What:** keep a few known-good frames and compare new output against them with a tolerance band.
  - **Full renders:** render one fixed EDL from the fixture kit, grab frames at set times, compare with ffmpeg's built-in `ssim` filter (`-lavfi ssim` prints an All score). The `ssim` and `psnr` filters are in every ffmpeg build, including bookworm's 5.1, so this respects the house rule.
  - **Templates and covers:** `hyperframes snapshot` (in the installed CLI) at fixed times, compared the same way. ffmpeg's `ssim` reads PNGs too, so there's no new dependency.
  - **Optional:** `pixelmatch` (https://github.com/mapbox/pixelmatch, ISC, 7,044 stars, npm 8.0.0 on 2026-10-06) writes a diff image on failure, which makes a failed test quick to read. Decode PNGs to raw RGBA with ffmpeg to avoid a PNG library.
- **Rules from people who run these gates:** use a tolerance band (x264 output isn't bit-exact across thread counts); keep goldens in R2 or Git LFS, never fetched from a public URL at test time; pin and re-baseline when ffmpeg, Chrome or the template changes (https://www.forasoft.com/learn/video-quality/articles-vqm/regression-testing-golden-references).
- **VMAF considered and skipped:** Netflix's VMAF (https://github.com/Netflix/vmaf, BSD-2-Clause-Patent, 5,675 stars, pushed 2026-12-01) measures encode fidelity against a reference. Debian trixie's ffmpeg doesn't link libvmaf (`libavfilter10` 7.1.6 has no libvmaf dependency on packages.debian.org), so it would need its own binary, and SSIM catches the regressions that matter here (wrong crop, missing caption, shifted grade). `ffmpeg-quality-metrics` (https://github.com/slhck/ffmpeg-quality-metrics, MIT, 568 stars) is a Python wrapper over the same filters: skip.
- **Verdict:** adopt.
- **Effort:** M.

### A fixture footage kit (pick 5)
- **What:** 4 to 6 short clips that look like real drops, with Rye's consent, kept in R2 under a `fixtures/` prefix and pulled by the integration tests with a hash check (skipped when absent, required in the verify stage like `DU_REQUIRE_MEDIA_TOOLS`).
  - iPhone HDR (HLG) vertical, 10 s, one speaker;
  - SDR landscape, 10 s;
  - two speakers trading lines (diarization and the speaker-follow reframe);
  - a noisy or echoey room (voice routing);
  - a variable-frame-rate clip (the CFR conversion).
- **Public-domain extras for face and reframe tests:** Xiph's Derf collection (https://media.xiph.org/video/derf/) marks FourPeople, Johnny and vidyo1 as public domain. They're 720p landscape video calls with no audio. Check each clip's copyright file before committing it.
- **Why:** lavfi test sources never exercise HDR tone mapping, YuNet on real faces, or the voice scores on real rooms.
- **Verdict:** adopt.
- **Effort:** S (plus a shoot for Rye; `/guide` already covers how).

### Playwright end-to-end for the drop page and review room (pick 9)
- **URL:** https://github.com/microsoft/playwright (Apache-2.0, 101,913 stars, pushed 2026-12-05). The installed `webapp-testing` skill already drives it.
- **What it would cover:** a phone-size drop with Uppy multipart to a fake S3 endpoint, the brief, and the order showing up; the review room's swipe feed, Approve and Redo buttons, and real `<video>` playback with `requestVideoFrameCallback`. jsdom fakes all of this today.
- **Verdict:** trial. Start with one drop-to-plan-card test and one review test.
- **Effort:** M.

### C2PA read and sign (pick 10)
- **URL:** https://github.com/contentauth/c2patool (Apache-2.0, 178 stars, pushed 2026-12-04). Node bindings: npm `@contentauth/c2pa-node` 0.12.3 (2026-12-02); the old `c2pa-node` and `c2pa-node-v2` repos are archived.
- **What:** reads and writes Content Credentials manifests.
- **Why:** the film-studio plan (`docs/plans/2026-11-08-film-studio.md`) lists "do our renders strip C2PA" as an untested Phase 1 item; nothing in `stations/` handles C2PA yet. A test that reads a provider's fill before and after the render settles it. Signing pieces that carry AI fills would let TikTok label them from metadata: TikTok has read Content Credentials since May 2024 and says it has labeled over 3 billion items with them and its other tools. YouTube and Instagram handling is inconsistent across sources **[UNVERIFIED]**.
- **Caution:** the AI label is already computed and set by hand on every upload (`aiLabelFor` in `stations/16-package/station.ts`), so this is a second safeguard. Signing needs a certificate, which is a Rye task.
- **Verdict:** trial (the read test first; signing later).
- **Effort:** M.

---

## Already covered

These are done well enough today, or were settled in earlier research, so no change is needed.

| Area | What the Studio has | Settled in |
|---|---|---|
| Job graph and orchestration | Own MySQL leased queue, `jobs` table, `registerStep` flow, gates as rows | `2026-11-17/infrastructure.md` |
| Asking for direction | Up to 3 multiple-choice questions on a thin brief, G0 plan card, `/decide` buttons, blind compare cards | built (WP 1.2, 0.8) |
| Transcription and speakers | Deepgram Nova-3 with diarization and filler words; whisper.cpp fallback | `2026-09-28/clip-mining.md` (keyterms and Scribe are the only additions above) |
| Shot and scene signals | ffmpeg `scdet`, `silencedetect`, `ebur128`, `signalstats` | `2026-09-28/clip-mining.md` |
| Moment finding | Chunked mining, blind judge on the lane rubric, select | built (WP 1.4); QVHighlights models rejected in September |
| Auto-reframe | YuNet faces through onnxruntime-node, diarization, damped-spring virtual camera | `2026-09-28/editing-studio-quality.md`; AutoFlip and ClipsAI rejected |
| Captions and kinetic text | libass with per-word events, HyperFrames graphics layer | `2026-10-15/*` |
| Audio cleanup and loudness | DeepFilterNet3 capped, Auphonic and Voice Isolator routing, Resemble Enhance on Modal for rescue, two-pass loudnorm | `2026-11-17/enhance.md` |
| Color | ffmpeg base grade, color-matcher shot match | `2026-11-17/enhance.md` |
| B-roll and stock | Pexels, Pixabay, the library with Gemini embeddings | `2026-11-08/assets-broll.md` |
| Generative video and image | fal, Replicate, Gemini provider routes; fal docs MCP for model lookups in interactive sessions | `2026-11-08/video-models.md`, `agentic-filmmaking.md` |
| Music | Suno beds by hand, Eleven Music fallback switch | Rye, 2026-11-22 |
| Thumbnails and covers | Three scored cover moments, lane templates, A/B/C long-form thumbnails | built (WP 1.6b); YouTube Test & Compare in `learning-loop.md` |
| Technical QC | black, freeze, silence, loudness, true peak, flicker, cut rate, face luma, A/V offset | built (WP 1.8) |
| Vision critic | 7-dimension 0/1/2 rubric with timestamps and one bounded fix | built (WP 1.8), from `workflow-scan.md` |
| Lessons | Delta updates with helpful and harmful counts | `2026-09-28/learning-loop.md` (ACE) |
| Variant A/B on Rye's side | Shadow trials with blind compare cards | built (WP 0.8) |
| Resolve finishing | FCPXML and OTIO bundles; Resolve Studio's native MCP on the laptop | built; `2026-11-17/build-vs-adopt.md` |
| Blender inserts | Fixed kit vocabulary, schema check, Modal GPUs with no network | built |
| Posting | Hand posting now; Upload-Post or Zernio later | `2026-11-17/distribution.md` |
| Observability | Sentry, the spend ledger, `/costs` | `2026-11-17/infrastructure.md` |
| Claude Code skills for Rye's sessions | video-use, IT Reelsmaker, ElevenLabs, fal, HyperFrames skills | `2026-11-17/build-vs-adopt.md` |

---

## Couldn't verify

- Scribe v3's batch price (only v2's $0.20/h is on the pricing page).
- Whether vidIQ's MCP needs a paid plan (vidIQ's own pages disagree).
- YouTube's and Instagram's current use of C2PA for labels (secondary sources disagree).
- The remotion-dev/skills licence (the GitHub API found no licence file).
- HyperFrames `remove-background` speed on CPU.
- Exact flags of `hyperframes snapshot` in 0.8.160 (the official CLI page's description was cut off; run `npx hyperframes help snapshot` in the repo before writing the test).
