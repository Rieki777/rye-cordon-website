# Music videos and songs: plan

*Plan, 2026-11-19. DRAFT for Rye. Nothing here is built. It adds a new
piece format, `music_video`, and a new asset, `song`, to the Studio
(`docs/plans/2026-11-17-the-studio.md`). Research for it was done on
2026-11-19, with sources at the end (section 13). It reuses the earlier
research in `docs/research/2026-11-08/` (video-models.md, audio.md) where
that is still current, and says so where it does.*

## 0. In one screen

**What Rye asked for (2026-11-19).** Videos at the level of "Working as
Intended" by Telosapien: a Suno song with lyrics written with Claude, one
consistent AI character singing to camera with lip-sync, a new cinematic
scene every 2 to 4 seconds that illustrates each line, and burned-in
karaoke captions with the current word in yellow. He wants Suno woven into
the workflow, and music videos for his own songs, starting with the Hymns
of the ReGeneration (7 songs) in the Regen Civics lane.

**What we build.**
- A `song` asset: lyrics with section tags, a style prompt, the chosen take's audio and stems, word timings, beats and sections.
- A **Suno sheet** the Studio writes and Rye pastes into Suno. He drops the chosen take back in. When Suno opens its API to Rye, the same step runs by itself.
- A `music_video` piece: a shot per lyric line, 2 to 4 s each, cut on the beat, generated from a locked character sheet, assembled on the untouched song, with karaoke captions.
- Seven new stations (song intake, stems, alignment, beats, character sheet, keyframes, image-to-video) and one optional one (singing lip-sync). Render, captions, QC, critic, review and packaging are reused.

**Cost of one 4.5-minute music video** (section 8 shows the math):

| Tier | What it is | About |
|---|---|---|
| Lean | Stills with parallax plus cheap motion on half the shots, kinetic lyrics, no singer | **$25 to $40** |
| Standard | Every shot moves; 40% are the AI character singing with lip-sync | **$115 to $120** |
| Best | Top engine on every shot, sharper keyframes, lip-sync repair on close-ups, upscale | **about $250** |

**The performer question** (section 6) is Rye's call because it touches the
live-spine rule. Recommendation: **(b) an AI character performs, as an
exception for the `music_video` format only**, with the disclosure and AI
labels set, piloted on one hymn. **(c) no singer** stays the lean default
and the fallback, and **(a) Rye performs** is there whenever he wants to be
in it.

**Where it lands.** The first useful piece (hymn lyric films with karaoke
captions) can start right after M1, because it needs no generation. The
character and lip-sync work rides M2's AI fills (2.5). About 37 agent-days
across 12 work packages (section 10).

## 1. The reference video, and SLOPCANNON

