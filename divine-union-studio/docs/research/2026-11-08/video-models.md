# Video generation models and how to reach them (research, 2026-11-08)

Track: text-to-video (T2V) and image-to-video (I2V) models, the aggregators and front-ends that resell them, and what a finished minute of generated video costs Divine Union Studio.

**How to read this.** Every fact has a source and a date. "Fetched 2026-11-08" means I read the page on research day, and the date is the day I read it, not the day the page was published. Rows marked **UNVERIFIED** come from secondary sources only, or I couldn't confirm them. Prices in this market change monthly, so re-check before you commit money.

**Research limits.** My web-search quota ran out partway through. After that I only fetched official pages directly. A few items stay unconfirmed (marked below): Kling's official API price list (the page is rendered in JavaScript and wouldn't load), the commercial terms of Kling, Alibaba, MiniMax, Runway and Luma, BytePlus availability in the US, and the full tool list of the Higgsfield MCP.

---

## 0. What changed since the brief was written

| Brief assumed | Reality on 2026-11-08 | Source |
|---|---|---|
| OpenAI Sora 2 is a leader | **Gone.** OpenAI announced the deprecation on 2026-03-24. The Videos API, `sora-2` and `sora-2-pro` were removed on **2026-09-24**, and no replacement is named. | developers.openai.com/api/docs/deprecations (fetched 2026-11-08) |
| Google Veo 3.x | **Being retired from the Gemini API.** The previews `veo-3.1-generate-preview`, `-fast-` and `-lite-` shut down **2026-10-22**. `veo-3.0-*-001` shut down 2026-06-30. The replacement is **`gemini-omni-1.2-flash`** (released 2026-11-05). fal says its Veo 3.1 endpoint "will be removed on November 17, 2026". Veo can still be reached through Replicate (`google/veo-3.1`) and the Runway API. The status of GA Veo on Vertex / "Gemini Enterprise Agent Platform" is **UNVERIFIED**. | aistudio.google.com/docs/deprecations (fetched 2026-11-08); fal.ai/models/fal-ai/veo3.1 (fetched 2026-11-08) |
| Seedance 2.5 | Released by ByteDance in late July 2026 (dates vary: 2026-07-31 per TechNode, 2026-08-07 per OpenRouter). It is the **#1 image-to-video model** on Artificial Analysis. | technode.com/2026/07/31/bytedance-launches-seedance-2-5-video-generation-model/ ; AA I2V board (fetched 2026-11-08) |
| Kling 2.x/3.x | **Kling 4.0 launched 2026-10-15**, with up to 30 s clips, 21:9 and reference inputs. Kling 3.0 / O3 (Omni) is still widely sold. | bernama.com/en/press/news.php?id=2622471 (2026-10-15); replicate.com/kwaivgi/kling-v4.0 (fetched 2026-11-08) |
| Wan 2.x open | **Wan 3.0** (2026-08-06 beta, GA 2026-08-24) is the **#1 text-to-video model**, but it is **closed weights**. The last open Wan flagship is still **Wan 2.2** (Apache 2.0, July 2025). | thenextweb.com/news/alibaba-wan3-video-model-after-share-sale (2026-08-24); AA T2V board (fetched 2026-11-08) |
| MiniMax Hailuo | Now called **MiniMax H3** ("Hailuo 3"), launched 2026-07-31. Base weights went to Hugging Face around 2026-08-03 under a restrictive license. A cheaper **H3 Max** tier is offered. | blog.segmind.com/minimax-h3-release-date-open-weights-and-api-pricing-explained/ (2026-08-03) |
| LTX-2 | **LTX-2.5** (released around 2026-08-11) has open weights under the LTX-2.x Community License: free for companies under $10M revenue. | huggingface.co/Lightricks/LTX-2.5-Diffusers (fetched 2026-11-08) |
| HunyuanVideo | Still **HunyuanVideo 1.5** (8.3B, weights 2025-11-20). I found no 2.0. It is outclassed by the models above. | huggingface.co/tencent/HunyuanVideo-1.5 (fetched via search 2026-11-08) |
| New entrants not in the brief | FLUX 3 / FLUX 3 Max video (Black Forest Labs), HeyGen Video 1, Utopai X (no API), Gemini Omni Flash, SkyReels V4, Grok Imagine Video 1.5. Several rank near the top. | AA T2V/I2V boards (fetched 2026-11-08) |

---

## 1. Quality standing: Artificial Analysis Video Arena (v2.1)

Source: artificialanalysis.ai/video/leaderboard/text-to-video and /image-to-video, both fetched 2026-11-08. The boards are labelled "AA-Video-T2V v2.1" and "AA-Video-I2V v2.1" with no update date. The newest models listed are from October 2026. The default board scores video **with audio**. Elo comes from blind pairwise votes, with about ±15 points at 95% confidence, so models within ~15 points are tied. Kling 3.0 1080p Pro is fixed at 1000 as the anchor. "$/min" is AA's price for one minute on the creator's own API at the benchmark settings (1080p where offered).

