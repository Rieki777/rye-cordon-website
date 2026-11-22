# Rye's shortlist

*Updated 2026-11-22. M1, the whole drop-to-review workflow, is live at studio.multiplayer.earth. New on 2026-11-22: decision buttons, hand posting, music beds made with Suno, the Divine Union launch kit, and the weekly numbers. The Rye lane is part of Regen Civics now.*

## New this round (2026-11-22)

- **Decisions:** send `/decide`. Up to 5 questions come as buttons, with my pick marked. Nothing answers itself.
- **Posting by hand (Regen Civics):** every morning at 8 you get a "post today" list with the zip, the caption, the first comment and a **Mark posted** button. Paste the post link when it asks (or `/posted 14-2 <link>` later). `/today` shows it any time. Divine Union stays off until you send `/posting du on`.
- **Music beds with Suno:** send `/beds sheet civics` (and `/beds sheet du`) for 10 prompts each. Make each one in Suno (Custom, Instrumental on), download it, and send the file to the bot with a caption like `#bed #civics warm hopeful pro`. The last word is your Suno plan; beds made on Free can't be posted. `/beds` lists them, `/bed fav 12` marks a favorite. Divine Union stays silent unless you ask for music in a note.
- **Divine Union launch kit:** bios, a reply guide, and the first 9 posts as a shoot list, in `docs/lanes/divine-union/launch/`. `/reply <comment>` drafts a reply in character, or tells you the comment is yours (believers, people in distress, anyone trying to buy). Switching to look C, D or E is one step once you choose; it needs that look's font files added first.
- **Weekly numbers:** Sunday mornings, and `/numbers` any time. It counts your posts from Mark posted now. YouTube numbers start once you connect each channel to Google once: create a Google Cloud project, turn on the YouTube Data API v3 and the YouTube Analytics API, set the OAuth consent screen to In production with the two read-only scopes, and make a Desktop app client. Then we run `pnpm youtube:auth civics` together and you paste the token into Railway Variables.
- **Coming up:** a reminder about automatic posting (Upload-Post) on December 7; library, B-roll and voiceover start around December 22 once your footage is in.

## Your first real order (when you're ready)

### 1. ~~Render service~~ Approved (2026-11-21)

Rendering moves to its own service (`studio-render`, 8 GB, 8 vCPU), so the bot and review room stay quick and renders go 2 to 4 times faster. Set up for you.

### 2. Drop whatever you shot this week, in one lane

Keep the first order simple: the videos you have, one lane (Regen Civics is a good start), and a one-line voice note. No checklist; the stress cases were tested for you. Send `/guide` for the one-screen shoot guide for next time.

1. In Telegram, send the bot `/drop` (Regen Civics is now the default lane; `/drop du` for Divine Union). It answers with a one-time link, good for 10 minutes.
2. Open it in Safari, not inside Telegram (a banner says so if you forget).
3. Check the lane at the top, pick the videos (each under 5 GB), record your note, and tap Send. You can lock the phone mid-upload; it picks up again.

You get a line as the videos are understood, then the order card: how many pieces, about what it costs, when it's ready, and how long your review takes. The first order is capped at 12 pieces and 3 platforms each. If it would run past its budget, it pauses and asks you first.
- **Approve** to start making.
- **Edit**: tap it, then send what should change as your next message (text or voice).
- **Open order sheet** shows every piece, with the same buttons.

### 3. Review

Tap Open review room on the order card (or send `/review`). On your phone: Approve, Redo (type or say a note, pinned to a frame), or Kill (say why). A swipe right approves after 5 seconds, with an Undo. On a computer the board approves every clean short at once and says why any piece is left out. Long-form always needs its own Approve. To get the files, open a piece's Package and tap Download. Nothing posts by itself yet; the morning "post today" list takes it from there.

### 4. If something fails

The message says what happened and what to do. Tap Retry on the piece in the room, or send `/retry order 14` (or `/retry piece 14 3`). Nothing already done or paid for runs again.

## Decisions waiting on you

### 5. ~~Two small ones~~ Answered (2026-11-22)

Railway backups: not yet (the nightly R2 copy is enough for now). The Rye lane folds into Regen Civics, so there are two lanes; `#rye` still works and means Regen Civics. The posting freeze is lifted for Regen Civics; Divine Union stays frozen until its look is approved and its bios carry the tell.

Answered 2026-11-21: Divine Union isn't booking (its end card now reads "The Field is at capacity. Remain adjacent."); #funny, #skit, #sketch and #humor give the joke away and are refused, and hashtags lean into the sincerity (#purewisdom, #divineguidance); the default lane is Regen Civics; "apply", "schedule", "buy" and "DM" stay refused in Divine Union. `real-offers.md` lists no links, so no Divine Union text carries one.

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