**What we could confirm.** The video page's title is "Working as Intended
(audio fix)", on the channel @telosapien, whose tagline jokes about the
"sloppy singularity" ([YouTube](https://www.youtube.com/watch?v=Z6_ENp_fO_Y),
[channel](https://www.youtube.com/@telosapien), read 2026-11-19). The page's
description and credits could not be read by our fetch tool, so the
description of the video above is Rye's, from watching it.

**What SLOPCANNON is.** A browser-based AI music video workstation by SLOP,
LLC at [slop.cc](https://slop.cc/) (read 2026-11-19). Its own FAQ
([slop.cc/faq](https://slop.cc/faq)) describes the flow:
1. Upload one song, optional character or visual references, and an idea.
2. A chat "Producer" plans a timed scene plan with you until you approve it.
3. You see the exact credit total, then launch the scenes as a batch.
4. Keep the scenes that work, reroll the rest; earlier takes stay.
5. Trim the takes to the song, add captions, export.

Details that matter to us:
- **Price:** 8 credits per finished second at "Quality 2K", about **$0.222 a second** or $13.33 a minute. Packs are $10, $30 and $50. Failed renders don't charge.
- **Characters:** a reusable reference pool per project, with variants (a costume change) assigned per scene.
- **Mouth movement** can be turned off per scene, and you can correct the detected words. So it times words in the song and drives mouths from it.
- **It names none of its models.** Its per-second price is close to Seedance 2.5 at 720p ($0.2312/s on Replicate, section 2.3), and Seedance 2.5 takes audio references for lip-sync. That match is our inference, not a confirmed fact.
- **Terms** (effective 2026-11-18, [slop.cc/terms](https://slop.cc/terms)): SLOP claims no ownership of output; you are responsible for song rights, likeness consent, and any AI labels.
- A community agent plugin shows the same shape headlessly: rights sign-off, a quote per scene, one first scene for review, the rest in parallel, character checks, assembly, never paying twice for a scene ([hermes-slopcannon](https://github.com/vincitamore/hermes-slopcannon)).

**Buy or build.** SLOPCANNON at one pass costs about $60 for 270 s, about
$90 with rerolls. That is close to our standard tier, so we don't win on
price at that tier. We build our own because:
- the Studio's walls, ledger, gates, lessons and packaging all apply, per lane;
- we can mix cheap engines and stills where motion doesn't matter (our lean tier is a third of the price);
- the song stays the spine in our renderer, captions use the lane's kit, and every platform gets its package;
- no extra outside account per lane.

SLOPCANNON is still useful as a **quality bar**: one video made by hand,
judged blind against our pilot. That is decision 11.

**How creators assemble these videos.** Every source we found follows the
same pattern, SLOPCANNON included: song, then word timings, then a timed
scene plan, then keyframes from a reference pool, then image-to-video with
audio-driven mouths on the singing shots, then trimmed to the song,
captioned, exported. Our design below is that pattern, in our own stations.

## 2. Research findings

### 2.1 Suno

**API status (November 2026).**
- **No public API.** Suno's CPO Jack Brody posted an interest form on LinkedIn in early July 2026 for "a curated group of partners" ([Digital Music News, 2026-07-03](https://www.digitalmusicnews.com/2026/07/03/suno-is-opening-an-api-partner-program/)). No timeline.
- **platform.suno.com** is a sign-in page, "Sign in to manage your API account", for accounts already let in. Suno told MBW in October it was still assessing applications and named no partners ([MBW, 2026-10-30](https://www.musicbusinessworldwide.com/sunos-new-mcp-tool-lets-users-make-songs-inside-chatgpt-claude-and-gemini-as-its-developer-api-gets-a-sign-in-portal-but-remains-in-beta/)).
- **Suno MCP (beta), 2026-10-28.** Official. It works in Claude, Claude Code, ChatGPT, Cursor and Gemini, on all plans. You sign in to Suno; no API key. For Claude Code: `claude mcp add --transport http suno https://api.suno.com/mcp`, then `/mcp` to sign in ([release note](https://suno.com/release-notes/suno-mcp-beta), [help](https://help.suno.com/en/articles/14551425)). Its help page lists song creation from lyrics or audio, covers and extends, **stem splitting**, MIDI, visuals, and **analysis including "lyric timings"** ([help](https://help.suno.com/en/articles/14551361)). Songs land in the Suno library and use the plan's credits. Neither page says downloads work through it, and neither addresses unattended or server use.

**Plans** ([suno.com/pricing](https://suno.com/pricing), read 2026-11-19):

| Plan | Price | Downloads a month | Stems | Studio | Commercial use |
|---|---|---|---|---|---|
| Free | $0 | none | no | no | no |
| Pro | $10 ($8 yearly) | 20 | Auto split, split from mix | no | yes |
| Premier | $30 ($24 yearly) | 60 | plus Advanced split | yes | yes |
| Platinum | $120 ($100 yearly) | 120 | all three | yes | yes |

v6 and v6-wild are on paid plans; v6-mini on all. Paid plans can buy extra
downloads and credits. v6 launched 2026-09-09 (MBW, above).

**Terms** ([suno.com/terms](https://suno.com/terms), revised 2026-08-10,
effective 2026-09-03). What matters for the Studio:
- **Commercial use only for Output obtained through a permitted Download within the tier's allowance.** Those rights are perpetual and survive cancellation. Remixes may never be used commercially.
- Free and Basic output is personal and non-commercial only.
- Suno assigns its rights in paid output but makes **no promise that any copyright vests**.
- No copying outside Suno's download channels (stream ripping and recording are named).
- No removing Suno's fingerprint, watermark or metadata.
- No "robots, scraping, or similar data gathering or extraction methods", and no access "through any means not intentionally made available". That covers unofficial API wrappers.
- No using Output to train other AI models.
- No presenting Output as made by someone who didn't make it. This matters for an AI performer (section 6).
- Use on other platforms follows those platforms' rules, and rights holders may collect revenue there.

**Stems** ([help: How do I get stems?](https://help.suno.com/en/articles/13925185)):
Pro and Premier. Auto Split gives up to 12 stems for 50 credits. Split from
Mix gives one stem plus its complement for 10 credits (vocals plus
instrumental is all we need). Advanced Split (Premier) picks from nearly
100 instruments. Third-party guides say stems come as MP3, WAV,
tempo-locked WAV or MIDI and that one song is one download however many
formats you take; Suno's page doesn't say, so treat that as unconfirmed.

**Word timings.** No official export. The MCP's "lyric timings" analysis is
official but only reachable from an MCP client. Unofficial wrappers expose
an aligned-lyrics call, which we don't use. We do our own alignment
(section 2.3) and can use the MCP's timings as a cross-check when Rye drops
them.

**Legal weather.** WMG settled with Suno in November 2025; BMG and Believe
signed deals. UMG and Sony sued again on 2026-09-18 over v6; Suno answered
on 2026-10-20 (MBW, above). This is a risk to Suno, not a rule for us, but
the Evolve review should watch it monthly.

**The safe workflow without an API** (section 5): the Studio writes the
sheet, Rye makes the song in Suno (in the web app, or through the official
Suno MCP in his own Claude Code session), downloads the take and its vocal
stem from his paid plan, and drops the files. The Studio server never holds
a Suno login.

**Rejected:** every unofficial Suno API: cookie-based wrappers such as
gcui-art/suno-api, captcha-solver setups, and the reseller "Suno APIs"
(musicapi.ai, sunoapi-style sites, unifically, AceDataCloud and others).
They break the terms above, put Rye's account and his commercial rights at
risk, and their "downloads" may not count as permitted Downloads.

### 2.2 Song APIs we could call ourselves

| Service | API | Price | Rights | Fit |
|---|---|---|---|---|
| **Eleven Music v2.5** | Yes; the Studio already has the key and the `music` route | **$0.15 a generated minute** ([API pricing](https://elevenlabs.io/pricing/api)); a 4.5-min song is about $0.68 a take | Terms updated 2026-10-09 ([music terms](https://elevenlabs.io/music-terms)): online and offline commercial use on paid plans; **film, TV, radio excluded** below Enterprise; streaming distribution from Creator up; no attribution from Starter up; prompts may not name artists, songs or labels | Vocals and lyrics, 3 s to 5 min, section editing, MP3 or WAV ([docs](https://elevenlabs.io/docs/capabilities/music)). No word timestamps. The best API path for a song the Studio makes by itself |
| **Google Lyria 3.5** (Gemini API) | Yes | **$0.08 a song**; Lyria 3 Clip $0.04 per 30 s ([Gemini pricing](https://aistudio.google.com/docs/pricing), read 2026-11-19) | SynthID watermark; output terms not verified | Cheapest full songs. Length cap not on the pricing page (earlier reports: about 3 min). Good for demos and beds |
| **MiniMax Music 2.6** (fal) | Yes | $0.15 a song ([fal llms.txt](https://fal.ai/models/fal-ai/minimax-music/v2.6/llms.txt)) | Tagged commercial on fal; MiniMax's own terms not verified | Lyrics up to 3,500 characters (2.5 page). A second opinion |
| Mureka | Yes | about $0.045 to $0.07 a song, **unverified** (official price page returned 404 in June; [apiframe guide](https://apiframe.ai/guides/mureka-api-guide)) | Paid output owned by user, per secondary sources | Not now |
| Stable Audio 3 | Yes | see audio.md 3.1 | Licensed training data; open weights under a community license | Instrumental beds and stings only |
| ACE-Step 1.5 | Self-host on Modal | GPU cents | MIT (audio.md 3.1) | Open songs with vocals; a house-sound LoRA later |
| Udio | No downloads since 2025-10-30 | n/a | n/a | Unusable |

Normalized per minute of a 3- to 4.5-minute song: Eleven $0.15, MiniMax
about $0.04, Lyria about $0.03, Mureka about $0.02. All are pocket change
next to the video. **Suno v6 is the sound Rye wants**, so it stays the main
path; the APIs serve demos, beds, and songs Rye asks the Studio to make
end to end.

### 2.3 The music video toolchain

**Vocal stem.**
- First choice: **Suno's own stems** (official, from the same download). Ask for Split from Mix, vocals, 10 credits.
- Fallback for songs from elsewhere: **Demucs v4 (htdemucs)** on Modal. The code is MIT. The original repo was archived on 2025-01-01; the author's fork takes bug fixes only ([facebookresearch/demucs](https://github.com/facebookresearch/demucs)). The page states no license for the pretrained weights, so the plan records that gap and the coordinator checks it before the station ships.
- Avoid the popular community RoFormer weights: at least one model card lists them as CC-BY-NC-SA, non-commercial ([unblend](https://huggingface.co/Ryan5453/unblend)).
- Cost: under a minute on an L4 at $0.000222/s, about **$0.02 a song**.

**Lyrics to audio alignment (word timings on sung vocals).**
- We already know the words (the sheet), so this is alignment, not transcription.
- Recipe: vocal stem, then **WhisperX** (Whisper, MIT; wav2vec2 alignment; BSD-2) for word times, then our own matcher maps the known lyric words onto the recognized ones by character-level fuzzy match, the method lyric-align uses ([lyric-align](https://github.com/ijuinryukichi/lyric-align), PyPI 0.4.1, September 2026). Unmatched words get times spread by syllable count inside their line.
- Each word carries a confidence. Low-confidence lines are flagged on the song card, where Rye can nudge them on a karaoke preview.
- Why the human nudge: sung vocals are hard. One open project self-reports 77% to 83% line-start accuracy with plain Whisper ([undertow issue](https://github.com/subculture-collective/undertow/issues/10)), and research notes separation artifacts can hurt alignment ([arXiv 2102.09202](https://arxiv.org/pdf/2102.09202)).
- Cross-checks: Suno MCP lyric timings when Rye drops them; Deepgram (already wired) on the vocal stem as a second opinion.
- Cost: about **$0.05 a song** in GPU time.

**Beats and sections.**
- **beat_this** (CPJKU) for beats and downbeats. Code and weights are MIT; it runs on GPU or CPU and doesn't need madmom ([beat_this](https://github.com/CPJKU/beat_this)).
- **Sections come from the sheet's tags**, placed by the alignment: [Verse 1] starts at its first word. That is exact and needs no model.
- An energy curve per beat (ffmpeg loudness per beat) marks drops and builds.
- all-in-one (`allin1`, MIT code) can label sections too, but it pulls madmom and states no weights license ([all-in-one](https://github.com/mir-aidj/all-in-one)), so it is a cross-check at most.

**Consistent character images from references.**

| Model | Price an image | Notes |
|---|---|---|
| Gemini 3 Pro Image (Nano Banana Pro) | $0.134 at 1K or 2K | Strongest identity hold in our experience; the Studio has the Gemini key ([pricing](https://aistudio.google.com/docs/pricing)) |
| Gemini Nano Banana 2.1 | $0.034 (1K), $0.050 (2K) | Cheap keyframes from the locked sheet |
| Seedream 5.0 Pro edit (fal) | about $0.04 | The Studio's `stills` route today, takes reference images |
| FLUX.2 pro / FLUX.1 Kontext pro | about $0.03 / $0.04 | Secondary-source prices ([BFL pricing](https://docs.bfl.ai/quick_start/pricing.md)) |

The sheet: 8 to 12 views (front, three-quarter left and right, profile,
full body, 3 expressions, 2 lighting looks) on a neutral ground. Rye
approves it once per character. Every keyframe then uses the sheet as its
references.

**Image to video at 720p.** From `docs/research/2026-11-08/video-models.md`
(provider pages read 2026-11-08), and the Studio's routes
(`shared/providers/routes.ts`, checked 2026-11-17):

| Engine | Price a second | Use here |
|---|---|---|
| Wan 3.0 (fal) | $0.10 at 720p, $0.05 at 480p | Scene shots; the `general` route |
| MiniMax H3 Max (fal) | $0.05 (480p), $0.08 (768p) | Cheap scene shots |
| Gemini Omni 1.2 Flash | $0.07 at 720p ([pricing](https://aistudio.google.com/docs/pricing)) | Cheap drafts; no audio input listed |
| Luma Ray 3.2 | $0.06 at 720p | Camera moves, 21:9 |
| Kling 4.0 (Replicate) | $0.157 at 720p | Hero scenes |
| Seedance 2.5 | $0.2312 (Replicate), from $0.249 (Together), $0.473 (fal) at 720p | Performance shots (audio references); the `performance` route |
| Veo 3.1 | removed from fal on 2026-11-17; Gemini API previews shut down 2026-10-22 | Not available |

Minimum lengths matter: Seedance takes 4 to 30 s; most others start at 5 s.
A 3-second shot buys 4 or 5 seconds.

**Singing lip-sync.** No independent singing benchmark exists that we could
find; the one comparison we read is written by a vendor
([VibeMV](https://vibemv.app/blog/best-ai-lip-sync-music-video-tools)). So
the first spike is a bake-off on Rye's own song.

| Model | Price a second | Job | Notes |
|---|---|---|---|
| **Seedance 2.5 with audio references** | $0.2312 to $0.249 at 720p | Makes the shot and the mouth together | Up to 10 audio references, needs a reference image; 4 to 30 s; capped at 720p ([Together docs](https://docs.together.ai/docs/seedance2.5-quickstart)). Feed the vocal stem, not the mix. Best match for "sings to camera in a cinematic set". Its filter may block lyrics or real names |
| OmniHuman v2 (fal) | $0.105 | Image plus audio to a performance | Released 2026-10-15; 4 s to 5 min of audio ([teamday, prices checked 2026-11-14](https://www.teamday.ai/blog/best-ai-avatar-models-2026)) |
| Kling AI Avatar v2 (fal) | Standard $0.0562, Pro $0.115 | Image plus audio | ([fal](https://fal.ai/models/fal-ai/kling-video/ai-avatar/v2/pro)) |
| Creatify Aurora (fal) | $0.07 (480p), $0.14 (720p) | Image plus audio | Says "speaking or singing" |
| MiniMax H3 Max lip sync (fal) | $0.05 (480p), $0.08 (768p) | Image plus audio | Turn transcription off for singing |
| sync lipsync-2-pro / sync-3 | $0.067 to $0.083 / $0.107 to $0.133 | Re-syncs an existing video | Repairs a generated shot whose mouth drifted |
| Kling LipSync (fal) | $0.014 per input second | Re-syncs an existing video | Cheapest repair |
| Open: Wan2.2-S2V, LongCat-Video-Avatar 1.5 (MIT), InfiniteTalk | self-host or $0.10 to $0.20 on fal | various | InfiniteTalk's fal endpoint is deprecated |

Prices above, apart from Seedance and Kling Avatar, come from one roundup
whose prices were checked 2026-11-14. They go in the routes table with
`checkedOn` and get rechecked at the Evolve review.

**Platform AI labels.** YouTube requires disclosure for realistic synthetic
content **and for AI-generated music that is the main focus of a video**;
fully animated or fantasy content doesn't need it
([YouTube Help](https://support.google.com/youtube/answer/14328491), read
2026-11-19). So **every Suno music video gets the AI label**, whichever
performer option Rye picks. The Studio already carries each platform's
AI-label field in `shared/platforms.ts`.

## 3. The format and the asset

### 3.1 `music_video` (a piece format)

- Added to `FORMATS` in `shared/lanes.ts` next to short, longform, episode, explainer. Each lane lists it in `defaultFormats` only if Rye turns it on for that lane.
- Surfaces: YouTube long (16:9 master), Facebook video. Its **cutdowns** are ordinary `short` pieces (a chorus, 20 to 60 s, 9:16) for Shorts, TikTok and Reels, planned in the same order and sharing the shots.
- The spine of a music video is **the song**. It plays untouched from first sample to last. Nothing re-times, cuts or speeds it. Every cut, caption and shot locks to it. This is the live-spine rule's twin: the real thing (the song) drives the edit.

### 3.2 `song` (an asset)

A song is a lane-private asset that outlives any one video (a hymn gets a
lyric film now and a full video later).

`songs/{lane}/{songId}/song.json`, schema `song/1` (zod in `shared/song.ts`):
- `id` (S-0001), `lane`, `title`, `credit` (for example "Hymns of the ReGeneration"), `series`.
- `source`: `suno_manual` | `suno_api` | `eleven_music` | `lyria` | `upload`.
- `sheet`: the lyrics with section tags, the style prompt, exclude-styles, target length, version.
- `take`: which take Rye picked and his note.
- `files`: mix (WAV), vocal stem, instrumental, other stems, MIDI if any.
- `rights`: where it came from, the plan at download, the download date, Rye's tick that it was a permitted Download from a paid plan. **No video can pass G-shots without it.**
- `analysis`: duration, sample rate, loudness, BPM, key (if Suno gives it).
- `alignment`: per word: text, start, end, confidence, line, section; version and recipe.
- `beats`: beat and downbeat times; `sections`: from the tags; `energy`: per beat.

The alignment is also written as a **transcript** in our existing shape
(`shared/transcript.ts`), so lyric words get ids (`s{songSourceId}:w{k}`)
and every anchor in the board is a word id, exactly as the EDL does today.
Code turns word ids into times. The model never writes a time.

R2: a new first segment `songs/`, lifecycle "keep" (stems and the master are
small and reused).

## 4. How a music video flows

### 4.1 Three ways in

1. **Rye drops a song** (audio, stems, lyrics) with a note: "music video for We are the Land, hymn style". This is the hymn path. Lyrics come from Rye's drop, never from the hymn-book page.
2. **Rye asks for a song**: "write a hymn about seed saving for a music video". The Studio writes the Suno sheet first.
3. **The Studio makes the song itself** through an API (Eleven Music), for a demo, a bed, or when Rye says so.

### 4.2 The flow

```
 ORDER: submitted -> understanding -> planning -> plan_review (G0) -> producing -> in_review -> done
   understanding (music):  song_intake -> stems -> align -> beats        (paths 1 and 3)
                           song_sheet -> G-song -> Rye in Suno -> drop -> song_intake ... (path 2)
   planning:  the lane planner writes a music_video piece (+ chorus shorts), with a rough estimate

 PIECE (music_video): queued -> making -> in_review (G-final) -> approved | redo | killed
   making = character (G-character, first time only)
          -> board (the music Director: one shot per line, beat-snapped)  -> Check MV01..MV14
          -> keyframes (2 candidates a shot) -> stillmatic (keyframes on the song, karaoke on)
          -> G-shots (shot list + estimate + stillmatic: the money gate)
          -> generate (scene i2v, performance with lip-sync; rerolls inside a set window)
          -> assemble (render_master on the song) -> QC -> critic (fix loop, at most 2)
          -> render_variants (chorus shorts) -> QC -> package -> piece_review -> ping
```

`stations/10-plan/flow.ts` gets a step list per format (`PIECE_STEPS_BY_FORMAT`).
A `music_video` piece skips `mine` and `enhance`; its own steps register
with `registerStep`, so they land one package at a time and pass through
until built, as M1's steps did.

### 4.3 Gates (Rye's four calls)

| Gate | Kind | Opens when | Rye sees | Effects |
|---|---|---|---|---|
| **G-song** | `song_review` (new) | The sheet is written (path 2), or a dropped song is aligned (paths 1 and 3) | The sheet with copy buttons; or the karaoke preview with flagged lines | Approve: path 2 waits for the drop; paths 1 and 3 go on. Edit: rewrite or nudge. Kill |
| **G-character** | `bible` (exists, from M4) | A video needs a character the lane hasn't approved | The reference sheet, the bible text, 3 test frames in a set | Approve locks the sheet. Reused by every later video |
| **G-shots** | `animatic` (exists, M4's money gate) | Board and keyframes done | Shot list per line, the stillmatic, the estimate by line item | Approve reserves the estimate. Edit per shot. Kill |
| **G-final** | `piece_review` (exists) | Package done | The cut in the review room, frame notes map to shots | Approve; Redo a shot or the cut; Kill |

All four go through `decideGate()`. Rye's spend is fixed at G-shots: the
ledger reserves the estimate, every call reserves before it runs, and the
piece stops at `MV_PIECE_CEILING_USD` (default: the approved estimate plus
15%).

### 4.4 The music Director

A new agent purpose, `direct_mv` (maxTurns 6, maxBudgetUsd 0.60). It reads
one lane's bible, brand kit and lessons, the song (lines with times,
sections, beats, energy), the character bible, and the format rules. It
writes `orders/{orderId}/pieces/{pieceId}/board-v{n}.json`, schema `board/1`
(zod in `shared/board.ts`).

Each shot:
- `anchor`: the lyric word ids it covers (one line, or half a line at a fast part).
- `kind`: `performance` (the character sings), `scene` (illustrates the line), `insert` (a detail), `text` (a title or lyric card), `still` (parallax).
- `set`: a set id from the board's set list (city model table, golden landscape, suburban house). Choruses reuse their sets, so the picture rhymes when the words do.
- `camera` (size and move), `prompt` (the shot, never lyrics as on-screen text), `refs` (character sheet views, set plate).
- `route` (engine) and `fallback` (`still_parallax` by default).
- Code fills `start`, `end` and the billed seconds.

**Timing rules, in code (never the model):**
- A shot starts on the beat nearest its line's first word, and section changes cut on a downbeat.
- 2 to 4 s per shot (1 to 6 s inside intros, outros and instrumental breaks).
- Long lines split at a beat; very short lines merge with the next.

**Check MV01 to MV14** (in `stations/12-direct/check-mv.ts`):
1. Shots cover the song end to end, with no gaps and no overlaps.
2. Every lyric line has at least one shot.
3. Shot lengths stay in their range, measured on the beat grid.
4. Cuts land within one frame of a beat.
5. No three same-size, same-move shots in a row (W7).
6. Performance share stays within the option Rye picked (0% for option (c)).
7. Every performance shot uses the lane's approved character, and only in `music_video`. The Check refuses a performer anywhere else, which keeps the live-spine default for every other format.
8. Every chorus repeat reuses at least one set from the first chorus.
9. Every route is on the lane's allowed list, and every shot has a fallback.
10. The estimate fits the lane's remaining month and the tier Rye picked.
11. No real person's name or likeness in prompts or refs.
12. Kayfabe lyrics checks (Divine Union only): price floor, never "comedy", health claims flagged.
13. Sincere lanes: no satire flags, no Divine Union text (the lane-wall test).
14. The disclosure beat and the end card are present.

The Director retries once on a failed Check, then a fallback board arrives:
one `still` shot per line, kinetic lyrics, a music video that always
renders.

### 4.5 The stations it reuses

- **Render (1.5).** A new `assemble` mode for music videos: generated clips trimmed to beat-snapped frames (frozen first frame trimmed, W10), a color-match pass across shots (W6), the lane grade, the graphics windows, and **the song as the only audio**, at the platform loudness with a true-peak limit and no other change. Render never calls a paid API.
- **Captions.** A new caption mode `karaoke`: the whole lyric line shows, the current word in yellow. The logic already exists in the v2 cut station (`stations/04-cut/plan.ts`, `buildAss`: one ASS event per word-state, whole-centisecond bounds so states never overlap). 1.5 draws calm captions today, through HyperFrames with libass as the fallback. We port `buildAss`'s karaoke into both paths, grouped by lyric line instead of speech phrase. The kit sets the colors; yellow is the default highlight.
- **QC (1.8)** plus music checks:
  - the output audio matches the song (same length to the frame, cross-correlation offset 0);
  - each word's highlight starts within 80 ms of its aligned time;
  - no black or frozen frames at shot joins.
- **Critic (1.8)** with the W1 rubric plus four music dimensions: the picture matches the line, identity holds across shots, lip-sync (performance shots), and beat feel.
- **Review room (1.7).** Frame notes map to shot numbers, so "Redo shot 14" re-generates one shot, not the video.
- **Packaging (1.6).**
  - Title and description in the lane's voice, with lyrics in the description and the credits: song credit, "Made with Suno", and for option (b) "Animated with AI tools".
  - The AI-label field set true on every platform.
  - SRT and LRC files from the alignment; chapters by section on YouTube.
  - The made-for-kids answer from the lane (Regen Civics: "not made for kids", family co-viewing).

### 4.6 The new stations

| Station | Job kind | Role | What it does |
|---|---|---|---|
| `song.sheet` | `song_sheet` | worker | Writes the Suno sheet (section 5.1). Agent purpose `song_sheet`, maxTurns 3, maxBudgetUsd 0.15 |
| `song.intake` | `song_intake` | render | Matches the drop to its song id, decodes, checks, measures loudness, writes 48 kHz WAVs |
| `stems` | `stems` | worker | Uses dropped stems; otherwise Demucs on Modal (`gpu` route) |
| `align` | `align` | worker | WhisperX on Modal, then the lyric matcher (TypeScript, pure, tested), then the transcript |
| `beats` | `beats` | worker | beat_this on Modal (or CPU), sections from tags, energy per beat |
| `character` | `character_sheet` | worker | The bible text and the reference sheet, through the `stills` route or Nano Banana Pro |
| `board` | `direct_mv` | worker | The music Director and Check MV |
| `keyframe` | `keyframe` | worker | Two candidates a shot from the sheet and the set plate; the stillmatic is a render job |
| `i2v` | `mv_generate` (fan-out, one child per shot) | worker | Scene shots through `general`, `wide` or `cheap`; performance shots through `performance` with the vocal stem cut to the shot as an audio reference |
| `lipsync` (optional) | `lipsync` | worker | Repairs a drifted mouth with a re-sync model, or makes the performance from image plus audio (route `lipsync`) |

Every paid step is checkpointed in R2 under `orders/{orderId}/pieces/{pieceId}/shots/`,
so a retry never pays twice ("maybe spent" is never "spent nothing").
Fan-out uses `enqueueFamily`; the assemble step waits on `pending_children`.

### 4.7 Data (one additive migration per package)

- `songs` (row per song: lane, title, source, status, rights, current sheet and alignment versions).
- `characters` (lane-private: name, bible text, approved sheet keys, status) and `character_refs`.
- `mv_shots` (per piece and board version: shot number, kind, route, takes, picked take, status, cost).
- Gate kind `song_review`; lesson stage `song` (the stages `bible`, `board` and `shot` already exist).
- New routes in `shared/providers/routes.ts`: `song` (Eleven Music), `song_suno` (a stub that refuses until the adapter exists), `lipsync`, `avatar`, and `images_pro` (Nano Banana Pro).

## 5. Suno in the workflow

### 5.1 The Suno sheet

The Studio writes one sheet per song, per lane, through the `song_sheet`
agent run with the lane's bible and its `song` lessons. It arrives as a
Telegram card linking to a web page with a copy button on each field, and
as a `.md` file under `songs/{lane}/{songId}/sheet-v{n}.md`.

What it holds:
- **Song id** (S-0007), to paste into the Suno title or notes so the drop can be matched.
- **Title.**
- **Style prompt**: genre, tempo, instruments, vocal type, mood, production. Never an artist or song name (Suno and ElevenLabs both forbid it).
- **Exclude styles.**
- **Lyrics** with Suno's section tags on their own lines: `[Intro]`, `[Verse 1]`, `[Pre-Chorus]`, `[Chorus]`, `[Bridge]`, `[Outro]`, and only a few bracketed performance cues.
- **Target length**, and the vocal choice (one of Rye's Suno voices or personas, if he has them).
- **What to bring back**: the take's WAV, and Get Stems, Split from Mix, Vocals.

A short made-up example of the lyrics field (not a real hymn):

```
[Verse 1]
We set the seed in the morning cold
and the morning set the seed in us

[Chorus]
Root and rain, root and rain,
what we tend will tend us again
```

Lyric rules per lane live in the lane's `voice.md` and `song` lessons: for
hymns, short singable lines, one picture per line (the Director needs it),
a chorus a room can sing. Divine Union sheets also run the kayfabe checks
(Check MV12). Sincere lanes never see kayfabe text.

### 5.2 Rye's side (about 20 to 30 minutes a song)

1. Open the sheet on his phone or laptop. Paste the fields into Suno's custom mode, or ask his own Claude Code to do it through the official Suno MCP (5.3).
2. Generate, listen, pick a take. He can say which other takes came close ("B was close, faster"), which teaches the sheet writer.
3. Get Stems, Split from Mix, Vocals (10 credits). Download the take's WAV and the vocal stem from his paid plan. One song uses one of his monthly downloads (20 on Pro, 60 on Premier).
4. Drop the files at `/drop` (or in Telegram) with the song id, and tick "downloaded from my paid Suno plan".

### 5.3 The Suno MCP in Rye's own sessions

This is optional, and it runs only in Rye's own Claude Code or Claude app:
- Add the official connector: `claude mcp add --transport http suno https://api.suno.com/mcp`, then `/mcp` to sign in.
- A small Claude Code skill, `suno-sheet` (one of W5's skills for Rye's sessions), reads a sheet, asks Suno for two takes, can ask for the lyric timings, and reminds him to download and drop.
- **The Studio server never holds a Suno login or token.** The MCP is made for an assistant acting for a signed-in person. Nothing in Suno's pages allows unattended server use, and its terms ban robots. So it stays attended.

### 5.4 Switching to the official API

The song source sits behind one interface, `SongSource`:
- `suno_manual`: sheet out, files in (today);
- `suno_api`: the adapter, once Rye is accepted;
- `eleven_music`, `lyria`, `upload`.

When Rye is let into the partner program:
1. Read the API terms first. Do API songs count as permitted Downloads? Is automation allowed? What does it cost?
2. Add a `suno` provider adapter in `shared/providers/adapters/`, with fakes and a price in the routes table.
3. Make every call idempotent: generate once per sheet version, checkpoint the result, and never generate again on a retry.
4. Keep G-song. Rye still picks the take. The API saves his copy-and-paste, not his ear.

**Rye's application step:** fill in Suno's partner interest form, linked from
Jack Brody's July 2026 LinkedIn post (Digital Music News, section 2.1), and
sign in at platform.suno.com if invited. A suggested pitch: "a small studio
that writes lyric and style sheets with Claude and makes music videos for
its own songs, with a human approving every take." It is on his shortlist
as decision 8.

## 6. The performer question (a decision for Rye)

The live-spine rule (plan section 2b) says on-screen talking is always live,
with no AI presenters and no AI lip-sync by default. The reference video's
singer is an AI character with lip-sync. So this is Rye's call.

Costs are for one 4.5-minute video (section 8).

**(a) Rye performs on camera, with AI scenes around him.**
- How: director mode writes a shoot list. The song plays from a speaker, and Rye lip-syncs through 3 or 4 setups, 2 or 3 full passes each. The Studio cuts his performance on the beats and generates the scenes between.
- Pros: keeps the live spine whole. No identity drift. No lip-sync model risk. It is his face, so it builds his presence.
- Cons: 1 to 2 hours of shooting a song. Miming a voice that isn't his reads false, so the Suno vocal should be his own (a Suno custom voice on a paid plan) or one he can own on camera. In Divine Union he can only appear as Brad Gardens.
- Cost: about **$20 to $50** (scenes only, about 60% of the runtime).

**(b) An AI character performs, with singing lip-sync.** An exception to
the no-AI-presenter default, for the `music_video` format only.
- How: one invented character per lane or series, approved at G-character. Performance shots through Seedance 2.5 with the vocal stem as the audio reference, with OmniHuman v2 or Kling Avatar as the trial alternatives.
- Pros: exactly the look Rye asked for. No shoot. One character can carry the whole hymn series. A song performance isn't a presenter giving facts, so the reason behind the rule (real talk stays real) still holds.
- Cons: the most expensive. Lip-sync on singing can look uncanny, which is why the bake-off comes first. YouTube's "inauthentic content" rules punish mass-produced templated videos, so keep the volume low.
- Truthfulness:
  - the character never resembles a real person;
  - it is credited as a character, never presented as a real singer (Suno's terms forbid passing output off as someone else's work);
  - "Animated with AI tools" goes in the description and on the end card;
  - the platform AI labels are set true everywhere. They are required for AI music anyway.
- The Check (MV07) refuses a performer in any other format, so the exception stays in its box.
- Cost: about **$115 to $120** standard, about $250 best.

**(c) No singer: story scenes plus kinetic lyrics.**
- How: every shot illustrates its line. Big kinetic lyric cards on the hooks, karaoke captions throughout.
- Pros: the cheapest and the safest. No lip-sync risk. It fits hymns well, because people sing along to words on screen. It ships first (MV.5), before M2's generation lands.
- Cons: no performer pulling the viewer in; further from the reference.
- Cost: about **$25 to $40**.

**Recommendation: (b), for `music_video` only, piloted on one hymn**, with:
- (c) as the lean option, and as the automatic fallback for any performance shot that fails lip-sync QC twice;
- (a) whenever Rye wants to be in a video, mainly in the Rye lane or with his own voice.

Why (b): it is what Rye asked for, and every Suno video carries an AI label
anyway. A disclosed, invented performer misleads no one, and the scoped
Check keeps the live-spine default everywhere else. The pilot's blind
review against a lean (c) cut of the same hymn shows whether the extra
$80 or so is worth it.

## 7. Lanes

| Kind of music video | Lane | Rules |
|---|---|---|
| Hymns of the ReGeneration (7 songs, such as "We are the Land", "Better & Better & Better", "Wasteland into Wonderland") | **Regen Civics** | Credit "Hymns of the ReGeneration". Sincere, family co-viewing, "not made for kids". Audio and lyrics come only from Rye's drop |
| ReGen Ship songs (shanties) | Regen Civics, series `#ship` | Playful, still sincere |
| Priestess series songs | Regen Civics, series `#priestess` | Mythic framing, as in the bible |
| Rye's own songs | Rye | His face and name are fine here; option (a) fits best |
| Divine Union songs | **Divine Union** | Kayfabe: sung in character, total sincerity; "comedy" never appears anywhere; every price in the lyrics or on screen clears the floor ($11,111 or an absurd unit); health-type claims are flagged on the card; never linked to Rye (his character is Brad Gardens); never published to the multiplayer.earth reel. Budget is $20 a month, so lean only unless Rye raises it |
| Amora | On hold | Through Regen Civics, marked, if at all |

**Walls:**
- Songs, sheets, characters and sets are lane-private. A Divine Union character never appears in a Regen Civics video, and the reverse.
- Every agent run (sheet, Director, critic, packager) loads one lane's bible and lessons. A test per package asserts that a sincere lane's prompt carries no Divine Union text.
- A music video and its chorus shorts publish only to their own lane's accounts.
- **Separate from the ReGen Civics platform** (CLAUDE.md rule 4): song audio and lyrics come in as files Rye drops. The Studio never fetches from regencivics.earth, its buckets or its accounts, and shares no code or tokens with it. The Suno account should be Rye's own, not one the platform uses (decision 7).

## 8. Costs, with the math

**Assumptions for one video:**
- The song runs 4.5 min, or 270 s.
- An average shot is 3 s, so 270 / 3 = **90 shots**.
- Generated clips bill at least 5 s (Seedance at least 4 s; we plan 5).
- Keyframes: 2 candidates a shot, 180 images.
- Reroll factor: 1.3 lean, 1.5 standard, 2.0 best.
- Option (b): 40% performance shots (36) and 60% scenes (54).
- Claude: sheet $0.15, Director about $0.60, critic 3 rounds at $0.10, packaging $0.20, plus retries: about $2 to $5.
- Stems, alignment and beats on Modal: about $0.10.
- The song is $0 to the Studio (Rye's Suno plan, section 8.2).

**Lean (option (c), or (a) without the performance shots):**
- Keyframes: 180 x $0.04 = $7.20
- Motion: 45 shots as stills with parallax ($0); 45 shots generated at 5 s = 225 s; x 1.3 = 293 s
  - at Wan 3.0 480p plus our own upscale (W3): 293 x $0.05 = $14.65, plus about $1 of Modal = $15.65
  - or at 720p: 293 x $0.10 = $29.30
- Claude $2, Modal analysis $0.10
- **Total: about $25 (480p plus upscale) to $39 (720p)**

**Standard (option (b)):**
- Character sheet: 12 views x 2 rounds x $0.134 = $3.22 (once per character, reused after)
- Keyframes: 180 x $0.04 = $7.20
- Scenes: 54 x 5 s x 1.5 = 405 s x $0.10 (Wan 3.0, 720p) = $40.50
- Performance: 36 x 5 s x 1.5 = 270 s x $0.2312 (Seedance 2.5, 720p, Replicate) = $62.42
- Claude $3, Modal $1
- **Total: about $117** (about $114 for later videos that reuse the character)

**Best:**
- Character sheet: $5
- Keyframes: 180 x $0.134 (Nano Banana Pro) = $24.12
- Scenes: 54 x 5 s x 2.0 = 540 s x $0.2312 (Seedance 2.5) = $124.85
- Performance: 36 x 5 s x 2.0 = 360 s x $0.2312 = $83.23
- Lip-sync repair on 12 close-ups: 48 s x $0.133 (sync-3) = $6.38
- Upscale to 1080p on Modal: about $3; Claude $5
- **Total: about $252**

**Option (a)** at standard: scenes only, 54 shots: keyframes 108 x $0.04 =
$4.32, scenes $40.50, Claude $3: **about $48**. At lean: **about $20**.

**Chorus shorts.** A 16:9 720p shot cropped to 9:16 is only 405 px wide, too
soft. So the shorts regenerate their chorus shots at 9:16: about 20 shots x
5 s = 100 s, at $0.10 to $0.23 a second, **$10 to $23** more per video. A
blind trial can test an upscale-and-crop instead (W3).

**For comparison:** SLOPCANNON, one pass, 270 x $0.222 = $59.94; with 1.5 x
rerolls, about $90.

### 8.1 Against the $450 cap

The running costs are about $165 to $230 a month, which leaves about $220 to
$285 for generation: Regen Civics $180, Amora $25, Divine Union $20, reserve
$30 (plan section 9).

- **A standard hymn video plus its shorts is about $130**, about 72% of Regen Civics' month. One a month leaves about $50 for the lane's other fills.
- **A lean hymn film is about $25 to $40**, so three or four a month fit.
- **Best ($250) is over one lane's month.** It needs Rye's yes and a raise from the reserve.
- A suggested path through the 7 hymns: the pilot (standard plus a lean cut of the same hymn for the blind compare), then 1 standard and 2 lean a month. All seven are done in about 3 months for about $400 to $450 of generation in total.
- Divine Union: lean only on its $20 unless Rye moves money.

### 8.2 Fixed costs

- **Suno:** Rye's plan. If the Studio pays it, it joins the running costs at $10 (Pro) or $30 (Premier) a month. Premier's 60 downloads and Advanced split only matter if he makes many songs (decision 6).
- **ElevenLabs Creator** ($22, already in the budget) covers Eleven Music at $0.15 a minute.
- **Modal** stays inside the free credit at this volume.

## 9. Self-learning hooks

These follow plan section 10 and the memory engine (WP 0.7).
- **Feedback stages:** `song` (new) for sheets and takes; `bible` for characters; `board` and `shot` for the shot list and single shots; then `edit`, `critic` and `package` as today.
- **Notes become taste lessons,** per lane: "hymn choruses under 8 words a line", "no city sets for land hymns", "she never smiles while singing the verses".
- **Implicit signals** (recorded with `recordFeedback()`, factual text):
  - which Suno take he picked, and the ones he named as close;
  - his edits to the sheet (before and after);
  - which keyframe candidate he kept;
  - which shots he re-rolled, and why;
  - alignment nudges (a word moved 120 ms);
  - lip-sync fails by engine;
  - shorts he dropped.
- **Metrics per stage** (`shared/metrics.ts`): first-pass shot approval, reroll rate per engine, cost per finished second, lip-sync pass rate, identity drift (a face-crop distance to the sheet), alignment nudges per song, time from drop to approval.
- **Swappable stations** (WP 0.8): each new station gets a recipe: `song.sheet`, `song.source`, `stems`, `align`, `beats`, `character`, `board`, `keyframe`, `i2v.scene`, `i2v.performance`, `lipsync`.
- **Planned shadow trials:**
  - Seedance 2.5 against OmniHuman v2 and Kling Avatar v2 on the same performance shots, as a blind compare card;
  - Wan 3.0 at 480p with our upscale against 720p (W3);
  - Nano Banana Pro against Seedream on identity.
- **The Evolve review** (monthly) checks Suno's API status, the lip-sync and video prices, and the routes' `checkedOn` dates.

## 10. Milestones and work packages

**Placement.**
- **Right after M1** (needs only 1.1, 1.5, 1.6, 1.7 and the Modal adapter): the song asset, the sheet, analysis, karaoke captions and the lyric film. Hymn lyric films can ship before any generation is built.
- **With M2:** keyframes and image-to-video reuse 2.5's provider path, color match and fill compositing. Eleven Music songs join 2.4. The character bible is the first piece of M4's bible, built early and reused there.
- **M4 (director mode)** picks up option (a)'s shoot list for a song.

| WP | Package | Depends on | Days |
|---|---|---|---|
| MV.1 | Song asset: `songs` table, `song/1`, the `songs/` prefix, drop accepts song files and lyrics, the rights record, G-song (`song_review`) | M1 | 3 |
| MV.2 | Suno sheet: `song_sheet` purpose, lane-scoped, kayfabe checks for Divine Union, the card and web page with copy fields, the `suno-sheet` skill for Rye's sessions | MV.1 | 2 |
| MV.3 | Analysis on Modal: stems (Suno first, Demucs fallback), WhisperX plus the lyric matcher, beat_this, sections from tags, energy; karaoke preview with nudges on the song card. **Spike day 1:** alignment on 3 hymns | MV.1, 0.6 Modal | 5 |
| MV.4 | Karaoke captions in 1.5: caption mode `karaoke` in HyperFrames and libass, grouped by lyric line, ported from `stations/04-cut/plan.ts` | 1.5 | 2 |
| MV.5 | Lyric film (option (c)) end to end: a board-lite Director (stills, parallax, kinetic lyric cards), the music assemble mode, music QC checks, packaging with AI flags and credits. **First shippable** | MV.3, MV.4, 1.6, 1.8 | 4 |
| MV.6 | Characters: bible text, reference sheet, G-character (`bible` gate), lane-private reuse | MV.1, `stills` route | 3 |
| MV.7 | Music Director: `board/1`, Check MV01 to MV14, beat snapping, estimate, keyframes, stillmatic, G-shots (`animatic`) | MV.5, MV.6 | 5 |
| MV.8 | Generate: scene and performance routes, fan-out per shot, checkpointing, reroll window and picture lock (W6), frozen-frame trim (W10), color match | MV.7, M2 2.5 | 4 |
| MV.9 | Performance and lip-sync: Seedance audio references, the lip-sync QC, repair route, fallback to (c), the bake-off as a 0.8 trial. **Spike day 1:** one chorus, 8 shots, 3 engines, about $15 | MV.8 | 4 |
| MV.10 | Chorus shorts at 9:16, the music critic rubric, frame notes mapped to shots | MV.8 | 2 |
| MV.11 | Songs by API: the `SongSource` interface, the Eleven Music `song` route (and Lyria as a trial) | MV.1, M2 2.4 | 1.5 |
| MV.12 | Suno API adapter, **only once Rye is accepted** and the terms are read | MV.11 | 2 |
| | **Total** | | **37.5** |

With three builder agents, as in M1, that is about 3 weeks of calendar time
after M1, with MV.8 and MV.9 waiting on M2's 2.5.

**Hot files** (each package appends in its own marked block): `shared/lanes.ts`
(format), `shared/jobs.ts`, `shared/db/schema.ts`, `shared/agent.ts`
(purposes), `shared/providers/routes.ts`, `stations/10-plan/flow.ts`,
`stations/14-render/` (assemble mode, captions). `docs/contract.md` and
`CLAUDE.md` change only at merge, by the coordinator (`song/1` and
`board/1` join the contract table).

**Spikes, with pass marks:**
- **S-MV1 alignment:** on 3 hymns, at least 90% of line starts within 150 ms, and a median word error of 120 ms or less. If it fails, the nudge preview becomes a required step, not an optional one.
- **S-MV2 lip-sync:** one chorus, 3 engines, judged blind by Rye. If none passes, option (b) waits and (c) ships.
- **S-MV3 identity:** 20 keyframes from one sheet; the critic and Rye flag drift. If it fails, try Nano Banana Pro before Seedream.

## 11. Test plan

**Unit** (offline; fakes for every provider; the contract validator never mocked):
- The sheet writer's output: tags on their own lines, no artist or song names, the length target, lane walls (a sincere sheet has no kayfabe text; a Divine Union sheet passes the price floor and never says "comedy").
- The lyric matcher, on fixtures: dropped words, ad-libs, a repeated chorus, melisma (one word over many notes), a missed line, a word sung twice.
- Beat snapping and shot-length math; every Check MV rule, each with a failing fixture.
- The estimate math against section 8's worked numbers.
- Karaoke ASS: one event per word-state, no overlaps, the line grouping, the kit colors.
- G-shots refuses a song with no rights record.
- Check MV07 refuses a performer outside `music_video`.

**Integration** (real ffmpeg, in the Docker verify stage, on the image's own build):
- Render a 20 s music video from fixture clips and a generated test song (a click track plus a synthetic tone "vocal").
- The audio is the song: same length to the frame, cross-correlation offset 0.
- Every cut lands on a beat frame.
- Each karaoke highlight starts within one frame of its word.
- Loudness at -14 LUFS for YouTube; no frozen first frames.

**Acceptance (Rye's real test):**
1. One hymn, end to end: Rye drops the Suno take and vocal stem, approves the song card, the character, and the board with its estimate. The Studio generates, he reviews, it packages.
   - The actual spend lands within 15% of the G-shots estimate.
   - Rye approves the cut.
   - The YouTube package has the AI label, the credits, the lyrics, the SRT, and chapters.
2. The same hymn as a lean lyric film, judged blind against the full video.
3. One sheet-first song: the Studio writes the sheet, Rye makes it in Suno, drops it, and a lyric film comes out.

## 12. Decisions for Rye

1. Performer: (a) you, (b) an AI character for music videos only, with disclosure, or (c) no singer? (Recommended: (b), piloted on one hymn.)
2. Who sings the hymns on screen: a new character, or the priestess?
3. Which hymn is the pilot?
4. Pilot tier: lean (about $30), standard (about $120), or best (about $250)?
5. Is one standard music video a month inside Regen Civics' $180 OK?
6. Your Suno plan: Pro (20 downloads) or Premier (60, Advanced split), and does the Studio budget pay for it?
7. Is your Suno account your own, separate from the ReGen Civics platform?
8. Apply to Suno's API partner program now?
9. Use the Suno MCP in your own Claude Code to make songs from the sheets (the Studio server never holds your Suno login)?
10. The credit line on hymns: "Hymns of the ReGeneration" alone, or also "Lyrics by Rye Cordon with Claude"?
11. Make one SLOPCANNON video by hand as a quality bar (about $60 to $90, on your own card)?
12. Divine Union songs: now, or later?

## 13. Sources (all read 2026-11-19 unless marked)

Suno:
- Digital Music News, "Suno is Opening an API Partner Program", 2026-07-03: https://www.digitalmusicnews.com/2026/07/03/suno-is-opening-an-api-partner-program/
- Music Business Worldwide, Suno MCP and platform.suno.com, 2026-10-30: https://www.musicbusinessworldwide.com/sunos-new-mcp-tool-lets-users-make-songs-inside-chatgpt-claude-and-gemini-as-its-developer-api-gets-a-sign-in-portal-but-remains-in-beta/
- Suno MCP (beta) release note, 2026-10-28: https://suno.com/release-notes/suno-mcp-beta
- Suno MCP help: https://help.suno.com/en/articles/14551361 and https://help.suno.com/en/articles/14551425 ; product page https://suno.com/mcp
- Suno pricing: https://suno.com/pricing
- Suno terms (revised 2026-08-10, effective 2026-09-03): https://suno.com/terms
- Suno help, stems: https://help.suno.com/en/articles/13925185
- Download caps since 2026-09-03 (third party): https://mubert.com/blog/suno-download-caps

Song APIs:
- Eleven Music terms (updated 2026-10-09): https://elevenlabs.io/music-terms ; docs https://elevenlabs.io/docs/capabilities/music ; API pricing https://elevenlabs.io/pricing/api
- Gemini API pricing (Lyria 3.5, Nano Banana, Omni): https://aistudio.google.com/docs/pricing
- MiniMax Music 2.6 on fal: https://fal.ai/models/fal-ai/minimax-music/v2.6/llms.txt
- Mureka (secondary): https://apiframe.ai/guides/mureka-api-guide
- Earlier Studio research: `docs/research/2026-11-08/audio.md` section 3

Toolchain:
- Demucs: https://github.com/facebookresearch/demucs
- RoFormer weights license example: https://huggingface.co/Ryan5453/unblend
- lyric-align: https://github.com/ijuinryukichi/lyric-align
- Whisper line-start accuracy (self-reported): https://github.com/subculture-collective/undertow/issues/10
- Separation artifacts and alignment: https://arxiv.org/pdf/2102.09202
- beat_this: https://github.com/CPJKU/beat_this
- all-in-one: https://github.com/mir-aidj/all-in-one
- BFL pricing: https://docs.bfl.ai/quick_start/pricing.md
- Seedance 2.5 launch (2026-07-31): https://seed.bytedance.com/en/blog/one-take-creation-flexible-referencing-introducing-seedance-2-5
- Seedance 2.5 audio references and prices: https://docs.together.ai/docs/seedance2.5-quickstart
- Avatar and lip-sync prices (checked 2026-11-14): https://www.teamday.ai/blog/best-ai-avatar-models-2026
- Kling AI Avatar v2 on fal: https://fal.ai/models/fal-ai/kling-video/ai-avatar/v2/pro
- Vendor-written lip-sync comparison: https://vibemv.app/blog/best-ai-lip-sync-music-video-tools
- Video engine prices: `docs/research/2026-11-08/video-models.md` section 3 (provider pages read 2026-11-08)

The reference and its tool:
- "Working as Intended (audio fix)": https://www.youtube.com/watch?v=Z6_ENp_fO_Y ; channel https://www.youtube.com/@telosapien
- SLOPCANNON: https://slop.cc/ , https://slop.cc/faq , https://slop.cc/terms (effective 2026-11-18)
- hermes-slopcannon plugin: https://github.com/vincitamore/hermes-slopcannon

Platforms:
- YouTube, disclosing altered or synthetic content: https://support.google.com/youtube/answer/14328491

## Handoff Breakdown

| YOU (Rye) | CLAUDE CODE (coordinator) | WAITING ON YOU |
|---|---|---|
| Answer the 12 decisions above | Review this plan, commit it, and add MV.1 to MV.12 to `docs/BUILD.md` after your answers | Decisions 1 to 12 |
| Apply to Suno's partner program, if decision 8 is yes | Plan MV.1 to MV.5 as soon as M1 closes | The pilot hymn's Suno take and vocal stem, dropped at `/drop` |
| Pick the pilot hymn; download its take and vocal stem from your paid plan | Run spike S-MV1 on 3 hymns once you drop them | Your Suno plan choice |