### Text-to-video (with audio)

| # | Model | Elo | AA $/min | ≈ $/s |
|---|---|---|---|---|
| 1 | Wan 3.0 (Alibaba) | 1172 | $12.00 | $0.20 |
| 2 | Utopai X | 1167 | no API | n/a |
| 3 | MiniMax H3 (768p) | 1160 | $4.80 | $0.08 |
| 4 | FLUX 3 Max (BFL, via fal) | 1156 | $4.35 | $0.07 |
| 5 | Seedance 2.5 (ByteDance) | 1155 | $34.12 | $0.57 |
| 6 | HeyGen Video 1 | 1152 | $2.40 | $0.04 |
| 7 | MiniMax H3 Max | 1145 | $9.60 | $0.16 |
| 8 | FLUX 3 | 1138 | $17.40 | $0.29 |
| 9 | SkyReels V4 | 1137 | $21.00 | $0.35 |
| 10 | Seedance 2.0 | 1135 | $22.45 | $0.37 |
| 12 | Gemini Omni Flash 1.1 | 1127 | $9.12 | $0.15 |
| 17 | Wan 2.7 | 1034 | $9.00 | $0.15 |
| 19 | Kling 3.0 Omni 1080p Pro | 1021 | $8.40 | $0.14 |
| 20 | Kling 3.0 1080p Pro | 1000 | $10.08 | $0.17 |
| 23 | Veo 3.1 | 963 | $24.00 | $0.40 |
| 24 | Veo 3.1 Fast | 956 | $7.20 | $0.12 |
| 26–27 | LTX-2.5 Fast / Pro | 942 / 941 | $7.80 / $10.20 | $0.13 / $0.17 |

**Not on the with-audio board:** Sora (retired), Runway Gen-4.5 and Luma Ray (no native audio), Kling 4.0 (too new or not benchmarked), Gemini Omni 1.2 (released 2026-11-05) and HunyuanVideo. On the silent T2V board the top three are HeyGen Video 1 (1144), MiniMax H3 Max (1138) and Utopai X (1136), per the AA page FAQ. I could not read the full silent board.

### Image-to-video (with audio)

| # | Model | Elo |
|---|---|---|
| 1 | **Seedance 2.5** | **1158** |
| 2 | Utopai X | 1149 |
| 3 | Seedance 2.0 | 1137 |
| 4 | MiniMax H3 (768p) | 1133 |
| 5–6 | HeyGen Video 1 / SkyReels V4 | 1123 |
| 10 | Wan 3.0 | 1109 |
| 14 | FLUX 3 Max | 1067 |
| 16 | Gemini Omni Flash 1.1 | 1045 |
| 20 | Kling 3.0 Omni 1080p Pro | 1004 |

Takeaway: for image-to-video, which is how a studio pipeline works (keyframe plates first, then animate), **Seedance 2.5 is the clear leader**. Wan 3.0 leads text-to-video. MiniMax H3 and FLUX 3 Max give the best quality per dollar.

---

## 2. Model capability matrix

"Refs" means reference images, video or audio used for character and location consistency. "F/L" means first-frame plus last-frame control.

