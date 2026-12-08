# Social plan research: what each platform rewards now, and what that means per lane

*Research, 2026-11-17. Track: the evidence behind
`docs/plans/2026-11-17-social-media-plan.md`. It builds on, and does not
repeat:*
- *`distribution.md` (same folder): platform specs, API fields, account
  architecture, publishing stack, analytics fields;*
- *`docs/research/2026-11-08/story-and-platforms.md`: retention craft, hooks,
  loops, AI-label rules, made-for-kids rules, IP;*
- *`docs/research/2026-09-28-social-pipeline.md` and `2026-09-28/community.md`:
  posting phases, comment automation and the disclosure law;*
- *`docs/research/2026-10-15/editing.md`: calm, deadpan editing evidence.*

**How to read the sourcing.** Every fact has a URL and a date: the
publication date when the page shows one, otherwise "read 2026-11-17".
Tags:
- **[primary]** the platform's own page or a peer-reviewed paper;
- **[secondary]** trade press reporting a platform statement;
- **[vendor]** a tool vendor's own data, usually with no published method;
- **[heuristic]** practitioner advice, not a platform rule;
- **[UNCONFIRMED]** I could not check it against a primary source this session.

Most "algorithm" writing in 2026 is vendor SEO content. Where a vendor and a
platform disagree, the platform wins; where only vendors speak, the number is
treated as a direction, never a target.

---

## 0. The short version

1. **Originality is now enforced on every platform we care about, at the
   account level.** Meta (Facebook, March 13 2026; Instagram photos and
   carousels, April 30 2026), YouTube (inauthentic content, July 2025, with a
   reported July 2026 clarification) and TikTok (For You eligibility) all
   demote reposted or lightly edited material, and repeat offenders lose
   recommendations for the whole account. Our own footage is original by
   definition. The risk for us is a different one: **near-identical cuts of
   our own material** on the same account, and templated series. Those are
   what the dedupe rules in the plan prevent.
2. **Each platform measures a different kind of "yes".** TikTok: did they
   keep watching. YouTube Shorts: did they choose to view rather than swipe.
   YouTube long-form: did they click and stay, and were they satisfied.
   Instagram: did they watch, like and **send** it. LinkedIn: did they **dwell**
   and comment with substance, from the right professional audience. The
   Studio should build each platform's version to win that platform's
   question, not reuse one cut.
3. **Frequency helps, with diminishing returns.** Buffer's data: TikTok 2 to 5
   posts a week beats 1 a week by about 17% views per post (11.4M posts);
   Instagram 3 to 5 posts a week more than doubles follower growth versus 1 to
   2 (2.1M posts); LinkedIn itself says 2 to 5 posts a week with 2 videos is a
   "strong starting point" (May 2026). YouTube: Shorts help long-form at a
   modest share (25 to 40% of uploads, AIR, 18,000 channels) and hurt it when
   they dominate.
4. **AI labels cost some engagement, mostly on emotional content, and
   detailed labels cost less.** A forthcoming *Journal of Consumer Research*
   paper (about a million TikTok posts) finds viewers read an AI label as
   "less effort", and the penalty shrinks when the label shows the creator's
   effort. A 2026 *Electronic Markets* experiment finds the largest drop on
   emotional content and fully generated content. The SEEDS priestess series
   is exactly that combination, so its disclosure should name the human craft
   ("animated with AI tools from Rye's original story"), and real footage of
   Rye and the land should anchor the channel.
5. **Satire gets screenshotted out of context.** Fact-checkers in 2026 still
   debunk posts from satire accounts whose only tell was buried in a bio.
   Divine Union's protection is the bio tell plus "satire" or "comedy" in
   every description and caption context the platforms read, and a format
   that never touches news, real people or real health claims.
6. **LinkedIn rewards people, not pages.** Every 2026 dataset found has
   personal profiles out-reaching company pages (from about 1.5x engagement
   rate in Metricool's data up to about 6.7x impressions in Ordinal's). Regen
   Civics on LinkedIn should run through Rye's personal profile first, with
   the Page as the credibility anchor.

---

## 1. Platform by platform

### 1.1 TikTok

