# The Film Studio: raw ideas and footage in, finished films out

*Plan, 2026-11-08. Research behind it is in `docs/research/2026-11-08/`, six
tracks with sources and dates:*
- *`video-models.md`: generation models, prices, aggregators, Higgsfield.*
- *`transform-vfx.md`: transforming real footage, compositing, consent.*
- *`audio.md`: voice, lip-sync, music, SFX, mixing.*
- *`assets-broll.md`: stock, B-roll matching, graphics, finishing, the library.*
- *`agentic-filmmaking.md`: orchestration, data model, QC, gates, our own MCP.*
- *`story-and-platforms.md`: story rules, retention, AI labels, kids, IP.*

*It builds on the Studio design (`docs/plans/2026-10-15-studio-design.md`)
and does not replace it. That design becomes the finishing layer every film
goes through.*

## 1. What Rye gets

One Telegram chat, three doors. Every door ends in the same place: finished
cuts for TikTok, Reels, Shorts and YouTube, approved by Rye, with the system
learning from every call he makes.

| Door | Rye sends | The studio returns |
|---|---|---|
| **Cut it** | A raw video ("here's 3 minutes of me on living fences") | Many shorts and a YouTube cut, now with B-roll, stock, graphics, music, and AI cutaways of what he describes |
| **Make it more** | Real footage plus a prompt ("our RV turns into a pirate ship and we fire the cannons") | His footage, kept real where it matters, with transformed hero beats, generated cutaways, VFX elements, sound design and a score |
| **Make it from nothing** | An idea, typed or as a voice note (the priestess time-travel episode) | A written, designed, storyboarded, voiced, scored and edited original film, plus 4 or 5 shorts cut from it |

The three doors share one engine. A short with two AI cutaways, a pirate-ship
sequence and a 12-minute original film are all the same thing to the system:
a list of shots, where each shot is either real footage, stock, a graphic, a
generated shot or a transformed shot. Building the engine once serves all
three.

## 2. The facts that shaped this plan

1. **The models are good enough, and the rankings changed this fall.**
   - **Seedance 2.5** leads image-to-video and takes up to 30 reference images for consistent faces.
   - **Wan 3.0** leads text-to-video at about a third of Seedance's 1080p price.
   - **Kling 4.0** launched October 15. Google's **Gemini Omni 1.2** (November 5) is the cheap draft engine.
   - **Sora 2's API is gone** (September 24), and Veo 3.1 is being retired.
   - Any plan that hardwires one model breaks within months. The studio needs a provider layer that swaps models by config.
2. **No model transforms a 3-minute video in one job.**
   - The caps are 8 to 30 seconds per job.
   - No vendor guarantees a real face survives a full restyle.
   - So "Make it more" transforms only the hero beats (15 to 40 seconds of a piece) in 5 to 10 second chunks. It keeps dialogue and close-ups real and always keeps the original audio. That's also what makes it look good.
3. **The storyboard is the money gate.** Everyone who has made a 5 to 20 minute AI film reports the same lesson:
   - Approve a cheap animatic (still frames timed to the real voiceover) before spending on video.
   - Retry one shot at a time, never the film.
   - Cap the retakes. Higgsfield's own feature film needed 64 generations per final shot without QC; the CEO called it a slot machine.
4. **"One prompt" really means one structured brief.** The Higgsfield documentary post and the "novel to film" workflow run the same order:
   - story;
   - bible (characters and locations);
   - cheap stills;
   - animatic;
   - video;
   - QC and targeted regeneration;
   - edit in code.
   Our system makes that order automatic, with Rye approving at three points instead of babysitting every step.
5. **The vendors' MCPs can't run from the bot.**
   - The Higgsfield, ElevenLabs, fal and Runway MCPs all sign in through a browser now. A headless server process can't do that.
   - So the bot calls the vendors' REST APIs with keys, through our own tools that check the budget before every paid call.
   - The vendor MCPs stay useful in Rye's own Claude chat for exploring looks.
   - We add our own MCP server, so Rye can run the studio from Claude chat too.
6. **AI content gets labeled, and channels that look templated get demonetized.**
   - YouTube auto-labels realistic AI since May 2026.
   - Its "inauthentic content" rule judges the whole channel.
   - Instagram requires an "AI-generated profile" label for accounts built around an AI person (since August 31).
   - The audience penalty is for hiding AI, not for using it.
   - The design answer is Rye's real face and land as the anchor, disclosure on everything, and no two episodes on the same template.
7. **Budget reality.**
   - The old ceiling of about $20 a month buys roughly one finished minute of generated video.
   - Shorts with a few AI cutaways cost about $2 to $10 each.
   - A pirate-ship sequence costs about $40 to $135 per finished minute.
   - A 10-minute original film costs about $170 (draft-grade engines) to $820 (1080p hero quality), plus voice and music.
   - Section 10 has the tiers.

## 3. How it runs, three examples

### 3a. "Cut it": a 3-minute video of Rye