| Model | Max clip | Max res | 9:16 | 21:9 | Native audio / dialogue | Refs | F/L frame | Source (fetched / dated) |
|---|---|---|---|---|---|---|---|---|
| **Seedance 2.5** | 4–30 s (24 fps) | 1080p official (BytePlus since ~Oct 14). **720p max on fal**. Native 4K only for selected enterprise customers (announced Oct 23). | Yes | **Likely**: fal lists 7 ratios, and 2.0's seven included 21:9. **UNVERIFIED for 2.5** | Yes. Dialogue in quotes comes back lip-synced, at no extra cost. | Up to **30 images + 10 videos + 10 audio** (50 total) | Yes (`end_image_url` / `last_frame_image`) | fal.ai/learn/tools/how-to-access-seedance-2-5-on-fal; fal.ai/learn/devs/seedance-2-5-vs-seedance-2-0 (2026-08-18); replicate.com/bytedance/seedance-2.5; cellcog.ai/blog/seedance-2-5-pricing/ (updated 2026-10-23) |
| **Wan 3.0** (closed) | 2–30 s | 1080p | Yes | **No** (fal enum: adaptive, 16:9, 4:3, 1:1, 3:4, 9:16) | Yes. Multilingual voice with synced micro-expressions. | Up to **10 images, 5 videos (≤15 s total), 5 audio** | Yes on Alibaba Model Studio (first-last-frame I2V). Not shown on fal's reference endpoint. | fal.ai/models/alibaba/wan-3.0/reference-to-video/llms.txt; alibabacloud.com/help/en/model-studio/wan3-0-video (fetched 2026-11-08) |
| **Kling 3.0 / O3 (Omni)** | 3–15 s | 1080p (4K tier exists) | Yes | No on fal T2V (16:9, 9:16, 1:1) | Yes. Chinese or English voice, with an optional "voice control" tier. | O3/Omni: element and reference images plus video refs. Details **UNVERIFIED**. | Yes on I2V (per resellers) | fal.ai/models/fal-ai/kling-video/v3/pro/text-to-video/llms.txt (fetched 2026-11-08) |
| **Kling 4.0** | 3–30 s | 1080p via API. 4K and 10-bit HDR announced but "coming soon". | Yes | **Yes** | Stereo audio and multilingual lip-sync per secondary sources. Replicate page silent. **UNVERIFIED** | Up to **10 images + 5 videos** | Yes: start, middle and end images | replicate.com/kwaivgi/kling-v4.0 (fetched 2026-11-08); bernama.com press 2026-10-15 |
| **Gemini Omni 1.2 Flash** (replaces Veo on the Gemini API) | 3–15 s. Extend to 30 s total. | 720p native. 1080p and 4K are **upscaled**. | Yes | **No** (16:9, 9:16 only) | Yes. Native synced audio. Dialogue supported on extensions. | Up to **6 images (max 3 per character, 2 characters)** + up to 3 motion clips of ≤3 s | Yes (F/L interpolation, 3–10 s only) | aistudio.google.com/docs/omni; blog.google … introducing-gemini-omni-1-2-flash (2026-11-05) |
| **Veo 3.1** (sunsetting) | 8 s. fal extend endpoint goes to ~148 s. | 4K | Yes | No | Yes | `reference-to-video` endpoint | Yes (`first-last-frame-to-video`) | fal.ai/models/fal-ai/veo3.1 (fetched 2026-11-08) |
| **MiniMax H3 (Hailuo 3)** | 4–15 s | **2K** native via API. Open base is 768p. | Yes | **Yes** | Yes: dialogue, SFX and ambience in one pass | Up to **5 reference images** | Yes (`last_frame_image`) | blog.segmind.com … minimax-h3 … (2026-08-03) |
| **Runway Gen-4.5** | **UNVERIFIED** (I couldn't load Runway's API spec) | n/a | **UNVERIFIED** | **UNVERIFIED** | **No.** Sound is added afterwards with Runway's separate audio models. | n/a | **UNVERIFIED** | docs.dev.runwayml.com/guides/pricing/ (fetched 2026-11-08); magichour.ai/blog/runway-gen-45-pricing |
| **Luma Ray 3.2** | T2V/I2V priced per 5 s block. V2V 10/15/20 s. Extend in 5 s steps. | 1080p. HDR and EXR (HDR limited to 5 s at 720p/1080p). | Yes | **Yes** (9:16, 3:4, 1:1, 4:3, 16:9, 21:9) | Not mentioned (treat as none) | n/a | **Up to 16 keyframes** per clip | lumalabs.ai/api/pricing (fetched 2026-11-08); docs.agents.lumalabs.ai/guides/pricing/ |
| **LTX-2.5** (open weights, 19–22B) | Pro: 6/8/10 s. Fast: up to 20 s (per reviews). | Fast up to 4K. Pro 1080p (per reviews). | **UNVERIFIED** | **UNVERIFIED** | Yes. Joint audio-video, 48 kHz. | IC-LoRA `reference_conditions` | I2V yes. F/L **UNVERIFIED**. | huggingface.co/Lightricks/LTX-2.5-Diffusers (fetched 2026-11-08); search summaries |
| **Wan 2.2** (open, Apache 2.0) | ~5 s | 720p | Yes | n/a | No | via community LoRAs | via community workflows | search summaries (2026-11-08). Specs from 2025 releases, not re-checked. |
| **HunyuanVideo 1.5** (open, Tencent community license) | ~5–10 s | 720p (+ SR model) | n/a | n/a | No | LoRA training | n/a | huggingface.co/tencent/HunyuanVideo-1.5 |
| **FLUX 3 Max video** (BFL) | **UNVERIFIED** | **UNVERIFIED** | n/a | n/a | Scored on the with-audio board, so presumably yes | n/a | n/a | fal.ai/pricing (fetched 2026-11-08); AA board |

---

## 3. Price per second: official API vs aggregators

All prices are USD per output second, with audio on unless stated. "Runway API" means Runway's developer API, which also resells partner models at 1 credit = $0.01.

