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
2. Go to https://modal.com/settings/tokens and click **New Token**. It shows a Token ID and a Token Secret.
3. Copy the Token ID, run the script below, and type `c` at the first prompt. Then copy the Token Secret and type `c` at the second prompt. Press Enter to skip Auphonic unless you want it.

```powershell
powershell -ExecutionPolicy Bypass -File C:\Users\taren\Desktop\rye-cordon-website\divine-union-studio\scripts\set-modal-keys.ps1
```

Optional: an Auphonic account (https://auphonic.com) cleans up bad rooms like
the RV. The free tier is 2 hours a month. Its API key goes in the same script
at the third prompt.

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
- **Email:** the forwards studio@, du@, seeds@, civics@ and ship@multiplayer.earth all go to rieki@pm.me.
- **Meta:** the business portfolio "Multiplayer Earth Studio" exists.
- **YouTube:** the channels @TheMostDivineUnion and @RegenCivics exist.
- **Scheduled reviews:** the monthly evolution review (December 1) and the one-month cost audit (December 17) are on the calendar.
