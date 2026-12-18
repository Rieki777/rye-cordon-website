# Transforming and augmenting real footage with AI (VFX track)

Research date: 2026-11-08. Scope: real iPhone footage (often HDR) plus a prompt in, AI VFX edit out, for the Divine Union Studio Telegram pipeline (Node 22/TS, ffmpeg, R2, Claude Agent SDK, Railway).

**How to read this.** Each fact has a source URL and the date the source gives, or the date I checked it (2026-11-08). Most third-party pages in this space are reseller SEO pages, and several disagree with each other. Where they conflict I say so, and I mark unverified items **[unverified]**. My web-search budget ran out before the end of the task, so a few items (render latency, RVM license, Veo first/last frame) are from secondary sources or memory and are flagged.

---

## TL;DR

1. **No model takes a 3-minute clip.** Current video-to-video edit models accept 10–30 s per job: Gemini Omni 1.2 up to 15 s, Luma Ray3.2 Modify up to 20 s output, Runway Aleph 2.0 and Kling 4.0 up to 30 s, Beeble SwitchX API up to 240 frames. Transform only a short hero window (about 10–20 % of the runtime), in chunks of 5–10 s cut at shot boundaries. Keep the rest real.
2. **The price is now about $0.14–0.43 per second of transformed 1080p footage.** Runway Aleph 2.0 is $0.28/s. Kling 4.0 edit on fal is $0.141/s, but it bills input plus output, so the effective rate is about $0.28/s. Luma Ray3.2 Modify is about $0.43/s at 1080p SDR. Plan on 2–4 takes per accepted shot.
3. **For keeping real faces, the safest designs don't regenerate the face at all.** Beeble SwitchX keeps the masked subject's original pixels and regenerates only the world around them. A classic matte-and-composite does the same. Full-frame restyle models (Aleph, Kling, Luma) mostly hold identity on short, clean, unoccluded shots, but no vendor publishes a face-identity guarantee.
4. **Consent is mandatory on every major platform.** Runway, Luma, Higgsfield and Pika all require permission from anyone whose likeness you upload. Seedance (via Adobe Firefly) rejects real faces in uploaded references outright. Gemini Omni won't edit uploaded video in the EEA, UK or Switzerland. TikTok and YouTube require AI labels on realistic altered video, and YouTube now applies the label automatically.
5. **Recommended stack:** Nano Banana Pro or GPT Image for an edited style frame, then Runway Aleph 2.0 (frame-anchored) or Beeble SwitchX (face-preserving) for transforms. Kling 4.0, Veo 3.1 or Gemini Omni for generated insert shots from real first and last frames. SAM 3 / MatAnyone 2 for mattes, stock alpha elements for cannon fire and smoke, then color-matcher plus ffmpeg for color and grain matching.

---

## 1. Video-to-video restyle and edit models

### 1.1 Comparison table

