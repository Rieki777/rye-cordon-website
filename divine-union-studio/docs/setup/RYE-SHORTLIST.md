# Rye's shortlist

*Updated 2026-11-17. Everything else is being built and deployed for you.*

## Now (about 15 minutes total)

### 1. Two DNS records at Namecheap (3 min)

These point studio.multiplayer.earth (your drop page and review room) at the
Studio. Namecheap signed you out, so this one is yours:

1. Open https://ap.www.namecheap.com/domains/domaincontrolpanel/multiplayer.earth/advancedns and sign in.
2. Host Records, **Add New Record**, then:
   - Type `CNAME Record`, Host `studio`, Value `vcyt2852.up.railway.app`, TTL Automatic. Save (the green check).
3. **Add New Record** again:
   - Type `TXT Record`, Host `_railway-verify.studio`, Value `railway-verify=b954a2ea4f813efd46a4d5cdaa1e31f794addc6b896bcf41268e0a418f7a4933`, TTL Automatic. Save.
4. Don't touch the mail (email forwarding) records.

Check that it's live (it can take a few minutes up to an hour):

```powershell
Resolve-DnsName studio.multiplayer.earth -Type CNAME
```

When that shows `vcyt2852.up.railway.app`, Railway issues the certificate by itself.

### 2. R2 storage rules (2 min)

This one script signs you in to Cloudflare once in the browser. It then sets:
- the upload rule for the drop page;
- the storage rules: raw footage deleted after 180 days, older files moved to cheaper storage.

```powershell
powershell -ExecutionPolicy Bypass -File C:\Users\taren\Desktop\rye-cordon-website\divine-union-studio\scripts\setup-r2.ps1
```

Answer `y` when it shows your bucket list with `divine-union` in it.

### 3. Modal, for GPU jobs (5 min; $30 of free credit a month)

1. Sign up at https://modal.com (GitHub sign-in works). The Starter plan is free.
2. Note your workspace name (top-left of the Modal dashboard, also in the URL).
3. https://modal.com/settings/tokens: **New Token**. It shows a Token ID and a Token Secret.
4. https://modal.com/settings/proxy-auth-tokens: **New Token**. It shows a second ID and secret, used to call our GPU jobs.
5. Run the script below. It asks for six values in this order:
   - workspace name;
   - token ID;
   - token secret;
   - proxy token ID;
   - proxy token secret;
   - Auphonic key.
   For each one, copy it from the Modal page, then type `c` at its prompt to read it from the clipboard. Press Enter to skip the Auphonic key.

```powershell
powershell -ExecutionPolicy Bypass -File C:\Users\taren\Desktop\rye-cordon-website\divine-union-studio\scripts\set-modal-keys.ps1
```

Optional: an Auphonic account (https://auphonic.com) cleans up bad rooms like
the RV. The free tier is 2 hours a month. Its API key goes in the last prompt
of the same script.

### 3b. Approve three downloads for the voice and face tools (just reply "yes downloads")

The studio cleanup step wants these built into the server image. Nothing
downloads until you say yes. Until then it uses ffmpeg's built-in denoise,
and the center of the frame instead of face detection.

| File | From | Size | Used for |
|---|---|---|---|
| `deep-filter-0.5.6-x86_64-unknown-linux-musl` | github.com/Rikorose/DeepFilterNet releases (MIT or Apache-2.0) | about 36 MB | The best free voice denoise |
| `onnxruntime-node` 1.31.1 | npm (Microsoft, MIT) | about 308 MB unpacked | Runs the face model |
| `face_detection_yunet_2023mar.onnx` | github.com/opencv/opencv_zoo (Apache-2.0) | about 0.2 MB | Finds faces for exposure and framing |

## Soon

### 4. Pick the Divine Union look

Open `C:\Users\taren\Desktop\rye-cordon-website\divine-union-studio\design\exploration-2026-10-15\comparison_sheet_A-vs-B.png`.
A is "The Ministry" and B is "The Retreat". Reply "Ministry" or "Retreat", or a mix.

### 5. Gather the test order: 5 or 6 videos

Include:
- at least one HDR iPhone clip;
- one moment filmed on two phones at once;
- one file over 2 GB;
- footage for at least two lanes.

When the drop page goes live, you'll get a `/drop` link in Telegram. Open it in
Safari (not inside Telegram), pick the videos, and record a voice note saying
what you want.

## When convenient (from your phone is easiest)

### 6. New social accounts

The apps are fastest, because each one sends a code to your phone or email.
Use the lane email so codes land in your rieki@pm.me inbox.

| Account | Email to use | Handle idea |
|---|---|---|
| Instagram, Divine Union | du@multiplayer.earth | @themostdivineunion |
| Instagram, Regen Civics | civics@multiplayer.earth | @regencivics |
| TikTok, SEEDS | seeds@multiplayer.earth | @seedsregenerative |
| TikTok, Regen Civics | civics@multiplayer.earth | @regencivics |

- Switch each Instagram account to **Professional, then Creator** (Settings, Account type and tools).
- The Divine Union TikTok and the SEEDS YouTube channel already exist; keep them.
- You link the accounts to the posting service later. I'll ask when publishing (M3) is ready.

### 7. YouTube verification (unlocks chapters, pinned comments, thumbnail tests)

For each channel (SEEDS, The Most Divine Union, Regen Civics):
1. Open https://studio.youtube.com and switch to the channel (top-right avatar, Switch account).
2. Settings, Channel, Feature eligibility.
3. Verify the phone, then **Advanced features**: use ID or video verification.

## Already done for you

- **Provider keys:** Replicate, fal, Gemini and ElevenLabs are set in Railway and checked.
- **Railway:** memory is 6 GB, the custom domain is added, the daily Claude budget is $25, and the drop-page settings are set.
- **Build:** M0 (the foundations, 8 packages) is complete and live.
- **Email:** the forwards studio@, du@, seeds@, civics@ and ship@multiplayer.earth all go to rieki@pm.me.
- **Meta:** the business portfolio "Multiplayer Earth Studio" exists.
- **YouTube:** the channels @TheMostDivineUnion and @RegenCivics exist.
- **Scheduled reviews:** the monthly evolution review (December 1) and the one-month cost audit (December 17) are on the calendar.