| Model / tier | Official API | fal.ai | Replicate | WaveSpeed | Runway API | Higgsfield API | Sources |
|---|---|---|---|---|---|---|---|
| **Seedance 2.5** 480p | BytePlus ModelArk $0.103 | $0.2205 | $0.1028 | $0.18 | $0.20 | from $0.144 (list $0.206) | cellcog (Oct 14 check); fal learn; Runway pricing; WaveSpeed pricing (fetched 2026-11-08) |
| Seedance 2.5 720p | BytePlus $0.231 | **$0.473** | **$0.2312** | $0.36 | $0.30 | n/a | same |
| Seedance 2.5 1080p | BytePlus $0.569 | $1.164 | not listed | n/a | $0.68 | $0.796 | same |
| **Wan 3.0** 480/720/1080p | Alibaba intl (Singapore) $0.05 / $0.10 / $0.20. Other regions $0.041 / $0.083 / $0.165. | $0.05 / $0.10 / $0.20 | listed (`alibaba/wan-3`). Price not fetched. | from $0.05 | $0.05 / $0.10 / $0.20 | $0.20 | alibabacloud.com help; fal llms.txt; Runway pricing |
| **Kling 3.0 Pro** | Official price list **UNVERIFIED**. Secondary sources: ~$0.112–0.14. | $0.112 silent / $0.168 audio / $0.196 voice control | listed (`kwaivgi/kling-v3-video`) | Std from $0.084 | $0.12 silent / $0.17 audio | $0.112 | fal Kling v3 page; Runway pricing |
| Kling O3 / Omni | n/a | $0.14 (fal pricing page) | listed (`kling-v3-omni-video`) | n/a | Std $0.13 / Pro $0.17 | n/a | fal.ai/pricing; Runway pricing |
| **Kling 4.0** 720p / 1080p | **UNVERIFIED**. API pricing wasn't announced at launch. | n/a | $0.157 / $0.235 | from $0.157 | $0.126 / $0.188 (20% off to Nov 30). List price $0.157 / $0.235. | n/a | replicate.com/kwaivgi/kling-v4.0; Runway pricing |
| **Gemini Omni 1.2 Flash** 360p / 720p / 1080p↑ / 4K↑ | Gemini API: **$0.023 / $0.07 / $0.104 / $0.209** (token-billed at $12/M video tokens) | n/a | not listed | n/a | $0.02 / $0.07 / $0.10 / $0.21 (+$0.01 per ref) | n/a | aistudio.google.com/docs/pricing; Runway pricing |
| **Veo 3.1** (std / fast) | Gemini API previews shut down 2026-10-22 | $0.40 / $0.15 with audio; $0.20 / $0.10 silent. **Removed 2026-11-17.** | listed | Fast from $0.10 | $0.40 / $0.15 | n/a | fal veo3.1; Runway pricing |
| **MiniMax H3** 768p / 2K | official **UNVERIFIED** (secondary: $0.08 / $0.13) | n/a | H3 Lite / Highspeed listed, 50% off to year end | from $0.04 | Hailuo3 $0.10 / $0.15 (+$0.02 per ref image) | $0.13 | Runway pricing; replicate.com/pricing; segmind |
| **MiniMax H3 Max** / Max Turbo | n/a | **$0.05 / $0.025** | n/a | n/a | H3 Max $0.05 (480p) / $0.08 (768p) | n/a | fal.ai/pricing; Runway pricing |
| **Runway Gen-4.5** | $0.12 (12 credits/s), no audio | n/a | listed (`runwayml/gen-4.5`) | n/a | $0.12 | n/a | docs.dev.runwayml.com/guides/pricing/ |
| **Luma Ray 3.2** 540p / 720p / 1080p | $0.03 / $0.06 / $0.24 (per 5 s block: $0.15 / $0.30 / $1.20). HDR ×2, HDR+EXR ×3. | V2V listed | listed (`luma/ray-3.2`) | n/a | n/a | n/a | lumalabs.ai/api/pricing |
| **LTX-2.5** Fast / Pro | ~$0.13 / ~$0.17 (AA $/min ÷ 60) | n/a | not listed | n/a | n/a | Pro $0.17 | AA board; higgsfield.ai/blog/higgsfield-api |
| **FLUX 3 Max video** | AA: $0.0725 | $0.085 | n/a | n/a | n/a | n/a | fal.ai/pricing; AA |
| **HeyGen Video 1** | AA: $0.04 | n/a | n/a | n/a | n/a | n/a | AA |

Notes and caveats:
- **Seedance 2.5 on fal costs about 2× BytePlus and Replicate.** fal bills $0.0214 per 1k tokens (tokens = H×W×duration×24/1024). Image and audio references are free. Reference video is billed at 0.6× on its input duration. Source: fal learn (fetched 2026-11-08).
- **BytePlus ModelArk is "not sold in the US"**, according to cellcog.ai (updated 2026-10-23). **UNVERIFIED** from BytePlus. If Rye is US-based, his cheapest direct Seedance route is likely **Replicate at 480/720p** or **Runway API at 1080p**.
- **Higgsfield API "starting rates"** in its own blog (2026-09-16) give Seedance 2.5 at **$0.0738/s**. That is below ByteDance's own 480p rate, so it is probably a discounted lowest tier. cellcog lists Higgsfield API Seedance 2.5 at $0.144 (480p) and $0.796 (1080p). Treat $0.0738 as **UNVERIFIED**.
- fal's pricing page also lists "Grok Imagine Video 1.5 $0.01/second" and "PixVerse V6 $0.005/second". These look like lowest-tier or per-unit artifacts and conflict with AA ($15/min for Grok 1.5). **UNVERIFIED**.

---

## 4. Commercial-use terms

