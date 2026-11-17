# Distribution: packaging, publishing and accounts for 5+ lanes

*Research, 2026-11-17. Track: how the Studio packages each finished piece per
platform, which publishing rails carry it, how the accounts for each lane are
owned, and what Rye has to set up himself. This updates
`docs/research/2026-09-28-social-pipeline.md` (section 3) and
`docs/research/2026-09-28/publishing.md`; it does not repeat them. AI-label
policy and made-for-kids rules are in
`docs/research/2026-11-08/story-and-platforms.md` (sections 4 and 5); this note
only adds the API mechanics.*

*Every fact carries a source and the date it was read (2026-11-17 unless
stated). **[UNCONFIRMED]** marks anything I could not check against a primary
source this session. **[heuristic]** marks practitioner advice, not platform
rules. **[vendor]** marks a claim made only in a vendor's own docs.*

---

## 0. The short version

1. **The biggest change since September: YouTube lifted the private lock.**
   On 2026-11-02 YouTube reversed the 2020 rule: uploads from unverified API
   projects "are no longer restricted to private viewing mode"
   ([revision history](https://developers.google.com/youtube/v3/revision_history),
   [videos.insert](https://developers.google.com/youtube/v3/docs/videos/insert),
   both read 2026-11-17). Our own Google Cloud project can now publish public
   videos on day one. The audit is now only needed for quota above the
   defaults ([quota and compliance audits](https://developers.google.com/youtube/v3/guides/quota_and_compliance_audits)).
2. **Zernio's per-account pricing stops being cheap at 5-6 lanes.** About 27
   connected accounts cost about $99 a month on Zernio. Upload-Post prices by
   "profile" (one brand, one account per platform), so 6 to 10 lanes on every
   platform cost about $26 a month billed yearly, and it returns TikTok's
   per-second retention curve, which Zernio does not.
3. **Recommended stack:** Upload-Post as the one rail for TikTok, LinkedIn
   and Pinterest (and the fallback for everything); our own free adapters for
   YouTube and Meta (Instagram, Facebook, Threads), where we need captions,
   localizations, AI flags, insights and the bio read; Bluesky direct (free);
   X direct at pay-per-use. About **$30 to $45 a month all in** for
   distribution, inside the $450 Studio cap (section 7).
4. **Every major platform now has an AI-label flag in its API** except
   LinkedIn, Pinterest (vendor-only) and Bluesky: TikTok `is_aigc`, YouTube
   `containsSyntheticMedia`, Instagram `is_ai_generated` (new 2026-06-22),
   Facebook Reels `is_ai_generated`, X `made_with_ai`.
5. **Account rule of thumb:** each lane is a brand with its own channel,
   Page, Instagram, TikTok and handles; Rye's Studio owns the lanes it
   creates; Amora (and Regen Civics, if it is the platform's brand) own their
   own accounts and grant the Studio partner access. Nobody shares a password:
   Google Brand Accounts and channel permissions, a Meta Business Portfolio,
   TikTok Business Center, LinkedIn Page admin roles, and a shared password
   vault for the rest.
6. **Start now (they take days to weeks):** YouTube Advanced Features per
   channel (chapters, pinned comments, Test & Compare, multi-language audio all
   need it), Meta Business Portfolio with two admins, handle reservation on
   every platform, and Pinterest/LinkedIn only if we ever go direct (we
   don't need to; the vendor covers them).

---

## 1. What changed since the September research

| Item | September said | Now (2026-11-17) | Source |
|---|---|---|---|
| YouTube API uploads before audit | Locked private forever; file the audit day 1 | Public allowed from unverified projects since 2026-11-02; audit only for extra quota | [revision history](https://developers.google.com/youtube/v3/revision_history), [videos.insert](https://developers.google.com/youtube/v3/docs/videos/insert) |
| YouTube Shorts thumbnails | Not settable by API | `thumbnails.set` works for Shorts after processing (2026-11-03); new `shortsAspectRatio` | [revision history](https://developers.google.com/youtube/v3/revision_history) |
| YouTube paid placement | Defaulted to false | `paidProductPlacementDetails.hasPaidProductPlacement` no longer defaults to false (2026-11-16); set it every upload | [revision history](https://developers.google.com/youtube/v3/revision_history) |
| YouTube view counts | Views from play start (2026-08-27) | Also include TV co-views (2026-11-16); engaged views exclude them | [revision history](https://developers.google.com/youtube/v3/revision_history) |
| YouTube comments | Text only | `snippet.imageUrl` for image/GIF comments (rolling out Nov 2026) | [revision history](https://developers.google.com/youtube/v3/revision_history) |
| Instagram AI label | No API flag | `is_ai_generated` on media containers (2026-06-22) | [IG changelog](https://developers.facebook.com/documentation/instagram-platform/changelog.md) |
| Instagram hashtags | 30 | 5 per post or Reel since 2025-12-18 (secondary reports) **[UNCONFIRMED against Meta]** | [Blog du Modérateur](https://www.blogdumoderateur.com/instagram-limite-hashtags-5-par-publication/), [Onlinemarketing.de](https://onlinemarketing.de/social-media-marketing/hashtag-limit-instagram) |
| Instagram carousels | 10 | 20 images or videos | [IG content publishing](https://developers.facebook.com/docs/instagram-platform/content-publishing/) |
| Zernio pricing | First 2 free, then $6 each | 1-2 free, 3-10 $6, 11-100 $3, 101+ $1 per account a month; monthly only | [zernio.com/pricing](https://zernio.com/pricing) |
| Upload-Post caps | YouTube 10/day | YouTube 30, IG 50, TikTok 15, LinkedIn 150, FB 25, Threads 50, Pinterest 20 per account per 24 h | [Upload-Post docs](https://docs.upload-post.com/llms-full.txt) |
| Buffer API | No real public API | GraphQL public API since May 2026 (posting only); legacy REST retired 2027-02-01 | [Buffer](https://buffer.com/resources/buffer-api-is-here/), [Buffer](https://buffer.com/resources/legacy-rest-api-retired/) |
| Bluesky video | 3 min, 100 MB | 10 min, 300 MB (press, Aug 2026) | [Engadget](https://engadget.com/2244638/bluesky-now-supports-10-minute-videos-larger-file-sizes/) |
| TikTok content-sharing rules | "Utility tool for your team" unacceptable | Unchanged (page updated 2026-08-04). Our own TikTok app is still a dead end | [TikTok guidelines](https://developers.tiktok.com/doc/content-sharing-guidelines) |
| Postiz | v2.24 | v2.26.0 (2026-11-13), 41.8k stars, still Temporal + Elasticsearch | GitHub API, read 2026-11-17 |

---

## 2. Platform profiles (machine-usable)

The block below is the canonical profile the publish station should load
(one key per platform surface). Numbers are hard platform limits unless a
field is named `ideal_*` (heuristic). Each value has its source in a comment.
Short-form sweet spots and retention advice are already in
`2026-11-08/story-and-platforms.md` section 2.6 and are not repeated.

Shared defaults for every vertical surface: master 1080x1920, H.264 High,
yuv420p, AAC-LC 48 kHz stereo, `-movflags +faststart`, closed GOP, constant
frame rate 24 to 60. This satisfies every spec below
([Upload-Post video requirements](https://docs.upload-post.com/llms-full.txt), [FB Reels](https://developers.facebook.com/docs/video-api/guides/reels-publishing)).

**Safe zones.** No platform publishes an organic safe zone; the published
numbers are ad specs. Design to the strictest: keep text and faces out of the
top 270 px, the bottom 670 px and the right 190 px of a 1080x1920 frame, and
6% (65 px) on the left. Meta's ad guidance is 14% top, 35% bottom, 6% sides;
Google's vertical ad guidance cited by tools is 288 top, 672 bottom, 48 left,
192 right ([Reap safe zones](https://reap.video/blog/short-form-video-safe-zones),
[bundle.social checker](https://bundle.social/tools/safe-zone-checker), read
2026-11-17) **[heuristic]**. Burned-in captions sit around y = 1150 to 1250.

```yaml
# platform-profiles.yaml  (read 2026-11-17; re-verify quarterly)
safe_zone_1080x1920: {top: 270, bottom: 670, left: 65, right: 190}   # strictest of Meta/Google ad specs [heuristic]

tiktok_video:
  aspect: "9:16"                       # 1080x1920 recommended
  resolution_px: {min: 360, max: 4096}
  fps: [23, 60]
  duration_s: {min: 3, max_api: 600}   # API: query creator_info.max_video_post_duration_sec; in-app uploads up to 60 min [UNCONFIRMED, secondary]
  file_max: "4GB"                      # Upload-Post docs; TikTok Business docs say 1 GB [vendor conflict]
  caption_max: 2200                    # UTF-16 runes, `title` field. developers.tiktok.com direct-post ref, updated 2026-10-27
  hashtags: "inside caption; no hard count"
  cover: "video_cover_timestamp_ms (frame pick); custom image only via vendors (tiktok_cover_image_url) [vendor]"
  subtitles_file: none                 # no caption-file field in Content Posting API; TikTok auto-captions in app
  ai_label_api: "is_aigc: true"        # direct-post ref
  other_flags: [privacy_level, disable_duet, disable_stitch, disable_comment, brand_content_toggle, brand_organic_toggle]
  caps: {posts_per_day: ~15, requests_per_min: 6}   # content-sharing guidelines 2026-08-04
  photo_carousel: {max_images: 35, description_max: 4000, title_max: 90}   # Zernio docs [vendor]

instagram_reel:
  aspect: "9:16"                       # 0.01:1 to 10:1 accepted
  width_max_px: 1920
  fps: [23, 60]
  duration_s: {min: 3, max_api: 900}   # IG media ref via Upload-Post/Zernio; in-app up to 20 min (Buffer, Nov 2026) [UNCONFIRMED]
  recommended_to_non_followers_max_s: 180   # Instagram creators FAQ (Sept research)
  file_max: "300MB"
  bitrate_max: "25Mbps VBR"
  caption_max: 2200
  hashtags_max: 5                      # since 2025-12-18, secondary sources [UNCONFIRMED]
  cover: "cover_url (JPEG/PNG, 1080x1920) or thumb_offset ms; cannot change after publishing [vendor: Zernio]"
  grid_crop: "3:4 center (1080x1440) shows on profile grid"   # [from knowledge, Jan 2025 grid change]
  subtitles_file: none                 # no caption upload in API; IG auto-captions
  ai_label_api: "is_ai_generated: true"   # IG changelog 2026-06-22
  other: [trial_params(MANUAL|SS_PERFORMANCE), share_to_feed, collaborators(max 3), user_tags, audio_name, location_id]
  caps: {api_posts_per_24h: 100}       # check content_publishing_limit; doc page also says 50 [doc conflict]

instagram_story:
  aspect: "9:16"
  duration_s: {max: 60}
  file_max: "100MB"
  media_type: STORIES                  # IG content-publishing doc
  link_sticker_api: false              # [UNCONFIRMED] not in API docs read
  ai_label_api: "is_ai_generated"

instagram_feed_carousel:
  items_max: 20                        # IG content-publishing doc
  image_format: JPEG only              # IG doc; PNG via vendor conversion
  aspect_range: "4:5 portrait to 1.91:1"   # 3:4 and 2:3 accepted per Upload-Post [vendor]
  alt_text_api: true                   # images only, not Reels/Stories (2025-03-24)
  ai_label_api: "is_ai_generated on the carousel container only"

youtube_short:
  aspect: "9:16 or 1:1"                # vertical/square and <= 3 min = Short (YouTube Help 15424877)
  duration_s: {max: 180}
  title_max: 100                       # no < or >
  description_max_bytes: 5000
  tags_total_chars: 500
  hashtags: {shown_above_title: 3, ignore_all_if_over: 60}   # support.google.com/youtube/answer/6390658
  thumbnail_api: "thumbnails.set after processing; shortsAspectRatio"   # 2026-11-03
  related_video_link: "Studio only; needs Advanced Features"   # answer/9890437
  subtitles_file: "captions.insert (SRT/VTT), 400 quota units"
  ai_label_api: "status.containsSyntheticMedia"
  required_flags: [status.selfDeclaredMadeForKids, paidProductPlacementDetails.hasPaidProductPlacement]   # explicit since 2026-11-16

youtube_longform:
  aspect: "16:9"
  duration: {max_unverified: "15 min", max_phone_verified: "12 h"}
  file_max: "256GB"
  title_max: 100
  description_max_bytes: 5000
  chapters: {first: "00:00", min_count: 3, min_len_s: 10, needs: "Advanced Features"}   # answer/9884579, answer/9890437
  thumbnail: {px: "1280x720", api_max: "50MB", formats: [JPG, PNG, GIF], needs: "phone verification"}   # 2026-09-14
  ab_test: "Test & Compare: up to 3 titles and/or thumbnails, long-form only, Studio desktop only, winner by watch-time share, <= 2 weeks; no API"   # answer/13861714
  localizations_api: "videos.update localizations{lang:{title,description}} (50 units)"
  multi_language_audio: "Studio only, Advanced Features, gradual rollout; no Data API endpoint found"   # answer/13338784 [API absence UNCONFIRMED]
  auto_dubbing: "free; 27 languages; expressive speech in 8"   # Google blog / press, Feb 2026
  ai_label_api: "status.containsSyntheticMedia"
  quota: {videos_insert_per_day: 100, other_units_per_day: 10000, thumbnails_set: 50, videos_update: 50, captions_insert: 400, comments_insert: 50}

facebook_reel:
  aspect: "9:16"
  resolution: "1080x1920 rec, 540x960 min"
  duration_s: {min: 3, max: 90}        # API; Reel-as-Page-story max 60
  fps: [24, 60]
  caps: {api_reels_per_24h: 30}        # developers.facebook.com reels-publishing
  caption_max: 63206                   # truncated ~480 with "See more" [vendor: Zernio]
  cover: "custom thumbnail via Graph API thumbnails"
  ai_label_api: "is_ai_generated"      # reels-publishing doc
  subtitles_file: "[UNCONFIRMED] Page videos accept SRT captions; Reels not documented"

facebook_video:
  duration: "up to 240 min"   # Upload-Post [vendor]
  file_max: "10GB"
  aspect: any
  thumbnail: "custom supported"

linkedin_video:
  aspect: "1:2.4 to 2.4:1 (vertical works)"
  duration: {min_s: 3, max_org: "30 min", max_personal: "10 min [vendor: Zernio]"}
  file: {min: "75KB", max_doc: "500MB", max_api_field: "5GB"}   # learn.microsoft.com videos-api (2026-11 version)
  commentary_max: 3000
  captions_file: "1 SRT per video, English only"   # videos-api uploadCaptions
  thumbnail_upload: true
  ai_label_api: none                   # LinkedIn auto-labels C2PA content
  api_access: {personal: "Share on LinkedIn, w_member_social (self-serve per third-party guide)", page: "Community Management API: registered legal org, business email, Dev then Standard tier review"}
  version_note: "Marketing API version 202601 sunsets 2027-01-15"

x_post:
  text_max: {free: 280, premium: 25000}
  video: {aspect: "1:3 to 3:1", max_standard: "20 min / 8GB [UNCONFIRMED; older docs said 140 s]", max_premium: "125 min / 16GB"}
  subtitles_file: "POST /2/media/subtitles (SRT/VTT)"
  ai_label_api: "made_with_ai: true (media posts)"
  cost: {post: 0.015, post_with_url: 0.20, media_upload: 0.005, owned_read: 0.001}   # docs.x.com pricing

threads_post:
  text_max: 500
  video: {max_s: 300, file_max: "1GB", aspect: "9:16 rec"}
  carousel_max: 20
  topic_tags: 1                        # [vendor: Zernio "topic tags"]
  caps: {posts_per_24h: 250, replies_per_24h: 1000}
  ai_label_api: "is_made_with_ai [vendor: Upload-Post; not found in Meta changelog]"

pinterest_pin:
  aspect: "2:3 or 9:16 rec; between 1:2 and 1.91:1"
  video: {min_s: 4, max: "15 min", file_max: "2GB"}
  title_max: 100
  description_max: 800                 # API; Pinterest UI has shown 500 [UNCONFIRMED]
  link: "destination URL (the field that drives traffic)"
  cover: "coverImageUrl or key-frame time"
  ai_label_api: "AI_MODIFIED disclosure [vendor: Zernio]; Pinterest also auto-labels via IPTC/classifiers"
  api_access: "Trial = sandbox only; Standard needs review (weeks, anecdotal)"

bluesky_post:
  text_max_graphemes: 300
  images_max: 4
  video: {max: "10 min", file_max: "300MB", daily_quota: "25 videos / 10GB"}   # press Aug 2026; Zernio docs still say 60 s/50 MB [vendor conflict]
  captions_file: "[UNCONFIRMED] VTT captions in the video embed lexicon"
  ai_label_api: none
  auth: "app password; custom-domain handle via DNS"
```

### 2.1 Human-readable summary

| Surface | Ratio | Length (API) | Text limit | Cover | Subtitle file | AI flag |
|---|---|---|---|---|---|---|
| TikTok | 9:16 | 3 s to 10 min | 2,200 caption | Frame pick (vendor: image) | No | `is_aigc` |
| IG Reels | 9:16 | 3 s to 15 min | 2,200, 5 hashtags | Image or frame, fixed after publish | No | `is_ai_generated` |
| IG Stories | 9:16 | 60 s | n/a | n/a | No | `is_ai_generated` |
| IG carousel | 4:5 | 20 items | 2,200 | First item | No | on container |
| YT Shorts | 9:16, 1:1 | 3 min | Title 100, desc 5,000 B | API since 2026-11-03 | Yes, 400 units | `containsSyntheticMedia` |
| YT long-form | 16:9 | 15 min / 12 h | Title 100, desc 5,000 B | 1280x720, 50 MB | Yes | `containsSyntheticMedia` |
| FB Reels | 9:16 | 3 to 90 s | 63,206 | Custom thumbnail | Not documented | `is_ai_generated` |
| LinkedIn | up to 2.4:1 | 3 s to 30 min (page) | 3,000 | Upload | 1 English SRT | None (C2PA auto) |
| X | 1:3 to 3:1 | tiered | 280 / 25,000 | Premium only | Yes | `made_with_ai` |
| Threads | 9:16 | 5 min | 500 | n/a | No | vendor-only flag |
| Pinterest | 2:3, 9:16 | 4 s to 15 min | Title 100, desc 800 | Image or frame | No | vendor flag |
| Bluesky | any | 10 min | 300 graphemes | n/a | VTT (unconfirmed) | None |

---

## 3. Packaging automation

### 3.1 Thumbnails and YouTube Test & Compare

- **Test & Compare** (YouTube Help 13861714, read 2026-11-17):
  - Up to 3 titles and/or thumbnails per video.
  - Long-form only; "You are not able to A/B test Shorts, Scheduled Lives, and Premiere videos."
  - Desktop YouTube Studio only; needs Advanced Features; not for made-for-kids, mature or private videos.
  - Winner is the variant with the highest **watch-time share**, not CTR. Results: Winner, Performed Same, Inconclusive (then the first upload is kept). Allow up to two weeks.
- **No API.** No Data API endpoint exists for Test & Compare. Tools that "A/B test" by API rotate the live thumbnail with `thumbnails.set` ([thumbnailtest.com guide](https://thumbnailtest.com/guides/youtube-ab-testers/)), which confounds the result with day-of-week and age effects. Don't rotate.
- **Studio workflow:**
  1. Render 3 thumbnails and 3 titles per long-form. Use the frame scorer from September (sharpness, faces, open eyes), the lane's brand kit, and an optional AI background plate (Gemini image model; the repo already uses it).
  2. The API sets variant A at upload.
  3. The Telegram receipt carries B and C plus the deep link to Studio. Rye adds them in about a minute, or Claude in Chrome guides him through it.
  4. After two weeks, the analytics station reads which variant is live (`videos.list` thumbnails and title) and logs the winner for the learning loop.
- **Shorts:** thumbnails mostly show in search, the channel page and playlists, not in the Shorts feed. Set one anyway now that the API allows it (2026-11-03).
- **Thumbnail rules that bite:** custom thumbnails need a phone-verified channel (Intermediate features, [answer/9890437](https://support.google.com/youtube/answer/9890437)). The API maximum is 50 MB, while Zernio's docs still say 2 MB (stale vendor doc) ([revision history](https://developers.google.com/youtube/v3/revision_history), [Zernio docs](https://docs.zernio.com/llms-full.txt)).

### 3.2 Titles, descriptions, SEO

Generate per platform from the transcript plus the lane bible, in one capped
agent run, writing into the contract (not a side channel):

| Platform | What the generator writes | Hard limits | Notes |
|---|---|---|---|
| YouTube | Title, description with chapters, 3 hashtags, tags, localized titles and descriptions | 100 / 5,000 bytes / 500-char tags; more than 60 hashtags voids them all | Search lanes (SEEDS, Regen Civics) put the search phrase in the first ~50 characters and the first two description lines **[heuristic]**. Divine Union titles are jokes, not keywords. |
| TikTok | Caption with keywords plus 3 to 5 hashtags | 2,200 | TikTok search reads captions and on-screen text **[heuristic]** |
| Instagram | Caption, up to 5 hashtags, alt text for images | 2,200, 5 hashtags | Write for sends and saves (Nov 8 research) |
| LinkedIn | Commentary, link in first comment | 3,000 | LinkedIn "suppresses" posts with links **[vendor: Zernio]** |
| Pinterest | Keyword title, description, board, link | 100 / 800 | Pinterest is search; a pin keeps surfacing for months **[vendor: Zernio]** |
| X, Threads, Bluesky | One-line hook, no link in the X body | 280 / 500 / 300 | A link on X costs $0.20 a post |

- **Upload-Post's AI caption generator** (Gemini, 100 analyses a month on Basic; [docs](https://docs.upload-post.com/llms-full.txt)) is redundant: our own agent knows the lane's voice and kayfabe rules. Don't use it.

### 3.3 Chapters

- Generate chapter markers from the story brain's beat list. Rules ([answer/9884579](https://support.google.com/youtube/answer/9884579)):
  - the first timestamp is 00:00;
  - at least 3 timestamps, in ascending order;
  - each chapter at least 10 seconds.
- Manual chapters override automatic chapters.
- Chapters need Advanced Features on the channel ([answer/9890437](https://support.google.com/youtube/answer/9890437)).
- No API endpoint exists for chapters. Timestamps in the description are the only way, and they work through any rail (Zernio docs say the same).

### 3.4 Captions, translation and dubbing

| Job | Tool | API? | Cost |
|---|---|---|---|
| Source captions (SRT) | Our Deepgram words, already in the pipeline | n/a | in budget |
| YouTube caption tracks | `captions.insert` per language | Yes | 400 quota units each ([quota](https://developers.google.com/youtube/v3/determine_quota_cost)) |
| Translated titles and descriptions | `videos.update` `localizations` | Yes | 50 units |
| Translated SRT text | Claude (Haiku-class) | Yes | cents per video |
| YouTube auto-dubbing | YouTube, free; 27 languages, "expressive speech" in 8 (en, fr, de, hi, id, it, pt, es); lip sync still a pilot; not for videos over 120 min or Content ID-claimed videos | Toggle in Studio | $0 ([Google blog](https://blog.google/intl/en-in/products/platforms/unlocking-a-global-audience-with-auto-dubbing/); [PPC Land](https://ppc.land/youtube-auto-dubbing-tops-6m-daily-viewers-expands-to-27-languages)) |
| Own dubbed audio tracks on YouTube | Upload in Studio, Subtitles then Audio column; "available to a subset of creators with access to Advanced features" | **No Data API endpoint found** **[UNCONFIRMED absence]** | $0 ([answer/13338784](https://support.google.com/youtube/answer/13338784)) |
| ElevenLabs dubbing | Automatic dubbing 3,000 credits a minute without watermark (2,000 with); Dubbing Studio 10,000 | Yes | Creator plan's 121,000 credits = about 40 minutes of automatic dubbing a month if nothing else uses them ([elevenlabs.io/pricing](https://elevenlabs.io/pricing)) |
| LinkedIn captions | One English SRT per video | Yes | $0 |
| X subtitles | `POST /2/media/subtitles` | Yes | pay-per-use |

**Recommendation:**
- **SEEDS and Regen Civics (English):** let YouTube auto-dub for free, and upload Spanish and Portuguese caption tracks plus localized titles by API.
- **Amora (Costa Rica):** the one lane where a real Spanish voice matters. Either make Spanish the primary language of its pieces, or dub English pieces with ElevenLabs. Rye adds the dubbed track in Studio, since there is no upload API. A 5-minute piece uses about 15,000 credits.
- **TikTok and Instagram** have no caption-file API. Burned-in captions remain the answer there.

### 3.5 Cover frames

- One "cover moment" per piece, picked by the frame scorer, then per platform:
  - **TikTok:** `video_cover_timestamp_ms`.
  - **Instagram:** a rendered `cover_url` at 1080x1920 with title and face inside the central 1080x1440, so the 3:4 profile grid crop still reads. The cover can't be changed after publishing **[vendor: Zernio]**.
  - **YouTube Shorts:** `thumbnails.set`.
  - **Facebook, LinkedIn, Pinterest:** an uploaded image.
- Lane brand kits give each lane a recognizable grid. For a series (the priestess episodes, the Ship), use the same layout with a number.

### 3.6 First and pinned comments

| Platform | First comment by API | Pin by API | Use |
|---|---|---|---|
| YouTube | Yes (`comments.insert`, 50 units; vendors too) | **No** (Studio only, needs Advanced Features) | Chapters recap, link to the long-form, a question |
| Instagram | Yes (feed and Reels; not Stories) | No (API only hides) | Links can't go in captions, so the link lives in the bio; comment asks a question |
| TikTok | Vendor only (Upload-Post needs the account's `comments` capability) | **Yes, via Upload-Post** (`action: pin`) | Links in TikTok comments are not clickable; point to the bio |
| Facebook | Yes | No | The link |
| LinkedIn | Yes | n/a | The external link |
| X, Threads, Bluesky | Reply to own post | n/a | Links on X only in the reply ($0.015 instead of $0.20) |

- Sources: [Upload-Post comments actions](https://docs.upload-post.com/llms-full.txt), [Zernio YouTube fields](https://docs.zernio.com/llms-full.txt), [answer/9890437](https://support.google.com/youtube/answer/9890437).
- **Divine Union:** the first comment is in character but follows kayfabe rules: no prices, no booking words, no links to the fake services (CLAUDE.md rule 1, `docs/kayfabe.md`).
- **Pinning on YouTube and Instagram stays a manual tap.** Put a "pin this" button-row in the Telegram receipt.

---

## 4. Publishing stacks

### 4.1 Unified vendors (prices read 2026-11-17)

Assume 6 lanes and about 27 connected accounts (section 6 map).

| Vendor | Pricing model | Cost for our map | TikTok public | Analytics depth | Comments API | Verdict |
|---|---|---|---|---|---|---|
| **Upload-Post** ([pricing](https://www.upload-post.com/pricing)) | Per profile: one brand profile holds one account per platform. Basic 5 profiles $24/mo or $192/yr; +5 profiles $15/mo or $120/yr (page shows both prices) | **$26/mo yearly, $39/mo monthly** for 6-10 lanes | Yes (their audited app) | TikTok per-second retention curve, average watch time, completion rate, impression sources, new vs returning viewers; IG views incl. Facebook crossposts; YouTube watch time | List, reply, hide, like, pin (pin is TikTok only) on IG, FB, YT, LinkedIn, TikTok, Threads, Bluesky; X replies | **Pick** |
| **Zernio** ([pricing](https://zernio.com/pricing)) | Per account: 1-2 free, 3-10 $6, 11-100 $3; monthly only | **about $99/mo** (27 accounts); about $42/mo for a TikTok + LinkedIn + Pinterest-only hybrid (9 accounts) | Yes | TikTok "Limited" (likes, comments, shares, views) | Inbox for IG, FB, Threads, X, YouTube, Bluesky, LinkedIn; TikTok on Business-app connections | Keep the free 2-account tier as a fallback TikTok adapter |
| **Ayrshare** ([pricing](https://www.ayrshare.com/pricing/)) | Premium $149/mo for 1 profile; Launch $299/mo for 10 | $299/mo | Yes | Advanced | Yes | Over budget |
| **Postiz Cloud** ([pricing](https://postiz.com/pricing)) | Pro $49/mo or $39/mo yearly, 30 channels | $39/mo | Yes (their apps) | Public API covers posts and uploads only ([docs](https://docs.postiz.com/public-api)) | Not in the public API | Viable fallback, weaker API |
| **Buffer** ([pricing](https://buffer.com/pricing)) | $5/channel/mo yearly (Essentials) | about $135/mo before volume discount | Yes | Not in the API | Not in the API | No |
| **Metricool** ([pricing](https://metricool.com/pricing/)) | API only on Advanced: from $53/mo yearly (15 brands) | $53+/mo | Yes | Good dashboards | Inbox in app | No: API is the expensive tier |

**Upload-Post caveats:**
- It's a small vendor (as is Zernio). Keep the `PublisherAdapter` interface from September so either can be swapped in a day.
- Its Free plan has no TikTok.
- X link posts are a $19/mo add-on; skip it and keep links out of X posts.
- No bio read (as in September). The bio guard keeps using our direct YouTube and Instagram reads, and the TikTok weekly "bio OK" fallback.
- The upload cap is per connected account: 30 a day on YouTube, 15 on TikTok ([docs](https://docs.upload-post.com/llms-full.txt)).

### 4.2 Self-hosted schedulers

| Tool | Status (2026-11-17) | Fit |
|---|---|---|
| **Postiz** (AGPL-3.0) | v2.26.0 on 2026-11-13, 41.8k stars, pushed daily | Compose file still runs Postiz, Postgres, Redis, Elasticsearch 7.17, a second Postgres and Temporal 1.28.1 plus admin tools and UI. Railway templates quote 2 to 4 GB RAM ([Railway template](https://railway.com/deploy/postiz-with-temporal)), so about $20 to $40/mo. You still need your own developer app on every platform. Our TikTok app could only post `SELF_ONLY` to private accounts ([TikTok guidelines](https://developers.tiktok.com/doc/content-sharing-guidelines)), Pinterest Trial is sandbox-only, and LinkedIn pages need the CM API. Maintenance: frequent releases, Temporal and Elasticsearch upgrades, redeploy each update. **No.** |
| **Mixpost** | Lite (MIT) supports only Facebook Pages, X and Mastodon; last release 2.6.0 on 2026-03-16 (slowing). Pro $299 one-time plus your own apps ([pricing](https://mixpost.app/pricing)) | **No**: same app-approval wall |

### 4.3 Official APIs: current hurdles

| Platform | Hurdle now | Time | Our use |
|---|---|---|---|
| **YouTube Data API** | None for public uploads since 2026-11-02. OAuth consent screen must be "In production" (Testing tokens die in 7 days; Sept research). Default quota: 100 uploads a day plus 10,000 units shared by **all channels on the project**. Audit only to raise quota | Same day | **Direct.** Budget the 10,000 units: a Short with one caption track and a thumbnail costs about 500 units, so about 20 a day across all lanes; a long-form with 3 caption tracks plus localizations about 1,350. Ask for a quota extension once posting exceeds about 15 pieces a day. **[UNCONFIRMED]** whether splitting lanes across several Cloud projects is allowed; YouTube's developer policies restrict circumventing quota, so stay on one project and file the extension form instead. |
| **TikTok Content Posting API** | Audit required for public posts; internal "utility tools for your team" are an unacceptable use case (updated 2026-08-04). Audit timelines are unpublished; vendors guess 1 to 6 weeks ([adaptlypost](https://adaptlypost.com/blog/why-does-my-app-need-approval-post-tiktok)) | Not possible for us | **Vendor.** |
| **Meta (IG, FB, Threads)** | Standard Access works for accounts with a role on our app; no App Review or Business Verification needed for our own assets (Sept research, unchanged in the 2026 changelog). Go Live with a privacy-policy URL. With Facebook Login plus a Business Portfolio, a **system user** token avoids the 60-day refresh (third-party guides; check "Expires: Never" in the token debugger) **[UNCONFIRMED in Meta docs]** | 1 to 2 days of setup | **Direct** for publishing, insights, comments and bio reads. Vendor as fallback. |
| **LinkedIn Community Management API** | "Only available to registered legal organizations for commercial use cases"; a verified business email (personal emails fail); the LinkedIn Page super admin verifies the app; Development tier, then Standard tier with a narrated screencast; a rejection means building a new app ([LinkedIn app review](https://learn.microsoft.com/en-us/linkedin/marketing/community-management-app-review), version 2026-11) | Weeks **[UNCONFIRMED duration]** | **Vendor** for company pages. Personal-profile posting (`w_member_social`) is self-serve per a third-party guide, also through the vendor. |
| **X API** | Pay-per-use, no subscription: post $0.015, post with URL $0.20, media $0.005, owned reads $0.001, user lookup $0.010; 3M post reads a month cap ([pricing](https://docs.x.com/x-api/getting-started/pricing)) | Card on file, same day | **Direct** (or via vendor). About 60 posts a month is about $1. |
| **Threads API** | Same Meta app; 250 posts and 1,000 replies per 24 h; reply approvals and reply moderation added in 2026 ([Threads changelog](https://developers.facebook.com/docs/threads/changelog)) | Same day | **Direct** with Meta. |
| **Pinterest API** | Trial access is sandbox-only; public Pins need Standard access via a video demo; 2026 forum threads report weeks of waiting ([access tiers](https://developers.pinterest.com/docs/key-concepts/access-tiers/), [forum](https://community.pinterest.biz/t/stuck-in-trial-mode-pins-not-showing-publicly/44410.md)) | Weeks (anecdotal) | **Vendor.** |
| **Bluesky** | None: app password, open AT Protocol | Minutes | **Direct**, or vendor. |

### 4.4 The stack that fits 6 lanes x 4-6 platforms

| Layer | Choice | Monthly |
|---|---|---|
| Scheduler | Our MySQL queue (unchanged from September: the bio check runs at slot time, never in a vendor's scheduler) | $0 |
| YouTube | Own Google Cloud project, one OAuth connection per Brand Account channel | $0 |
| Instagram, Facebook, Threads | Own Meta app (Business type), Live, one Business Portfolio, system-user tokens where possible | $0 |
| TikTok, LinkedIn (pages and personal), Pinterest | Upload-Post Basic, yearly, +5 profiles (one profile per lane) | about $26 ($39 billed monthly) |
| Fallback for every platform | Same Upload-Post profiles (YouTube, IG, FB connected there too, unused until a direct adapter fails) | included |
| Second TikTok fallback | Zernio free tier (2 accounts) | $0 |
| X | Direct pay-per-use, no links in post bodies | about $1 to $3 |
| Bluesky | Direct | $0 |
| **Total** | | **about $27 to $42** |

Why direct for YouTube and Meta even though the vendor can do them:
- the bio guard needs our own reads;
- YouTube caption tracks, localizations and the new explicit paid-placement flag;
- Instagram trial Reels and the full insights set (`reels_skip_rate`, `ig_reels_avg_watch_time`);
- the learning loop needs raw numbers;
- the 10,000-unit YouTube quota stays ours instead of a vendor's shared project.

**Phase 1 shortcut:** ship every platform through Upload-Post first. It's one
adapter and works day one. Then add the YouTube and Meta direct adapters in
P7. That is the fastest path to Rye approving real posts.

---

## 5. Analytics and comments, per platform API

### 5.1 Metrics for the learning loop

(The September `learning-loop.md` defined the hook/hold metrics and the
72 h / 7 d / 28 d pulls; this adds the other platforms and what the vendor
returns.)

| Platform | Views | Retention | Saves | Shares | Other | Path | Lag |
|---|---|---|---|---|---|---|---|
| YouTube | `views`, `engagedViews` (co-views excluded from engaged) | `audienceWatchRatio` curve, `averageViewPercentage` | n/a | `shares` | subscribers gained, traffic source SHORTS; `videos.batchGetStats` (own 10,000-unit bucket, 2026-06-03) | YouTube Analytics API, direct | 48-72 h |
| Instagram | `views`, `reach` | `reels_skip_rate` (first 3 s), `ig_reels_avg_watch_time`, total time | `saved` | `shares`, `reposts` | `total_interactions`; `impressions` is deprecated for post-July-2024 media; Story metrics only last 24 h (use the `story_insights` webhook) | IG insights, direct ([insights ref](https://developers.facebook.com/docs/instagram-platform/reference/instagram-media/insights)) | up to 48 h |
| TikTok | views, reach | per-second `retention` curve, `average_time_watched`, `full_video_watched_rate` | `favorites` | shares | impression sources (For You, Search, Follow), new vs returning, new followers per post | **Upload-Post** post analytics ([docs](https://docs.upload-post.com/llms-full.txt)); the Display API has only counts and `is_aigc` ([video object](https://developers.tiktok.com/doc/tiktok-api-v2-video-object), updated 2026-08-24) | hours to 48 h |
| Facebook | plays (`facebook_views` also via IG crossposts) | Reels insights reference **[UNCONFIRMED fields]** | n/a | shares | | Graph API, direct | 24-48 h |
| LinkedIn | video views (video posts) | n/a | personal only | shares | impressions, clicks (org only) | Upload-Post or Zernio | 24 h+ |
| X | impressions, media views | n/a | bookmarks | reposts | profile clicks | X API owned reads, $0.001 each | near real time |
| Threads | views | n/a | n/a | reposts, quotes, shares | likes, replies | Threads insights, direct | 24 h |
| Pinterest | impressions | video average watch time **[UNCONFIRMED via vendor]** | saves | n/a | outbound clicks | Vendor | 24-48 h |
| Bluesky | **no views** | n/a | n/a | reposts | likes, replies, quotes | AT Protocol, direct | real time |

**Normalize before comparing:**
- YouTube Shorts views count every play start, plus TV co-views since 2026-11-16.
- Instagram `views` excludes Facebook plays unless you read the crosspost fields.
- Judge each clip against its own lane's baseline, never across lanes (the walls rule).

### 5.2 Comment ingestion and replies

| Platform | Read | Reply | Push | Notes |
|---|---|---|---|---|
| YouTube | `commentThreads.list` (1 unit) | `comments.insert` (50) | None, poll | Image comments now carry `snippet.imageUrl`; pinning is Studio only |
| Instagram | Direct, top level, 50 a page | Top level | Webhooks with Advanced Access | Private reply (DM) within 7 days of a comment (Meta rule, via Upload-Post docs) |
| Facebook | Direct (`pages_manage_engagement`) | Yes | Page webhooks | |
| Threads | Direct; reply approvals and moderation (2026) | Yes | Reply and mention webhooks | |
| TikTok | Vendor only (Business API for organic needs company registration) | Vendor; pin too | Vendor webhooks | Links not clickable |
| LinkedIn | Vendor (org pages only; DMs blocked) | Vendor | Vendor poll | |
| X | Mentions as owned reads ($0.001) | Reply ($0.015) | None | Upload-Post caps replies, edits and reposts at 200 a day per account on paid plans |
| Bluesky | Notifications, free | Free | Firehose or poll | |
| Pinterest | None | None | None | |

The September comment design (sweeps, free tripwires, Claude classification,
drafts in voice, Rye approves, the gates to automation, EU AI Act disclosure)
applies unchanged to every lane. One change: **each lane gets its own voice
doc and its own disclosure line**, and the classifier loads only that lane's
bible, the same wall as the story brain.

---

## 6. Account architecture

### 6.1 Principles

1. **One brand per lane, on every platform it uses.** No lane posts from another lane's account (the publish step already refuses cross-lane posts; plan section 5).
2. **The owner is whoever owns the brand.** The Studio (Rye) owns Divine Union, SEEDS and the ReGen Ship. Amora's accounts belong to Amora: its team and its domain, amora.cr. The Studio gets partner or manager access, never Amora's passwords. Regen Civics: see the decision in 6.4.
3. **No shared passwords for anything that has roles.** Google Brand Accounts and channel permissions, Meta Business Portfolio, TikTok Business Center and LinkedIn Page admins all grant access per person. The password vault covers the rest (TikTok creator accounts, Bluesky, X, Pinterest) with per-lane collections.
4. **Every root identity has two humans and a hardware key.** A single owner is a single point of failure.
5. **API connections are made by owner identities.** YouTube channel-permission delegates "can't access ... YouTube APIs" ([answer/9481328](https://support.google.com/youtube/answer/9481328)). A Studio "Manage access" role cannot connect a channel to Zernio or Upload-Post ([Zernio docs](https://docs.zernio.com/llms-full.txt)).

### 6.2 Per platform

**YouTube**
- One Google account can manage up to 100 channels through Brand Accounts ([Google Help](https://support.google.com/youtube/answer/3046356)). Use one Brand Account channel per lane, all owned by a Studio root Google account.
- Rye's personal Google account is a second Owner on each Brand Account (backup).
- Team members get YouTube channel permissions (Manager, Editor, Editor (Limited), Subtitle editor, Viewer). Invites expire after 30 days. A Brand Account must migrate to channel permissions before granting access ([answer/9481328](https://support.google.com/youtube/answer/9481328)).
- Each channel needs, per channel:
  - phone verification (custom thumbnails, videos over 15 min);
  - Advanced Features (chapters, pinned comments, related video on Shorts, Test & Compare, multi-language, clickable links). Advanced comes with channel history, or right away with ID or video verification ([answer/9890437](https://support.google.com/youtube/answer/9890437)). **[UNCONFIRMED]** whether one ID verification covers every Brand Account channel of the same person.
- Amora's channel lives under an Amora-owned Google account, with the Studio root as Manager.
- **Separate Google accounts per lane** would isolate a suspension, but they multiply recovery surfaces, and no API benefit follows. Use one root account with strong security, plus separate ownership only where a different legal owner exists (Amora).

**Meta (Facebook Pages, Instagram, Threads)**
- One Business Portfolio, "multiplayer.earth Studio", holds each Studio lane's Facebook Page and Instagram professional account.
- Access has two levels: full control or partial access (task groups such as Content, Messages, Insights).
- An Instagram account can be in only one portfolio, and needs full control to be added ([third-party mirror of Meta help](https://support.chatarchitect.com/books/meta-business-portfolio-setup/page/business-portfolio-assets-and-their-task-based-permissions)) **[UNCONFIRMED against Meta]**.
- Add a second admin to the portfolio. Meta portfolio admins are personal Facebook profiles, so Rye plus one trusted person.
- Amora keeps its own portfolio and shares its Page and Instagram with the Studio as a **partner**.
- Instagram account type:
  - **Creator** for Divine Union and SEEDS (keeps Reels music; the September decision);
  - **Business** for Amora (shops, contact buttons).
- Threads accounts ride on each Instagram.
- A Facebook Page is needed per lane that wants Facebook Reels reach or system-user tokens. Instagram Login works without one.

**TikTok**
- One TikTok account per lane, each with its own email alias and 2FA.
- Personal/Creator accounts keep the full music library and the Creator Rewards Program. Business accounts get only the Commercial Music Library, plus Business Center access control ([Hootsuite](https://blog.hootsuite.com/tiktok-business-vs-personal), [Soundstripe](https://www.soundstripe.com/blogs/tiktok-music-library-explained)) **[secondary]**.
- **Creator** for Divine Union, SEEDS and the Ship (story pieces over 1 minute can earn).
- **Business** for Amora (and Regen Civics if it acts as an organization).
- TikTok Business Center adds team members as Admin or Standard on assigned assets: up to 4,000 members, 20 admins ([TikTok Ads help](https://ads.tiktok.com/help/article/add-users-tiktok-business-center), [roles](https://ads.tiktok.com/help/article/about-business-center-roles-and-permissions)). **[UNCONFIRMED]** whether a personal/Creator account can be managed in Business Center; if it can't, its login lives in the vault.

**LinkedIn**
- Company Pages for Regen Civics and Amora (hiring through amora.cr "Work With Us"). Rye's personal profile is the umbrella voice for multiplayer.earth.
- Page admins are personal LinkedIn members, assigned by role, so no passwords are shared.
- Optional: one "multiplayer.earth" Page with **Showcase Pages** per lane instead of separate Pages **[UNCONFIRMED** that vendors post to showcase pages**]**.

**X, Bluesky, Pinterest**
- X: only where the lane has an audience (Regen Civics; Rye personal).
- Bluesky: Regen Civics (civic audience). Use custom-domain handles (`civics.multiplayer.earth`) as a cheap identity proof.
- Pinterest: a business account for SEEDS only (homestead and forest-garden content is search-native there).

### 6.3 Email, vault, 2FA and recovery

| Piece | Recommendation | Cost | Source |
|---|---|---|---|
| Email aliases | Cloudflare Email Routing on multiplayer.earth: `studio@`, `du@`, `seeds@`, `civics@`, `ship@`, forwarding to Rye. Free; up to 200 addresses; receive-only (no sending as the alias without an SMTP provider). Amora uses amora.cr addresses | $0 | [Cloudflare limits](https://developers.cloudflare.com/email-routing/limits/) **[UNCONFIRMED** that multiplayer.earth's DNS is on Cloudflare**]** |
| Root Google account | Create it on `studio@multiplayer.earth` (a Google account can use a non-Gmail address) **[from knowledge]**. Passkey plus two hardware security keys, recovery phone = Rye | keys one-time, about $50-60 each **[UNCONFIRMED price]** | |
| Password vault | Bitwarden organization with one collection per lane. Families (6 users) about $40-48/yr now; Teams about $4 per user a month when Amora's team joins | about $4/mo | [Bitwarden pricing roundup](https://www.activepieces.com/blog/bitwarden-pricing-plans-free-vs-paid-2026-guide) **[secondary]** |
| 2FA | Authenticator (TOTP) or passkeys everywhere; never SMS-only. TOTP seeds for lane accounts in the vault, so a second admin can recover; root accounts on hardware keys | | |
| Recovery | Each account's recovery email = its lane alias, so a lane can be handed over by changing one forward. Domain auto-renew and registrar lock on multiplayer.earth (losing the domain loses every recovery path). Backup codes printed and stored offline | | |
| API tokens | Railway variables only (CLAUDE.md human-handoff rule); one token per lane per platform; never in the vault's shared collections | | |

### 6.4 Who owns what

| Asset | Owner (legal) | Admins | Studio access | Team access later |
|---|---|---|---|---|
| Studio root Google account, Business Portfolio, vault, Upload-Post, Railway | Rye (multiplayer.earth) | Rye + 1 backup | n/a | Never shared |
| Divine Union, SEEDS, ReGen Ship accounts | Rye (Studio) | Rye + backup | Owner | Editor/Content roles per lane |
| Amora accounts | Amora | Amora's admins | Partner (Meta), Manager (YouTube), Standard (TikTok BC), Content admin (LinkedIn) | Amora adds its own people |
| Regen Civics accounts | **Decision for Rye** (below) | | | |

**Decision for Rye: Regen Civics.** If the lane posts to the existing ReGen
Civics brand accounts, the Studio becomes a partner on accounts the
platform owns. CLAUDE.md rule 4 currently says "no shared tokens, buckets,
bots, or accounts" with ReGen Civics. The suggested rewording (keep the
technical wall, allow a lane about regen civics) is still awaiting Rye's yes
(film-studio plan, section 5). Two options:
- (a) A new Studio-owned "Regen Civics videos" set of accounts.
- (b) Partner access to the platform's accounts, with tokens issued only to the Studio and never shared with the platform's systems.

### 6.5 Recommended account map

"Now" = create and post. "Reserve" = claim the handle now, post later.
Handles are placeholders; Rye checks availability.

| Lane | YouTube | Instagram (+Threads) | TikTok | Facebook Page | LinkedIn | X | Bluesky | Pinterest | Alias | Owner |
|---|---|---|---|---|---|---|---|---|---|---|
| **Divine Union** | Now (Brand) | Now, Creator | Now, Creator | Reserve | No | Reserve | No | No | du@ | Studio |
| **SEEDS** | Now (Brand, main lane) | Now, Creator | Now, Creator | Now (family audience) | No | No | No | Now | seeds@ | Studio |
| **Regen Civics** | Now | Now | Now | Now | Now (Page) | Now | Now | No | civics@ | Decision 6.4 |
| **Amora** | Now (Amora-owned) | Now, Business | Now, Business | Now | Now (Page) | No | No | No | amora.cr | Amora |
| **ReGen Ship** | Reserve; run as a playlist/series on SEEDS or Regen Civics until about 10 pieces | Now, Creator | Now, Creator | Reserve | No | No | No | No | ship@ | Studio |
| **Rye / multiplayer.earth** | Existing personal, if any | Existing | No | No | Personal profile (umbrella) | Personal | Optional | No | studio@ | Rye |

- **Count:** about 27 active accounts, plus about 6 reserved handles.
- **Upload-Post profiles:** one per row, 6 in all. That fits Basic + 5.
- **The bio guard** (`KAYFABE_BIO_TELL`) applies to the Divine Union row only. Every other lane gets its own disclosure line for automated replies, per the September comment rules.

---

## 7. Cost

| Line | Monthly | Notes |
|---|---|---|
| Upload-Post Basic + 5 profiles, yearly | $26 | $312/yr; $39/mo if billed monthly; Professional (25 profiles, 2 seats) $33/mo yearly when lanes pass 10 |
| X pay-per-use | $1-3 | No links in post bodies |
| Bitwarden | $4 | Families now, Teams later |
| YouTube, Meta, Threads, Bluesky APIs | $0 | |
| Zernio fallback | $0 | Free tier |
| ElevenLabs dubbing | $0 extra | Inside the Creator plan already budgeted; watch credits |
| **Distribution total** | **about $31-33** (or $44-46 billed monthly) | One-time: two hardware keys |

- **Against the plan:** the film-studio plan's money table budgets Zernio at $0-6 inside the about $100 fixed line. Distribution at about $32 adds about $26.
- **Covering it:** take it from the $20 Reserve and $6 from the Divine Union line, or accept a fixed line of about $126. The Studio stays inside the about $450 cap either way.

---

## 8. Setup checklist for Rye (in order)

**Why this order:** items that take days or weeks go first; then identities;
then the brand accounts; then connections. Claude in Chrome can guide each
step (as in `docs/setup/2026-11-08-studio-accounts-prompt.md`). Rye does
every sign-up, password, 2FA code, payment and key.

**Week 0, day 1 (start the slow clocks)**
1. **Decide ownership:** the Regen Civics option (6.4), and whether ReGen Ship starts as its own channel or a series.
2. **Reserve handles** on every platform in the map for all lanes. Names go fast, and new accounts are safest when they age a little before automated posting **[heuristic]**.
3. **Domain safety:** auto-renew and registrar lock on multiplayer.earth. Turn on Cloudflare Email Routing and create the aliases (if the DNS is on Cloudflare).
4. **Vault and keys:** a Bitwarden organization with one collection per lane. Order two hardware security keys.

**Week 0 (identities)**
5. **Studio root Google account** on `studio@`: passkey plus both hardware keys, recovery phone.
6. **YouTube:** create a Brand Account channel per lane under the root account. Add Rye's personal Google account as a second Owner. **Phone-verify each channel. Request Advanced Features** (ID or video verification) now: chapters, pinned comments, Test & Compare and multi-language audio all wait on it. Enroll in likeness detection (Nov 8 research).
7. **Google Cloud project** "studio-publish": enable YouTube Data API v3 and YouTube Analytics API. OAuth consent screen External and **In production**. No audit needed now; file the Audit and Quota Extension Form only when daily units run short.
8. **Meta Business Portfolio** "multiplayer.earth Studio" with **two admins**. Create a Facebook Page per lane. Switch each lane's Instagram to Creator (Divine Union, SEEDS, Ship) or Business (Amora, in Amora's own portfolio). Link each Instagram to its Page and add it to the portfolio. Turn on Threads on each Instagram.
9. **Meta app** (Business type) with the Instagram, Pages and Threads products; privacy-policy URL; switch to **Live**. Create a system user in the portfolio and assign it the lane assets. Each lane account is added as a tester or role where Instagram Login is used.

**Week 1 (brand accounts)**
10. **TikTok:** one account per lane (own alias, authenticator 2FA). Creator for Divine Union, SEEDS, Ship; Business for Amora (and Regen Civics if it acts as an organization). Create a TikTok Business Center for the Business ones and add Amora's team there.
11. **LinkedIn:** create the Regen Civics and Amora company Pages. Rye is super admin; Amora's team are content admins.
12. **Pinterest** business account for SEEDS. **Bluesky** for Regen Civics with a custom-domain handle and an app password. **X** developer account with a card on file (pay-per-use).

**Week 1-2 (connections)**
13. **Upload-Post:** Basic billed yearly plus the +5 profile pack. Create one profile per lane and connect that lane's TikTok, LinkedIn and Pinterest (and its YouTube and Instagram as fallbacks). The YouTube connect must pick the Brand Account identity in Google's chooser.
14. **Zernio** free account with one TikTok connected as the second fallback (optional).
15. **Railway variables:** one per lane per platform (names set by the P7 plan). Rye pastes them; never in chat.
16. **YouTube Studio, per channel:** turn on auto-dubbing for SEEDS and Regen Civics; set upload defaults (category, made-for-kids answer, automatic chapters on).

**What takes weeks (and whether we need it)**

| Approval | Typical wait | Needed? |
|---|---|---|
| YouTube Advanced Features | Instant with ID/video verification, else channel history | **Yes, per channel** |
| YouTube quota extension (audit) | Unpublished; 2 to 4 weeks reported (Sept research) | Only past about 15 pieces a day |
| Meta Business Verification | Days to weeks **[UNCONFIRMED]** | No (own assets, Standard Access) |
| LinkedIn CM API (Dev then Standard) | Weeks **[UNCONFIRMED]** | No (vendor) |
| Pinterest Standard access | Weeks (forum reports) | No (vendor) |
| TikTok Content Posting audit | Unpublished; vendors say 1 to 6 weeks | Not possible for an internal tool; vendor |

---

## 9. Open items to test (docs can't settle them)

- Whether one ID verification gives Advanced Features to every Brand Account channel of the same owner.
- Whether a public upload from our unverified Cloud project gets any other restriction. Test with one unlisted, then one public Short.
- Whether Upload-Post's TikTok analytics (the retention curve) needs a TikTok Business account or works on Creator accounts.
- Whether Instagram's 5-hashtag cap rejects the API call or silently drops tags. Send 6 in a test post.
- Meta system-user tokens for Instagram publishing: confirm "Expires: Never" in the token debugger.
- Bluesky's real current video limit in the composer (10 min / 300 MB vs the vendors' 60 s).
- X video length for a standard account through the API.
- Facebook Reels caption-file support.

---

## Sources (read 2026-11-17 unless noted)

**YouTube / Google**
- https://developers.google.com/youtube/v3/revision_history (entries 2026-06-01 to 2026-11-16)
- https://developers.google.com/youtube/v3/docs/videos/insert
- https://developers.google.com/youtube/v3/determine_quota_cost
- https://developers.google.com/youtube/v3/guides/quota_and_compliance_audits
- https://support.google.com/youtube/answer/13861714 (Test & Compare)
- https://support.google.com/youtube/answer/9884579 (chapters)
- https://support.google.com/youtube/answer/9890437 (feature access levels)
- https://support.google.com/youtube/answer/9481328 (channel permissions)
- https://support.google.com/youtube/answer/3046356 (multiple channels)
- https://support.google.com/youtube/answer/6390658 (hashtags)
- https://support.google.com/youtube/answer/13338784 (multi-language audio)
- https://blog.google/intl/en-in/products/platforms/unlocking-a-global-audience-with-auto-dubbing/
- https://ppc.land/youtube-auto-dubbing-tops-6m-daily-viewers-expands-to-27-languages
- https://thumbnailtest.com/guides/youtube-ab-testers/

**TikTok**
- https://developers.tiktok.com/doc/content-posting-api-reference-direct-post (updated 2026-10-27)
- https://developers.tiktok.com/doc/content-sharing-guidelines (updated 2026-08-04)
- https://developers.tiktok.com/doc/tiktok-api-v2-video-object (updated 2026-08-24)
- https://adaptlypost.com/blog/why-does-my-app-need-approval-post-tiktok
- https://ads.tiktok.com/help/article/add-users-tiktok-business-center
- https://ads.tiktok.com/help/article/about-business-center-roles-and-permissions
- https://blog.hootsuite.com/tiktok-business-vs-personal
- https://www.soundstripe.com/blogs/tiktok-music-library-explained

**Meta**
- https://developers.facebook.com/documentation/instagram-platform/changelog.md
- https://developers.facebook.com/docs/instagram-platform/content-publishing/
- https://developers.facebook.com/docs/instagram-platform/reference/instagram-media/insights
- https://developers.facebook.com/docs/video-api/guides/reels-publishing
- https://developers.facebook.com/docs/threads/changelog
- https://support.chatarchitect.com/books/meta-business-portfolio-setup/page/business-portfolio-assets-and-their-task-based-permissions (third-party mirror)
- https://www.blogdumoderateur.com/instagram-limite-hashtags-5-par-publication/
- https://onlinemarketing.de/social-media-marketing/hashtag-limit-instagram

**LinkedIn**
- https://learn.microsoft.com/en-us/linkedin/marketing/community-management-app-review (version 2026-11)
- https://developer.linkedin.com/product-catalog/marketing/community-management-api
- https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/videos-api (version 2026-11)

**X, Pinterest, Bluesky**
- https://docs.x.com/x-api/getting-started/pricing
- https://docs.x.com/x-api/media/create-media-subtitles.md
- https://docs.x.com/x-api/posts/create-post.md (`made_with_ai`)
- https://developers.pinterest.com/docs/key-concepts/access-tiers/
- https://community.pinterest.biz/t/stuck-in-trial-mode-pins-not-showing-publicly/44410.md
- https://engadget.com/2244638/bluesky-now-supports-10-minute-videos-larger-file-sizes/

**Vendors and tools**
- https://zernio.com/pricing ; https://zernio.com/llms.txt ; https://docs.zernio.com/llms-full.txt
- https://www.upload-post.com/pricing ; https://docs.upload-post.com/llms-full.txt
- https://www.ayrshare.com/pricing/
- https://postiz.com/pricing ; https://docs.postiz.com/public-api ; https://railway.com/deploy/postiz-with-temporal
- https://api.github.com/repos/gitroomhq/postiz-app (v2.26.0, 2026-11-13)
- https://mixpost.app/pricing ; https://api.github.com/repos/inovector/mixpost
- https://buffer.com/pricing ; https://buffer.com/resources/buffer-api-is-here/ ; https://buffer.com/resources/legacy-rest-api-retired/
- https://metricool.com/pricing/
- https://elevenlabs.io/pricing
- https://developers.cloudflare.com/email-routing/limits/
- https://www.activepieces.com/blog/bitwarden-pricing-plans-free-vs-paid-2026-guide
- https://reap.video/blog/short-form-video-safe-zones ; https://bundle.social/tools/safe-zone-checker
