# Best-in-class short-form editing in 2026, and how to get it with open tools

Track: editing craft and market. Research date: 2026-10-14. Show: The Most Divine Union (deadpan satire. The couple claims 11,111 lifetimes together and sells absurd spiritual services with total calm. They never wink. The brand must look like a real, expensive guru brand).

How to read the evidence grades used below:
- **A**: a controlled experiment, or the platform's own official documentation.
- **B**: a platform-commissioned or ad-industry study, or a large observational dataset. Directional, often from ads rather than organic posts.
- **C**: a vendor or creator anecdote, or a self-report survey.
- **D**: marketing claims with no method behind them.

All prices and features were checked on or near 2026-10-14. Items marked "secondary" come from third-party pages, and the official page could not be confirmed.

---

## 0. Executive summary

1. **The AI clip editors have converged on the same toolkit.** Every one of them ships the same commodity stack: highlight detection, 9:16 reframing, animated captions, B-roll, zooms, sound effects, music, silence removal, a "virality score", translation and dubbing, and scheduling.
   - The 2026 differentiators are different: agent and MCP interfaces (including OpusClip and Descript connectors for Claude), "full-context" clip models (Vizard Model v2), and cheap per-minute APIs (VEED Subtitles at about $0.10/min on fal.ai; Mirage captions at $0.15/min).
   - None of these tools has an editing grammar that fits a deadpan guru brand. Their default templates ("Hormozi 2", emoji, word pop, whooshes) are the exact look that would give the joke away.
2. **Little hard evidence exists, and it points away from "more, faster".**
   - A 2026 controlled experiment (Dost and Huang, N=242) found that seamless jump cuts at a median pace raise liking.
   - The same study found that high cut rates *reduce* sustained watching.
   - A 2024 JMR paper (Stuppy et al.) found that **slow motion raises likes and views and brand liking** through processing fluency.
   - A 2026 study of about 10,000 brand TikToks found that **trending sounds are negatively associated with likes and saves**, while original spoken audio is positively associated with shares.
   - The case for captions rests on a Facebook internal study (+12% view time, reported secondhand) and on TikTok ad research. No rigorous test shows that animated captions beat static ones, that auto zooms help, or that progress bars help.
3. **The best-in-class version for this show is "invisible-premium" editing.**
   - Clip boundaries that respect the story beats, with reaction holds kept intact.
   - A calm hook in the first 1–2 seconds.
   - Editorial subtitles that never reveal the punchline early.
   - Restrained pacing and reframing that favors the reaction shot.
   - A grade, typography and lower-third system that is indistinguishable from a real luxury wellness brand.
   - Slow-motion ritual B-roll, and a mix where dialogue comes first.
   - Variants (hook × length × format × language) rendered from one edit decision list (EDL), tested with Instagram Trial Reels.
4. **Assets can be covered for $0–20 a month.**
   - Free sources: Pexels, Pixabay and Coverr for non-identifiable B-roll; a CC0 sound-effects kit curated once from Freesound and the Sonniss GDC bundles; public-domain classical recordings.
   - Self-generated music: ACE-Step 1.5 (MIT) or Stable Audio 3 Small (free under $1M revenue).
   - Paid only when needed, with Gemini API pay-as-you-go:
     - Lyria 3.5 music at $0.08 per song.
     - Veo 3.1 Lite video at $0.05–0.08 per second.
     - Gemini 3.1 Flash Image at about $0.045–0.067 per image.
   - Or ElevenLabs Starter at $6/mo, with commercial rights for music and sound effects.
5. **The QA loop that works:**
   1. The story brain writes an EDL.
   2. A deterministic lint checks it with code, not a model.
   3. Stills and a contact sheet are rendered.
   4. A vision-model critique runs against a brand rubric, using a different persona or model from the generator.
   5. Targeted repairs are made, capped at 2 rounds.
   6. A proxy render goes through ffmpeg checks.
   7. The final render goes to Rye's Telegram review, and their decisions become training exemplars.
   - The 2025–26 research shows that VLM critics are good at spatial and brand judgments. They are bad at timing and synchronization: in SciTalk, model scores rose while human-rated sync fell. Comedy timing must therefore be checked by code and by Rye, not by the VLM.

---

## 1. Market scan: what the top AI clip editors ship (October 2026)

