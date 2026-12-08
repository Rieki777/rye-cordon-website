# Publishing and scheduling automation: research notes

Date: 2026-09-28. Scope: Divine Union Studio (TS/Node 22 on one CPU-only Railway service, MySQL, R2 for MP4s, Telegram review bot).
Evidence labels: **[doc]** = official platform docs read today (page date where shown); **[vendor]** = the vendor's own docs/pricing; **[anecdote]** = GitHub issue or user report; **[3p]** = third-party blog or aggregator.

---

## 0. TL;DR

- **Instagram Reels and YouTube can be automated for free with our own API apps.** Instagram needs no App Review, no Business Verification and no Facebook Page if we use "Instagram API with Instagram Login" and the account has a role on our Meta app. YouTube needs a **compliance audit** before uploads can be public. Until then every API upload is locked private, the lock cannot be lifted, and the video must be re-uploaded after the audit.
- **TikTok cannot be publicly auto-posted through our own app.** TikTok's Content Sharing Guidelines list "A utility tool to help upload contents to the account(s) you or your team manages" as an unacceptable use case, and App Review rejects apps "for private or personal use". Unaudited apps can post only `SELF_ONLY`, and only to private accounts. The realistic legal route is a **unified API vendor with an audited TikTok app**: Zernio (formerly Late), Upload-Post or Post for Me.
- **Self-hosted schedulers (Postiz, Mixpost, TryPost) do not remove any approvals.** Self-hosting means creating your own developer app on each platform. Postiz also needs 8 services (Temporal plus Elasticsearch), which comes to roughly $20-40/month on Railway.
- **Cheapest compliant stack:** Instagram, Threads and YouTube (after the audit) direct, plus TikTok through Zernio's free tier (the first 2 connected accounts are free). That comes to **$0-6/month**, plus X at pay-per-use (about $0.015 per post) if wanted.
- **No unified vendor checked exposes the account bio.** The bio check has to use the official read endpoints (YouTube channel description, IG `biography`, Threads `threads_biography`, TikTok `bio_description`, X `description`). TikTok's bio read needs `user.info.profile`, and our own app can only get that scope in sandbox. Plan a fail-closed fallback.
- **Keep the schedule in our own MySQL queue** and call publish-now at slot time, after a fresh bio check. Do not hand future-dated posts to a vendor or to YouTube `publishAt`, because the bio check would then run too early.

---

## 1. Official APIs (verified against current docs)

### 1.1 YouTube Data API v3

**Quota [doc: determine_quota_cost, updated 2026-09-15; videos.insert page, updated 2026-09-14; revision history]**
- Since 2026-06-01, `videos.insert` and `search.list` have their **own quota buckets**. `videos.insert`: "100 calls per day. A call to this method has a quota cost of 1 unit in the Video Uploads quota bucket."
- Default allocation: "100 search.list calls, 100 videos.insert calls, and 10,000 units per day combined for all other endpoints."
- History: on 2025-12-04 an upload's cost dropped from about 1600 units to about 100. On 2026-06-01 uploads moved to their own bucket. (The "10,000 units/day" in the June 3, 2026 entry refers to the new `videos.batchGetStats`, not uploads.)
- Costs in the shared bucket: `videos.update` 50, `thumbnails.set` 50, `videos.list` 1, `channels.list` 1, `commentThreads.list` 1. Every request, even an invalid one, costs at least 1. Quota resets at midnight Pacific [3p: Postproxy].
- On 2026-09-14 the maximum thumbnail size rose from 2 MB to 50 MB [doc: revision history].
- **Practical meaning:** 100 uploads/day on the default quota is plenty (dozens of shorts plus the long-form). No quota increase is needed. The audit is still needed, for the private-lock reason below.