| Provider / model | Terms (short) | Source |
|---|---|---|
| **Google (Gemini API, Omni Flash)** | Google "won't claim ownership" of generated content, and similar output may be produced for others. The API is for professional or business use. On the paid tier, prompts and outputs are not used to train Google's models. **Users must be 18+, and the API may not be used "in an application directed at, or likely to be accessed by, people under 18."** All output carries a SynthID watermark. Images of minors can't be uploaded or edited in the EEA, CH or UK. | aistudio.google.com/docs/terms; aistudio.google.com/docs/omni (fetched 2026-11-08) |
| **fal.ai** (Seedance, Wan, Kling, etc.) | You own your inputs. fal claims no IP in outputs but gives no originality warranty. Commercial API use is allowed under its API license. Third-party models may carry their own terms. You may not use outputs to train competing models. fal's own Seedance write-up says both Seedance versions are "listed for commercial use on fal, subject to fal's terms." | fal.ai/terms; fal.ai/learn/devs/seedance-2-5-vs-seedance-2-0 (fetched 2026-11-08) |
| **Higgsfield** | "does not claim ownership of your inputs or outputs, and does not restrict the commercial use of outputs" (ToS §4.4). Commercial rights are **not tied to plan**, but the **free plan watermarks output**. IP indemnification is **Enterprise only**. You may not upload another person's image without their permission (§5.3), so get the RV friends' consent. You may not train AI models on outputs. The API blog says API output is fine for ads and client work. | higgsfield.ai/creator-hub/help-center/account-and-privacy/who-owns-my-generations-and-can-i-use-them-commercially; higgsfield.ai/blog/higgsfield-api (fetched 2026-11-08) |
| **LTX-2.5** (open weights) | LTX-2.x Community License: commercial and production use is free under $10M annual revenue. Transferring fine-tunes may need a paid license. | huggingface.co/Lightricks/LTX-2.5-Diffusers |
| **Wan 2.2** (open weights) | Apache 2.0, fully commercial. | search summaries 2026-11-08 |
| **MiniMax H3 open weights** | MiniMax H3 Community License. **Its territory reportedly excludes the US, EU, UK and KR**, and commercial use is capped at under $20M revenue. In practice **the weights are not usable for a US creator**. Use the API instead. | rits.shanghai.nyu.edu "MiniMax Ships H3 Weights: With the US and EU Excluded"; howaiworks.ai (search 2026-11-08). **UNVERIFIED against the LICENSE file.** |
| **HunyuanVideo 1.5** | Tencent Hunyuan Community License (not OSI). Territory and MAU limits **UNVERIFIED**. | search summary 2026-11-08 |
| **Seedance via BytePlus, Kling, Alibaba Wan 3.0, MiniMax API, Runway, Luma** | **UNVERIFIED this session.** Each sells to paying API customers for commercial products. Read each provider's ToS before publishing monetized work, especially on likeness and on minors. | n/a |

**Content risks for Rye's three use cases (UNVERIFIED, test early):**
1. **Real faces.** The RV-with-friends footage and Rye's own face run into likeness and real-person filters. Higgsfield requires consent. Gemini blocks "certain recognizable people".
2. **Children on screen.** The priestess leads kids, which will hit minor-safety filters on some models. Google's terms also bar apps "likely to be accessed by" under-18s, so a kids-audience channel could arguably conflict with using the Gemini API. Ask counsel or pick a different model for kid-facing films.
3. **Cannon fire and pirate combat** may trip violence filters lightly. Test before committing.

---

## 5. Aggregators and front-ends

### 5.1 Higgsfield

