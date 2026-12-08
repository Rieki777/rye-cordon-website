# Studio accounts walkthrough: prompt for Claude in Chrome

*2026-11-08. Paste everything inside the box below into Claude in Chrome
(the browser extension) in a new chat. It walks Rye through four accounts,
spending caps, the Railway memory raise, and putting the keys where the
Studio reads them. Claude in Chrome guides and navigates. Rye does every
sign-up, payment, and copy-paste of a key, because Claude is not allowed to
create accounts, enter payment details, or handle keys.*

```text
You're my guide for setting up the accounts my video Studio needs. Walk me through it one step at a time. Open each page for me, show me exactly where to click, then wait for me to say "done" before the next step. Keep each message short.

Ground rules:
- I do every sign-up, password, two-factor code, payment, and plan purchase myself. You navigate and point.
- API keys: I copy and paste every key myself. Never read a key out loud, type it, repeat it in chat, or put it in a URL. If a key is visible on screen, don't quote it.
- Before any button that buys something, changes a plan, or deletes something, tell me what it does and what it costs, then let me click it.
- Decline optional cookies, newsletters, and add-ons.
- When a page doesn't match these steps, describe what you see and help me find the equivalent. Don't guess at billing settings.
- Each key gets a name that says where it lives: "studio-railway".

Keep a checklist at the top of each message: [ ] Railway memory [ ] Replicate [ ] fal [ ] Google AI Studio [ ] ElevenLabs [ ] Railway variables [ ] Local .env [ ] Report back

STEP 1. Railway: raise the Studio service's memory to 6 GB
- Open railway.com/dashboard and the project "Divine-Union-Studio".
- Open the service "divine-union-studio". It's the app, not MySQL.
- Settings, then the resource limits section (Memory). Set memory to 6 GB. Leave CPU as it is.
- Railway stages changes. Find the "Deploy" or "Apply changes" button on the canvas and have me click it, or the change never happens.
- Wait until the new deployment shows Active (green). Confirm the memory limit reads 6 GB.

STEP 2. Replicate (most of our video and image models)
- replicate.com, then sign in. I'll use GitHub or email.
- Billing: I add a card. If there's a monthly spend limit, set it to $75.
- Account settings, then API tokens. Create a token named "studio-railway". I copy it into a temporary note on my own computer, not into this chat.

STEP 3. fal (more video models, plus mattes and sound effects)
- fal.ai, then sign up or sign in.
- Billing: I buy $75 of credits. If auto top-up is offered, make sure it's OFF.
- Keys (dashboard, then Keys): create a key named "studio-railway" with API scope. I copy it to my note.

STEP 4. Google AI Studio (Gemini, for cheap drafts, footage understanding and embeddings)
- aistudio.google.com, then sign in with my Google account.
- "Get API key", then create a key in a NEW Google Cloud project named "studio".
- Turn on billing for that project (the paid tier). The free tier's limits are too low, and it lets Google use the data for training.
- Cloud Console, then Billing, then Budgets & alerts. Create a $75 monthly budget with email alerts at 50%, 90% and 100%.
- I copy the API key to my note.

STEP 5. ElevenLabs (voices, music, sound effects)
- elevenlabs.io, then sign up or sign in.
- Subscribe to the Creator plan ($22 a month). If there's a "usage-based billing" or overage option, make sure it's OFF.
- Developers or Settings, then API Keys. Create a key named "studio-railway". If it offers per-feature permissions, allow text to speech, voices, music, and sound effects. If it offers a credit limit for the key, leave it unlimited (the plan itself caps it).
- I copy it to my note.

STEP 6. Railway variables (where the live Studio reads the keys)
- Back in Railway, open the "divine-union-studio" service, then Variables.
- Add these four variables. I paste each value from my note myself:
    REPLICATE_API_TOKEN
    FAL_KEY
    GEMINI_API_KEY
    ELEVENLABS_API_KEY
- Spell the names exactly as written: capital letters, underscores, no spaces.
- Click Deploy or Apply changes again, and wait for Active.

STEP 7. Local .env (for the hand-made pilot on my computer)
You can't do this one, so just tell me how:
- Open Notepad. Type the same four lines, with my values from the note pasted after each equals sign:
    REPLICATE_API_TOKEN=
    FAL_KEY=
    GEMINI_API_KEY=
    ELEVENLABS_API_KEY=
- Save As: C:\Users\taren\Desktop\rye-cordon-website\divine-union-studio\.env
- Set "Save as type" to "All files", so it doesn't become .env.txt.
- That file is git-ignored. It never leaves my computer.
- Then delete the temporary note that held the keys.

STEP 8. Report back
Write me a message to paste to Claude Code. It must contain no key values, only this:
"Accounts done. Railway memory is 6 GB and deployed. Railway Variables set: REPLICATE_API_TOKEN, FAL_KEY, GEMINI_API_KEY, ELEVENLABS_API_KEY. Local .env saved with the same four names. Caps: Replicate $75/mo, fal $75 prepaid with auto top-up off, Google $75 budget alert, ElevenLabs Creator with overage off."
Edit that message if any step went differently.
```

## Later (not now)

| When | Account | Variable |
|---|---|---|
| P4 Shoot | Runway API (dev.runwayml.com): 1080p Seedance, Aleph 2.0 | `RUNWAYML_API_SECRET` |
| P5 Transform | Beeble (SwitchX): identity-preserving transforms | `BEEBLE_API_KEY` |
| Optional | Higgsfield (console.higgsfield.ai), only if Soul Cinema becomes the look | `HIGGSFIELD_API_KEY` |