1. Rye sends the video and types "shorts plus a YouTube cut".
2. As today, it is captured, normalized (HDR tone-mapped once, constant frame rate, voice denoised) and transcribed.
3. The story brain mines the clips. The B-roll station reads the transcript and marks **visual moments**, for example "living fences" at 0:42 or "the bones of trees" at 1:15. It finds a picture for each, trying in order:
   - Rye's own footage library ("search my footage");
   - stock we already licensed;
   - Pexels, Pixabay or Coverr;
   - a HyperFrames graphic;
   - an AI cutaway, made by an image model and then animated in 5 to 8 seconds;
   - nothing.
   A vision check rejects logos, wrong content and people shown badly.
4. The Director writes each clip's edit decision list (EDL), the Studio contract v3:
   - cuts;
   - framing;
   - calm captions;
   - inserts on word boundaries;
   - the music bed and hits;
   - an optional voiceover line;
   - hook variants.
   The Check stage enforces the craft rules, the critic looks at the preview stills, and ffmpeg renders the base while HyperFrames renders the graphics layer.
5. **Telegram:** one card per clip as today. A new contact sheet of the inserts has Swap / Remove / Use my footage buttons. Every tap teaches the ranking.

Cost: about $0.15 to $0.50 per source for stock search and embeddings, plus $2 to $10 per clip that carries generated cutaways.

### 3b. "Make it more": the RV becomes a pirate ship

1. **Consent first.** The bot asks who is in the footage and checks a signed release for each friend. Releases are a one-time photo of a signed page, or a tap on a release link. No release, no transform of that person's face; the beat stays real or the person is masked. No minors get transformed.
2. Normalize and transcribe as usual. A vision pass logs every shot: who is in it, interior or exterior, camera motion.
3. **Treatment card (Gate 1).** Claude proposes the edit:
   - "Keep the RV dialogue real.
   - Transform 4 beats: the exterior pull-away (becomes the ship under sail), the window shot (becomes the deck), the 'fire!' moment (a cannon broadside cutaway), and the ending (the ship sails into the sunset).
   - Add music: a sea-shanty score.
   - Estimated cost $45 to $70, ready in about 2 hours."
   Rye taps Approve, edits the note, or Kills.
4. **Look frames (Gate 2, cheap).** An image model turns real stills from each beat into pirate-ship style frames, two candidates each. Rye picks, or lets the critic pick.
5. **Shoot.**
   - Interior beats go through an identity-preserving transform: Beeble SwitchX keeps the people's real pixels and rebuilds only the world around them. Runway Aleph 2.0, steered by the approved style frame, is the alternative.
   - Exterior and cannon shots are generated from real first frames (Seedance 2.5 or Kling 4.0).
   - Stock VFX elements (muzzle flash, smoke) are composited with mattes (SAM 3 and MatAnyone 2) where smoke passes behind people.
   - The color of each generated shot is matched to the real footage, and one grain pass unifies them.
6. **QC** checks each take:
   - face similarity to the real friends;
   - flicker;
   - stray text;
   - a vision check of a contact sheet.
   A failed take is retried once with a fixed prompt, then goes to Rye.
7. **Edit.** Real audio stays under everything. Generated SFX (cannon booms, waves, creaking wood) and the score are mixed under the dialogue.
8. **Telegram (Gate 3):** the finished sequence, plus a 9:16 short and a loop version.

Cost about $25 to $75 per video. About 1 to 2 hours of wall clock, mostly waiting on providers.

### 3c. "Make it from nothing": the priestess episode

1. Rye sends the idea, like the 12:12 PM message: suburbia, the fences, wood as the bones of living trees, the ancient forest-garden world.
2. **Showrunner** writes:
   - a logline;
   - a five-line treatment against the story rules (section 7);
   - the format (a 12-minute episode);
   - the cost estimate.
   **Gate 1, Pitch:** Rye approves the story and the budget it reserves. The cheapest place to say no.
3. **Writer** writes the script: the priestess's narration, the kids' dialogue, and scenes such as:
   - the suburb: fences, monocrop lawns;
   - the bone fence;
   - the time jump;
   - the forest-garden world;
   - home to Rye's real land.