| Tool | What it ships (2026) | API / automation | Price (budget fit ≤ $20) | Notes |
|---|---|---|---|---|
| **OpusClip** | ClipAnything (prompted clipping), ReframeAnything (object tracking), captions, AI B-roll (stock + AI image + AI video on Pro), virality score (Hook/Flow/Value/Trend grades), brand templates, AI voice-over, dubbing (Pro), scheduler, Agent Opus (prompt-to-video agent with researcher/script/storyboard/motion/voice/editor roles, secondary). | REST API (Pro/Max/Business): 1 credit = 1 min; 10-credit minimum per project; 30 req/min; 4 concurrent projects; 15 h/month cap. MCP server and **Claude connector (29 tools; publishing needs an approval link)**. | Free $0; Starter $15 (no API); **Pro $29** (API, MCP, AI video B-roll, dubbing). Over budget for API use. | The virality score is evidence grade C. In one creator's 50-clip, 3-month test, clips scoring above 75 outperformed those below 50 by about 2.3× in views. No controlled study exists. |
| **Submagic** | Captions (it claims 123 languages and 99% accuracy), Magic Clips, auto-zoom, B-roll (free or Storyblocks), sound effects, background music, transitions, silence and bad-take removal, AI eye contact, translation, avatars, scheduling. | API (`x-api-key`; `templateName` such as "Hormozi 2"); API minute packs from $57/mo (250 min, $0.23/min) to $0.10/min at volume; Magic Clips through the API uses Magic Clips credits; MCP server. | Starter $19/mo ($12 annually), Pro $39 ($23 annually), Business $69 ($41 annually). | Its "+40% average views increase" claim is evidence grade D. The templates sit at the high-energy, creator-hype end. |
| **Captions (Mirage)** | AI Edit (style presets that handle cuts, pacing, captions, B-roll, music), chat editing, eye contact correction, AI Lipdub and Translate, 100+ caption templates, Mirage avatars. | **Mirage API**: captions **$0.15/min**; Mirage Video 1 (image + audio → video) $0.175/s. | Max $24.99/mo (500 credits). The API pay-as-you-go option fits the budget. | The company reportedly passed 20M users (March 2026, secondary). |
| **Descript** | Underlord agent (reportedly has persistent memory and newer Claude/Gemini models, secondary), Create Clips, Eye Contact, Studio Sound, filler-word removal, translation (captions and dubbing). | **API (beta, 2026)**: import, project creation, Underlord actions (Studio Sound, captions, translation). Export and publish endpoints are only partly available. MCP connector. | Hobbyist $16/mo annually ($24 monthly); Creator $24/$35. | A good human-in-the-loop editor. Weak as a headless renderer today. |
| **CapCut (and Pippit)** | The richest consumer template and effects library. Pippit "Agent Mode" plus a Short Drama Agent (Seedance 2.0, secondary). | **No official public editing or automation API was found.** Unofficial draft-file tools (CapCutAPI, pyCapCut, capcut-mate, capcut-cli) reverse-engineer `draft_content.json`. They are fragile, carry account and terms-of-service risk, and some depend on GPL/AGPL code. | Free/Pro. | US operations moved to the TikTok USDS joint venture from Jan 22, 2026 (secondary). The terms of service grant a broad license over user content (critics' reading of the April 2026 ToS). The Materials License splits assets into personal-use and commercial-use groups. **Do not build on it.** |
| **VEED** | Magic Cut (removes fillers and pauses, and can also "trim a meaningful pause"), eye contact correction, AI clips, Clean Audio, dubbing, avatars. | **Subtitles API (May 2026) through fal.ai**: from about $0.10/min, ×2 for Dynamic presets, ×2 above 1080p; 7 Dynamic and 21 Basic presets; can accept your own SRT. Lip Sync API at $0.08/s. MCP server (April 2026). | App plans roughly $9–29 (prices conflict between sources). | Cheapest hosted caption burn-in if needed. Building captions ourselves is still better for deadpan control. |
| **Vizard** | Model v2 "full-context clips" (complete setup → payoff; it claims about 13 clips per hour of video), prompt search ("Spark"), viral scoring, active-speaker reframing, scheduling. | API with `clipModel` (`clip_v2` billed at 1.25× v1). Rate limits by plan (Free 1/min and 10/h; Creator 3/min and 20/h; Business 10/min and 60/h). | Free plan: 60 credits/month, 720p, watermark. Paid plans reportedly about $14.5–19.5/mo annually (secondary). | The move to v2 confirms the market lesson: clip selection should optimise for whole ideas, not for viral sentences. |
| **Riverside Magic Clips** | Clips from the "Made For You" tab: transcript-driven, vertical reframe, captions, branding, planner. Co-Creator AI drafts copy and assets. | No public clip API was found. | Magic Clips is on the free plan (720p, watermark). Pro $29 ($24 annually); Grow $39 ($34). | Main value to this pipeline: **separate per-speaker tracks**. These give speaker diarization and active-speaker data for free. |
| **HeyGen** | Video translation in 175+ languages (lip sync, voice clone), Video Agent, avatars; open-sourced **HyperFrames** (Apache-2.0, April 2026, HTML→MP4 for agents). | API wallet (no free API credits since February 2026, secondary). Help-center translation rates: **$1/min audio-only, $2/min lip-sync (Speed), $4/min (Precision)**. The figures conflict between pages, so check before budgeting. | Creator $29 ($24 annually). The API is pay-as-you-go. | Lip-sync dubbing of deadpan performers is risky (uncanny, and auto-labelled). |

**Market trend lines for 2026:**
- **Agents and MCP everywhere.** OpusClip has a Claude connector, Descript has an MCP connector and an API, Submagic and VEED have MCP servers, and OpusClip has Agent Opus.
- **"Full-context" clipping.** Vizard v2 optimises for whole ideas.
- **Commodity per-minute APIs.** Captions run $0.10–0.15/min and lip sync about $0.08/s.
- **Platform-native free localization.** Meta AI translations and YouTube auto-dubbing.
- **Raw-looking content with invisible polish.** The "raw-premium" trend: audiences tired of over-edited and AI-looking posts, while clean audio and legible captions still win. Sources are vendor blogs, evidence grade C.

---

## 2. Which features measurably help? Evidence versus marketing

| Feature | Best evidence | Grade | What it means for this show |
|---|---|---|---|
| **Captions (any)** | Facebook internal study: about **+12% average view time** with captions (secondhand via 3Play). Verizon Media/Publicis 2019 survey (N=5,616): 69% watch with sound off in public; 80% say they are more likely to finish a video when captions exist (self-report). TikTok Creative Center (ads): captions gave **+58% recall and +31% likeability**; 5–10 words per second on screen gave a 2.1× awareness lift (VidMob × TikTok 2020). | B/C | Build, but restrained. Captions are table stakes. |
| **Animated word-by-word vs static captions** | No published controlled test. The vendor figures (+5–28%) are confounded by size, placement and motion. | D | Do not copy word-pop. Time-sync matters more than animation. |
| **Captions spoiling punchlines** | Comedians and viewers report that subtitles reveal punchlines early (anecdotal). A comedian with hearing loss suggested delaying captions by 2–3 seconds. | C | **Critical for comedy.** Never show a punchline word before it is spoken (rule in §4). |
| **Hook in the first 1–2 s** | TikTok Marketing Science (ads): about 50% of ad impact comes in the first 2 s, and the first 6 s carry about 90% of cumulative recall. TikTok Creative Center: a title at the start gave +48% brand recall (ads). YouTube Shorts distribution keys on "viewed vs swiped away" (YouTube publishes no threshold). | B | Build. A calm cold open plus an elegant title card works as the hook. |
| **Jump-cut style and pace** | **Dost and Huang 2026 (Marketing Trends Congress), between-subjects experiment, N=242.** In 50 high-performing talking-head TikToks, the median cut rate was **0.33 cuts/s** (range 0.13–0.82; 16th, 50th and 84th percentiles 0.19, 0.33 and 0.52). Seamless cuts (pauses removed, continuity kept) at medium or high frequency **raised liking** (+0.83 and +0.84 on a 7-point scale versus unedited). Overlapping cuts at low or medium frequency raised sustained engagement (+1.40 and +1.60). **The high cut rate erased that gain.** The authors' takeaway was "avoid chasing speed for its own sake". | A (small sample, self-report outcome) | Build "seamless tightening" for setups. Keep the overall cut rate at or below the median. **Never cut inside a beat or a reaction hold.** |
| **Slow motion** | **Stuppy, Landwehr and McGraw 2024, JMR (field data plus 6 experiments).** Slow motion raised short-video virality (likes, votes, views), brand liking, choice and willingness to pay, through processing fluency. The effect was strongest for pleasant footage with complex motion. Fast motion helped only when viewers wanted excitement. | A | Build: slow-motion "ritual" B-roll (smoke, water, linen, hands, candle flame) for hook visuals and transitions. Research-backed and on-brand. |
| **Close-ups / face framing** | Film studies (Bálint and colleagues): close-ups and face depiction raise affective empathy, and shot-scale consistency matters. The effects are subtle, and the theory-of-mind effect appeared for sad faces but **not for neutral faces**. TikTok/VidMob (ads): "close-up talking heads drive attention". | A/B (modest) | Close-ups help as reaction shots. A deadpan neutral face does not get automatic help from a punch-in. |
| **Audio: original vs trending** | **arXiv 2606.16053 (June 2026, about 10,000 Estonian brand TikToks, mixed models).** Trending sound was associated with fewer likes (−0.38) and saves (−0.55). Original spoken audio was associated with more shares (+0.45). Humorous tone and person-focused content were positive for likes. TikTok/VidMob: original audio gave +52% awareness versus registered tracks. TikTok/MediaScience: unrecognisable custom music gave +34% brand recognition and +78% aided recall versus recognisable songs (recognisable songs did score +44% on likeability). Kantar for TikTok: 88% of users call sound "essential". Hotspex: sound-off ads are 15% more likely to be skipped. | B | Build a dialogue-first mix. Use original or AI-generated ambient beds. **Skip trending tracks**, which also carry rights risk. |
| **Text overlays and calls to action** | arXiv 2606.16053: response-soliciting codas and text overlays were tied to comments. "Engagement bait" was the strongest predictor of comments (+1.00). | B | Use an in-world call to action as the "button" (earnest brand copy). |
| **Instagram "sends per reach"** | Mosseri reportedly named watch time, likes per reach and sends per reach as the top signals (January 2025). Secondary reports only; the "3–5×" weighting is unverified. | C | Comedy spreads through DMs. Optimise for shareable buttons and loops. |
| **B-roll insertion** | No controlled evidence for talking-head comedy. TikTok ad data: "seamless transitions +14% view time" (B). | C | Use sparingly, as brand texture, not as illustration of every noun. |
| **Auto zoom / punch-ins** | **No published test.** Vendors only. The Dost and Huang result suggests disruption helps attention only at low frequency. | D | **Avoid rhythmic auto-zooms.** Allow one motivated slow push-in per scene. |
| **Sound effects (whooshes, booms)** | DOAC trailers use booms to hide cuts (practitioner breakdown). No outcome data. | C/D | Avoid cartoon SFX. Use sincere "spiritual" SFX at most once per clip. |
| **Progress bars** | No short-video test. The nearest evidence is the web-survey meta-analysis (Villar, Callegaro and Yang 2013, 32 experiments): constant progress bars did not reduce drop-off, and **slow-to-fast bars increased drop-off**. "Fake" bars sold by video vendors are deceptive. | A (adjacent domain) | **Skip.** They also cheapen the luxury look. |
| **Eye-contact correction** | No outcome evidence. Reviewers report unnatural results at extreme angles. | D | **Skip.** The couple talk to each other or to an interviewer, and the artifacts are uncanny. |
| **Filler and silence removal** | Seamless tightening raised liking (Dost and Huang). A VEED reviewer warned that auto-cut "may trim a meaningful pause". | A/C | Remove "um", false starts and dead air in *setups only*. Protect the beats. |
| **Virality score** | One anecdote: a 2.3× gap (50 clips). Vizard and OpusClip scores are opaque, and OpusClip's "Trend" component cannot be checked. | C | Replace with a scorer learned from Rye's reviews plus post analytics. |
| **Length** | Shorts allow up to 3 min since October 2024. No official ideal length. Shorts views counted every start or replay from March 2025, and "engaged views" are the better metric (secondary). | C | Produce 15–25 s, 30–45 s and 60–90 s versions, with length following the bit. |
| **Pause before the punchline (folk theory)** | Attardo and Pickering 2011 (20 joke performances): **no evidence that punchlines follow pauses.** Punchlines come at a lower pitch and a slower rate (Pickering et al.). One newer stand-up corpus (828 performances, secondary) reports longer pauses before high-surprise punchlines. | A (lab) / C | Do not hard-code a "pause before punch". Protect the hold *after* the line and the partner's reaction. Learn the hold lengths from Rye's reviews. |

---

## 3. Deadpan fit: build, use with restraint, avoid

**Build (ranked):**
1. **Story-complete, beat-aware clip boundaries.** Setup → line → reaction hold → button, plus optional tags. Cut points snap to word boundaries and silences, and never land inside a protected span.
2. **A calm hook system.** Open on the most absurd line delivered with total calm, or on a serene title card that states the "service" (and its price). Make 2–3 hook variants per clip.
3. **Editorial subtitles.** Phrase-level, one line, no spoilers, legible, inside the safe zone. Netflix limits: ≤ 42 characters per line, ≤ 20 characters per second (adult).
4. **Pacing control.** Seamless tightening of setups. Total cut rate at or below about 0.33/s. Reaction holds and "button" beats protected.
5. **Reaction-aware 9:16 reframing.** Use a stacked two-shot when the listener's non-reaction is the joke. Cut to the listener at the punchline. Riverside per-speaker tracks provide the speaker map; iPhone sources use face tracking plus audio energy.
6. **Brand-grade finishing kit.** Grade, grain, typography, lower thirds, title cards, end card (spec in §4). **The look is the joke.**
7. **Slow-motion "ritual" B-roll inserts.** Non-identifiable subjects only (stock terms), or AI-generated "product shots" of the absurd offerings, labelled when realistic.
8. **Audio finishing.** Dialogue first; loudness normalisation (about −14 LUFS integrated, ≤ −1 dBTP is a common social target); room tone to bridge cuts; an ambient bed about 18–24 dB under dialogue (a craft heuristic, to be tuned with Rye) that never "mickey-mouses" (musically mirrors) the jokes.
9. **An in-world button and call to action**, plus loopable endings (for sends and rewatches).
10. **Variant engine plus testing** (§6).
11. **A scorer learned from Rye's reviews** (replaces the virality score).

**Use with restraint:**
- One slow push-in (100→106–108% over 3–5 s) on a reaction or on the most absurd line. This is documentary grammar.
- At most one hard punch-in per clip, used as the comedic beat itself (reality-TV grammar). Test it as a variant.
- One sincere singing-bowl or chime at a button. This is the closest the brand gets to a wink, so A/B it.
- Translated captions are fine. Dubbing only through free platform tools, and only after captions prove there is demand.

**Avoid (these would wreck the deadpan):**
- Frantic auto-zooms, emoji, colour word-pop captions ("Hormozi" style), cartoon SFX (whoosh, boing, record scratch), meme cutaways, trending music, glitch or whip transitions.
- Progress bars, eye-contact correction, aggressive silence removal (kills the beat).
- AI avatars or lip-dub of the performers.
- Generic virality scores as the gatekeeper.
- Stock footage of identifiable people placed next to the satirical offers. Pexels and Pixabay terms prohibit implying endorsement or showing people in a bad light.

---

## 4. The "premium guru" visual language for 2026, as a spec

**Principle: fidelity is the joke.**
- *Documentary Now!* reproduces the original films' style, even "using the exact same camera lenses as the original film" (Thin Blue Line parody, NPR).
- Bo Burnham's "White Woman's Instagram" works by replicating the Instagram aesthetic exactly, square frame included.
- Aesop's identity "declines to persuade": its labels read "more like a prescription than a promise".
- That is exactly the deadpan stance: the brand states and never sells hard.

**Real reference points to describe and borrow from:**
- **Aesop**:
  - Rational grotesque UI type (Suisse Int'l) plus a humanist wordmark (Optima family; sources disagree on the exact face).
  - Restraint: the typography does not perform.
- **goop**:
  - Lowercase wordmark.
  - Warm neutrals. Unofficial palette interpretation: greige #B8AE9E, warm beige #D6C8B4, cream #EFEAE0, soft black #201E1A, ink #2A2620.
- **MasterClass**:
  - Cinematic lighting and dressed backgrounds, described as "more like watching a documentary than taking a course".
- **A Sadhguru clips channel (BEwithSADHGURU; possibly not an official Isha channel)**:
  - Its editor job listing asks for B-roll cut "so the cuts are unnoticeable" and checked English subtitles. That is invisible editing, not flash.
- **Quiet-luxury creator briefs**:
  - Minimal text overlays and no direct calls to action.
  - "Every pause and every lingering shot is engineered to look incidental."
  - Slower pacing and muted grading.

**Typography**
- Display: a humanist or high-contrast serif. Free options under the Open Font License: Cormorant Garamond, EB Garamond, Fraunces, Playfair Display; Instrument Serif is display-only because it is condensed.
- Captions and UI: a quiet sans (Inter, Manrope) or a text serif at a large size.
- Lower-third titles: small caps with +8–15% letter spacing. No heavy strokes, outlines or drop shadows beyond a soft 20–30% shadow for legibility.
- Emphasis: use *italics* (editorial convention), never colour pops.

**Colour and grade**
- Warm neutrals (linen, sand, greige, ink) with one muted accent (antique gold or sage).
- Avoid pure #FFF and #000, and saturated primaries.
- Grade: warm, gently lowered contrast, soft highlight roll-off, slightly lifted blacks, light film grain and a subtle vignette. Skin stays natural.
- All of this is achievable with ffmpeg filters: `curves`, `colorbalance`, `eq`, `noise`, `vignette`, or `lut3d` with a house LUT.

**Framing and motion**
- Locked-off, symmetrical frames with generous negative space. A centred two-shot is the default.
- Close-ups are reserved for reactions.
- Motion is slow push-ins and slow dissolves or fades through cream.
- No whip pans, shakes or glitches.

**Pacing**
- Unhurried. Shots are held. The cut rate stays at or below the talking-head median.
- After a line, the beat is held, and the partner's non-reaction is the payoff.

**Captions (deadpan spec)**
- Sentence case, cream or white on a soft shadow, one line ≤ 32–42 characters, ≤ 20 characters per second.
- Placed in the lower-middle, inside the combined safe zone (below).
- Timing comes from word timestamps. A **punchline phrase appears at the onset of its first word, never earlier**. Split captions so the punch word starts a new caption.
- No emoji, no karaoke highlight.

**Lower thirds**
- Name in the serif, title in spaced small caps, hairline rule. Fade in over 10–12 frames, hold about 3 s, fade out.
- Example: "AURELIA & THANE: Twin Flames, est. 11,111 lifetimes ago".

**Title and chapter cards**
- Full-frame cream with a centred serif, for example "I. The Unburdening".
- 1.5–2.5 s, with fades through cream.
- Doubles as the hook card ("Ancestral Debt Release, $1,111").

**Music bed**
- Ambient pad, solo piano, sparse strings, singing-bowl drone.
- Public-domain repertoire is on-brand (Satie's Gymnopédies, Debussy) when the *recording* is also public domain (Musopen or Wikimedia Commons; check each recording).
- The bed rises only on title cards and end cards.

**Sound effects**
- Singing bowl, soft chime, wind, water, birdsong. Played sincerely and sparingly.

**B-roll**
- Slow motion: incense smoke, poured tea, water, linen in a breeze, candle flame, hands, golden-hour landscapes.
- No identifiable strangers.

**End card**
- Wordmark plus earnest copy, for example: "Lifetimes 11,112–11,200 now booking. Payment plans available in this life or the next."

**Safe zones (1080×1920)**
- Combined TikTok/Reels/Shorts margins: **top 288, bottom 672, left 120, right 192 px**. Keep the right edge clear from about y=840 down, because of the action buttons.
- Instagram's profile grid crops covers to 3:4 (1080×1440). Keep cover text in the middle ~60% of the height.
- YouTube added an optional Shorts "Clear Screen" mode in June 2026 (secondary), but most viewers will still see the overlays.

**Risk note: the show never winks in the video, so the context must live elsewhere**
- YouTube's medical-misinformation policy has an exception for content that *satirises* misinformation. It depends on context in the video, audio, title or description.
- So keep "comedy" or "satire" in the profile bio and the descriptions, and avoid specific disease or cure claims inside the bits.
- Disclose realistic AI B-roll:
  - YouTube: the altered or synthetic content toggle.
  - TikTok: the AI-generated content (AIGC) label.
  - Instagram: "AI info", or the API's `is_ai_generated` field (June 2026).

---

## 5. Legal asset sources for an automated pipeline (checked October 2026)

### 5.1 Stock video and photos

| Source | Terms that matter for automation | Fit |
|---|---|---|
| **Pexels API** | 200 requests/hour and 20,000/month by default; free unlimited on approval. "Show a prominent link to Pexels" wherever API results are displayed; credit photographers "when possible"; do not replicate Pexels' core functionality. **License:** free, commercial use, no attribution required, modifications allowed. **Prohibited:** identifiable people "in a bad light or in a way that is offensive", implying endorsement, selling unaltered copies, use in a trademark. | Good for nature and texture B-roll. **Avoid identifiable people next to the satirical offers.** |
| **Pixabay API** | 100 requests/60 s; **responses must be cached for 24 h**; **no permanent hotlinking** (download and host the files yourself); "show your users where the images and videos are from" when search results are displayed; "systematic mass downloads are not allowed". The terms of service (§8) prohibit bulk or systematic copying and scraping. **Content License:** free, no attribution. **Prohibited:** standalone redistribution; immoral or illegal use "especially Content which features a recognisable person"; misleading use; recognisable trademarks for commercial purposes. The API does not include music. | Good. Fetch on demand per clip, never bulk. |
| **Coverr** | Free, commercial, no attribution, no watermarks. API key: demo tier 50 requests/hour, production tier 2,000/hour. The library mixes **labelled AI-generated clips** with real footage. | Good secondary source. Keep the AI flag in the ledger. |
| **Mixkit** | The Free License allows commercial use, including social; the Restricted License is non-commercial only. The license varies per asset. | Manual picks only. Check each asset's label. |

### 5.2 Music (what is safe on TikTok and Instagram without Content ID problems)

| Source | Facts | Verdict |
|---|---|---|
| **YouTube Audio Library** | Official: tracks "won't be claimed" through Content ID **on YouTube**; Creative Commons tracks need a credit in the description. YouTube's help page **says nothing about use on other platforms**, and secondary sources treat standard-license tracks as YouTube-only. | Use only for the YouTube 16:9 cut and YouTube Shorts. |
| **Pixabay Music** | Pixabay Content License (royalty-free, no attribution). **Some tracks are registered in Content ID** (shown by a shield icon, per secondary sources). A legal use can still be claimed and then has to be disputed with the license certificate. | Usable. Avoid shield tracks and keep the license .txt for each track. |
| **Free Music Archive** | The license is set per track (CC BY, BY-SA, BY-NC, BY-ND). Syncing to video counts as an adaptation, so exclude ND, and exclude NC for commercial use. CC music cannot be a Content ID reference, but third-party claims can still happen. | CC BY only, with attribution. |
| **Uppbeat (free tier)** | 3 downloads/month (official pricing page); a credit link is required; safelisting is on paid plans only. Its help centre says the music is cleared for Instagram and TikTok. | Fine for a handful of tracks. |
| **Musopen / Wikimedia Commons** | Public-domain recordings (Musopen's older FAQ asks for attribution and asks that recordings not be sold). Check each recording, because the composition and the performance are separate rights. | Good for Satie and Debussy-style beds. |
| **TikTok Commercial Music Library / Meta Sound Collection** | The CML is cleared for TikTok only; exporting to other platforms is out of scope. The Meta Sound Collection may be used commercially on Facebook and Instagram, but not exported. | If a platform-native bed is wanted, add it **in the app at posting time**, never baked into the master. |
| **Udio** | Downloads have been disabled since late October 2025 (Universal settlement); the walled-garden platform had not launched as of mid-2026. | Avoid. |

**Rule:** bake into the master only audio that we own outright: our own recordings, CC0 or public-domain sound, or AI-generated music from tools that grant commercial rights. A track nobody has fingerprinted cannot draw a Content ID match, apart from rare false positives.

### 5.3 Sound effects

- **Freesound**:
  - Sounds carry CC0, CC BY or CC BY-NC (filter with `license:"Creative Commons 0"`).
  - The **API is free for non-commercial use**. Commercial API use is "negotiated case by case with UPF".
  - Limits: 60 requests/min and 2,000/day; original-file downloads need OAuth2 and are capped at 30/min and 500/day.
  - **Recommendation:** curate a CC0 kit of 50–150 sounds once, by hand through the website. Store it locally with the license metadata, and do not call the API from the commercial pipeline.
- **Sonniss GDC Game Audio Bundles**:
  - Free, royalty-free, commercial use, no attribution (secondary summaries).
  - **No AI or ML training.** Do not redistribute the raw files.
  - Excellent ambiences (wind, water, rooms).
- **Pixabay sound effects**: Pixabay Content License.
- **BBC Sound Effects**: RemArc licence, non-commercial (known terms, not re-checked in this session). Avoid.

### 5.4 AI-generated assets: what $0–20 a month buys in October 2026

| Option | Cost | Terms and notes |
|---|---|---|
| **ACE-Step 1.5** (Feb 2026; MIT per the model card) | $0 (local GPU) | The model card says outputs can be used commercially, and that training used licensed, royalty-free and synthetic data (the developer's claim). |
| **Stable Audio 3.0** (May 2026): Small SFX / Small / Medium open weights | $0 (**the Small models run on CPU only**) | Stability AI Community License: free for commercial use under about $1M revenue, and outputs are owned by the user. A lawsuit filed in December 2025 alleges unauthorised training data (an allegation, not a ruling). |
| **Gemini API, Lyria 3.5** | **$0.08 per song** (official pricing page); also a 30 s clip model | SynthID watermark. Google pitches it for "background music for videos". Check the current Gemini API terms for commercial use. |
| **ElevenLabs Starter** | **$6/mo**, 30k credits, **commercial license including music** | Sound effects through the API: 100 credits per auto-length generation, or 11 credits/s (help centre). That is roughly 300 sound effects a month if credits are used for nothing else. |
| **Suno Pro** | About $8–10/mo | Commercial rights on paid plans. **Since Sep 3, 2026: 20 downloads/month** (MBW). Free-tier output is personal use only. |
| **Gemini API, Veo 3.1** (B-roll video) | **Lite: $0.05/s at 720p, $0.08/s at 1080p** (so an 8 s clip costs $0.40–0.64). Fast: $0.10–0.12/s. Standard: $0.40/s. | Charged only for successful generations. Audio is included. |
| **Gemini images** | **Gemini 3.1 Flash Image: $0.045 (0.5K), $0.067 (1K), $0.101 (2K)**. Gemini 3 Pro Image $0.134. Gemini 2.5 Flash Image is **deprecated (shutdown Oct 2, 2026)**. | Use these for hook stills and keyframes. |
| **Google AI Pro** | $19.99/mo: 1,000 Flow credits (about 50 Veo Fast or about 100 Lite generations, secondary) plus 50 free credits a day | A user interface, so less automatable than the API. |
| **Kling Standard** | About $6.99 the first month, then about $8.80; 660 credits (about 20 five-second clips, secondary) | Consumer app. |
| **Open video models** | Wan 2.2 (Apache-2.0; 5B GGUF from about 8 GB VRAM); LTX-2.x (community license, free under $10M ARR; officially 32 GB VRAM); HunyuanVideo 1.5 (license excludes the EU, UK and South Korea) | Need a GPU. |

**Budget reality for AI B-roll:** a vendor reports that only **9–26% of generated clips** made the final cut. Use an **image-first gate**: generate a keyframe still for about $0.05, critique and approve it, then animate it with Veo for about $0.40–0.64. Expect 2–4 attempts per usable clip.

**Recommended stack:**
- $0 core:
  - Pexels, Pixabay and Coverr, for non-identifiable B-roll only.
  - A curated CC0 sound-effects kit (Freesound and Sonniss).
  - Public-domain piano and strings recordings.
  - Stable Audio 3 Small for ambience and music beds.
- Paid top-up (≤ $20) through Gemini pay-as-you-go:
  - About 15 Veo Lite B-roll clips (about $6–10).
  - About 60 images (about $3–4).
  - About 25 Lyria beds (about $2).
- Or ElevenLabs Starter ($6) plus Suno Pro ($10).
- In every case, keep a **license ledger** recording: asset ID, source URL, license text snapshot, date, attribution string, AI flag, and Content ID shield status.

---

## 6. Variants at scale: the playbook

**Architecture**
- One edit decision list (EDL) per clip. It records:
  - beats: protected spans and optional tags;
  - caption tokens with word times;
  - overlay specs in normalised coordinates;
  - B-roll slots, music cues and the end card.
- A variant planner takes the cross-product (hook × length × format × language) and prunes it to a budget.
- The renderer takes props, never hand edits. This is the same data-plus-template pattern the Remotion and HyperFrames teams use: Create With rendered about 600 branded videos from one template plus a database (September 2026).

**Hook variants** (2–3 per clip; the body stays identical):
1. Cold open on the most absurd line.
2. Serene title card with the offer and price.
3. A visual-first hook: slow-motion ritual B-roll under one spoken line.

Measure 3-second hold, "viewed vs swiped away", average % viewed, and sends.

**Length variants**
- 15–25 s: a single bit (setup → punch → hold → button).
- 30–45 s: the bit plus a tag.
- 60–90 s: the full scene.
- A solver selects spans to hit each target without breaking a protected span. The "full-context" philosophy (Vizard v2) applies here.

**Format variants**
- 9:16: TikTok, Reels and Shorts.
- 4:5: Instagram and Facebook feed, LinkedIn.
- 16:9: the YouTube compilation and long-form cut.
- Each format gets its own layout, not just a crop. Captions and lower thirds move to each format's safe area, and the cover is designed for the 3:4 grid crop.

**Language variants, in cost order:**
1. **Translated captions** with Claude doing transcreation that keeps the deadpan register. This reuses the word timing, so the cost is a few cents of tokens.
2. **Free platform dubbing:**
   - **Meta AI translations** are free. They are available to all public Instagram accounts and to Facebook creators with 1,000+ followers. Instagram languages as of July 14, 2026: English, Hindi, Portuguese, Spanish, Bengali, Tamil, Telugu, Marathi, Kannada, French, German, Italian, Japanese, Korean. Uses the creator's own AI voice, with **optional lip sync**, and is labelled "Translated with Meta AI".
   - **YouTube auto-dubbing**: 27 languages (February 2026); "Expressive Speech" in 8; a lip-sync pilot for selected channels; videos with Content ID claims are excluded; uploading your own dub track is for long-form with advanced features (Shorts support unclear).
3. **Paid APIs:**
   - ElevenLabs Dubbing v1 about $0.33–0.50 per source minute (secondary; no lip sync).
   - HeyGen $1/min audio-only, $2/min lip-sync.
   - VEED lip sync $0.08/s.
4. **Open stack** (needs a GPU):
   - WhisperX (word timing and speaker diarization).
   - An LLM for translation. Note that NLLB-200 weights are CC-BY-NC, so avoid them commercially.
   - **Chatterbox Multilingual** (MIT, 23 languages, zero-shot voice cloning, Perth watermark).
   - **LatentSync** (Apache-2.0; v1.6 needs about 18 GB VRAM) or **MuseTalk** (MIT; 256×256 face region).
   - Avoid **Wav2Lip** (non-commercial).

**Deadpan caveat:** the vocal performance *is* the joke. Lead with captions, and dub only the bits that prove international pull, through Meta's free tool first.

**Testing, by platform**
- **Instagram Trial Reels:**
  - Shown to non-followers first. Metrics appear after about 24 h. Auto-share is decided on views in the first 72 h.
  - **Publishable through the API since Dec 3, 2025** (`trial_params`, `graduation_strategy` = `MANUAL` or `SS_PERFORMANCE`). Manual graduation happens in the app only.
  - Eligibility: a public professional account. The follower threshold is disputed (200 vs 1,000).
  - Reported limit: 20 trial reels a day (secondary).
  - This is the sanctioned same-account A/B channel.
- **YouTube:**
  - Native A/B testing covers **titles and thumbnails only**: up to 3, desktop Studio, the winner is decided by **watch time**, and **Shorts are excluded**.
  - Use it for the 16:9 cut.
- **Facebook Reels:** A/B tests of up to 4 captions or thumbnails, 30-minute window (2023 feature).
- **TikTok:**
  - No native organic A/B testing was found. Split testing exists for ads.
  - The Content Posting API keeps **unaudited apps private-only (`SELF_ONLY`)**.
  - Practical route: post the Instagram trial winner. Do not repost near-duplicates.
- **Originality policies:**
  - Instagram removes recommendations for accounts that mostly repost; this expanded to photos and carousels on April 30, 2026.
  - YouTube relabelled "repetitious" content as "inauthentic content" on July 15, 2025 (mass-produced or repetitive).
  - Variants must be meaningfully different, and should be spread across platforms and time.

---

## 7. The agentic QA loop: what the best systems do (2025–26) and what to build

**Concrete systems and write-ups**

- **Anthropic, "Building effective agents"**: the evaluator-optimizer loop. It works when the evaluation criteria are clear.
- **Claude Code best practices**: give the agent a pass/fail check. A screenshot compared against a target counts as one.
- **Code2Video** (arXiv 2510.01174; ICML 2026):
  - Planner → Coder → **Critic using a VLM with "visual anchor prompts"** that map visual problems to code edits.
  - About 40% improvement over direct code generation.
- **SciTalk** (arXiv 2504.18805, 2025):
  - Multimodal LLM feedback agents judge **sampled rendered frames**: 10 per section, 2 per sub-scene.
  - Reflection agents rewrite only the relevant generator's prompt.
  - Model-judged engagement peaked at iteration 4. **Human-rated sync fell** (3.8→2.2 and 4.2→2.7) while model scores rose.
  - Humans still preferred creators' videos.
- **EditDuet** (TTI-Chicago and Adobe, 2025):
  - An Editor agent plus a Critic agent working on a *timeline*. The critic was text-only because of the token cost of VLMs.
  - 86.9% human preference versus 35.1% for the best baseline.
- **ViMax** (June 2026): VLM consistency checks per shot. The authors warn that evaluators inherit model biases.
- **CHIEF** (June 2026): **persona-conditioned multimodal critics** watch videos and critique from audience perspectives, with the creator in the loop.
- **"Agentic Artifact Creation" survey** (August 2026):
  - Targeted repair, then revalidation.
  - "Learned judges may add little independent evidence when they share the generator's preferences or blind spots."
- **Remotion "stills" loop**:
  - `npx remotion still` at frame 0, the midpoint and the last frame, before the full render.
  - Check one representative props set before a batch.
  - Community `frame-inspect` and `remotion-visual-debug` skills pass frames to Claude's vision.
- **HyperFrames** (HeyGen, April 2026, Apache-2.0): deterministic HTML→MP4 rendering, a non-interactive CLI for agent loops, and agent skills.
- **Create With** (September 2026):
  - Brand folder → template → data. A **static frame first, then animation.**
  - Human review in the live preview. Cloud rendering for the roughly 600-video batch.
- **invideo** (vendor): an image-first approval gate before any video credits are spent.

**Recommended loop for Divine Union Studio**

1. **Plan.** The story brain emits an EDL plus the variant matrix (beats, protected spans, holds, hooks, captions, overlays, B-roll slots, music cues).
2. **Deterministic lint** (code only; free; milliseconds):
   - Cuts fall on word and silence boundaries, outside protected spans; reaction holds are ≥ the learned minimum.
   - Caption checks:
     - ≤ 42 characters per line and ≤ 20 characters per second.
     - **The punch caption starts at or after the onset of its first word.**
     - Boxes sit inside the per-format safe zone and the 3:4 cover-safe zone.
     - Contrast is checked against sampled background luminance.
   - Durations hit their targets.
   - The font, every license entry and every AI-disclosure flag are present.
   - The cut rate is ≤ the house maximum.
3. **Storyboard stills.**
   - Render low-resolution keyframes: first frame, hook card, each punch caption, the reaction hold, the end card.
   - Tile them into one **contact sheet per variant** (ffmpeg `select` plus `tile`).
4. **VLM critique** with a fixed rubric and structured JSON output, run with a *different* persona or model from the generator:
   - Does this look indistinguishable from a real luxury wellness brand?
   - Is there any clutter, cheapness or meme look?
   - Is any face or caption under the UI zones?
   - Is the listener's face visible during the hold?
   - Is the B-roll on-brand, and free of identifiable strangers?
   - Optionally add personas in the CHIEF style: "first-time viewer" and "real wellness customer". The goal: would the second one fail to notice it is satire?
5. **Targeted repair** of only the failing EDL fields, then re-lint. **Cap at 2 rounds**, then escalate to Rye.
6. **Proxy render** at 540p, then automatic temporal and audio checks with built-in ffmpeg filters:
   - `ebur128` / `loudnorm` for loudness;
   - `blackdetect` and `freezedetect`;
   - `silencedetect` (finds dead air introduced at joins);
   - `scdet` (cut-rate check);
   - an A/V offset check.
   Then the final render of all variants.
7. **Human gate.**
   - Rye approves or rejects in Telegram, with a reason code.
   - The decisions become few-shot exemplars for the critic, learned thresholds (for example, hold length), and training labels for the clip scorer.
   - Post metrics feed back through Trial Reel data and "viewed vs swiped".

**Division of labour:**
- The VLM judges space and brand.
- Code judges time and audio.
- Rye judges "is it funny".
- Do not let a model grade timing. SciTalk shows that model judges miss sync errors and can drift upward while humans rate the result worse.

---

## 8. Open-source building blocks (no paid tool required)

- **Word timing and diarization:**
  - faster-whisper / WhisperX.
  - Riverside per-speaker tracks give diarization for free.
- **Shot and scene detection:** PySceneDetect, and ffmpeg `scdet`.
- **Faces and active speaker:**
  - MediaPipe face tracking.
  - LR-ASD / Light-ASD (the LR-ASD checkpoint is listed as MIT on a third-party mirror; verify upstream).
  - Watch out for AGPL YOLO face weights in some bundles.
- **Captions:** ASS/libass through ffmpeg, or HTML/React renderers (the other track covers these).
- **Audio:** ffmpeg `loudnorm`, `afftdn` / `arnndn` (RNNoise), room-tone fill.
- **Music and sound-effect generation:** ACE-Step 1.5 (MIT), Stable Audio 3 Small / Small SFX (CPU).
- **Translation and dubbing:** an LLM (Claude), Chatterbox Multilingual (MIT), LatentSync (Apache-2.0), MuseTalk (MIT).
- **Avoid:** Wav2Lip and NLLB (both non-commercial), and CapCut draft hacks.

---

## 9. Open questions to verify before building

- Instagram Trial Reels eligibility for the show's account: the follower threshold is disputed (200 vs 1,000). Also confirm whether `trial_params` works with the app type in use.
- Whether YouTube auto-dubbing and multi-language audio uploads apply to Shorts on this channel. Check in Studio.
- The Gemini API terms for commercial use of Lyria 3.5 output, and whether indemnity applies.
- The exact Pixabay music Content ID "shield" behaviour (taken from secondary sources).
- TikTok For You feed rules on near-duplicate variants. The official page was not readable; the guidance here is drawn from secondary sources.
- Whether a GPU is available. It decides between local generation (ACE-Step, Wan 2.2, LatentSync) and pay-as-you-go APIs.

---

## 10. Sources

Market and tools
- https://www.opus.pro/pricing
- https://help.opus.pro/api-reference/overview.md
- https://help.opus.pro/api-reference/claude-connector.md
- https://marcandrews.com/opus-clip-review-2026-ai-video-shorts-tool-tested/
- https://www.submagic.co/pricing
- https://www.submagic.co/
- https://docs.submagic.co/
- https://captions.ai/pricing
- https://help.mirage.app/docs/api/pricing
- https://mirage.app/captions/correct-your-eye-contact
- https://www.descript.com/pricing
- https://help.descript.com/hc/en-us/articles/43370311322509-Descript-API-beta
- https://www.createwith.com/tool/descript/updates/descript-adds-claude-fable-5-to-underlord-for-video-aware-ai-editing
- https://json2video.com/how-to/capcut-api/
- https://github.com/Losering/CapCutAPI
- https://www.hooked.so/guides/is-capcut-getting-banned
- https://www.techradar.com/pro/popular-video-editing-app-capcut-wants-to-use-any-content-you-produce-for-free-forever-heres-what-you-should-know
- https://www.veed.io/learn/veed-subtitles-api-launch
- https://support.veed.io/en/articles/15230204-veed-subtitles-api
- https://vizard.ai/pricing
- https://vizard.ai/blog/meet-vizard-model-v2-full-context-clips-that-the-algorithm-actually-rewards
- https://riverside.com/blog/magic-clips
- https://www.castmagic.io/blog/riverside-pricing
- https://www.heygen.com/pricing
- https://help.heygen.com/en/articles/10060327-heygen-api-pricing-explained
- https://themenonlab.blog/blog/heygen-hyperframes-video-as-code
- https://mer.vin/2026/07/agent-opus-explained-opusclip-end-to-end-ai-video-agent/

Evidence
- https://archives.marketing-trends-congress.com/2026/pages/PDF/paper_professor_DOST_HUANG.pdf
- https://www.tilburguniversity.edu/current/news/more-news/slow-motion-videos-increases-number-likes
- https://research.tilburguniversity.edu/en/publications/the-art-of-slowness-slow-motion-enhances-consumer-evaluations-by-/
- https://arxiv.org/html/2606.16053
- https://dl.acm.org/doi/fullHtml/10.1145/3648188.3677048
- https://www.3playmedia.com/blog/studies-find-captions-improve-engagement
- https://www.3playmedia.com/blog/verizon-media-and-publicis-media-find-viewers-want-captions/
- https://ads.tiktok.com/business/creativecenter/quicktok/online/Power_Creative_Elements/pc/en
- https://www.socialmediatoday.com/news/tiktok-shares-new-notes-maximize-ad-effectiveness/694989/
- https://ads.tiktok.com/business/tr/blog/kantar-report-how-brands-are-making-noise-and-driving-impact-with-sound-on-tiktok
- https://blitzcutai.com/blog/animated-captions-vs-static-captions
- https://research.google/pubs/where-am-i-a-meta-analysis-of-experiments-on-the-effects-of-progress-indicators-for-web-surveys/
- https://www.degruyterbrill.com/document/doi/10.1515/HUMR.2011.015/pdf?lang=en
- https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2017.02349/full
- https://research.vu.nl/en/publications/from-frames-to-feelings-visual-form-empathy-and-narrative-engagem/
- https://depauliaonline.com/38478/artslife/film-tv/the-closed-caption-craze/
- https://www.bytecap.io/research/youtube-shorts-retention-benchmarks
- https://vidiq.com/blog/post/youtube-shorts-algorithm/
- https://amemotoeditors.beehiiv.com/p/4-ways-the-diary-of-a-ceo-hooks-their-audience
- https://callummcdonnell.substack.com/p/meet-the-viral-editor-behind-steven
- https://www.kindlysocial.co.uk/blog/why-imperfect-content-is-outperforming-polished-posts-in-2026

Aesthetic
- https://fontalternatives.com/inspiration/aesop-suisse/
- https://madegooddesigns.com/aesop-brand-guidelines/
- https://madegooddesigns.com/?p=61437
- https://www.mprnews.org/story/2015/08/20/npr-snl-documentary-now
- https://www.slashfilm.com/documentary-now-season-3-review
- https://www.pastemagazine.com/comedy/bo-burnham/bo-burnham-inside/
- https://careers.webdschool.com/?p=16490
- https://www.influencers-time.com/quiet-luxury-vlogs-scripting-restraint-that-protects-roi/
- https://partnerhelp.netflixstudios.com/hc/en-us/articles/217350977-English-USA-Timed-Text-Style-Guide
- https://www.upload-post.com/tools/safe-zone-checker/
- https://www.oktopost.com/blog/instagram-grid-size-guide/
- https://support.google.com/youtube/answer/13813322

Assets and licensing
- https://www.pexels.com/api/documentation/
- https://www.pexels.com/license/
- https://pixabay.com/api/docs/
- https://pixabay.com/service/license-summary/
- https://pixabay.com/service/terms/
- https://api.coverr.co/docs/start
- https://mixkit.co/llm-info/ (license facts only; the page contains instructions aimed at AI assistants, which were ignored)
- https://support.google.com/youtube/answer/3376882
- https://freemusicarchive.org/faq/
- https://support.google.com/youtube/answer/2605065
- https://uppbeat.io/pricing
- https://fastly-f.uppbeat.io/help-center/other-platforms
- https://hellothematic.com/thematic-vs-pixabay/
- https://usethirdchair.com/blog/tiktok-commercial-music-library-what-it-covers-and-what-it-doesn-t
- https://help.instagram.com/ipad-app/402084904469945
- https://freesound.org/help/tos_api/
- https://freesound.org/docs/api/overview.html
- https://rekkerd.org/sonniss-releases-gdc-2026-game-audio-bundle/
- https://ai.google.dev/gemini-api/docs/pricing
- https://blog.google/innovation-and-ai/products/gemini-app/better-tracks-lyria-gemini/
- https://elevenlabs.io/pricing
- https://elevenlabs.io/docs/help-center/product/content-production/sound-effects/how-much-does-it-cost-to-generate-sound-effects
- https://www.musicbusinessworldwide.com/suno-limits-subscribers-downloads-per-month/
- https://blog.dubspot.com/ai-music-licensing-explained-2026
- https://huggingface.co/ACE-Step/acestep-v15-base/blob/main/README.md
- https://www.amd.com/en/blogs/2026/commercial-grade-ai-music-generation-on-amd-ryzen-ai-and-radeon-ace-step-1-5.html
- https://the-decoder.com/stability-ai-launches-stable-audio-3-0-with-up-to-six-minute-tracks-and-open-weights/
- https://stability.ai/explainers/stable-audio-vs-competitors-licensing-export-rights-and-self-hosting-compared
- https://diyai.io/ai-tools/video-generation/google-veo-pricing/
- https://dupple.com/learn/hailuo-vs-kling
- https://magichour.ai/blog/ltx-2-3-vs-wan-2-2
- https://invideo.io/faq/should-i-generate-images-before-videos-to-save-ai/

Variants, testing, policy
- https://creators.instagram.com/blog/instagram-trial-reels
- https://developers.facebook.com/docs/instagram-platform/changelog
- https://info.bundle.social/api-reference/platforms/instagram
- https://www.sirency.com/blog/instagram-trial-reels
- https://support.google.com/youtube/answer/16391400?hl=en
- https://www.pymnts.com/meta/2023/facebook-introduces-reels-a-b-testing-tool-for-creators/
- https://ads.tiktok.com/help/article/split-testing?lang=tr
- https://developers.tiktok.com/doc/content-posting-api-reference-direct-post
- https://about.fb.com/news/2025/10/discover-reels-around-world-meta-ai-translation/
- https://ppc.land/youtube-auto-dubbing-tops-6m-daily-viewers-expands-to-27-languages
- https://support.google.com/youtube/answer/13338784?hl=en
- https://www.camb.ai/blog-post/how-creators-can-dub-and-localize-content-at-scale
- https://www.seedance.tv/blog/elevenlabs-dubbing-cost-per-minute
- https://huggingface.co/ResembleAI/chatterbox
- https://sync.so/blog/what-is-latentsync
- https://github.com/TMElyralab/MuseTalk
- https://www.creativeainews.com/articles/open-source-lip-sync-licenses-commercial-use-2026/
- https://petapixel.com/2026/04/30/new-instagram-policies-target-reposted-content/
- https://ppc.land/youtube-clarifies-inauthentic-content-policy-changes/
- https://www.cinerads.com/blog/tiktok-ai-content-policy
- https://minimatters.com/youtube-altered-or-synthetic-content-disclosure/
- https://www.eclincher.com/articles/how-the-instagram-algorithm-works-in-2026
- https://www.opus.pro/blog/best-hook-testing-tools-for-short-form-videos

Agentic workflow
- https://www.anthropic.com/engineering/building-effective-agents
- https://code.claude.com/docs/en/best-practices
- https://arxiv.org/html/2510.01174v1
- https://proceedings.mlr.press/v306/chen26bx.html
- https://arxiv.org/html/2504.18805v1
- https://www.alphaxiv.org/abs/2509.10761
- https://arxiv.org/abs/2606.07649
- https://arxiv.org/abs/2606.18591
- https://arxiv.org/abs/2608.28122
- https://www.claudemarket.ai/skills/iart-ai/motion-design-skills/remotion-video
- https://openskillindex.com/skills/diegosouzapw-awesome-omni-skill-remotion-visual-debug
- https://createwith.com/blog/how-we-made-600-branded-videos-with-ai
- https://www.digitalapplied.com/blog/video-as-code-remotion-agentic-generation-2026
- https://invideo.io/faq/how-do-you-get-creative-director-approval-on-ai-video/
