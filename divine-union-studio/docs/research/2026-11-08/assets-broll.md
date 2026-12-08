# Research: stock footage, B-roll matching, graphics assets, finishing (2026-11-08)

Track: assets and B-roll. Goal: Rye sends one ~3-minute talking video to the Telegram bot and gets many
finished pieces with B-roll, stock, graphics and visuals added automatically, on a mostly free/open budget.

Researcher notes:
- Every fact has a source and a date. "Accessed 2026-11-08" means I read the page today; when the page
  shows its own publication or update date, I give that too.
- The shared web-search budget ran out partway through, around the LUT-pack licenses. After that I only
  fetched official pages whose URLs I already had. Section 9 lists everything I could not confirm. Items
  tagged **[unverified]** come from training knowledge or a single weak source.
- Some topics were already covered in earlier research, so I point to it instead of repeating it:
  `docs/research/2026-10-15/hyperframes.md` (HyperFrames internals, alpha output, costs),
  `docs/research/2026-10-15/remotion.md`, `docs/research/2026-09-28/editing-studio-quality.md` (reframing
  algorithm, LUT/grain cost in ffmpeg), and `docs/research/2026-09-28/compute-cost.md` (Railway CPU, Modal GPU
  prices).
- The project database is **MySQL** (`drizzle.config.ts`, `dialect: "mysql"`). That shapes the
  vector-search recommendation in section 6.

---

## TL;DR

1. **Only three stock sources can be automated free: Pexels, Pixabay and Coverr.** Pexels is the
   backbone: portrait filter, 4K filter, no attribution needed for the content, 200 requests/hour free,
   with free unlimited quota if you show attribution. Pixabay is second: 4K "large" renditions, 100
   requests/60 s, must cache responses for 24 h, no mass downloads. Coverr is a small extra pool and asks
   for a clickable logo. Mixkit, Videvo, Artlist and Envato have no download API for a bot, so they become
   "Rye downloads by hand into an inbox and the bot indexes them". Storyblocks, Shutterstock and Getty API
   access is sales-led or expensive per clip. Skip them for now.