| Model (vendor) | Released | Max input / output | Keeps real faces? | Edit types that work | Price | API access |
|---|---|---|---|---|---|---|
| **Runway Aleph 2.0** (`aleph2`) | 2026-05-21 web; API 2026-06-02 | Input 2–30 s, up to 1080p; output keeps aspect ratio. Up to 5 anchor frames pinned at first/last/timestamp | Not stated by Runway. "Targeted edits, everything else kept". Drift is likeliest when the subject is occluded | Background/environment swap, relight and time of day, restyle, object/distraction removal, product colorway swap. **Weak at adding new elements or inventing scenes** (Runware's guide says to use text-to-video for those) | **$0.28/s** (28 credits at $0.01), $0.56 minimum per job | Runway API (official). OpenRouter $0.28/s. Runware. **Not found on fal** |
| **Luma Ray3.2 Modify Video V2** | Ray3.2 2026-06-09 (first Luma API); Ray3 Modify 2025-12-18 | Source ≤30 s; output 10/15/20 s at 1080p. Older Ray3 Modify with keyframes and character ref: 10 s input | "Expressive Facial Performance" tracks up to 8 faces frame by frame. Character reference "locks likeness, costume, identity" (Ray3 Modify) | Restyle, environment, character replacement via reference image, keyframe-guided edits (16 or 64 keyframes; sources conflict). HDR and EXR output | Luma table: 5 s V2V $0.72 (540p) / $1.44 (720p) / $2.16 (1080p); 10 s 1080p $4.32. That is **about $0.43/s at 1080p SDR**. HDR ×2, HDR+EXR ×3. Luma's own page is internally inconsistent | Luma API (official); fal lists Ray 3.2 (Modify endpoint ID not shown); WaveSpeed |
| **Kling 4.0 video edit** | GA 2026-10-15 (Flash early access 2026-09-28/30) | Edit inputs: up to 5 clips, 3–30 s each, ≤30 s combined; output 3–30 s, 720p/1080p | No official statement. Third-party guides warn not to rely on identity preservation | Background swap, character replacement, element removal, expression/body/camera/style changes. Omni Reference takes up to 15 refs (10 images, 7 elements) | fal: **$0.094/s 720p, $0.141/s 1080p**, billed on max(input+output, 2×output), so a 10 s in/10 s out job costs $2.82 at 1080p | fal `kling/v4/video-to-video/edit`. Kling's own developer API was still listed as "forthcoming" at launch |
| Kling O3 / O1 edit (previous gen) | O1 late 2025; O3 2026 | O1 edit 3–10 s; O3 4K edit ≤15 s | Same caveats | Same family, older | O3 4K edit on fal $0.42/s. Runway API `klingO3` $0.13–0.17/s per input second. O1 on WaveSpeed $0.168/s | fal, Runway API, WaveSpeed |
| **Gemini Omni 1.2 Flash** (Google; Flow, Gemini app, Shorts) | GA 2026-11-05 | Edit input ≤15 s (1.1: ≤10 s); output 3–15 s; first/last-frame interpolation 3–10 s; 360p–4K at 24 fps | Conversational multi-turn edits. "Recognizable people" restrictions reported; uploaded-video editing **unavailable in EEA/UK/CH** | Add objects/crowds to real footage, restyle, insert reference objects, multi-turn refinement. Cautious about editing speech/audio | About **$0.07/s at 720p** (secondary). Runway API lists `gemini_omni_flash_1.2` at $0.02–0.21/s by resolution plus 1 credit per input second | Gemini API (paid tier), Vertex/Agent Platform, Runway API |
| Veo 3.1 (Google) | 2025 | Generation model, not an editor. Use for inserts | n/a (generates) | Image-to-video, first/last frame **[unverified this session]** | Runway API: $0.20/s (no audio), $0.40/s (audio); Fast $0.10/$0.15 | Gemini API, Vertex, Runway API |
| **Beeble SwitchX** | 2026-02-20 | API: ≤240 frames (8 s at 30 fps), ≤2.77 MP source, output 720/1080. App: 480 frames | **Best for identity**: it uses the original pixels of the masked subject and only relights them. Claims face and performance stay the same | Background/world, lighting, props, wardrobe. Reads camera motion and applies it to the new environment | API price **not published** (metered billing). App plans: Creator $16/mo annual (540 credits), Pro $60/mo | Official REST API (`POST /v1/switchx/generations`, webhooks). Also on OpenArt |
| **Higgsfield Genjutsu** (Motion Transfer and Object Swap) | 2026 | Reference video 4–30 s; Lite version up to 30 s at 720/1080p; up to 30 reference images | Recast and face swap exist as separate apps. No official identity guarantee | Recast characters, change location, swap outfit/product/object, keep motion and camera | Higgsfield credits; amount shown per run, not published | Homepage claims "one API call"; no public API docs found **[unverified]** |
| **Pika** (relaunched 2026-09-17) | - | Not found | Not stated | "Swap Anything" (replaces Pikaswaps): characters, outfits, places, products. Pikadditions: add only | Free plan has 0 credits; paid only | No official API confirmed **[unverified]** |
| **Wan 2.2 Animate** (open, Apache 2.0) | 2025-09-19 | fal: billed per 16 frames. WaveSpeed: up to 120 s generations | Replace mode swaps the performer for a reference image and relights to match. Good for "replace friend with a CG pirate", not for keeping the friend | Character replacement and animation | fal $0.04 (480p) / $0.06 / $0.08 (720p) per s. **fal deprecates it 2027-01-04** in favor of H3 Max Recast | fal, WaveSpeed, Replicate, self-host (14B model) |
| Wan-Animate-2 (open) | 2026-08-07 (inference code and weights) | - | - | Successor to Wan Animate | - | License **unconfirmed** |
| Wan VACE 14B (open) | 2025 | Recommended about 81 frames per pass locally (about 5 s at 16 fps) | - | Inpainting, outpainting, pose/depth-controlled edits, reference-to-video | fal VACE pose endpoint $0.04–0.08/s | fal, self-host (ComfyUI) |
| Wan 2.7 videoedit / Wan 3.0 (closed, API) | Wan 3.0 public beta 2026-08-06 | - | - | Instruction video edit (2.7) | Runway API `wan3` $0.05/0.10/0.20/s (480/720/1080) | Alibaba Model Studio, Runway API. **Not open weights** |
| MiniMax H3 Max Recast (fal post-train) | 2026 | Source 5–30 s, no shot >15 s; 768p/1080p; one photo per new person | Replaces people (the opposite of what we want for friends) | Recast people, keep shot and audio | fal "$0.05 per unit" (unit not explained); EachLabs $0.30–0.45/s | fal `minimax/h3-max/recast` |

Sources for the table:
- Runway Aleph 2.0 launch, 2026-05-21: https://runway.com/news/introducing-aleph-2-and-edit-studio. Release and API date per Gigazine (2026-05-25): https://gigazine.net/gsc_news/en/20260525-runway-aleph-video-edit-ai/
- Runway API pricing, all `aleph2` / `klingO3` / `wan3` / `veo3.1` / `gemini_omni_flash_1.2` rows (checked 2026-11-08): https://docs.dev.runwayml.com/guides/pricing/
- Aleph 2.0 input limits, anchor frames and good/bad edit types (checked 2026-11-08): https://runware.ai/docs/models/runway-aleph-2-0/guides/editing-video
- OpenRouter Aleph 2 at $0.28/s: https://openrouter.ai/runway/aleph-2
- Luma API pricing and limits (checked 2026-11-08): https://lumalabs.ai/api/pricing
- Ray3.2 launch, 2026-06-09: https://lumalabs.ai/news/introducing-ray-3-2. fal Ray 3.2 page (16 keyframes, 10/15/20 s, 8 faces): https://fal.ai/ray-3.2
- Ray3 Modify launch and character reference, 2025-12-18: https://www.businesswire.com/news/home/20251218399664/en and https://lumalabs.ai/learning-hub/ray3-modify-user-guide
- Kling 4.0 GA on 2026-10-15: https://letsdatascience.com/news/kling-ai-opens-kling-40-to-all-users-d9dc6422
- Kling 4.0 edit limits (fal article, 2026-09-30): https://fal.ai/learn/tools/what-is-kling-4-0
- fal Kling 4.0 edit endpoint and price (checked 2026-11-08): https://fal.ai/models/kling/v4/video-to-video/edit
- fal Kling API overview, O3 4K (2026-11-05): https://fal.ai/learn/tools/kling-api
- Kling O1 edit 3–10 s at $0.168/s: https://wavespeed.ai/models/kwaivgi/kling-video-o1/video-edit
- Gemini Omni model page (updated Nov 2026): https://aistudio.google.com/docs/models/gemini-omni-flash
- Omni 1.2 GA and $0.07/s (2026-11-05): https://letsdatascience.com/news/google-launches-gemini-omni-12-flash-with-15-second-video-ch-678ef595
- Omni EEA/UK/CH restriction and 10 s upload (secondary): https://agentpedia.codes/blog/why-gemini-omni-flash-refuses-your-clips
- Beeble SwitchX launch, 2026-02-20: https://beeble.ai/updates/2026-02-20-introducing-switchx
- SwitchX API limits, rate limits and attribution rule (checked 2026-11-08): https://developer.beeble.ai/docs/llms-full.txt
- Beeble plans (checked 2026-11-08): https://beeble.ai/pricing
- SwitchX camera motion and "about 5 min for 2K" (Beeble claim via NewsShooter, 2026-02-23): https://www.newsshooter.com/2026/02/23/beeble-switchx/
- Higgsfield Genjutsu (checked 2026-11-08): https://higgsfield.ai/genjutsu
- Pika relaunch and Swap Anything (Atlas Cloud vendor blog; Pika's own announcement not checked): https://www.atlascloud.ai/blog/tips/pikaswaps
- fal Wan 2.2 Animate replace, price and deprecation (checked 2026-11-08): https://fal.ai/models/fal-ai/wan/v2.2-14b/animate/replace
- Wan-Animate-2, Wan 3.0 closed, Wan 2.7 videoedit (Atlas Cloud, checked 2026-08-20): https://www.atlascloud.ai/blog/tips/is-wan-3.0-open-source
- Wan VACE on fal: https://fal.ai/models/fal-ai/wan-vace-14b/pose
- VACE 81-frame guidance (ComfyUI community): https://comfyui.nomadoor.net/en/basic-workflows/wan-2-1-vace/
- H3 Max Recast (fal, 2026-10-09): https://fal.ai/learn/tools/how-to-make-a-character-replacement-video

**Conflicts and gaps flagged:**
- Aleph pricing: RunComfy lists about $0.369/s and Muapi lists a flat $0.20 per generation. Runway's own docs say $0.28/s, which I trust.
- Luma's pricing page contradicts itself: 10 s is priced at 3× the 5 s rate while the FAQ says billing is per 5 s block. WaveSpeed lists "Luma modify" at $0.095 per 5 s, which is probably an older model.
- Ray3.2 keyframe count: 16 per fal, 64 per a Luma learning article.
- I found no official render-time figures for Aleph, Kling or Luma.

### 1.2 What actually works on real footage (practical read)

- **Environment change (RV interior to ship deck):** Aleph 2.0, SwitchX, Luma Modify, Kling 4.0 edit and Genjutsu are all built for this. SwitchX is the only one that structurally preserves the subject's pixels (alpha mask in, original pixels kept).
- **Object add/replace (steering wheel to ship's wheel, window to porthole):** Aleph 2.0 is good at replace/swap with an edited anchor frame. Runware's guide says it is weak at *adding* elements that aren't there. For adding, Gemini Omni ("add a crowd") and Pikadditions are aimed at it, and so is Kling's reference-element system.
- **Relight:** Aleph 2.0 (time of day, mood), SwitchX (relights the kept subject to the new scene), Beeble SwitchLight 3.0 passes (see §3).
- **Full restyle (anime, oil paint):** every model here. Identity risk goes up as the style moves further from photoreal.
- **Rules of thumb from the guides** (Runware, Seedance blog, Flowith):
  - Describe only what changes, then end with a "keep X unchanged" clause.
  - Change one variable per pass.
  - Avoid occlusion moments, shaky or low-light clips, and cuts inside a chunk.
  - Review the whole output, not one frame.
  - Seedance prompt guide: https://www.seedance.tv/blog/runway-aleph-2-prompt-guide
  - Flowith Aleph 2 page (checked 2026-07-31): https://flowith.io/ai-models/runway-aleph-2/

---

## 2. Inserting generated shots between real shots

### 2.1 First-frame / last-frame conditioning from a real frame

| Model | Start/end frame support | Notes |
|---|---|---|
| Kling 4.0 (fal edit and generation) | `Start Image`, `End Image`, middle images; up to 10 keyframes at launch | https://fal.ai/models/kling/v4/video-to-video/edit ; https://letsdatascience.com/news/kling-ai-opens-kling-40-to-all-users-d9dc6422 |
| Gemini Omni 1.2 | First/last-frame interpolation 3–10 s, extension up to 30 s total | https://aistudio.google.com/docs/models/gemini-omni-flash |
| Luma Ray3.2 / Ray3 Modify | Start and end keyframes plus character reference on a source video; multi-keyframe | https://lumalabs.ai/learning-hub/ray3-modify-user-guide |
| Runway Aleph 2.0 | Up to 5 anchor frames pinned at first, last or a timestamp *on an edit* | https://runware.ai/docs/models/runway-aleph-2-0/guides/editing-video |
| Veo 3.1 | First/last frame **[unverified this session]** | - |

**Pattern for an invisible join:**
1. Extract the last frame of real shot A (`ffmpeg -sseof -0.04 -i A.mp4 -frames:v 1 a_last.png`) and the first frame of real shot B.
2. Optionally edit those stills with an image model (Nano Banana Pro or GPT Image 2; Runway's Edit Studio uses both, per the Gigazine article above) to create the "transformed" end state.
3. Generate the insert with start = real A-last and end = edited still (the transformation moment), or start = edited still and end = real B-first (the return to reality).
4. Cut on the matching frames. Hide any residual pop with a 2–4 frame dissolve or a motion-blur whip.

### 2.2 Character references from stills of the real people

- Kling 4.0 Omni Reference takes up to 10 reference images and 7 elements. A third-party guide recommends several angles of the same subject over a single shot. https://fal.ai/learn/tools/what-is-kling-4-0
- Luma Ray3 Modify's character reference "locks likeness, costume, and identity", and the reference adapts to the scene's light. https://lumalabs.ai/learning-hub/ray3-modify-user-guide
- Higgsfield Genjutsu takes up to 30 reference images. https://higgsfield.ai/genjutsu
- Autodesk Flow Studio offers Character LoRA training at 100 credits per run. https://www.usagepricing.com/blueprint/wonder-dynamics (verified 2026-10-23)
- **Seedance 2.x rejects uploaded references containing real human faces** (Adobe Firefly help). Don't route friends' faces there. https://helpx.adobe.com/ro/firefly/web/work-with-audio-and-video/work-with-video/generate-videos-using-seedance.html
- **Practical tip:** pull 3–6 sharp stills per friend from the actual clip, giving front, ¾ and profile under the same lighting. Wardrobe then matches automatically. Store them per job in R2 with the consent record.

### 2.3 Matching color and grain

- **Order of operations** (invideo guides, mid-2026): upscale on ungraded footage, then a neutral correction pass, then the creative grade, then slight blur and grain last. Match every shot to one reference still from the widest real shot. https://invideo.io/blog/ai-video-post-production-pipeline/ ; https://hackernoon.com/how-to-color-match-ai-video-clips-when-every-model-grades-differently
- **Automatable color transfer:** `color-matcher` (PyPI, v0.5.0) offers Reinhard, MVGD, MKL, histogram matching, and the compound `hm-mvgd-hm`. It is image-based: run it per frame against one fixed reference frame from the adjacent real shot, then reassemble. Temporal flicker is untested, so compute the transform once from a representative frame and apply it as a fixed 3D LUT rather than refitting per frame. https://github.com/hahnec/color-matcher (license not confirmed)
- **ffmpeg side** (existing stack):
  - Bake the fitted transform into a `.cube` and apply it with `lut3d`.
  - Then normalize everything: same fps (`fps=30`), same resolution (`scale` with lanczos), and the same grain over **both** real and generated shots (`noise=alls=5:allf=t+u`, tuned by eye). AI shots are typically too clean and sharp, so add a touch of `unsharp` with negative strength or `gblur=sigma=0.4`.
- **HDR:** iPhone HDR is HLG / Dolby Vision 10-bit. Edit models take SDR MP4/MOV. Tone-map to Rec.709 SDR **before** upload (the pipeline already runs ffmpeg 7.1 for this), and deliver SDR to social. Only Luma Ray3.2 offers HDR/EXR output, at 2–3× the price. Beeble's SDR-to-HDR tool and Runway's `ruby` model ($0.20/s) can up-convert later if an HDR master is wanted.

---

## 3. Compositing pipeline components

| Need | Tool | Status / price | Source |
|---|---|---|---|
| Segmentation (text-prompted, video) | **SAM 3** (Meta, 2025-11); **SAM 3.1** (2026-03-27, Object Multiplex, about 7× faster multi-object) | Weights under the SAM License, gated on HF; native in ComfyUI. fal SAM 3 video: **$0.005 per 16 frames** (page also says "about 200 frames per $1", which contradicts that; flagged). Text prompts like "person" | https://huggingface.co/facebook/sam3.1 ; https://docs.comfy.org/tutorials/utility/video-segment-sam3 ; https://fal.ai/models/fal-ai/sam-3/video (checked 2026-11-08) |
| Soft alpha mattes (hair, motion blur) | **MatAnyone 2** (CVPR 2026 Highlight; inference code March 2026). Seeded by a first-frame mask, e.g. from SAM 3 | Open inference code; hosted on Beeble (up to 3,600 frames on Pro) | https://pq-yang.github.io/projects/MatAnyone2 ; https://beeble.ai/models/matanyone |
| Real-time matting | **RobustVideoMatting** (2021) | From memory: GPL-3.0, real-time on GPU, no seed mask needed. **Not re-verified this session.** Use for talking heads where speed matters more than hair detail | **[unverified]** |
| Background remover (hosted) | Beeble Background Remover: RGBA output, 1,800 frames (Creator) / 3,600 (Pro), up to 4096² | Included in Beeble plans | https://beeble.ai/pricing |
| Relighting | **Beeble SwitchLight 3.0** via VFX Pass Generator: alpha, depth, normal, basecolor, roughness, metallic, specular. 30 s/video (Creator), 1 min (Pro) | Creator $16/mo annual, Pro $60/mo. Beeble Studio desktop from $500/yr. API sold separately | https://beeble.ai/pricing ; https://www.personal-view.com/news/articles/beeble-studio-launches-with-local-4k-ai-relighting-and-switchlight-30-engine |
| Environment swap with subject preserved | **Beeble SwitchX** (see §1) | API ≤240 frames per job | https://developer.beeble.ai/docs/llms-full.txt |
| CG character replacement | **Autodesk Flow Studio** (formerly Wonder Dynamics): live-action CG replacement at 20 credits/s; mocap 10 cr/s; camera track and clean plate 7 cr/s each; Maya/Blender/Unreal/USD export | Free 300 cr (720p, watermark); Lite $7/mo annual (2,100 cr, about 105 s of live action); Standard $30 (6,000 cr, 4K, alpha PNG); Pro $64 (12,000 cr). Monthly billing $10/$45/$95 | https://www.usagepricing.com/blueprint/wonder-dynamics (verified 2026-10-23; Autodesk's own page blocks bots, so not directly confirmed) |
| Camera tracking | **Flow Studio Wonder Tools** (7 cr/s, exports to Blender/Maya). **NVIDIA ViPE** (open source, `pip install nvidia-vipe`: intrinsics, camera poses, metric-ish depth). **Blender's built-in motion tracker** (open source). No ready-made ViPE-to-Blender exporter found, so you'd write a small pose-conversion script | - | https://huangjh-pub.github.io/publication/vipe ; https://pypi.org/project/nvidia-vipe/1.0.0/ ; https://cdm.link/open-source-match-move-camera-tracking-in-blender-plus-tutorials-on-mac-builds-compositing/ |
| Stock VFX with alpha | **ActionVFX**: muzzle flashes, explosions, smoke, up to 8K with alpha; free sample pack (2024) | Pricing conflicts: $25/mo, $199/yr, $288/yr and $299/yr are all quoted by third parties. The official page returned HTTP 429 to me | https://www.g2.com/products/actionvfx/reviews ; https://ja.rebusfarm.net/es/es-news/actionvfx-free-vfx-assets-actionvfx-sample-pack |
| Stock VFX (cheaper) | **FootageCrate / ProductionCrate**: ProRes, MP4, PNG sequences. Free tier may need attribution; about $10–12/mo | License terms conflict across sources; read the official license before commercial use | https://productioncrate.com/ ; https://licenseorg.com/guide/video/productioncrate |
| Generative VFX elements with alpha | Research only: **TransPixar** (Adobe/HKUST, 2025) generates RGBA video (smoke, portals). No production API found | - | https://arxiv.org/abs/2501.03006 |

**Practical VFX-element approach (cannon fire, smoke, explosions):**
1. **Additive elements** (muzzle flash, fire, sparks, glow) are easy. Use stock on black, or generate them with any text-to-video model "on a pure black background", and composite with ffmpeg `blend=all_mode=screen` or `addition`. No alpha needed.
2. **Occluding elements** (thick smoke in front of people, debris) need a true alpha: ProRes 4444 or PNG sequence from ActionVFX/FootageCrate, then ffmpeg `overlay`.
3. **Elements behind people** (smoke behind the friends, geometry behind the speaker) need a matte of the people: SAM 3, then MatAnyone 2. Layer order is background plate, then element, then person matte.
4. **On a moving iPhone shot**, either keep elements screen-locked and short (≤1 s flashes hide drift), or track. A 2D point track (OpenCV) is enough for muzzle flashes; use ViPE or Flow Studio for 3D CG.
5. **Alternatively, let the edit model add them.** Gemini Omni or Kling 4.0 edit can be prompted with "cannons fire with smoke and muzzle flash". This works, but you lose control of timing and the face risk returns.

---

## 4. Practical limits

### 4.1 Handling a 3-minute source

- **Hard caps:**
  - Gemini Omni 1.2: 15 s.
  - Luma Modify V2: 20 s output, 30 s source.
  - Aleph 2.0: 30 s.
  - Kling 4.0: 30 s combined.
  - SwitchX API: 240 frames.
  - Wan VACE: about 5 s per pass.
  - **Nobody does 3 minutes in one job.**
- **What to transform vs keep real:**
  - Keep all dialogue-heavy and close-up face segments real. Lip sync and identity are where models fail, and audio always comes from the original.
  - Transform 1–3 hero beats totalling 15–40 s. The reveal is one beat, the action (cannons) is another, and an optional callback is a third.
  - Pick wide and medium shots with steady camera, good light and no occlusion across faces.
- **Chunking rules:**
  - Cut at existing shot boundaries (ffmpeg `select='gt(scene,0.3)'` or the pipeline's current cut logic). Make each chunk 5–10 s; Aleph and Kling are fine up to 30 s, but retakes are cheaper on short chunks.
  - If one continuous shot must stay transformed for longer than a cap, split it with 0.5–1 s overlap. Anchor chunk N+1's first frame to chunk N's last *output* frame (Aleph `frameImages` first; Kling `Start Image`). Crossfade inside the overlap.
  - Use the same style-frame reference image for every chunk of a sequence so the look doesn't drift.
- **The agent's job:** Claude reads the transcript and the shot list, proposes the transform windows, and asks Rye to approve them in Telegram before any paid generation.

### 4.2 Artifact rates

- **No independent, published usable-generation rate exists** for Aleph 2.0, Kling 4.0 or Ray3.2. I searched and found none.
- Flowith's planning assumption is **4 attempts per accepted edit**. It's an estimate, not a measurement (https://flowith.io/ai-models/runway-aleph-2/). Budget 2–4 takes per accepted shot, and measure your own rate in the first 10 jobs.
- Known failure modes from the guides cited in §1.2:
  - Identity drift after occlusion.
  - Hands and fingers.
  - On-screen text and logos.
  - Wobble on shaky or low-light clips.
  - Unrequested changes when the prompt reads like a caption.
  - Sudden cuts inside one chunk.
  - Lip-shape changes on talking subjects.

### 4.3 QC approach (automatable in the existing Node pipeline)

| Check | How | Pass rule (starting point; tune on real data) |
|---|---|---|
| Format sanity | `ffprobe` duration, fps, resolution, frame count vs. source chunk | Exact match after resample |
| Face identity | Detect faces in source and output every Nth frame and compare embeddings, e.g. InsightFace/ArcFace in a Python sidecar | Cosine similarity above threshold for each tracked person; flag any frame below it |
| Preserved-region fidelity | SSIM/PSNR inside the person matte (SAM 3) between source and output | High SSIM where nothing should change. SwitchX outputs should score near-identical |
| Temporal flicker | Mean absolute frame-to-frame luma delta vs. source | Output not much above source |
| Join continuity | Compare last real frame vs. first generated frame (color histogram and SSIM) | Small delta after color matching |
| Prompt adherence and weirdness | Claude vision on a contact sheet (e.g. 12 frames, `ffmpeg -vf "fps=2,tile=4x3"`) with a rubric: extra limbs, melted faces, text garbage, unrequested changes | Claude scores, Rye approves |
| Human gate | Send a 480p preview and contact sheet to Telegram with Approve / Retry / Retry-with-note buttons | Nothing ships without approval |

### 4.4 Turnaround time

- **No vendor publishes render times** for Aleph 2.0, Kling 4.0 or Ray3.2. My search budget ran out before I found community benchmarks. **[unverified]**
- Beeble claims about **5 min for a 2K SwitchX clip**: https://www.newsshooter.com/2026/02/23/beeble-switchx/
- Planning assumption: **2–10 min per 5–10 s job**, run in parallel. SwitchX API allows 10 concurrent jobs and 5 requests per minute; check other vendors' concurrency limits.
- End-to-end for a 3-minute video with one 20–30 s transformed sequence: about 30–60 min of machine time plus Rye's review rounds. Realistically **1–3 hours wall clock**, and same-day rather than minutes. Use webhooks (Beeble, fal) and an R2-backed job queue rather than holding Railway requests open.

---

## 5. Consent and likeness rules

| Platform | Rule on real people's likeness | Source |
|---|---|---|
| Runway | Prohibits "use of an image, video, or audio of another person without their permission" and impersonation. Bans characters based on the face or voice of anyone under 18. Last updated 2026-03-06 | https://runway.com/safety/usage-policy |
| Luma | You may upload only yourself or people who gave "explicit, informed consent". No deceptive or harmful deepfakes. Updated 2026-04-04 (from a search summary; the direct fetch was region-blocked) | https://luma.ai/content-policy |
| Kling | Official terms (updated 2026-04-21) did not render for me. Third-party readings say uploads may be used to improve the service, and the biometric consent mechanism is unclear. **Get written consent anyway** | https://kling.ai/docs/user-policy ; https://conductatlas.com/platform/kling-ai/kling-ai-privacy-policy/facial-reference-image-processing-ai-generation/ |
| Higgsfield | Secondary sources agree you need rights and explicit consent for others' faces; reported consent checkbox. Training-on-inputs claims conflict | https://geo.higgsfield.ai/higgsfield-ai-face-data-guide-soul-id ; https://higgsfield.ai/app/face-swap |
| Pika | AUP prohibits uploading photos of people without express consent (third-party index) | https://conductatlas.com/platform/pika/pika-acceptable-use-policy/provision/CA-P-063126/prohibition-on-uploading-photos-without-express-consent/ |
| Seedance (ByteDance, incl. via Adobe Firefly) | Uploaded image and video references **cannot contain real human faces**; they are rejected | https://helpx.adobe.com/ro/firefly/web/work-with-audio-and-video/work-with-video/generate-videos-using-seedance.html |
| Google Gemini Omni | Uploaded-video editing unavailable in EEA, UK and CH. "Recognizable people" restrictions. All outputs carry a SynthID watermark (secondary sources) | https://agentpedia.codes/blog/why-gemini-omni-flash-refuses-your-clips ; https://www.digitalapplied.com/blog/gemini-omni-multimodal-video-creation-guide |
| Beeble SwitchX API | No likeness policy in the API docs. **Public-facing apps showing output must display "Powered by SwitchX/Beeble"** unless waived. Check whether that applies to Rye's posts | https://developer.beeble.ai/docs/llms-full.txt |
| TikTok | Realistic AI-generated or altered content must carry the AIGC label. Auto-labels from C2PA metadata can't be removed | https://www.cinerads.com/blog/tiktok-ai-content-policy ; https://storrito.com/resources/tiktoks-2026-ai-labeling-rules-and-what-they-signal-for-platform-governance |
| YouTube | Disclose realistic altered or synthetic content in Studio. Since 2026-05-27 YouTube auto-labels undisclosed photorealistic AI | https://thenextweb.com/news/youtube-will-now-automatically-label-ai-generated-videos-whether-creators-disclose-them-or-not |
| EU AI Act | Transparency and labelling obligations from August 2026 (secondary) | https://storrito.com/resources/tiktoks-2026-ai-labeling-rules-and-what-they-signal-for-platform-governance |

**Recommended consent practice for the Studio:**
- **Get written consent from every recognizable person** before upload. A Telegram message reply or signed form, stored with the job in R2, is enough. It should cover:
  - which vendors their face goes to;
  - what kind of transformation is planned;
  - where it will be posted;
  - that they can revoke consent.
- **Minors:** no transforms of anyone under 18.
- **Never** sexual, humiliating, or "they said X" edits.
- **Always** toggle the TikTok AI label and the YouTube "altered or synthetic" disclosure on transformed videos. A pirate-ship fantasy clearly counts once it's photoreal.
- **Vendor routing:** route friend footage only to vendors whose terms allow consented third-party likeness (Runway, Luma, Beeble, fal-hosted Kling). Never route it to Seedance.

---

## 6. Recipe A: "Our RV turns into a pirate ship and we fire cannons"

**Assumed input:** 3-minute iPhone HDR clip of Rye and 2–3 friends hanging out in the RV, plus the prompt.
**Target:** about 3-minute vertical video where a 20–30 s sequence transforms. The rest stays real.

| # | Step | Tool | Est. cost | Est. time |
|---|---|---|---|---|
| 0 | **Consent gate.** Bot lists the detected people and asks Rye to confirm each friend's consent is on file; blocks otherwise | Telegram bot + R2 record | $0 | 1 min (human) |
| 1 | **Normalize.** HLG/DV to SDR Rec.709 tone-map, CFR 30 fps, 1080p proxy. Keep the original audio track | ffmpeg 7.1 (existing) | $0 | 1–3 min |
| 2 | **Plan.** Claude reads transcript and shot list and proposes: (a) a "reveal" window of 2–3 interior shots, 5–8 s each; (b) 2 generated cutaways (exterior RV becomes ship on the ocean; cannon broadside); (c) the return to reality. Rye approves in Telegram | Claude Agent SDK + `ffmpeg select=scene` | Claude tokens | 2–5 min + approval |
| 3 | **Style frames.** Grab the first frame of each interior shot and edit it with an image model: "same people, same poses, the RV interior is now a wooden pirate-ship cabin/deck, lanterns, ropes, keep faces unchanged". Pick the best of 2–3 | Nano Banana Pro or GPT Image 2 | about $0.5–3 total **[image pricing not verified this session]** | 3–5 min |
| 4 | **Transform interior shots** (about 20 s total). **Option A (identity-first):** Beeble SwitchX with `alpha_mode=Auto` (keep people), `reference_image` = style frame, ≤240 frames per job. **Option B (more creative freedom):** Runway Aleph 2.0 with `frameImages` first = style frame; prompt "change only the environment to … ; keep all people, faces, clothing and motion unchanged" | SwitchX API or Runway API | A: unpublished per-second price; budget similar. B: 20 s × $0.28 = $5.60 per pass; ×3 takes ≈ **$17** | 5–15 min in parallel |
| 5 | **Generated cutaways** (2 × 6–8 s). Exterior: start frame = real RV exterior frame (or a still from step 3), end frame = image-model "RV transformed into pirate ship at sea". Cannon shot: image-to-video from an edited still of the friends at the cannons. Use Kling 4.0 with friend stills as Omni references if faces show, or keep faces out of frame | Kling 4.0 on fal ($0.141–0.235/s by mode) or Veo 3.1 Fast via Runway ($0.10/s) or Gemini Omni 1.2 (about $0.07/s at 720p) | 15 s × about $0.20 × 3 takes ≈ **$9** | 5–15 min |
| 6 | **VFX elements.** Muzzle flashes and cannon smoke from stock with alpha, timed to the beat. Screen-blend flashes; overlay smoke. If smoke must pass behind the friends, matte them with SAM 3 on fal and refine with MatAnyone 2 | ActionVFX (about $25/mo; price unverified) or FootageCrate free/cheap; fal SAM 3 | SAM 3: 600 frames ≈ $0.19; stock $0–25 | 5–10 min |
| 7 | **Match.** Fit color transfer (`color-matcher`, `hm-mvgd-hm`) from the adjacent real shot to the generated shots and bake it to a LUT. Apply one grain pass over the whole timeline. Match fps and sharpness | Python sidecar + ffmpeg `lut3d`, `noise` | $0 | 2–5 min |
| 8 | **Sound.** Cannon booms, creaking wood, waves under the transformed section; original dialogue on top | Stock SFX / AI SFX (out of scope here) | $0–1 | 2 min |
| 9 | **Auto-QC.** Face-embedding similarity, preserved-region SSIM, flicker, Claude contact-sheet review. Auto-retry failures once with an adjusted prompt | Python sidecar + Claude vision | Claude tokens | 2–5 min |
| 10 | **Assemble and deliver.** Concat real, transformed and inserts, with whip or dissolve at the joins. Captions, 9:16 and 16:9 cuts via the existing pipeline. Telegram preview, then Approve. Set the TikTok/YouTube AI disclosure | Existing pipeline | $0 | 5–10 min + approval |

- **Estimated generation spend per finished video:** about **$25–50** in API costs, assuming 3 takes per shot and Aleph-priced transforms; up to about $75 with heavy retries.
- **Fixed costs:** optional ActionVFX subscription and a Beeble plan if you use the app instead of the API.
- **Estimated wall clock:** about **1–2 hours**, most of it parallel generation and Rye's approvals. Machine time is roughly 30–60 min.

**Optional upgrades:**
- Replace one friend with a CG skeleton pirate via Flow Studio live-action at 20 cr/s. A 6 s shot costs 120 credits, which fits easily in Lite's 2,100 credits per month. Do this only with that friend's OK.
- Use ViPE or Flow Studio camera tracking to place a 3D cannon in a moving shot.

---

## 7. Recipe B: digital elements on a talking-head video

**Rule:** never regenerate the speaker's face on a talking-head video. Layer around them instead. That keeps lip sync and identity at 100 % and costs almost nothing.

### B1: Glowing sacred geometry behind the speaker (deterministic composite)

| # | Step | Tool | Est. cost | Est. time (3-min clip) |
|---|---|---|---|---|
| 1 | Normalize HDR to SDR, CFR (existing) | ffmpeg | $0 | 1–3 min |
| 2 | **Cue points.** Claude reads the transcript and picks 3–6 moments (e.g. when Rye says "divine union" or "the pattern"), plus the geometry type and color from the brand direction | Claude Agent SDK | tokens | 1 min |
| 3 | **Matte the speaker** for the cue windows only (e.g. 6 × 8 s ≈ 1,440 frames): SAM 3 video "person" mask, refined by MatAnyone 2 for hair. For full-length mattes, RVM is the fast option (GPU) | fal SAM 3; MatAnyone 2 self-host/GPU, or Beeble Background Remover (1,800–3,600 frames) | SAM 3: 1,440 frames ≈ $0.45; full 3 min (5,400 frames) ≈ $1.70 | 5–10 min |
| 4 | **Render geometry** (Flower of Life, Metatron's cube, Sri Yantra line art) as an animated alpha layer. The repo already has HyperFrames brand templates, so render the geometry procedurally with them, or with SVG/Canvas-to-PNG sequence. Add glow with ffmpeg `gblur` + `blend=screen` | Existing HyperFrames/HTML render path, ffmpeg | $0 | 2–5 min |
| 5 | **Composite.** Layers bottom to top: original plate, geometry (screen blend, opacity ramp in and out on cues), speaker matte back on top. Optionally add a subtle rim-light glow on the speaker edge from the matte | ffmpeg `overlay`, `blend`, `alphamerge` | $0 | 2–5 min |
| 6 | QC: matte edge flicker check on a contact sheet; Rye approves | Claude vision + Telegram | tokens | 2 min |

**Cost:** about **$0.50–2 per video**. **Time:** about 15–30 min. No likeness or consent issue beyond Rye's own, and no AI label needed for graphics overlays. YouTube says only "realistic" alterations need disclosure, though secondary sources say minor edits are labelled differently, so check if in doubt.

**Generative alternative** (more organic look, higher risk): put the speaker in an Aleph 2.0 or SwitchX pass, "add softly glowing golden sacred geometry in the background, keep the speaker unchanged". Use it only on ≤10 s non-critical moments. Check lip sync, and restore the original face region by compositing the original speaker matte back over the output. That gives you the generated background with the real face.

### B2: The scene the speaker describes appears as a cutaway

| # | Step | Tool | Est. cost | Est. time |
|---|---|---|---|---|
| 1 | Claude finds 2–4 "describable" moments in the transcript (e.g. "I was standing on a mountain at dawn…") and writes a shot description. It matches the look of Rye's footage (iPhone, natural light) unless a stylized look is wanted | Claude | tokens | 1–2 min |
| 2 | Generate a keyframe image (optionally with Rye's stills as reference, since it's his own likeness) | Nano Banana Pro / GPT Image 2 | about $0.1–0.5 each **[unverified]** | 1–2 min |
| 3 | Image-to-video, 5–8 s, slow camera move, no faces or Rye only | Gemini Omni 1.2 (about $0.07/s at 720p), Veo 3.1 Fast ($0.10/s), Kling 4.0 (about $0.16–0.24/s) | 6 s × $0.07–0.24 × 2–3 takes ≈ $1–4 per cutaway | 3–10 min, in parallel |
| 4 | Color-match to the talking-head shot, add the same grain, cut as a J/L-cut so Rye's voice continues over the cutaway. Optional push-in or dissolve | color-matcher + ffmpeg | $0 | 2–5 min |
| 5 | QC (Claude contact sheet) and Rye approval; AI disclosure if photoreal | Claude + Telegram | tokens | 2 min |

**Cost:** about **$3–15 per video** (2–4 cutaways). **Time:** about 20–40 min.

---

## 8. Open questions and unverified items

- Render latency per model (Aleph 2.0, Kling 4.0, Ray3.2): not published, and my search budget ran out. Measure it in a spike.
- Beeble SwitchX API per-second price: billing is metered but the rate isn't public. Ask support@beeble.ai.
- Whether Beeble's "Powered by SwitchX" attribution applies to social posts made with a private pipeline, or only to public-facing apps.
- Runway Aleph 2.0 on fal: not found. It is available via Runway API, OpenRouter and Runware.
- Kling's own likeness clause (the official terms page didn't render). fal's terms for third-party likeness weren't checked.
- Image-model per-image prices (Nano Banana Pro, GPT Image 2) weren't checked this session.
- RVM license and speed, and Veo 3.1 first/last-frame support, are from memory and not re-verified.
- Luma's pricing table contradicts its FAQ (5 s block billing), and the Ray3.2 keyframe count is 16 or 64. Confirm with Luma before budgeting.
- ActionVFX current pricing (the official page rate-limited me) and FootageCrate free-tier attribution terms.
- No independent artifact-rate data exists. Log accept/reject per job from day one to build our own.