- **What it is.** A consumer creative studio that resells 30–50+ third-party models (Seedance 2.5/2.0, Kling 2.5–3.0, Wan, MiniMax H3, LTX, PixVerse, Grok, Veo 3, Nano Banana, Seedream, GPT Image) alongside its own models: **Soul 2.0** (stills), **Soul Cinema** (cinematic stills), **Soul ID** (trained characters), **DoP** (video), **Cinema Studio** (camera-direction layer) and Marketing Studio. Sources: higgsfield.ai/blog/higgsfield-api (2026-09-16); higgsfield.ai/cli (fetched 2026-11-08).
- **Soul Cinema** is an **image** model, not a video model. It makes film-still-looking frames with grain and texture, and has no presets or moodboards. It supports Soul HEX palettes and **Soul ID characters, which must be trained separately for Soul Cinema** (Soul 2.0 characters don't carry over). It is meant as the keyframe or location plate you then animate with a video model, which is exactly what the LinkedIn workflow does. Source: higgsfield.ai/creator-hub/help-center/ai-models/how-do-i-use-soul-cinema (search 2026-11-08). The API price is **$0.0032 per image** (higgsfield.ai/blog/higgsfield-api).
- **Cinema Studio** is a director panel that sits on top of the video models: virtual camera body, lens, focal length, aperture and camera moves. Versions 3.0, 3.5 and 4.0 are referenced in third-party sources. Details **UNVERIFIED**.

**Plans.** Region-priced and changed several times in 2026. These figures are from Higgsfield's own blog, "verified October 2026" (higgsfield.ai/blog/higgsfield-pricing-explained, published 2026-10-24):

| Plan | $/mo | Credits/mo | Notes |
|---|---|---|---|
| Free | 0 | small (third parties say 150) | Watermarked. The pricing page shows commercial use "Not included". |
| Starter | $15 | 200 | Commercial OK |
| **Plus** | **$49** | **1,000** | Commercial. The practical minimum for video. Seedance 2.5 requires Plus per cellcog. |
| Ultra | $129 | 3,000 | |
| Team / Scale | $79 / $215 per seat | 1,000 / 2,500 per seat | |

Credit costs from the same page: Seedance 2.5 **5 s 720p = 35 credits, 5 s 1080p = 80, 30 s 720p = 210**. Veo 3 with audio 8 s 720p ≈ 58. Soul 2.0 image ≈ 0.125. On the Plus plan, Seedance 2.5 720p works out to about **$0.35/s**, and 1080p to about **$0.78/s**. **"Unlimited" offers apply only on the website, never through the API, CLI or MCP.**

**Developer API (yes, a real one).** Self-serve at **console.higgsfield.ai**, docs at docs.higgsfield.ai. It uses an API key, a **prepaid USD balance** separate from website credits (funds expire after one year, failed jobs are free), 20 concurrent requests, **Python and TypeScript SDKs**, async jobs with polling or a webhook, and output stored for at least 7 days. A website plan does **not** grant or discount API access. Source: higgsfield.ai/blog/higgsfield-api (2026-09-16). **This is what Divine Union Studio should integrate from Railway**, not the MCP.

**MCP server**
- URL: **`https://mcp.higgsfield.ai/mcp`**. OAuth sign-in with your Higgsfield account, no API key. Needs an **active paid subscription**, and it spends plan credits. Add it in claude.ai or Claude Desktop under Settings → Connectors → Add custom connector. Source: higgsfield.ai help center "How to Connect Higgsfield to Claude or ChatGPT" and higgsfield.ai/blog/claude-higgsfield-mcp-creative-studio (2026-09-02), both fetched 2026-11-08.
- **Claude Code:** Higgsfield's official path is the **CLI**, not the MCP URL: `npm i -g @higgsfield/cli` → `higgsfield auth login` → `npx skills add higgsfield-ai/skills` (35 skills). Third-party guides also show `claude mcp add` over HTTP with OAuth.
- **Tools exposed.** Higgsfield's own pages don't list tool names. A third-party guide (toolrevealed.com, 2026-06-24) lists `generate_image`, `generate_video` (≤15 s), `create_character` (train a Soul character), `get_generation_status` and `list_characters`. Higgsfield's later blog (2026-09-02) describes more abilities: upscaling, reframing, background removal, motion control, voiceover, voice cloning, dubbing, history browsing, balance checks and skill workflows. So the tool set has grown since June. **Exact current tool list UNVERIFIED**: connect it and list the tools. Other limits: no hard credit cap (only prompt instructions), and local files must go through Higgsfield's upload window.
- **Fit for Rye.** The MCP suits interactive work in claude.ai, which is how the LinkedIn post used it. It doesn't suit a headless Telegram bot, because it needs OAuth and a user subscription. For the bot, use the Higgsfield API, fal or Replicate.

### 5.2 fal.ai

- **Pricing model:** pay per output (per second, per megapixel or per 1k tokens) from prepaid credits. No charge for server errors or queue time. Serverless GPUs are also available for self-hosting open models (H100 list price $4.50/h, billed per second). Source: fal.ai/pricing (fetched 2026-11-08).
- **Catalog:** every major closed model except Gemini Omni and Runway. That includes Seedance 2.5/2.0/Mini/Fast, Wan 3.0, Kling 2.5–3.0 and O3, MiniMax H3 and H3 Max/Turbo, FLUX 3 video, Grok Imagine, PixVerse V6 and (until 2026-11-17) Veo 3.1, plus open models. The page shows only "a selection", so I could not confirm the total count.
- **MCP server: yes.** `https://mcp.fal.ai/mcp` (Streamable HTTP, `Authorization: Bearer $FAL_KEY`). Nine tools: `search_models`, `recommend_model`, `get_model_schema`, `get_pricing`, `run_model`, `submit_job`, `check_job`, `upload_file`, `search_docs`. For Claude Code: `claude mcp add --transport http fal-ai https://mcp.fal.ai/mcp --header "Authorization: Bearer YOUR_FAL_KEY"`. There is also `fal` CLI / `genmedia` CLI. "fal Agent" is a separate subscription ($200/mo Pro, $1,000/mo Max). Source: fal.ai/learn/tools/how-to-access-seedance-2-5-on-fal (fetched 2026-11-08).
- **Fit:** the best single API for a TypeScript pipeline, because the MCP uses an API key (headless-friendly). But it's often **pricier** than Replicate or the official API (Seedance 2.5 costs about 2×).

### 5.3 Replicate

- Owned by **Cloudflare**. The acquisition was announced Nov 2025 and closed **2025-12-01** per Cloudflare's SEC 10-Q. Source: sec.gov cloud-20260930 10-Q (search 2026-11-08). The brand still operates.
- **Pricing:** official models are billed per output or per second of video. Community models are billed per GPU-second (H100 $0.001525/s ≈ $5.49/h). No free tier is mentioned. MiniMax H3 Lite and Highspeed are 50% off until year end. Source: replicate.com/pricing (fetched 2026-11-08).
- **Catalog:** Seedance 2.5 (`bytedance/seedance-2.5`: 4–30 s, 30 images + 10 videos + 10 audio, first/last frame), Wan 3, Kling 3 / 3-Omni / **4.0**, Veo 3.1 / 3.1 Fast, Runway Gen-4.5, Luma Ray 3.2, MiniMax H3 / Hailuo 2.3, P-Video, Grok Imagine 1.5. Gemini Omni and LTX-2.5 are absent. Source: replicate.com/collections/text-to-video (fetched 2026-11-08).
- **MCP: yes, official and hosted.** `https://mcp.replicate.com/sse` with an API token. Tools include `search_models`, `create_predictions` and `list_hardware`. For Claude Code: `claude mcp add replicate https://mcp.replicate.com/sse --transport sse --scope user`. Source: mcp.replicate.com (fetched 2026-11-08).
- **Fit:** the cheapest US-accessible Seedance 2.5 at 480p and 720p (≈ official price), and the only aggregator found carrying Kling 4.0, Runway and Luma together.

### 5.4 WaveSpeed

Pay per use with $1 free credit and no subscription. Starting prices: Seedance 2.5 $0.18/s, Wan 3.0 $0.05/s, MiniMax H3 $0.04/s, Kling 4.0 $0.157/s, Kling 3.0 Std $0.084/s, Veo 3.1 Fast $0.10/s. It advertises a "CLI / MCP" (details **UNVERIFIED**). Source: wavespeed.ai/pricing (fetched 2026-11-08).

### 5.5 Runway API as an aggregator

Runway's developer API now resells **Seedance 2.5, Wan 3, Kling 3/O3/4, Veo 3.1, Gemini Omni 1.2 and 1.1, Hailuo 3 / H3 Max, Grok Imagine and HappyHorse** next to Gen-4.5 and Aleph 2, at 1 credit = $0.01. It also sells audio (ElevenLabs v3/v4, Seed Audio), plus ProRes and 10-bit HDR export add-ons for Gen-4.5 and Aleph. It is the only single key I found that covers **Gemini Omni + Seedance 2.5 at 1080p + Kling 4.0**. Source: docs.dev.runwayml.com/guides/pricing/ (fetched 2026-11-08).

---

## 6. Recommendation

### (a) Cinematic establishing shots (forest-garden civilization, suburbia, RV-as-pirate-ship wides)

1. **Wan 3.0 at 1080p, $0.20/s** (fal / Alibaba / Runway). It is #1 on text-to-video, does 30 s single takes with native ambient audio, and is 3–6× cheaper than Seedance at 1080p. It doesn't do 21:9, so render 16:9 and letterbox.
2. **Seedance 2.5** (#1 image-to-video) for hero shots where you animate a Soul Cinema / GPT-Image / Seedream plate. It takes up to 30 refs. Use Replicate at 720p for $0.23/s, or Runway API at 1080p for $0.68/s.
3. **Luma Ray 3.2** when you need **native 21:9, HDR/EXR or 16-keyframe camera paths** ($0.24/s at 1080p, $0.06/s at 720p, no audio). **Kling 4.0** ($0.157–0.235/s, 21:9, start/middle/end frames) is the alternative.

### (b) Character performance with consistent faces (the priestess, Rye, the RV crew)

1. **Seedance 2.5 reference-to-video**: up to 30 character and location images, lip-synced dialogue in quotes, 30 s takes, first/last frame. The current quality leader.
2. **Kling 3.0 Omni / O3** ($0.14–0.17/s) or **Kling 4.0**: element and reference consistency, multi-shot prompts, voice control. The cheaper workhorse for dialogue coverage.
3. **Gemini Omni 1.2 Flash** ($0.07/s at 720p): six refs (two characters × three), conversational edits that change lighting or background without a full regeneration, and the cheapest high-quality option. **Watch the under-18 clause in Google's terms** for the kids storyline.

For the RV footage, use video-to-video or reference-video modes: Seedance 2.5 (video ref at 0.6× on fal), Kling O3 Edit, Luma Ray 3.2 V2V ($0.29/s at 1080p) or Runway Aleph 2 ($0.28/s). Get consent from friends whose faces you upload.

### (c) Cheap drafts and previews

1. **Gemini Omni 1.2 Flash at 360p, $0.023/s**. Iterate there, then upscale or regenerate.
2. **MiniMax H3 Max Turbo, $0.025/s** (fal), or H3 Max at $0.05/s. That is near-top-10 quality at draft prices.
3. **Same-model drafts:** Seedance 2.5 at 480p on Replicate ($0.10/s), so motion and blocking carry over to the final. Free option: **LTX-2.5 open weights** (free under $10M revenue) on fal or RunPod serverless GPUs at about $4.50/h for H100. Railway has no GPUs.

### Cost per finished minute (3× over-generation = 180 generated seconds per finished 60 s)

Single-model costs:

| Model / route | $/s | $ per finished minute (×180 s) |
|---|---|---|
| Gemini Omni 1.2 Flash 360p (drafts) | 0.023 | **$4** |
| MiniMax H3 Max Turbo (fal) | 0.025 | $4.50 |
| Luma Ray 3.2 720p (silent) | 0.06 | $11 |
| Gemini Omni 1.2 Flash 720p | 0.07 | **$13** |
| Wan 3.0 720p | 0.10 | $18 |
| Gemini Omni 1.2 1080p (upscaled) | 0.104 | $19 |
| Runway Gen-4.5 (silent) | 0.12 | $22 |
| Kling 3.0 Pro + audio (fal) | 0.168 | $30 |
| Wan 3.0 1080p | 0.20 | **$36** |
| Seedance 2.5 720p (Replicate) | 0.231 | **$42** |
| Kling 4.0 1080p (Replicate) | 0.235 | $42 |
| Luma Ray 3.2 1080p (silent) | 0.24 | $43 |
| Higgsfield Plus credits, Seedance 2.5 720p | ≈0.35 | $63 |
| Veo 3.1 + audio (fal, until Nov 17) | 0.40 | $72 |
| Seedance 2.5 720p (fal) | 0.473 | $85 |
| Seedance 2.5 1080p (BytePlus, if available to you) | 0.569 | $102 |
| Seedance 2.5 1080p (Runway API) | 0.68 | **$122** |
| Seedance 2.5 1080p (fal) | 1.164 | $210 |

Blended studio mixes. Each assumes 40% establishing, 50% character and 10% inserts, plus 2× previz drafts at Omni 360p (≈$3 per finished minute):

| Tier | Mix | $/s blended | **$ per finished minute** | 10-min film |
|---|---|---|---|---|
| **Lean (720p, US-accessible)** | Wan 3.0 720p + Seedance 2.5 720p (Replicate) + Kling 3.0 Std (WaveSpeed $0.084) | 0.164 | **≈ $32** | ≈ $320 |
| **Standard (1080p)** | Wan 3.0 1080p + Seedance 2.5 1080p (Runway $0.68) + Kling 3.0 Pro $0.168 | 0.437 | **≈ $82** | ≈ $820 |
| **Budget-quality (Omni-led)** | Wan 3.0 720p + Gemini Omni 720p + H3 Max | ≈0.08 | **≈ $17** | ≈ $170 |
| **Premium (fal-only 1080p Seedance)** | Wan 3.0 1080p + fal Seedance 1080p + Kling | 0.679 | ≈ $125 | ≈ $1,250 |

What that means for Rye's three use cases:
- **Talking-head repurposing with inserted B-roll.** If about 25% of each short is generated (15 s of a 60 s short), that's 45 generated seconds at 3×. It costs about **$2–$10 per short** depending on model (Omni 720p to Seedance 720p). That fits a budget of roughly $20–50/month.
- **RV → pirate ship.** V2V costs about the same per second: Seedance 2.5 720p with a video ref on fal is ≈$0.28 + $0.47/s, and Luma V2V is $0.29/s at 1080p. A 60 s finished sequence costs about **$40–135**.
- **Original 10-minute priestess film:** about **$170 (Omni-led) / $320 (lean) / $820 (1080p standard)**, before image keyframes, music and voice.

**Bottom line on budget.** The old under-$20/month ceiling buys roughly **one finished minute a month at Omni-led quality**, or about 35 seconds at the lean mix. A realistic floor for the studio is **$50–100/month** for shorts plus occasional sequences. A 10-minute film is a **$200–800 one-off project budget**.

### Integration suggestion (for the plan)

- Put a provider-agnostic `VideoGen` interface in the Node/TS pipeline with two adapters: **Replicate** (Seedance 2.5 at 480/720p, Kling 4.0, Luma, Wan 3) and **Gemini API** (Omni 1.2 for drafts and cheap finals). Add **fal** or **Runway API** for 1080p Seedance and fallback. All three have API keys that suit Railway. Write outputs to R2.
- Use the **Higgsfield MCP / CLI** only in Rye's interactive Claude sessions for look development (Soul Cinema plates, Soul ID characters). Use the **Higgsfield API** if those Soul assets must be generated headlessly ($0.0032 per image).
- Don't build on Sora (dead) or Gemini-API Veo (retired). Treat any single model as replaceable within 3–6 months: four of the brief's ten named models were superseded or retired within 2026.