2. **Matching is retrieve-then-rerank.** Claude turns the transcript into visual "moments" with query
   variants. Search runs against our own library first (Rye's footage plus clips we already used), then the
   stock APIs. Candidates are ranked by multimodal embeddings. A cheap vision pass checks the top 3.
3. **Embeddings: use Google `gemini-embedding-2`**, which is multimodal (text, image, video, audio). It costs
   **$0.00012 per image** and **$0.00079 per video frame**, with a free tier. In an independent text-to-video
   benchmark it scored **0.769 NDCG@10**, against **0.325 for SigLIP 2** used as frame averaging. Embed
   keyframe *images*, not whole videos, to keep costs in cents.
4. **"Search my footage" costs about $15-20 one-off to index 50 hours** using Gemini Flash-Lite shot
   descriptions plus keyframe embeddings. After that it costs pennies. Twelve Labs is the higher-quality
   managed option, but it moved to subscriptions in October 2026 (Plus $29/month, 50 GB) with opaque
   allowances.
5. **Vectors stay in MySQL at first.** MySQL Community has a `VECTOR` type, but `DISTANCE()` is
   HeatWave-only. So store `VECTOR(768)` and rank in Node: brute force over fewer than 200k vectors takes
   milliseconds. Move to **Cloudflare Vectorize** (same vendor as R2) when it outgrows that. Its pricing
   examples are $1.94/month for 50k vectors and $5.86/month for 250k vectors. pgvector would mean adding a
   second database.
6. **Graphics: HyperFrames' own catalog (449 items) covers most needs.** It includes TikTok-style caption
   components, kinetic type, lower thirds, number counters, world/US maps with flow arcs, 3D extruded type
   and a grain overlay. It also renders Lottie and Three.js natively. Free LottieFiles animations are
   commercial-OK under the Lottie Simple License.
7. **Finishing:** upscale only low-resolution stock or AI clips. Real-ESRGAN (BSD-3) or FlashVSR
   (Apache-2.0) on Modal are the cheap routes. SeedVR2 via API runs **~$1.80-3.73 per output minute** at
   1080p. Topaz API runs **~$0.9-7 per minute** depending on model, with no free tier. Use RIFE (MIT) for
   slow-motion B-roll. Make the grade and grain in-house (a brand `.cube` plus a grain plate), because free
   LUT packs often forbid redistribution or commercial use.
8. **Running cost of the B-roll station: about $0.15-0.50 per 3-minute source**, not counting the Claude
   tokens already in the pipeline or optional upscaling.

---

## 1. Stock video APIs and licensing

### 1.1 Comparison

| Source | Bot-downloadable API? | Cost | License for monetized TikTok/IG/YT | Attribution | Rate limits | 4K / vertical | Source (accessed 2026-11-08 unless noted) |
|---|---|---|---|---|---|---|---|
| **Pexels** | Yes. `GET /v1/videos/search`, files in `video_files[]` with width/height/fps/link | Free | Free for commercial use. You may modify. Not allowed: showing identifiable people in a negative way, implying endorsement, reselling unaltered copies, redistributing on other stock sites, using clips in a trademark | Not required by the license. The **API guidelines require a prominent link to Pexels** (text or logo) wherever API results are shown, and ask you to credit creators "when possible" | 200/hour and 20,000/month by default. **Free unlimited** if you show the attribution (send a demo). Rate headers only come on 2xx responses. Working around the limit ends your access | `size=large` = 4K, `medium` = FHD. `orientation=portrait` is supported | [API docs](https://www.pexels.com/api/documentation/), [license](https://www.pexels.com/license/), [help: limits](https://help.pexels.com/hc/en-us/articles/900005852323) |
| **Pixabay** | Yes. `/api/videos/` with `large` (usually 3840x2160, empty if missing), `medium` (1920x1080), `small`, `tiny` | Free | Free, you may modify. Not allowed: selling standalone copies, **commercial use of content showing recognizable trademarks/logos/brands**, immoral or illegal use (especially with recognizable people), misleading use, using clips in a trademark | Not required. The API asks you to "show your users where the images and videos are from" when you display search results | **100 requests per 60 s** per key. **Responses must be cached for 24 h.** "Systematic mass downloads are not allowed." Download files to your own server. Video may be hotlinked but storing it is recommended | 4K via `large`. No orientation filter appears in the video docs I read **[unverified]**, so filter by width < height yourself | [API docs](https://pixabay.com/api/docs/), [license summary](https://pixabay.com/service/license-summary/) |
| **Coverr** | Yes (free API) | Free API "if you don't charge users for it". A paid "Basic" plan is quoted at $4.20 or $6 a month by different sources **[conflicting]** | Royalty-free, no credit needed for downloads. You can't redistribute raw clips | **The API asks for a clickable Coverr logo** in your UI | Not stated | Not stated in the API docs. The library is small ("limited library", per a third-party roundup) | [API docs](https://api.coverr.co/docs), [plainly roundup](https://www.plainlyvideos.com/blog/stock-video-api) |
| **Mixkit** (Envato) | **No public API found** | Free | Clips carry either the "Stock Video Free License" (commercial use and YouTube OK per third-party summaries) or a "Restricted" license (personal, non-commercial). **Check each clip's label** | Not required on Free | n/a | Mostly HD/4K landscape **[unverified]** | [Mixkit license index](https://mixkit.co/license/) (the page lists licenses per item type but I couldn't read the full text), [LicenseOrg guide](https://licenseorg.com/guide/video/mixkit) |
| **Videvo** | API exists, but clicking a result **sends the user to Videvo's page to download**. No direct download | Free API (apply for a key). Plus/Pro plans remove attribution | Free clips are mixed: royalty-free, **Videvo Attribution License (credit the author)**, or CC 3.0 (credit required) | Required on attribution-licensed clips | n/a | Mixed | [Videvo help: attribution license](https://help.videvo.net/article/28-videvo-attribution-license) (redirect loop for me, read via search snippet), [Videvo API page](https://www.videvo.net/a/?p=40838) (undated) |
| **Storyblocks** | API **Enterprise tier only**, with test keys on a trial | **Quote only.** Self-serve plans (not API) are about $21-30 a month | Subscription license | No | Not public (docs need a login) | Large catalog | [developer portal](https://developer.storyblocks.com) (login wall), [FrontDesk review, Sep 2026](https://frontdeskreview.com/software/stock-media/storyblocks/), [PricingSaaS](https://pricingsaas.com/companies/storyblocks) |
| **Shutterstock** | API exists. Developer pages returned 403 to me | Per clip: **about $79 per HD clip**, or a video plan at about $59/month for 5 clips (Aug 2026 guide) | Standard license, with an Enhanced option for wider rights | No | Not verified | Large | [FootageSecrets, Aug 2026](https://www.footagesecrets.com/buyers-guide/shutterstock-video-pricing/) **[third-party]** |
| **Getty / iStock** | Getty API exists. You pay the normal license price per asset | **About $175-499 per clip** (4K single about $499, falling to about $250 each in a 15-pack). Premium Access is quote-only | Rights-managed / royalty-free per asset | No | Not verified | Large | [Photutorial Getty pricing](https://photutorial.com/getty-images-pricing), [Getty API GitHub](https://www.github.com/gettyimages/gettyimages-api) **[third-party prices]** |
| **Artlist (Artgrid folded in)** | **No API found** | Subscription (Social / Pro) | Covers YouTube, TikTok, Vimeo, Twitch and commercials. **Monetization OK on personal channels.** Social plan = 1 channel per platform, Pro = up to 3. Channels must be registered ("Clearlist") | No | n/a | Good 4K. Vertical availability not verified | [Artlist license](https://help-center.artlist.io/privacy-terms/artlist-license), [social license PDF 2026-04-01](https://help-center.artlist.io/media/g2tebxpm/current-ver-social-license-permitting-assets-in-ai-clean-04012026.pdf), [channels FAQ](https://artlist.freshdesk.com/support/solutions/articles/43000660622-how-many-channels-are-covered-with-a-social-creator-license-) |
| **Envato Elements** | **No download API found** for Elements | Subscription | Since Dec 2025, **a license is created automatically when you download**, and you need a new license for each separate project. "Trial" downloads aren't licensed for ongoing use. User Terms revised 2026-08-13 | No | n/a | Large, plus templates | [Envato help: License Terms](https://help.elements.envato.com/hc/en-us/articles/360000628966-License-Terms), [User Terms (rev. 2026-08-13)](https://help.elements.envato.com/hc/en-us/articles/360000629006) |

### 1.2 What this means for an automated bot

- **Automate Pexels, then Pixabay, then Coverr.** Ask Pexels for a free unlimited key early. Add a
  "Footage: Pexels / Pixabay / Coverr" credit line with logos to the Telegram preview card, which is our
  app UI. That meets Pexels' and Coverr's API attribution requests and the Pixabay "show where they're from"
  rule. Credits in post descriptions are optional under the content licenses.
- **Download only clips you actually use or shortlist.** Pixabay forbids systematic mass downloads and
  Pexels forbids replicating its core service. Keeping a private library of clips we used, for reuse in
  later projects, fits that. Mirroring their catalog doesn't.
- **Keep license provenance on every asset**: source, ID, page URL, license name and URL, download date,
  and restrictions. Pixabay's trademark rule and Pexels' people rules matter for B-roll, so the vision
  check in section 2.2 also rejects visible logos and brands.
- **Paid catalogs belong in a human-in-the-loop inbox.** If Rye subscribes to Artlist or Envato, he
  downloads clips by hand into an R2 inbox folder (or sends them to the bot). The library indexes them
  with license = `artlist-social`/`envato-elements` and a project note. Envato in particular wants a
  license per project, so the bot should record which project each Envato clip was licensed for.
- **YouTube Content ID / reused-content risk [unverified]:** free stock clips are sometimes claimed by
  third parties on YouTube. B-roll inside original commentary is normally fine under YouTube's
  reused-content policy, but I couldn't verify current policy text in this session. Track claims in the
  usage table and blacklist claimed clips.

---

## 2. Automatic B-roll matching

### 2.1 How the commercial tools do it

| Tool | What it does | Footage source | Source |
|---|---|---|---|
| **OpusClip** (AI B-roll, plus a B-roll Suggestions API in early access) | Transcribes, extracts a **concept per segment**, and returns **insertion points with the transcript phrase, a concept tag, a recommended duration, a confidence score and license metadata**. It has a **minimum-gap** parameter to stop over-editing. With an internal library it checks **your own footage first**, falls back to stock, and reports moments where nothing matched | **Pexels** ("currently we source from Pexels"), plus Storyblocks/Getty (need a subscription), internal library, or AI-generated | [OpusClip blog, 2026-05-13](https://www.opus.pro/blog/b-roll-suggestions-api), [OpusClip AI B-roll](https://www.opus.pro/es-es/ai-b-roll), [Tubefilter 2023-11-02](https://www.tubefilter.com/2023/11/02/opusclip-b-roll-tool/) |
| **Submagic** ("Magic B-rolls") | Inserts stock clips based on the transcript, placed automatically and editable | Stock only | [Magichour review](https://magichour.ai/blog/top-ai-b-roll-generators) **[third-party]** |
| **Captions / Mirage** ("AI Edit") | Pick a style, and one pass adds cuts, B-roll, music and transitions. There's also a chat editor ("Add b-roll"). Reviews call the B-roll "hit or miss" | Stock-style, plus generated B-roll on higher tiers (sources conflict) | [Captions](https://www.captions.ai/), [Tooliverse review 2026](https://tooliverse.ai/tools/captions) **[third-party]** |

The OpusClip API spec is the clearest public design to copy: phrase, concept, duration, confidence and
license per insertion, a minimum gap, and own library first. That is the shape of the moment plan in
section 7.

### 2.2 Pipeline pieces

**a) Transcript to queries (LLM).** Claude (already in the stack through the Agent SDK) reads the
Deepgram words of the cut and emits moments: `{t_start, t_end, phrase, concept, literal_queries[3],
abstract_queries[2], kind: broll|graphic|map|none, mood, avoid[], priority}`. Stock sites search
keywords, not semantics, so short concrete nouns work best: "woman praying candle", not "a feeling of
devotion" **[unverified best practice]**. The abstract queries feed embedding search against our own
library.

**b) Candidate ranking with embeddings.** Independent benchmark (Mixpeek, published 2026-03-12, updated
July 2026), [link](https://www.mixpeek.com/blog/video-embedding-benchmark-2026):

| Model | Type | Text-to-video NDCG@10 |
|---|---|---|
| **Gemini Embedding 2** | API (free tier) | **0.769** |
| Marengo 2.7 (Twelve Labs) | API | 0.760 (partial run) |
| Mixedbread Wholembed v3 | API | 0.757 (partial run) |
| X-CLIP Base | open | 0.470 |
| **SigLIP 2 SO400M (8-frame average)** | open | **0.325** |
| InternVideo2 6B | open | 0.302 |

The author's conclusion: "Video is not a bag of frames". Frame-averaged CLIP/SigLIP is weak for
*video* retrieval. Note, though, that our ranking job is mostly "does this clip's thumbnail or keyframes
show X". SigLIP-style image-text matching is fine at that, but the Gemini embedding is cheap enough that
the open model only matters if we want zero API dependency. Open alternative with the strongest claimed
video score: **Qwen3-VL-Embedding** (2B/8B, Apache-2.0, 57.0 on MMEB-V2 video retrieval, vendor-reported)
([Mixpeek model guide](https://mixpeek.com/guides/video-embedding-models),
[arXiv 2601.04720](https://arxiv.org/abs/2601.04720v1)). Run either on Modal L4 at $0.80/hour (see
`compute-cost.md`).

**`gemini-embedding-2` prices** (paid standard tier, per 1M tokens): text $0.20; **image $0.45
($0.00012/image)**; audio $6.50 ($0.00016/s); **video $12.00 ($0.00079/frame)**; batch = half price; free
tier yes (not on batch). `gemini-embedding-001` (text-only) $0.15. Source:
[Gemini API pricing](https://aistudio.google.com/docs/pricing), accessed 2026-11-08. Output
dimensionality and Matryoshka truncation for embedding-2 are **[unverified]**. Pick one dimension
(768 suggested) and never mix.

**c) Vision rerank (final check).** For the top 3 candidates per moment, send 3-4 frames plus the phrase
to a cheap vision model, using pass/fail rubrics: literal match, no visible text/logos/brands, no
identifiable person in a negative or endorsing context, mood match, quality (blur, watermark). Use Gemini
**3.1 Flash-Lite** at $0.25/1M input tokens, or 2.5 Flash-Lite at $0.10
([pricing](https://aistudio.google.com/docs/pricing)), or Claude through the existing Agent SDK. Images
are about 258 tokens each ([video docs](https://aistudio.google.com/docs/video-understanding)), so 25
moments x 3 candidates x 4 frames is about 77k tokens, about **$0.02**.

### 2.3 Twelve Labs (Marengo / Pegasus)

- **Pricing changed in October 2026** (observed 2026-10-15): pay-as-you-go was retired for **Free $0 (3 GB),
  Plus $29/month or $290/year (50 GB), Pro $99/month or $990/year (200 GB, optional overage),
  Enterprise custom.** Indexing is no longer billed separately. Analyze, Embed and Search draw down a
  "Workload" allowance whose size **isn't published**. Existing customers migrate on 2027-01-04.
  Sources: [Twelve Labs pricing](https://www.twelvelabs.io/pricing),
  [UsagePricing change log](https://www.usagepricing.com/blueprint/activity/twelve-labs-2026-10-15-subscription-plans-replace-payg).
- **List and overage rates:** storage $0.065/GB-month; Analyze (**Pegasus 1.6**) video input $1.75/hour
  (about $0.029/min); Search (**Marengo 3.0**) $4 per 1,000 queries. Source:
  [Twelve Labs list price](https://www.twelvelabs.io/list-price).
- **Old pay-as-you-go, for reference:** indexing $2.50/hour ($0.042/min), embedding infrastructure
  $0.0015/min/month, search $4/1k ([UsagePricing](https://www.usagepricing.com/blueprint/activity/twelve-labs-2026-10-15-subscription-plans-replace-payg)).
- **Verdict:** best-in-class managed "search my footage" (Marengo is near-perfect on hard negatives in the
  Mixpeek test). But storage counts original upload size, so **upload 360p proxies, not masters**: 50 h at
  about 0.5 Mbps is about 11 GB, which fits Plus. It adds a $29/month subscription with an unknown
  workload cap, and the index lives outside our DB. Keep it as plan B if the Gemini route's quality isn't
  good enough.

### 2.4 Gemini video understanding (for indexing Rye's footage)

From the [video understanding docs](https://aistudio.google.com/docs/video-understanding) (accessed
2026-11-08):
- Sampling is 1 fps by default (custom `fps` allowed). About **100 tokens/s at low media resolution**
  (66 tokens/frame) and about 300 at high, plus **32 tokens/s of audio**.
- Up to 3 h of video per request at low resolution with a 1M-token context. Timestamps can be referenced
  as `MM:SS`. `start_offset`/`end_offset` clipping works. File API takes up to 20 GB paid, 2 GB free.
  Public YouTube URLs are supported (preview, free).
- **Cost to describe 1 hour of footage** at low resolution is about 475k input tokens. That's about $0.05
  on `gemini-2.5-flash-lite` ($0.10/1M) or about $0.12 on `gemini-3.1-flash-lite` ($0.25/1M), plus
  output tokens ($0.40 / $1.50 per 1M). Note `gemini-2.5-flash` and `2.5-pro` are deprecated on
  2026-12-01; 2.5-flash-lite is still listed. `gemini-3.8-flash` costs $0.75 in / $3.75 out until
  2026-12-31, then doubles ([pricing](https://aistudio.google.com/docs/pricing)).
- Earlier research (`clip-mining.md`) already uses Flash-Lite for clip scoring, so this reuses an existing
  dependency.

### 2.5 "Search my footage": our own indexed library

Design, using Rye's past footage and his own B-roll:
1. **Ingest:** Rye forwards clips to the bot or drops them in an R2 inbox, and past footage is
   bulk-imported once. Make a **360p proxy** and a **keyframe per shot** with ffmpeg on Railway CPU (scene
   detection via `scdet`, as in the prior research).
2. **Describe:** Gemini Flash-Lite returns per-shot JSON: `{t_start, t_end, description, objects, people
   (Rye / other / none), location, shot_type (wide/medium/close/insert), camera_motion, light, mood,
   on-screen text, quality flags}`.
3. **Embed:** one `gemini-embedding-2` **image** embedding per keyframe, plus one **text** embedding of
   the description. Optionally one video embedding per shot (about $0.00079 x frames; at 1 fps a 5 s shot
   is about $0.004).
4. **Also index the speech**: Deepgram transcript words on Rye's own talking footage make his old talks
   searchable by what he said, as well as by what's visible.
5. **Search:** hybrid. Vector cosine over keyframe and description vectors, MySQL `FULLTEXT` over
   description and tags, then filters (orientation, duration, people=none for neutral B-roll, never-used
   recently).

One-off cost for **50 hours** of past footage (about 900 shots/hour, so about 45k shots):

| Step | Estimate |
|---|---|
| Flash-Lite description, low resolution (3.1 Flash-Lite input, about 23.8M tokens) | about $6 |
| Description output (about 60 tokens/shot, 2.7M tokens at $1.50/1M) | about $4 |
| Keyframe image embeddings (45k x $0.00012) | about $5.40 |
| Description text embeddings (about 3M tokens x $0.20/1M) | about $0.60 |
| **Total** | **about $15-20**, or about $8-10 with the batch API |
| Proxies (about 11 GB) in R2 | about $0.17/month at R2's $0.015/GB-month **[R2 price from training knowledge]** |
| Masters (1080p phone at about 20 Mbps, about 9 GB/h, 450 GB) | about $6.75/month. Keep masters only for footage marked "keep" |

---

## 3. Graphics

### 3.1 HyperFrames catalog (the default source)

HyperFrames (Apache-2.0, 81.1k GitHub stars as of 2026-11-08) has `npx hyperframes add <block>`, which
installs catalog blocks as **editable source** (about 450 blocks per the registry skill). It supports
GSAP, CSS, **Lottie, Three.js**, Anime.js, WAAPI and custom frame adapters
([repo](https://github.com/heygen-com/hyperframes)). The catalog index lists **449 pages**
([llms.txt](https://hyperframes.heygen.com/llms.txt),
[catalog index](https://hyperframes.heygen.com/_llms/catalog/catalog.txt)). Categories include 3D,
Carousels, Text & captions (Captions / Typography / Lower Thirds), Code, Transitions (Shader/CSS), Data &
charts, Cursors, Motion & effects (incl. Camera), and Surfaces (Texture). Picks relevant to Rye:

| Need | Catalog items |
|---|---|
| Short-form captions | `caption-highlight` ("red background sweep behind each active word, TikTok-style"), `caption-pill-karaoke`, `caption-kinetic-slam` (full-screen single word), `caption-editorial-emphasis` (dual font, size contrast), `caption-emoji-pop`, `caption-parallax-layers` (behind-subject text), `caption-weight-shift` |
| Kinetic typography / emphasis beats | `headline-slam`, `kinetic-center-build`, `kinetic-type-swap`, `line-swap`, `marker-highlight` (hand-drawn stroke on cue), `vox-annotate` (Vox-style marker plus callout), `mk-callout-highlight` (word sweep driven by one scalar, syncable to VO), `mk-emphasis-type` (huge low-contrast word behind subject), `per-word-rise`, `soft-blur-in`, `char-slam-explode`, `morph-text` |
| Stats / numbers | `number-wheel` (rolling digit counter), `pull-back-reveal`, data/chart blocks |
| Maps | `world-map` (D3 Natural Earth, country reveal, rotating globe inset), `us-map`, `us-map-bubble`, **`us-map-flow`** (animated arcs between cities), `us-map-hex`, `spain-map` |
| 3D | `extruded-logo` (beveled 3D letters, chrome/gold/matte), `code-3d-extrude` (true WebGL), orbit/vision carousels (3D image rings), `perspective-marquee`, `frost-sequence-camera-orbit` |
| Lower thirds | 11 variants (`lt-clean-bar`, `lt-kicker-name`, `lt-mask-reveal`, `lt-soft-pill`, etc.), `news-ticker` |
| Social / CTA | `x-follow-card` (social follow card). The repo README cites an `instagram-follow` block |
| Texture / finishing | **`grain-overlay`** (animated film grain), `grain-field`, `light-leak`, `organic-light-leak-overlay`, `texture-mask-text` (66 masks from ambientCG), `camcorder-hud` |

Render path (see `hyperframes.md`): transparent **PNG sequence** is the cheapest alpha format (about 60 s
wall for a 15 s overlay on one worker), composited by ffmpeg.

**Which kinetic patterns "perform"**: I found no verified engagement data in this session. The catalog
names above mirror the styles the market converged on: word-by-word highlight, single-word slam, keyword
emphasis with size or color contrast, and emoji pops. Treat performance as a hypothesis for the
learning loop (`learning-loop.md`): A/B two caption styles across pieces and keep what wins.

### 3.2 LottieFiles

- **License:** free public animations are under the **Lottie Simple License**. You may copy, modify,
  publish and display them, **including for commercial purposes**. Attribution is optional ("strongly
  encouraged"). **You may not collect or compile files to build a similar or competing service.**
  Some creators add their own terms, so check each animation page. Premium animations come with a
  commercial license on paid plans. Note the "Commercial Use Policies" page: Free/Individual *platform
  plans* don't permit commercial use of LottieFiles' tools, but public animations fall under the Simple
  License. Sources: [Lottie Simple License](https://lottiefiles.com/page/license),
  [help: commercial use](https://help.lottiefiles.com/hc/en-us/articles/900002438343-Can-I-use-a-free-animation-on-Lottiefiles-for-commercial-business-use),
  [Commercial Use Policies](https://help.lottiefiles.com/commercial-use-guide), accessed 2026-11-08.
- **API:** I couldn't confirm a current public search API, its rate limits or its terms
  ([docs.lottiefiles.com](https://docs.lottiefiles.com/) shows only runtimes and players)
  **[unverified]**. Plan: curate a few dozen animations by hand (icons, arrows, sparkles, checkmarks,
  hearts) into the library rather than searching LottieFiles live. That also stays clear of the "compile
  a competing service" clause.
- **Headless rendering**, best first:
  1. **Inside HyperFrames** via its Lottie adapter. It's deterministic and seeks per frame, gives alpha
     PNG output, and needs no new tooling.
  2. `@remotion/lottie` in the Remotion backup path **[unverified this session]**.
  3. `puppeteer-lottie` (headless Chrome + lottie-web, transparent PNG sequence by default, but last push
     July 2023, so stale) ([readme](https://github.com/TheJizel/puppeteer-lottie/blob/master/readme.md)).
  4. `lotio` (Skia-based, pipes frames to ffmpeg, macOS-first install)
     ([docs](https://matrunchyk.github.io/lotio/cli.html)).
  ThorVG and rlottie CLIs are **[unverified]**.

### 3.3 Remotion templates (backup path)

Free for individuals and companies of **up to 3 employees**. 4+ need a Company License ("Creators"
$25/seat/month; "Automators" quoted at $0.01/render with a $100/month minimum by a third party)
([license FAQ](https://www.remotion.dev/docs/license/faq),
[AutoAE explainer, Oct 2026](https://autoae.online/blog/is-remotion-free)). Remotion's official **map
animation docs** use **MapLibre GL + Turf.js** (route line reveal via Turf slicing, camera via
`calculateCameraOptionsFromTo()`), recommend `--gl=angle` and **concurrency 1** for WebGL, and ship a
MapLibre example on the **OpenFreeMap** style with no token
([Remotion maps docs](https://www.remotion.dev/docs/maps)). See `remotion.md` for the rest.

### 3.4 Map / route animations

| Option | Fit | Notes |
|---|---|---|
| HyperFrames `world-map` / `us-map-flow` | Country highlights and city-to-city arcs, SVG + GSAP, no tiles | Easiest, no tile licensing |
| D3 + Natural Earth inside a HyperFrames composition | Custom route lines on a stylized world/region map | Natural Earth is public domain **[training knowledge]** |
| MapLibre + OpenFreeMap (Remotion example pattern) | Real street/terrain map with a camera fly-along | Needs **"© OpenStreetMap contributors"** on screen (ODbL) **[training knowledge, verify]**. Drive every frame from the timeline, never `easeTo()` |
| MapTiler SDK `AnimatedRouteLayer`, Mapbox GL route animations | Polished cinematic routes | Commercial tile terms and pricing **[unverified]** ([MapTiler](https://docs.maptiler.com/sdk-js/api-reference/classes/AnimatedRouteLayer/), [Mapbox blog](https://mapbox.com/blog/building-cinematic-route-animations-with-mapboxgl)) |

Recommendation: use stylized D3/SVG maps in HyperFrames for 90% of uses (they look on-brand and carry no
license risk). Use MapLibre only when a real place has to be recognizable.

### 3.5 3D (Three.js, Spline)

- **Three.js** is a first-class HyperFrames frame adapter, and the catalog already has extruded 3D type,
  3D carousels and WebGL code slabs (3.1). For "simple renders" (a rotating logo, a floating word, a
  sacred-geometry object) write a Three.js scene in a composition.
- **Spline**: I couldn't verify whether its web runtime can be seeked frame by frame headlessly, or its
  export license **[unverified]**. Avoid it for automated renders. If Rye designs something in Spline,
  export it as GLB and load it in Three.js **[GLB export: training knowledge]**.

---

## 4. Finishing

### 4.1 AI upscaling: only when needed

Pexels and Pixabay give 4K/FHD and Rye shoots on a phone, so most clips need **no upscaling**. Use it for
720p-or-lower stock, old footage, and AI-generated clips.

| Tool | License | Speed / hardware | Price | Source |
|---|---|---|---|---|
| **Real-ESRGAN** (`inference_realesrgan_video.py`, ncnn-vulkan portable binaries) | **BSD-3-Clause** | GAN, per frame. The ncnn build needs no CUDA. Last binary release v0.2.5.0 (2022-04-24). Per-frame GANs can flicker **[training knowledge]** | Free, GPU time only (Modal L4 $0.80/h) | [GitHub](https://github.com/xinntao/Real-ESRGAN) |
| **FlashVSR** v1.1 | **Apache-2.0** | About **17 fps at 768x1408 on one A100**, built for **4x**. Community forks claim 8-24 GB GPUs | fal endpoint **$0.0005/megapixel** (w x h x frames), but **marked deprecated** | [GitHub](https://github.com/OpenImagingLab/FlashVSR), [fal](https://fal.ai/models/fal-ai/flashvsr/upscale/video) |
| **SeedVR2** (3B/7B, one-step diffusion) | **Apache-2.0** | Heavy: **1x H100-80G handles 100 frames at 720x1280. 1080p/2K needs 4x H100.** Can oversharpen lightly degraded input. ComfyUI GGUF/block-swap builds run at less than 24 GB (community) | fal **$0.001/megapixel**, so a 1080x1920 30 fps minute (3,732 MP) costs **about $3.73**. WaveSpeed **$0.03/s at 1080p, $0.05/s at 4K** (about $1.80 / $3.00 per minute, 5 s minimum) | [GitHub](https://github.com/ByteDance-Seed/SeedVR), [fal](https://fal.ai/models/fal-ai/seedvr/upscale/video), [WaveSpeed](https://wavespeed.ai/docs/docs-api/wavespeed-ai/seedvr2-video) |
| **Topaz Video API** | Proprietary | Cloud | Credits. **Precision upscale = 2 credits/gigapixel** (720p to 1080p about **13 credits/min**, 1080p to 4K about 29/min). **Generative upscale 1080p about 1.15 credits/s (about 69/min), 4K about 2.52/s.** Credit price about **$0.066-0.10** (plans of 500 credits for $50 and 3,000 for $240 reported 2026-10-20; top-up maths implies $0.066). **No free tier or sandbox.** Enterprise from $1,000/month | [Topaz video model pricing](https://developer.topazlabs.com/getting-started/model-pricing/video-models.md), [Topaz FAQ](https://developer.topazlabs.com/getting-started/faqs.md), [Wireflow review 2026-10-20](https://www.wireflow.ai/blog/topaz-upscale-api) |

So Topaz Precision costs about **$0.86-1.30 per minute** and Generative (Starlight-class) about
**$4.60-6.90 per minute**. Note that fal's "megapixel of video data" doesn't say whether it means input
or output pixels **[ambiguous]**. Budget on output.

Recommendation: **Real-ESRGAN (x2) on Modal as the default upscaler for small stock clips** (B-roll
shots are short, so GPU seconds are tiny). Try FlashVSR self-hosted if flicker shows. Pay for SeedVR2 or
Topaz only for hero shots.

### 4.2 Frame interpolation

- **Practical-RIFE**, **MIT**. Latest model 4.26 (2024-09-21), with 4.25 recommended as default and
  4.25.lite on 2024-10-20. `--multi=2/4`. Use `--scale=0.5` for 4K
  ([GitHub](https://github.com/hzwer/Practical-RIFE)). It's also available as `rife-ncnn-vulkan` and
  VapourSynth-RIFE.
- Use it for **slow-motion B-roll**: a 30 fps clip at 2x RIFE becomes 60 fps, then gets slowed to 50%.
  Better: prefer stock already shot at 50/60 fps (Pexels `video_files[].fps`).
- Topaz Chronos: 1 credit per generated gigapixel. Apollo/Aion slow-motion runs 2-8x that
  ([Topaz pricing](https://developer.topazlabs.com/getting-started/model-pricing/video-models.md)).
- ffmpeg `minterpolate` is CPU-only and prone to artifacts **[training knowledge]**. It's fine only as a
  no-GPU fallback.

### 4.3 Film grain and LUTs

- **Cost in ffmpeg** is already measured in `editing-studio-quality.md`: `lut3d` at crop resolution
  followed by `format=yuv420p` costs about 86 CPU-s per minute. Cheaper still is per-clip `eq+lutyuv`.
- **Make our own brand LUT** (`.cube`, generated as in `bench/gen_cube.py`) so there are no license
  questions, and apply it to **all B-roll** so stock from five sources looks like one film.
- **Grain:** use HyperFrames `grain-overlay` in the graphics layer, or ffmpeg's `noise` filter
  (`noise=alls=8:allf=t+u`), or a pre-rendered grain plate blended on top **[ffmpeg flags: training
  knowledge]**.
- **Free LUT packs: read each license.** Findings: FreeVisuals says its free LUTs are free for personal
  and commercial use including YouTube, with no attribution (site claim)
  ([FreeVisuals](https://www.freevisuals.net/free-luts)). Many free packs (Etsy, Payhip) allow commercial
  use but **forbid redistribution**, which is fine for internal use. Cinecom's free pack is **personal-use
  only** ([Gumroad](https://cinecom.gumroad.com/l/LookPack)). I couldn't verify IWLTBAP, Lutify,
  RocketStock, Ground Control or the RawTherapee film-simulation HaldCLUTs before the search budget ran
  out **[unverified]**. ffmpeg's `haldclut` filter can apply HaldCLUTs directly.

### 4.4 Auto-reframing to 9:16

Fully designed in `editing-studio-quality.md` §1. In short: YuNet (MIT) face tracks at 5 fps, plus
Deepgram speaker-to-mouth-motion correlation, plus an AutoFlip-style dead-zone camera emitted as a
`sendcmd` file. Google AutoFlip itself is legacy (support ended 2023-03-01), and ClipsAI is stale. What's
new for B-roll:
1. **Prefer native portrait stock** (`orientation=portrait` on Pexels). Filter Pixabay by width < height.
2. For landscape stock, **pick one static crop per clip** at ingest. Use the vision model from 2.2c to
   return the subject's x-center on 3 frames and take the median. Fall back to center, or "blur-fill"
   (fit plus blurred background) when no subject sits inside a 9:16 window. A slow Ken-Burns pan
   (`zoompan` or `crop` with `sendcmd`) hides a static crop on wide shots.
3. Store the chosen crop in the asset row so reuse is free.

---

## 5. Where B-roll comes from (routing order)

1. **Rye's own footage** (most authentic). Search the library with "people=none" for neutral B-roll or
   "people=Rye" for self-insert shots.
2. **Previously used stock** in our library (already licensed, graded and cropped).
3. **Live stock search:** Pexels, then Pixabay, then Coverr.
4. **Graphic instead of footage:** numbers go to `number-wheel`, places to a map block, lists or
   contrasts to kinetic type, abstract ideas to a Lottie or 3D element.
5. **AI-generated clip** (another research track) for abstract or spiritual concepts stock can't show.
6. **Nothing:** keep Rye on camera. Not every line needs B-roll.

---

## 6. Content library design

### 6.1 Storage layout (R2)

```
library/{asset_id}/master.{ext}         original download / upload (only if kept)
library/{asset_id}/mezz_1080x1920.mp4   graded, cropped, 30 fps, ready to overlay
library/{asset_id}/proxy_360.mp4        for indexing / previews / Twelve Labs if used
library/{asset_id}/kf/{segment_id}.jpg  keyframes
library/{asset_id}/alpha/               PNG seq / ProRes 4444 for graphics with alpha
inbox/{yyyy-mm-dd}/...                  Rye's manual drops (Artlist/Envato/own B-roll)
```

### 6.2 Tables (MySQL via Drizzle; sketch)

| Table | Key columns |
|---|---|
| `assets` | `id, kind (own_footage, stock_video, stock_photo, lottie, hf_block, generated_video, generated_image, music, lut), source (pexels, pixabay, coverr, artlist, envato, rye, gemini, ...), source_id, source_page_url, license_code, license_url, attribution_text, attribution_required, commercial_ok, restrictions (json: no_trademarks, no_negative_people, per_project), licensed_project_id, width, height, fps, duration_ms, orientation, has_alpha, codec, sha256, phash, r2_master, r2_mezz, r2_proxy, crop_x, created_at, downloaded_at, status (candidate, kept, rejected, claimed)` |
| `segments` | `id, asset_id, t_start_ms, t_end_ms, keyframe_r2, description, tags (json), people (none, rye, other), shot_type, camera_motion, mood, location, onscreen_text, quality, transcript` (own footage) |
| `embeddings` | `id, owner_type (segment, asset, query), owner_id, model ('gemini-embedding-2@768'), modality (image, text, video), vec VECTOR(768), created_at`. Unique on `(owner_type, owner_id, model, modality)` |
| `usages` | `id, asset_id, segment_id, project_id, piece_id, out_t_start_ms, platform, published_url, approved_by_rye, swapped_out, perf_json` |
| `search_cache` | `source, query_norm, params_hash, response_json, fetched_at, expires_at` (Pixabay's 24 h cache rule; also saves Pexels quota) |
| `broll_moments` | `id, project_id, t_start_ms, t_end_ms, phrase, concept, queries (json), kind, chosen_asset_id, score, confidence, status` |

Dedupe on `sha256` (exact) and a perceptual hash (near-duplicates across sources, since the same
contributor often uploads to Pexels and Pixabay) **[approach; library choice unverified]**.

### 6.3 Where the vectors live: cost and fit

| Option | Fit for us | Cost | Notes / source |
|---|---|---|---|
| **MySQL `VECTOR(768)` + ranking in Node** | Zero new infra, same DB, transactional with asset rows | $0 extra | `VECTOR(N)` holds up to 16,383 float32 values, but **`DISTANCE()` "is available only for users of MySQL HeatWave on OCI and MySQL AI; it is not included in MySQL Commercial or Community distributions"**, and the docs mention no vector index ([MySQL VECTOR type](https://dev.mysql.com/doc/refman/9.4/en/vector.html), [vector functions](https://dev.mysql.com/doc/refman/9.4/en/vector-functions.html)). So read candidate vectors (pre-filtered by kind/orientation/duration) and compute cosine in Node. 50k x 768 float32 is about 150 MB if all held in memory; the scan is tens of ms **[estimate]**. Check that Railway's MySQL is 9.x before using `VECTOR`; otherwise store a `VARBINARY(3072)` blob **[Railway MySQL version unverified]** |
| **Cloudflare Vectorize** | Same vendor as R2, serverless, with metadata filters. Called from Node over the HTTP API | Free: 30M queried dims/month, 5M stored dims. Paid (Workers Paid): 50M queried and 10M stored dims included, then **$0.01 per 1M queried dims** and **$0.05 per 100M stored dims**. Examples: **50k vectors x 768, 200k queries = $1.94/month; 250k x 768, 500k queries = $5.86/month** | [Vectorize pricing](https://developers.cloudflare.com/vectorize/platform/pricing/). Workers Paid base fee of $5/month **[training knowledge]** |
| **pgvector on Railway Postgres** | Real ANN (HNSW), SQL joins | A second always-on DB service on Railway, roughly a few $/month at idle **[unverified]** | Splits asset metadata (MySQL) from vectors (Postgres). Only worth it if we outgrow brute force and want SQL-side filtering |
| Hosted (Pinecone, Turbopuffer, Qdrant Cloud, Mixpeek) | Overkill at our scale | Not verified this session | **[unverified]** |

**Recommendation:** MySQL rows plus Node brute force now. Our scale is tens of thousands of segments, not
millions. Move to **Vectorize** when it passes about 200k vectors or query latency hurts. Keep the
`embeddings` table as the source of truth so the index can be rebuilt anywhere.

---

## 7. Recommended stack and the "B-roll station"

### 7.1 Stack

| Layer | Pick | Fallback |
|---|---|---|
| Moment planning | Claude via Agent SDK (existing) | Gemini 3.1 Flash-Lite |
| Stock search | **Pexels** (unlimited key with attribution), **Pixabay**, Coverr | Manual Artlist/Envato inbox |
| Library index | Gemini Flash-Lite shot descriptions + **`gemini-embedding-2`** (keyframe image + description text) | Qwen3-VL-Embedding-2B / SigLIP 2 on Modal; Twelve Labs Plus ($29/month) for top quality |
| Vectors | MySQL `embeddings` + Node cosine | Cloudflare Vectorize |
| Vision rerank / QA | Gemini Flash-Lite or Claude (images) | n/a |
| Graphics | HyperFrames catalog blocks + curated Lottie + Three.js, transparent PNG sequence composited by ffmpeg | Remotion (free at 3 or fewer employees) |
| Maps | HyperFrames `world-map`/`us-map-flow`, D3 + Natural Earth | MapLibre + OpenFreeMap (OSM credit) |
| Upscale | Real-ESRGAN x2 on Modal L4 (only for clips under 1080 px) | FlashVSR self-hosted; SeedVR2 (WaveSpeed/fal) or Topaz for hero shots |
| Interpolation | RIFE 4.25 on Modal (slow-mo) | Prefer 50/60 fps stock |
| Look | Brand `.cube` + grain on all B-roll | HyperFrames `grain-overlay` |
| Reframe | `editing-studio-quality.md` algorithm; static subject crop for stock | Blur-fill |

### 7.2 B-roll station, step by step

Input: the cut timeline from the cut station plus Deepgram word timings.
Output: an overlay EDL and graded mezzanine clips in R2.

1. **Plan moments (Claude).** Feed in the cut's words with timestamps, the piece type (short or long),
   and brand rules. Get back moments `{t_start, t_end, phrase, concept, kind, literal_queries[3],
   abstract_queries[2], mood, avoid[], priority}`. Rules to start with (tune them in the learning loop):
   - keep Rye's face on screen for the hook, roughly the first 2 s **[heuristic]**;
   - leave at least 4-6 s between inserts (OpusClip exposes a "minimum gap" for this reason);
   - inserts last 1.5-4 s and snap to word boundaries;
   - don't cover the punchline;
   - mark `kind=graphic` for numbers, places, lists and quotes.
2. **Route** each moment through section 5's order: own library, used stock, live stock, graphic,
   generated, none.
3. **Retrieve candidates.**
   - **Library:** embed the abstract and literal queries as text (`gemini-embedding-2`), compute cosine
     against keyframe image and description vectors, blend with a `FULLTEXT` score, filter, take the
     top 20.
   - **Stock:** call Pexels with `orientation=portrait`, `size=medium` or above, and `per_page=15-30`
     for each literal query; call Pixabay the same way. Check `search_cache` first. Hard filters:
     duration of at least moment length + 0.5 s, height of at least 1080 for portrait (width of at least
     1920 if cropping landscape), not blacklisted, not used in the last N published pieces.
4. **Rank.** Embed each candidate's thumbnail and preview frames (Pexels `video_pictures`, Pixabay
   thumbnails) as images. Score = cosine(query, frames) + bonuses (native portrait, 4K, 50/60 fps,
   Rye's past approvals of this asset or contributor, brand color match) − penalties (used recently,
   swapped out before).
5. **Vision rerank (top 3).** Send 3-4 frames plus the phrase to the vision model and ask for pass/fail
   on: literal match, no logos/brands/text, no identifiable person in a negative or endorsing context,
   mood, no watermark or blur. Pick the best that passes. If none passes, fall back to a graphic or to
   nothing.
6. **Acquire and conform.**
   - Download **only the winner** (and maybe the runner-up).
   - Write the `assets` row with full license provenance.
   - ffmpeg: trim with handles, conform to 30 fps (RIFE if slow-mo is wanted), crop (stored `crop_x`),
     brand LUT + grain, encode the mezzanine.
   - Upscale only if under 1080 px.
   - Embed the asset's keyframes so the next project finds it in the library.
7. **Graphics moments:** fill HyperFrames block variables (number, label, place list), render a
   transparent PNG sequence, and add it to the overlay track.
8. **Place:** write an overlay EDL in output time: start each insert on the stressed word, lead with a
   2-3 frame J-cut, keep captions above B-roll, let audio stay Rye's. The existing ffmpeg compositor does
   the overlay in one pass with the captions and graphics layers.
9. **QA and review on Telegram:** take snapshot frames at each insert. The bot sends a contact sheet with
   per-insert buttons **Swap / Remove / Use my footage / Keep**. A swap pulls the next-ranked candidate
   (already scored, no new API calls). Show the "Footage: Pexels / Pixabay / Coverr" credit on the card.
10. **Learn:** record approvals, swaps, Content ID claims and post performance in `usages`. Boost
    approved assets and contributors and down-rank swapped ones. Over time the own library and used
    stock answer most moments, and live API calls drop.

Also, a direct command: `/find sunset over ocean` (or a voice note) runs step 3 against the library
only and returns the top 6 keyframes with timecodes: "search my footage".

### 7.3 Costs

**Per 3-minute source** (about 20-25 B-roll/graphic moments across all derived pieces):

| Item | Cost |
|---|---|
| Moment planning (Claude, existing SDK) | a few cents **[not priced this session]** |
| Stock API calls (about 100-150 requests, within Pexels 200/hour and Pixabay 100/min) | $0 |
| Query text embeddings | under $0.01 |
| Candidate frame embeddings (about 25 x 10 x 3 = 750 images x $0.00012) | about $0.09 |
| Vision rerank (about 77k tokens on 3.1 Flash-Lite) | about $0.02-0.05 |
| Conform/grade on Railway CPU (about 25 short clips) | about $0.01-0.05 (see `compute-cost.md`) |
| Graphics renders (HyperFrames PNG sequence, CPU) | cents |
| R2 storage for new mezzanines (about 0.75 GB) | about $0.01/month |
| Optional upscaling (Real-ESRGAN on Modal, a few clips) | about $0.01-0.10; SeedVR2/Topaz hero shot about $1-7/min |
| **Total** | **about $0.15-0.50**, excluding Claude tokens and paid upscaling |

**One-off:** index 50 h of Rye's footage for about $15-20 (section 2.5).

**Monthly fixed:** $0 on the recommended path. Optional extras:
- Twelve Labs Plus $29/month;
- Cloudflare Workers Paid, about $5/month **[training knowledge]**, if Vectorize grows past the free
  tier;
- Artlist or Envato subscription for a manual premium pool (prices not verified).

---

## 8. Build order (suggested)

1. `assets`/`segments`/`embeddings`/`usages`/`search_cache` tables, plus the R2 layout.
2. Pexels + Pixabay clients with caching, rate-limit handling (honor `X-Ratelimit-*` and 429s) and
   license capture. Apply for a Pexels unlimited key.
3. Moment planner prompt, then retrieve, embed-rank, vision-rerank and conform. Ship with stock only.
4. Own-footage ingest (proxy, scenes, Flash-Lite descriptions, embeddings) and `/find`.
5. Telegram swap UI and the learning signals.
6. Graphics routing to HyperFrames blocks (number-wheel, maps, kinetic type), plus a curated Lottie
   pack.
7. Upscale and RIFE on Modal, triggered only by low resolution or a slow-mo request.

---

## 9. Could not confirm / open questions

- **Search budget exhausted** mid-research. Not verified: licenses of IWLTBAP, Lutify, RocketStock and
  Ground Control LUTs and the RawTherapee HaldCLUT collection; Spline headless/export terms; the
  LottieFiles public API; MapTiler and Mapbox video terms; hosted vector DB prices; Railway Postgres and
  MySQL versions and prices; current Claude token prices.
- **Pixabay video orientation filter:** not seen in the docs extract.
- **Pixabay "real human requests" wording** vs a bot: the docs discourage large automated query volumes
  but allow raised limits for proper integrations. Caching and downloading only winners keeps us in the
  spirit. Consider emailing Pixabay.
- **Coverr paid tier price** is inconsistent ($4.20 vs $6), and its API rate limits aren't published.
- **Mixkit license text:** I couldn't read the full license pages. Third-party summaries say the Free
  license allows commercial/YouTube use and Restricted is non-commercial.
- **Shutterstock API** developer pages returned 403. Prices are from a third-party guide (Aug 2026).
- **Storyblocks API** is quote-only; no public number.
- **Twelve Labs** Workload allowances per plan aren't published.
- **`gemini-embedding-2`**: output dimensions and truncation options not confirmed. The per-frame video
  price is from the pricing page.
- **fal megapixel billing:** input vs output pixels is ambiguous. FlashVSR's fal endpoint is deprecated.
- **Topaz** self-serve plan prices come from a third-party review dated 2026-10-20; Topaz's own FAQ
  doesn't list them.
- **YouTube Content ID claims on free stock** and the current reused-content policy wording: not
  verified this session.
- **Kinetic typography performance data:** none verified. Treat it as a learning-loop experiment.