**Private-only for unverified projects [doc: videos.insert]**
- "All videos uploaded via the videos.insert endpoint from unverified API projects created after 28 July 2020 will be restricted to private viewing mode. To lift this restriction, each API project must undergo an audit to verify compliance with the Terms of Service."
- The lock is permanent per video. Users report they "can't be changed to public after upload", and after passing the audit "only new uploads are unlocked, you should re-upload" [anecdote: porjo/youtubeuploader#86, 2020-2023].
- The audit is the "YouTube API Services - Audit and Quota Extension Form" (https://support.google.com/youtube/contact/yt_api_form). The official page gives no timeline. Reported timelines [anecdote]: 4 days (2023), about 7-14 days (2023), 3 weeks with 15 emails (2021), 3 months (2020). One user was still waiting after about 2 months in mid-2025. Personal/internal use was approved when stated plainly ("strictly for personal use", single user). Reviewers question data retention, UI and use case, and cite policy III.E.4 (the 30-day data refresh rule). A vendor blog says "plan for 2-4 weeks" [3p: Postproxy, Mar 2026].
- Keep the project active. Policy III.D.4: YouTube may "disable or curtail your access ... if your API Project has been inactive for 90 consecutive days" [doc: developer policies]. A daily `channels.list` bio check keeps it active.
- Policy III.C.3: "users must have final control over the data that will be published." Phase 1 (Rye approves) satisfies this. For phase 2, Rye owns the channel and configures the rules, so the risk is low.

**OAuth traps [doc: Google OAuth2 expiration; Google Cloud unverified apps]**
- If the consent screen stays in **"Testing"**, refresh tokens expire after **7 days** (unless only name/email/profile scopes are requested). Set it to **"In production"**.
- An unverified production app shows the "unverified app" screen. That is fine for our single user, since the cap is 100 new users in total. Google says apps in development/personal use don't need verification unless launched publicly.
- Refresh tokens also die when unused for 6 months, when access is revoked, or when the limit of 100 refresh tokens per Google Account per client ID is exceeded (the oldest one is silently invalidated). Don't re-run consent repeatedly in dev.

**Shorts detection [doc: YouTube Help 15424877]**
- Videos uploaded on or after 2024-10-15 "with a square or vertical aspect ratio up to three minutes in length will be categorized as Shorts". No `#Shorts` tag is needed; aspect ratio and length decide it. Keep long-form at 16:9.
- From 2026-09-24, new Shorts of 1-3 min with an active Content ID claim "will no longer be automatically blocked".

**Useful fields [doc: videos resource]**
- `snippet.title`: max 100 chars, no `<` or `>`. `snippet.description`: max 5000 bytes, no `<` or `>`. `snippet.tags`: 500 chars total.
- `status.publishAt` works only when `privacyStatus=private`.
- `status.selfDeclaredMadeForKids`: set false explicitly. `status.containsSyntheticMedia`: disclosure for realistic AI/altered content. `categoryId` 23 = Comedy.
- Max file 256 GB. Resumable upload chunks must be multiples of 256 KB.

**Bio read:** `GET youtube/v3/channels?part=snippet&mine=true` returns `items[0].snippet.description` (1 unit). Needs a read scope (`youtube.readonly`) alongside `youtube.upload`.

### 1.2 TikTok Content Posting API (developers.tiktok.com, pages updated 2026-08-04 / 2026-08-24)

**Direct Post** (`POST /v2/post/publish/video/init/`, scope `video.publish`) [doc: direct post reference]
- Rate limit: "Each user access_token is limited to 6 requests per minute."
- `post_info` fields:
  - `privacy_level`: PUBLIC_TO_EVERYONE, MUTUAL_FOLLOW_FRIENDS, FOLLOWER_OF_CREATOR or SELF_ONLY; it must be one of the creator_info options.
  - `title` (the caption): max 2200 UTF-16 runes.
  - Toggles and flags: `disable_duet`, `disable_stitch`, `disable_comment`, `video_cover_timestamp_ms`, `brand_content_toggle`, `brand_organic_toggle`, `is_aigc`.
- `source_info`: `FILE_UPLOAD` (chunked; the `upload_url` is valid for 1 hour) or `PULL_FROM_URL`. `PULL_FROM_URL` requires a **verified domain or URL prefix**.
- Formats: mp4, quicktime, webm.
- Errors that matter:
  - `spam_risk_too_many_posts` (daily cap)
  - `spam_risk_user_banned_from_posting`
  - `reached_active_user_cap`
  - `unaudited_client_can_only_post_to_private_accounts`
  - `url_ownership_unverified`
  - `privacy_level_option_mismatch`
  - `access_token_invalid`, `scope_not_authorized`, `rate_limit_exceeded`

**Unaudited limits [doc: content-sharing-guidelines]**
- "All content posted by unaudited clients will be restricted to private viewing mode."
- Unaudited clients: "up to 5 users to post in a 24 hour window", accounts must be private at posting time, and "only post contents in SELF_ONLY viewership."
- Posting cap for everyone: a per-creator 24-hour limit, "typically around 15 posts per day per creator account", shared across all API clients and manual posting [doc + 3p].

**Audit and app review: why our own app is a dead end [doc]**
- Content Sharing Guidelines, unacceptable use cases:
  - "A utility tool to help upload contents to the account(s) you or your team manages."
  - "An app that copies arbitrary contents from other platforms to TikTok."
  - "API Clients must not be limited to test applications and should be intended for a wide audience, not limited to internal groups/private use."
- App Review Guidelines: apps are rejected if they are "for private or personal use" or "still in development or testing". Requirements:
  - "an externally facing fully developed website" (not a login/landing page)
  - ToS and Privacy Policy links visible on the homepage
  - demo video(s) of the end-to-end flow (max 5, 50 MB each), recorded in a sandbox for first-time apps
- Direct Post UX rules any client must follow:
  - show the creator nickname
  - query `creator_info` and enforce `max_video_post_duration_sec`
  - privacy chosen by the user with **no default**; interaction toggles unchecked by default
  - commercial-content disclosure
  - a preview of the content
  - "API Clients must only start sending content materials to TikTok after the user has expressly consent[ed] to the upload"
  - no added watermarks, and preset text must be user-editable
- Implication for phase 2: fully zero-touch TikTok posting sits awkwardly with the express-consent rule even through a vendor (vendors pass flags such as Zernio's `contentPreviewConfirmed` / `expressConsentGiven`). Safer: keep a per-post or per-batch Telegram approval for TikTok.

**Upload to inbox (draft)** (`/v2/post/publish/inbox/video/init/`, scope `video.upload`) [doc]
- It lands in the creator's TikTok inbox. "They must click on inbox notifications to continue the editing flow in TikTok and complete the post."
- Max 5 pending shares per 24 hours. 6 req/min.
- Still requires the app to be "approved for the video.upload scope", so it runs into the same review wall.
- **Sandbox:** up to 5 sandboxes per app and 10 target users per sandbox (accounts you own). "Sandbox mode does not offer access to Content Posting API for public videos or Data Portability API."
- Whether sandbox inbox drafts can then be posted publicly from the app is **undocumented**; a vendor blog and a GitHub PR imply sandbox draft mode works. This is a gray area (sandbox is meant for testing) and is limited to 5 drafts per 24h. Only a fallback.

**Tokens [doc]:** `access_token` lasts 24 h; `refresh_token` lasts 365 days. "The returned refresh_token may be different ... You must use the newly-returned token." Persist the rotated value or the account silently disconnects.

**Bio read [doc: user info]:** `GET /v2/user/info/?fields=bio_description` (scope `user.info.profile`). The user-info rate limit is 600/min. `user.info.basic` gives only open_id, avatar and display_name.

**Terms [doc: TikTok ToS, updated 2026-07-15]:** automated bots and scraping are barred "except as approved in writing by TikTok USDS Joint Venture". The US entity changed hands on 2026-01-22 [3p].

### 1.3 Instagram (Reels) via the Instagram Platform

**Two configurations [doc: overview]**
- **Instagram API with Instagram Login** (`graph.instagram.com`): **no Facebook Page required**. Business or Creator (professional) account. Permissions: `instagram_business_basic` and `instagram_business_content_publish` (plus `instagram_business_manage_comments` for comments).
- **Instagram API with Facebook Login** (`graph.facebook.com`): IG account linked to a Facebook Page. Permissions: `instagram_basic`, `instagram_content_publish` and `pages_read_engagement` (plus ads perms if the Page role comes via Business Manager). Requires Page Publishing Authorization. It supports resumable upload through rupload.facebook.com.

**Access and review [doc: overview; access-levels; app-modes]**
- **Standard Access** is automatic and "can only be requested from app users who have a role on the requesting app". Advanced Access (App Review plus Business Verification) is needed only when serving accounts you don't own/manage for users without a role. **Our single owned account needs no App Review.**
- Dev-mode caveat: "Any data generated while an app is in Development mode, such as test posts, can only be seen by role users." To avoid any visibility doubt, **switch the app to Live**. That needs a privacy policy URL and category, and Standard Access still works for role users.
- If the IG account belongs to the same Meta Business that owns the app, adding it as a tester can fail. Going Live works around that [3p].
- Once Live, Meta's annual **Data Use Checkup** may be required to keep access [doc]. Watch the App Dashboard.

**Publishing flow [doc: content-publishing; IG User media]**
1. `POST /{ig-user-id}/media` with `media_type=REELS`, `video_url` (public), `caption`, `share_to_feed`, optional `cover_url`/`thumb_offset`, `collaborators`, and `trial_params`.
   - Trial reels: `graduation_strategy` MANUAL or SS_PERFORMANCE, where SS_PERFORMANCE auto-graduates if the reel performs well.
2. Poll the container's `status_code` until FINISHED. Containers expire after 24 h.
3. `POST /{ig-user-id}/media_publish`.

Other publishing facts:
- Limit: "Instagram accounts are limited to 100 API-published posts within a 24-hour moving period." Check with `content_publishing_limit`.
- Media must be on a public server that Meta can cURL.

**Reels specs [doc: IG User media, updated 2025-07-09]**
- Container: MOV/MP4 with "moov atom at the front of the file" and no edit lists.
- Video: H.264 or HEVC, progressive, closed GOP, 4:2:0; 23-60 fps; max 1920 horizontal pixels; 9:16 recommended; VBR max 25 Mbps.
- Audio: AAC, max 48 kHz, mono or stereo, 128 kbps.
- Length and size: 3 s to 15 min; max 300 MB.
- Caption: max 2,200 chars and 30 hashtags [3p/search].
- A 3p blog claims "API-published Reels capped at 90 s"; this conflicts with the doc (15 min). Trust the doc and test.
- **Instagram recommends only videos ≤3 min to non-followers** [doc: creators FAQ].

**Tokens [doc]:** short-lived 1 h, long-lived 60 days. Refresh a long-lived token "that is at least 24 hours old but has not expired"; the refreshed token is valid for 60 days. A cron must refresh it, or posting dies silently on day 60.

**Deletion [doc: IG Media]:** DELETE is supported for Reels. Useful for the Telegram Kill button.

**Bio read [doc: IG User]:** the `biography` field ("Profile bio text"), available with `instagram_business_basic` on Instagram Login. The get-started page's `/me` field list omits it, so test `GET /me?fields=user_id,username,biography`.

### 1.4 Optional platforms
- **Threads** [doc]: free. Limits are 250 posts, 1000 replies and 100 deletes per 24 h (`threads_publishing_limit`). Profile fields include `threads_biography` (scope `threads_basic`). The same Standard-Access-for-role-users logic applies.
- **X** [doc: docs.x.com pricing]: pay-per-use, no free tier. A post costs $0.015, or **$0.20 if it contains a URL**. Owned reads cost $0.001 per resource, so bio via `GET /2/users/me?user.fields=description` is nearly free. About 60 posts/month costs about $0.90. Keep links out of X post bodies.

### 1.5 Bio check ("a comedy ministry") per platform

| Platform | Official read | Scope | Available to us? |
|---|---|---|---|
| YouTube | `channels.list?part=snippet&mine=true` → `snippet.description` | youtube.readonly | Yes, own project |
| Instagram | `GET /me?fields=biography` (graph.instagram.com) | instagram_business_basic | Yes, own app (Standard Access) |
| TikTok | `GET /v2/user/info/?fields=bio_description` | user.info.profile | Only via sandbox, a vendor that hands back tokens (Post for Me's TikTok Business provider requests `user.info.profile` by default; unverified), or not at all |
| Threads | `GET /me?fields=threads_biography` | threads_basic | Yes |
| X | `GET /2/users/me?user.fields=description` | tweet.read/users.read | Yes, $0.001 |

- Zernio's `SocialAccount` schema has no bio field (checked in openapi.json v1.142.0).
- Upload-Post's user-profile API returns username, handle, display_name and social_images, but no bio.
- Design rule: match case-insensitively after NFKC normalization; fail closed. If the read fails or is older than N hours, hold that platform's posts and ask Rye in Telegram.

---

## 2. Open-source schedulers

### Postiz (gitroomhq/postiz-app)
- AGPL-3.0, 36.4k stars, very active (pushed 2026-09-28; v2.24.0 on 2026-09-22; v2.23.0 added "duplicate-post protection").
- Platforms: Instagram, YouTube, TikTok, Facebook, LinkedIn, Reddit, Pinterest, Threads, X, Bluesky, Mastodon, Discord, Slack and more (30+).
- Public API and webhooks. Create-post is rate limited to 90/hour self-hosted (100 on cloud), adjustable via `API_LIMIT`.
- **Self-hosters need their own apps:** the README says "You create your own developer apps on each platform and go through their approval (Meta, YouTube, TikTok can take weeks)".
- Its TikTok doc confirms unaudited apps post `SELF_ONLY`, capped at 5 users. TikTok pulls media by URL, so the media domain must be HTTPS and verified.
- "Comments" means posting first comments / delays, not an inbox.
- Stack since v2.12: Temporal replaced BullMQ. The compose file runs: postiz, postgres:17, redis:7.2, temporal-elasticsearch 7.17, temporal-postgresql 16, temporal auto-setup 1.28.1, temporal-admin-tools and temporal-ui.
- Tested on a "2Gb RAM, 2 vCPUs" VM. Railway templates say 8 services, "Budget $20-35/month" or "$20-40/month".
- Railway prices: RAM $10/GB-month, CPU $20/vCPU-month, Hobby $5 including $5 usage.
- **Verdict:** over budget, and it solves none of the approval problems.
- Postiz Cloud: Standard $29/mo, or $23/mo billed annually (5 channels, API included). It uses Postiz's own approved apps, but costs more than the ~$20 budget.

### Mixpost (inovector/mixpost)
- Lite is MIT, 3.7k stars, last release 2.6.0 (2026-03-16). **Lite only supports Facebook Pages, X and Mastodon.**
- Pro costs $299 one-time (1 year of updates) and adds Instagram, YouTube, TikTok, Threads and others plus the API. Enterprise costs $1,199.
- You still need your own platform apps. **Verdict: no.**

### Other 2026 options
- **TryPost** (trypostit/trypost): AGPL-3.0, created 2026-01, 657 stars, active. 12 networks, REST API and MCP. Self-hosting has the same own-app problem.
- **Post for Me** (DayMoonDevelopment/post-for-me): AGPL-3.0, 77 stars, active. Open-source code behind a hosted $10/mo API. Self-hosting means your own credentials.
- Many small repos (cogsend, chronex, posthive) have few stars and aren't credible for production.

### n8n
- License: "Sustainable Use License". "You may use or modify the software only for your own internal business purposes or for non-commercial or personal use." `.ee` files need an enterprise license.
- Self-hosting for our own pipeline is allowed.
- **Verdict:** unnecessary. We already have a TS app, and it would add another Railway service (~$3-5/mo RAM) and another place for credentials to live.

---

## 3. Paid unified posting APIs (what they save: mainly the TikTok audit, which we can't pass, plus the YouTube audit wait)

| Vendor | Price for our case | TikTok public? | IG/YT | Analytics / comments | Bio read | Notes |
|---|---|---|---|---|---|---|
| **Zernio** (formerly Late / getlate.dev; getlate.dev 301-redirects to zernio.com) | First 2 connected accounts free; accounts 3-10 are $6 each per month. TikTok+YouTube = $0; +IG = $6; +Threads+X = $18. Monthly billing only. | Yes (vendor); new TikTok connections use "the TikTok for Business app", which does not require a Business account | Both; YouTube long-form and Shorts (<3 min auto-detected), categoryId, containsSyntheticMedia | Included on usage-based plans: analytics, inbox (comments + DMs), webhooks, `/v1/accounts/health` | No | 60 req/min free, 600 paid. Caps: IG 100/day, Threads 250, X 50, others 50/day, **25 posts/hour/account**. **TikTok 15 videos/day: posts over the cap are held and auto-published later** (this could bypass our pre-publish bio check). **Unpublish not supported on Instagram or TikTok.** |
| **Upload-Post** | Free: 10 uploads/mo, 2 profiles, **no TikTok**. Basic: $24/mo or $192/yr (≈$16/mo), 5 profiles, unlimited uploads. Professional $50/mo. | Yes (vendor): "no TikTok developer app or audited-client review needed"; `post_mode` DIRECT_POST or MEDIA_UPLOAD (draft) | Yes; YouTube `privacyStatus`, `containsSyntheticMedia`, `youtube_publish_at` | Analytics API, audience insights, comments (list/create/delete/hide/like/pin on IG, FB, YT, LinkedIn, TikTok), webhooks, FFmpeg minutes (300/mo on Basic) | No | Enforced caps: TikTok 15, IG 50, YouTube **10**, Threads 50, X 10 (Basic) per 24 h rolling |
| **Post for Me** | $10/mo, up to 1,000 successful posts, unlimited accounts | "Quickstart" = their credentials, "No developer approval needed" (vendor) | Yes | Feeds + post analytics ("feeds" permission), webhooks | Possibly: the `SocialAccountDto` returns the platform `access_token`/`refresh_token`, and the TikTok Business provider's default scopes include `user.info.profile` (unverified) | Small company; AGPL code on GitHub. Token exposure means we must secure the tokens. |
| **Postproxy** | Free 10 posts/mo; Agentic $17/mo (5 profiles, unlimited posts) | Yes (vendor) | Yes | Analytics, comments, DMs, webhooks | Not checked | X capped at 20/24 h |
| **Buffer** | Free: 3 channels, 10 scheduled posts per channel; Essentials $5/channel/mo annual; Team $10 | Automatic publishing, or notification mode (e.g. >10 min or music) | **YouTube Shorts only, no long-form** | API on every plan (GraphQL at api.buffer.com; Free 3,000 req/30 days); **no comment read/reply via API**; analytics "experimental" | No | Media must be at public URLs |
| **Postiz Cloud** | $29/mo ($23/mo annual) | Yes | Yes | API + webhooks | No | Over budget |
| **Publer** | Business from $10/mo for 1 account (~$21 for 3 per 3p) | Yes | Yes | API only "for Business customers in good standing" | No | Borderline |
| **Metricool** | API "available only on Advanced and Custom plans" (Advanced ~€43+/mo per 3p) | Yes | Yes | Yes | No | Over budget |
| **Ayrshare** | Premium $149/mo | Yes | Yes | Yes | Not checked | Far over budget |

Not investigated in depth (from a 3p search only): WoopSocial ($19/mo), PostPeer (per-1,000-post pricing), Blotato (~$29/mo).

**What vendors do NOT fix:**
- the bio check
- per-account platform caps
- TikTok's no-deletion-by-API
- token disconnects (they surface them better, e.g. Zernio `needsReconnection`, Upload-Post connection webhooks)

Vendor risk: keep a `PublisherAdapter` interface so the vendor can be swapped. Zernio's Trustpilot score is 4.8/5 (189 reviews), a weak signal.

---

## 4. Unofficial browser-automation uploaders

| Tool | License / activity | How it works | Evidence of fragility |
|---|---|---|---|
| wkaisertexas/tiktok-uploader | MIT, 777 stars, last release 2026-02-12 | Selenium/Chrome with copied `sessionid` cookies plus "anti-detection techniques"; the schedule must be 20 min to 10 days ahead | README: "not fool proof ... the video will fail to upload after too many uploads". Open issues: modal overlay intercepting clicks (2026-05), "Something went wrong ... upload fails silently" (2026-04), auth error (2026-01), cookie not working (2025-10), captcha (2025-09), headless failures |
| dreammis/social-auto-upload | MIT, 15.2k stars, mostly Chinese platforms plus TikTok/YouTube (Playwright) | Playwright with saved login state | Issue #289 (2026-09): Xiaohongshu flagged posts as AI/automation-tool published. #282: YouTube broken on a Linux server |
| makiisthenes/TiktokAutoUploader | MIT, 1.2k stars | Reverse-engineered web requests | Breaks whenever TikTok changes signing |

Real risks:
1. **ToS:** TikTok bars bots except with written approval. A ban on the show's main account would be far worse than any saving.
2. **Session/2FA:** cookies expire and new-device or 2FA challenges appear. We can't solve CAPTCHAs (and must not try to bypass them), so the job stalls.
3. **Railway datacenter IPs and headless Chrome** trigger bot detection.
4. **UI drift** breaks selectors roughly monthly, as the issue history shows.
5. **Failures are silent:** "Something went wrong" with no API error code.
6. Headless Chrome on the CPU-only Railway service competes with ffmpeg/whisper for RAM.

**Verdict: do not use it for the production accounts.**

---

## 5. Scheduling strategy for a queue of dozens of approved clips

### Frequency evidence
- **TikTok** [Buffer, 11.4M posts / 150k+ accounts, 2025-10-08]. Compared with 1 post/week:
  - 2-5/week: +17% views per post
  - 6-10/week: +29%
  - 11+/week: +34%
  - Median views stay around 490 at every frequency, but the 90th percentile rises from 3,722 (1/week) to 14,401 (11+/week). More posts mean more lottery tickets.
  - Buffer recommends 2-5/week as the efficient floor.
- **Instagram** [Buffer, 2.1M posts / 102k accounts, 2025-08-13]. Reach per post vs 1-2/week: 3-5/week +12%, 6-9 +18%, 10+ +24%. Follower-growth rate rises steadily with frequency. Instagram's own creators FAQ says creators with strong growth "post 10 or more reels per month".
- **YouTube** [Metricool YouTube Trends 2026: 799,718 videos, 71,177 accounts, 2026-07-29]:
  - Shorts: "the more you publish, the higher your monthly views tend to go"; start at 2-4/week and scale.
  - Long-form: each video does best at 2-4/week, and more than 7/week reduces monthly performance.
  - Buffer's 1-3 Shorts/week figure rests on a single-creator experiment (weak).

### Recommended cadence for us
- Start with **TikTok 1/day** and **IG Reels 1/day**, or 5/week if the queue is thin.
- **YouTube Shorts 1/day**, and **long-form 1/week**.
- Scale TikTok and Shorts to 2/day when the backlog exceeds about 3 weeks, keeping at least 4 h between posts on the same account.
- Stay far below the hard caps (TikTok ~15/day, IG 100/day API, Upload-Post YouTube 10/day, Zernio 25/hour).
- One raw video yielding ~30 clips gives about a month of daily posting per platform.

### Cross-posting the same clip
- Allowed and normal for **our own original** content. Upload the **clean master** (captions burned in are fine) to every platform. **Never** download from TikTok or YouTube and re-upload: platform watermarks hurt reach.
  - Instagram FAQ: "Ditch the watermark! The 3rd party watermark on your reel may be impacting its reach."
  - TikTok FYF standards: content with someone else's watermark, or imported without new creative edits, is ineligible (per a search summary of TikTok's FYF standards page).
- Instagram's originality rules (Reels earlier; extended to photos and carousels 2026-04-30) target accounts reposting **others'** content without meaningful transformation. Our originals are fine. Don't repost fan clips of the show on the main account without Collab/Repost.
- YouTube's July 2025 "inauthentic content" update targets mass-produced, templated content "with only superficial differences". It is a monetization (YPP) policy. Vary hooks and edits across clips from the same raw video, and don't post near-identical cuts.

### Time slots
Start from Buffer's aggregate priors, in the **audience's local time**:

| Platform | Best slots (Buffer) | Dataset |
|---|---|---|
| TikTok | Evenings 6-11 pm; best single slot Sun 9 am, then Mon 1 pm, Sun 1 pm | 7.1M posts, updated 2026-09-14 |
| IG Reels | 6-11 pm, Wed/Thu strongest | 9.6M posts, updated 2026-09-23 |
| YT Shorts | Fri 4 pm / 6 pm / 7 pm | 1.8M videos, updated 2026-07-24 |
| YT long-form | Sun 10 am | same study |

- Then, after 4-6 weeks, switch to each account's own audience-activity data (TikTok Analytics, IG Insights, YouTube Studio "When your viewers are on YouTube").
- Optionally run a simple bandit over 3 candidate slots per platform, scoring by 24-h views ÷ followers.

### Queue rules
- Interleave bits and topics.
- At most 1 clip from the same bit per platform per day.
- Post the same clip to all 3 platforms within 24 h (TikTok first gives the fastest signal).
- Use **IG trial reels** (`trial_params`, SS_PERFORMANCE) for experimental clips.
- Store times in UTC and render in the audience timezone. Beware DST changeovers.

---

## 6. Recommended architecture

### Principles
- Our MySQL queue is the **single scheduler**.
- Each connector has `publishNow(job)`, `status(job)`, `readBio()` and `delete(post)` where supported.
- At T-10 min, the pre-flight step:
  - runs a fresh bio check (fail closed)
  - checks token validity
  - HEADs the R2 URL (expect 200 with the right content-length/type)
  - validates the caption (limits and forbidden chars)
  - checks the remaining cap (IG `content_publishing_limit`, TikTok `creator_info`)
- At T: publish, poll to completion, store the platform post ID/URL, and send a Telegram receipt with links.
- Each job carries an idempotency key. Before any retry, check whether the post already exists, so we never double-post.
- On service boot, catch up on jobs that are due but unpublished, within a grace window. Skip them if they are more than about 2 h late and re-slot instead.

### Phase 1 (Rye approves each post in Telegram; the system schedules)
1. **Instagram (direct, free):**
   - Professional (Creator) account.
   - Meta app (Business type) with the Instagram product and "API setup with Instagram business login".
   - Add the IG account as Instagram Tester and accept the invite in the IG app.
   - Token with `instagram_business_basic`, `instagram_business_content_publish` and `instagram_business_manage_comments`.
   - Add privacy policy and data-deletion URLs, then switch the app to Live.
   - Weekly token-refresh cron.
   - Publish via `video_url` from an R2 **custom domain** (not r2.dev, which is "rate-limited and should only be used for development"). Make sure Cloudflare bot rules don't block Meta's fetcher. Encode with `-movflags +faststart`.
2. **YouTube:**
   - Create the GCP project and enable Data API v3.
   - OAuth consent screen: External and **In production**. Scopes: youtube.upload and youtube.readonly. Web client redirect on the Railway domain. Choose the Brand channel at consent.
   - **File the audit form on day 1.** Describe a single-channel internal uploader and link the privacy policy.
   - Until approved, route YouTube through the vendor (Zernio's free slot) or have Rye upload manually. Never upload through our unaudited project, because those videos are locked forever.
   - After approval: `videos.insert` (100/day), categoryId 23, `selfDeclaredMadeForKids=false`, `containsSyntheticMedia` when realistic AI is used.
3. **TikTok (vendor):**
   - Zernio (free slot), with Upload-Post Basic or Post for Me as fallback.
   - Connect a public TikTok account (a private account breaks `PUBLIC_TO_EVERYONE`).
   - Pass `privacyLevel` from creator-info, `is_aigc` if relevant, and duet/stitch choices.
   - The Telegram approval is the express consent.
   - Bio: try a TikTok sandbox app (Login Kit, `user.info.profile`, our account as target user). If that isn't possible, require a Telegram "bio OK" confirmation (e.g. weekly), and block TikTok when it is stale.
4. **Threads / X (optional):** Threads direct (free). X direct at pay-per-use (bio read $0.001; avoid URLs in posts, which cost $0.20 each).
5. Cost: **$0/month** (Zernio free for TikTok + YouTube during the audit; IG, Threads and YouTube direct afterwards), or $6/mo if IG also goes through Zernio. Upload-Post Basic annual ($16/mo) is the flat-price alternative.

### Phase 2 (fully automated)
- Same connectors, with the per-post approval removed for IG and YouTube.
- For TikTok, keep a **batch approval** ("approve this week's queue") so the express consent that TikTok's rules require is real.
- Add auto-pause triggers:
  - bio check fails
  - 2 consecutive publish failures on a platform
  - token or `needsReconnection` flags
  - any `spam_risk_*` error
- Add a Telegram Kill that cancels queued jobs, deletes IG Reels, Threads and YouTube posts via API, and tells Rye to delete TikTok posts manually (no API delete, and Zernio unpublish is unsupported on TikTok and IG).
- Add a daily digest: posts made, failures, token expiry dates, remaining quotas.

---

## 7. Gotchas that silently break auto-posting

1. **YouTube:**
   - an unaudited project gives private-locked uploads that can't be unlocked
   - the consent screen left in Testing kills refresh tokens after 7 days
   - 90-day inactivity lets YouTube curtail access
   - the 100-refresh-token limit silently revokes the oldest token
   - the refresh token dies if unused for 6 months
2. **YouTube `publishAt`** makes YouTube flip the video public later without our bio check. Either publish at slot time, or re-check the bio before `publishAt` and pull it back if the check fails.
3. **A clip >3:00 or wider than square becomes long-form, not a Short** (e.g. an outro pushes it to 3:02).
4. **Instagram:**
   - the 60-day long-lived token must be refreshed after ≥24 h and before expiry
   - posts made in dev mode may be visible only to app roles, so go Live
   - an annual Data Use Checkup may be required once Live
5. **Instagram media fetch:** the container fails if the URL is not publicly fetchable. Causes: r2.dev rate limits, a Cloudflare WAF or bot rule, an expired presigned URL, a wrong content-type, the moov atom not at the front, over 300 MB, or not H.264/HEVC + AAC. Always poll `status_code`. Containers expire after 24 h.
6. **Caps shared with manual posting:**
   - TikTok's ~15/day counts manual posts too
   - IG allows 100 API posts per 24 h
   - vendor caps: Upload-Post YouTube 10/day; Zernio 25/hour and TikTok overflow **held and auto-published later**
7. **TikTok privacy:** the privacy level must be one returned by creator_info. A private TikTok account makes `PUBLIC_TO_EVERYONE` fail (`privacy_level_option_mismatch`). Rotated TikTok refresh tokens must be saved.
8. **Vendor-side scheduling** (Zernio `scheduledFor`, Upload-Post `scheduled_date`, Buffer queues) bypasses the pre-publish bio check. Keep scheduling in-house.
9. **No API deletion on TikTok**, and Zernio can't unpublish Instagram or TikTok posts. The Kill button can't auto-retract those.
10. **Caption limits:**
    - TikTok 2200 UTF-16 runes
    - YouTube title 100 chars, description 5000 bytes, neither may contain `<` or `>`
    - IG 2,200 chars and 30 hashtags
    - X URLs cost $0.20 per post
11. **Railway restarts or deploys at slot time** can cause missed or duplicate posts without idempotency keys and catch-up logic. Postiz added "duplicate-post protection" in v2.23 for the same reason.
12. **Timezones:** DST shifts move "6 pm local" by an hour if slots are stored as fixed UTC offsets.
13. **Bio reads:** a platform might return a cached bio briefly after an edit, and the API field might be absent (the IG `/me` field list omits `biography`, and TikTok needs `user.info.profile`). Fail closed with a Telegram prompt rather than publishing unchecked.
14. **Shorts views:** since 2025-03-31, Shorts views count on every start or replay (no minimum watch time), so don't compare Shorts view counts to TikTok's as-is. Public view counting was aligned across formats on 2026-08-27.

---

## 8. Open items to test (cannot be settled from docs)
- Whether an IG `GET /me?fields=biography` call works on Instagram Login in our app.
- Whether a TikTok sandbox app gives `user.info.profile` for a target user, and whether sandbox inbox drafts can be finished publicly (for the fallback).
- Zernio free tier: confirm TikTok + YouTube count as the 2 free accounts, TikTok posts come out public, and YouTube long-form works.
- Whether Post for Me's TikTok Business connection returns a token that can read `bio_description`, and whether their terms allow using it directly.
- YouTube audit turnaround for our case (file it now).

---

## Sources (all fetched or seen 2026-09-28)

YouTube / Google
- https://developers.google.com/youtube/v3/determine_quota_cost
- https://developers.google.com/youtube/v3/revision_history
- https://developers.google.com/youtube/v3/docs/videos/insert
- https://developers.google.com/youtube/v3/docs/videos
- https://developers.google.com/youtube/v3/guides/quota_and_compliance_audits
- https://developers.google.com/youtube/terms/developer-policies
- https://developers.google.com/identity/protocols/oauth2#expiration
- https://support.google.com/cloud/answer/7454865
- https://support.google.com/youtube/answer/15424877
- https://support.google.com/youtube/contact/yt_api_form
- https://github.com/porjo/youtubeuploader/issues/86
- https://postproxy.dev/blog/youtube-upload-api-guide/

TikTok
- https://developers.tiktok.com/doc/content-posting-api-get-started
- https://developers.tiktok.com/doc/content-sharing-guidelines
- https://developers.tiktok.com/doc/content-posting-api-reference-direct-post
- https://developers.tiktok.com/doc/content-posting-api-reference-upload-video
- https://developers.tiktok.com/docs/en/content-posting-api-get-started-upload-content
- https://developers.tiktok.com/docs/en/app-review-guidelines
- https://developers.tiktok.com/docs/en/add-a-sandbox
- https://developers.tiktok.com/blog/introducing-sandbox
- https://developers.tiktok.com/doc/tiktok-api-v2-get-user-info
- https://developers.tiktok.com/doc/tiktok-api-scopes
- https://developers.tiktok.com/doc/tiktok-api-v2-rate-limit
- https://developers.tiktok.com/doc/oauth-user-access-token-management
- https://www.tiktok.com/legal/page/us/terms-of-service/en
- https://www.tiktok.com/community-guidelines/en/fyf-standards (via search summary)

Meta (Instagram / Threads)
- https://developers.facebook.com/docs/instagram-platform/content-publishing/
- https://developers.facebook.com/docs/instagram-platform/overview
- https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/media
- https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user
- https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/get-started
- https://developers.facebook.com/docs/instagram-platform/reference/refresh_access_token
- https://developers.facebook.com/docs/instagram-platform/reference/instagram-media/
- https://developers.facebook.com/docs/development/build-and-test/app-modes
- https://developers.facebook.com/docs/graph-api/overview/access-levels
- https://developers.facebook.com/docs/development/maintaining-data-access/data-use-checkup
- https://developers.facebook.com/docs/threads/troubleshooting
- https://developers.facebook.com/docs/threads/threads-profiles
- https://creators.instagram.com/faq?locale=en_US
- https://www.tubefilter.com/2026/04/30/instagram-removes-algorithm-recommendations-repost-content-aggregator/

X
- https://docs.x.com/x-api/getting-started/pricing

Schedulers / infra
- https://github.com/gitroomhq/postiz-app
- https://docs.postiz.com/installation/docker-compose
- https://raw.githubusercontent.com/gitroomhq/postiz-docker-compose/main/docker-compose.yaml
- https://docs.postiz.com/public-api
- https://docs.postiz.com/providers/tiktok
- https://docs.postiz.com/providers/instagram
- https://postiz.com/pricing
- https://railway.com/deploy/postiz-with-temporal
- https://docs.railway.com/reference/pricing/plans
- https://mixpost.app/pricing
- https://github.com/inovector/mixpost
- https://github.com/trypostit/trypost
- https://github.com/n8n-io/n8n (LICENSE.md)
- https://developers.cloudflare.com/r2/buckets/public-buckets/

Unified APIs
- https://zernio.com/pricing
- https://zernio.com/llms.txt
- https://zernio.com/openapi.json
- https://zernio.com/rebrand
- https://www.trustpilot.com/review/getlate.dev
- https://www.upload-post.com/llms-full.txt
- https://docs.upload-post.com/llms.txt
- http://docs.upload-post.com/guides/limit-of-uploads/
- http://docs.upload-post.com/api/user-profiles/
- http://docs.upload-post.com/api/upload-video/
- https://www.postforme.dev/pricing
- https://www.postforme.dev/
- https://api.postforme.dev/docs
- https://github.com/DayMoonDevelopment/post-for-me
- https://postproxy.dev/pricing
- https://buffer.com/pricing
- https://support.buffer.com/article/859-does-buffer-have-an-api
- https://support.buffer.com/article/559-using-tiktok-with-buffer
- https://support.buffer.com/article/562-using-youtube-shorts-with-buffer
- https://www.ayrshare.com/pricing/
- https://publer.com/help/en/article/what-are-publers-plans-and-pricing-15h4yqh/
- https://help.metricool.com/plans-add-ons-and-api-access-explained-xux1u

Unofficial uploaders
- https://github.com/wkaisertexas/tiktok-uploader
- https://github.com/dreammis/social-auto-upload
- https://github.com/makiisthenes/TiktokAutoUploader

Scheduling data
- https://buffer.com/resources/how-often-should-you-post-on-tiktok/
- https://buffer.com/resources/how-often-to-post-on-instagram/
- https://buffer.com/resources/social-media-frequency-guide/
- https://buffer.com/resources/best-time-to-post-on-tiktok/
- https://buffer.com/resources/when-is-the-best-time-to-post-on-instagram/
- https://buffer.com/resources/best-time-to-post-on-youtube/
- https://metricool.com/youtube-trends/
