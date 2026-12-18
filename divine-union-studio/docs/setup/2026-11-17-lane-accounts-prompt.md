# Lane accounts walkthrough: prompt for Claude in Chrome

*2026-11-17. This is Part B. Part A covers the four provider keys and the
memory raise: `2026-11-08-studio-accounts-prompt.md`. Part B sets up the
identities and the social accounts for every lane, in the order the
research recommends (`docs/research/2026-11-17/distribution.md`, sections 6
and 8). The slow clocks go first.*

*Do it across a few sittings; each block stands alone. Claude in Chrome
guides and navigates. Rye does every sign-up, password, two-factor code,
payment and key, because Claude isn't allowed to.*

*Before starting, settle these two choices. If they're still open, skip
their steps:*
- *the Regen Civics accounts (a new Studio set, or partner access to the existing ones);*
- *whether the ReGen Ship gets its own channel now.*

```text
You're my guide for setting up the accounts behind my video Studio (multiplayer.earth). Walk me through one step at a time. Open each page, show me where to click, wait for my "done", then continue. Keep messages short.

Ground rules:
- I do every sign-up, password, two-factor code, payment and plan purchase myself. You navigate and point.
- Never read, type, repeat or put in a URL any password, recovery code, or API key or token. If one shows on screen, don't quote it.
- Before any button that buys, changes a plan, deletes, or publishes something, tell me what it does and what it costs, then let me click.
- Decline optional cookies, newsletters and add-ons.
- If a page doesn't match these steps, describe what you see and help me find the equivalent.
- Handle names below are suggestions. Check availability and offer me 2-3 close alternatives if one is taken. Keep a running list of the handles I end up with.

The lanes: Divine Union, SEEDS, Regen Civics, Amora, ReGen Ship, and me (Rye / multiplayer.earth).

Keep this checklist at the top of each message:
[ ] 1 Domain safety [ ] 2 Email aliases [ ] 3 Vault [ ] 4 Root Google account [ ] 5 YouTube channels [ ] 6 Google Cloud project [ ] 7 Meta portfolio [ ] 8 Instagram/Threads [ ] 9 TikTok [ ] 10 LinkedIn [ ] 11 Pinterest/Bluesky/X [ ] 12 Upload-Post [ ] 13 Report back

BLOCK 1. Domain safety (5 minutes)
- Find where multiplayer.earth is registered and where its DNS is hosted (Cloudflare or the registrar). Tell me which.
- Turn on auto-renew and the registrar lock (transfer lock).

BLOCK 2. Email aliases (if the DNS is on Cloudflare)
- Cloudflare dashboard, multiplayer.earth, Email, then Email Routing. Enable it and accept the DNS records it proposes (tell me what it adds first).
- Create these addresses, all forwarding to my main inbox: studio@, du@, seeds@, civics@, ship@ (all @multiplayer.earth).
- If the DNS is NOT on Cloudflare, tell me and stop this block. We'll pick another way.

BLOCK 3. Password vault
- bitwarden.com: create an Organization (Families plan, about $40 a year).
- Create one collection per lane: Studio, Divine Union, SEEDS, Regen Civics, Amora, ReGen Ship.
- Remind me to order two hardware security keys (YubiKey or similar). I'll buy them myself.

BLOCK 4. Studio root Google account
- Create a Google account using the existing address studio@multiplayer.earth ("use your existing email" on the sign-up page), not a new Gmail.
- Security: add a passkey, turn on 2-step verification with an authenticator app, and set my phone as the recovery phone. Hardware keys get added when they arrive.

BLOCK 5. YouTube channels (signed in as the root account)
- youtube.com, then Create a channel. For each lane, make a Brand Account channel: "Divine Union", "SEEDS", "Regen Civics" (only if we chose a new Studio set), and "ReGen Ship" (only if it gets its own channel now). Amora's channel is created by Amora's own account, not here.
- For each channel: Settings, then Permissions. Add my personal Google account as an Owner.
- For each channel: open studio.youtube.com, then Settings, then Channel, then Feature eligibility. Phone-verify the channel, then request Advanced Features (ID or video verification). This one matters: chapters, pinned comments, Test & Compare and multi-language audio all wait on it.

BLOCK 6. Google Cloud project for publishing
- console.cloud.google.com (root account). Create a project named "studio-publish".
- Enable "YouTube Data API v3" and "YouTube Analytics API".
- OAuth consent screen: External, app name "multiplayer.earth Studio", support email studio@multiplayer.earth, then set the publishing status to "In production". Don't create any credentials yet. Claude Code will tell me exactly which ones when the build is ready.

BLOCK 7. Meta Business Portfolio
- business.facebook.com: create a Business Portfolio named "multiplayer.earth Studio".
- Add a second admin (a person I trust). Ask me who.
- Create a Facebook Page for each lane that needs one: SEEDS, Regen Civics (only if a new Studio set), Divine Union (reserve the name only).

BLOCK 8. Instagram (+Threads)
- For Divine Union, SEEDS and ReGen Ship: create or switch each Instagram account to a Professional "Creator" account. Use each lane's email alias.
- Link each Instagram to its lane's Facebook Page, then add it to the portfolio (Settings, Accounts, Instagram accounts).
- Turn on Threads for each Instagram account.
- Amora stays in Amora's own portfolio. Skip it here.

BLOCK 9. TikTok
- One account per lane, each with its own email alias and an authenticator app for 2-step (not SMS).
- Creator (personal) accounts for Divine Union, SEEDS and ReGen Ship. Regen Civics as a Business account if we chose a new Studio set.
- Save each login in that lane's Bitwarden collection. I type it in myself.

BLOCK 10. LinkedIn
- Create a Company Page for Regen Civics (only if a new Studio set). I'm the super admin. Amora's Page is Amora's.

BLOCK 11. Pinterest, Bluesky, X
- Pinterest: a business account for SEEDS (seeds@).
- Bluesky: an account for Regen Civics. Later we'll set the handle to civics.multiplayer.earth, which needs a DNS record.
- X: skip unless I say Regen Civics needs it now.

BLOCK 12. Upload-Post (the posting service)
- upload-post.com: sign up. Choose the Basic plan billed yearly plus the "+5 profiles" add-on (about $26 a month, $312 a year). Tell me the exact total on screen before I pay.
- Create one profile per lane: Divine Union, SEEDS, Regen Civics, Amora, ReGen Ship, Rye.
- In each profile, connect that lane's TikTok, plus LinkedIn and Pinterest where they exist. When connecting YouTube, pick the lane's Brand Account in Google's account chooser.
- Don't create an API key yet. Claude Code will ask when the build is ready.

BLOCK 13. Report back
Write me a message for Claude Code with NO passwords, codes or keys, only:
- where multiplayer.earth's DNS is hosted;
- the handle list per lane and platform;
- which YouTube channels have Advanced Features requested or granted;
- whether the Meta portfolio, Google Cloud project and Upload-Post profiles exist;
- anything that went differently from these steps.
```
