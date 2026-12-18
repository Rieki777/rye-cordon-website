# Station 7 research: comments and community automation

Date: 2026-09-28. Scope: Divine Union Studio, Station 7 (v3 community sweep).
Method: official developer docs and policy pages read directly (YouTube, Meta,
TikTok API for Business; the TikTok portal is JavaScript-only, so it was
rendered in a browser and read), vendor docs for unified tools, law-firm and
Commission pages for the EU AI Act, statute text where reachable. Claims that
rest only on a secondary source are marked "(secondary)".

Project docs read for alignment: `PLAN.md` (Station 7), `docs/kayfabe.md`,
`docs/voice.md`, `prompts/community.md`, `docs/plans/2026-09-25-v1-decisions.md`
(which already chose Upload-Post for v3 comments).

---

## 0. Bottom line

1. All three platforms have an official way to read and reply to comments on
   your own posts in 2026. TikTok's lives only in TikTok API for Business
   (Accounts API), which onboards companies only and, since 2026-03-20, needs
   an extra "Accounts API Access Application Form". For a solo creator the
   practical route is a vendor that already has that access: Upload-Post
   (already the v2 publisher) or Zernio.
2. Push: YouTube has no comment webhooks (poll). Instagram comment webhooks
   need Advanced Access (App Review plus Business Verification), so your own
   app must poll. TikTok has a `comment.update` webhook (within five minutes)
   for approved Business API apps; Zernio passes it through, Upload-Post
   documents none.