4. **Bible.** For each character (the priestess, each kid) and location (suburb, bone-fence lane, the grove village, Rye's land):
   - an image model makes reference sheets: four angles on neutral grey for characters, empty plates for locations;
   - one style frame and one "look paragraph" set the film's look;
   - each character gets a designed voice.
   **Gate 2, Bible:** an album per character and location, plus voice samples. Redo works per item.
5. **Board and animatic.**
   - The Director breaks the script into 80 to 120 shots: camera, size, move, invariants, which bible items appear.
   - Each shot gets a cheap keyframe; a vision model picks the better of two candidates.
   - The narration is voiced line by line.
   - ffmpeg times the stills to the voice with temp music, into a low-res animatic with shot numbers burned in.
   **Gate 3, Animatic (the money gate):** Rye watches the whole film as moving storyboards for a few dollars. A note like "sh07 wrong angle" maps to that shot.
6. **Shoot.**
   - Approved shots go to the right model:
     - the cheap engine for landscapes and inserts;
     - Seedance with references for character performance;
     - lip-sync only where a face speaks on screen.
   - Every take is QC'd and retried at most twice with a fixed prompt.
   - Shots that still fail are batched into one Telegram message: Accept / Cut / Rewrite.
7. **Edit.**
   - The editor agent writes the EDL. ffmpeg assembles it: crossfades between scenes, the score ducked under the voice, the ambience bed and SFX.
   - HyperFrames renders the title card and chapter cards.
   - The disclosure end card is added.
   **Gate 4, Fine cut.**
8. **Versions.** The story brain cuts the film into the 16:9 episode and 4 or 5 re-edited shorts: a cold-open hook, a wisdom moment, a loop, a 61 to 90 second story beat, and a behind-the-scenes clip with Rye. Each comes back as a review card.

Cost: about $200 to $800 for a 10 to 12 minute episode depending on the quality tier, plus about $10 to $30 of Claude. Wall clock is about 1 to 3 days, mostly provider queues and Rye's gate replies.

## 4. The architecture

```
Telegram / Claude chat (our MCP)
        |
   Intake + router (which door? what format? which lane?)
        |
   +----------------- one project: film.json (contract v4) ----------------+
   | Showrunner -> Writer -> Bible -> Director -> Board -> Voice -> Animatic |
   |      G1 Pitch      G2 Bible                         G3 Animatic         |
   |                                                                         |
   | Shoot (provider layer + ledger) -> QC (layers 0-4) -> retry or G4       |
   |                                                                         |
   | Sound (VO, score, SFX, ambience) -> Edit (EDL v3) -> Finish (Studio)    |
   |      G5 Fine cut -> Versions (station 04, story brain) -> G6 Publish    |
   +-------------------------------------------------------------------------+
        |                         |
   Library (every asset, tagged, embedded, reused)     Learn (scoped lessons)
```

Doors A and B enter partway along:
- "Cut it" skips the Showrunner-to-Animatic chain. Its shots are mostly real footage plus inserts.
- "Make it more" uses a short treatment, look frames instead of a full bible, and real footage as the board.

### 4.1 Stations

The clip stations 01 to 05 stay as they are. The film track adds stations F0 to F13. The first table covers the stations that end at a gate.

| # | Station | Does | Agent | Gate after |
|---|---|---|---|---|
| F1 | Showrunner | Logline, treatment, format, runtime, cost estimate | Opus-class, structured output | **G1 Pitch** |
| F3 | Bible | Asset list, reference sheets and plates (2 candidates each), voices | Lists and picks; generation is code | **G2 Bible** |
| F7 | Animatic | Stills timed to the voice, temp score, ffmpeg | No | **G3 Animatic** (money gate) |
| F9 | QC | Technical, identity, text, anatomy and morphing, story fit | Vision critic (mid tier) | **G4 Shot exceptions** (batched; only shots that failed QC) |
| F11 | Edit | The EDL, then the Studio finishing layer (look, graphics, audio, loudness) | Editor writes the EDL | **G5 Fine cut** |
| F12 | Versions | Platform cuts, shorts, titles, disclosure | Story brain | **G6 Publish** |

These stations need no gate of their own:

| # | Station | Does | Agent |
|---|---|---|---|
| F0 | Intake | Idea text, voice note or footage becomes a `projects` row; reuses capture and transcribe; picks the door and the lane | Small router |
| F2 | Writer | Script (narration and dialogue), scenes. Rye sees it at G3 | Opus-class |
| F4 | Director | Shot list (schema in 4.3), with lessons scoped to shot types | Opus-class |
| F5 | Board | A cheap keyframe per shot, 2 candidates, vision pick | Picks only |
| F6 | Voice | TTS per line in each character's fixed voice, word timings | No |
| F8 | Shoot | Prompt per model, submitted through the provider layer, polled, stored in R2 | Prompt writer (mid tier) |
| F10 | Sound | Score cues, SFX, ambience, ducking plan | Picks cues |
| F13 | Learn | Gate decisions and QC verdicts become scoped lessons | Existing lessons agent |

**No agent submits paid work on its own initiative.** Generation happens in
station code, from rows that a gate approved. Every `runAgent()` keeps its
`maxTurns` and `maxBudgetUsd`.

### 4.2 Data model

New tables (Drizzle, MySQL). The full sketch is in `agentic-filmmaking.md`,
section 7.2.

| Table | Holds | Key fields |
|---|---|---|
| `lanes` | A lane bible (section 5) | Name, tone (satire or sincere), canon and voice docs, kayfabe on or off, look, accounts, disclosure line, monthly budget |
| `projects` | One project | Door, lane, format, status, budget, reserved and spent amounts |
| `assets`, `asset_versions` | Bible items | Kinds: character, location, prop, style, voice, music theme. Each has invariants, versioned images in R2, and an approved version |
| `scenes` | Scenes in order | Script text |
| `shots` | The shot list | The v4 shot spec, status, max takes, locked take |
| `takes` | Every generation attempt | Kind (board, draft, final), provider, model, prompt, refs pinned to versions, seed, cost, status. A `recipe_hash` cache means re-running a plan never pays twice |
| `qc_results` | Per take, per layer | Defects, prompt fix |
| `audio_items` | Sound | VO lines, dialogue, music cues, SFX, each with its recipe and license |
| `gates` | Open decisions | Kind, payload, status, decision note, decided via (Telegram or MCP), version. The version stops a Telegram tap and an MCP call from deciding the same gate |
| `spend_ledger` | Money | Estimate, reserve, actual and release rows per provider call |
| `consents` | Releases | Who, what scope, R2 key of the signed release, expiry |
| `library_items` | Every reusable asset | Rye's footage shots, licensed stock, generated takes, graphics, sounds. Each has tags, an embedding, license and provenance |

These existing tables gain fields:
- `lessons` gains a scope (global, lane, project, character, shot type, provider) and a stage (story, bible, board, shot, edit).
- `agent_runs` gains a project id.

### 4.3 Contract v4: film.json

The CLAUDE.md rule holds: stations share state only through the contract.
`projects/{id}/film.json` in R2 is the source. It holds the project, bible
references, scenes and shots, validated by zod in `shared/contract.ts`. The
tables mirror it, as `briefs` mirrors `brief.json` today. A shot:

```jsonc
{
  "shot_id": "p12-s03-sh07", "order": 7, "duration_sec": 4.5,
  "purpose": "reveal",                       // establish | reveal | reaction | insert | transition | dialogue
  "beat": "The kids see the fence is made of bones",
  "source": "generate",                      // footage | stock | library | graphic | generate | transform
  "footage": null,                           // { upload, start, end } when source is footage or transform
  "narration_line_ids": ["n-031"],
  "assets": { "characters": ["priestess@v3", "kid-maya@v2"], "location": "bone-lane@v1", "style": "grove-dawn@v1" },
  "camera": { "size": "wide", "angle": "low", "move": "push_in", "lens_mm": 35 },
  "screen_direction": "L->R",
  "conditioning": "reference",               // text | first_frame | first_last_frame | reference | extend_prev | v2v
  "invariants": ["priestess holds the cedar staff in her LEFT hand"],
  "exclusions": ["no on-screen text", "no extra people"],
  "audio": { "sfx": ["dry wind", "bone clack"], "music_cue": "m-02", "duck_under_vo": true },
  "route": "performance",                    // general | performance | transform | cheap
  "qc_profile": "humans",
  "max_takes": 3,
  "status": "planned"
}
```

Text, titles and captions are never generated inside a frame. They are
always added in post by HyperFrames, so QC can treat any in-frame text as a
defect.

### 4.4 The provider layer

One interface per kind of generation:
- `ImageGen`
- `VideoGen` (with `generate`, `transform`, `extend`)
- `Voice`
- `Music`
- `Sfx`
- `LipSync`
- `Matte`
- `Upscale`

Each has adapters, chosen by a routing table in config, so a model change is
a one-line edit. Every call goes through the ledger:
1. estimate;
2. reserve;
3. submit;
4. poll the stored job id (never resubmit; resubmits bill again);
5. reconcile.

A per-provider semaphore respects concurrency limits.

**Starting routes**, with prices from the research (they move, so the table lives in config and gets reviewed monthly):

| Route | Use | Model, via | About $/s |
|---|---|---|---|
| cheap | Drafts, previz, animatic motion tests | Gemini Omni 1.2 at 360p (Gemini API); MiniMax H3 Max Turbo (fal) | 0.02 to 0.03 |
| general | Establishing shots, landscapes, inserts | Wan 3.0 (fal or Runway API) | 0.10 at 720p, 0.20 at 1080p |
| performance | Consistent characters, dialogue | Seedance 2.5 with references (Replicate at 720p, Runway API at 1080p); Kling 4.0 as second | 0.23 to 0.68 |
| transform | Real footage restyle | Beeble SwitchX (identity-first); Runway Aleph 2.0; Kling 4.0 edit | about 0.28 |
| wide | Native 21:9, keyframed camera paths | Luma Ray 3.2 | 0.06 at 720p, 0.24 at 1080p |
| stills | Bible sheets, plates, keyframes | GPT Image 2.5, Seedream 5.0 Pro, Higgsfield Soul Cinema (Higgsfield API, $0.0032 an image) | cents |
| voice | Narration, characters, Rye's clone | ElevenLabs v4/v3; Gemini TTS for drafts | about $0.08 per 1K characters |
| lipsync | Faces that speak on screen | Sync lipsync-2-pro; Kling lip-sync for drafts | 0.01 to 0.08 |
| music | Score cues, beds | ElevenLabs Music; Lyria 3; Claude-composed MIDI for timed cues | $0.15/min or less |
| sfx | Foley, ambience | ElevenLabs SFX v3; HunyuanVideo-Foley (fal) | 0.01 |
| matte, upscale | Compositing, finishing | SAM 3 and MatAnyone 2 (fal); FlashVSR or Real-ESRGAN | cents |

Railway has no GPUs, so every model runs through an API. Railway only
orchestrates, polls, composites with ffmpeg and renders HyperFrames. Keys
needed: Replicate, fal, Gemini, ElevenLabs, and later the Runway API and Beeble.
Each lives only in Railway Variables.

**Higgsfield's place.** The bot uses the Higgsfield API (prepaid, key-based)
only if Soul Cinema plates prove to be the look we want. Rye can also connect
the Higgsfield MCP in his own Claude chat to explore looks by hand. Our MCP's
`import_asset` tool pulls a look he likes into a project bible.

### 4.5 QC, in layers

| Layer | Checks | How | Cost |
|---|---|---|---|
| 0 Technical | Duration, resolution, black or frozen frames, silence | ffprobe, ffmpeg detectors | Free |
| 1 Identity | Face or character drift from the bible, or from the real person | Face embeddings against the approved sheet, threshold per character | Cents |
| 2 Text | Gibberish text, watermarks | OCR on sampled frames; any text fails | Cents |
| 3 Anatomy and physics | Extra limbs, morphing, broken handedness, screen direction, invariant violations | Claude vision on one contact sheet per take, given the shot's invariants; returns defects and a prompt fix | One small call |
| 4 Story fit | Does the shot do its job? | Same call | None extra |
| 5 Rye | Only the shots QC couldn't pass, plus the fine cut | Telegram | His time |

General vision models are weak at spotting generation artifacts. So when Rye
Redoes a shot that QC passed, that becomes a calibration example and tightens
the check. Over time QC learns his eye.

### 4.6 Sound

- **Voices are locked per character.** Each character has one ElevenLabs voice id and fixed settings, so a character sounds the same in every episode. Video models' native audio is never used for a recurring character's voice.
- **Rye can clone his own voice** with ElevenLabs Professional Clone, own voice only, for voiceover on his footage.
- **ElevenLabs default voices stop working on 2026-12-31**, so every voice we use is designed or cloned.
- **Score.** A human-chosen or human-composed main theme for each lane, for ownership and Content ID safety. Generated cues and beds under it. Claude-composed MIDI where a cue must land on a frame.
- **Mix.** Scripted ducks timed to word timestamps. Stems kept for every project. -14 LUFS integrated with a -1.5 dBTP ceiling for social; per-platform targets live in config.
- **Provenance.** Every cue logs its source and license, so a Content ID claim can be disputed with evidence.

### 4.7 The library

Every asset is saved, tagged, embedded and reusable:
- Rye's footage, cut into shots;
- licensed stock;
- every generated take, kept even when rejected;
- bible items;
- graphics and sounds.

How it works:
- Gemini describes each shot. `gemini-embedding-2` embeds keyframes, at a fraction of a cent each.
- Vectors live in MySQL and are ranked in Node, which works up to about 200k items. After that they move to Cloudflare Vectorize (about $2 to $6 a month).
- Indexing 50 hours of Rye's past footage costs about $15 to $20 one time.
- `/find bees on the comfrey` searches it from Telegram.

The library compounds. The tenth episode reuses the priestess, the grove
plates, the score themes and Rye's land footage from the first nine, so it
costs less and stays consistent.

## 5. The Studio and its lanes

*Rye's call, 2026-11-08: this is his Studio. The Most Divine Union is one
production under it, and there will be many lanes, with new ones added
whenever an idea doesn't fit an existing lane.*

A **lane** is a production line with its own identity. Lanes share one
engine, one library and one budget, and they share nothing that the
audience sees. Each lane has a **lane bible** with:
- **Audience and promise:** who it's for, and what they get.
- **Tone:** satire or sincere. Kayfabe on or off.
- **Docs:** canon, voice, and the story rules it adds.
- **Look:** brand kit, fonts, grade, music themes, and the recurring characters and voices.
- **Formats:** episode, explainer, short, series.
- **Accounts:** which channels it posts to, the disclosure line, and whether it needs Instagram's "AI-generated profile" label.
- **Its own lessons:** learned from Rye's calls in that lane only.
- **Its own monthly budget.**

| Lane | What it makes | Tone | Kayfabe |
|---|---|---|---|
| **Divine Union** | The Most Divine Union clips and episodes | Deadpan satire | On (existing rules) |
| **SEEDS** | The regeneration YouTube lane. The priestess time-travel series lives here, plus land, homestead and forest-garden films | Sincere, family co-viewing | Off |
| **Regen Civics** | Videos on all things regen civics: explainers, stories, calls to join | Sincere | Off |
| **Amora** | To be described by Rye | n/a | n/a |
| **New lanes** | `/lane new` + a description: Claude drafts a lane bible, Rye approves it, and the lane exists | Set per lane | Set per lane |

**Walls between lanes (the most important rule here):**
- **Library items are lane-private by default.** A satire asset can never land in a sincere lane's video. Rye's real land and homestead footage is the main exception: it's tagged `shared`, because every lane can use it.
- **Every agent run loads exactly one lane's bible and lessons.** The Divine Union Director never sees SEEDS canon, and the reverse holds too.
- **Each lane posts only to its own accounts.** The publish step refuses a cross-lane post, as the bio guard does today.
- **The Regen Civics lane makes videos about regen civics.** It never touches the ReGen Civics platform's systems. The existing rule stays: no shared tokens, buckets, bots or accounts, and nothing imported from that repo.

**Routing:**
- A hashtag in the caption picks the lane: `#du`, `#seeds`, `#regen`, `#amora`.
- Without one, the bot asks with one button per lane.
- **Suggested:** one private Telegram group with Topics, one topic per lane plus a "Studio" topic for budget and system messages. Each lane's cards and gates then arrive in their own thread instead of one long chat.

**Naming:** "the Studio" is the product name. The repo folder, the Railway
project and the bot keep their current names for now, because renaming live
infrastructure buys nothing yet. **Suggested:** give the Studio its own repo
when P1 starts, since it has outgrown the website repo.

## 6. Telegram, the cockpit

**Commands:**

| Command | Does |
|---|---|
| (send a video) | "Cut it" by default. A caption like "turn the RV into a pirate ship" makes it "Make it more" |
| (send text or a voice note) | `/idea`, the start of a new original |
| `/projects` | Status, spend, open gates |
| `/budget 12 300` | Sets project 12's budget |
| `/redo 12 sh07 too dark, push in slower` | Re-queues one shot with a note |
| `/find <words>` | Searches the library |
| `/consent` | Adds a release |
| `/look`, `/titles`, `/compare` | From the Studio design |
| `/stats`, `/lessons` | Existing |

**Gates:** each is one message with media, an estimate, and Approve / Redo
(reply with a note) / Kill. Between gates the bot sends only short progress
lines ("Board done, 96 shots. Animatic in about 10 minutes.").

**Budget gate:** at 80% of a project's budget the bot asks Raise / Hold /
Finish with what we have, so a run never surprises Rye with a bill.

**Big files:** films go out as video when Telegram accepts them and as a
7-day link otherwise. That fallback already exists.

**Claude chat:** our own MCP server, reached over Streamable HTTP with OAuth,
allows exactly one account, Rye's. It exposes these tools:
- `list_projects`, `get_project`, `new_project`;
- `get_gate`, `decide_gate`;
- `redo_shot`, `rewrite_shot`;
- `set_budget`;
- `get_shot`;
- `add_lesson`;
- `import_asset`.
They call the same functions as the Telegram buttons, and every decision is
echoed to Telegram, so the bot keeps the one history. Rye can run the studio
from his phone's Claude app while connecting Higgsfield in the same chat for
look development.

## 7. The story engine

The Showrunner, Writer and Director work from a story checklist condensed
from Rye's 11 resources (`story-and-platforms.md`, part a). Each project
fills it in before drafting:
- **The spine:** the Pixar spine, once upon a time, until one day, because of that, until finally.
- **Flaw and change:** a character with a wrong belief who changes (Storr).
- **Structure first:** structure decided before the words (McPhee).
- **The big change:** the shift in the world the story names (Raskin).
- **Every beat changes something:** if nothing turns, the beat goes (Saunders).
- **The ending:** pays off the want, the need and the theme together (Arndt).
- **The hook:** holds in the first 2 seconds.

Shorts get their own rules:
- **Shorts are re-edited, not trimmed.** Each gets its own hook, a single idea, and an ending that loops or lands.
- **Shorts are cut from the finished film**, never generated separately, so they cost almost nothing extra.

The lessons loop learns Rye's taste per lane and per stage. A Redo at the
Pitch gate teaches the Showrunner. A Redo on a shot teaches the prompt writer
for that model. A Redo on a fine cut teaches the editor. The system tracks
how often it predicts Rye's call at each gate. When that runs high for a
gate type, it can offer to auto-pass that gate (for example, auto-locking
shots that pass QC). The decision to turn that on stays with Rye.

## 8. Rules that protect the channel

1. **Disclosure on everything AI-made.**
   - The AI label is set at upload on every platform.
   - A description line ("Animated with AI tools from Rye's original story").
   - An end card on films.
   - Our ffmpeg renders likely strip C2PA metadata. That's untested, and the plan tests it in Phase 1. Until then, we disclose by hand on every upload.
2. **The real anchor.** Every original episode opens or closes on Rye's real land and real face. That builds trust and is the best defense against the "inauthentic content" rule.
3. **No templates.** The Showrunner rotates structures, eras, whose flaw drives the story, and endings across episodes. A lesson enforces it.
4. **Consent.**
   - A signed release for every real person whose face is transformed or put into generated shots.
   - No real minors are transformed.
   - Generated children are stylized and based on no real child.
5. **Kids.**
   - The priestess series is positioned as family co-viewing, set "not made for kids", and built honestly for parents.
   - If it drifts toward under-13s, it is set "made for kids" (comments off, no personalized ads) or spun off. Never mislabeled.
   - Google's terms bar apps aimed at under-18s, so the kids storyline routes away from Gemini Omni.
6. **IP.**
   - The host is an original character with an original name and an invented, clearly mythic culture.
   - "Anastasia" and "Ringing Cedars" appear in no name or title. The books are under copyright and "Ringing Cedars" has trademark filings.
   - The ideas themselves (family homesteads, forest gardens, living fences) are free to use.
   - The books' later volumes and the movement around them have drawn press criticism (`story-and-platforms.md`, 6.3), another reason to keep the character independent.
   - The "Vedic" world is framed as myth, not history.
7. **Kayfabe** rules apply only to The Most Divine Union.

## 9. Build phases

Each phase works the same way:
- TDD with fakes for every provider;
- integration renders on the image's own ffmpeg in every Railway build;
- a live test with Rye's material;
- Rye reviews it.
Planning and execution happen in separate sessions, and parallel work runs in
worktrees.

| Phase | What ships | Rye sees | Generation spend |
|---|---|---|---|
| **P0 Pilot** (by hand, as soon as the keys are in) | One 60 to 90 second piece made in a Claude Code session with the real APIs: the priestess cold open for SEEDS (suggested; needs no footage). Calibrates the look, the cost per second, and which models win on our material | A real piece to post, and true numbers | $30 to $80 |
| **P1 Finish** | Studio S1 (normalize, the brand kit, the HyperFrames graphics layer, studio audio, grade, QC). `lanes` (with the walls in section 5), `projects`, the ledger, the provider layer with Replicate, fal, Gemini and ElevenLabs adapters. The C2PA test | Clips in the new look with studio sound | Pennies |
| **P2 Enrich** | The B-roll station: the library, "search my footage", Pexels/Pixabay/Coverr, vision checks, AI cutaways, voiceover lines, music beds, the insert contact sheet. Studio S2 (Director, Check, critic, hook variants) | "Cut it" shorts with visuals added | $2 to $10 a clip with cutaways |
| **P3 Imagine** | Showrunner, Writer, Bible, Director, Board, Voice, Animatic; gates G1 to G3; the story checklist; lane bibles for SEEDS, Regen Civics and Amora | A watchable animatic of the priestess episode for a few dollars | $5 to $15 a project |
| **P4 Shoot** | Shoot through the provider layer, QC layers 0 to 4, retries, G4, Sound, Edit, Versions, G5 and G6 | A finished episode plus its shorts | $170 to $800 an episode |
| **P5 Transform** | The consent flow, transform windows, identity-first transforms, VFX elements and mattes, color match, the RV recipe | "Make it more" end to end | $25 to $75 a video |
| **P6 Chair** | Our MCP server (read-only first, then gates), `import_asset` from Higgsfield looks | The studio run from Claude chat | None |
| **P7 Out** | Posting and analytics from the earlier research (Zernio for TikTok, our own Instagram and YouTube apps), with views and retention feeding the lessons | Posts go out after his Approve | None |

**Why this order:**
- **P1 and P2** improve what Rye already sends every week, and build the foundations everything else needs.
- **P3** makes original films watchable as animatics before a dollar of video spend.
- **P4** proves the shot engine on generated material, where we control everything.
- **P5** reuses that engine on real footage, which is the hardest and least predictable case. The P0 pilot can still do a pirate beat by hand early, so Rye isn't waiting months to see one.

**The final test.** After P5, Rye uploads a fresh video and it runs through
the whole system: capture, the door it picks, every gate, the finished cuts
and the learning. That run is the acceptance test for the Studio.

Rough build time is about 1 to 2 weeks a phase. P3 and P4 run longest. P1 and the P0 pilot can run side by side.

## 10. Money

**Fixed monthly:**

| Item | Starter | Studio |
|---|---|---|
| Railway (service, MySQL, more CPU for renders; memory raised to 6 GB) | about $25 | about $35 |
| Claude for agent runs | about $15 | about $40 |
| ElevenLabs | Starter $6 | Creator $22 (or Pro $99 for heavy film months) |
| R2 storage and transfer | about $2 | about $5 |
| Zernio (TikTok posting, later) | $0 (first 2 accounts free) | $0 to $6 |
| **Fixed total** | **about $50** | **about $100** |

**Pay as you go**, per piece:

| Piece | About |
|---|---|
| A short with stock and graphics only | $0.10 to $0.50 |
| A short with 2 or 3 AI cutaways | $2 to $10 |
| A "Make it more" video (RV pirate) | $25 to $75 |
| A 10 to 12 minute original episode, draft-grade engines | about $200 |
| The same episode, 720p hero quality | about $350 |
| The same episode, 1080p hero quality | about $850 |

**Three budget tiers:**

| Tier | Monthly | Buys |
|---|---|---|
| Lean | about $100 | All clips upgraded, cutaways on the best ones, one transform video |
| **Studio (Rye's pick, 2026-11-08)** | **cap about $450** | That, plus one original 8 to 10 minute episode a month on the lean mix (720p, hero shots in Seedance) and its shorts |
| Premium | $900 and up | 1080p episodes, more transform pieces |

*Correction to the first draft: it priced Studio at $300 to $400. With about
$100 fixed and a 10-minute episode at about $320 on the lean mix, the honest
cap is about $450. The cheapest engine (Gemini Omni) is off the table for
the kids series under Google's terms, so the SEEDS episodes run on the lean
mix.*

**Suggested monthly split of the Studio cap** (the ledger enforces it;
`/budget` changes it):

| Line | Amount |
|---|---|
| Fixed (Railway, Claude, ElevenLabs Creator, R2) | $100 |
| SEEDS (one episode, or two 4 to 5 minute pieces) | $230 |
| Regen Civics (explainers with cutaways and graphics) | $40 |
| Divine Union (clips, the occasional cutaway) | $30 |
| Amora | $30 |
| Reserve (transform videos, retakes, a new lane) | $20 |

**Provider caps to set at sign-up**, so no bill can run away even if the
software misbehaves:
- Replicate: $75 a month spend limit.
- fal: $75 in prepaid credit, auto top-up off.
- Google: a $75 budget alert.
- ElevenLabs: the Creator plan, usage-based overage off.

Every project shows its estimate at Gate 1 and can't spend past its budget
without his tap.

## 11. Decisions

**Decided by Rye, 2026-11-08:**
- **Budget:** the Studio tier, capped at about $450 a month (section 10).
- **The Studio has lanes:** Divine Union is one production, alongside SEEDS (where the priestess series goes), Regen Civics and Amora. New lanes are added as ideas need them (section 5).
- **Memory:** raise the service from 3 GB to 6 GB. Rye makes the change himself, as part of the accounts walkthrough.
- **Accounts:** Rye creates Replicate, fal, Google AI Studio (Gemini) and ElevenLabs Creator. Their keys go into Railway Variables and his local `.env`, guided by the browser prompt in `docs/setup/2026-11-08-studio-accounts-prompt.md`. The Runway API and Beeble wait for P4 and P5. Higgsfield is optional.
- **The final test:** when the build is done, Rye uploads a fresh video to test the whole system end to end. That is the last acceptance test, after P5.

**Suggested, waiting on his yes:**
1. **The P0 pilot:** the priestess cold open for the SEEDS lane, made by hand as soon as the keys are in. It needs no footage or releases, and it measures real cost and quality before P4 is planned.
2. **One Telegram group with a topic per lane**, instead of one long chat.
3. **Reword the ReGen Civics rule in `CLAUDE.md`.** The technical wall stays: no shared tokens, buckets, bots or accounts, and nothing imported from that repo. A Regen Civics lane that makes videos about regen civics is allowed.
4. **Give the Studio its own repo** when P1 starts.
5. **The monthly split per lane** in section 10.

**Still open:**
1. **Amora:** one or two lines on what the lane is and who it's for.
2. **The priestess series:**
   - An original name. Candidates to clearance-check: "Elowen", "Wren", "The Grove Keeper".
   - A series title. Candidates: "Roots Through Time", "The Grove Keeper", "Seeds of Every Age".
   - Confirm family co-viewing positioning on the SEEDS channel.
3. **Rye's voice clone:** yes or no, for voiceover on his footage.
4. **Divine Union, from October:**
   - its look ("The Ministry" or "The Retreat");
   - the characters' titles (Divine Father and Divine Mother?).
5. **Housekeeping:** commit this plan and the research, and push them with the two local commits (the Studio design and the brand looks). Pushing redeploys the bot; the docs change nothing at runtime.

## 12. Risks

- **Models and prices change monthly.**
  - Mitigations: the provider layer and routing table, a monthly price review, and the recipe cache.
  - Sora's API vanished with weeks of notice, and Veo's is going.
- **The slot machine.** Generation can eat money and time. Mitigations:
  - the animatic gate;
  - per-shot take caps;
  - QC-guided retries instead of blind rerolls;
  - the per-project budget with a hard stop.
- **Faces drift and real faces get mangled.** Mitigations:
  - identity-first transforms;
  - face-similarity QC;
  - keeping dialogue and close-ups real;
  - stylized looks for generated people.
- **Content filters may block real faces or children.**
  - Seedance already rejects uploaded real faces as references.
  - P0 tests this first, and routes around it.
- **Audience trust and demonetization.** Mitigations: the real anchor, disclosure, varied structures, and Rye's taste at every gate.
- **Licensing.**
  - Every asset carries its license and provenance.
  - ElevenLabs' music terms exclude "film, TV, radio" on self-serve plans. Online episodes are probably fine, but we ask them in writing before any festival or broadcast use.
- **Unconfirmed numbers.** Several prices and limits in the research are marked unconfirmed. P0 replaces them with our own measured numbers before P4 is planned in detail.

## Handoff Breakdown

| YOU (Rye) | CLAUDE CODE | WAITING ON YOU |
|---|---|---|
| Run the browser walkthrough (`docs/setup/2026-11-08-studio-accounts-prompt.md`): four accounts, keys into Railway and `.env`, memory to 6 GB | Researched six tracks; wrote this plan, the lanes design and the walkthrough prompt | "Done" with the variable names (never the values) |
| Describe Amora in a line or two | Run the P0 pilot once the keys are in, if you say yes | Yes or no on the pilot and the four other suggestions in section 11 |
| Upload the test video when the build is done | Plan P1 in detail (`writing-plans`), then build it in a worktree | Priestess name and title, voice clone, Divine Union look and titles |
| | Commit the plan and research when you say so; push only with your go | The push |