**What the algorithm rewards now**
- Watch time and completion lead, with the first seconds weighted most;
  replays count. Every 2026 guide agrees; none is a TikTok weighting table
  ([Hootsuite, TikTok algorithm 2026](https://blog.hootsuite.com/tiktok-algorithm/), read 2026-11-17) **[secondary]**.
- **Originality.** TikTok's guidelines bar unoriginal and reposted
  material, and can exclude content from the For You feed without removing it.
  The creator sees the reason in post analytics when analytics are on, and can
  appeal ([guidelines mirror, ConductAtlas](https://conductatlas.com/platform/tiktok/tiktok-community-guidelines/for-you-feed-eligibility-exclusion/), read 2026-11-17) **[secondary mirror of primary]**.
  A claimed April 2026 "originality score" update has no TikTok source; the
  page reporting it also says TikTok never confirmed a date
  ([TT Calculator](https://ttcalculator.net/blog/tiktok-algorithm-update-april-2026/), read 2026-11-17) **[UNCONFIRMED]**.
- **Search.** TikTok search reads captions, spoken words (via the
  transcript) and on-screen text; vendors advise putting the main keyword in
  the caption and in on-screen text in the first two seconds
  ([Metricool TikTok SEO 2026](https://metricool.com/tiktok-seo/), read 2026-11-17) **[vendor, heuristic]**.
  One vendor claims only in-app text is read by OCR **[UNCONFIRMED]**; we burn
  text in, so keep the same keyword in the caption, where it is certainly read.
- **Viewer AI controls.** Viewers can turn AI-generated content up or down in
  Manage Topics (TechCrunch, 2025-11-18, cited in the Nov 8 research).

**Native formats and lengths**
- Video 9:16, up to 10 minutes through the API (specs: `distribution.md` 2).
- Length studies disagree; the Nov 8 research settled on cuts at 30 to 45 s
  for reach and 61 to 90 s for story and monetization.
- **Creator Rewards** pays on original videos over one minute, for accounts
  with 10,000 followers and 100,000 views in 30 days, 18+, in eligible
  countries; one guide cites US terms updated 2026-07-20
  ([Toptal](https://www.toptal.com/creator/post/how-to-join-the-tiktok-creator-rewards-program), read 2026-11-17) **[secondary; recheck in TikTok Studio]**.
- **Photo carousels.** The large 2026 datasets favor video: Buffer finds a
  median engagement of 3.39% for TikTok video against 1.92% for photos and
  carousels ([Buffer, 2026-03-19](https://buffer.com/resources/data-best-content-format-social-media/)) **[vendor, large n]**;
  Metricool reports carousel posting up about 140% year over year in early
  2026 while their interactions fell 62%
  ([Net Influencer summary](https://www.netinfluencer.com/tiktok-content-volume-up-nearly-80-percent-in-early-2026-as-per-post-performance-declined-report-finds/), read 2026-11-17) **[vendor]**.
  Smaller studies favor carousels for small accounts in education and food
  ([TT Calculator](https://ttcalculator.net/learn/tiktok-photo-carousel-engagement/), read 2026-11-17) **[vendor, weak method]**.
  Verdict: video first; carousels only for SEEDS how-to and Civics explainers,
  as a test.

**Hook and caption norms**
- The first frame is the story; on-screen text matches the spoken hook for
  sound-off viewers (Nov 8 research, 2.2).
- Captions: one to two lines, keyword-bearing, 3 to 5 hashtags
  (`distribution.md` 3.2) **[heuristic]**. Divine Union: 3 hashtags max, one is
  `#satire` when a price is mentioned (`docs/lanes/divine-union/voice.md`).
- Original audio beats trending sounds for shares and saves on brand
  accounts (arXiv 2606.16053, in `editing.md` 2) **[primary, one study]**.

**Cadence that grows small accounts**
- Buffer, 11.4M posts from 150,000+ accounts: versus 1 post a week, 2 to 5 a
  week gives about 17% more views per post, 6 to 10 gives about 29%, 11+ about
  34%. Median views stay flat near 500; more posts raise the odds of a
  breakout, not the typical post
  ([Buffer](https://buffer.com/resources/how-often-should-you-post-on-tiktok/), study Oct 2025, read 2026-11-17;
  [Search Engine Journal](https://www.searchenginejournal.com/study-shows-2-5-weekly-tiktoks-deliver-biggest-view-increase/558641/), read 2026-11-17) **[vendor, large n]**.

**What does NOT transfer to TikTok**
- A YouTube 16:9 clip letterboxed into 9:16, a slow intro, a channel logo
  first, and Instagram-style long captions.
- Visible watermarks from other platforms. Vendors say to export clean and
  strip third-party logos ([guide summary](https://www.darkroomagency.com/observatory/what-brands-need-to-know-about-tiktok-new-rules-2026), read 2026-11-17) **[UNCONFIRMED against TikTok]**.
  We upload clean masters anyway (September research).

**How AI-labeled content performs**
- About 7 to 8% fewer likes for posts carrying an AI disclosure, across about a
  million TikTok posts, driven by viewers perceiving less effort; the effect
  largely vanished when the tool was seen as needing skill (Carney, Riveros
  and Tully, *Journal of Consumer Research*, forthcoming; summarized in
  [SSIR, Fall 2026](https://ssir.org/articles/entry/ai-disclosures-social-media-disengagement)) **[primary paper via secondary summary; the 7 to 8% figure is from secondary summaries, e.g. [Sherlock Comms](https://sherlockcomms.com/?p=78985), read 2026-11-17]**.
- A TU Delft analysis of 12,315 short videos found labeled TikToks had a
  *higher* median view count ([TU Delft repository](https://repository.tudelft.nl/record/uuid:1e377ebb-838d-47e2-9a7d-2ad363d20b9d), read 2026-11-17) **[primary, observational; confounded by topic]**.
- Net: a modest penalty, not a ban. Label honestly, and show the effort.

### 1.2 YouTube long-form

**What the algorithm rewards now**
- Click-through and view duration remain the core of long-form discovery;
  YouTube adds satisfaction signals from 1-to-5-star viewer surveys, trained
  into a model that predicts satisfaction for everyone
  ([OutlierKit summary of YouTube's statements](https://outlierkit.com/resources/youtube-viewer-satisfaction-algorithm-2026/), read 2026-11-17) **[secondary]**.
  YouTube has said Shorts and long-form are separated in watch history for
  recommendations (Creator Insider via SEJ, in the same summary) **[secondary]**.
- Test & Compare picks the winning title or thumbnail by **watch-time share**,
  not CTR (`distribution.md` 3.1) **[primary]**. That is the clearest statement
  of what YouTube values.
- Long-form views rose 76% year over year in Metricool's 2026 study (799,718
  videos, 71,177 accounts) while watch time rose only 11%; viewers leave
  sooner ([Tubefilter, 2026-08-03](https://www.tubefilter.com/2026/08/03/youtube-shorts-long-form-study-metricool/)) **[vendor, large n]**.
  Implication: re-hooks every 60 to 120 s matter more, not less.
- **Inauthentic content** (YPP): mass-produced, templated, same-outcome
  series, and AI personas giving advice are ineligible; enforcement is
  channel-wide ([YouTube Help 1311392](https://support.google.com/youtube/answer/1311392), read 2026-11-08, in the Nov 8 research) **[primary]**.
  Several trade sources report a July 16 2026 clarification into three
  categories (generic/templated, unsatisfying, AI personas giving advice)
  ([AIR timeline](https://air.io/en/monetization/youtube-monetization-policy-changes-2026-a-complete-dated-timeline), [Metricool](https://metricool.com/youtube-ai-content-rules-monetization/), read 2026-11-17) **[secondary; YouTube's own wording UNCONFIRMED]**.

**Native formats and lengths**
- 16:9, chapters (needs Advanced Features), Test & Compare, end screens,
  localized titles, auto-dubbing (`distribution.md` 2 and 3).
- 8 to 20 minute story structure with a re-hook every 60 to 120 s
  (Nov 8 research 3.2) **[heuristic]**.

**Hook and title norms**
- Search lanes (SEEDS, Regen Civics): search phrase in the first ~50
  characters of the title and the first two description lines **[heuristic]**.
- Divine Union titles imitate sincere guru titles; the joke is fidelity
  (`voice.md`).
- The cold open delivers on the title and thumbnail promise in the first 30 s
  (Nov 8 research 3.2) **[heuristic]**.

**Cadence**
- Metricool's 2026 study: "2-4 videos per week is the sweet spot for maximum
  long-form video views" (Tubefilter, 2026-08-03) **[vendor]**. For a
  one-person studio that is a ceiling, not a target; consistency matters more.
- vidIQ (July 2026): among channels' first 10 videos, 57.8% of long-form
  uploads reached 1,000 views and 30.8% reached 10,000, against 86.5% and 48.0%
  for Shorts ([vidIQ research](https://vidiq.com/research/youtube-first-10-videos-study/), read 2026-11-17) **[vendor, observational]**.

**What does NOT transfer**
- A stitched compilation of our own Shorts as a "long-form". It reads as
  templated, and it fails the satisfaction test.
- TikTok pacing (a cut every 2 s) across 10 minutes.

**AI labels**
- YouTube says a label alone doesn't change recommendations or monetization
  eligibility (YouTube Blog, 2026-05-27, in the Nov 8 research) **[primary]**.
  The viewer-side penalty above still applies.

### 1.3 YouTube Shorts

**What the algorithm rewards now**
- YouTube Studio reports "Shown in feed" and "How many chose to view" (viewed
  versus swiped away). YouTube has not said this is *the* ranking signal, but
  it is the decision the feed asks of every viewer; YouTube publishes no
  benchmarks ([OutlierKit](https://outlierkit.com/resources/youtube-shorts-algorithm/), read 2026-11-17) **[secondary describing primary]**.
- Shorts are ranked with personalization, performance and satisfaction
  signals ([vidIQ](https://vidiq.com/blog/post/youtube-shorts-algorithm/), read 2026-11-17) **[secondary]**.

**Shorts and long-form together**
- AIR Media-Tech, 18,000 channels (March 2025 to March 2026): a mix of 25 to
  40% Shorts correlated with more subscribers in education (+37%), business
  (+39%) and food (+31% at smaller sizes); above about 55% Shorts, long-form
  performance dropped; channels that pivoted hard mid-year did worst. It
  recommends setting every Short's related-video link to its long-form source
  ([AIR, updated 2026-05-28](https://air.io/en/audience-growth/do-youtube-shorts-help-your-long-form-videos-grow-data-from-18000-channels)) **[vendor, correlational]**.
- Metricool's press release for the same 2026 study reports channels posting
  about 5 Shorts a month averaged 8,789 views per long-form video against 4,364
  with none, and that 35+ Shorts a month erased the gain
  ([Metricool press release, 2026-07-27](https://metricool.com/press-release-youtube-study-2026/)) **[vendor; figures from the search summary, not re-read on the page: UNCONFIRMED]**.
- The related-video link: a clickable link under the channel handle to a
  public or unlisted video, Short or live from the same channel; needs
  Advanced Features ([YouTube Help 14075157](https://support.google.com/youtube/answer/14075157), read 2026-11-17) **[primary]**.

**Formats, hooks, cadence**
- Up to 3 minutes; the Nov 8 research's sweet spot was 20 to 60 s for
  discovery. Adobe's creator survey: 49% think Shorts under 30 s drive more
  click-through to long-form ([Adobe Express](https://www.adobe.com/express/learn/blog/youtube-shorts-length-study), read 2026-11-17) **[survey of opinion]**.
- The title is the hook (no TikTok-style caption read); 3 hashtags show above
  the title (`distribution.md` 2).
- Cadence: for SEEDS and Regen Civics, Shorts at 25 to 40% of uploads (AIR);
  Divine Union is short-native and can run higher.

**What does NOT transfer**
- A TikTok cut with TikTok's on-screen text and a "link in bio" ending. Shorts
  can link the long-form directly, so the ending should point there.

### 1.4 Instagram Reels

**What the algorithm rewards now**
- Watch time, likes per reach and **sends per reach** are the top signals
  Mosseri named (January 2025, via [Buffer](https://buffer.com/resources/instagram-algorithms/), in the Nov 8 research) **[secondary]**.
- **Originality, enforced.** On 2026-04-30 Instagram extended its "no
  recommendations" penalty for aggregator accounts from Reels to photos and
  carousels; reuploads count as original only if "significantly changed",
  with humor, commentary or new perspective through text, edits and voiceover;
  speed changes or crediting the source don't qualify
  ([Tubefilter, 2026-04-30](https://tubefilter.com/2026/04/30/instagram-removes-algorithm-recommendations-repost-content-aggregator); [PetaPixel, 2026-04-30](https://petapixel.com/2026/04/30/new-instagram-policies-target-reposted-content/)) **[secondary reporting Instagram's post]**.
  Instagram is reportedly testing notices when a watermark limits a Reel's
  reach (TechCrunch, via [Planoly](https://planoly.com/blog/instagram-updates-its-original-content-policy), read 2026-11-17) **[secondary]**.
- **Trial Reels** show a Reel to non-followers first; available to public
  creator accounts; Instagram said in June 2025 that creators using them saw
  an 80% rise in non-follower Reels reach; Trial Reels can now be scheduled
  ([Social Samosa](https://www.socialsamosa.com/news-2/instagram-introduces-wider-access-trial-reels-9493132), [WeRSM](https://wersm.com/?p=117379), read 2026-11-17) **[secondary]**.
  The API exposes `trial_params` (`distribution.md` 2) **[primary]**.

**Formats and lengths**
- Reels over 3 minutes are not recommended to non-followers (Instagram
  creators FAQ, September research) **[primary]**. Longer Reels (15 to 20
  minutes) are reported but unevenly rolled out
  ([inro](https://www.inro.social/blog/instagram-reels-can-now-be-20-minutes-long-new-time-limit-explained-2025), read 2026-11-17) **[UNCONFIRMED]**.
- 5 hashtags per post since December 2025; Mosseri quoted as "We're now
  limiting hashtags to a maximum of five per post"
  ([Business Today, 2025-12-19](https://www.businesstoday.in/technology/news/story/no-more-hashtag-stuffing-instagram-limits-hashtag-usage-to-just-5-per-reel-and-post-507444-2025-12-19); [Social Media Today](https://www.socialmediatoday.com/news/instagram-implements-new-limits-on-hashtag-use/808309/), Dec 2025) **[secondary, several outlets]**.
- Profile grid crops covers to 3:4 (`distribution.md` 3.5).

**Hook, caption, ending**
- A send-worthy ending: a line or image the viewer forwards to one person
  ("this is you"), or a loop for pieces under 25 s (Nov 8 research 2.4).
- Captions 2 to 4 lines; the first line works without "more".

**Cadence**
- Buffer, 2.1M posts from 102,000 accounts: 3 to 5 posts a week more than
  doubles follower growth versus 1 to 2, with diminishing returns above 5;
  correlational ([Buffer](https://buffer.com/resources/how-often-to-post-on-instagram/), read 2026-11-17) **[vendor, large n]**.

**What does NOT transfer**
- TikTok exports with the watermark; TikTok-native text styles and sounds;
  hashtag blocks of 15 to 30 (capped at 5 now).

**AI labels**
- Profiles that feature an AI-generated person without the "AI-generated
  profile" label may lose recommendation eligibility; labeling proactively
  carries no reach penalty (Instagram Creators blog, 2026-08-31, in the Nov 8
  research) **[primary]**.
- Copenhagen Business School experiments (about 700 participants): an
  "AI-generated" label cut emotional engagement by about 46 points and an
  "AI-enhanced" label by about 24 on emotional posts; rational posts lost about
  27 and 13; revealing AI help after viewing softened the AI-enhanced penalty,
  not the fully generated one ([CBS, about 2026-08-03](https://www.cbs.dk/en/articles/ai-labels-reduce-social-media-engagement)) **[primary, lab experiment]**.

### 1.5 Instagram feed and carousels

- Carousels win engagement, Reels win reach. Buffer (2026): median engagement
  per reach 6.9% for carousels, 4.4% single images, 3.3% Reels; Reels reach
  1.36x carousels and 2.25x single images
  ([Buffer, 2026-03-19](https://buffer.com/resources/data-best-content-format-social-media/)) **[vendor, large n]**.
- Socialinsider (by followers, Q3 2026): carousels 0.50%, Reels 0.48%, images
  0.35%; Instagram engagement fell about 24% in 2025
  ([Socialinsider 2026 Instagram benchmarks](https://www.socialinsider.io/social-media-benchmarks/instagram), read 2026-11-17) **[vendor]**.
- Up to 20 items per carousel; JPEG; 4:5 portrait (`distribution.md` 2).
  Creators can now caption each slide (Planoly, read 2026-11-17) **[secondary]**.
- Originality rules now cover photos and carousels too (1.4).
- Role for us: **saves and depth** (SEEDS how-to, Civics explainers, Divine
  Union "official documents"), not discovery.

### 1.6 Facebook Reels

**What the algorithm rewards now**
- Meta, 2026-03-13: original content is "filmed or produced directly by a
  creator or owner of a Profile or Page"; reaction-only, stitching, narrating
  without adding, re-uploading, and minor edits (borders, captions, speed) are
  unoriginal; unoriginal content is deprioritized in Feed and Reels, and
  repeat accounts can be made non-recommendable and demonetized; decisions can
  be appealed ([Meta, Rewarding Original Creators on Facebook](https://about.fb.com/news/2026/03/rewarding-original-creators-on-facebook/)) **[primary]**.
  This follows the July 2025 crackdown
  ([TechCrunch, 2025-07-14](https://techcrunch.com/2025/07/14/following-youtube-meta-announces-crackdown-on-unoriginal-facebook-content)) **[secondary]**.
- Meta's post does not address cross-posting your **own** content from
  another platform **[UNCONFIRMED either way]**. Meta's own Instagram to
  Facebook cross-posting is a first-party feature, so a lane's IG master
  re-captioned for its own Facebook Page is not "re-uploading posts your Page
  didn't help create". Avoid other platforms' watermarks.
- An October 2025 change aimed to learn interests faster, surface newer Reels,
  and show which Reels friends liked ([BetaNews, 2025-10-08](https://betanews.com/2025/10/08/meta-is-changing-facebooks-algorithms-to-improve-the-surfacing-of-reels/)) **[secondary]**.

**Formats**
- Reels 3 to 90 s through the API (`distribution.md` 2). Facebook engagement
  rates by format sit within about a point of each other (images 5.20%, video
  4.84%, text 4.76%; Buffer 2026) **[vendor]**.

**Audience fit (reasoning, not a source)**
- Facebook's homesteading, gardening and family audience skews older and
  community-minded (Groups). That fits SEEDS and Regen Civics. It is also the
  audience most likely to take a deadpan guru clip at face value, which is the
  case for keeping Divine Union off Facebook at launch.

### 1.7 LinkedIn video and documents

**What the algorithm rewards now**
- LinkedIn, 2026-03-12: the feed now ranks with LLMs and Generative
  Recommenders to match posts to members' topics and evolving interests; it is
  acting against comment automation, engagement pods and unauthorized tools,
  and reducing "comment to agree" prompts and recycled, low-substance posts,
  and videos that "don't match the text"
  ([LinkedIn Pressroom, Improving the Feed](https://news.linkedin.com/2026/ImprovingTheFeed)) **[primary]**.
  The engineering side (LLM retrieval plus a transformer that reads a member's
  interaction history as a sequence) is described in
  [PPC Land](https://ppc.land/linkedin-rebuilds-its-feed-from-scratch-with-llms-and-gpu-powered-ranking/) and the AAAI 2026 paper
  ([Large Scale Retrieval for the LinkedIn Feed](https://ojs.aaai.org/index.php/AAAI/article/view/41445)) **[primary paper; secondary summary]**.
- **Dwell time** ("depth": time on post, "see more" clicks, comment depth,
  saves, profile visits) is the common thread in practitioner write-ups
  ([meetedgar](https://meetedgar.com/blog/how-the-linkedin-algorithm-works-2026-guide), read 2026-11-17) **[heuristic]**.
- **External links** in the post body are widely reported to cut reach
  (figures around 60%) ([WrittenlyHub](https://www.writtenlyhub.com/news/linkedin-algorithm-llm-update), self-labeled AI-assisted, read 2026-11-17) **[UNCONFIRMED magnitude]**. Put links in the first comment (`distribution.md` 3.2).
- **"Low perplexity" AI text** is said to be demoted (same source) **[UNCONFIRMED]**.
  LinkedIn's own post targets recycled and low-substance posts; generic AI copy
  is both.
- Organic reach fell sharply in 2025: views down about 50%, engagement down
  about 25% (van der Blom, Algorithm Insights 2025, 1.8M posts, via
  [The State of Brand](https://thestateofbrand.com/news/linkedin-killing-video-reach), read 2026-11-17) **[secondary; original report not read]**.

**Personal profiles versus Pages**
- Metricool 2026: personal profiles 2.60% engagement versus 1.74% for company
  pages ([Metricool LinkedIn trends](https://metricool.com/linkedin-trends/), read 2026-11-17) **[vendor]**.
- Ordinal: company pages average 1,386 impressions per post against 9,265 for
  personal profiles ([Ordinal](https://www.tryordinal.com/blog/linkedin-content-strategy), read 2026-11-17) **[vendor]**.

**Formats**
- Buffer 2026 median engagement on LinkedIn: documents/carousels 21.77%,
  video 7.35%, images 6.52%, links 3.81%, text 3.18%
  ([Buffer, 2026-03-19](https://buffer.com/resources/data-best-content-format-social-media/)) **[vendor, large n]**.
  One 2026 writer argues carousels lost priority
  ([Socialync](https://www.socialync.io/blog/linkedin-algorithm-2026), read 2026-11-17) **[vendor, contrary]**.
  Verdict: documents are the best-evidenced LinkedIn format; test them.
- Video: LinkedIn says "the videos that perform best are grounded in real
  experience and a clear point of view"; the immersive vertical video feed is
  expanding beyond the US
  ([Social Media Today, 2026-05-25](https://www.socialmediatoday.com/news/linkedin-shares-video-creation-tips-based-on-platform-trends/821050/)) **[secondary quoting LinkedIn]**.
  Feed video: vendors split between 1:1 and 4:5 for the main feed and 9:16 for
  the video feed; captions burned in; 30 to 90 s
  ([Kapwing](https://www.kapwing.com/resources/how-to-post-videos-on-linkedin-in-2025-2/), [LinkedIn Preview](https://linkedinpreview.com/blog/linkedin-video-strategy-2026), read 2026-11-17) **[heuristic]**.

**Cadence**
- LinkedIn: 2 to 5 posts a week, two of them video, as a "strong starting
  point"; space similar topics apart (SMT, 2026-05-25) **[secondary quoting LinkedIn]**.

**What does NOT transfer**
- TikTok energy, trending audio, hashtag blocks, "link in bio", emoji
  bullets, engagement bait ("comment YES"), and a video whose text post says
  something different from the video (named by LinkedIn itself).

**AI labels**
- LinkedIn shows a Content Credentials icon on C2PA-tagged media
  (`distribution.md` 2) **[primary]**; I found no LinkedIn data on label
  performance **[gap]**.

---

## 2. Cross-platform evidence

### 2.1 Duplicate and near-duplicate content

| Platform | Rule | Penalty | Source |
|---|---|---|---|
| Facebook | Re-uploads, minor edits, stitching, narration without adding | Deprioritized; repeat accounts non-recommendable and demonetized | [Meta, 2026-03-13](https://about.fb.com/news/2026/03/rewarding-original-creators-on-facebook/) |
| Instagram | Reposts without significant change, now incl. photos and carousels | Account loses recommendations | [Tubefilter, 2026-04-30](https://tubefilter.com/2026/04/30/instagram-removes-algorithm-recommendations-repost-content-aggregator) |
| YouTube | Templated, mass-produced, same-outcome series | Channel-wide YPP loss | [Help 1311392](https://support.google.com/youtube/answer/1311392) |
| TikTok | Unoriginal or reposted content | Silent For You exclusion, appealable | [ConductAtlas mirror](https://conductatlas.com/platform/tiktok/tiktok-community-guidelines/for-you-feed-eligibility-exclusion/) |
| LinkedIn | Recycled, repetitive, low-substance posts; video not matching text | Reduced distribution | [LinkedIn, 2026-03-12](https://news.linkedin.com/2026/ImprovingTheFeed) |

None of these rules forbids posting your own video on several platforms. They
punish (a) other people's material and (b) volume without new value. For a
studio that can render 30 variants of one moment, (b) is the live risk.

### 2.2 Replies

- Buffer's 2026 report (about 2M posts from 220,000+ accounts, compared within
  each account): posts where the creator replied to comments saw higher
  engagement: Threads +42%, LinkedIn +30%, Instagram +21%, Facebook +9.5%,
  X +8%, Bluesky +5%; observational
  ([Net Influencer, 2026-03-10](https://www.netinfluencer.com/replying-to-comments-boosts-social-media-engagement-across-all-major-platforms-data-shows/)) **[vendor, large n]**.
  TikTok and YouTube weren't in that cut.
- Buffer also found weeks with no posts underperform the account's own
  baseline ([Buffer 2026 State of Social Media Engagement](https://buffer.com/resources/state-of-social-media-engagement-2026/), via secondary summary, read 2026-11-17) **[vendor]**.

### 2.3 AI labels: what to do with the evidence

- The penalty is a perceived-effort penalty, largest on emotional and fully
  generated content, smaller when the label explains how the creator used AI
  (SSIR on Carney et al.; CBS on Seeger, Wessel and Lehrer).
- Platform side: YouTube says labels don't change ranking; Instagram says
  proactive profile labels carry no reach penalty; TikTok lets viewers dial AI
  down (Nov 8 research).
- So: disclose every time it is required, write the disclosure as craft
  ("Animated with AI tools from Rye's original story and his land"), lead the
  channel with real human footage, and never present a generated person as
  real.

### 2.4 Satire and parody

- YouTube allows content that would otherwise violate misinformation rules
  when its purpose is to satirize, with context in the video, audio, title or
  description; decided case by case, and age limits can still apply
  ([Misinformation policies](https://support.google.com/youtube/answer/10834785); [EDSA](https://support.google.com/youtube/answer/6345162), read 2026-11-17) **[primary]**.
  Divine Union never makes a real health claim, so this is a backstop, not a plan.
- "Stolen satire": satirical posts screenshotted without context and passed
  off as real ([News Literacy Project via Philstar, 2024-10-14](https://philstar.com/world/2024/10/14/2392444/stolen-satire-feeds-us-election-misinformation)) **[secondary]**.
  A July 2026 fact-check debunked a viral post from a fictional politician
  whose satire tell was only in the bio ([Lead Stories, 2026-07](https://leadstories.com/hoax-alert/2026/07/fact-check-satirical-california-rep-jack-kimble-posted-this-is-the-america-they-want-to-take-away.html)) **[secondary]**.
  Snopes: posts get taken seriously when they lack clear disclaimers
  ([Snopes](https://www.snopes.com/articles/464404/media-literacy-satire-parody/), read 2026-11-17).
- TikTok parody and fan accounts are reportedly fine when it is clear they are
  not official; one report says TikTok's integrity policy wants fan status in
  the account *name*, not only the bio
  ([Democracy Reporting](https://wordpress.democracy-reporting.org/?p=925450), read 2026-11-17) **[secondary; TikTok's text UNCONFIRMED]**.
  Divine Union impersonates no real person, so the impersonation rule doesn't
  bite, but the "clear in the name or bio" norm supports putting the tell
  where viewers see it.
- Implication: the bio tell (`KAYFABE_BIO_TELL`, "a comedy ministry") is
  necessary but not sufficient against screenshots. Add "satire" in every
  description field the platforms index, keep the show's name visible on
  every hook card (a screenshot then carries it), and never make content that
  reads as news.

### 2.5 Kids content (SEEDS priestess series)

Nothing found this session changes the Nov 8 research (sections 5.1 to 5.3):
set the audience truthfully per video, keep generated children stylized and
based on no real child, position the series as family co-viewing "not made for
kids" only if it is honestly built for parents, and expect AI-for-kids rules
to tighten. One addition from this session's evidence: the AI-label penalty is
largest on emotional content, which is the priestess series' register; that
is another reason to bookend episodes with Rye's real land.

---

## 3. Open items (couldn't settle this session)

- TikTok's official For You eligibility text (the support page returned only
  a shell to the fetcher).
- Whether TikTok reads burned-in text as well as in-app text for search.
- Meta's position on cross-posting your own content with another platform's
  watermark (we avoid watermarks anyway).
- Instagram's real Reels length ceiling per account (check in the app).
- The July 16 2026 YouTube clarification's exact wording (read the YPP page in
  Studio; the Nov 8 research also flagged the new YPP terms due 2027-01-31).
- LinkedIn link penalty size, and any LinkedIn data on AI-label performance.
- The van der Blom 2025 report itself (only secondary summaries read).
- TikTok Creator Rewards terms (recheck in TikTok Studio when Divine Union
  nears 10,000 followers).

## Sources (read 2026-11-17 unless a date is given)

**Platforms (primary)**
- https://about.fb.com/news/2026/03/rewarding-original-creators-on-facebook/ (2026-03-13)
- https://news.linkedin.com/2026/ImprovingTheFeed (2026-03-12)
- https://ojs.aaai.org/index.php/AAAI/article/view/41445 (AAAI 2026)
- https://support.google.com/youtube/answer/14075157 (related video)
- https://support.google.com/youtube/answer/10834785 (misinformation)
- https://support.google.com/youtube/answer/6345162 (EDSA)
- https://support.google.com/youtube/answer/1311392 (YPP, read 2026-11-08)

**Research**
- https://ssir.org/articles/entry/ai-disclosures-social-media-disengagement (Fall 2026)
- https://www.cbs.dk/en/articles/ai-labels-reduce-social-media-engagement (about 2026-08-03)
- https://repository.tudelft.nl/record/uuid:1e377ebb-838d-47e2-9a7d-2ad363d20b9d
- https://sherlockcomms.com/?p=78985

**Trade press**
- https://tubefilter.com/2026/04/30/instagram-removes-algorithm-recommendations-repost-content-aggregator (2026-04-30)
- https://petapixel.com/2026/04/30/new-instagram-policies-target-reposted-content/ (2026-04-30)
- https://www.tubefilter.com/2026/08/03/youtube-shorts-long-form-study-metricool/ (2026-08-03)
- https://www.socialmediatoday.com/news/linkedin-shares-video-creation-tips-based-on-platform-trends/821050/ (2026-05-25)
- https://www.socialmediatoday.com/news/instagram-implements-new-limits-on-hashtag-use/808309/ (Dec 2025)
- https://www.businesstoday.in/technology/news/story/no-more-hashtag-stuffing-instagram-limits-hashtag-usage-to-just-5-per-reel-and-post-507444-2025-12-19 (2025-12-19)
- https://techcrunch.com/2025/07/14/following-youtube-meta-announces-crackdown-on-unoriginal-facebook-content (2025-07-14)
- https://betanews.com/2025/10/08/meta-is-changing-facebooks-algorithms-to-improve-the-surfacing-of-reels/ (2025-10-08)
- https://ppc.land/linkedin-rebuilds-its-feed-from-scratch-with-llms-and-gpu-powered-ranking/
- https://www.socialsamosa.com/news-2/instagram-introduces-wider-access-trial-reels-9493132
- https://wersm.com/?p=117379
- https://www.netinfluencer.com/replying-to-comments-boosts-social-media-engagement-across-all-major-platforms-data-shows/ (2026-03-10)
- https://www.netinfluencer.com/tiktok-content-volume-up-nearly-80-percent-in-early-2026-as-per-post-performance-declined-report-finds/
- https://thestateofbrand.com/news/linkedin-killing-video-reach
- https://www.searchenginejournal.com/study-shows-2-5-weekly-tiktoks-deliver-biggest-view-increase/558641/
- https://philstar.com/world/2024/10/14/2392444/stolen-satire-feeds-us-election-misinformation (2024-10-14)
- https://leadstories.com/hoax-alert/2026/07/fact-check-satirical-california-rep-jack-kimble-posted-this-is-the-america-they-want-to-take-away.html (2026-07)
- https://www.snopes.com/articles/464404/media-literacy-satire-parody/
- https://wordpress.democracy-reporting.org/?p=925450

**Vendors and guides**
- https://buffer.com/resources/data-best-content-format-social-media/ (2026-03-19)
- https://buffer.com/resources/how-often-should-you-post-on-tiktok/
- https://buffer.com/resources/how-often-to-post-on-instagram/
- https://buffer.com/resources/state-of-social-media-engagement-2026/
- https://air.io/en/audience-growth/do-youtube-shorts-help-your-long-form-videos-grow-data-from-18000-channels (updated 2026-05-28)
- https://air.io/en/monetization/youtube-monetization-policy-changes-2026-a-complete-dated-timeline
- https://metricool.com/press-release-youtube-study-2026/ (2026-07-27)
- https://metricool.com/youtube-ai-content-rules-monetization/
- https://metricool.com/linkedin-trends/
- https://metricool.com/tiktok-seo/
- https://vidiq.com/research/youtube-first-10-videos-study/ (July 2026)
- https://vidiq.com/blog/post/youtube-shorts-algorithm/
- https://outlierkit.com/resources/youtube-shorts-algorithm/
- https://outlierkit.com/resources/youtube-viewer-satisfaction-algorithm-2026/
- https://www.adobe.com/express/learn/blog/youtube-shorts-length-study
- https://www.socialinsider.io/social-media-benchmarks/instagram
- https://www.tryordinal.com/blog/linkedin-content-strategy
- https://www.socialync.io/blog/linkedin-algorithm-2026
- https://www.writtenlyhub.com/news/linkedin-algorithm-llm-update
- https://meetedgar.com/blog/how-the-linkedin-algorithm-works-2026-guide
- https://www.kapwing.com/resources/how-to-post-videos-on-linkedin-in-2025-2/
- https://linkedinpreview.com/blog/linkedin-video-strategy-2026
- https://blog.hootsuite.com/tiktok-algorithm/
- https://ttcalculator.net/blog/tiktok-algorithm-update-april-2026/
- https://ttcalculator.net/learn/tiktok-photo-carousel-engagement/
- https://conductatlas.com/platform/tiktok/tiktok-community-guidelines/for-you-feed-eligibility-exclusion/
- https://www.darkroomagency.com/observatory/what-brands-need-to-know-about-tiktok-new-rules-2026
- https://www.toptal.com/creator/post/how-to-join-the-tiktok-creator-rewards-program
- https://planoly.com/blog/instagram-updates-its-original-content-policy
- https://www.inro.social/blog/instagram-reels-can-now-be-20-minutes-long-new-time-limit-explained-2025