3. The v1-decisions call ("v3 comments through Upload-Post, no need for
   Ayrshare") holds. Caveats: per-post listing only, Instagram replies only,
   TikTok and YouTube connections need a reconnect for the new scopes, no
   webhooks, no published rate limits, no documented YouTube held-for-review
   listing.
4. Law: since 2026-08-02 the EU AI Act Art. 50(1) covers "AI bots on social
   media" that interact with people, including non-EU operators whose output
   is used in the EU. Add the California BOT Act, Maine LD 1727, Utah (disclose
   when asked), and FTC Section 5. Phase 1 (Rye approves each reply) is low
   risk. Phase 2 (automated replies) needs a plain disclosure and a hard rule
   that the bot never denies being automated.
5. Classification: Claude with the existing rubric is the only option that
   covers all nine classes. Add a free, independent tripwire (OpenAI
   `omni-moderation-latest` plus keyword lists) that can only escalate.
   Perspective API shuts down on 2026-12-31. Open guard models detect harmful
   content, not sincere belief, money intent, press, or minors.
6. Cost: YouTube and Instagram APIs are free. TikTok through Upload-Post Basic
   ($16/mo billed annually, $24 month to month; already in the v2 plan) or
   Zernio (first two accounts free). Claude: about $1 per 1,000 comments
   classified (Haiku 4.5, cached rubric), about half that on the Batch API;
   reply drafts about $0.0024 each (Sonnet 5).

---

## 1. Platform APIs (official)

### 1.1 YouTube Data API v3

Read
- `commentThreads.list`: 1 quota unit per call, `maxResults` 1 to 100
  (default 20), `pageToken` paging, `order` time or relevance, `searchTerms`,
  `textFormat=plainText`.
- `allThreadsRelatedToChannelId` returns all threads for the channel (the
  channel and its videos), so one paginated call sweeps the whole channel.
  Implementation guide: "retrieve all comment threads associated with a
  channel".
- `moderationStatus=heldForReview` or `likelySpam` works only "in a properly
  authorized request" (the owner). "A comment thread can be included in the
  response if the top-level comment or at least one of the replies to that
  comment are awaiting review." YouTube's own filters can hold exactly the
  comments we most need to see (links, blocked words), so sweep these too.
- `comments.list` with `parentId` for replies: 1 unit.

Reply
- `comments.insert`: 50 units. Replies only (`snippet.parentId`,
  `snippet.textOriginal`); top-level comments use `commentThreads.insert`
  (50 units). Scope `https://www.googleapis.com/auth/youtube.force-ssl`.
  Errors include `commentTextTooLong`, `operationNotSupported`,
  `parentCommentIsPrivate`, `ineligibleAccount`.

Moderation
- `comments.setModerationStatus`: 50 units; `heldForReview`, `published`,
  `rejected`; `banAuthor=true` (with `rejected`) auto-rejects the author's
  future comments; must be authorized by the channel or video owner.
- `comments.delete`: 50 units; comments can be deleted only by their authors.
- `comments.markAsSpam` "is no longer supported".
- The documented comment methods are list, insert, update, delete,
  setModerationStatus. There is no "heart" method.

Quota
- Default 10,000 units/day "combined for all other endpoints"; since
  2026-06-01 `videos.insert` and `search.list` have their own buckets (100
  calls/day each). Resets at midnight Pacific.
- Sizing: 24 sweeps x 5 pages = 120 units/day of reads; 40 replies = 2,000
  units. Ceiling is about 190 replies/day at default quota.
- Conflicting secondary claim: ThioJoe's YT-Spammer-Purge wiki says hiding or
  deleting costs 1 unit. The official quota table says 50. Trust the table.

Push
- PubSubHubbub notifications fire only when a channel "uploads a video,
  updates a video's title, updates a video's description". No comments. Poll.

How API replies look
- The comment resource has no "posted via" field and the docs describe no
  label. Secondary guides report API replies look identical to manual
  channel-owner replies (secondary: zernio.com, rocket.new).

YouTube's own AI replies
- Studio "comment reply suggestions" now suggest replies "in your own tone
  and style, based on comments you've made recently on your channel"; the
  creator selects and edits before posting ("Select a suggestion and edit as
  needed"). Same human-in-the-loop shape as our Phase 1.

Auth and approvals for your own channel
- No audit needed at this volume (audits are for quota extensions).
- OAuth consent screen in "Testing" issues refresh tokens that expire in 7
  days. Publish the app ("In production"). With a sensitive scope
  (`youtube.force-ssl`) an unverified app shows a warning screen and is
  capped at 100 new users, which is fine for one owner. A Google Workspace
  "Internal" app avoids verification.
- v2 already creates a Google Cloud project for the bio guard (API key). v3
  adds an OAuth client on the same project.

Developer Policies (page updated 2026-09-14)
- III.I.2: "you must not automate or trigger views, uploads, comments, likes,
  dislikes, or other actions without the user's prior specific and express
  consent".
- III.C.3: "API Clients that perform write operations may suggest parameter
  or property values, but users must have final control over the data that
  will be published to YouTube Applications."
- III.I.11: must not "confuse, deceive, defraud, mislead, misrepresent ...
  spam".
- III.E.4.c/d: store API data no longer than 30 calendar days, then delete
  or refresh.
- III.E.4.h: must not use API data "to create new or derived metrics".
  Internal moderation labels are normal for comment tools, but don't present
  derived numbers as YouTube metrics.
- Reading for us: Phase 1 is squarely compliant (Rye has final control).
  Phase 2 needs Rye's written, specific consent to automated replies for
  named classes, a kill switch, and an audit log. Purge raw comment text at
  30 days.

Community Guidelines (spam, deceptive practices and scams)
- Prohibits "high-volume, repetitive, or deceptive comments" and
  "repetitive or templated content aimed at artificially inflating
  engagement through bots".

### 1.2 Instagram (Meta)

Setup for your own account
- Professional account (Business or Creator). Prefer Creator: Business
  accounts are limited to commercially cleared audio (Meta Sound Collection)
  even for organic Reels (secondary: NapoleonCat and others).
- Meta app of type Business. "Instagram API with Instagram Login"
  (graph.instagram.com, no Facebook Page needed) or "with Facebook Login"
  (needs a linked Page).
- Access level: Standard Access is the default; "If your app only serves
  your Instagram professional accounts or an account you manage, Standard
  Access is all your app needs." No App Review, no Business Verification.
- Permissions: `instagram_business_basic` + `instagram_business_manage_comments`
  (Instagram Login) or `instagram_basic` + `instagram_manage_comments` +
  `pages_read_engagement` (Facebook Login).
- Tokens: long-lived tokens last 60 days; refresh with `refresh_access_token`
  once the token is at least 24 hours old; the refreshed token is valid 60
  days from the refresh. Needs a scheduled refresh job and a loud failure.

Read
- `GET /{ig-media-id}/comments`: "Returns only top-level comments" (replies
  via the `replies` field), "a maximum of 50 comments per query", reverse
  chronological, "Comments cannot be filtered by timestamp" (page until the
  last seen id).
- IG Comment fields: `from{id,username}`, `text`, `timestamp`, `like_count`,
  `hidden`, `replies`, `parent_id`, `media{id,media_product_type}`.
- Gaps: "Comments on age-gated media are not returned"; comments from users
  the account restricted are not returned; live comments are readable only
  during the broadcast.
- Reels are ordinary IG Media; comment endpoints apply
  (`media_product_type` = REELS).

Reply
- `POST /{ig-comment-id}/replies?message=...`. "You can only reply to
  top-level comments; replies to a reply will be added to the top-level
  comment." "You cannot reply to hidden comments." Not on live video (use a
  private reply).

Moderation
- Hide/unhide (`POST /{comment-id}?hide=true`), delete (the media owner can
  delete), disable/enable comments per media.

Webhooks
- Fields `comments` and `live_comments` exist, but "Advanced Access is
  required to receive comments and live_comments webhook notifications",
  "Apps must be set to Live", and the account "must be public". Advanced
  Access requires App Review and Business Verification. Meta itself
  recommends webhooks "to prevent rate limiting", but for our own app:
  poll. A vendor with Advanced Access (Zernio) can deliver them.

Rate limits
- Business Use Case limit: calls within 24 hours = 4,800 x number of
  impressions (of the account's content in that window).
- Private replies: 750 calls/hour per account (posts and reels); 100/s for
  Live.
- Messaging: Conversations API 2 calls/s; Send API 100/s for text.
- No documented cap on public comment replies. Practitioners report action
  blocks around 30 to 60 manual comments per hour (secondary: FeedGuardians).

DMs
- Conversations begin only when a user messages you. "Your app has 24 hours
  to respond to any message." The Human Agent tag extends to 7 days, for
  human agents only, with its own App Review; using it for bot replies gets
  apps cut off (Meta Messenger policy; secondary: Chatwoot, Blotato).
- Private replies: "The message must be sent within 7 days of the comment",
  "Only one message can be sent to the commenter", follow-ups only after the
  person responds and within 24 hours.
- Disclosure: "When required by applicable law, automated chat experiences
  must disclose that a person is interacting with an automated service: at
  the beginning of any conversation or message thread, after a significant
  lapse of time, or when a chat moves from human interaction to automated
  experience." Meta's Messenger policy flags California and German users and
  suggests phrasing like "I'm the [Page Name] bot".
- Developer Policies, messaging: spam as defined in the Community Standards
  is not allowed, including activity "at very high frequencies".

Meta spam standard
- Prohibits "Posting, sharing, engaging with content ... either manually or
  automatically, at very high frequencies", and Meta "may place restrictions
  on accounts that are acting at lower frequencies when other indicators of
  Spam (e.g., posting repetitive content) ... are present."

### 1.3 TikTok

Does not work
- TikTok for Developers products (Login Kit, Share Kit, Content Posting API,
  Display API, Data Portability, Commercial Content API): none reads or
  replies to comments on your own videos.
- Research API: returns comment text, likes, replies, time, but only for
  "independent and academic researchers who conduct research on a
  non-for-profit basis". No commercial use, read only.

Works: TikTok API for Business, Organic API, Accounts API
- "Accounts Moderation: Enables advertisers to moderate comments on their
  Business Accounts or Personal Accounts." Authorized uses include managing
  "brands or creators' owned accounts" and "Moderating comments".
- Endpoints (v1.3): `/business/video/list/` (get `item_id`),
  `/business/comment/list/` (top-level, optional `include_replies`, or by
  `comment_ids`), `/business/comment/reply/list/`, `/business/comment/create/`,
  `/business/comment/reply/create/`, `/business/comment/like/` (LIKE/UNLIKE),
  `/business/comment/hide/` (HIDE/UNHIDE), `/business/comment/delete/`,
  `/business/comment/image/upload/`.
- Reply text limit: 1,200 characters (UTF-8), or an image reply.
- Webhook `comment.update`: notifications "within five minutes of a comment
  or reply being created, deleted, or the comment or reply visibility
  settings being modified on any public video under an owned TikTok
  account" (subscribe with `/business/webhook/update/`, `event_type=COMMENT`).
- Spam warning printed on the reply endpoint: "To prevent comments from being
  flagged as spam and subsequently hidden by the system, avoid posting a high
  volume of comments with largely similar content within a short timeframe.
  If a comment is flagged as spam, you will not receive the comment.update
  webhook event with comment_action set to set_to_public."
- Rate limits: 40 queries per minute per authorized account per Accounts API
  endpoint; all Accounts API endpoints combined, per app, 600 QPM at the
  Basic level (1,000 above). Throttling returns code 40100 and a 5-minute
  wait for QPM.
- Delete: vendors report it works only on comments the account authored
  (Ayrshare, Zernio). Hide works on anyone's comment.
- Gates:
  - Developer registration: "Currently, we are unable to onboard personal
    accounts or individual developers." Verified company-domain email, a
    professional company website on a domain the company owns, company name
    matching the domain, user type (Technology Company, Direct Advertiser,
    Agency), three business days for review.
  - Create a developer app with the "TikTok Accounts" permission.
  - Since 2026-03-20: "developers must complete the Accounts API Access
    Application Form before submitting a new developer app or requesting a
    scope increase that includes the 'TikTok Accounts' permission scope."
  - TikTok "reserves the right to revoke a developer's Accounts API access at
    any time without prior notice" for misuse.
- Reading: a direct integration is possible only if Divine Union Studio can
  present as a company with its own domain and site and pass two reviews.
  Otherwise use a vendor.

DMs: Business Messaging API
- Business Accounts only; "Open Beta in APAC, LATAM, METAP, and North
  America"; requires data security and privacy reviews. "You are prohibited
  from initiating a conversation or messaging any TikTok user who has not
  started a conversation with you." Extra limits for non-mutual follows.
- Zernio documents replies only, up to 10 messages within 48 hours of the
  user's last message, not available in the EEA, UK, or Switzerland
  (secondary).

Account type
- Business Accounts see only the Commercial Music Library in the editor
  (secondary: Soundstripe). Accounts API comment moderation works on
  Personal Accounts too, so do not switch to Business just for comments.
  API DMs need Business. May 2026 reports say switching back from Business
  to Personal can be blocked (secondary: PiunikaWeb).

Community Guidelines (version effective 2025-09-13)
- Not allowed: "Using automation to run many accounts or send repetitive
  content"; "Using bots or scripts to write fake reviews or comments, or to
  increase likes or shares."
- AI labels: "we require creators to label AI-generated or significantly
  edited content that shows realistic-looking scenes or people." Applies to
  media, not text replies.

### 1.4 Feasibility matrix

| | YouTube | Instagram | TikTok |
|---|---|---|---|
| Read own comments | Yes. 1 unit per 100 threads, channel-wide call | Yes. Per media, 50 per page, top-level plus `replies` | Yes, only via TikTok API for Business (or a vendor) |
| Reply | Yes. 50 units each | Yes. Top-level comments only | Yes. 1,200 chars or image |
| Moderate | Hold/publish/reject, ban author, delete own | Hide/unhide, delete, disable | Hide/unhide, like, delete own |
| Push | None | Advanced Access only | `comment.update` within 5 min (approved apps) |
| Approval for own account | OAuth app "In production", unverified warning OK | Standard Access, no review | Company registration + app review + Accounts API form, or a vendor |
| DMs | None | 24 h window; human agent 7 days; one private reply within 7 days | Business Messaging API beta, replies only, region limited |
| Written spam guidance | Community Guidelines spam policy | Meta spam standard | Explicit warning on the reply endpoint |
| Visible "via API" label | None documented | None documented | None documented |

---

## 2. Unified tools

### Upload-Post (already the v2 publisher)
- Pricing on the site (2026-09-28): Free $0 (10 uploads/mo, 2 profiles, no
  TikTok); Basic $24/mo month to month or $16/mo billed annually ($192/yr),
  5 profiles, TikTok included; Professional $33/mo annual; higher tiers far
  above budget. Existing plan note: "the free plan excludes TikTok".
- Comments API: `GET /api/uploadposts/comments` (per post: `post_id` or
  `post_url`; `comment_id` narrows to replies; cursor pagination),
  `POST /api/uploadposts/comments/create` (message plus exactly one of
  `comment_id`, `post_id`, `post_url`), `DELETE /api/uploadposts/comments/delete`,
  `POST /api/uploadposts/comments/action` (hide/unhide, like/unlike,
  pin/unpin).
- Per platform: Instagram list, replies only ("you must send comment_id"),
  delete, hide/unhide; YouTube list, create, delete, replies, hide/unhide/
  hold, needs `youtube.force-ssl` ("Accounts connected before that scope
  existed must reconnect"); TikTok list, create, delete, replies, moderate,
  "needs a reconnected TikTok account" (400 `tiktok_reconnect_required`
  until then), and a new comment "takes ~10 seconds to appear".
- Response: `id`, `text`, `timestamp`, `user{id,username}`; "The exact
  comment fields vary by platform."
- Gaps: no comment webhooks documented; per-post only (fine, the `posts`
  table has `platform_post_id`); no documented rate limits; no documented
  listing of YouTube held-for-review comments; unclear whether TikTok
  comments require a Business Account on their side (check at reconnect).

### Zernio (formerly Late)
- Pricing: "The first 2 accounts are free, no credit card required"; $6 per
  account per month for accounts 3 to 10. Comments, DMs, webhooks included;
  messages beyond 10,000/mo metered.
- YouTube: list, post, reply ("No DMs, no comment likes"). Instagram: list,
  post, reply, full DMs; comment likes limited. TikTok: comments "for
  accounts connected through TikTok's Business app only", new since
  2026-09-10 (older connections must reconnect); TikTok DMs replies only,
  Business Accounts outside the EEA, UK, Switzerland.
- Webhooks: `comment.received`, `message.received`, `message.sent`; TikTok
  comment events carry only the author id.
- Risk: young vendor holding OAuth tokens; terms and limits change fast.

### Others
- Ayrshare: Comments API on every plan, but the cheapest plan is Premium at
  $149/mo. Out of budget.
- Buffer: free plan (3 channels) includes the Community inbox for Instagram,
  YouTube, TikTok comments (TikTok comments appear in seconds to two
  minutes; very busy YouTube videos only pull the newest). API: "Community
  endpoints" are "Exploring" on the public roadmap (updated 2026-09-28); the
  2026-09-09 changelog adds fetching comments on Buffer-managed posts only.
  Good free manual inbox for Rye; not an automation backend.
- Postiz (AGPL-3.0): scheduler with public API, webhooks, MCP. No native
  comment inbox. A community fork (issue #1944, 2026-08-22) adds an inbox
  for Facebook and Instagram only; not merged.
- Mixpost (self-hosted, Pro is a one-time license): unified DM/comments
  inbox marked completed (ETA June 2026), platform list unclear. You still
  bring your own platform apps, so TikTok's company gate remains.

### Recommendation
- Keep Upload-Post as the comments backend for TikTok and Instagram in v3.
  No extra cost once Basic is paid for publishing; one client; already
  mocked behind an interface. Budget: Basic month to month ($24) is over the
  $20 line; annual ($16/mo) is under.
- Call the YouTube Data API directly for YouTube comments: free, and it adds
  the channel-wide sweep and the held-for-review and likely-spam lists that
  Upload-Post does not document.
- Fallback if Upload-Post comment support disappoints: Zernio free tier for
  TikTok and Instagram (webhooks included) plus direct YouTube. $0.

---

## 3. Platform rules and law

### 3.1 Pace and volume

What the sources support
- No platform publishes a "safe" number of public replies per hour.
- Hard ceilings: YouTube default quota, about 190 replies/day; TikTok 40
  QPM per account per endpoint; Instagram private replies 750/hour; the
  Instagram BUC formula.
- Soft signals: TikTok's warning about "a high volume of comments with
  largely similar content within a short timeframe" (flagged comments are
  hidden silently); Meta's "very high frequencies" and "repetitive content";
  YouTube's "high-volume, repetitive" comments; TikTok's ban on automation
  that sends "repetitive content"; Instagram practitioners report action
  blocks at 30 to 60 manual comments per hour (secondary).

Recommended pacing (ours, well under every signal above)
- At most 10 automated replies per platform per hour and 40 per platform
  per day at first.
- 45 to 180 seconds of random spacing; post only during Rye's waking hours
  so a 3 a.m. burst never happens.
- At most one bot reply per commenter per post, three per commenter per
  week.
- No two replies with high text overlap (for example trigram Jaccard above
  0.5 against the last 200 replies).
- No links, hashtags, or @mentions of third parties in automated replies.
- Reply only to top-level comments under 48 hours old.
- Detect silent hiding: re-read each posted reply after about 30 seconds
  (TikTok takes ~10 s to show through Upload-Post). If it is missing or
  hidden, pause automated replies on that platform and tell Rye.

### 3.2 Disclosure rules

EU AI Act (Regulation (EU) 2024/1689)
- Art. 50(1): providers must design AI systems "intended to interact
  directly with natural persons" so people are informed they are
  interacting with AI, unless "obvious from the point of view of a natural
  person who is reasonably well-informed, observant and circumspect".
- In force from 2026-08-02. The Digital Omnibus did not defer it; only the
  machine-readable marking duty for systems already on the market got until
  2026-12-02 (Cooley, Morgan Lewis, artificialintelligenceact.eu).
- Commission guidelines adopted 2026-07-20 (non-binding): 50(1) covers
  "customer service chatbots, AI assistants, AI companions and AI bots on
  social media"; the "obvious" exception is "to be construed narrowly"; "A
  single prominent notification before first interaction will usually
  suffice" but riskier contexts (vulnerable users, health) may need
  reminders; disclosures "hidden in terms and conditions" or ambiguous
  signals do not count; the system should disclose when asked (McCann
  FitzGerald summary). "A fluent, human-sounding support bot does not
  qualify" for the obvious exception (Legalithm).
- Whoever builds an application on a third-party model is the provider of
  that application (Stibbe).
- Territory: Art. 2(1)(c) covers third-country providers and deployers
  "where the output produced by the AI system is used in the Union". The
  Art. 2(10) exemption is only for "purely personal non-professional
  activity", which a monetized show is not.
- Art. 50(4) (AI text published to inform the public on matters of public
  interest) is unlikely to reach jokes.
- Fines up to EUR 15 million or 3% of worldwide turnover (Cooley).

United States
- California BOT Act (Bus. & Prof. Code 17940-17943): unlawful to use a bot
  to communicate or interact with a person in California online "with the
  intent to mislead" about its artificial identity to incentivize a purchase
  or sale or influence a vote. Safe harbor: "A person using a bot shall not
  be liable under this section if the person discloses that it is a bot",
  and the disclosure must be "clear, conspicuous, and reasonably designed to
  inform". "Bot" means an automated online account where all or
  substantially all of its actions or posts are not the result of a person.
  Our account is mostly human-posted; the automated reply function is the
  exposure, especially if a reply ever mentions a price.
- Maine LD 1727 (effective 2025-09-24): in trade or commerce, disclose
  "clearly and conspicuously" when a reasonable consumer could think the bot
  is a human; no proof of harm needed (FPF; NYU Compliance and Enforcement
  blog, secondary).
- Utah: in consumer transactions, disclose AI use if the consumer asks,
  unless already clearly disclosed (NYU blog, secondary).
- New Jersey: bots in sale or advertising of merchandise disclose at the
  start (NYU blog, secondary).
- Companion-chatbot laws (California SB 243 from 2026-01-01, New York
  S-3008C) target companion products, not comment replies, but they set the
  norm: disclose non-human status and run a self-harm protocol that refers
  people to crisis services (FPF).
- FTC: Section 5 deception. "People should know if they're communicating
  with a real person or a machine" (FTC, The Luring Test, 2023). The
  Consumer Reviews and Testimonials Rule (16 CFR 465, effective 2024-10-21)
  bans fake reviews and testimonials, including AI-generated ones, with civil
  penalties up to $51,744 per violation. September 2025 6(b) orders to AI
  companion companies signal scrutiny of chatbots and kids.
- New York Penal Law 165.35 (fortune telling): a crime to claim occult
  powers for a fee, except "as part of a show or exhibition solely for the
  purpose of entertainment or amusement". The kayfabe line (never sell the
  fake service, never take money from a believer) is also a legal line.

Platform labels
- YouTube, TikTok, and Meta label realistic AI-generated video and images.
  None has a label or a rule for AI-written comments or replies. Meta's
  messaging rule defers to "applicable law". YouTube's API rules are about
  consent and user control.

### 3.3 What this means for an in-character satire account
- The characters can stay in character. The system cannot claim to be a
  person when someone sincerely asks, and cannot use automation to pitch
  prices or take bookings.
- Phase 1: every reply is approved by Rye, so a person holds editorial
  control. Low risk. Add the bio disclosure now anyway; it costs nothing.
- Phase 2: plain disclosure where people see it. A bio line next to
  `KAYFABE_BIO_TELL` (for example "a comedy ministry. some replies are
  automated") plus a short, consistent, unambiguous tag on every automated
  reply. An in-world name is fine only if the word "bot" or "automated" is
  in it.
- Never deny being automated. "Are you a bot / is this AI / is this real /
  is this satire" goes to Rye.
- No prices, payment handles, links, booking words, or health claims in
  automated replies.
- No sockpuppets and no "customer" testimonials, ever.

---

## 4. Classification and safety

### 4.1 Options

| Option | Covers | License / cost | Fit |
|---|---|---|---|
| Claude + rubric (`prompts/community.md`) | All 9 classes, uses post and thread context, gives a reason | About $1 per 1,000 comments (Haiku 4.5) | Primary |
| OpenAI `omni-moderation-latest` | harassment(/threatening), hate(/threatening), self-harm, self-harm/intent, self-harm/instructions, sexual, sexual/minors, violence(/graphic), illicit(/violent); text and images | "The moderation endpoint is free to use." Needs an OpenAI key; comments leave to another processor | Independent tripwire |
| Perspective API | Toxicity attributes | "The service will remain active until December 31, 2026"; no new usage or quota requests after February 2026 | Do not adopt |
| Detoxify | toxicity, severe_toxicity, obscene, threat, insult, identity_attack, sexual_explicit; 7 languages | Apache-2.0, runs on CPU | Flags humor and profanity as toxic "regardless of the tone or the intent"; no self-harm. Skip |
| Llama Guard 4 (12B) | MLCommons S1-S14 incl. S11 self-harm, S4 child sexual exploitation; multimodal | Llama 4 Community License; GPU | Harms, not our classes |
| ShieldGemma (2B/9B/27B) | Sexually explicit, dangerous content (incl. self-harm), hate, harassment; English only | Gemma terms; GPU | Same |
| Qwen3Guard (0.6B/4B/8B) | Safe/controversial/unsafe incl. Suicide & Self-Harm; 119 languages | Apache-2.0; 0.6B can run on CPU | Same |
| gpt-oss-safeguard (20B/120B) | Bring-your-own written policy, explains decisions | Apache-2.0; GPU or a host such as Groq | Closest to a rubric; more infra |

Why Claude stays primary: harm classifiers answer "is this content harmful"
(mostly instructions or encouragement). The routing question here is "does a
human need to handle this": a sincere believer, a sad aside, a price
question, a kid, a journalist. Only an instruction-following model with the
rubric covers that. The free tripwire covers the failure mode that matters
most (a missed self-harm comment) with a second, unrelated model.

### 4.2 Recommended stack (per comment)
1. Keyword and regex tripwires (free, instant, escalate only):
   - distress: kill myself, kms, unalive, want to die, suicide, self harm,
     end it all, no reason to live, cut myself, overdose
   - minor: I'm 1[0-7], [0-9]+ years old, grade [0-9], middle school, my mom
     won't let me, my parents
   - money: how much, price, pay, venmo, cashapp, paypal, zelle, book,
     booking, sign up, where do I buy, take my money, DM me
   - press: journalist, reporter, producer, podcast, collab, brand deal,
     business inquiry, press, PR
   - health: cancer, chemo, pregnant, medication, diagnosis, therapy, heal my
   - reality/bot: is this real, is this satire, is this a bot, AI, fake
2. OpenAI moderation: any self-harm category, sexual/minors,
   harassment/threatening, or violence above threshold forces the matching
   protective class.
3. Claude classification: Haiku 4.5, structured output (JSON schema), one
   comment per request, with caption, hook_line, parent comment, and our
   previous reply in the thread. Keep the existing precedence (protective
   beats playful; confidence under 0.8 goes to Rye; unsure between
   play_along and sincere_belief means sincere_belief). Add a rule:
   questions about reality, satire, AI, bots, prices, bookings, health, or
   the performers' private lives are never `question`.
4. Reply draft only for eligible comments, in a separate call (Sonnet 5 or
   Opus 5 at low effort) with the voice pack and recent approved replies.
5. Output guard on every draft: currency or digits with $, http/www, @, #,
   "DM", "book", "price", cure/heal/doctor/medication/cancer/diagnos, the
   `kayfabe.md` flag triggers, similarity to recent replies, 25-word limit.
   Fail, regenerate once, then send to Rye.
6. For one-shot classification, call the Messages API directly with
   structured output instead of an Agent SDK run (the Agent SDK is a
   harness with tools and a loop; a single classification does not need
   it). Keep the CLAUDE.md budget rule in spirit: `max_tokens` on every call
   and a per-sweep dollar cap computed from `usage`, logged per run.

### 4.3 Minors
- No platform API exposes commenter age. YouTube gives `authorDisplayName`
  and `authorChannelId`; Instagram gives `from{id,username}`; TikTok gives a
  `unique_identifier`. Detection rests on content cues (stated age, school
  grade, parents) and is unreliable, so any cue counts.
- Handling: no reply, no like, nothing in character. Keep only a label and a
  hashed author id; purge raw text within 24 hours. Rye gets a count and a
  link so they can hide a comment that exposes personal details (school,
  location).
- COPPA: amended rule effective 2025-06-23, compliance by 2026-04-22;
  applies to child-directed services or actual knowledge of collecting
  personal information from under-13s. Do not profile commenters; delete
  data about anyone known to be under 13.

### 4.4 Distress
What the guidance says (#chatsafe/Orygen, Samaritans, AFSP)
- Do not ignore or minimize, even when it sounds like a joke. Respond with
  care. You are not a counselor; point to professional help and helplines.
- If someone is in immediate danger, contact emergency services and report
  it to the platform.
- Don't do it alone, and look after the person who responds.
- Samaritans advises against contacting strangers out of the blue and
  against amplifying the content.
- AFSP lists 988 (call or text) and Crisis Text Line (text 741741) for the
  US. Find A Helpline (ThroughLine) is free and covers 175+ countries.

Design
- Distress pushes to Telegram immediately (never batched), first in line,
  with a one-tap link to the comment.
- Rye, as a person, posts a short out-of-character reply. Plain template
  for them to edit: "Stepping out of the bit for a second. I'm sorry you're
  carrying this. In the US you can call or text 988 any time. Anywhere
  else, findahelpline.com lists free local lines."
- A plan, a method, or a time: report in the app (all three platforms have
  self-harm reporting that triggers their own outreach). Hide only content
  with method details. Don't delete supportive threads.
- Pause all automated replies on that post for 48 hours so no joke lands
  next to it.
- Keep minimal data and delete raw text after it is resolved.

### 4.5 Claude costs (platform.claude.com pricing page, read 2026-09-28)

| Model | Input | Output | Cache hit | 5-min cache write | Batch in/out | Min cacheable prefix |
|---|---|---|---|---|---|---|
| Haiku 4.5 | $1 | $5 | $0.10 | $1.25 | $0.50 / $2.50 | 4,096 tokens |
| Sonnet 5 (Sonnet 5.5 same price) | $2 | $10 | $0.20 | $2.50 | $1 / $5 | 1,024 tokens |
| Opus 5 | $5 | $25 | $0.50 | $6.25 | $2.50 / $12.50 | 512 tokens |

(per million tokens; minimum prefix sizes from the claude-api skill notes.
Batch and caching discounts stack.)

- Classification, per comment: Haiku 4.5 with a 5,000-token cached rubric
  ($0.0005), 250 fresh tokens ($0.00025), 60 output tokens ($0.0003) =
  about $0.00105, so about $1.05 per 1,000 comments; about $0.53 on the
  Batch API. Plus about one cache write per sweep (about $0.006).
  - 100 comments/day: about $3/month. 300/day: about $9.50. 1,000/day:
    about $32 (about $16 on batch).
  - The rubric must be at least 4,096 tokens or Haiku 4.5 will not cache it.
    A larger few-shot set gets there and improves accuracy anyway.
  - Batch results can take a while; only batch after the free tripwires have
    run synchronously, so distress never waits.
- Reply drafts, per reply: Sonnet 5 with a 6,000-token cached voice pack
  ($0.0012), 300 fresh tokens ($0.0006), 60 output tokens ($0.0006) = about
  $0.0024. 40 replies/day is about $2.90/month. Opus 5 is about 2.4x. Thinking
  tokens, if on, bill as output; keep effort low.

---

## 5. Voice and metrics

### 5.1 Replies that feel human and on brand
What the tools do
- YouTube reply suggestions learn from the creator's own recent replies and
  the creator edits before posting.
- Sprout Social's AI Assist learns from approved responses (secondary).
- Vendors stress variety over templates, human escalation, and sorting by
  type (secondary: Replient, Respondology).

Apply here
- Few-shot from the approved log: feed the last 20 to 30 Rye-approved
  replies with their original comments. Rye's edits are the training
  signal; store the before and after.
- `voice.md` stays the style law. Don't paste canon wholesale.
- Under 25 words (voice.md), varied between about 4 and 20. One idea.
- Echo one concrete detail from the comment so it can't read as a template.
  Never the same opening word twice in a row. Track overused phrases weekly
  ("old soul", lifetime counts) and cap them.
- Answer a minority of play_along comments (for example 20 to 40 percent).
  Favor early comments on a new post, liked comments, first-time commenters,
  and genuinely good bits. Skip emoji-only comments.
- Human cadence: waking hours, spread out, never a burst.

### 5.2 When not to reply
- Any protective class; hostile unless clearly playful and Rye picks it;
  spam; anything with a link; comments older than 48 hours; replies deep in
  threads; any thread or post with a distress comment; a commenter already
  answered today; languages the voice pack doesn't cover; a post with a
  spike of hostile or "is this real" comments (pause that post).

### 5.3 Metrics that show replies help
- Evidence: Buffer (November 2025, 2M+ posts): posts where the account
  replied saw +42% engagement on Threads, +30% LinkedIn, +21% Instagram,
  +9% Facebook, +8% X. Instagram deep dive (January 2026, 700,000+ posts,
  about 68,000 accounts, fixed-effects model): about +21%, with about 63% of
  profiles positive. Buffer says this is correlation, not causation. No
  comparable public numbers for TikTok or YouTube.
- Measure it ourselves with a holdout: leave a random 20% of eligible
  comments unanswered (hash of commenter id) and compare.
- Weekly numbers for Station 8: eligible reply rate; median time to first
  reply; reply-back rate (share of our replies that get a response);
  average thread depth on replied threads; likes on our replies; returning
  commenters at 7 and 30 days; comments per 1,000 views, replied vs.
  holdout; follows per 1,000 views, replied vs. holdout; Rye's
  approve-without-edit rate and edit distance; protective-class misses (must
  be zero); "is this a bot" mentions; replies hidden or removed by the
  platform.

---

## 6. Recommended design

### Phase 1 (v3.0): Rye approves every reply
- Sweep cadence: posts under 72 hours old every 30 to 60 minutes (most
  comments arrive early, and distress should not wait six hours); posts 3
  to 30 days old every 6 hours; older posts daily. Upload-Post per post for
  TikTok and Instagram; YouTube direct with `allThreadsRelatedToChannelId`
  plus the `heldForReview` and `likelySpam` lists.
- Pipeline: fetch, dedupe on (platform, comment_id), tripwires, moderation,
  Claude classification, drafts for play_along and question, output guard,
  Telegram.
- Telegram: protective classes push immediately (distress first). Drafts
  arrive as a digest per sweep with Post / Edit / Skip on each item.
  Out-of-character suggestions come with Post and Copy buttons. Every post
  through the API is a Rye tap.
- Log to `replies`: class, confidence, tripwire hits, moderation scores,
  draft, final text, edit distance, approver, timestamps. Purge raw comment
  text at 30 days for all platforms (the YouTube rule, applied everywhere).
- Turn on native filters: YouTube "hold potentially inappropriate comments
  for review"; the equivalent Instagram and TikTok comment filters (not
  re-verified here).
- Add the bio disclosure line now.

### Gate to Phase 2 (all must hold)
- At least four weeks and 300 labeled comments.
- Zero protective-class misses on the labeled set (no distress, minor,
  sincere_belief, or money_intent ever labeled play_along or question).
- Rye approves at least 80% of drafts unedited for two straight weeks.
- Zero output-guard escapes.
- Rye signs a short written consent listing the classes, caps, and kill
  switch (YouTube III.I.2).

### Phase 2 (v3.1): automated safe classes
- Auto-post only play_along and question at confidence 0.9 or higher, no
  tripwire or moderation hits, comment under 48 hours, top-level, commenter
  not answered today; pacing as in 3.1; each automated reply carries the
  disclosure tag.
- Everything else stays Phase 1.
- Daily digest to Rye with a random 10% audit sample; `/pause` globally and
  per platform.
- Auto-pause on: any platform error or spam flag, a reply missing or hidden
  on re-read, two "are you a bot / is this real" comments on one post within
  an hour, a distress comment on the post, a hostile spike.
- Keep the 20% holdout running.

---

## 7. Conflicts with current docs (Rye to resolve)
- `voice.md` rule 6 says answer "Is this real?" sideways ("Is anything,
  until it is."). Fine on camera and in human-approved replies. In automated
  replies it collides with kayfabe (never deceive a sincere believer) and
  with bot-disclosure law. Route reality and bot questions to Rye.
- `voice.md` rule 3 prefers specific prices ("$400 per aura"). Ban prices in
  automated replies; keep them for on-camera and human-approved text.
- `voice.md` "Do not reference the show being a show" vs. a disclosure tag
  on automated replies. The tag can be in-world but must say bot or
  automated.
- `PLAN.md` Station 7 caps auto-replies at 40 per 6-hour sweep (up to 160 a
  day). Suggest 10 per platform per hour and 40 per platform per day, with
  more frequent sweeps for new posts.
- `PLAN.md` Station 7 names "Upload-Post (or Ayrshare if we switch)".
  Ayrshare's comments API starts at $149/mo; drop it as the fallback in
  favor of Zernio plus direct YouTube.

## 8. Open questions for Rye
1. Is Divine Union Studio a company with its own domain and site? That is
   the only way to a direct TikTok API for Business account. Otherwise stay
   on a vendor.
2. Upload-Post annual ($16/mo) or monthly ($24/mo)?
3. Wording for the bio line and the automated-reply tag.
4. In Phase 2, should money_intent get one fixed, pre-approved
   out-of-character reply ("This is a comedy show. Nothing here is for
   sale except...") posted automatically? It de-escalates rather than sells,
   but it is still a bot talking about money. Default: no.
5. Where is the audience? That decides which helplines the distress
   template names.

---

## 9. Sources

YouTube and Google
- https://developers.google.com/youtube/v3/docs/commentThreads/list
- https://developers.google.com/youtube/v3/docs/comments/insert
- https://developers.google.com/youtube/v3/docs/comments
- https://developers.google.com/youtube/v3/docs/comments/setModerationStatus
- https://developers.google.com/youtube/v3/determine_quota_cost
- https://developers.google.com/youtube/v3/revision_history
- https://developers.google.com/youtube/v3/guides/implementation/comments
- https://developers.google.com/youtube/v3/guides/push_notifications
- https://developers.google.com/youtube/terms/developer-policies
- https://support.google.com/youtube/answer/2801973
- https://support.google.com/youtube/answer/10357396
- https://support.google.com/cloud/answer/7454865
- https://developers.google.com/identity/protocols/oauth2
- https://dev.to/ko-hi/googles-oauth-testing-mode-expires-refresh-tokens-in-7-days-publish-the-consent-screen-before-24hm
- https://github.com/ThioJoe/YT-Spammer-Purge/wiki/Understanding-YouTube-API-Quota-Limits
- https://zernio.com/blog/youtube-comments-api

Instagram and Meta
- https://developers.facebook.com/docs/instagram-platform/overview
- https://developers.facebook.com/docs/instagram-platform/comment-moderation
- https://developers.facebook.com/docs/instagram-platform/webhooks
- https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-comment/replies
- https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-media/comments
- https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-comment
- https://developers.facebook.com/docs/graph-api/overview/rate-limiting
- https://developers.facebook.com/docs/instagram-platform/private-replies
- https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api
- https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/get-started
- https://developers.facebook.com/docs/instagram-platform/reference/access_token
- https://developers.facebook.com/docs/instagram-platform/reference/refresh_access_token
- https://developers.facebook.com/docs/messenger-platform/policy/policy-overview
- https://developers.facebook.com/devpolicy/
- https://developers.facebook.com/terms/dfc_platform_terms/
- https://transparency.meta.com/policies/community-standards/spam/
- https://feedguardians.com/blog/instagram-comment-limit-per-day
- https://napoleoncat.com/blog/instagram-creator-vs-business-account/
- https://www.chatwoot.com/hc/user-guide/articles/1745225158-what-is-human-agent-tag-in-instagram-messenger-channel

TikTok
- https://business-api.tiktok.com/portal/docs/organic-api/v1.3
- https://business-api.tiktok.com/portal/docs/accounts-api/v1.3
- https://business-api.tiktok.com/portal/docs/accounts-api-overview/v1.3
- https://business-api.tiktok.com/portal/docs?id=1776065099288577 (Manage comments on owned TikTok videos)
- https://business-api.tiktok.com/portal/docs/reply-to-an-existing-comment-on-an-owned-video/v1.3
- https://business-api.tiktok.com/portal/docs/accounts-api-guide-api-reference/v1.3
- https://business-api.tiktok.com/portal/docs/accounts-api-rate-limits/v1.3
- https://business-api.tiktok.com/portal/docs/rate-limits/v1.3
- https://business-api.tiktok.com/portal/docs/register-as-a-developer/v1.3
- https://business-api.tiktok.com/portal/docs/accounts-api-faqs/v1.3
- https://business-api.tiktok.com/portal/docs/business-messaging-api/v1.3
- https://business-api.tiktok.com/portal/docs?id=1832184236919810 (Manage direct messages)
- https://developers.tiktok.com/doc/overview
- https://developers.tiktok.com/doc/about-research-api
- https://github.com/OpenTermsArchive/contrib-versions/blob/main/TikTok/Community%20Guidelines.md
- https://github.com/diwenne/openreply/pull/75
- https://fixmation.dev/blog/one-inbox-for-social-comments
- https://www.soundstripe.com/blogs/tiktok-music-library-explained
- https://piunikaweb.com/2026/05/15/tiktok-users-unable-switch-personal/

Unified tools
- https://docs.upload-post.com/api/comments/
- https://docs.upload-post.com/api/reference/
- https://www.upload-post.com/#pricing
- https://www.upload-post.com/llms-full.txt
- https://zernio.com/pricing
- https://docs.zernio.com/platforms
- https://docs.zernio.com/platforms/tiktok
- https://zernio.com/blog/september-11-2026-product-updates
- https://www.ayrshare.com/docs/apis/comments/overview
- https://www.ayrshare.com/pricing/
- https://support.buffer.com/article/977-how-comments-work-across-each-social-network-in-buffer-community
- https://developers.buffer.com/roadmap.html
- https://developers.buffer.com/changelog.html
- https://github.com/gitroomhq/postiz-app
- https://github.com/gitroomhq/postiz-app/issues/1944
- https://roadmap.mixpost.app/projects/mixpost-pro/items/382-unified-dmcomments-inbox

Law and policy
- https://artificialintelligenceact.eu/article/50/
- https://artificialintelligenceact.eu/article/2/
- https://artificialintelligenceact.eu/transparency-rules-article-50/
- https://digital-strategy.ec.europa.eu/en/library/guidelines-transparency-obligations-providers-and-deployers-ai-systems
- https://digital-strategy.ec.europa.eu/en/policies/guidelines-ai-transparency-obligations
- https://www.mccannfitzgerald.com/knowledge/data-privacy-and-cyber-risk/ai-transparency-european-commissions-guidelines-on-article-50-part-1-provider-obligations
- https://www.stibbe.com/publications-and-insights/the-ai-acts-transparency-obligations-rules-scope-and-timeline
- https://www.legalithm.com/en/blog/article-50-final-guidelines-what-changes-before-2-august
- https://www.morganlewis.com/blogs/sourcingatmorganlewis/2026/08/eu-ai-acts-transparency-rules-what-went-into-effect-on-2-august
- https://www.cooley.com/news/insight/2026/2026-08-03-eu-ai-act-transparency-obligations-take-effect-2-august-2026
- https://leginfo.legislature.ca.gov/faces/codes_displayText.xhtml?lawCode=BPC&division=7.&title=&part=3.&chapter=6.&article=
- https://wp.nyu.edu/compliance_enforcement/2026/02/04/ai-disclosure-laws-on-commercial-chatbot-interactions-are-on-the-rise-key-takeaways-for-companies/
- https://fpf.org/blog/the-chatbot-moment-mapping-the-emerging-2026-u-s-chatbot-legislative-landscape/
- https://www.ftc.gov/consumer-alerts/2023/05/luring-test-ai-and-engineering-consumer-trust
- https://www.ftc.gov/news-events/news/press-releases/2024/08/federal-trade-commission-announces-final-rule-banning-fake-reviews-testimonials
- https://www.ftc.gov/reports/6b-orders-file-special-report-regarding-advertising-safety-data-handling-practices-companies
- https://www.federalregister.gov/documents/2025/04/22/2025-05904/childrens-online-privacy-protection-rule
- https://www.nysenate.gov/legislation/laws/PEN/165.35

Classifiers and costs
- https://developers.openai.com/api/docs/guides/moderation
- https://www.perspectiveapi.com/
- https://github.com/unitaryai/detoxify
- https://huggingface.co/meta-llama/Llama-Guard-4-12B
- https://huggingface.co/google/shieldgemma-2b
- https://openai.com/index/introducing-gpt-oss-safeguard/
- https://qwenlm.github.io/blog/qwen3guard/
- https://platform.claude.com/docs/en/about-claude/pricing.md

Crisis handling
- https://orygen.org.au/chatsafe/responding
- https://www.samaritans.org/about-samaritans/research-policy/internet-suicide/internet-safety-practitioners/responding-online-activity/
- https://storytelling.afsp.org/for-social-media-creators
- https://findahelpline.com/
- https://support.google.com/youtube/answer/10726080

Voice and metrics
- https://buffer.com/resources/instagram-comments-engagement/
- https://www.socialmediatoday.com/news/report-looks-at-post-replies-and-how-they-impact-engagement-rates/805370/
- https://sproutsocial.com/insights/social-media-ai-tools/
- https://replient.ai/en/comparison/social-media-comment-tools
