# Rye's shortlist

*Updated 2026-11-20. M1, the whole drop-to-review workflow, is live at studio.multiplayer.earth, and a red team, a steelman and an end-to-end QA run have been through it; every blocker they found is fixed and deployed.*

## Your first real order (when you're ready)

### 1. Say yes to the render service (one word, recommended first)

Rendering shares the one Railway service with the bot and the web pages. QA measured one 4K HDR clip at about 1.5 GB in a single step, so a full order on the shared 6 GB service runs two heavy jobs at a time and is slow. A separate render service (8 GB, 8 vCPU) keeps the bot and review room quick and renders 2 to 4 times faster. Railway bills for use, so its idle cost is likely a few dollars a month. Reply "render service yes" and I set it up and check it.

### 2. Drop whatever you shot this week, in one lane

Keep the first order simple: the videos you have, one lane (Regen Civics is a good start), and a one-line voice note. No checklist; the stress cases were tested for you. Send `/guide` for the one-screen shoot guide for next time.

1. In Telegram, send the bot `/drop civics`. It answers with a one-time link, good for 10 minutes.
2. Open it in Safari, not inside Telegram (a banner says so if you forget).
3. Check the lane at the top, pick the videos (each under 5 GB), record your note, and tap Send. You can lock the phone mid-upload; it picks up again.

You get a line as the videos are understood, then the order card: how many pieces, about what it costs, when it's ready, and how long your review takes. The first order is capped at 12 pieces and 3 platforms each. If it would run past its budget, it pauses and asks you first.
- **Approve** to start making.
- **Edit**: tap it, then send what should change as your next message (text or voice).
- **Open order sheet** shows every piece, with the same buttons.

### 3. Review

Tap Open review room on the order card (or send `/review`). On your phone: Approve, Redo (type or say a note, pinned to a frame), or Kill (say why). A swipe right approves after 5 seconds, with an Undo. On a computer the board approves every clean short at once and says why any piece is left out. Long-form always needs its own Approve. To get the files, open a piece's Package and tap Download. Nothing posts by itself yet.

### 4. If something fails

The message says what happened and what to do. Tap Retry on the piece in the room, or send `/retry order 14` (or `/retry piece 14 3`). Nothing already done or paid for runs again.

## Decisions waiting on you

### 5. Quick ones from the red team (one word each)

1. **Railway database backups:** turn on Railway's own scheduled MySQL backups? The Studio already copies the database to R2 every night; this is a second copy, at a small cost.
2. **The Divine Union end card says "Now booking."** That reads like selling, against "never sell the fake services". Keep it, or change it (suggestion: "Field Adjacency available. Inquire within." stays in-world without a booking call)?
3. **#funny, #skit, #sketch, #humor:** should these count as giving the joke away in Divine Union? Today they're allowed.
4. **Default lane:** untagged uploads go to Divine Union, and the ack now says so. Switch the default to Regen Civics?
5. **Divine Union words refused everywhere:** "apply", "schedule", "buy" and "DM" are refused in every Divine Union field (titles too), not just first comments. Keep, or loosen?
6. **`real-offers.md`** lists no links, so no Divine Union text may carry a link. Add any real offer links there if you want them allowed.

### 6. Music videos (plan: `docs/plans/2026-11-19-music-videos.md`, section 12)

1. Who's on screen: (a) you, (b) an AI character for music videos only, with disclosure, or (c) no singer? Recommended: (b), piloted on one hymn.
2. Which hymn is the pilot, and at which tier: lean (about $30), standard (about $120) or best (about $250)?
3. Who sings the hymns: a new character, or the priestess?
4. Your Suno plan (Pro or Premier), and does the Studio budget pay for it? Is the Suno account separate from the ReGen Civics platform?
5. Apply to Suno's API partner program now?

### 7. The Divine Union look, round 2

Read the three new directions in `docs/plans/2026-11-17-divine-union-visual-brief.md`: C "The Registry", D "The Monument", E "The Documentary". Reply with the ones you want as style frames.

### 8. YouTube: SEEDS becomes Regen Civics

Rename the SEEDS channel to Regen Civics, and delete the empty @RegenCivics channel so SEEDS can take that handle. Deleting a channel can't be undone, so I wait for your yes.

## When convenient (from your phone is easiest)

### 9. New social accounts (on hold until the lane and platform map is settled)

The apps are fastest, because each one sends a code. Use the lane email so codes land in your rieki@pm.me inbox.

| Account | Email to use | Handle |
|---|---|---|
| Instagram, Divine Union | du@multiplayer.earth | @themostdivineunion |
| Instagram, Regen Civics | civics@multiplayer.earth | @regencivics |
| TikTok, Regen Civics | civics@multiplayer.earth | @regencivics |

- Switch each Instagram account to **Professional, then Creator** (Settings, Account type and tools).
- The Divine Union TikTok already exists; keep it. Regen Civics' YouTube is the old SEEDS channel (item 8).

### 10. YouTube verification (unlocks chapters, pinned comments, thumbnail tests)

For each channel (Regen Civics, The Most Divine Union):
1. Open https://studio.youtube.com and switch to the channel (top-right avatar, Switch account).
2. Settings, Channel, Feature eligibility.
3. Verify the phone, then **Advanced features**: use ID or video verification.

### 11. Optional

- Auphonic account and API key, for rooms that stay noisy after free cleanup (without it they are flagged).
- A payment method at modal.com unlocks the full $30 of free credit a month (only $1 without one).

## Already done for you

- **The Studio:** M0 (foundations) and M1 (drop, plan, enhance, Director, render, QC and critic, packaging, review room) are built, reviewed, tested and live.
- **DNS and storage:** `studio.multiplayer.earth` serves over HTTPS; the R2 bucket has its CORS and lifecycle rules (raw deleted at 180 days; audio, renders data and backups kept).
- **Backups:** the database is copied to R2 every night at 3:30, 30 daily and 12 monthly kept; `/backup` makes one now.
- **Safety nets:** a $25 daily Claude cap that holds, a budget per order that pauses and asks, Divine Union flags in the review room, and spoken words checked before they become captions.
- **Keys:** Replicate, fal, Gemini, ElevenLabs and Modal are set in Railway and checked.
- **Downloads:** deep-filter, onnxruntime-node, the YuNet face model and Chrome's headless shell, each pinned by checksum.
- **Railway:** 6 GB memory, the custom domain, a $25 daily Claude budget.
- **Email:** studio@, du@, seeds@, civics@ and ship@multiplayer.earth forward to rieki@pm.me.
- **Meta:** the business portfolio "Multiplayer Earth Studio" exists.
- **YouTube:** @TheMostDivineUnion and @RegenCivics exist.
- **Scheduled reviews:** the monthly evolution review (December 1) and the one-month cost audit (December 17).
