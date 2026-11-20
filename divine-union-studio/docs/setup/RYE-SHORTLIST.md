# Rye's shortlist

*Updated 2026-11-19. M1, the whole drop-to-review workflow, is built and live at studio.multiplayer.earth. Everything else is being built and deployed for you.*

## Your first real test (when you're ready)

### 1. Say yes to the render service (one word)

Rendering now shares the one Railway service with the bot and the web pages. A separate render service (8 GB, 8 vCPU) keeps the bot and review room quick during renders and renders 2 to 4 times faster. Railway bills for use, so its idle cost is likely a few dollars a month. Reply "render service yes" and I set it up and check it.

### 2. Gather 5 or 6 videos

Send `/guide` for the one-screen shoot guide (light, phone settings, mic, 3 seconds of room tone). Include:
- at least one HDR iPhone clip;
- one moment filmed on two phones at once;
- one file over 2 GB;
- footage for at least two lanes (for example Regen Civics and you).

### 3. Drop them

1. In Telegram, send the bot `/drop` (or `/drop civics` to start in Regen Civics). It answers with a one-time link, good for 10 minutes.
2. Open the link in Safari, not inside Telegram.
3. Check the lane at the top (on your first order, tap it), pick the videos, record a voice note saying what you want (pieces, platforms), and tap Send. You can lock the phone mid-upload; it picks up again.

Within about 15 minutes an order card arrives in Telegram: how many pieces, about what it costs, when it's ready, and how long your review takes. Approve it, or tap Edit and say what to change. Open order sheet shows every piece in detail, with the same buttons.

### 4. Review

Tap Open review room on the order card (or send `/review`). On your phone: Approve, Redo (type or say a note, pinned to a frame), or Kill (say why). A swipe right approves after 5 seconds, with an Undo. On a computer the board lets you approve every clean short at once. Long-form always needs its own Approve. Nothing posts by itself yet: to get the files, open an approved piece's Package and download.

## Decisions waiting on you

### 5. Music videos (plan: `docs/plans/2026-11-19-music-videos.md`, section 12)

1. Who's on screen: (a) you, (b) an AI character for music videos only, with disclosure, or (c) no singer? Recommended: (b), piloted on one hymn.
2. Which hymn is the pilot, and at which tier: lean (about $30), standard (about $120) or best (about $250)?
3. Who sings the hymns: a new character, or the priestess?
4. Your Suno plan (Pro or Premier), and does the Studio budget pay for it? Is the Suno account separate from the ReGen Civics platform?
5. Apply to Suno's API partner program now?

### 6. The Divine Union look, round 2

Read the three new directions in `docs/plans/2026-11-17-divine-union-visual-brief.md`: C "The Registry", D "The Monument", E "The Documentary". Reply with the ones you want as style frames.

### 7. YouTube: SEEDS becomes Regen Civics

Rename the SEEDS channel to Regen Civics, and delete the empty @RegenCivics channel so SEEDS can take that handle. Deleting a channel can't be undone, so I wait for your yes.

## When convenient (from your phone is easiest)

### 8. New social accounts (on hold until the lane and platform map is settled)

The apps are fastest, because each one sends a code. Use the lane email so codes land in your rieki@pm.me inbox.

| Account | Email to use | Handle |
|---|---|---|
| Instagram, Divine Union | du@multiplayer.earth | @themostdivineunion |
| Instagram, Regen Civics | civics@multiplayer.earth | @regencivics |
| TikTok, Regen Civics | civics@multiplayer.earth | @regencivics |

- Switch each Instagram account to **Professional, then Creator** (Settings, Account type and tools).
- The Divine Union TikTok already exists; keep it. Regen Civics' YouTube is the old SEEDS channel (item 7).

### 9. YouTube verification (unlocks chapters, pinned comments, thumbnail tests)

For each channel (Regen Civics, The Most Divine Union):
1. Open https://studio.youtube.com and switch to the channel (top-right avatar, Switch account).
2. Settings, Channel, Feature eligibility.
3. Verify the phone, then **Advanced features**: use ID or video verification.

### 10. Optional

- Auphonic account and API key, for rooms that stay noisy after free cleanup (without it they are flagged).
- A payment method at modal.com unlocks the full $30 of free credit a month (only $1 without one).

## Already done for you

- **The Studio:** M0 (foundations) and M1 (drop, plan, enhance, Director, render, QC and critic, packaging, review room) are built, reviewed, tested and live.
- **DNS and storage:** `studio.multiplayer.earth` serves over HTTPS; the R2 bucket has its CORS and lifecycle rules (raw deleted at 180 days).
- **Keys:** Replicate, fal, Gemini, ElevenLabs and Modal are set in Railway and checked.
- **Downloads:** deep-filter, onnxruntime-node, the YuNet face model and Chrome's headless shell, each pinned by checksum.
- **Railway:** 6 GB memory, the custom domain, a $25 daily Claude budget.
- **Email:** studio@, du@, seeds@, civics@ and ship@multiplayer.earth forward to rieki@pm.me.
- **Meta:** the business portfolio "Multiplayer Earth Studio" exists.
- **YouTube:** @TheMostDivineUnion and @RegenCivics exist.
- **Scheduled reviews:** the monthly evolution review (December 1) and the one-month cost audit (December 17).
